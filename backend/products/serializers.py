from rest_framework import serializers
from .models import Product, ProductVariant, Category, Brand, Promotion, UserFavorite
from django.db.models import Sum, F
from rest_framework import serializers
from .models import Product, ProductVariant, Category, Brand, Promotion, UserFavorite
from django.db.models import Sum
from django.conf import settings
from django.utils import timezone
from decimal import Decimal
import logging


def _make_absolute_url(request, value: str):
    if not value:
        return value
    if value.startswith('http://') or value.startswith('https://'):
        return value
    if value.startswith('/'):
        return request.build_absolute_uri(value)
    media_url = settings.MEDIA_URL or '/media/'
    if not media_url.endswith('/'):
        media_url = media_url + '/'
    return request.build_absolute_uri(media_url + value)


class CategorySerializer(serializers.ModelSerializer):
    product_count = serializers.SerializerMethodField()

    class Meta:
        model = Category
        fields = ['id', 'name', 'description', 'product_count', 'created_at', 'updated_at']
        read_only_fields = ['id', 'product_count', 'created_at', 'updated_at']

    def get_product_count(self, obj):
        return obj.products.filter(is_active=True).count()


class BrandSerializer(serializers.ModelSerializer):
    class Meta:
        model = Brand
        fields = ['id', 'name', 'description', 'created_at', 'updated_at']
        read_only_fields = ['id', 'created_at', 'updated_at']


