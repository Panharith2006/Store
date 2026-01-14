"""
Management command to process a Stripe Checkout Session by session_id.
Usage: python manage.py process_session --session=cs_test_xxx
"""
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone
from django.conf import settings
import stripe

from cart.models import Cart
from orders.models import Order, OrderItem
from products.models import VariantStock

stripe.api_key = getattr(settings, 'STRIPE_SECRET_KEY', '')


class Command(BaseCommand):
    help = 'Process a Stripe Checkout Session by session_id and create the corresponding order.'

    def add_arguments(self, parser):
        parser.add_argument('--session', type=str, required=True, help='Stripe Checkout session id')

    def handle(self, *args, **options):
        session_id = options['session']

        if not stripe.api_key:
            self.stdout.write(self.style.ERROR('STRIPE_SECRET_KEY is not configured'))
            return

        try:
            session = stripe.checkout.Session.retrieve(session_id)
        except Exception as e:
            self.stdout.write(self.style.ERROR(f'Error retrieving session: {e}'))
            return

        self.stdout.write(self.style.SUCCESS(f'Retrieved session {session.get("id")} with payment_status={session.get("payment_status")}'))

        if session.get('payment_status') not in ('paid', 'paid_and_capture', 'succeeded'):
            self.stdout.write(self.style.ERROR('Payment not completed for session'))
            return

        metadata = session.get('metadata', {}) or {}
        cart_id = metadata.get('cart_id')

        if not cart_id:
            self.stdout.write(self.style.ERROR('No cart_id in session metadata'))
            return

        try:
            with transaction.atomic():
                cart = Cart.objects.select_for_update().filter(id=cart_id).first()
                if not cart:
                    self.stdout.write(self.style.ERROR(f'Cart {cart_id} not found'))
                    return

                cart.lock_prices()

                if Order.objects.filter(stripe_session_id=session_id).exists():
                    o = Order.objects.get(stripe_session_id=session_id)
                    self.stdout.write(self.style.WARNING(f'Session already processed: order {o.order_number}'))
                    return

                order = Order.objects.create(
                    user=cart.user,
                    payment_method='stripe',
                    payment_status='paid',
                    status='pending',
                    subtotal=cart.get_total_price(),
                    total_price=cart.get_total_price(),
                    paid_at=timezone.now(),
                    stripe_session_id=session_id,
                )

                for ci in cart.items.select_related('variant__product').all():
                    try:
                        stock = VariantStock.objects.select_for_update().get(variant=ci.variant)
                        if stock.quantity < ci.quantity:
                            self.stdout.write(self.style.WARNING(f'Low stock for {ci.variant.sku}'))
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

                cart.items.all().delete()

                self.stdout.write(self.style.SUCCESS(f'Created order {order.order_number} (id={order.id})'))

        except Exception as e:
            self.stdout.write(self.style.ERROR(f'Error processing session: {e}'))
            import traceback
            traceback.print_exc()
