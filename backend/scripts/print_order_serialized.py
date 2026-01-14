"""
Print serialized order JSON for debugging without HTTP.
Usage: python scripts/print_order_serialized.py ORDER_ID
"""
import os
import sys
import json

if len(sys.argv) < 2:
    print('Usage: python scripts/print_order_serialized.py ORDER_ID')
    sys.exit(2)

order_id = int(sys.argv[1])

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'core.settings')
project_root = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
import sys
if project_root not in sys.path:
    sys.path.insert(0, project_root)
import django
django.setup()

from orders.models import Order
from orders.serializers import OrderSerializer

o = Order.objects.filter(id=order_id).first()
if not o:
    print('Order not found')
    sys.exit(1)

serializer = OrderSerializer(o, context={'request': None})
print(json.dumps(serializer.data, default=str, indent=2))