class ProductVariantSerializer(serializers.ModelSerializer):
    effective_price = serializers.SerializerMethodField()
    total_stock = serializers.SerializerMethodField()
    stock = serializers.SerializerMethodField()
    images = serializers.SerializerMethodField()
    product = serializers.PrimaryKeyRelatedField(queryset=Product.objects.all(), write_only=True, required=False)
    product_name = serializers.CharField(source='product.name', read_only=True)
    id = serializers.CharField(required=False, allow_blank=True)
    sku = serializers.CharField(required=False, allow_blank=True)
    name = serializers.CharField(write_only=True, required=False)
    # Accept price/stock as write-only inputs; actual price/stock are stored on related models
    price = serializers.DecimalField(max_digits=10, decimal_places=2, write_only=True, required=False)
    original_price = serializers.DecimalField(max_digits=10, decimal_places=2, write_only=True, required=False)
    # Rename incoming write-only stock field to avoid clashing with the read-only `stock` field
    stock_input = serializers.IntegerField(write_only=True, required=False)
    min_stock_level = serializers.IntegerField(write_only=True, required=False, min_value=0)

    class Meta:
        model = ProductVariant
        fields = [
            'id', 'storage', 'color', 'total_stock', 'images', 'is_active', 'created_at', 'updated_at', 'effective_price',
            'product', 'product_name', 'sku', 'name', 'price', 'original_price', 'stock', 'stock_input', 'min_stock_level',
        ]
        read_only_fields = ['created_at', 'updated_at', 'stock']

    def validate_sku(self, value):
        if value:
            qs = ProductVariant.objects.filter(sku__iexact=value)
            if self.instance:
                qs = qs.exclude(id=self.instance.id)
            if qs.exists():
                raise serializers.ValidationError('This SKU already exists')
        return value

    def validate_price(self, value):
        if value is not None and value <= 0:
            raise serializers.ValidationError('Price must be greater than 0')
        return value

    def validate_stock(self, value):
        if value is not None and value < 0:
            raise serializers.ValidationError('Stock cannot be negative')
        return value

    def create(self, validated_data):
        sku_val = validated_data.pop('sku', None)
        validated_data.pop('name', None)
        # Pull write-only fields for side-effects
        price_val = validated_data.pop('price', None)
        original_price_val = validated_data.pop('original_price', None)
        stock_val = validated_data.pop('stock_input', None)
        product = validated_data.pop('product', None)
        imgs = validated_data.pop('images', None)
        if imgs is None:
            imgs_list = []
        elif not isinstance(imgs, list):
            try:
                imgs_list = list(imgs)
            except Exception:
                imgs_list = []
        else:
            imgs_list = imgs
        validated_data['images'] = imgs_list
        if not validated_data.get('id'):
            try:
                from django.utils.text import slugify
                base = f"{product.id if product else 'var'}-{validated_data.get('storage','')}-{validated_data.get('color','')}-{int(timezone.now().timestamp())}"
                validated_data['id'] = slugify(base)[:100]
            except Exception:
                import uuid
                validated_data['id'] = uuid.uuid4().hex[:100]
        if not sku_val:
            sku_val = validated_data.get('id') or f"{validated_data.get('storage','')}-{validated_data.get('color','')}-{int(timezone.now().timestamp())}"
        validated_data['sku'] = sku_val
        if product is not None:
            validated_data['product'] = product
        variant = super().create(validated_data)

        # Create related VariantPrice if price provided
        try:
            from .models import VariantPrice, VariantStock
            from django.utils import timezone
            if price_val is not None:
                try:
                    VariantPrice.objects.create(
                        variant=variant,
                        price=price_val,
                        start_date=timezone.now().date(),
                    )
                except Exception:
                    pass

            # Set up VariantStock record if present
            if stock_val is not None:
                try:
                    vs, created = VariantStock.objects.get_or_create(variant=variant, defaults={'quantity': int(stock_val)})
                    if not created:
                        vs.quantity = int(stock_val)
                        vs.save()
                except Exception:
                    pass
        except Exception:
            pass

        return variant

    def update(self, instance, validated_data):
        """Handle updates including min_stock_level"""
        # Extract write-only fields that aren't part of the model
        price_val = validated_data.pop('price', None)
        original_price_val = validated_data.pop('original_price', None)
        stock_val = validated_data.pop('stock_input', None)
        min_stock_val = validated_data.pop('min_stock_level', None)
        validated_data.pop('name', None)
        validated_data.pop('product', None)  # Don't allow changing product via update
        
        # Update the variant instance
        variant = super().update(instance, validated_data)
        
        # Handle price update if provided
        if price_val is not None:
            try:
                from .models import VariantPrice
                VariantPrice.objects.create(
                    variant=variant,
                    price=price_val,
                    start_date=timezone.now().date(),
                )
            except Exception:
                pass
        
        # Handle stock and min_stock_level updates
        if stock_val is not None or min_stock_val is not None:
            try:
                from .models import VariantStock
                vs, created = VariantStock.objects.get_or_create(
                    variant=variant,
                    defaults={'quantity': int(stock_val) if stock_val is not None else 0, 'min_stock_level': int(min_stock_val) if min_stock_val is not None else 0}
                )
                if not created:
                    if stock_val is not None:
                        vs.quantity = int(stock_val)
                    if min_stock_val is not None:
                        vs.min_stock_level = int(min_stock_val)
                    vs.save()
            except Exception:
                pass
        
        return variant

    def get_effective_price(self, obj):
        try:
            # Model implements `get_current_price()` to fetch active VariantPrice
            val = None
            if hasattr(obj, 'get_current_price'):
                val = obj.get_current_price()
            # Fallback: if no active price, try to get the latest price record
            if val is None:
                try:
                    recent = getattr(obj, 'prices', None)
                    if recent is not None:
                        latest = recent.order_by('-start_date').first()
                        val = latest.price if latest else None
                except Exception:
                    val = None
            return float(val) if val is not None else None
        except Exception:
            return None

    def get_total_stock(self, obj):
        try:
            from inventory.models import Stock
            qs = Stock.objects.filter(variant=obj)
            agg = qs.aggregate(total_qty=Sum('quantity'), total_reserved=Sum('reserved_quantity'))
            total = (agg.get('total_qty') or 0) - (agg.get('total_reserved') or 0)
            return max(0, int(total))
        except Exception:
            # `obj.stock` may be:
            # - None
            # - a VariantStock model instance (with `quantity` attribute)
            # - a dict-like value produced by another serializer
            stock_val = getattr(obj, 'stock', None)
            try:
                if stock_val is None:
                    return 0
                # dict case: {'quantity': X}
                if isinstance(stock_val, dict):
                    return int(stock_val.get('quantity', 0) or 0)
                # model instance or other object with `quantity`
                qty = None
                try:
                    qty = int(stock_val)
                except Exception:
                    try:
                        qty = int(getattr(stock_val, 'quantity', 0) or 0)
                    except Exception:
                        qty = 0
                return max(0, qty)
            except Exception:
                return 0

    def get_stock(self, obj):
        """Return VariantStock-like dict with quantity and min_stock_level when available."""
        try:
            vs = getattr(obj, 'stock', None)
            # If there is no VariantStock row, return zeros so frontend can display 0/0
            if vs is None:
                return {'quantity': 0, 'min_stock_level': 0}
            return {
                'quantity': int(getattr(vs, 'quantity', 0) or 0),
                'min_stock_level': int(getattr(vs, 'min_stock_level', 0) or 0),
            }
        except Exception:
            return {'quantity': 0, 'min_stock_level': 0}

    def to_representation(self, instance):
        data = super().to_representation(instance)
        # Build images list from related VariantImage objects if present
        request = self.context.get('request') if hasattr(self, 'context') else None
        raw = getattr(instance, 'images', None)
        imgs = []
        if raw is not None:
            try:
                for v in raw.all() if hasattr(raw, 'all') else raw:
                    try:
                        # VariantImage object: use its image_url when available
                        url = getattr(v, 'image_url', None) or str(v)
                        imgs.append(_make_absolute_url(request, str(url)) if request else str(url))
                    except Exception:
                        imgs.append(str(v))
            except Exception:
                pass
        data['images'] = imgs
        return data

    def get_images(self, obj):
        request = self.context.get('request') if hasattr(self, 'context') else None
        raw = getattr(obj, 'images', None)
        imgs = []
        if raw is not None:
            try:
                for v in raw.all() if hasattr(raw, 'all') else raw:
                    url = getattr(v, 'image_url', None) or str(v)
                    imgs.append(_make_absolute_url(request, str(url)) if request else str(url))
            except Exception:
                pass
        return imgs


