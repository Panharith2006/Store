from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import (
    StockImportViewSet,
)

router = DefaultRouter()
router.register(r'stock-imports', StockImportViewSet, basename='stock-import')

urlpatterns = [
    path('', include(router.urls)),
]
