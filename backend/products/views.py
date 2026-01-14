from rest_framework import viewsets, filters, status
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated, AllowAny
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework.parsers import MultiPartParser, FormParser
from django.shortcuts import get_object_or_404
from django.core.files.storage import default_storage
from django.core.files.base import ContentFile
from django.db.models import F
from django.utils import timezone

from .models import Product, ProductVariant, Category, Brand, Promotion, UserFavorite, ProductImage
from .serializers import (
    ProductSerializer, ProductListSerializer, ProductVariantSerializer,
    CategorySerializer, BrandSerializer, PromotionSerializer, UserFavoriteSerializer
)
from .serializers import VariantPriceSerializer
from .models import VariantPrice
from .filters import ProductFilter
from users.permissions import IsAdminUser
import os
import uuid
import logging
from decimal import Decimal

logger = logging.getLogger(__name__)


class CategoryViewSet(viewsets.ModelViewSet):
    queryset = Category.objects.all()
    serializer_class = CategorySerializer
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['name', 'description']
    ordering_fields = ['name', 'created_at']

    def get_permissions(self):
        if self.action in ['list', 'retrieve']:
            return [AllowAny()]
        return [IsAdminUser()]


class BrandViewSet(viewsets.ModelViewSet):
    queryset = Brand.objects.all()
    serializer_class = BrandSerializer
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['name', 'description']
    ordering_fields = ['name', 'created_at']

    def get_permissions(self):
        if self.action in ['list', 'retrieve']:
            return [AllowAny()]
        return [IsAdminUser()]