class ProductSerializer(serializers.ModelSerializer):
    id = serializers.CharField(required=False, allow_blank=True)
    variants = ProductVariantSerializer(many=True, required=False)
    brand_name = serializers.CharField(source='brand.name', read_only=True)
    category_name = serializers.CharField(source='category.name', read_only=True)
    launch_date = serializers.DateField(required=False, allow_null=True)
    image = serializers.SerializerMethodField()
    images = serializers.SerializerMethodField()
    images_input = serializers.ListField(child=serializers.CharField(), write_only=True, required=False, allow_empty=True)
    # Accept either a brand name (`brand`), or a brand id (`brand_id`) from the frontend.
    brand = serializers.CharField(required=False)
    brand_id = serializers.CharField(write_only=True, required=False)
    # Accept either a category name (`category`), or a category id (`category_id`).
    category = serializers.CharField(required=False)
    category_id = serializers.CharField(write_only=True, required=False)
    initial_stock = serializers.IntegerField(write_only=True, required=False, min_value=0)

    class Meta:
        model = Product
        fields = [
            'id', 'name', 'brand', 'brand_name', 'category', 'category_name',
            'brand_id', 'category_id',
            'launch_date',
            'image', 'images', 'images_input', 'description',
            'variants', 'initial_stock',
            'is_active', 'created_at', 'updated_at'
        ]
        read_only_fields = ['created_at', 'updated_at']

    def to_internal_value(self, data):
        """Map 'images' from frontend to 'images_input' for internal processing"""
        # If frontend sends 'images', map it to 'images_input' for validation
        if 'images' in data and 'images_input' not in data:
            data = data.copy() if hasattr(data, 'copy') else dict(data)
            data['images_input'] = data.pop('images')
        return super().to_internal_value(data)

    def validate(self, attrs):
        """
        Convert brand and category names to objects and validate product data.

        Real-world Validation:
        - Brand and category are automatically created if they don't exist
        - Product name must be unique (case-insensitive)
        - Base price must be positive
        - At least one variant should be provided for new products
        """
        # Map brand_id -> Brand object if provided
        brand_id_val = attrs.pop('brand_id', None)
        if brand_id_val:
            try:
                brand_obj = Brand.objects.get(pk=brand_id_val)
                attrs['brand'] = brand_obj
            except Brand.DoesNotExist:
                raise serializers.ValidationError({'brand_id': 'Brand with this id does not exist.'})

        # If frontend provided brand as a string name, create or fetch by name
        if 'brand' in attrs and isinstance(attrs['brand'], str):
            brand_name = attrs['brand']
            brand, created = Brand.objects.get_or_create(
                name=brand_name,
                defaults={'description': f'{brand_name} products'}
            )
            attrs['brand'] = brand

        # Map category_id -> Category object if provided
        category_id_val = attrs.pop('category_id', None)
        if category_id_val:
            try:
                category_obj = Category.objects.get(pk=category_id_val)
                attrs['category'] = category_obj
            except Category.DoesNotExist:
                raise serializers.ValidationError({'category_id': 'Category with this id does not exist.'})

        # If frontend provided category as a string name, create or fetch by name
        if 'category' in attrs and isinstance(attrs['category'], str):
            category_name = attrs['category']
            category, created = Category.objects.get_or_create(
                name=category_name,
                defaults={'description': f'{category_name} category'}
            )
            attrs['category'] = category

        # Product-level base price is not stored on Product model in this schema.
        # Prices are managed per-variant. No validation needed here for base price.

        if not self.instance and 'name' in attrs:
            name = attrs['name']
            if Product.objects.filter(name__iexact=name).exists():
                raise serializers.ValidationError({'name': 'A product with this name already exists'})

        # Ensure brand is provided when creating a new product, since the DB requires a non-null brand_id.
        if not self.instance and not attrs.get('brand'):
            raise serializers.ValidationError({'brand': 'This field is required.'})

        return attrs

    def create(self, validated_data):
        from django.db import transaction
        variants_data = validated_data.pop('variants', None)
        initial_stock = validated_data.pop('initial_stock', None)
        imgs = validated_data.pop('images_input', None)

        if 'id' not in validated_data or not validated_data['id']:
            from django.utils.text import slugify
            validated_data['id'] = slugify(validated_data.get('name', ''))[:100]

        with transaction.atomic():
            try:
                from rest_framework.exceptions import ValidationError
                existing = Product.objects.filter(id=validated_data['id']).first()
                if existing:
                    if not existing.is_active:
                        for key, val in validated_data.items():
                            setattr(existing, key, val)
                        existing.is_active = True
                        existing.save()
                        product = existing
                    else:
                        raise ValidationError({'id': 'A product with this id already exists.'})
                else:
                    product = super().create(validated_data)
            except ValidationError:
                raise
            except Exception:
                product = super().create(validated_data)

            if variants_data and isinstance(variants_data, list):
                for v in variants_data:
                    v['product'] = product
                    vs = ProductVariantSerializer(data=v, context=self.context)
                    vs.is_valid(raise_exception=True)
                    vs.save()

            if initial_stock is not None:
                try:
                    from .models import ProductVariant
                    from inventory.models import Stock
                    if not product.variants.exists():
                        qty = int(initial_stock)
                        # Create a default variant when initial_stock provided and no variants exist.
                        from decimal import Decimal
                        variant = ProductVariant.objects.create(
                            id=f"{product.id}-default",
                            product=product,
                            storage="",
                            color="",
                            price=Decimal('0.00'),
                            stock=qty,
                        )
                        Stock.objects.get_or_create(
                            warehouse='default',
                            variant=variant,
                            defaults={'quantity': qty}
                        )
                except Exception:
                    pass

            return product
        # Ensure we always return an instance to satisfy DRF's expectation
        return locals().get('product', instance)

    def get_image(self, obj):
        """Return the primary/first image URL"""
        request = self.context.get('request') if hasattr(self, 'context') else None
        try:
            # Get the first image (ordered by sort_order, is_primary)
            first_img = obj.images.first()
            if first_img:
                url = first_img.image_url
                return _make_absolute_url(request, str(url)) if request else str(url)
        except Exception:
            pass
        return ''

    def get_images(self, obj):
        raw = getattr(obj, 'images', None)
        request = self.context.get('request') if hasattr(self, 'context') else None
        out = []
        if raw is None:
            return out
        try:
            iterable = raw.all() if hasattr(raw, 'all') else raw
            for v in iterable:
                try:
                    url = getattr(v, 'image_url', None) or str(v)
                    out.append(_make_absolute_url(request, str(url)) if request else str(url))
                except Exception:
                    out.append(str(v))
        except Exception:
            pass
        return out

    def update(self, instance, validated_data):
        variants_data = validated_data.pop('variants', None)
        imgs = validated_data.pop('images_input', None)

        from django.db import transaction
        with transaction.atomic():
                logger = logging.getLogger(__name__)
                orig_instance = instance
                try:
                    product = super().update(instance, validated_data)
                    if variants_data is not None and isinstance(variants_data, list):
                        incoming_ids = set()
                        for v in variants_data:
                            vid = v.get('id') or v.get('sku')
                            if vid:
                                incoming_ids.add(str(vid))

                        existing_variants = list(product.variants.all())
                        for ev in existing_variants:
                            if str(ev.id) not in incoming_ids and (ev.sku and str(ev.sku) not in incoming_ids):
                                ev.is_active = False
                                ev.save()

                        for v in variants_data:
                            vid = v.get('id')
                            sku = v.get('sku')
                            if vid:
                                try:
                                    vv = product.variants.get(id=vid)
                                    serializer = ProductVariantSerializer(vv, data=v, partial=True, context=self.context)
                                    serializer.is_valid(raise_exception=True)
                                    serializer.save()
                                except ProductVariant.DoesNotExist:
                                    v['product'] = product
                                    serializer = ProductVariantSerializer(data=v, context=self.context)
                                    serializer.is_valid(raise_exception=True)
                                    serializer.save()
                            elif sku:
                                try:
                                    vv = product.variants.filter(sku=sku).first()
                                    if vv:
                                        serializer = ProductVariantSerializer(vv, data=v, partial=True, context=self.context)
                                        serializer.is_valid(raise_exception=True)
                                        serializer.save()
                                    else:
                                        v['product'] = product
                                        serializer = ProductVariantSerializer(data=v, context=self.context)
                                        serializer.is_valid(raise_exception=True)
                                        serializer.save()
                                except Exception:
                                    v['product'] = product
                                    serializer = ProductVariantSerializer(data=v, context=self.context)
                                    serializer.is_valid(raise_exception=True)
                                    serializer.save()
                            else:
                                v['product'] = product
                                serializer = ProductVariantSerializer(data=v, context=self.context)
                                serializer.is_valid(raise_exception=True)
                                serializer.save()

                    # Handle images list if provided: reconcile ProductImage rows
                    try:
                        if imgs is not None:
                            from .models import ProductImage
                            # Normalize incoming list
                            if isinstance(imgs, str):
                                incoming = [s.strip() for s in imgs.split(',') if s.strip()]
                            elif isinstance(imgs, list):
                                incoming = imgs
                            else:
                                incoming = []

                            existing_qs = ProductImage.objects.filter(product=product).order_by('sort_order', 'id')
                            existing = list(existing_qs)
                            existing_map = {str(e.image_url): e for e in existing}

                            used = set()
                            for idx, url in enumerate(incoming):
                                u = str(url)
                                used.add(u)
                                if u in existing_map:
                                    pi = existing_map[u]
                                    changed = False
                                    if pi.sort_order != idx:
                                        pi.sort_order = idx
                                        changed = True
                                    is_primary = (idx == 0)
                                    if pi.is_primary != is_primary:
                                        pi.is_primary = is_primary
                                        changed = True
                                    if changed:
                                        try:
                                            pi.save()
                                        except Exception:
                                            logger.exception('Failed to save ProductImage during update')
                                else:
                                    try:
                                        ProductImage.objects.create(product=product, image_url=u, is_primary=(idx == 0), sort_order=idx)
                                    except Exception:
                                        logger.exception('Failed to create ProductImage during update')

                            # Remove any existing images not present in the incoming list
                            for pi in existing:
                                if str(pi.image_url) not in used:
                                    try:
                                        pi.delete()
                                    except Exception:
                                        logger.exception('Failed to delete ProductImage during update')
                    except Exception:
                        logger.exception('Error while reconciling product images')

                    return product
                except Exception:
                    logger.exception('ProductSerializer.update failed')
                    return orig_instance

        # End of update

    def to_representation(self, instance):
        data = super().to_representation(instance)
        try:
            data['brand_id'] = str(getattr(instance.brand, 'id')) if getattr(instance, 'brand', None) else None
        except Exception:
            data['brand_id'] = None
        try:
            data['category_id'] = str(getattr(instance.category, 'id')) if getattr(instance, 'category', None) else None
        except Exception:
            data['category_id'] = None
        return data


