"""
Management command to simulate Stripe webhook for local testing
Usage: python manage.py simulate_stripe_webhook --cart-id=123
"""
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone
from cart.models import Cart
from orders.models import Order, OrderItem
from products.models import VariantStock
import uuid


class Command(BaseCommand):
    help = 'Simulate Stripe checkout.session.completed webhook for local testing'

    def add_arguments(self, parser):
        parser.add_argument('--cart-id', type=int, help='Cart ID to process')
        parser.add_argument('--user-id', type=int, help='User ID (if cart not found by cart-id)')

    def handle(self, *args, **options):
        cart_id = options.get('cart_id')
        user_id = options.get('user_id')

        if not cart_id and not user_id:
            self.stdout.write(self.style.ERROR('Please provide --cart-id or --user-id'))
            return

        try:
            # Find cart
            if cart_id:
                cart = Cart.objects.filter(id=cart_id).first()
            elif user_id:
                cart = Cart.objects.filter(user_id=user_id).first()
            
            if not cart:
                self.stdout.write(self.style.ERROR(f'Cart not found'))
                return

            if not cart.items.exists():
                self.stdout.write(self.style.ERROR('Cart is empty'))
                return

            # Simulate webhook processing
            with transaction.atomic():
                cart.lock_prices()

                # Create Order
                order = Order.objects.create(
                    user=cart.user,
                    payment_method='stripe',
                    payment_status='paid',
                    status='pending',
                    subtotal=cart.get_total_price(),
                    total_price=cart.get_total_price(),
                    paid_at=timezone.now(),
                    stripe_session_id=f'simulated_{uuid.uuid4().hex[:24]}',
                )

                # Deduct stock and create OrderItems
                for ci in cart.items.select_related('variant', 'product').all():
                    try:
                        stock = VariantStock.objects.select_for_update().get(variant=ci.variant)
                        if stock.quantity < ci.quantity:
                            self.stdout.write(self.style.WARNING(
                                f'Low stock for {ci.variant.sku}: need {ci.quantity}, have {stock.quantity}'
                            ))
                        stock.quantity = max(0, stock.quantity - ci.quantity)
                        stock.save()
                    except VariantStock.DoesNotExist:
                        pass

                    OrderItem.objects.create(
                        order=order,
                        variant=ci.variant,
                        quantity=ci.quantity,
                        price=ci.locked_price or ci.variant.get_current_price(),
                    )

                # Clear cart
                cart.items.all().delete()

                self.stdout.write(self.style.SUCCESS(
                    f'✅ Order created successfully!\n'
                    f'   Order Number: {order.order_number}\n'
                    f'   Order ID: {order.id}\n'
                    f'   Total: ${order.total_price}\n'
                    f'   Status: {order.status}\n'
                    f'   Payment Status: {order.payment_status}'
                ))

        except Exception as e:
            self.stdout.write(self.style.ERROR(f'Error: {str(e)}'))
            import traceback
            traceback.print_exc()
