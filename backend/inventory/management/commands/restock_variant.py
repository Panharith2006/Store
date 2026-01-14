from django.core.management.base import BaseCommand, CommandParser
from inventory.models import Stock, StockMovement
from products.models import ProductVariant

class Command(BaseCommand):
    help = "Restocks a product variant by a specified quantity."

    def add_arguments(self, parser: CommandParser) -> None:
        parser.add_argument("variant_id", type=str, help="ID (slug) of the product variant to restock.")
        parser.add_argument("quantity", type=int, help="Quantity to add to the stock.")

    def handle(self, *args, **options):
        variant_id = options["variant_id"]
        quantity = options["quantity"]

        try:
            variant = ProductVariant.objects.get(id=variant_id)
        except ProductVariant.DoesNotExist:
            self.stderr.write(self.style.ERROR(f"ProductVariant with id {variant_id} does not exist."))
            return

        stock, created = Stock.objects.get_or_create(variant=variant, warehouse='default')
        stock.quantity += quantity
        stock.save()

        StockMovement.objects.create(
            variant=variant,
            warehouse=stock.warehouse,
            movement_type=StockMovement.MovementType.IMPORT,
            quantity=quantity,
            reference_number="manual_restock"
        )

        self.stdout.write(self.style.SUCCESS(f"Successfully restocked {variant.product.name} ({variant.sku}) by {quantity}. New available quantity: {stock.available_quantity}"))
