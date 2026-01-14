from django.core.management.base import BaseCommand
from django.utils import timezone
from products.models import ProductVariant, VariantPrice
from django.db.models import Q

class Command(BaseCommand):
    help = 'Inspect VariantPrice rows and report active prices for variants. Use --sku <SKU> or --variant <ID> or --product <PRODUCT_ID>'

    def add_arguments(self, parser):
        parser.add_argument('--sku', type=str, help='Filter by variant SKU')
        parser.add_argument('--variant', type=str, help='Filter by variant id')
        parser.add_argument('--product', type=str, help='Filter by product id')

    def handle(self, *args, **options):
        sku = options.get('sku')
        variant_id = options.get('variant')
        product_id = options.get('product')
        now = timezone.now().date()

        qs = ProductVariant.objects.all().order_by('product__name', 'sku')
        if sku:
            qs = qs.filter(sku__iexact=sku)
        if variant_id:
            qs = qs.filter(id=variant_id)
        if product_id:
            qs = qs.filter(product_id=product_id)

        if not qs.exists():
            self.stdout.write(self.style.WARNING('No variants matched the query'))
            return

        for v in qs:
            self.stdout.write('---')
            self.stdout.write(f'Variant: id={v.id} sku={v.sku} product={v.product.name if v.product else v.product_id}')
            try:
                current = v.get_current_price()
            except Exception as e:
                current = f'ERROR: {e}'
            self.stdout.write(f'get_current_price(): {current}')

            prices = VariantPrice.objects.filter(variant=v).order_by('-start_date', '-id')
            if not prices.exists():
                self.stdout.write('  No VariantPrice rows found')
                continue

            self.stdout.write('  VariantPrice rows:')
            for p in prices:
                active = (p.start_date <= now) and (p.end_date is None or p.end_date >= now)
                self.stdout.write(f'    id={p.id} price={p.price} start={p.start_date} end={p.end_date} active={active}')

            # Summarize active
            active_qs = prices.filter(start_date__lte=now).filter(Q(end_date__isnull=True) | Q(end_date__gte=now))
            if active_qs.exists():
                top = active_qs.order_by('-start_date', '-id').first()
                self.stdout.write(self.style.SUCCESS(f'  Active price (chosen): id={top.id} price={top.price} start={top.start_date} end={top.end_date}'))
            else:
                self.stdout.write(self.style.WARNING('  No active VariantPrice for today'))

        self.stdout.write('Done')
