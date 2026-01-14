from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import CartViewSet

router = DefaultRouter()
router.register(r'', CartViewSet, basename='cart')

urlpatterns = [
    path('add_item/', CartViewSet.as_view({'post': 'add_item'}), name='cart-add-item'),
    path('update_item/', CartViewSet.as_view({'patch': 'update_item'}), name='cart-update-item'),
    path('remove_item/', CartViewSet.as_view({'delete': 'remove_item'}), name='cart-remove-item'),
    path('clear/', CartViewSet.as_view({'post': 'clear'}), name='cart-clear'),
    path('summary/', CartViewSet.as_view({'get': 'summary'}), name='cart-summary'),
    path('', include(router.urls)),
]
