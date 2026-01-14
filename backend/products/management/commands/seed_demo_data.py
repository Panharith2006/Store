from django.core.management.base import BaseCommand
from django.utils import timezone
from django.db import transaction
from django.utils.text import slugify
import random
import decimal

from products.models import Product, ProductVariant, Brand, Category
from inventory.models import Stock, StockMovement
from orders.models import Order, OrderItem
from users.models import User


def make_price(x):
    return decimal.Decimal(str(x)).quantize(decimal.Decimal('0.01'))


class Command(BaseCommand):
    help = 'Seed the database with demo products, variants, stock and orders for testing/analytics'

    def handle(self, *args, **options):
        with transaction.atomic():
            now = timezone.now()

            # Create or get a demo admin and a demo customer
            admin_user, _ = User.objects.get_or_create(
                username='demo_admin',
                defaults={
                    'email': 'admin@example.com',
                    'first_name': 'Demo',
                    'last_name': 'Admin',
                    'role': 'ADMIN',
                    'is_staff': True,
                    'is_superuser': True,
                }
            )
            if not admin_user.password:
                admin_user.set_password('adminpass')
                admin_user.save()

            demo_user, _ = User.objects.get_or_create(
                username='jane.doe',
                defaults={
                    'email': 'jane.doe@example.com',
                    'first_name': 'Jane',
                    'last_name': 'Doe',
                    'role': 'USER',
                }
            )
            if not demo_user.password:
                demo_user.set_password('password')
                demo_user.save()

            # Use a default warehouse name (no Warehouse model)
            warehouse = 'default'

            # Create some brands and categories
            brands = []
            for bname in ['Acme', 'PanTech', 'Nova Mobile', 'ElectroCo', 'HomeGizmo']:
                brand, _ = Brand.objects.get_or_create(name=bname, defaults={'description': f'{bname} products'})
                brands.append(brand)

            categories = []
            for cname in ['Smart Phone', 'Laptop', 'Accessories', 'Audio', 'Home Appliances']:
                cat, _ = Category.objects.get_or_create(name=cname, defaults={'description': f'{cname} category'})
                categories.append(cat)

            # Example products data (realistic-looking)
            demo_products = [
                {
                    'name': 'Smart Phone 1TB Gold',
                    'brand': brands[0],
                    'category': categories[0],
                    'base_price': make_price(1200.00),
                    'description': 'Flagship smart phone with 1TB storage and premium gold finish.',
                    'images': [],
                    'variants': [
                        {'storage': '1TB', 'color': 'Gold', 'price': make_price(1200.00), 'stock': 15, 'sku': 'smart-phone-1tb-gold'},
                    ]
                },
                {
                    'name': 'Iphone 14 Pro 233 Black',
                    'brand': brands[1],
                    'category': categories[0],
                    'base_price': make_price(40.00),
                    'description': 'Compact pro phone in 233 Black finish.',
                    'images': [],
                    'variants': [
                        {'storage': '64GB', 'color': '233 Black', 'price': make_price(40.00), 'stock': 10, 'sku': 'iphone-14-pro-233-black'},
                    ]
                },
                {
                    'name': 'PanTech Laptop Pro 16',
                    'brand': brands[2],
                    'category': categories[1],
                    'base_price': make_price(1800.00),
                    'description': '16-inch laptop for creators and professionals.',
                    'variants': [
                        {'storage': '512GB', 'color': 'Space Gray', 'price': make_price(1800.00), 'stock': 8, 'sku': 'pant-pro-16-512-space'},
                        {'storage': '1TB', 'color': 'Space Gray', 'price': make_price(2000.00), 'stock': 5, 'sku': 'pant-pro-16-1tb-space'},
                    ]
                },
                {
                    'name': 'Nova Wireless Headphones',
                    'brand': brands[3],
                    'category': categories[3],
                    'base_price': make_price(199.99),
                    'description': 'Noise-cancelling wireless headphones with long battery life.',
                    'variants': [
                        {'storage': '', 'color': 'Black', 'price': make_price(199.99), 'stock': 25, 'sku': 'nova-headphones-black'},
                        {'storage': '', 'color': 'White', 'price': make_price(199.99), 'stock': 20, 'sku': 'nova-headphones-white'},
                    ]
                },
                {
                    'name': 'HomeGizmo Smart Plug',
                    'brand': brands[4],
                    'category': categories[4],
                    'base_price': make_price(29.99),
                    'description': 'Smart plug with energy monitoring.',
                    'variants': [
                        {'storage': '', 'color': 'Single Pack', 'price': make_price(29.99), 'stock': 100, 'sku': 'hg-smartplug-1'},
                        {'storage': '', 'color': '3-Pack', 'price': make_price(79.99), 'stock': 50, 'sku': 'hg-smartplug-3'},
                    ]
                }
            ]

            created_variants = []

            for p in demo_products:
                pid = slugify(p['name'])[:100]
                product, created = Product.objects.get_or_create(
                    id=pid,
                    defaults={
                        'name': p['name'],
                        'brand': p['brand'],
                        'category': p['category'],
                        'base_price': p['base_price'],
                        'image': p.get('image',''),
                        'images': p.get('images', []),
                        'description': p.get('description',''),
                    }
                )
                if created:
                    self.stdout.write(self.style.SUCCESS(f'Created product {product.id}'))

                for v in p.get('variants', []):
                    vid = v.get('sku') or f"{product.id}-{v.get('storage','')}-{v.get('color','')}-{random.randint(1000,9999)}"
                    vid = slugify(vid)[:100]
                    variant, vcreated = ProductVariant.objects.get_or_create(
                        id=vid,
                        defaults={
                            'product': product,
                            'storage': v.get('storage',''),
                            'color': v.get('color',''),
                            'price': v.get('price', product.base_price),
                            'stock': v.get('stock', 0),
                            'sku': v.get('sku') or vid,
                            'images': v.get('images', []),
                        }
                    )
                    created_variants.append(variant)

                    # create Stock row for variant
                    stock_obj, screated = Stock.objects.get_or_create(
                        variant=variant,
                        defaults={
                            'warehouse': warehouse,
                            'quantity': v.get('stock', 0),
                            'reserved_quantity': 0,
                            'low_stock_threshold': 5,
                            'last_restocked_at': now,
                        }
                    )
                    if not screated:
                        # update quantity if different
                        if stock_obj.quantity != v.get('stock', 0):
                            stock_obj.quantity = v.get('stock', 0)
                            stock_obj.last_restocked_at = now
                            stock_obj.save()

                    # record a stock import movement
                    StockMovement.objects.create(
                        warehouse=warehouse,
                        variant=variant,
                        movement_type=StockMovement.MovementType.IMPORT,
                        quantity=v.get('stock', 0),
                        reference_number=f'SEED-{variant.id}',
                        notes='Initial demo stock import',
                        created_by=admin_user
                    )

            # Create some demo orders (spread over the last 60 days)
            if created_variants:
                for i in range(40):
                    variant = random.choice(created_variants)
                    qty = random.choice([1,1,1,2,3])
                    unit_price = variant.price
                    subtotal = unit_price * qty
                    days_ago = random.randint(0, 60)
                    created_at = now - timezone.timedelta(days=days_ago, hours=random.randint(0,23), minutes=random.randint(0,59))

                    order = Order.objects.create(
                        user=demo_user,
                        shipping_name=f"{demo_user.first_name} {demo_user.last_name}",
                        shipping_email=demo_user.email or 'jane.doe@example.com',
                        shipping_phone='+10000000001',
                        shipping_address_line1='42 Demo Street',
                        shipping_city='Demo City',
                        shipping_state='Demo State',
                        shipping_postal_code='12345',
                        shipping_country='USA',
                        payment_method=Order.PaymentMethod.CREDIT_CARD,
                        payment_status='PAID',
                        subtotal=subtotal,
                        tax=make_price(0),
                        shipping_cost=make_price(0),
                        discount=make_price(0),
                        total=subtotal,
                        paid_at=created_at,
                        created_at=created_at,
                        updated_at=created_at,
                        status=Order.OrderStatus.DELIVERED,
                    )

                    item = OrderItem.objects.create(
                        order=order,
                        product=variant.product,
                        variant=variant,
                        product_name=variant.product.name,
                        variant_storage=variant.storage,
                        variant_color=variant.color,
                        unit_price=unit_price,
                        quantity=qty,
                        product_image=variant.product.image or '',
                    )

                    # reduce stock to simulate sale
                    try:
                        stock = Stock.objects.filter(variant=variant).first()
                        if stock:
                            stock.quantity = max(0, stock.quantity - qty)
                            stock.save()
                            StockMovement.objects.create(
                                warehouse=stock.warehouse,
                                variant=variant,
                                movement_type=StockMovement.MovementType.SALE,
                                quantity=-qty,
                                reference_number=order.order_number,
                                notes='Demo sale (seed)',
                                created_by=demo_user
                            )
                    except Exception:
                        pass

            self.stdout.write(self.style.SUCCESS('Demo seed complete'))
