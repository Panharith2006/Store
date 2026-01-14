from django.test import TestCase, Client
from django.contrib.auth import get_user_model
from orders.models import Order
import json
from unittest.mock import MagicMock, patch


class StripeWebhookTests(TestCase):
    def setUp(self):
        User = get_user_model()
        try:
            # create_user signature may vary; try common case
            self.user = User.objects.create_user(email='webhook@test.local', password='pass')
        except TypeError:
            self.user = User.objects.create(email='webhook@test.local')

        self.client = Client()

    def test_payment_intent_succeeded_sets_transaction_id(self):
        # create an order belonging to the test user
        order = Order.objects.create(
            user=self.user,
            payment_status='pending',
            status='pending',
            subtotal=10,
            total_price=10,
        )

        # Construct fake PaymentIntent event
        payment_intent = {
            'id': 'pi_test_12345',
            'metadata': {
                'order_id': str(order.id)
            }
        }

        event = {
            'type': 'payment_intent.succeeded',
            'data': {
                'object': payment_intent
            }
        }

        # Patch the stripe Webhook.construct_event used in the view to return our event
        fake_stripe = MagicMock()
        fake_webhook = MagicMock()
        fake_webhook.construct_event = MagicMock(return_value=event)
        fake_stripe.Webhook = fake_webhook

        with patch('orders.stripe_views.stripe', fake_stripe):
            # send a POST to the webhook endpoint
            url = '/api/orders/stripe-webhook/'
            resp = self.client.post(url, data=json.dumps({'dummy': 'payload'}), content_type='application/json', HTTP_STRIPE_SIGNATURE='sig')

        # refresh order from DB
        order.refresh_from_db()

        self.assertEqual(resp.status_code, 200)
        self.assertEqual(order.payment_transaction_id, 'pi_test_12345')
        self.assertEqual(order.payment_status, 'paid')
