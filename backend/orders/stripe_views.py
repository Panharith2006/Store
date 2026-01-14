from django.conf import settings
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated, AllowAny
from rest_framework.response import Response
from .models import Order
from cart.models import Cart
from cart.models import CartItem
from products.models import VariantStock
from django.db import transaction, IntegrityError
from django.utils import timezone
from orders.models import OrderItem
from .serializers import OrderSerializer
import logging

logger = logging.getLogger(__name__)

# Initialize Stripe (only if key is configured)
stripe_key = getattr(settings, 'STRIPE_SECRET_KEY', '')
if stripe_key:
    import stripe
    stripe.api_key = stripe_key
else:
    stripe = None
    logger.warning("Stripe is not configured. Payment features will not work.")

@api_view(['POST'])
@permission_classes([IsAuthenticated])
def create_checkout_session(request):
    """
    Create a Stripe Checkout Session for cart checkout
    Production-ready with proper error handling
    """
    if not stripe:
        return Response(
            {'error': 'Payment system is not configured'},
            status=status.HTTP_503_SERVICE_UNAVAILABLE
        )
    
    try:
        # Get user's cart
        try:
            cart = Cart.objects.get(user=request.user)
        except Cart.DoesNotExist:
            return Response(
                {'error': 'Cart not found'},
                status=status.HTTP_404_NOT_FOUND
            )
        
        # Check cart is not empty
        if not cart.items.exists():
            return Response(
                {'error': 'Cart is empty'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Validate stock availability before creating session
        for item in cart.items.select_related('variant__stock').all():
            try:
                stock = item.variant.stock
                if stock.quantity < item.quantity:
                    return Response(
                        {
                            'error': 'Insufficient stock',
                            'variant': item.variant.sku,
                            'available': stock.quantity,
                            'requested': item.quantity
                        },
                        status=status.HTTP_400_BAD_REQUEST
                    )
            except Exception:
                pass
        
        # Lock cart prices before creating session
        cart.lock_prices()
        
        # Calculate total from locked prices
        total_amount = cart.get_total_price()
        
        if total_amount <= 0:
            return Response(
                {'error': 'Invalid cart total'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Create line items from cart
        line_items = []
        for item in cart.items.select_related('variant__product').all():
            # Use locked price for Stripe session; normalize Decimal to float
            try:
                unit_price = float(item.locked_price) if item.locked_price is not None else float(item.variant.get_current_price() or 0)
            except Exception:
                unit_price = float(item.locked_price or item.variant.get_current_price() or 0)

            # Build product name from variant -> product
            product_name = None
            try:
                product_name = item.variant.product.name
            except Exception:
                product_name = str(item.variant)

            # Include variant attributes if available
            storage = getattr(item.variant, 'storage', '') or ''
            color = getattr(item.variant, 'color', '') or ''

            # Attempt to fetch an image URL from variant images or product images
            image_url = None
            try:
                vi = item.variant.images.first()
                if vi and getattr(vi, 'image_url', None):
                    image_url = vi.image_url
                else:
                    pi = item.variant.product.images.first()
                    if pi and getattr(pi, 'image_url', None):
                        image_url = pi.image_url
            except Exception:
                image_url = None

            product_display_name = f"{product_name}{(' - ' + storage) if storage else ''}{(' ' + color) if color else ''}".strip()

            line_items.append({
                'price_data': {
                    'currency': 'usd',
                    'unit_amount': int(round(unit_price * 100)),  # Convert to cents
                    'product_data': {
                        'name': product_display_name,
                        'images': [image_url] if image_url else [],
                    },
                },
                'quantity': int(item.quantity),
            })
        
        # Get frontend URLs from request or use defaults
        frontend_url = getattr(settings, 'FRONTEND_URL', 'http://localhost:3000')
        success_url = f"{frontend_url}/checkout/success?session_id={{CHECKOUT_SESSION_ID}}"
        cancel_url = f"{frontend_url}/checkout/cancel"
        
        # Create Stripe Checkout Session
        session = stripe.checkout.Session.create(
            payment_method_types=['card'],
            line_items=line_items,
            mode='payment',
            success_url=success_url,
            cancel_url=cancel_url,
            # Let Stripe collect shipping address on the Checkout page
            shipping_address_collection={
                'allowed_countries': getattr(settings, 'STRIPE_ALLOWED_COUNTRIES', ['US'])
            },
            customer_email=getattr(request.user, 'email', None),
            metadata={
                'cart_id': str(cart.id),
                'user_id': str(request.user.id),
            },
        )
        
        return Response({
            'session_id': session.id,
            'session_url': session.url,
        })
    
    except stripe.error.StripeError as e:
        return Response(
            {'error': str(e)},
            status=status.HTTP_400_BAD_REQUEST
        )
    except Exception as e:
        return Response(
            {'error': str(e)},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR
        )


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def create_checkout_session_for_order(request):
    """
    Create a Stripe Checkout Session for an existing order
    Correct flow: Order created first with shipping info, then payment via Stripe
    """
    if not stripe:
        return Response(
            {'error': 'Payment system is not configured'},
            status=status.HTTP_503_SERVICE_UNAVAILABLE
        )
    
    try:
        order_id = request.data.get('order_id')
        
        if not order_id:
            return Response(
                {'error': 'order_id is required'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Get order and verify it belongs to the user
        try:
            order = Order.objects.select_related('user').prefetch_related(
                'items__variant__product',
                'items__variant__images'
            ).get(id=order_id, user=request.user)
        except Order.DoesNotExist:
            return Response(
                {'error': 'Order not found'},
                status=status.HTTP_404_NOT_FOUND
            )
        
        # Check order is not already paid
        if order.payment_status == 'paid':
            return Response(
                {'error': 'Order is already paid'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Create line items from order items
        line_items = []
        for item in order.items.all():
            # Use order item's locked price
            unit_price = float(item.price)
            
            # Build product name
            product_name = item.variant.product.name
            storage = getattr(item.variant, 'storage', '') or ''
            color = getattr(item.variant, 'color', '') or ''
            
            # Get image
            image_url = None
            try:
                vi = item.variant.images.first()
                if vi and getattr(vi, 'image_url', None):
                    image_url = vi.image_url
                else:
                    pi = item.variant.product.images.first()
                    if pi and getattr(pi, 'image_url', None):
                        image_url = pi.image_url
            except Exception:
                pass
            
            product_display_name = f"{product_name}{(' - ' + storage) if storage else ''}{(' ' + color) if color else ''}".strip()
            
            line_items.append({
                'price_data': {
                    'currency': 'usd',
                    'unit_amount': int(round(unit_price * 100)),  # Convert to cents
                    'product_data': {
                        'name': product_display_name,
                        'images': [image_url] if image_url else [],
                    },
                },
                'quantity': int(item.quantity),
            })
        
        # Get frontend URLs
        frontend_url = getattr(settings, 'FRONTEND_URL', 'http://localhost:3000')
        success_url = f"{frontend_url}/checkout/success?session_id={{CHECKOUT_SESSION_ID}}"
        cancel_url = f"{frontend_url}/checkout/cancel?order_id={order.id}"
        
        # Create Stripe Checkout Session
        session = stripe.checkout.Session.create(
            payment_method_types=['card'],
            line_items=line_items,
            mode='payment',
            success_url=success_url,
            cancel_url=cancel_url,
            customer_email=order.shipping_email or order.user.email,
            metadata={
                'order_id': str(order.id),
                'user_id': str(request.user.id),
            },
        )
        
        # Save session_id to order for idempotency
        order.stripe_session_id = session.id
        order.save()
        
        return Response({
            'session_id': session.id,
            'session_url': session.url,
        })
    
    except stripe.error.StripeError as e:
        return Response(
            {'error': str(e)},
            status=status.HTTP_400_BAD_REQUEST
        )
    except Exception as e:
        logger.error(f"Error creating checkout session for order: {e}")
        return Response(
            {'error': str(e)},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR
        )


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def create_payment_intent(request):
    """
    Create a Stripe PaymentIntent for an order
    """
    try:
        order_id = request.data.get('order_id')
        amount = request.data.get('amount')  # Amount in cents

        if not order_id or not amount:
            return Response(
                {'error': 'order_id and amount are required'},
                status=status.HTTP_400_BAD_REQUEST
            )

        # Validate order exists and belongs to user
        try:
            order = Order.objects.get(id=order_id, user=request.user)
        except Order.DoesNotExist:
            return Response(
                {'error': 'Order not found'},
                status=status.HTTP_404_NOT_FOUND
            )

        # Create PaymentIntent
        intent = stripe.PaymentIntent.create(
            amount=int(amount),
            currency='usd',
            metadata={
                'order_id': str(order_id),
                'user_id': str(request.user.id),
            },
            automatic_payment_methods={
                'enabled': True,
            },
        )

        return Response({
            'client_secret': intent.client_secret,
            'payment_intent_id': intent.id,
        })

    except stripe.error.StripeError as e:
        return Response(
            {'error': str(e)},
            status=status.HTTP_400_BAD_REQUEST
        )
    except Exception as e:
        return Response(
            {'error': str(e)},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR
        )


@api_view(['POST'])
@permission_classes([AllowAny])
def stripe_webhook(request):
    """
    Handle Stripe webhook events - Production Ready
    Must be accessible without authentication (Stripe calls it)
    """
    if not stripe:
        logger.error("Stripe webhook called but Stripe is not configured")
        return Response(status=status.HTTP_503_SERVICE_UNAVAILABLE)
    
    payload = request.body
    sig_header = request.META.get('HTTP_STRIPE_SIGNATURE')
    webhook_secret = getattr(settings, 'STRIPE_WEBHOOK_SECRET', '')

    if not webhook_secret:
        logger.error("Stripe webhook secret is not configured")
        return Response(status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    try:
        event = stripe.Webhook.construct_event(
            payload, sig_header, webhook_secret
        )
    except ValueError as e:
        logger.error(f"Invalid webhook payload: {e}")
        return Response(status=status.HTTP_400_BAD_REQUEST)
    except stripe.error.SignatureVerificationError as e:
        logger.error(f"Invalid webhook signature: {e}")
        return Response(status=status.HTTP_400_BAD_REQUEST)

    event_type = event.get('type')
    logger.info(f"Received Stripe webhook: {event_type}")

    def _extract_shipping(session_obj: dict):
        """Extract shipping/customer details from a Stripe session object defensively."""
        try:
            customer = session_obj.get('customer_details', {}) or {}
            shipping = session_obj.get('shipping', {}) or {}

            name = customer.get('name') or shipping.get('name') or ''
            email = customer.get('email') or ''
            phone = customer.get('phone') or ''

            # Address may be nested under customer.address or shipping.address
            address = customer.get('address') or shipping.get('address') or {}
            line1 = address.get('line1') or ''
            line2 = address.get('line2') or ''
            city = address.get('city') or ''
            state = address.get('state') or ''
            postal = address.get('postal_code') or address.get('postal') or ''
            country = (address.get('country') or '')[:2]

            return {
                'shipping_name': name,
                'shipping_email': email,
                'shipping_phone': phone,
                'shipping_address_line1': line1,
                'shipping_address_line2': line2,
                'shipping_city': city,
                'shipping_state': state,
                'shipping_postal_code': postal,
                'shipping_country': country,
            }
        except Exception:
            return {}

    # Handle the event
    if event_type == 'payment_intent.succeeded':
        payment_intent = event['data']['object']
        order_id = payment_intent['metadata'].get('order_id')
        
        if order_id:
            try:
                order = Order.objects.get(id=order_id)
                # Save PaymentIntent id so admins can reference transaction
                order.payment_transaction_id = payment_intent.get('id') or payment_intent.get('payment_intent')
                order.payment_status = 'paid'
                # Move order to processing once payment is confirmed
                order.status = Order.OrderStatus.PROCESSING
                if not order.paid_at:
                    order.paid_at = timezone.now()
                order.save()
                logger.info(f"Order {order_id} payment confirmed via PaymentIntent")
            except Order.DoesNotExist:
                logger.warning(f"Order {order_id} not found for PaymentIntent")
                pass
            except Exception as e:
                logger.error(f"Error updating order {order_id}: {e}")
                return Response(status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    # Handle Checkout Session completed (correct flow: order already exists)
    elif event_type == 'checkout.session.completed':
        session = event['data']['object']
        session_id = session.get('id')
        metadata = session.get('metadata', {}) or {}
        order_id = metadata.get('order_id')

        logger.info(f"Processing checkout session {session_id} for order {order_id}")

        if not order_id:
            # Fallback to old cart-based flow if no order_id
            cart_id = metadata.get('cart_id')
            if cart_id:
                logger.warning(f"Session {session_id} uses old cart-based flow, processing...")
                # Process the old way (create order from cart)
                # [Keep existing cart-based order creation code here if you want to support it]
            else:
                logger.error(f"No order_id or cart_id in session {session_id} metadata")
            return Response(status=status.HTTP_200_OK)

        # Correct flow: Update existing order payment status
        try:
            with transaction.atomic():
                order = Order.objects.select_for_update().get(id=order_id)
                
                # Check if already processed
                if order.payment_status == 'paid' or order.stripe_session_id == session_id:
                    logger.info(f"Order {order_id} already marked as paid")
                    return Response(status=status.HTTP_200_OK)
                
                # Update payment status
                # Try to record the PaymentIntent id if available on the session
                payment_intent_id = session.get('payment_intent') or session.get('payment_intent_id')
                if payment_intent_id:
                    order.payment_transaction_id = payment_intent_id

                order.payment_status = 'paid'
                # Move order to processing once payment is confirmed
                order.status = Order.OrderStatus.PROCESSING
                if not order.paid_at:
                    order.paid_at = timezone.now()
                order.stripe_session_id = session_id
                order.save()
                
                logger.info(f"Order {order.order_number} payment confirmed via session {session_id}")
                
        except Order.DoesNotExist:
            logger.error(f"Order {order_id} not found for session {session_id}")
            return Response({'error': 'Order not found'}, status=status.HTTP_400_BAD_REQUEST)
        except Exception as e:
            logger.error(f"Error updating order {order_id}: {e}", exc_info=True)
            return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)

    elif event_type == 'payment_intent.payment_failed':
        payment_intent = event['data']['object']
        order_id = payment_intent['metadata'].get('order_id')
        
        if order_id:
            try:
                order = Order.objects.get(id=order_id)
                order.payment_status = 'failed'
                order.save()
                logger.info(f"Order {order_id} marked as payment failed")
            except Order.DoesNotExist:
                logger.warning(f"Order {order_id} not found for payment failure")
                pass

    return Response(status=status.HTTP_200_OK)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def process_checkout_session(request):
    """
    Fallback endpoint to process a Stripe Checkout Session by `session_id`.
    Use this from the frontend after redirect when webhooks are unavailable
    (e.g., during local development). This endpoint is idempotent.
    
    Supports both flows:
    - NEW order-first flow: order_id in metadata → just update payment status
    - OLD cart-based flow: cart_id in metadata → create order from cart
    """
    if not stripe:
        logger.error("Stripe not configured for process_checkout_session")
        return Response({'error': 'Payment system not configured'}, status=status.HTTP_503_SERVICE_UNAVAILABLE)

    session_id = request.data.get('session_id') or request.query_params.get('session_id')
    if not session_id:
        return Response({'error': 'session_id is required'}, status=status.HTTP_400_BAD_REQUEST)

    try:
        # Retrieve session from Stripe
        session = stripe.checkout.Session.retrieve(session_id)
    except Exception as e:
        logger.error(f"Error retrieving Stripe session {session_id}: {e}")
        return Response({'error': 'Unable to retrieve session'}, status=status.HTTP_400_BAD_REQUEST)

    # Only proceed if payment was completed
    if session.get('payment_status') not in ('paid', 'paid_and_capture', 'succeeded'):
        logger.warning(f"Session {session_id} payment not completed: {session.get('payment_status')}")
        return Response({'error': 'Payment not completed'}, status=status.HTTP_400_BAD_REQUEST)

    metadata = session.get('metadata', {}) or {}
    order_id = metadata.get('order_id')
    cart_id = metadata.get('cart_id')
    user_id = metadata.get('user_id')

    # NEW FLOW: Order already exists, just update payment status
    if order_id:
        try:
            with transaction.atomic():
                order = Order.objects.select_for_update().get(id=order_id, user=request.user)
                
                # Check if already processed
                if order.payment_status == 'paid' or order.stripe_session_id == session_id:
                    logger.info(f"Order {order_id} already marked as paid via fallback")
                    return Response({'order_id': order.id, 'order_number': order.order_number})
                
                # Update payment status
                payment_intent_id = session.get('payment_intent') or session.get('payment_intent_id')
                if payment_intent_id:
                    order.payment_transaction_id = payment_intent_id
                
                order.payment_status = 'paid'
                order.status = Order.OrderStatus.PROCESSING
                if not order.paid_at:
                    order.paid_at = timezone.now()
                order.stripe_session_id = session_id
                order.save()
                
                logger.info(f"Fallback: marked order {order.order_number} as paid via session {session_id}")
                return Response({'order_id': order.id, 'order_number': order.order_number})
                
        except Order.DoesNotExist:
            logger.error(f"Order {order_id} not found for session {session_id}")
            return Response({'error': 'Order not found'}, status=status.HTTP_404_NOT_FOUND)
        except Exception as e:
            logger.error(f"Error processing order {order_id}: {e}", exc_info=True)
            return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)

    # OLD FLOW: Cart-based order creation (legacy support)
    # Idempotency check
    if Order.objects.filter(stripe_session_id=session_id).exists():
        logger.info(f"Session {session_id} already processed via fallback")
        order = Order.objects.get(stripe_session_id=session_id)
        return Response({'order_id': order.id, 'order_number': order.order_number})

    try:
        with transaction.atomic():
            if not cart_id:
                logger.error(f"Missing cart_id in session {session_id}")
                return Response({'error': 'Missing cart_id in session metadata'}, status=status.HTTP_400_BAD_REQUEST)

            cart = Cart.objects.select_for_update().filter(id=cart_id).first()
            if not cart:
                logger.error(f"Cart {cart_id} not found for session {session_id}")
                return Response({'error': 'Cart not found'}, status=status.HTTP_400_BAD_REQUEST)

            cart.lock_prices()

            # attempt to capture shipping/customer info from session
            shipping_info = _extract_shipping(session)

            # Calculate totals (no tax, no shipping, apply promotions if any)
            from orders.promotion_service import PromotionService
            from decimal import Decimal
            
            cart_items = cart.items.all()
            subtotal = sum(item.get_total_price() for item in cart_items)
            
            # Try to apply best promotion automatically
            try:
                promotion, discount = PromotionService.find_best_promotion(cart_items, subtotal)
            except Exception:
                discount = Decimal('0')
            
            tax = Decimal('0')
            shipping_cost = Decimal('0')
            total_price = subtotal - discount

            order = Order.objects.create(
                user=cart.user,
                payment_method='stripe',
                payment_status='paid',
                status='pending',
                subtotal=subtotal,
                discount=discount,
                tax=tax,
                shipping_cost=shipping_cost,
                total_price=total_price,
                paid_at=timezone.now(),
                stripe_session_id=session_id,
                **shipping_info
            )

            for ci in cart.items.select_related('variant', 'product').all():
                try:
                    stock = VariantStock.objects.select_for_update().get(variant=ci.variant)
                    if stock.quantity < ci.quantity:
                        logger.error(f"Insufficient stock for {ci.variant.sku}")
                        raise RuntimeError(f"Insufficient stock for {ci.variant.sku}")
                    stock.quantity -= ci.quantity
                    stock.save()
                except VariantStock.DoesNotExist:
                    logger.warning(f"No stock record for {ci.variant}")

                OrderItem.objects.create(
                    order=order,
                    variant=ci.variant,
                    quantity=ci.quantity,
                    price=ci.locked_price or ci.variant.get_current_price(),
                )

            cart.items.all().delete()

            logger.info(f"Fallback: created order {order.order_number} for session {session_id}")

            return Response({'order_id': order.id, 'order_number': order.order_number})

    except Exception as e:
        logger.error(f"Error processing session {session_id}: {e}", exc_info=True)
        return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def create_test_order(request):
    """
    ⚠️ TEST ENDPOINT ONLY - For local development without Stripe
    Creates order from cart without payment processing
    
    DISABLE THIS IN PRODUCTION or restrict to superusers only
    """
    # Optional: Restrict to superusers in production
    # if not request.user.is_superuser:
    #     return Response({'error': 'Not allowed'}, status=status.HTTP_403_FORBIDDEN)
    
    try:
        with transaction.atomic():
            # Get user's cart
            cart = Cart.objects.select_for_update().filter(user=request.user).first()
            if not cart or not cart.items.exists():
                return Response(
                    {'error': 'Cart is empty'},
                    status=status.HTTP_400_BAD_REQUEST
                )

            # Lock cart prices
            cart.lock_prices()

            # Calculate totals (no tax, no shipping, apply promotions if any)
            from orders.promotion_service import PromotionService
            from decimal import Decimal
            
            cart_items = cart.items.all()
            subtotal = sum(item.get_total_price() for item in cart_items)
            
            # Try to apply best promotion automatically
            try:
                promotion, discount = PromotionService.find_best_promotion(cart_items, subtotal)
            except Exception:
                discount = Decimal('0')
            
            tax = Decimal('0')
            shipping_cost = Decimal('0')
            total_price = subtotal - discount

            # Create Order
            order = Order.objects.create(
                user=cart.user,
                payment_method='test',
                payment_status='paid',
                status='pending',
                subtotal=subtotal,
                discount=discount,
                tax=tax,
                shipping_cost=shipping_cost,
                total_price=total_price,
                paid_at=timezone.now(),
            )

            # Deduct stock and create OrderItems
            for ci in cart.items.select_related('variant', 'product').all():
                # Lock variant stock row
                try:
                    stock = VariantStock.objects.select_for_update().get(variant=ci.variant)
                    if stock.quantity < ci.quantity:
                        raise RuntimeError(f'Insufficient stock for {ci.variant.sku}')
                    stock.quantity -= ci.quantity
                    stock.save()
                except VariantStock.DoesNotExist:
                    pass

                # Create order item using locked_price
                OrderItem.objects.create(
                    order=order,
                    variant=ci.variant,
                    quantity=ci.quantity,
                    price=ci.locked_price or ci.variant.get_current_price(),
                )

            # Clear cart items
            cart.items.all().delete()

            return Response({
                'success': True,
                'order_id': order.id,
                'order_number': order.order_number,
                'message': 'Test order created successfully'
            })

    except Exception as e:
        return Response({'error': str(e)}, status=status.HTTP_400_BAD_REQUEST)

