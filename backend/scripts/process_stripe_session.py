"""Retrieve Stripe Checkout Session and print metadata for debugging.
Usage: python scripts/process_stripe_session.py SESSION_ID
"""
import sys
import os

if len(sys.argv) < 2:
    print('Usage: python process_stripe_session.py SESSION_ID')
    sys.exit(2)

session_id = sys.argv[1]

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'core.settings')
import django
django.setup()

from django.conf import settings
import stripe
from django.utils import timezone

stripe.api_key = getattr(settings, 'STRIPE_SECRET_KEY', '')
if not stripe.api_key:
    print('No STRIPE_SECRET_KEY configured')
    sys.exit(1)

try:
    session = stripe.checkout.Session.retrieve(session_id)
    print('Session retrieved:')
    print('ID:', session.get('id'))
    print('Payment status:', session.get('payment_status'))
    print('Payment intent:', session.get('payment_intent'))
    print('Metadata:', session.get('metadata'))
except Exception as e:
    print('Error retrieving session:', e)
    sys.exit(1)

print('Done')
