"""
Test bundle suggestions for a product
Usage: python manage.py shell < scripts/test_bundle_api.py
"""
import sys
import os
import django
import json

# Setup Django
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'core.settings')
django.setup()

from products.bundle_service import BundleService

print("=" * 70)
print("TESTING BUNDLE SUGGESTIONS API")
print("=" * 70)

test_products = ['iphone-15', 'vivo-x200-ultra']

for product_id in test_products:
    print(f"\n📱 Testing product: {product_id}")
    print("-" * 70)
    
    result = BundleService.get_bundle_suggestions_for_product(product_id)
    
    if result:
        print(json.dumps(result, indent=2))
        print(f"\n✅ Found {len(result)} bundle promotion(s)")
    else:
        print("❌ No bundle promotions found")

print("\n" + "=" * 70)
