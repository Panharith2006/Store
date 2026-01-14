"""
Management command to initialize VariantStock records for all variants.
Sets default min_stock_level to 10 (can be customized per variant later).
"""
from django.core.management.base import BaseCommand
from products.models import ProductVariant, VariantStock


class Command(BaseCommand):
    help = 'Initialize VariantStock records for all variants with default min_stock_level'

    def add_arguments(self, parser):
        parser.add_argument(
            '--min-level',
            type=int,
            default=10,
            help='Default min_stock_level to set (default: 10)',
        )

    def handle(self, *args, **options):
        min_level = options['min_level']
        
        self.stdout.write('Initializing VariantStock records...')
        
        variants = ProductVariant.objects.all()
        created_count = 0
        updated_count = 0
        
        for variant in variants:
            vs, created = VariantStock.objects.get_or_create(
                variant=variant,
                defaults={
                    'quantity': 0,
                    'min_stock_level': min_level
                }
            )
            
            if created:
                created_count += 1
                self.stdout.write(f'  Created stock for {variant.sku}: qty=0, min={min_level}')
            else:
                # If already exists but min_stock_level is 0, update it
                if vs.min_stock_level == 0:
                    vs.min_stock_level = min_level
                    vs.save()
                    updated_count += 1
                    self.stdout.write(f'  Updated min for {variant.sku}: min={min_level}')
        
        self.stdout.write(
            self.style.SUCCESS(
                f'\nDone! Created {created_count}, updated {updated_count} VariantStock records.'
            )
        )
        self.stdout.write(
            f'All variants now have min_stock_level >= {min_level}. '
            'Adjust individual levels via admin UI or API.'
        )
