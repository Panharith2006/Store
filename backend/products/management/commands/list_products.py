"""
List products to help find IDs for bundle creation
Usage: python manage.py list_products [--search "keyword"]
"""
from django.core.management.base import BaseCommand
from products.models import Product


class Command(BaseCommand):
    help = 'List all products with their IDs'

    def add_arguments(self, parser):
        parser.add_argument(
            '--search',
            type=str,
            help='Search products by name',
        )
        parser.add_argument(
            '--limit',
            type=int,
            default=20,
            help='Maximum number of products to show (default: 20)',
        )

    def handle(self, *args, **options):
        search = options.get('search')
        limit = options.get('limit')

        products = Product.objects.filter(is_active=True)
        
        if search:
            products = products.filter(name__icontains=search)
            self.stdout.write(f'\nSearching for: "{search}"\n')
        else:
            self.stdout.write('\nAll Active Products:\n')

        products = products[:limit]

        if not products.exists():
            self.stdout.write(self.style.WARNING('No products found'))
            return

        self.stdout.write('='*80)
        self.stdout.write(f'{"ID":<40} {"Name":<40}')
        self.stdout.write('='*80)
        
        for product in products:
            # Get price info
            variants = product.variants.filter(is_active=True)
            price_info = ""
            if variants.exists():
                prices = []
                for v in variants:
                    price = v.get_current_price()
                    if price:
                        prices.append(float(price))
                if prices:
                    min_price = min(prices)
                    price_info = f" (${min_price:.2f})"
            
            self.stdout.write(f'{str(product.id):<40} {product.name[:38]:<40}{price_info}')

        self.stdout.write('='*80)
        self.stdout.write(f'\nShowing {products.count()} product(s)')
        
        if products.count() == limit:
            self.stdout.write(self.style.WARNING(f'(Limited to {limit} results. Use --limit to see more)'))
        
        self.stdout.write('\nTo add products to a bundle promotion, use:')
        self.stdout.write(self.style.SUCCESS('  python manage.py add_bundle_products <promotion_id> <product_id1> <product_id2> ...'))