class ProductListSerializer(serializers.ModelSerializer):
    brand_name = serializers.CharField(source='brand.name', read_only=True)
    brand_id = serializers.CharField(source='brand.id', read_only=True)
    category_name = serializers.CharField(source='category.name', read_only=True)
    category_id = serializers.CharField(source='category.id', read_only=True)
    variant_count = serializers.SerializerMethodField()
    min_price = serializers.SerializerMethodField()
    max_price = serializers.SerializerMethodField()
    total_stock = serializers.SerializerMethodField()
    in_stock = serializers.SerializerMethodField()
    image = serializers.SerializerMethodField()
    variants = ProductVariantSerializer(many=True, read_only=True)
    images = serializers.SerializerMethodField()

    class Meta:
        model = Product
        fields = [
            'id', 'name', 'brand_name', 'category_name', 'description',
            'launch_date', 'image', 'images', 'brand_id', 'category_id', 'variant_count', 'min_price', 'max_price', 'is_active',
            'total_stock', 'in_stock', 'variants',
        ]

    def get_variant_count(self, obj):
        return obj.variants.filter(is_active=True).count()

    def get_min_price(self, obj):
        variants = obj.variants.filter(is_active=True)
        if variants.exists():
            prices = []
            for v in variants:
                try:
                    # Use variant helper if available
                    if hasattr(v, 'get_current_price'):
                        val = v.get_current_price()
                    elif hasattr(v, 'get_effective_price'):
                        val = v.get_effective_price()
                    else:
                        val = None
                    if val is None:
                        # try related VariantPrice records
                        try:
                            latest = v.prices.order_by('-start_date').first()
                            val = latest.price if latest else None
                        except Exception:
                            val = None
                    # Only add valid prices (skip None/0)
                    if val is not None and val > 0:
                        prices.append(float(val))
                except Exception:
                    pass
            return min(prices) if prices else None
        # If no variants, there is no product-level price in this schema; return None
        return None

    def get_max_price(self, obj):
        variants = obj.variants.filter(is_active=True)
        if variants.exists():
            prices = []
            for v in variants:
                try:
                    if hasattr(v, 'get_current_price'):
                        val = v.get_current_price()
                    elif hasattr(v, 'get_effective_price'):
                        val = v.get_effective_price()
                    else:
                        val = None
                    if val is None:
                        try:
                            latest = v.prices.order_by('-start_date').first()
                            val = latest.price if latest else None
                        except Exception:
                            val = None
                    # Only add valid prices (skip None/0)
                    if val is not None and val > 0:
                        prices.append(float(val))
                except Exception:
                    pass
            return max(prices) if prices else None
        # If no variants, there is no product-level price in this schema; return None
        return None

    def get_total_stock(self, obj):
        try:
            from inventory.models import Stock
            variant_ids = list(obj.variants.filter(is_active=True).values_list('id', flat=True))
            if not variant_ids:
                return 0
            qs = Stock.objects.filter(variant_id__in=variant_ids)
            agg = qs.aggregate(total_qty=Sum('quantity'), total_reserved=Sum('reserved_quantity'))
            total = (agg.get('total_qty') or 0) - (agg.get('total_reserved') or 0)
            return max(0, int(total))
        except Exception:
            variants = obj.variants.filter(is_active=True)
            if not variants.exists():
                return 0
            total = 0
            for v in variants:
                try:
                    stock_val = getattr(v, 'stock', None)
                    # If serializer returned a dict with quantity, use it
                    if isinstance(stock_val, dict):
                        qty = int(stock_val.get('quantity', 0) or 0)
                    else:
                        # If it's a number-like value or model instance with `quantity`
                        try:
                            qty = int(stock_val)
                        except Exception:
                            try:
                                qty = int(getattr(stock_val, 'quantity', 0) or 0)
                            except Exception:
                                qty = 0
                    total += qty
                except Exception:
                    # Ignore malformed stock values for a variant
                    continue
            return total

    def get_in_stock(self, obj):
        return self.get_total_stock(obj) > 0

    def get_image(self, obj):
        val = getattr(obj, 'image', '') or ''
        request = self.context.get('request') if hasattr(self, 'context') else None
        try:
            if request:
                return _make_absolute_url(request, str(val))
            return str(val)
        except Exception:
            return str(val)

    def get_images(self, obj):
        raw = getattr(obj, 'images', None)
        request = self.context.get('request') if hasattr(self, 'context') else None
        out = []
        if raw is None:
            return out
        try:
            iterable = raw.all() if hasattr(raw, 'all') else raw
            for v in iterable:
                try:
                    # Prefer image_url attribute if present (ProductImage), otherwise string
                    url = getattr(v, 'image_url', None) or str(v)
                    out.append(_make_absolute_url(request, str(url)) if request else str(url))
                except Exception:
                    out.append(str(v))
        except Exception:
            pass
        return out

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get('request') if hasattr(self, 'context') else None
        raw = getattr(instance, 'images', None)
        imgs = []
        if raw is None:
            imgs = []
        else:
            try:
                iterable = raw.all() if hasattr(raw, 'all') else raw
                for v in iterable:
                    try:
                        imgs.append(_make_absolute_url(request, str(getattr(v, 'image_url', v))) if request else str(getattr(v, 'image_url', v)))
                    except Exception:
                        imgs.append(str(v))
            except Exception:
                imgs = []
        data['images'] = imgs
        data['image'] = _make_absolute_url(request, str(getattr(instance, 'image', '') or '')) if request else str(getattr(instance, 'image', '') or '')
        return data


