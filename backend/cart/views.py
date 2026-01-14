from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.permissions import AllowAny
from django.shortcuts import get_object_or_404
from django.utils import timezone
from .models import Cart, CartItem
from products.models import Product, ProductVariant
from .serializers import (
    CartSerializer, AddToCartSerializer
)
import stripe
from django.conf import settings
from django.db import transaction
from products.models import VariantStock


class CartViewSet(viewsets.ModelViewSet):
    """
    ViewSet for Cart operations
    Supports both authenticated users and anonymous sessions
    """
    serializer_class = CartSerializer
    permission_classes = [AllowAny]
    
    def get_queryset(self):
        if self.request.user.is_authenticated:
            return Cart.objects.filter(user=self.request.user).prefetch_related('items__product', 'items__variant')
        else:
            session_key = self.request.session.session_key
            if not session_key:
                self.request.session.create()
                session_key = self.request.session.session_key
            return Cart.objects.filter(session_key=session_key).prefetch_related('items__product', 'items__variant')
    
    def get_or_create_cart(self):
        """Get or create cart for current user/session"""
        if self.request.user.is_authenticated:
            cart, created = Cart.objects.get_or_create(user=self.request.user)
        else:
            session_key = self.request.session.session_key
            if not session_key:
                self.request.session.create()
                session_key = self.request.session.session_key
            cart, created = Cart.objects.get_or_create(session_key=session_key)
        return cart
    
    def list(self, request):
        """Get current cart"""
        cart = self.get_or_create_cart()
        serializer = self.get_serializer(cart)
        return Response(serializer.data)
    
    @action(detail=False, methods=['post'])
    def add_item(self, request):
        """Add item to cart with automatic price locking"""
        serializer = AddToCartSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        
        product_id = serializer.validated_data['product_id']
        variant_id = serializer.validated_data['variant_id']
        quantity = serializer.validated_data['quantity']
        
        # Validate product and variant exist
        product = get_object_or_404(Product, id=product_id, is_active=True)
        variant = get_object_or_404(ProductVariant, id=variant_id, product=product, is_active=True)
        
        # Get current price from variant (queries VariantPrice table)
        current_price = variant.get_current_price()

        # If there is no active price for this variant, do not allow adding to cart
        if current_price is None:
            return Response(
                {'error': 'Price not available for selected variant'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Check stock availability (prefer Stock records when available)
        available = getattr(variant, 'stock', getattr(variant, 'available_quantity', 0))
        # Normalize VariantStock instance to numeric quantity
        if hasattr(available, 'quantity'):
            available = available.quantity
        if available is None:
            available = 0

        try:
            available_num = int(available)
        except Exception:
            try:
                available_num = int(float(available))
            except Exception:
                available_num = 0

        if available_num < quantity:
            return Response(
                {'error': f'Only {available_num} items available in stock'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Get or create cart
        cart = self.get_or_create_cart()

        # Check if item already exists in cart; CartItem model links to variant, not product
        cart_item, created = CartItem.objects.get_or_create(
            cart=cart,
            variant=variant,
            defaults={
                'quantity': quantity,
                'locked_price': current_price,  # Lock price on create
                'price_locked_at': timezone.now()
            }
        )

        if not created:
            # Update quantity if item already exists
            # Keep original locked_price and price_locked_at unchanged
            new_quantity = cart_item.quantity + quantity
            # Check availability for updated quantity
            available = getattr(variant, 'stock', getattr(variant, 'available_quantity', 0))
            if hasattr(available, 'quantity'):
                available = available.quantity
            if available is None:
                available = 0
            try:
                available_num = int(available)
            except Exception:
                try:
                    available_num = int(float(available))
                except Exception:
                    available_num = 0

            if available_num < new_quantity:
                return Response(
                    {'error': f'Only {available_num} items available in stock'},
                    status=status.HTTP_400_BAD_REQUEST
                )
            cart_item.quantity = new_quantity
            cart_item.save()
        
        cart_serializer = CartSerializer(cart)
        return Response(cart_serializer.data, status=status.HTTP_201_CREATED)
    
    @action(detail=False, methods=['patch'], url_path='update_item')
    def update_item(self, request):
        """Update cart item quantity"""
        item_id = request.data.get('item_id')
        quantity = request.data.get('quantity')
        
        if not item_id:
            return Response(
                {'error': 'item_id is required'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        if quantity is None:
            return Response(
                {'error': 'quantity is required'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        cart = self.get_or_create_cart()
        
        try:
            cart_item = CartItem.objects.get(id=item_id, cart=cart)
        except CartItem.DoesNotExist:
            return Response(
                {'error': 'Item not found in cart'},
                status=status.HTTP_404_NOT_FOUND
            )
        
        if quantity == 0:
            # Remove item if quantity is 0
            cart_item.delete()
        else:
            # Check stock availability
            available = getattr(cart_item.variant, 'stock', getattr(cart_item.variant, 'available_quantity', 0))
            if hasattr(available, 'quantity'):
                available = available.quantity
            if available is None:
                available = 0
            try:
                available_num = int(available)
            except Exception:
                try:
                    available_num = int(float(available))
                except Exception:
                    available_num = 0

            if available_num < quantity:
                return Response(
                    {'error': f'Only {available_num} items available in stock'},
                    status=status.HTTP_400_BAD_REQUEST
                )
            cart_item.quantity = quantity
            cart_item.save()
        
        cart_serializer = CartSerializer(cart)
        return Response(cart_serializer.data)
    
    @action(detail=False, methods=['delete'])
    def remove_item(self, request):
        """Remove item from cart"""
        product_id = request.query_params.get('product_id')
        variant_id = request.query_params.get('variant_id')
        
        if not product_id or not variant_id:
            return Response(
                {'error': 'product_id and variant_id are required'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        cart = self.get_or_create_cart()
        
        try:
            cart_item = CartItem.objects.get(
                cart=cart,
                product_id=product_id,
                variant_id=variant_id
            )
            cart_item.delete()
        except CartItem.DoesNotExist:
            return Response(
                {'error': 'Item not found in cart'},
                status=status.HTTP_404_NOT_FOUND
            )
        
        cart_serializer = CartSerializer(cart)
        return Response(cart_serializer.data)
    
    @action(detail=False, methods=['post'])
    def clear(self, request):
        """Clear all items from cart"""
        cart = self.get_or_create_cart()
        cart.items.all().delete()
        
        cart_serializer = CartSerializer(cart)
        return Response(cart_serializer.data)
    
    @action(detail=False, methods=['post'])
    def lock_prices(self, request):
        """Lock all cart item prices at checkout time"""
        cart = self.get_or_create_cart()
        cart.lock_prices()
        
        cart_serializer = CartSerializer(cart)
        return Response(cart_serializer.data)
    
    @action(detail=False, methods=['get'])
    def summary(self, request):
        """Get cart summary with totals"""
        cart = self.get_or_create_cart()
        
        return Response({
            'total_items': cart.get_total_items(),
            'total_price': cart.get_total_price(),
            'items_count': cart.items.count()
        })

    @action(detail=False, methods=['post'])
    def create_checkout_session(self, request):
        """Create a Stripe Checkout Session using locked prices"""
        stripe.api_key = getattr(settings, 'STRIPE_SECRET_KEY', '')

        cart = self.get_or_create_cart()
        if cart.items.count() == 0:
            return Response({'error': 'Cart is empty'}, status=status.HTTP_400_BAD_REQUEST)

        # Ensure prices are locked
        cart.lock_prices()

        # Validate stock and prepare line_items
        line_items = []
        for item in cart.items.select_related('product', 'variant').all():
            # get VariantStock if exists
            try:
                stock = VariantStock.objects.select_for_update().get(variant=item.variant)
                if stock.quantity < item.quantity:
                    return Response({'error': f'Insufficient stock for variant {item.variant.id}'}, status=status.HTTP_400_BAD_REQUEST)
            except VariantStock.DoesNotExist:
                # no stock tracking configured - skip availability check
                pass

            if item.locked_price is None:
                return Response({'error': 'Cart contains item without locked price'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

            amount = int(item.locked_price * 100)  # cents
            line_items.append({
                'price_data': {
                    'currency': 'usd',
                    'unit_amount': amount,
                    'product_data': {
                        'name': item.product.name,
                    },
                },
                'quantity': int(item.quantity),
            })

        success_url = request.build_absolute_uri(getattr(settings, 'CHECKOUT_SUCCESS_URL', '/checkout/success/'))
        cancel_url = request.build_absolute_uri(getattr(settings, 'CHECKOUT_CANCEL_URL', '/checkout/cancel/'))

        # Create Stripe session
        try:
            session = stripe.checkout.Session.create(
                payment_method_types=['card'],
                line_items=line_items,
                mode='payment',
                success_url=success_url + '?session_id={CHECKOUT_SESSION_ID}',
                cancel_url=cancel_url,
                metadata={'cart_id': str(cart.id)},
            )
        except stripe.error.StripeError as e:
            return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)

        return Response({'sessionId': session.id, 'url': session.url})
    
    @action(detail=False, methods=['get'], url_path='applicable-promotions')
    def applicable_promotions(self, request):
        """
        Get all promotions applicable to current cart
        
        Returns:
            List of applicable promotions with details
        """
        from orders.promotion_service import PromotionService
        
        cart = self.get_or_create_cart()
        cart_items = cart.items.all()
        
        if not cart_items.exists():
            return Response({
                'promotions': [],
                'message': 'Cart is empty'
            })
        
        applicable_promotions = PromotionService.get_applicable_promotions(cart_items)
        
        return Response({
            'promotions': applicable_promotions,
            'count': len(applicable_promotions)
        })
    
    @action(detail=False, methods=['post'], url_path='calculate-discount')
    def calculate_discount(self, request):
        """
        Calculate discount for a specific promotion or find best one
        
        Body params:
            promotion_id (optional): Specific promotion ID to apply
            
        Returns:
            Discount amount, subtotal, and final total
        """
        from orders.promotion_service import PromotionService
        from decimal import Decimal
        
        cart = self.get_or_create_cart()
        cart_items = cart.items.all()
        
        if not cart_items.exists():
            return Response({
                'error': 'Cart is empty'
            }, status=status.HTTP_400_BAD_REQUEST)
        
        promotion_id = request.data.get('promotion_id', None)
        subtotal = cart.get_total_price()
        
        if promotion_id:
            # Apply specific promotion
            promo_result = PromotionService.apply_promotion_to_cart(cart, promotion_id)
            if 'error' in promo_result:
                return Response(promo_result, status=status.HTTP_400_BAD_REQUEST)
            
            return Response({
                'promotion_id': promotion_id,
                'promotion_name': promo_result['promotion'].name if promo_result['promotion'] else None,
                'discount': str(promo_result['discount']),
                'subtotal': str(promo_result['subtotal']),
                'final_total': str(promo_result['final_total'])
            })
        else:
            # Find best promotion
            promotion, discount = PromotionService.find_best_promotion(cart_items, subtotal)
            
            return Response({
                'promotion_id': promotion.id if promotion else None,
                'promotion_name': promotion.name if promotion else None,
                'discount': str(discount),
                'subtotal': str(subtotal),
                'final_total': str(subtotal - discount)
            })
    
    @action(detail=False, methods=['get'], url_path='bundle-status')
    def bundle_status(self, request):
        """
        Check bundle promotion status for current cart
        
        Returns:
            List of bundles with completion status and missing products
        """
        from orders.promotion_service import PromotionService
        from products.models import Promotion, PromotionBundle
        from django.utils import timezone
        
        cart = self.get_or_create_cart()
        cart_items = cart.items.all()
        
        if not cart_items.exists():
            return Response({
                'bundles': []
            })
        
        # Get all active bundle promotions
        today = timezone.now().date()
        active_promotions = Promotion.objects.filter(
            is_active=True,
            start_date__lte=today,
            end_date__gte=today
        ).prefetch_related('bundles', 'bundles__required_product')
        
        bundles_status = []
        cart_product_ids = set(str(item.variant.product.id) for item in cart_items)
        
        for promotion in active_promotions:
            bundle_requirements = promotion.bundles.all()
            
            if not bundle_requirements:
                continue
            
            # Get required product IDs
            required_product_ids = set(str(br.required_product_id) for br in bundle_requirements)
            
            # Check if bundle is complete
            is_complete = required_product_ids.issubset(cart_product_ids)
            
            # Find missing products
            missing_product_ids = required_product_ids - cart_product_ids
            missing_products = []
            
            if missing_product_ids:
                for br in bundle_requirements:
                    if str(br.required_product_id) in missing_product_ids:
                        missing_products.append(br.required_product.name)
            
            bundles_status.append({
                'promotion_id': promotion.id,
                'promotion_name': promotion.name,
                'discount_type': promotion.discount_type,
                'discount_value': float(promotion.discount_value),
                'is_bundle': True,
                'is_complete': is_complete,
                'missing_products': missing_products
            })
        
        return Response({
            'bundles': bundles_status
        })

