"""
Inspect an Order and its OrderItems by ID for debugging.
Usage: python scripts/inspect_order.py ORDER_ID
"""
import os
import sys

if len(sys.argv) < 2:
    print('Usage: python scripts/inspect_order.py ORDER_ID')
    sys.exit(2)

order_id = int(sys.argv[1])

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'core.settings')
import django
# Ensure project root is on sys.path so `core` package is importable
project_root = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
if project_root not in sys.path:
    sys.path.insert(0, project_root)
django.setup()

from orders.models import Order, OrderItem

o = Order.objects.filter(id=order_id).first()
if not o:
    print('Order not found')
    sys.exit(1)

print('Order id:', o.id)
print('order_number:', o.order_number)
print('subtotal:', o.subtotal)
print('total_price:', o.total_price)
print('shipping_cost:', o.shipping_cost)
print('payment_status:', o.payment_status)
print('status:', o.status)
print('Items:')
for it in OrderItem.objects.filter(order=o):
    print('-', it.id, 'variant_id:', it.variant_id, 'quantity:', it.quantity, 'price:', it.price)
