from rest_framework import serializers
from .models import (
    StockImport, StockItem
)


class SimpleVariantSerializer(serializers.Serializer):
    """Simplified variant serializer for inventory display"""
    id = serializers.CharField(read_only=True)
    sku = serializers.CharField(read_only=True)
    storage = serializers.CharField(read_only=True)
    color = serializers.CharField(read_only=True)
    product_name = serializers.CharField(source='product.name', read_only=True)


class StockItemSerializer(serializers.ModelSerializer):
    """Serializer for stock import line items"""
    variant_details = SimpleVariantSerializer(source='variant', read_only=True)
    
    class Meta:
        model = StockItem
        fields = [
            'id', 'variant', 'variant_details', 'quantity', 'unit_cost', 'created_at'
        ]
        read_only_fields = ['id', 'created_at']


class StockImportSerializer(serializers.ModelSerializer):
    """Serializer for stock import header with nested items"""
    items = StockItemSerializer(many=True, read_only=True)
    created_by_username = serializers.CharField(source='created_by.username', read_only=True)
    total_items = serializers.SerializerMethodField()

    class Meta:
        model = StockImport
        fields = [
            'id', 'import_number', 'status',
            'order_date', 'expected_date', 'received_date',
            'total_cost', 'total_items',
            'items', 'created_by', 'created_by_username', 'created_at', 'updated_at'
        ]
        read_only_fields = ['id', 'import_number', 'created_at', 'updated_at', 'received_date']
    
    def get_total_items(self, obj):
        return obj.items.count()


class StockItemInputSerializer(serializers.Serializer):
    """Input serializer for creating stock items"""
    variant_id = serializers.CharField()
    quantity = serializers.IntegerField(min_value=1)
    unit_cost = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=0)


class CreateStockImportSerializer(serializers.Serializer):
    """Serializer for creating stock import with items"""
    order_date = serializers.DateField(required=False)
    expected_date = serializers.DateField(required=False)
    items = StockItemInputSerializer(many=True, min_length=1)
