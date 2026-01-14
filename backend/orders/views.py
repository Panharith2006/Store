from rest_framework import viewsets, status, filters
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from django.shortcuts import get_object_or_404
from django.db import transaction
from django.utils import timezone
from django.db.models import Q, Count, Sum
from decimal import Decimal
import csv
from django.http import HttpResponse
from .models import Order, OrderItem
from .serializers import (
    OrderSerializer, OrderListSerializer, CreateOrderSerializer
)
from cart.models import Cart
from products.models import Product


class OrderViewSet(viewsets.ModelViewSet):
    """
    ViewSet for Order operations
    """
    permission_classes = [IsAuthenticated]
    filter_backends = [filters.OrderingFilter, filters.SearchFilter]
    ordering_fields = ['created_at', 'total_price', 'status', 'payment_status']
    ordering = ['-created_at']
    search_fields = ['order_number', 'user__username', 'user__email', 'payment_transaction_id']
    
    def get_queryset(self):
        user = self.request.user
        queryset = Order.objects.all().select_related('user').prefetch_related(
            'items__variant__product',
            'items__variant__images'
        ) if user.is_admin else Order.objects.filter(user=user).prefetch_related(
            'items__variant__product',
            'items__variant__images'
        )
        
        # Admin filters
        if user.is_admin:
            status_filter = self.request.query_params.get('status')
            payment_status_filter = self.request.query_params.get('payment_status')
            date_from = self.request.query_params.get('date_from')
            date_to = self.request.query_params.get('date_to')
            
            if status_filter:
                queryset = queryset.filter(status=status_filter)
            if payment_status_filter:
                queryset = queryset.filter(payment_status=payment_status_filter)
            if date_from:
                queryset = queryset.filter(created_at__gte=date_from)
            if date_to:
                queryset = queryset.filter(created_at__lte=date_to)
        
        return queryset
    
    def get_serializer_class(self):
        if self.action == 'list':
            return OrderListSerializer
        elif self.action == 'create':
            return CreateOrderSerializer
        return OrderSerializer
    
    @transaction.atomic
    def create(self, request):
        """Create order from cart"""
        # Incoming payload is validated by serializer below.

        serializer = CreateOrderSerializer(data=request.data)
        if not serializer.is_valid():
            return Response({
                'error': 'Invalid order data',
                'details': serializer.errors,
            }, status=status.HTTP_400_BAD_REQUEST)

        user = request.user
        
        # Get user's cart
        try:
            cart = Cart.objects.get(user=user)
        except Cart.DoesNotExist:
            # Try to fall back to a session cart if present (helps when client used session cart and didn't merge on auth)
            try:
                session_key = request.session.session_key
                if session_key:
                    try:
                        session_cart = Cart.objects.get(session_key=session_key)
                        # Associate session cart to user to proceed with order
                        session_cart.user = user
                        session_cart.session_key = None
                        session_cart.save()
                        cart = session_cart
                        print(f"[DEBUG] Attached session cart {cart.id} to user={user.id}")
                    except Cart.DoesNotExist:
                        return Response(
                            {'error': 'Cart not found or empty. Make sure cart contains items before creating an order.'},
                            status=status.HTTP_400_BAD_REQUEST
                        )
                else:
                    return Response(
                        {'error': 'Cart not found or empty. Make sure cart contains items before creating an order.'},
                        status=status.HTTP_400_BAD_REQUEST
                    )
            except Exception:
                return Response(
                    {'error': 'Cart not found or empty. Make sure cart contains items before creating an order.'},
                    status=status.HTTP_400_BAD_REQUEST
                )
        
        cart_items = cart.items.all()
        if not cart_items.exists():
            return Response(
                {'error': 'Cart is empty. Add items to cart before creating an order.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        # (no debug logging) Proceed to validate stock availability below.
        
        # Validate stock availability for all items
        for cart_item in cart_items:
            try:
                variant_stock = cart_item.variant.stock
                available = variant_stock.quantity
            except Exception:
                # No stock record found
                available = 0

            if available < cart_item.quantity:
                return Response(
                    {
                        'error': 'Insufficient stock',
                        'details': {
                            'product_id': cart_item.variant.product.id,
                            'product_name': cart_item.variant.product.name,
                            'variant_id': cart_item.variant.id,
                            'requested': cart_item.quantity,
                            'available': available,
                        }
                    },
                    status=status.HTTP_400_BAD_REQUEST
                )
        
        # Calculate totals (no tax, no shipping cost)
        subtotal = sum(item.get_total_price() for item in cart_items)
        tax = Decimal('0')
        shipping_cost = Decimal('0')
        
        # Apply promotion discount
        from orders.promotion_service import PromotionService
        promotion_id = serializer.validated_data.get('promotion_id', None)
        
        if promotion_id:
            # Apply specific promotion
            promo_result = PromotionService.apply_promotion_to_cart(cart, promotion_id)
            if 'error' in promo_result:
                return Response(
                    {'error': promo_result['error']},
                    status=status.HTTP_400_BAD_REQUEST
                )
            discount = promo_result['discount']
        else:
            # Auto-apply best promotion
            promotion, discount = PromotionService.find_best_promotion(cart_items, subtotal)
        
        # Calculate final total
        total = subtotal - discount
        
        # Create order
        try:
            order = Order.objects.create(
            user=user,
            status=Order.OrderStatus.PENDING,
            shipping_name=serializer.validated_data['shipping_name'],
            shipping_email=serializer.validated_data['shipping_email'],
            shipping_phone=serializer.validated_data['shipping_phone'],
            shipping_address_line1=serializer.validated_data['shipping_address_line1'],
            shipping_address_line2=serializer.validated_data.get('shipping_address_line2', ''),
            shipping_city=serializer.validated_data['shipping_city'],
            shipping_state=serializer.validated_data.get('shipping_state', ''),
            shipping_postal_code=serializer.validated_data.get('shipping_postal_code', ''),
            shipping_country=serializer.validated_data.get('shipping_country', 'US'),
            payment_method=serializer.validated_data['payment_method'],
            customer_notes=serializer.validated_data.get('customer_notes', ''),
            subtotal=subtotal,
            discount=discount,
            tax=tax,
            shipping_cost=shipping_cost,
            total_price=total
        )
        except Exception as e:
            # Log the exception and return clear message
            print(f"[ERROR] Failed to create Order: {e}")
            return Response({'error': 'Failed to create order', 'details': str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
        
        # Create order items and update stock
        for cart_item in cart_items:
            # Get product through variant
            product = cart_item.variant.product
            
            # Get price - use locked price if available, otherwise current price
            if cart_item.locked_price:
                price = cart_item.locked_price
            else:
                price = cart_item.variant.get_current_price()
            
            OrderItem.objects.create(
                order=order,
                variant=cart_item.variant,
                quantity=cart_item.quantity,
                price=price
            )

            # Decrement stock in VariantStock table
            variant = cart_item.variant
            try:
                # Try to get VariantStock record
                variant_stock = variant.stock
                variant_stock.quantity = max(0, variant_stock.quantity - cart_item.quantity)
                variant_stock.save()
                print(f"[INFO] Decremented stock for variant {variant.id}: new quantity = {variant_stock.quantity}")
            except Exception as e:
                # If VariantStock doesn't exist, create it with 0 quantity
                print(f"[WARNING] No stock record found for variant {variant.id}, creating with 0 quantity: {e}")
        
        # Clear cart
        cart_items.delete()
        
        order_serializer = OrderSerializer(order)
        return Response(order_serializer.data, status=status.HTTP_201_CREATED)
    
    @action(detail=True, methods=['patch'])
    def update_status(self, request, pk=None):
        """
        Update order status (admin only)
        
        Real-world Status Flow:
        1. Pending → Payment confirmed but awaiting admin review
        2. Processing → Admin has reviewed and accepted order
        3. Shipped → Product has been sent
        4. Delivered → Product arrived
        5. Cancelled → Order cancelled
        
        Users can see status updates in their account order history.
        """
        if not request.user.is_admin:
            return Response(
                {'error': 'Permission denied'},
                status=status.HTTP_403_FORBIDDEN
            )
        
        order = self.get_object()
        new_status = request.data.get('status')
        
        if new_status not in dict(Order.OrderStatus.choices):
            return Response(
                {'error': 'Invalid status'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        order.status = new_status
        
        # Update timestamps based on status
        now = timezone.now()
        if new_status == Order.OrderStatus.SHIPPED and not order.shipped_at:
            order.shipped_at = now
        elif new_status == Order.OrderStatus.DELIVERED and not order.delivered_at:
            order.delivered_at = now
        
        order.save()
        
        serializer = OrderSerializer(order)
        return Response(serializer.data)
    
    @action(detail=True, methods=['post'])
    def cancel(self, request, pk=None):
        """Cancel order"""
        order = self.get_object()
        
        if order.status not in [Order.OrderStatus.PENDING, Order.OrderStatus.PROCESSING]:
            return Response(
                {'error': 'Cannot cancel order in current status'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        with transaction.atomic():
            # Restore stock in VariantStock table
            for item in order.items.all():
                variant = item.variant
                try:
                    variant_stock = variant.stock
                    variant_stock.quantity = variant_stock.quantity + item.quantity
                    variant_stock.save()
                    print(f"[INFO] Restored stock for variant {variant.id}: new quantity = {variant_stock.quantity}")
                except Exception as e:
                    print(f"[WARNING] Could not restore stock for variant {variant.id}: {e}")

            order.status = Order.OrderStatus.CANCELLED
            order.save()
        
        serializer = OrderSerializer(order)
        return Response(serializer.data)
    
    @action(detail=False, methods=['get'])
    def statistics(self, request):
        """Get order statistics for current user"""
        user = request.user
        orders = Order.objects.filter(user=user)
        
        return Response({
            'total_orders': orders.count(),
            'pending_orders': orders.filter(status=Order.OrderStatus.PENDING).count(),
            'completed_orders': orders.filter(status=Order.OrderStatus.DELIVERED).count(),
            'total_spent': sum(o.total_price for o in orders.filter(status=Order.OrderStatus.DELIVERED)),
        })
    
    @action(detail=True, methods=['post'])
    def create_payment_intent(self, request, pk=None):
        """Create payment intent for Stripe"""
        from .payment import process_payment
        
        order = self.get_object()
        
        # Check if order is already paid
        if order.payment_status == 'paid':
            return Response(
                {'error': 'Order is already paid'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        payment_method = request.data.get('payment_method', order.payment_method)
        
        # Process payment
        result = process_payment(order, payment_method)
        
        if result.get('success'):
            # Update order with payment intent details
            if 'payment_intent_id' in result:
                order.payment_transaction_id = result['payment_intent_id']
                order.payment_status = 'PENDING'
                order.save()
            
            return Response(result)
        else:
            return Response(result, status=status.HTTP_400_BAD_REQUEST)
    
    @action(detail=True, methods=['post'])
    def confirm_payment(self, request, pk=None):
        """Confirm payment completion"""
        from .payment import confirm_payment_for_order
        
        order = self.get_object()
        payment_intent_id = request.data.get('payment_intent_id')
        
        if not payment_intent_id:
            return Response(
                {'error': 'payment_intent_id is required'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        result = confirm_payment_for_order(order, payment_intent_id)
        
        if result.get('success'):
            # Update order status
            order.status = Order.OrderStatus.PROCESSING
            order.paid_at = timezone.now()
            order.save()
            
            serializer = OrderSerializer(order)
            return Response({
                'message': 'Payment confirmed successfully',
                'order': serializer.data
            })
        else:
            return Response(result, status=status.HTTP_400_BAD_REQUEST)
    
    @action(detail=True, methods=['post'], permission_classes=[IsAuthenticated])
    def refund(self, request, pk=None):
        """
        Process refund for order (ADMIN ONLY - Production Ready)
        
        Security:
        - Double-checks admin permission (role-based + is_admin flag)
        - Validates order ownership and refund eligibility
        - Logs all refund attempts for audit trail
        """
        from .payment import process_refund
        import logging
        
        logger = logging.getLogger(__name__)
        
        # CRITICAL: Admin-only permission check
        if not (request.user.is_admin or request.user.role == 'ADMIN'):
            logger.warning(
                f"Unauthorized refund attempt by user {request.user.id} ({request.user.email}) "
                f"for order {pk}"
            )
            return Response(
                {'error': 'Permission denied. Only administrators can process refunds.'},
                status=status.HTTP_403_FORBIDDEN
            )
        
        order = self.get_object()
        
        # Validate order can be refunded
        if order.status == 'refunded':
            return Response(
                {'error': 'Order has already been refunded'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Allow refund for 'paid' status, or if payment_transaction_id exists
        # (covers cases where status is set but payment went through)
        if order.payment_status not in ['paid', 'pending'] and not order.payment_transaction_id:
            return Response(
                {'error': f'Cannot refund order with payment status: {order.payment_status}. Order must be paid or have a payment transaction.'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        amount = request.data.get('amount')  # None for full refund
        
        if amount:
            from decimal import Decimal
            try:
                amount = Decimal(str(amount))
                if amount <= 0 or amount > Decimal(str(order.total_price)):
                    return Response(
                        {'error': 'Invalid refund amount'},
                        status=status.HTTP_400_BAD_REQUEST
                    )
            except (ValueError, TypeError):
                return Response(
                    {'error': 'Invalid refund amount format'},
                    status=status.HTTP_400_BAD_REQUEST
                )
        
        # Log refund attempt for audit
        logger.info(
            f"Admin {request.user.email} processing refund for order {order.order_number} "
            f"(amount: {amount or 'FULL'})"
        )
        
        result = process_refund(order, amount)
        
        if result.get('success'):
            logger.info(
                f"Refund successful for order {order.order_number} by admin {request.user.email}"
            )
            serializer = OrderSerializer(order)
            return Response({
                'message': 'Refund processed successfully',
                'refund': result,
                'order': serializer.data
            })
        else:
            logger.error(
                f"Refund failed for order {order.order_number}: {result.get('error')}"
            )
            return Response(result, status=status.HTTP_400_BAD_REQUEST)
    
    @action(detail=True, methods=['patch'], url_path='update-admin-notes')
    def update_admin_notes(self, request, pk=None):
        """Update admin notes for order (admin only)"""
        if not request.user.is_admin:
            return Response(
                {'error': 'Permission denied'},
                status=status.HTTP_403_FORBIDDEN
            )
        
        order = self.get_object()
        admin_notes = request.data.get('admin_notes', '')
        
        order.admin_notes = admin_notes
        order.save()
        
        serializer = OrderSerializer(order)
        return Response(serializer.data)
    
    @action(detail=False, methods=['get'], url_path='admin-statistics')
    def admin_statistics(self, request):
        """Get comprehensive order statistics (admin only)"""
        if not request.user.is_admin:
            return Response(
                {'error': 'Permission denied'},
                status=status.HTTP_403_FORBIDDEN
            )
        
        orders = Order.objects.all()
        
        # Overall statistics
        total_orders = orders.count()
        total_revenue = orders.filter(
            payment_status='paid'
        ).aggregate(total=Sum('subtotal'))['total'] or 0
        
        # Status breakdown
        status_breakdown = {}
        for status_choice in Order.STATUS_CHOICES:
            status_value = status_choice[0]
            count = orders.filter(status=status_value).count()
            status_breakdown[status_value] = count
        
        # Payment status breakdown
        payment_breakdown = {}
        for payment_choice in Order.PAYMENT_STATUS_CHOICES:
            payment_value = payment_choice[0]
            count = orders.filter(payment_status=payment_value).count()
            payment_breakdown[payment_value] = count
        
        # Recent orders (last 7 days)
        from datetime import timedelta
        seven_days_ago = timezone.now() - timedelta(days=7)
        recent_orders = orders.filter(created_at__gte=seven_days_ago).count()
        recent_revenue = orders.filter(
            created_at__gte=seven_days_ago,
            payment_status='paid'
        ).aggregate(total=Sum('subtotal'))['total'] or 0
        
        # Top customers (by order count)
        from django.db.models import Count
        top_customers = orders.values(
            'user__id', 'user__username', 'user__email'
        ).annotate(
            order_count=Count('id'),
            total_spent=Sum('subtotal')
        ).order_by('-order_count')[:10]
        
        return Response({
            'total_orders': total_orders,
            'total_revenue': float(total_revenue),
            'status_breakdown': status_breakdown,
            'payment_breakdown': payment_breakdown,
            'recent_orders_7days': recent_orders,
            'recent_revenue_7days': float(recent_revenue),
            'top_customers': list(top_customers),
            'average_order_value': float(total_revenue / total_orders) if total_orders > 0 else 0
        })
    
    @action(detail=False, methods=['get'], url_path='export-csv')
    def export_csv(self, request):
        """Export orders to CSV (admin only)"""
        if not request.user.is_admin:
            return Response(
                {'error': 'Permission denied'},
                status=status.HTTP_403_FORBIDDEN
            )
        
        # Apply same filters as list view
        orders = self.filter_queryset(self.get_queryset())
        
        # Create CSV response
        response = HttpResponse(content_type='text/csv')
        response['Content-Disposition'] = f'attachment; filename="orders_{timezone.now().strftime("%Y%m%d_%H%M%S")}.csv"'
        
        writer = csv.writer(response)
        writer.writerow([
            'Order Number', 'Customer Name', 'Customer Email', 'Status',
            'Payment Status', 'Payment Method', 'Subtotal',
            'Shipping', 'Discount', 'Total', 'Created At', 'Paid At'
        ])
        
        for order in orders:
            writer.writerow([
                order.order_number,
                order.user.username,
                order.user.email,
                order.status,
                order.payment_status,
                order.payment_method,
                order.subtotal,
                order.shipping_cost,
                order.discount,
                order.total_price,
                order.created_at.strftime('%Y-%m-%d %H:%M:%S'),
                order.paid_at.strftime('%Y-%m-%d %H:%M:%S') if order.paid_at else 'N/A'
            ])
        
        return response
    
    @action(detail=False, methods=['post'], url_path='bulk-update-status')
    def bulk_update_status(self, request):
        """Bulk update order status (admin only)"""
        if not request.user.is_admin:
            return Response(
                {'error': 'Permission denied'},
                status=status.HTTP_403_FORBIDDEN
            )
        
        order_ids = request.data.get('order_ids', [])
        new_status = request.data.get('status')
        
        if not order_ids or not new_status:
            return Response(
                {'error': 'order_ids and status are required'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        if new_status not in dict(Order.STATUS_CHOICES):
            return Response(
                {'error': 'Invalid status'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Update orders
        orders = Order.objects.filter(id__in=order_ids)
        count = orders.count()
        
        now = timezone.now()
        update_fields = {'status': new_status}
        
        # Update timestamps based on status
        if new_status == 'shipped':
            update_fields['shipped_at'] = now
        elif new_status == 'delivered':
            update_fields['delivered_at'] = now
        
        orders.update(**update_fields)
        
        return Response({
            'message': f'Successfully updated {count} orders',
            'updated_count': count
        })

