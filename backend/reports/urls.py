from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import (
   AnalyticsViewSet,
   SalesReportViewSet
)

router = DefaultRouter()
router.register(r'analytics', AnalyticsViewSet, basename='analytics')
router.register(r'sales', SalesReportViewSet, basename='sales-reports')

urlpatterns = [
    path('', include(router.urls)),
]