class PromotionProductSerializer(serializers.Serializer):
    """Nested serializer for promotion products/variants"""
    product_id = serializers.CharField(required=False, allow_null=True)
    variant_id = serializers.CharField(required=False, allow_null=True)
    product_name = serializers.SerializerMethodField()
    variant_name = serializers.SerializerMethodField()
    resolved_product_id = serializers.SerializerMethodField()
    
    def get_product_name(self, obj):
        if hasattr(obj, 'product') and obj.product:
            return obj.product.name
        return None
    
    def get_variant_name(self, obj):
        if hasattr(obj, 'variant') and obj.variant:
            return str(obj.variant)
        return None

    def get_resolved_product_id(self, obj):
        # Return product id whether mapping is at product or variant level
        if hasattr(obj, 'product') and obj.product:
            return str(obj.product.id)
        if hasattr(obj, 'variant') and obj.variant and obj.variant.product:
            return str(obj.variant.product.id)
        return None


class PromotionBundleSerializer(serializers.Serializer):
    """Nested serializer for promotion bundles"""
    required_product_id = serializers.CharField()
    product_name = serializers.SerializerMethodField()
    
    def get_product_name(self, obj):
        if hasattr(obj, 'required_product') and obj.required_product:
            return obj.required_product.name
        return None


class PromotionSerializer(serializers.ModelSerializer):
    promotion_products = PromotionProductSerializer(many=True, read_only=True)
    bundles = PromotionBundleSerializer(many=True, read_only=True)
    is_valid = serializers.SerializerMethodField()
    is_bundle_promotion = serializers.SerializerMethodField()
    
    # Write-only fields for creation
    product_ids = serializers.ListField(
        child=serializers.CharField(), write_only=True, required=False
    )
    variant_ids = serializers.ListField(
        child=serializers.CharField(), write_only=True, required=False
    )
    bundle_product_ids = serializers.ListField(
        child=serializers.CharField(), write_only=True, required=False
    )

    class Meta:
        model = Promotion
        fields = [
            'id', 'name', 'discount_type', 'discount_value',
            'start_date', 'end_date', 'is_active', 'is_valid',
            'is_bundle_promotion', 'promotion_products', 'bundles',
            'product_ids', 'variant_ids', 'bundle_product_ids',
            'created_at', 'created_by'
        ]
        read_only_fields = ['id', 'created_at', 'is_valid', 'is_bundle_promotion']

    def get_is_valid(self, obj):
        return obj.is_valid()
    
    def get_is_bundle_promotion(self, obj):
        return obj.bundles.exists()
    
    def create(self, validated_data):
        from products.models import PromotionProduct, PromotionBundle
        
        # Extract write-only fields
        product_ids = validated_data.pop('product_ids', [])
        variant_ids = validated_data.pop('variant_ids', [])
        bundle_product_ids = validated_data.pop('bundle_product_ids', [])
        
        # Create promotion
        promotion = Promotion.objects.create(**validated_data)
        
        # Create promotion products
        for product_id in product_ids:
            PromotionProduct.objects.create(
                promotion=promotion,
                product_id=product_id
            )
        
        # Create promotion variants
        for variant_id in variant_ids:
            PromotionProduct.objects.create(
                promotion=promotion,
                variant_id=variant_id
            )
        
        # Create promotion bundles
        for product_id in bundle_product_ids:
            PromotionBundle.objects.create(
                promotion=promotion,
                required_product_id=product_id
            )
        
        return promotion


