from django.core.management.base import BaseCommand
from django.utils import timezone
from products.models import ProductVariant, VariantPrice
from decimal import Decimal


class Command(BaseCommand):
    help = 'Find and fix variants with missing VariantPrice records. Creates launch prices with a default value if needed.'

    def add_arguments(self, parser):
        parser.add_argument('--default-price', type=float, default=0.0, help='Default price to set for variants without prices (0 = skip)')
        parser.add_argument('--dry-run', action='store_true', help='Show what would be done without making changes')
        parser.add_argument('--product', type=str, help='Filter by product id')
        parser.add_argument('--sku', type=str, help='Filter by variant SKU')

    def handle(self, *args, **options):
        default_price = Decimal(str(options['default_price']))
        dry_run = options['dry_run']
        product_id = options.get('product')
        sku = options.get('sku')
        
        now = timezone.now().date()

        # Get all active variants
        qs = ProductVariant.objects.filter(is_active=True)
        if product_id:
            qs = qs.filter(product_id=product_id)
        if sku:
            qs = qs.filter(sku__iexact=sku)

        variants_without_price = []
        variants_with_inactive_price = []

        for v in qs:
            # Check if variant has any price records
            if not v.prices.exists():
                variants_without_price.append(v)
            else:
                # Check if variant has an active price for today
                active_price = v.get_current_price()
                if active_price is None:
                    variants_with_inactive_price.append(v)

        self.stdout.write(self.style.WARNING(f'\nFound {len(variants_without_price)} variants with NO price records'))
        self.stdout.write(self.style.WARNING(f'Found {len(variants_with_inactive_price)} variants with INACTIVE prices only\n'))

        if variants_without_price:
            self.stdout.write(self.style.ERROR('Variants with NO VariantPrice records:'))
            for v in variants_without_price:
                self.stdout.write(f'  - SKU: {v.sku}, Product: {v.product.name}, Storage: {v.storage}, Color: {v.color}')
                
                if default_price > 0:
                    if dry_run:
                        self.stdout.write(self.style.SUCCESS(f'    [DRY RUN] Would create price: ${default_price}'))
                    else:
                        VariantPrice.objects.create(
                            variant=v,
                            price=default_price,
                            start_date=now,
                            reason='launch'
                        )
                        self.stdout.write(self.style.SUCCESS(f'    ✓ Created price: ${default_price}'))

        if variants_with_inactive_price:
            self.stdout.write(self.style.WARNING('\nVariants with INACTIVE prices (all have future start_date or past end_date):'))
            for v in variants_with_inactive_price:
                prices = list(v.prices.values('id', 'price', 'start_date', 'end_date'))
                self.stdout.write(f'  - SKU: {v.sku}, Product: {v.product.name}')
                for p in prices:
                    self.stdout.write(f'    Price: ${p["price"]}, Start: {p["start_date"]}, End: {p["end_date"]}')
                cmd = f'    → To fix: Update start_date to {now} or remove end_date in admin'
                self.stdout.write(self.style.WARNING(cmd))

        if not dry_run and (variants_without_price or variants_with_inactive_price):
            self.stdout.write(self.style.SUCCESS(f'\n✓ Processed {len(variants_without_price)} variants'))
        elif dry_run:
            self.stdout.write(self.style.WARNING('\n[DRY RUN] No changes made. Remove --dry-run to apply fixes.'))
        else:
            self.stdout.write(self.style.SUCCESS('\n✓ All active variants have valid prices!'))
