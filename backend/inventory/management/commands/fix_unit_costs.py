from django.core.management.base import BaseCommand
from inventory.models import StockItem
from decimal import Decimal


class Command(BaseCommand):
    help = 'Fix StockItem records where unit_cost was incorrectly entered as line total. Divides by quantity to get actual unit cost.'

    def add_arguments(self, parser):
        parser.add_argument('--dry-run', action='store_true', help='Show what would be fixed without making changes')
        parser.add_argument('--threshold', type=float, default=10000, help='Flag unit costs above this threshold as potentially incorrect (default: 10000)')
        parser.add_argument('--fix-all', action='store_true', help='Fix all flagged items automatically')
        parser.add_argument('--stock-import-id', type=int, help='Only check items from specific import')

    def handle(self, *args, **options):
        dry_run = options['dry_run']
        threshold = Decimal(str(options['threshold']))
        fix_all = options['fix_all']
        import_id = options.get('stock_import_id')
        
        # Query stock items
        qs = StockItem.objects.all()
        if import_id:
            qs = qs.filter(stock_import_id=import_id)
        
        suspicious_items = []
        
        for item in qs:
            # Check if unit_cost seems too high (might be line total)
            if item.unit_cost >= threshold and item.quantity > 1:
                # Calculate what unit cost would be if we divide by quantity
                calculated_unit_cost = item.unit_cost / item.quantity
                
                # Get the variant's selling price for comparison
                try:
                    selling_price = item.variant.get_current_price()
                except:
                    selling_price = None
                
                suspicious_items.append({
                    'item': item,
                    'current_unit_cost': item.unit_cost,
                    'calculated_unit_cost': calculated_unit_cost,
                    'selling_price': selling_price,
                    'quantity': item.quantity,
                    'current_line_total': item.unit_cost * item.quantity,
                })
        
        if not suspicious_items:
            self.stdout.write(self.style.SUCCESS('✓ No suspicious unit costs found!'))
            return
        
        self.stdout.write(self.style.WARNING(f'Found {len(suspicious_items)} suspicious StockItem records:\n'))
        
        for data in suspicious_items:
            item = data['item']
            self.stdout.write(f"StockItem ID: {item.id}")
            self.stdout.write(f"  Import: {item.stock_import.import_number}")
            self.stdout.write(f"  Variant: {item.variant.sku} ({item.variant.product.name})")
            self.stdout.write(f"  Quantity: {data['quantity']}")
            self.stdout.write(self.style.ERROR(f"  Current Unit Cost: ${data['current_unit_cost']:,.2f}"))
            self.stdout.write(f"  Current Line Total: ${data['current_line_total']:,.2f}")
            self.stdout.write(self.style.WARNING(f"  → Calculated Unit Cost (÷ quantity): ${data['calculated_unit_cost']:,.2f}"))
            if data['selling_price']:
                self.stdout.write(f"  Selling Price (for reference): ${data['selling_price']:,.2f}")
            else:
                self.stdout.write(self.style.WARNING(f"  Selling Price: Not set"))
            
            # Suggest the fix
            if data['calculated_unit_cost'] < data['current_unit_cost']:
                if fix_all:
                    if dry_run:
                        self.stdout.write(self.style.SUCCESS(f"  [DRY RUN] Would update unit_cost to ${data['calculated_unit_cost']:,.2f}"))
                    else:
                        old_cost = item.unit_cost
                        item.unit_cost = data['calculated_unit_cost']
                        item.save()
                        
                        # Update the StockImport total_cost
                        stock_import = item.stock_import
                        stock_import.total_cost = sum(
                            si.quantity * si.unit_cost 
                            for si in stock_import.items.all()
                        )
                        stock_import.save()
                        
                        self.stdout.write(self.style.SUCCESS(f"  ✓ Updated: ${old_cost:,.2f} → ${item.unit_cost:,.2f}"))
                else:
                    self.stdout.write(self.style.WARNING(f"  → To fix: Run with --fix-all flag"))
            
            self.stdout.write('')
        
        if not dry_run and fix_all:
            self.stdout.write(self.style.SUCCESS(f'✓ Fixed {len(suspicious_items)} records'))
        elif dry_run:
            self.stdout.write(self.style.WARNING('[DRY RUN] No changes made. Remove --dry-run to apply fixes.'))
        else:
            self.stdout.write(self.style.WARNING('Add --fix-all flag to automatically fix these items'))