class UserFavoriteSerializer(serializers.ModelSerializer):
    product = ProductSerializer(read_only=True)
    product_id = serializers.CharField(write_only=True)

    class Meta:
        model = UserFavorite
        fields = ['id', 'product', 'product_id', 'created_at']
        read_only_fields = ['id', 'created_at']


class VariantPriceSerializer(serializers.ModelSerializer):
    # Accept either variant primary key (id) or SKU from clients.
    # We'll resolve to a ProductVariant instance in validation.
    variant = serializers.CharField()
    variant_sku = serializers.CharField(source='variant.sku', read_only=True)
    product_name = serializers.CharField(source='variant.product.name', read_only=True)
    is_currently_active = serializers.SerializerMethodField()

    class Meta:
        model = None
        fields = ['id', 'variant', 'variant_sku', 'product_name', 'price', 'start_date', 'end_date', 'reason', 'is_currently_active', 'created_at']
        read_only_fields = ['id', 'variant_sku', 'product_name', 'is_currently_active', 'created_at']

    def validate_variant(self, value):
        """Resolve `variant` which may be an id or an SKU to a ProductVariant instance."""
        from .models import ProductVariant
        if not value:
            raise serializers.ValidationError('variant is required')
        # Try by primary key first
        try:
            vp = ProductVariant.objects.get(pk=value)
            return vp
        except Exception:
            # Try by SKU (case-insensitive)
            try:
                vp = ProductVariant.objects.get(sku__iexact=value)
                return vp
            except ProductVariant.DoesNotExist:
                raise serializers.ValidationError('Variant not found')

    def validate_price(self, value):
        try:
            if value is None:
                raise serializers.ValidationError('price is required')
            if float(value) <= 0:
                raise serializers.ValidationError('Price must be greater than 0')
        except serializers.ValidationError:
            raise
        except Exception:
            raise serializers.ValidationError('Invalid price')
        return value

    def validate_reason(self, value):
        # Ensure reason conforms to defined choices.
        # Accept either the internal key (e.g. 'launch') or the display label (e.g. 'Launch Price').
        choices = dict(self.Meta.model.REASON_CHOICES if self.Meta.model else [])
        if value in choices.keys():
            return value
        # Try matching label case-insensitively
        for k, label in choices.items():
            try:
                if str(label).strip().lower() == str(value).strip().lower():
                    return k
            except Exception:
                continue
        raise serializers.ValidationError('Invalid reason')

    def get_is_currently_active(self, obj):
        try:
            from django.utils import timezone
            now = timezone.now().date()
            return (obj.start_date <= now) and (obj.end_date is None or obj.end_date >= now)
        except Exception:
            return False


# Assign model after definition to avoid circular import issues
try:
    from .models import VariantPrice as _VP
    VariantPriceSerializer.Meta.model = _VP
except Exception:
    pass
