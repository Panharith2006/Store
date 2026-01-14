from rest_framework import viewsets, status, filters
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated, AllowAny
from django_filters.rest_framework import DjangoFilterBackend
from django.shortcuts import get_object_or_404
from django.db import transaction
from django.utils import timezone
from .models import (
    StockImport, StockItem
)
from .serializers import (
    StockImportSerializer, CreateStockImportSerializer
)
from products.models import ProductVariant, VariantStock
from users.permissions import IsAdminUser
import logging

logger = logging.getLogger(__name__)


class StockImportViewSet(viewsets.ModelViewSet):
    """
    ViewSet for Stock Import management (warehouse-style)
    
    Workflow:
    1. Admin creates stock import (status='pending')
    2. Admin adds stock items (variants + quantities)
    3. Admin marks as 'received' -> increases variant_stock.quantity
    """
    queryset = StockImport.objects.all().prefetch_related('items__variant').select_related('created_by')
    serializer_class = StockImportSerializer
    permission_classes = [IsAuthenticated, IsAdminUser]
    filter_backends = [DjangoFilterBackend, filters.OrderingFilter]
    filterset_fields = ['status']
    ordering_fields = ['order_date', 'created_at']
    ordering = ['-created_at']
    
    def get_serializer_class(self):
        if self.action == 'create':
            return CreateStockImportSerializer
        return StockImportSerializer
    
    @transaction.atomic
    def create(self, request):
        """
        Create new stock import with items
        
        Request body:
        {
            "order_date": "2025-12-24",
            "expected_date": "2025-12-31",
            "items": [
                {"variant_id": "some-id", "quantity": 100, "unit_cost": 50.00},
                {"variant_id": "other-id", "quantity": 50, "unit_cost": 30.00}
            ]
        }
        """
        serializer = CreateStockImportSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        data = serializer.validated_data
        items_data = data['items']

        # Create stock import header
        stock_import = StockImport.objects.create(
            order_date=data.get('order_date', timezone.now().date()),
            expected_date=data.get('expected_date', timezone.now().date()),
            status='pending',
            created_by=request.user
        )

        # Create stock items and calculate total cost
        total_cost = 0
        for item_data in items_data:
            variant = get_object_or_404(ProductVariant, id=item_data['variant_id'])
            qty = item_data['quantity']
            unit_cost = item_data['unit_cost']
            
            StockItem.objects.create(
                stock_import=stock_import,
                variant=variant,
                quantity=qty,
                unit_cost=unit_cost
            )
            total_cost += qty * unit_cost
        
        # Update total cost
        stock_import.total_cost = total_cost
        stock_import.save()

        response_serializer = StockImportSerializer(stock_import)
        return Response(response_serializer.data, status=status.HTTP_201_CREATED)
    
    @action(detail=True, methods=['post'])
    def receive(self, request, pk=None):
        """
        Mark stock import as received and update variant_stock.quantity
        
        Data safety:
        - Uses transaction.atomic() for all-or-nothing
        - Uses select_for_update() to prevent race conditions
        - Checks status to prevent duplicate processing
        """
        stock_import = self.get_object()
        
        # Idempotency check
        if stock_import.status == 'received':
            return Response(
                {'error': 'Stock import already received'},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Apply stock increases in transaction
        with transaction.atomic():
            # Lock the stock import to prevent concurrent processing
            stock_import = StockImport.objects.select_for_update().get(pk=stock_import.pk)
            
            # Double-check status after lock
            if stock_import.status == 'received':
                return Response(
                    {'error': 'Stock import already received'},
                    status=status.HTTP_400_BAD_REQUEST
                )
            
            # Process each stock item
            items_processed = 0
            for item in stock_import.items.select_related('variant').all():
                try:
                    # Get or create VariantStock with lock
                    variant_stock, created = VariantStock.objects.select_for_update().get_or_create(
                        variant=item.variant,
                        defaults={'quantity': 0, 'min_stock_level': 0}
                    )
                    
                    # Increase stock quantity
                    variant_stock.quantity += item.quantity
                    variant_stock.save()
                    
                    items_processed += 1
                    logger.info(f'Increased stock for variant {item.variant.id} by {item.quantity}')
                    
                except Exception as e:
                    logger.error(f'Failed to update stock for variant {item.variant.id}: {str(e)}')
                    return Response(
                        {'error': f'Failed to update stock for variant {item.variant.id}: {str(e)}'},
                        status=status.HTTP_500_INTERNAL_SERVER_ERROR
                    )
            
            # Mark import as received
            stock_import.status = 'received'
            stock_import.received_date = timezone.now().date()
            stock_import.save()
            
            logger.info(f'Stock import {stock_import.import_number} received: {items_processed} items processed')
        
        response_serializer = StockImportSerializer(stock_import)
        return Response(response_serializer.data)