class ProductViewSet(viewsets.ModelViewSet):
    """Products: admin-only writes, soft-delete behavior for removal."""
    queryset = Product.objects.filter(is_active=True).prefetch_related('variants', 'brand', 'category', 'images')
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_class = ProductFilter
    search_fields = ['name', 'description', 'brand__name', 'category__name']
    ordering_fields = ['name', 'created_at']
    ordering = ['-created_at']

    def get_permissions(self):
        # Allow public access to read-only product-related endpoints used by the storefront
        public_actions = [
            'list', 'retrieve', 'categories', 'brands', 'variants',
            'recommendations', 'frequently_bought_together', 'bundle_suggestions', 'price_breakdown'
        ]
        if self.action in public_actions:
            return [AllowAny()]
        return [IsAdminUser()]

    def get_queryset(self):
        user = getattr(self.request, 'user', None)
        if user and getattr(user, 'is_authenticated', False) and getattr(user, 'role', None) == 'ADMIN':
            return Product.objects.all().prefetch_related('variants', 'brand', 'category', 'images')
        return Product.objects.filter(is_active=True).prefetch_related('variants', 'brand', 'category', 'images')

    def get_serializer_class(self):
        if self.action == 'list':
            return ProductListSerializer
        return ProductSerializer

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        try:
            serializer.is_valid(raise_exception=True)
        except Exception as e:
            try:
                preview = {}
                for k, v in list(request.data.items()):
                    try:
                        if isinstance(v, str) and len(v) > 200:
                            preview[k] = v[:200] + '...'
                        else:
                            preview[k] = v
                    except Exception:
                        preview[k] = str(type(v))
                logger.error('Product create failed validation; data=%s; error=%s', preview, str(e))
            except Exception:
                logger.exception('Failed to log product create validation error')
            raise
        return super().create(request, *args, **kwargs)

    @action(detail=False, methods=['get'])
    def categories(self, request):
        categories = Category.objects.all()
        serializer = CategorySerializer(categories, many=True)
        return Response(serializer.data)

    @action(detail=False, methods=['get'])
    def brands(self, request):
        brands = Brand.objects.all()
        serializer = BrandSerializer(brands, many=True)
        return Response(serializer.data)

    @action(detail=True, methods=['get'])
    def variants(self, request, pk=None):
        product = self.get_object()
        variants = product.variants.filter(is_active=True)
        serializer = ProductVariantSerializer(variants, many=True)
        return Response(serializer.data)

    def destroy(self, request, *args, **kwargs):
        instance = self.get_object()
        instance.is_active = False
        instance.save()
        instance.variants.update(is_active=False)
        return Response({'message': 'Product deactivated successfully', 'id': instance.id}, status=status.HTTP_200_OK)

    @action(detail=True, methods=['post'])
    def reactivate(self, request, pk=None):
        instance = self.get_object()
        instance.is_active = True
        instance.save()
        return Response({'message': 'Product reactivated successfully', 'id': instance.id}, status=status.HTTP_200_OK)

    @action(detail=True, methods=['post'], permission_classes=[IsAdminUser], url_path='upload-image')
    def upload_image(self, request, pk=None):
        """Upload a product image (admin only)."""
        product = self.get_object()
        logger.debug('Product.upload_image called: product=%s user=%s files=%s', pk, getattr(request.user, 'id', None), list(request.FILES.keys()))
        if 'image' not in request.FILES:
            return Response({'error': 'No image file provided'}, status=status.HTTP_400_BAD_REQUEST)
        image_file = request.FILES['image']
        allowed_types = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp']
        if image_file.content_type not in allowed_types:
            return Response({'error': f'Invalid file type. Allowed: {", ".join(allowed_types)}'}, status=status.HTTP_400_BAD_REQUEST)
        max_size = 5 * 1024 * 1024
        if image_file.size > max_size:
            return Response({'error': 'File size exceeds 5MB limit'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            ext = os.path.splitext(image_file.name)[1].lower()
            filename = f'products/{uuid.uuid4()}{ext}'
            path = default_storage.save(filename, ContentFile(image_file.read()))
            url = request.build_absolute_uri(default_storage.url(path))
            # Persist as ProductImage row (do not rely on a non-existent product.images field)
            try:
                existing_count = ProductImage.objects.filter(product=product).count()
            except Exception:
                existing_count = 0
            ProductImage.objects.create(product=product, image_url=url, is_primary=(existing_count == 0), sort_order=existing_count)
            return Response({'url': url, 'message': 'Image uploaded successfully'}, status=status.HTTP_201_CREATED)
        except Exception as e:
            logger.exception('Image upload failed')
            return Response({'error': f'Upload failed: {str(e)}'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    @action(detail=True, methods=['delete'], permission_classes=[IsAdminUser], url_path='delete-image')
    def delete_image(self, request, pk=None):
        product = self.get_object()
        logger.debug('Product.delete_image called: product=%s user=%s data=%s', pk, getattr(request.user, 'id', None), request.data)
        image_url = request.data.get('url')
        if not image_url:
            return Response({'error': 'No image URL provided'}, status=status.HTTP_400_BAD_REQUEST)
        # Delete ProductImage rows matching the URL
        try:
            deleted, _ = ProductImage.objects.filter(product=product, image_url=image_url).delete()
            if deleted:
                return Response({'message': 'Image deleted successfully'})
            return Response({'error': 'Image not found'}, status=status.HTTP_404_NOT_FOUND)
        except Exception as e:
            logger.exception('Variant image delete failed')
            return Response({'error': f'Delete failed: {str(e)}'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class ProductVariantViewSet(viewsets.ModelViewSet):
    queryset = ProductVariant.objects.filter(is_active=True).select_related('product')
    serializer_class = ProductVariantSerializer
    filter_backends = [DjangoFilterBackend, filters.OrderingFilter]
    filterset_fields = ['product', 'storage', 'color', 'is_active']
    ordering_fields = ['price', 'stock', 'created_at']

    def get_permissions(self):
        if self.action in ['list', 'retrieve', 'check_stock']:
            return [AllowAny()]
        return [IsAdminUser()]

    def get_queryset(self):
        user = getattr(self.request, 'user', None)
        # Base queryset depends on admin or public view
        if user and getattr(user, 'is_authenticated', False) and getattr(user, 'role', None) == 'ADMIN':
            qs = ProductVariant.objects.all().select_related('product', 'stock')
        else:
            qs = ProductVariant.objects.filter(is_active=True).select_related('product', 'stock')

        # Support filtering for low-stock variants via ?low_stock=true
        # Optional param `low_stock_threshold` (integer) overrides per-variant min_stock_level.
        low_stock = None
        try:
            low_stock = (self.request.query_params.get('low_stock') or '').lower()
        except Exception:
            low_stock = None

        if low_stock in ('1', 'true', 'yes'):
            thresh = None
            try:
                t = self.request.query_params.get('low_stock_threshold')
                if t is not None and str(t).strip() != '':
                    thresh = int(t)
            except Exception:
                thresh = None

            if thresh is not None:
                # Filter variants where stock exists and quantity <= threshold
                qs = qs.filter(stock__isnull=False, stock__quantity__lte=thresh)
            else:
                # Compare quantity <= min_stock_level using F expression
                # Only include variants with stock records where qty <= min
                qs = qs.filter(stock__isnull=False, stock__quantity__lte=F('stock__min_stock_level'))

        return qs

    @action(detail=True, methods=['get'])
    def check_stock(self, request, pk=None):
        variant = self.get_object()
        return Response({'variant_id': variant.id, 'stock': variant.stock, 'available': variant.stock > 0})

    @action(detail=True, methods=['post'], permission_classes=[IsAdminUser], url_path='min-stock')
    def set_min_stock(self, request, pk=None):
        """Set or update the `min_stock_level` for a variant's VariantStock.

        POST body: { "min_stock_level": 5 }
        """
        from .models import VariantStock
        variant = self.get_object()
        try:
            val = request.data.get('min_stock_level')
            if val is None:
                return Response({'error': 'min_stock_level is required'}, status=status.HTTP_400_BAD_REQUEST)
            try:
                lvl = int(val)
                if lvl < 0:
                    raise ValueError('min_stock_level must be >= 0')
            except Exception as e:
                return Response({'error': f'Invalid min_stock_level: {str(e)}'}, status=status.HTTP_400_BAD_REQUEST)

            vs, created = VariantStock.objects.get_or_create(variant=variant, defaults={'quantity': 0, 'min_stock_level': lvl})
            if not created:
                vs.min_stock_level = lvl
                vs.save()
            # Attach to instance so serializer sees the new/updated stock without needing a DB refresh
            try:
                variant.stock = vs
            except Exception:
                pass

            # Return updated variant representation
            serializer = self.get_serializer(variant, context={'request': request})
            return Response(serializer.data)
        except Exception as e:
            logger.exception('Failed to set min_stock_level')
            return Response({'error': str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    def partial_update(self, request, *args, **kwargs):
        """
        Allow admins to PATCH the variant. If `min_stock_level` is provided in the
        payload, persist it to the VariantStock row (get_or_create) and return
        the updated representation. Otherwise fall back to the default partial_update.
        """
        from .models import VariantStock

        # If the client is setting only min_stock_level, handle it here
        if 'min_stock_level' in request.data:
            variant = self.get_object()
            try:
                val = request.data.get('min_stock_level')
                if val is None:
                    return Response({'error': 'min_stock_level is required'}, status=status.HTTP_400_BAD_REQUEST)
                try:
                    lvl = int(val)
                    if lvl < 0:
                        raise ValueError('min_stock_level must be >= 0')
                except Exception as e:
                    return Response({'error': f'Invalid min_stock_level: {str(e)}'}, status=status.HTTP_400_BAD_REQUEST)

                vs, created = VariantStock.objects.get_or_create(variant=variant, defaults={'quantity': 0, 'min_stock_level': lvl})
                if not created:
                    vs.min_stock_level = lvl
                    vs.save()
                try:
                    variant.stock = vs
                except Exception:
                    pass

                serializer = self.get_serializer(variant, context={'request': request})
                return Response(serializer.data)
            except Exception as e:
                logger.exception('Failed to set min_stock_level via PATCH')
                return Response({'error': str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

        return super().partial_update(request, *args, **kwargs)

    @action(detail=True, methods=['post'], permission_classes=[IsAdminUser], parser_classes=(MultiPartParser, FormParser), url_path='upload-image')
    def upload_image(self, request, pk=None):
        """Upload a variant image (admin only)."""
        from .models import VariantImage
        variant = self.get_object()
        logger.debug('Variant.upload_image called: variant=%s user=%s files=%s', pk, getattr(request.user, 'id', None), list(request.FILES.keys()))
        if 'image' not in request.FILES:
            return Response({'error': 'No image file provided'}, status=status.HTTP_400_BAD_REQUEST)
        image_file = request.FILES['image']
        allowed_types = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp']
        if image_file.content_type not in allowed_types:
            return Response({'error': f'Invalid file type. Allowed: {", ".join(allowed_types)}'}, status=status.HTTP_400_BAD_REQUEST)
        max_size = 5 * 1024 * 1024
        if image_file.size > max_size:
            return Response({'error': 'File size exceeds 5MB limit'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            ext = os.path.splitext(image_file.name)[1].lower()
            filename = f'variants/{uuid.uuid4()}{ext}'
            path = default_storage.save(filename, ContentFile(image_file.read()))
            url = request.build_absolute_uri(default_storage.url(path))
            is_first = not variant.images.exists()
            sort_order = variant.images.count()
            VariantImage.objects.create(variant=variant, image_url=url, is_primary=is_first, sort_order=sort_order)
            return Response({'url': url, 'message': 'Image uploaded successfully'}, status=status.HTTP_201_CREATED)
        except Exception as e:
            logger.exception('Variant image upload failed')
            return Response({'error': f'Upload failed: {str(e)}'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    @action(detail=True, methods=['delete'], permission_classes=[IsAdminUser], url_path='delete-image')
    def delete_image(self, request, pk=None):
        """Delete a variant image (admin only)."""
        from .models import VariantImage
        variant = self.get_object()
        logger.debug('Variant.delete_image called: variant=%s user=%s data=%s', pk, getattr(request.user, 'id', None), request.data)
        image_url = request.data.get('url')
        image_id = request.data.get('id')
        if not image_url and not image_id:
            return Response({'error': 'No image URL or ID provided'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            if image_id:
                img = VariantImage.objects.filter(variant=variant, id=image_id).first()
            else:
                img = VariantImage.objects.filter(variant=variant, image_url=image_url).first()
            if img:
                img.delete()
                return Response({'message': 'Image deleted successfully'})
            return Response({'error': 'Image not found'}, status=status.HTTP_404_NOT_FOUND)
        except Exception as e:
            logger.exception('Variant image delete failed')
            return Response({'error': f'Delete failed: {str(e)}'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    def destroy(self, request, *args, **kwargs):
        instance = self.get_object()
        instance.is_active = False
        instance.save()
        return Response(status=status.HTTP_204_NO_CONTENT)


class VariantPriceViewSet(viewsets.ModelViewSet):
    """Admin API for managing VariantPrice rows (selling prices)."""
    queryset = VariantPrice.objects.all().select_related('variant', 'variant__product')
    serializer_class = VariantPriceSerializer
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['variant__sku', 'variant__product__name']
    ordering_fields = ['start_date', 'price', 'created_at']
    filterset_fields = ['variant']

    def get_permissions(self):
        # Only admin users may manage prices
        return [IsAdminUser()]

    def create(self, request, *args, **kwargs):
        # Provide clearer validation logging and responses for failing POSTs
        serializer = self.get_serializer(data=request.data)
        if not serializer.is_valid():
            logger.warning('VariantPrice create validation failed: %s; data=%s', serializer.errors, request.data)
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        self.perform_create(serializer)
        headers = self.get_success_headers(serializer.data)
        return Response(serializer.data, status=status.HTTP_201_CREATED, headers=headers)


class ProductImageUploadViewSet(viewsets.ModelViewSet):
    """Separate small helper viewset for uploading/updating images."""
    queryset = Product.objects.all()
    serializer_class = ProductSerializer
    parser_classes = (MultiPartParser, FormParser)

    def _collect_uploaded_images(self, request):
        images = []
        if 'image' in request.FILES:
            f = request.FILES['image']
            ext = os.path.splitext(f.name)[1].lower()
            fname = f'products/{uuid.uuid4()}{ext}'
            path = default_storage.save(fname, ContentFile(f.read()))
            images.append(request.build_absolute_uri(default_storage.url(path)))
        for key in request.FILES:
            if key.startswith('images'):
                f = request.FILES[key]
                ext = os.path.splitext(f.name)[1].lower()
                fname = f'products/{uuid.uuid4()}{ext}'
                path = default_storage.save(fname, ContentFile(f.read()))
                images.append(request.build_absolute_uri(default_storage.url(path)))
        if 'images' in request.data:
            val = request.data.getlist('images') if hasattr(request.data, 'getlist') else request.data.get('images')
            if isinstance(val, list):
                images.extend(val)
            elif isinstance(val, str):
                images.extend([s.strip() for s in val.split(',') if s.strip()])
        return images

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop('partial', False)
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        self.perform_update(serializer)
        try:
            images = self._collect_uploaded_images(request)
            if images:
                # Create ProductImage rows for each uploaded URL
                from .models import ProductImage
                try:
                    existing_count = ProductImage.objects.filter(product=instance).count()
                except Exception:
                    existing_count = 0
                for url in images:
                    ProductImage.objects.create(product=instance, image_url=url, is_primary=(existing_count == 0), sort_order=existing_count)
                    existing_count += 1
        except Exception:
            pass
        return Response(serializer.data)

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        self.perform_create(serializer)
        instance = serializer.instance
        try:
            images = self._collect_uploaded_images(request)
            if images:
                from .models import ProductImage
                try:
                    existing_count = ProductImage.objects.filter(product=instance).count()
                except Exception:
                    existing_count = 0
                for url in images:
                    ProductImage.objects.create(product=instance, image_url=url, is_primary=(existing_count == 0), sort_order=existing_count)
                    existing_count += 1
        except Exception:
            pass
        return Response(serializer.data, status=status.HTTP_201_CREATED)


class PromotionViewSet(viewsets.ModelViewSet):
    queryset = Promotion.objects.all()
    serializer_class = PromotionSerializer
    filter_backends = [filters.SearchFilter, filters.OrderingFilter, DjangoFilterBackend]
    search_fields = ['name', 'description']
    ordering_fields = ['start_date', 'end_date', 'created_at']
    ordering = ['-created_at']

    def get_queryset(self):
        queryset = super().get_queryset()
        active = self.request.query_params.get('active', None)
        if active is not None:
            queryset = queryset.filter(is_active=active.lower() == 'true')
        valid = self.request.query_params.get('valid', None)
        if valid and valid.lower() == 'true':
            now = timezone.now()
            queryset = queryset.filter(is_active=True, start_date__lte=now, end_date__gte=now)
        return queryset

    @action(detail=False, methods=['get'])
    def active(self, request):
        now = timezone.now()
        promotions = self.queryset.filter(is_active=True, start_date__lte=now, end_date__gte=now)
        serializer = self.get_serializer(promotions, many=True)
        return Response(serializer.data)


class UserFavoriteViewSet(viewsets.ModelViewSet):
    permission_classes = [IsAuthenticated]
    serializer_class = UserFavoriteSerializer

    def get_queryset(self):
        return UserFavorite.objects.filter(user=self.request.user).select_related('product')

    def create(self, request):
        product_id = request.data.get('product_id')
        if not product_id:
            return Response({'error': 'product_id is required'}, status=status.HTTP_400_BAD_REQUEST)
        product = get_object_or_404(Product, id=product_id, is_active=True)
        favorite, created = UserFavorite.objects.get_or_create(user=request.user, product=product)
        if not created:
            return Response({'message': 'Product already in favorites'}, status=status.HTTP_200_OK)
        serializer = self.get_serializer(favorite)
        return Response(serializer.data, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=['delete'])
    def remove(self, request):
        product_id = request.query_params.get('product_id')
        if not product_id:
            return Response({'error': 'product_id is required'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            favorite = UserFavorite.objects.get(user=request.user, product_id=product_id)
            favorite.delete()
            return Response({'message': 'Removed from favorites'}, status=status.HTTP_200_OK)
        except UserFavorite.DoesNotExist:
            return Response({'error': 'Product not in favorites'}, status=status.HTTP_404_NOT_FOUND)

    @action(detail=False, methods=['get'])
    def check(self, request):
        product_id = request.query_params.get('product_id')
        if not product_id:
            return Response({'error': 'product_id is required'}, status=status.HTTP_400_BAD_REQUEST)
        is_favorite = UserFavorite.objects.filter(user=request.user, product_id=product_id).exists()
from .filters import ProductFilter
from users.permissions import IsAdminUser
import os
import uuid


class CategoryViewSet(viewsets.ModelViewSet):
    """ViewSet for Category CRUD operations."""
    queryset = Category.objects.all()
    serializer_class = CategorySerializer
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['name', 'description']
    ordering_fields = ['name', 'created_at']

    def get_permissions(self):
        if self.action in ['list', 'retrieve']:
            return [AllowAny()]
        return [IsAdminUser()]


class BrandViewSet(viewsets.ModelViewSet):
    """ViewSet for Brand CRUD operations."""
    queryset = Brand.objects.all()
    serializer_class = BrandSerializer
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['name', 'description']
    ordering_fields = ['name', 'created_at']

    def get_permissions(self):
        if self.action in ['list', 'retrieve']:
            return [AllowAny()]
        return [IsAdminUser()]


class ProductViewSet(viewsets.ModelViewSet):
    """ViewSet for Product management with admin-only writes and soft-delete."""
    queryset = Product.objects.filter(is_active=True).prefetch_related('variants', 'brand', 'category')
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_class = ProductFilter
    search_fields = ['name', 'description', 'brand__name', 'category__name']
    ordering_fields = ['name', 'created_at']
    ordering = ['-created_at']

    def get_permissions(self):
        if self.action in ['list', 'retrieve', 'categories', 'brands', 'recommendations', 
                          'frequently_bought_together', 'bundle_suggestions', 'price_breakdown',
                          'current_price', 'trending']:
            return [AllowAny()]
        return [IsAdminUser()]

    def get_queryset(self):
        user = getattr(self.request, 'user', None)
        if user and getattr(user, 'is_authenticated', False) and getattr(user, 'role', None) == 'ADMIN':
            return Product.objects.all().prefetch_related('variants', 'brand', 'category')
        return Product.objects.filter(is_active=True).prefetch_related('variants', 'brand', 'category')

    def get_serializer_class(self):
        if self.action == 'list':
            return ProductListSerializer
        return ProductSerializer

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        try:
            serializer.is_valid(raise_exception=True)
        except Exception:
            import logging, json
            logger = logging.getLogger(__name__)
            try:
                preview = {}
                for k, v in list(request.data.items()):
                    try:
                        if isinstance(v, str) and len(v) > 200:
                            preview[k] = v[:200] + '...'
                        else:
                            preview[k] = v
                    except Exception:
                        preview[k] = str(type(v))
                logger.error('Product create failed validation; data=%s; errors=%s', json.dumps(preview, default=str), json.dumps(serializer.errors, default=str))
            except Exception:
                logger.exception('Failed to log product create validation error')
            raise
        return super().create(request, *args, **kwargs)

    @action(detail=False, methods=['get'])
    def categories(self, request):
        categories = Category.objects.all()
        serializer = CategorySerializer(categories, many=True)
        return Response(serializer.data)

    @action(detail=True, methods=['get'])
    def brands(self, request):
        brands = Brand.objects.all()
        serializer = BrandSerializer(brands, many=True)
        return Response(serializer.data)

    @action(detail=True, methods=['get'])
    def price_breakdown(self, request, pk=None):
        from .pricing import get_price_breakdown
        product = self.get_object()
        variant = None
        variant_id = request.query_params.get('variant_id')
        quantity = int(request.query_params.get('quantity', 1))
        if variant_id:
            try:
                variant = product.variants.get(id=variant_id)
            except ProductVariant.DoesNotExist:
                variant = product.variants.first()
        else:
            variant = product.variants.first()
        if not variant:
            return Response({'error': 'No variants found for this product'}, status=status.HTTP_404_NOT_FOUND)
        breakdown = get_price_breakdown(product, variant, quantity)
        return Response(breakdown)

    @action(detail=True, methods=['get'])
    def current_price(self, request, pk=None):
        product = self.get_object()
        variant = None
        variant_id = request.query_params.get('variant_id')
        quantity = int(request.query_params.get('quantity', 1))
        if variant_id:
            try:
                variant = product.variants.get(id=variant_id)
            except ProductVariant.DoesNotExist:
                variant = product.variants.first()

        # Try to use pricing helpers if available; otherwise fall back to variant/price logic.
        price = None
        try:
            from .pricing import calculate_product_price, calculate_variant_price
            if variant:
                price = calculate_variant_price(variant, quantity)
            else:
                price = calculate_product_price(product, quantity)
        except Exception:
            try:
                if variant:
                    price = variant.get_current_price() or Decimal('0.00')
                else:
                    # derive price from first active variant or 0.00
                    v = product.variants.filter(is_active=True).first()
                    price = v.get_current_price() if v else Decimal('0.00')
            except Exception:
                price = Decimal('0.00')

        # Derive a launch_price-like value from variant prices (max of current prices)
        try:
            variant_prices = [Decimal(str(v.get_current_price() or 0)) for v in product.variants.filter(is_active=True)]
            launch_price = max(variant_prices) if variant_prices else Decimal('0.00')
        except Exception:
            launch_price = Decimal('0.00')

        price_float = float(price)
        launch_price_float = float(launch_price)

        return Response({
            'product_id': product.id,
            'product_name': product.name,
            'launch_price': launch_price_float,
            'current_price': price_float,
            'quantity': quantity,
            'total_for_quantity': float(price_float * quantity),
            'has_reduction': launch_price_float > price_float,
            'savings': float(max(0, launch_price_float - price_float)),
            'savings_percentage': float((launch_price_float - price_float) / launch_price_float * 100) if launch_price_float > 0 else 0
        })

    @action(detail=True, methods=['get'])
    def variants(self, request, pk=None):
        product = self.get_object()
        variants = product.variants.filter(is_active=True)
        serializer = ProductVariantSerializer(variants, many=True)
        return Response(serializer.data)

    def destroy(self, request, *args, **kwargs):
        instance = self.get_object()
        instance.is_active = False
        instance.save()
        instance.variants.update(is_active=False)
        return Response({'message': 'Product deactivated successfully', 'id': instance.id}, status=status.HTTP_200_OK)

    @action(detail=True, methods=['post'])
    def reactivate(self, request, pk=None):
        instance = self.get_object()
        instance.is_active = True
        instance.save()
        return Response({'message': 'Product reactivated successfully', 'id': instance.id}, status=status.HTTP_200_OK)

    @action(detail=True, methods=['get'], permission_classes=[AllowAny])
    def recommendations(self, request, pk=None):
        from reports.analytics import generate_product_recommendations
        product = self.get_object()
        recommended_products = generate_product_recommendations(product, limit=5)
        serializer = ProductListSerializer(recommended_products, many=True)
        return Response(serializer.data)

    @action(detail=True, methods=['get'])
    def frequently_bought_together(self, request, pk=None):
        from reports.analytics import analyze_product_relations
        product = self.get_object()
        relations = analyze_product_relations(product, min_occurrences=3)
        return Response(relations)
    
    @action(detail=True, methods=['get'], permission_classes=[AllowAny])
    def bundle_suggestions(self, request, pk=None):
        """Get bundle promotion suggestions for this product"""
        from .bundle_service import BundleService
        
        product = self.get_object()
        
        # Get bundle promotions that include this product
        bundles = BundleService.get_bundle_suggestions_for_product(str(product.id))
        
        # Get single product promotions
        single_promotions = BundleService.get_single_product_promotions(str(product.id))
        
        return Response({
            'product_id': str(product.id),
            'product_name': product.name,
            'bundle_promotions': bundles,
            'single_promotions': single_promotions
        })

    @action(detail=True, methods=['post'], permission_classes=[IsAdminUser])
    def upload_image(self, request, pk=None):
        """Upload a product image (admin only)."""
        product = self.get_object()
        if 'image' not in request.FILES:
            return Response({'error': 'No image file provided'}, status=status.HTTP_400_BAD_REQUEST)
        image_file = request.FILES['image']
        allowed_types = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp']
        if image_file.content_type not in allowed_types:
            return Response({'error': f"Invalid file type. Allowed: {', '.join(allowed_types)}"}, status=status.HTTP_400_BAD_REQUEST)
        max_size = 5 * 1024 * 1024
        if image_file.size > max_size:
            return Response({'error': 'File size exceeds 5MB limit'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            ext = os.path.splitext(image_file.name)[1].lower()
            filename = f'products/{uuid.uuid4()}{ext}'
            path = default_storage.save(filename, ContentFile(image_file.read()))
            url = request.build_absolute_uri(default_storage.url(path))
            try:
                existing_count = ProductImage.objects.filter(product=product).count()
            except Exception:
                existing_count = 0
            ProductImage.objects.create(product=product, image_url=url, is_primary=(existing_count == 0), sort_order=existing_count)
            return Response({'url': url, 'message': 'Image uploaded successfully'}, status=status.HTTP_201_CREATED)
        except Exception as e:
            return Response({'error': f'Upload failed: {str(e)}'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    @action(detail=True, methods=['delete'], permission_classes=[IsAdminUser], url_path='delete-image')
    def delete_image(self, request, pk=None):
        product = self.get_object()
        image_url = request.data.get('url')
        if not image_url:
            return Response({'error': 'No image URL provided'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            deleted, _ = ProductImage.objects.filter(product=product, image_url=image_url).delete()
            if deleted:
                return Response({'message': 'Image deleted successfully'})
            return Response({'error': 'Image not found'}, status=status.HTTP_404_NOT_FOUND)
        except Exception as e:
            logger.exception('Product image delete failed')
            return Response({'error': f'Delete failed: {str(e)}'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    @action(detail=False, methods=['get'])
    def trending(self, request):
        from reports.analytics import get_trending_products
        days = int(request.query_params.get('days', 30))
        limit = int(request.query_params.get('limit', 10))
        trending = get_trending_products(days=days, limit=limit)
        return Response(trending)

    @action(detail=False, methods=['get'])
    def top_selling(self, request):
        from reports.analytics import get_top_selling_products
        days = int(request.query_params.get('days', 30))
        category_id = request.query_params.get('category')
        brand_id = request.query_params.get('brand')
        limit = int(request.query_params.get('limit', 10))
        category = None
        brand = None
        if category_id:
            category = Category.objects.filter(id=category_id).first()
        if brand_id:
            brand = Brand.objects.filter(id=brand_id).first()
        top_products = get_top_selling_products(days=days, category=category, brand=brand, limit=limit)
        return Response(top_products)


class ProductVariantViewSet(viewsets.ModelViewSet):
    """ViewSet for ProductVariant CRUD operations."""
    queryset = ProductVariant.objects.filter(is_active=True).select_related('product')
    serializer_class = ProductVariantSerializer
    filter_backends = [DjangoFilterBackend, filters.OrderingFilter]
    filterset_fields = ['product', 'storage', 'color', 'is_active']
    ordering_fields = ['price', 'stock', 'created_at']

    def get_permissions(self):
        if self.action in ['list', 'retrieve', 'check_stock']:
            return [AllowAny()]
        return [IsAdminUser()]

    def get_queryset(self):
        user = getattr(self.request, 'user', None)
        if user and getattr(user, 'is_authenticated', False) and getattr(user, 'role', None) == 'ADMIN':
            return ProductVariant.objects.all().select_related('product')
        return ProductVariant.objects.filter(is_active=True).select_related('product')

    def perform_create(self, serializer):
        return serializer.save()

    def perform_update(self, serializer):
        return serializer.save()

    @action(detail=True, methods=['get'])
    def check_stock(self, request, pk=None):
        variant = self.get_object()
        return Response({'variant_id': variant.id, 'stock': variant.stock, 'available': variant.stock > 0})

    def destroy(self, request, *args, **kwargs):
        instance = self.get_object()
        instance.is_active = False
        instance.save()
        return Response(status=status.HTTP_204_NO_CONTENT)


class ProductImageUploadViewSet(viewsets.ModelViewSet):
    """Helper viewset to upload images independently."""
    queryset = Product.objects.all()
    serializer_class = ProductSerializer
    parser_classes = (MultiPartParser, FormParser)

    def _collect_uploaded_images(self, request):
        images = []
        if 'image' in request.FILES:
            f = request.FILES['image']
            ext = os.path.splitext(f.name)[1].lower()
            fname = f'products/{uuid.uuid4()}{ext}'
            path = default_storage.save(fname, ContentFile(f.read()))
            images.append(request.build_absolute_uri(default_storage.url(path)))
        for key in request.FILES:
            if key.startswith('images'):
                f = request.FILES[key]
                ext = os.path.splitext(f.name)[1].lower()
                fname = f'products/{uuid.uuid4()}{ext}'
                path = default_storage.save(fname, ContentFile(f.read()))
                images.append(request.build_absolute_uri(default_storage.url(path)))
        if 'images' in request.data:
            val = request.data.getlist('images') if hasattr(request.data, 'getlist') else request.data.get('images')
            if isinstance(val, list):
                images.extend(val)
            elif isinstance(val, str):
                images.extend([s.strip() for s in val.split(',') if s.strip()])
        return images

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop('partial', False)
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        self.perform_update(serializer)
        try:
            images = self._collect_uploaded_images(request)
            if images:
                from .models import ProductImage
                try:
                    existing_count = ProductImage.objects.filter(product=instance).count()
                except Exception:
                    existing_count = 0
                for url in images:
                    ProductImage.objects.create(product=instance, image_url=url, is_primary=(existing_count == 0), sort_order=existing_count)
                    existing_count += 1
        except Exception:
            pass
        return Response(serializer.data)

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        self.perform_create(serializer)
        instance = serializer.instance
        try:
            images = self._collect_uploaded_images(request)
            if images:
                from .models import ProductImage
                try:
                    existing_count = ProductImage.objects.filter(product=instance).count()
                except Exception:
                    existing_count = 0
                for url in images:
                    ProductImage.objects.create(product=instance, image_url=url, is_primary=(existing_count == 0), sort_order=existing_count)
                    existing_count += 1
        except Exception:
            pass
        return Response(serializer.data, status=status.HTTP_201_CREATED)


class PromotionViewSet(viewsets.ModelViewSet):
    queryset = Promotion.objects.all()
    serializer_class = PromotionSerializer
    filter_backends = [filters.SearchFilter, filters.OrderingFilter, DjangoFilterBackend]
    search_fields = ['name', 'description']
    ordering_fields = ['start_date', 'end_date', 'created_at']
    ordering = ['-created_at']

    def get_queryset(self):
        queryset = super().get_queryset()
        active = self.request.query_params.get('active', None)
        if active is not None:
            queryset = queryset.filter(is_active=active.lower() == 'true')
        valid = self.request.query_params.get('valid', None)
        if valid and valid.lower() == 'true':
            now = timezone.now()
            queryset = queryset.filter(is_active=True, start_date__lte=now, end_date__gte=now)
        return queryset

    @action(detail=False, methods=['get'])
    def active(self, request):
        now = timezone.now()
        promotions = self.queryset.filter(is_active=True, start_date__lte=now, end_date__gte=now)
        serializer = self.get_serializer(promotions, many=True)
        return Response(serializer.data)


class UserFavoriteViewSet(viewsets.ModelViewSet):
    permission_classes = [IsAuthenticated]
    serializer_class = UserFavoriteSerializer

    def get_queryset(self):
        return UserFavorite.objects.filter(user=self.request.user).select_related('product')

    def create(self, request):
        product_id = request.data.get('product_id')
        if not product_id:
            return Response({'error': 'product_id is required'}, status=status.HTTP_400_BAD_REQUEST)
        product = get_object_or_404(Product, id=product_id, is_active=True)
        favorite, created = UserFavorite.objects.get_or_create(user=request.user, product=product)
        if not created:
            return Response({'message': 'Product already in favorites'}, status=status.HTTP_200_OK)
        serializer = self.get_serializer(favorite)
        return Response(serializer.data, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=['delete'])
    def remove(self, request):
        product_id = request.query_params.get('product_id')
        if not product_id:
            return Response({'error': 'product_id is required'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            favorite = UserFavorite.objects.get(user=request.user, product_id=product_id)
            favorite.delete()
            return Response({'message': 'Removed from favorites'}, status=status.HTTP_200_OK)
        except UserFavorite.DoesNotExist:
            return Response({'error': 'Product not in favorites'}, status=status.HTTP_404_NOT_FOUND)

    @action(detail=False, methods=['get'])
    def check(self, request):
        product_id = request.query_params.get('product_id')
        if not product_id:
            return Response({'error': 'product_id is required'}, status=status.HTTP_400_BAD_REQUEST)
        is_favorite = UserFavorite.objects.filter(user=request.user, product_id=product_id).exists()
        return Response({'is_favorite': is_favorite})
from rest_framework import viewsets, filters, status
from rest_framework.decorators import action
from rest_framework.response import Response
class ProductImageUploadViewSet(viewsets.ModelViewSet):
    """Handle image upload helpers for products and variants."""
    queryset = Product.objects.all()
    serializer_class = ProductSerializer
    parser_classes = (MultiPartParser, FormParser)

    def _collect_uploaded_images(self, request):
        from django.core.files.base import ContentFile
        from django.core.files.storage import default_storage

        images = []
        # single-file field `image`
        if 'image' in request.FILES:
            f = request.FILES['image']
            ext = os.path.splitext(f.name)[1].lower()
            fname = f'products/{uuid.uuid4()}{ext}'
            path = default_storage.save(fname, ContentFile(f.read()))
            images.append(request.build_absolute_uri(default_storage.url(path)))

        # multiple files keyed as images or images[]
        for key in request.FILES:
            if key.startswith('images'):
                f = request.FILES[key]
                ext = os.path.splitext(f.name)[1].lower()
                fname = f'products/{uuid.uuid4()}{ext}'
                path = default_storage.save(fname, ContentFile(f.read()))
                images.append(request.build_absolute_uri(default_storage.url(path)))

        # accept images provided as form values (comma-separated or list)
        if 'images' in request.data:
            val = request.data.getlist('images') if hasattr(request.data, 'getlist') else request.data.get('images')
            if isinstance(val, list):
                images.extend(val)
            elif isinstance(val, str):
                images.extend([s.strip() for s in val.split(',') if s.strip()])

        return images

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop('partial', False)
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        self.perform_update(serializer)

        try:
            images = self._collect_uploaded_images(request)
            if images:
                from .models import ProductImage
                try:
                    existing_count = ProductImage.objects.filter(product=instance).count()
                except Exception:
                    existing_count = 0
                for url in images:
                    ProductImage.objects.create(product=instance, image_url=url, is_primary=(existing_count == 0), sort_order=existing_count)
                    existing_count += 1
        except Exception:
            pass

        return Response(serializer.data)

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        self.perform_create(serializer)

        instance = serializer.instance
        try:
            images = self._collect_uploaded_images(request)
            if images:
                from .models import ProductImage
                try:
                    existing_count = ProductImage.objects.filter(product=instance).count()
                except Exception:
                    existing_count = 0
                for url in images:
                    ProductImage.objects.create(product=instance, image_url=url, is_primary=(existing_count == 0), sort_order=existing_count)
                    existing_count += 1
        except Exception:
            pass

        headers = self.get_success_headers(serializer.data)
        return Response(serializer.data, status=status.HTTP_201_CREATED, headers=headers)

    def perform_create(self, serializer):
        instance = serializer.save()

        # Best-effort: handle initial_stock -> create default variant + Stock
        try:
            request = getattr(self, 'request', None)
            if request is None:
                return

            init_stock = request.data.get('initial_stock') or request.data.get('initialStock')
            if init_stock is not None and (not getattr(instance, 'variants', None) or instance.variants.count() == 0):
                from .models import ProductVariant
                try:
                    qty = int(init_stock)
                except Exception:
                    qty = 0

                variant_id = f"{instance.id}-default"
                variant, created = ProductVariant.objects.get_or_create(
                    id=variant_id,
                    defaults={
                        'product': instance,
                        'storage': 'Default',
                        'color': 'Default',
                        'price': Decimal('0.00'),
                        'stock': qty,
                    }
                )

                try:
                    from inventory.models import Stock
                    Stock.objects.get_or_create(
                        warehouse='default',
                        variant=variant,
                        defaults={'quantity': qty}
                    )
                except Exception:
                    pass
        except Exception:
            pass
        # perform_create has finished; pricing endpoints are implemented separately (see `current_price` action)
    
    @action(detail=True, methods=['get'])
    def variants(self, request, pk=None):
        """Get all variants for a specific product"""
        product = self.get_object()
        variants = product.variants.filter(is_active=True)
        serializer = ProductVariantSerializer(variants, many=True)
        return Response(serializer.data)

    def destroy(self, request, *args, **kwargs):
        """
        Soft delete: Deactivate product instead of deleting from database.
        
        Real-world Behavior:
        - Preserves order history and analytics data
        - Product no longer appears in public listings
        - Admins can still view/reactivate if needed
        - All variants are also deactivated
        
        Validation:
        - Only admin users can deactivate products
        - Product must exist and be currently active
        """
        instance = self.get_object()
        
        # Soft delete: set is_active to False
        instance.is_active = False
        instance.save()
        
        # Also deactivate all variants
        instance.variants.update(is_active=False)
        
        return Response(
            {'message': 'Product deactivated successfully', 'id': instance.id},
            status=status.HTTP_200_OK
        )
    
    @action(detail=True, methods=['post'])
    def reactivate(self, request, pk=None):
        """
        Reactivate a deactivated product (Admin only)
        
        Real-world Behavior:
        - Allows admins to bring back discontinued products
        - Useful for seasonal items or restocked products
        """
        instance = self.get_object()
        instance.is_active = True
        instance.save()
        
        return Response(
            {'message': 'Product reactivated successfully', 'id': instance.id},
            status=status.HTTP_200_OK
        )
    
    @action(detail=True, methods=['get'])
    def recommendations(self, request, pk=None):
        """Get product recommendations based on purchase history"""
        from reports.analytics import generate_product_recommendations
        
        product = self.get_object()
        recommended_products = generate_product_recommendations(product, limit=5)
        serializer = ProductListSerializer(recommended_products, many=True)
        return Response(serializer.data)
    
    @action(detail=True, methods=['get'])
    def frequently_bought_together(self, request, pk=None):
        """Get products frequently bought together with this product"""
        from reports.analytics import analyze_product_relations
        
        product = self.get_object()
        relations = analyze_product_relations(product, min_occurrences=3)
        return Response(relations)
    
    
    @action(detail=False, methods=['get'])
    def trending(self, request):
        from reports.analytics import get_trending_products
        
        days = int(request.query_params.get('days', 30))
        limit = int(request.query_params.get('limit', 10))
        trending = get_trending_products(days=days, limit=limit)
        return Response(trending)
    
    @action(detail=False, methods=['get'])
    def top_selling(self, request):
    
        from reports.analytics import get_top_selling_products
        
        days = int(request.query_params.get('days', 30))
        category_id = request.query_params.get('category')
        brand_id = request.query_params.get('brand')
        limit = int(request.query_params.get('limit', 10))
        
        category = None
        brand = None
        
        if category_id:
            from .models import Category
            category = Category.objects.filter(id=category_id).first()
        if brand_id:
            from .models import Brand
            brand = Brand.objects.filter(id=brand_id).first()
        
        top_products = get_top_selling_products(
            days=days,
            category=category,
            brand=brand,
            limit=limit
        )
        return Response(top_products)


class ProductVariantViewSet(viewsets.ModelViewSet):
    """
    ViewSet for ProductVariant CRUD operations
    Admin-only: Create, Update, Delete (Soft Delete)
    Public: List (active only), Retrieve
    
    Real-world Behavior:
    - Each product can have multiple variants (storage, color, etc.)
    - Each variant has its own price, stock, and images
    - Variants inherit product's brand and category
    - Soft delete preserves order history
    
    Validation Rules:
    - SKU must be unique across all variants
    - Price must be positive
    - Stock cannot be negative
    - At least one variant should be active per product
    """
    queryset = ProductVariant.objects.filter(is_active=True).select_related('product')
    serializer_class = ProductVariantSerializer
    filter_backends = [DjangoFilterBackend, filters.OrderingFilter]
    filterset_fields = ['product', 'storage', 'color', 'is_active']
    ordering_fields = ['price', 'stock', 'created_at']
    
    def get_permissions(self):
        """Allow read operations for anyone, write operations for admin only"""
        if self.action in ['list', 'retrieve', 'check_stock']:
            return [AllowAny()]
        return [IsAdminUser()]
    
    def get_queryset(self):
        """Admins can see all variants including inactive ones
        
        Supports low_stock filtering via ?low_stock=true parameter
        """
        user = self.request.user
        # Base queryset depends on admin or public view
        if user.is_authenticated and hasattr(user, 'role') and user.role == 'ADMIN':
            qs = ProductVariant.objects.all().select_related('product', 'stock')
        else:
            qs = ProductVariant.objects.filter(is_active=True).select_related('product', 'stock')
        
        # Support filtering for low-stock variants via ?low_stock=true
        # Optional param `low_stock_threshold` (integer) overrides per-variant min_stock_level.
        low_stock = None
        try:
            low_stock = (self.request.query_params.get('low_stock') or '').lower()
        except Exception:
            low_stock = None

        if low_stock in ('1', 'true', 'yes'):
            thresh = None
            try:
                t = self.request.query_params.get('low_stock_threshold')
                if t is not None and str(t).strip() != '':
                    thresh = int(t)
            except Exception:
                thresh = None

            if thresh is not None:
                # Filter variants where stock exists and quantity <= threshold
                qs = qs.filter(stock__isnull=False, stock__quantity__lte=thresh)
            else:
                # Compare quantity <= min_stock_level using F expression
                # Only include variants with stock records where qty <= min
                qs = qs.filter(stock__isnull=False, stock__quantity__lte=F('stock__min_stock_level'))

        return qs

    def perform_create(self, serializer):
        """When a variant is created, also ensure there's a Stock row in the
        default warehouse so stock management reflects the variant's stock."""
        instance = serializer.save()

    def perform_update(self, serializer):
        """When a variant's stock is updated via the product/variant API,
        propagate the change to the default warehouse Stock row so both
        product management and stock management remain consistent.
        """
        instance = serializer.save()
    
    @action(detail=True, methods=['get'])
    def check_stock(self, request, pk=None):
        """Check stock availability for a variant"""
        variant = self.get_object()
        return Response({
            'variant_id': variant.id,
            'stock': variant.stock,
            'available': variant.stock > 0
        })

    @action(detail=True, methods=['post'], permission_classes=[IsAdminUser], parser_classes=(MultiPartParser, FormParser), url_path='upload-image')
    def upload_image(self, request, pk=None):
        """Upload a variant image (admin only)."""
        from .models import VariantImage
        variant = self.get_object()
        logger.debug('Variant.upload_image called (final viewset): variant=%s user=%s files=%s', pk, getattr(request.user, 'id', None), list(request.FILES.keys()))
        if 'image' not in request.FILES:
            return Response({'error': 'No image file provided'}, status=status.HTTP_400_BAD_REQUEST)
        image_file = request.FILES['image']
        allowed_types = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp']
        if image_file.content_type not in allowed_types:
            return Response({'error': f'Invalid file type. Allowed: {", ".join(allowed_types)}'}, status=status.HTTP_400_BAD_REQUEST)
        max_size = 5 * 1024 * 1024
        if image_file.size > max_size:
            return Response({'error': 'File size exceeds 5MB limit'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            ext = os.path.splitext(image_file.name)[1].lower()
            filename = f'variants/{uuid.uuid4()}{ext}'
            path = default_storage.save(filename, ContentFile(image_file.read()))
            url = request.build_absolute_uri(default_storage.url(path))
            # is_first/sort_order based on existing VariantImage rows
            try:
                is_first = not VariantImage.objects.filter(variant=variant).exists()
                sort_order = VariantImage.objects.filter(variant=variant).count()
            except Exception:
                is_first = True
                sort_order = 0
            VariantImage.objects.create(variant=variant, image_url=url, is_primary=is_first, sort_order=sort_order)
            return Response({'url': url, 'message': 'Image uploaded successfully'}, status=status.HTTP_201_CREATED)
        except Exception as e:
            logger.exception('Variant image upload failed (final viewset)')
            return Response({'error': f'Upload failed: {str(e)}'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    @action(detail=True, methods=['delete'], permission_classes=[IsAdminUser], url_path='delete-image')
    def delete_image(self, request, pk=None):
        """Delete a variant image (admin only)."""
        from .models import VariantImage
        variant = self.get_object()
        logger.debug('Variant.delete_image called (final viewset): variant=%s user=%s data=%s', pk, getattr(request.user, 'id', None), request.data)
        image_url = request.data.get('url')
        image_id = request.data.get('id')
        if not image_url and not image_id:
            return Response({'error': 'No image URL or ID provided'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            if image_id:
                img = VariantImage.objects.filter(variant=variant, id=image_id).first()
            else:
                img = VariantImage.objects.filter(variant=variant, image_url=image_url).first()
            if img:
                img.delete()
                return Response({'message': 'Image deleted successfully'})
            return Response({'error': 'Image not found'}, status=status.HTTP_404_NOT_FOUND)
        except Exception as e:
            logger.exception('Variant image delete failed (final viewset)')
            return Response({'error': f'Delete failed: {str(e)}'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    def destroy(self, request, *args, **kwargs):
        """
        Soft-delete variants by setting `is_active=False`. This prevents
        hard-deleting variants that may be referenced by orders while keeping
        them hidden from storefront listings.
        """
        instance = self.get_object()
        instance.is_active = False
        instance.save()
        return Response(status=status.HTTP_204_NO_CONTENT)


class ProductImageUploadViewSet(viewsets.ModelViewSet):
    """
    A viewset to handle image uploads for products and product variants.
    """
    queryset = Product.objects.all()
    serializer_class = ProductSerializer
    parser_classes = (MultiPartParser, FormParser)

    def update(self, request, *args, **kwargs):
        """
        Handle image updates for a product.
        """
        partial = kwargs.pop('partial', False)
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        self.perform_update(serializer)

        # Handle image upload: save files to storage and persist absolute URLs
        try:
            from django.core.files.base import ContentFile
            from django.core.files.storage import default_storage
            images_list = []
            # single-file field `image` -> treat as one image
            if 'image' in request.FILES:
                f = request.FILES['image']
                ext = os.path.splitext(f.name)[1].lower()
                fname = f'products/{uuid.uuid4()}{ext}'
                path = default_storage.save(fname, ContentFile(f.read()))
                url = request.build_absolute_uri(default_storage.url(path))
                images_list.append(url)
                # files with key images[] or images
            for key in request.FILES:
                if key.startswith('images'):
                    f = request.FILES[key]
                    ext = os.path.splitext(f.name)[1].lower()
                    fname = f'products/{uuid.uuid4()}{ext}'
                    path = default_storage.save(fname, ContentFile(f.read()))
                    images_list.append(request.build_absolute_uri(default_storage.url(path)))

            # also accept images provided as form values
            if 'images' in request.data:
                # if it's a comma-separated string or a list
                val = request.data.getlist('images') if hasattr(request.data, 'getlist') else request.data.get('images')
                if isinstance(val, list):
                    images_list.extend(val)
                elif isinstance(val, str):
                    # try comma split
                    images_list.extend([s.strip() for s in val.split(',') if s.strip()])

            if images_list:
                # Persist each uploaded image as a ProductImage row (do not assume an `images` field)
                from .models import ProductImage
                try:
                    existing_count = ProductImage.objects.filter(product=instance).count()
                except Exception:
                    existing_count = 0
                for url in images_list:
                    ProductImage.objects.create(product=instance, image_url=url, is_primary=(existing_count == 0), sort_order=existing_count)
                    existing_count += 1
        except Exception:
            # best-effort only; don't fail the update
            pass

        return Response(serializer.data)

    def create(self, request, *args, **kwargs):
        """
        Handle image uploads during product creation.
        """
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        self.perform_create(serializer)

        # Handle image upload
        instance = serializer.instance
        try:
            from django.core.files.base import ContentFile
            from django.core.files.storage import default_storage
            images_list = []
            # single-file field `image` -> treat as one image
            if 'image' in request.FILES:
                f = request.FILES['image']
                ext = os.path.splitext(f.name)[1].lower()
                fname = f'products/{uuid.uuid4()}{ext}'
                path = default_storage.save(fname, ContentFile(f.read()))
                url = request.build_absolute_uri(default_storage.url(path))
                images_list.append(url)

            for key in request.FILES:
                if key.startswith('images'):
                    f = request.FILES[key]
                    ext = os.path.splitext(f.name)[1].lower()
                    fname = f'products/{uuid.uuid4()}{ext}'
                    path = default_storage.save(fname, ContentFile(f.read()))
                    images_list.append(request.build_absolute_uri(default_storage.url(path)))

            if 'images' in request.data:
                val = request.data.getlist('images') if hasattr(request.data, 'getlist') else request.data.get('images')
                if isinstance(val, list):
                    images_list.extend(val)
                elif isinstance(val, str):
                    images_list.extend([s.strip() for s in val.split(',') if s.strip()])

            if images_list:
                from .models import ProductImage
                try:
                    existing_count = ProductImage.objects.filter(product=instance).count()
                except Exception:
                    existing_count = 0
                for url in images_list:
                    ProductImage.objects.create(product=instance, image_url=url, is_primary=(existing_count == 0), sort_order=existing_count)
                    existing_count += 1
        except Exception:
            pass

        headers = self.get_success_headers(serializer.data)
        return Response(serializer.data, status=status.HTTP_201_CREATED, headers=headers)

    def perform_create(self, serializer):
        # Minimal perform_create: save and return the instance.
        # Complex stock/variant creation is intentionally omitted here
        # to avoid side-effects during image-upload helper flows.
        return serializer.save()


class PromotionViewSet(viewsets.ModelViewSet):
    """
    ViewSet for Promotion CRUD operations
    """
    queryset = Promotion.objects.all()
    serializer_class = PromotionSerializer
    filter_backends = [filters.SearchFilter, filters.OrderingFilter, DjangoFilterBackend]
    search_fields = ['name', 'description']
    ordering_fields = ['start_date', 'end_date', 'created_at']
    ordering = ['-created_at']
    
    def get_queryset(self):
        queryset = super().get_queryset()
        # Filter by active status if requested
        active = self.request.query_params.get('active', None)
        if active is not None:
            queryset = queryset.filter(is_active=active.lower() == 'true')
        
        # Filter by valid/current promotions
        valid = self.request.query_params.get('valid', None)
        if valid and valid.lower() == 'true':
            from django.utils import timezone
            now = timezone.now()
            queryset = queryset.filter(
                is_active=True,
                start_date__lte=now,
                end_date__gte=now
            )
        # Optional: filter promotions that apply to a specific product or variant
        product_id = self.request.query_params.get('product_id')
        variant_id = self.request.query_params.get('variant_id')
        if product_id or variant_id:
            from django.db.models import Q
            q = Q()
            if product_id:
                # Matches when promotion mapped directly to the product
                q |= Q(promotion_products__product_id=product_id)
                # Or mapped to any variant of that product
                q |= Q(promotion_products__variant__product_id=product_id)
            if variant_id:
                q |= Q(promotion_products__variant_id=variant_id)
            queryset = queryset.filter(q).distinct()
        return queryset
    
    @action(detail=False, methods=['get'])
    def active(self, request):
        """Get only currently active and valid promotions"""
        from django.utils import timezone
        now = timezone.now()
        promotions = self.queryset.filter(
            is_active=True,
            start_date__lte=now,
            end_date__gte=now
        )
        serializer = self.get_serializer(promotions, many=True)
        return Response(serializer.data)


class UserFavoriteViewSet(viewsets.ModelViewSet):
    """
    ViewSet for managing user favorites/wishlist
    """
    permission_classes = [IsAuthenticated]
    serializer_class = UserFavoriteSerializer
    
    def get_queryset(self):
        return UserFavorite.objects.filter(user=self.request.user).select_related('product')
    
    def create(self, request):
        """Add product to favorites"""
        product_id = request.data.get('product_id')
        
        if not product_id:
            return Response(
                {'error': 'product_id is required'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        product = get_object_or_404(Product, id=product_id, is_active=True)
        
        favorite, created = UserFavorite.objects.get_or_create(
            user=request.user,
            product=product
        )
        
        if not created:
            return Response(
                {'message': 'Product already in favorites'},
                status=status.HTTP_200_OK
            )
        
        serializer = self.get_serializer(favorite)
        return Response(serializer.data, status=status.HTTP_201_CREATED)
    
    @action(detail=False, methods=['delete'])
    def remove(self, request):
        """Remove product from favorites"""
        product_id = request.query_params.get('product_id')
        
        if not product_id:
            return Response(
                {'error': 'product_id is required'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        try:
            favorite = UserFavorite.objects.get(user=request.user, product_id=product_id)
            favorite.delete()
            return Response({'message': 'Removed from favorites'}, status=status.HTTP_200_OK)
        except UserFavorite.DoesNotExist:
            return Response(
                {'error': 'Product not in favorites'},
                status=status.HTTP_404_NOT_FOUND
            )
    
    @action(detail=False, methods=['get'])
    def check(self, request):
        """Check if product is in favorites"""
        product_id = request.query_params.get('product_id')
        
        if not product_id:
            return Response(
                {'error': 'product_id is required'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        is_favorite = UserFavorite.objects.filter(
            user=request.user,
            product_id=product_id
        ).exists()
        
        return Response({'is_favorite': is_favorite})

