from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import OrderViewSet
from .stripe_views import create_payment_intent, create_checkout_session, create_checkout_session_for_order, stripe_webhook, create_test_order, process_checkout_session

router = DefaultRouter()
router.register(r'orders', OrderViewSet, basename='order')

urlpatterns = [
    path('', include(router.urls)),
    path('create-payment-intent/', create_payment_intent, name='create-payment-intent'),
    path('create-checkout-session/', create_checkout_session, name='create-checkout-session'),
    path('create-checkout-session-for-order/', create_checkout_session_for_order, name='create-checkout-session-for-order'),
    path('create-test-order/', create_test_order, name='create-test-order'),
    path('process-checkout-session/', process_checkout_session, name='process-checkout-session'),
    path('stripe-webhook/', stripe_webhook, name='stripe-webhook'),
]
