from django.core.management.base import BaseCommand
from django.contrib.auth import get_user_model

from cart.models import Cart, CartItem
from products.models import ProductVariant


class Command(BaseCommand):
    help = (
        "Add a test cart item for a user (creates cart if missing).\n"
        "Usage: python manage.py add_test_cart_item --user 9 [--variant 1]"
    )

    def add_arguments(self, parser):
        parser.add_argument('--user', type=int, required=True, help='User ID')
        parser.add_argument('--variant', type=int, required=False, help='ProductVariant ID')

    def handle(self, *args, **options):
        User = get_user_model()
        user_id = options.get('user')
        variant_id = options.get('variant')

        try:
            user = User.objects.get(pk=user_id)
        except User.DoesNotExist:
            self.stderr.write(f'User with id={user_id} not found')
            return

        cart, _ = Cart.objects.get_or_create(user=user)

        if variant_id:
            try:
                variant = ProductVariant.objects.get(pk=variant_id)
            except ProductVariant.DoesNotExist:
                self.stderr.write(f'ProductVariant with id={variant_id} not found')
                return
        else:
            variant = ProductVariant.objects.first()
            if not variant:
                self.stderr.write('No ProductVariant exists in the database')
                return

        existing = CartItem.objects.filter(cart=cart, variant=variant).first()
        if existing:
            self.stdout.write(f'CartItem already exists (id={existing.id}) for user={user_id}')
            return

        CartItem.objects.create(cart=cart, product=variant.product, variant=variant, quantity=1)
        self.stdout.write(f'Added variant id={variant.id} to cart for user id={user_id}')
