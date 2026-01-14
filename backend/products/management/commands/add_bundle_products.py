"""
Management command to add products to a bundle promotion
Usage: python manage.py add_bundle_products <promotion_id> <product_id1> <product_id2> ...
"""
from django.core.management.base import BaseCommand, CommandError
from products.models import Promotion, Product, PromotionBundle


class Command(BaseCommand):
    help = 'Add products to a bundle promotion'

    def add_arguments(self, parser):
        parser.add_argument('promotion_id', type=int, help='Promotion ID')
        parser.add_argument('product_ids', nargs='+', help='Product IDs to add to bundle')
        parser.add_argument(
            '--clear',
            action='store_true',
            help='Clear existing bundle products before adding new ones',
        )

    def handle(self, *args, **options):
        promotion_id = options['promotion_id']
        product_ids = options['product_ids']
        clear_existing = options['clear']

        # Get promotion
        try:
            promotion = Promotion.objects.get(id=promotion_id)
        except Promotion.DoesNotExist:
            raise CommandError(f'Promotion with ID {promotion_id} does not exist')

        self.stdout.write(f'\nPromotion: {promotion.name}')
        self.stdout.write(f'Discount: {promotion.discount_value}{"%" if promotion.discount_type == "percentage" else " fixed"}')
        self.stdout.write(f'Active: {"Yes" if promotion.is_active else "No"}')
        self.stdout.write(f'Dates: {promotion.start_date} to {promotion.end_date}\n')

        # Clear existing if requested
        if clear_existing:
            existing_count = promotion.bundles.count()
            if existing_count > 0:
                promotion.bundles.all().delete()
                self.stdout.write(self.style.WARNING(f'Cleared {existing_count} existing bundle products'))

        # Add products
        added = 0
        skipped = 0
        
        for product_id in product_ids:
            try:
                product = Product.objects.get(id=product_id)
                
                # Check if already exists
                if PromotionBundle.objects.filter(promotion=promotion, required_product=product).exists():
                    self.stdout.write(self.style.WARNING(f'  ⚠️  Skipped: {product.name} (already in bundle)'))
                    skipped += 1
                else:
                    PromotionBundle.objects.create(
                        promotion=promotion,
                        required_product=product
                    )
                    self.stdout.write(self.style.SUCCESS(f'  ✓ Added: {product.name}'))
                    added += 1
                    
            except Product.DoesNotExist:
                self.stdout.write(self.style.ERROR(f'  ✗ Product ID {product_id} does not exist'))

        # Summary
        self.stdout.write('\n' + '='*60)
        self.stdout.write(self.style.SUCCESS(f'Added {added} product(s) to bundle'))
        if skipped > 0:
            self.stdout.write(self.style.WARNING(f'Skipped {skipped} duplicate(s)'))
        
        total = promotion.bundles.count()
        if total < 2:
            self.stdout.write(self.style.ERROR(f'\n⚠️  WARNING: Bundle only has {total} product(s)'))
            self.stdout.write('Bundle promotions should have at least 2 products!')
        else:
            self.stdout.write(self.style.SUCCESS(f'\n✓ Bundle now has {total} products'))
            
        self.stdout.write('\nCurrent bundle products:')
        for bundle in promotion.bundles.select_related('required_product').all():
            self.stdout.write(f'  • {bundle.required_product.name} (ID: {bundle.required_product.id})')
        
        self.stdout.write('='*60)
