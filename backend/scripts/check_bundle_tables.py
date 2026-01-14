"""
Check if bundle promotion tables are populated correctly
Run: python manage.py shell < scripts/check_bundle_tables.py
"""
import sys
import os
import django

# Setup Django
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'core.settings')
django.setup()

from products.models import Promotion, PromotionProduct, PromotionBundle
from django.db import connection

print("=" * 70)
print("CHECKING BUNDLE PROMOTION TABLES")
print("=" * 70)

# Check promotions table
print("\n1. PROMOTION TABLE:")
print("-" * 70)
promotions = Promotion.objects.all()
if promotions.exists():
    for promo in promotions:
        print(f"  ID: {promo.id}")
        print(f"  Name: {promo.name}")
        print(f"  Type: {promo.discount_type}")
        print(f"  Value: {promo.discount_value}")
        print(f"  Active: {promo.is_active}")
        print(f"  Dates: {promo.start_date} to {promo.end_date}")
        print()
else:
    print("  ❌ No promotions found!")

# Check promotion_product table
print("\n2. PROMOTION_PRODUCT TABLE:")
print("-" * 70)
promo_products = PromotionProduct.objects.select_related('promotion', 'product', 'variant').all()
if promo_products.exists():
    for pp in promo_products:
        print(f"  ID: {pp.id}")
        print(f"  Promotion: {pp.promotion.name}")
        print(f"  Product: {pp.product.name if pp.product else 'None'}")
        print(f"  Variant: {pp.variant.sku if pp.variant else 'None'}")
        print()
else:
    print("  ⚠️  No promotion_product records found!")
    print("  This is OK if you're using bundles (promotion_bundle)")

# Check promotion_bundle table
print("\n3. PROMOTION_BUNDLE TABLE:")
print("-" * 70)
bundles = PromotionBundle.objects.select_related('promotion', 'required_product').all()
if bundles.exists():
    for bundle in bundles:
        print(f"  ID: {bundle.id}")
        print(f"  Promotion: {bundle.promotion.name}")
        print(f"  Required Product: {bundle.required_product.name}")
        print()
else:
    print("  ❌ No promotion_bundle records found!")
    print("  If you created a bundle promotion, this table should have entries!")

# Group bundles by promotion
print("\n4. BUNDLE GROUPING (Products required per promotion):")
print("-" * 70)
bundle_promo_ids = bundles.values_list('promotion_id', flat=True).distinct()
if bundle_promo_ids:
    for promo_id in bundle_promo_ids:
        promo = Promotion.objects.get(id=promo_id)
        required_products = PromotionBundle.objects.filter(promotion_id=promo_id).select_related('required_product')
        print(f"  📦 {promo.name} (ID: {promo.id})")
        print(f"     Discount: {promo.discount_value}{'%' if promo.discount_type == 'percentage' else ' fixed'}")
        print(f"     Required Products ({required_products.count()}):")
        for req in required_products:
            print(f"       • {req.required_product.name} (ID: {req.required_product.id})")
        print()
else:
    print("  ❌ No bundle promotions configured!")

# Check if tables exist
print("\n5. DATABASE TABLE CHECK:")
print("-" * 70)
with connection.cursor() as cursor:
    tables = ['promotion', 'promotion_product', 'promotion_bundle']
    for table in tables:
        try:
            cursor.execute(f"SELECT COUNT(*) FROM {table}")
            count = cursor.fetchone()[0]
            print(f"  ✓ {table}: {count} rows")
        except Exception as e:
            print(f"  ❌ {table}: ERROR - {e}")

print("\n" + "=" * 70)
print("DIAGNOSIS:")
print("=" * 70)
if not promotions.exists():
    print("❌ No promotions found. Create a promotion in Django admin first.")
elif not bundles.exists():
    print("❌ Promotion exists but no bundle entries!")
    print("   → When creating a bundle promotion in admin, make sure to:")
    print("   → 1. Scroll down to 'Promotion bundles' section")
    print("   → 2. Click 'Add another Promotion bundle'")
    print("   → 3. Select 2+ products for the bundle")
    print("   → 4. Click 'SAVE' at the bottom")
else:
    print("✅ Bundle promotions configured correctly!")
    print(f"   {len(bundle_promo_ids)} bundle promotion(s) found")

print("=" * 70)
