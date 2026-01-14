from rest_framework import serializers
from .models import Cart, CartItem
from products.serializers import ProductSerializer, ProductVariantSerializer


class CartItemSerializer(serializers.ModelSerializer):
    product = ProductSerializer(read_only=True)
    variant = ProductVariantSerializer(read_only=True)
    product_id = serializers.CharField(write_only=True)
    variant_id = serializers.CharField(write_only=True)
    total_price = serializers.DecimalField(max_digits=10, decimal_places=2, read_only=True, source='get_total_price')
    
    # Price field - use locked_price if set, otherwise current variant price
    price = serializers.SerializerMethodField()
    
    class Meta:
        model = CartItem
        fields = [
            'id', 'product', 'variant', 'product_id', 'variant_id',
            'quantity', 'price', 'locked_price', 'price_locked_at',
            'total_price', 'created_at', 'updated_at'
        ]
        read_only_fields = ['id', 'locked_price', 'price_locked_at', 'created_at', 'updated_at']
    
    def get_price(self, obj):
        """Return locked price if set, otherwise current variant price"""
        if obj.locked_price is not None:
            return float(obj.locked_price)
        if not obj.variant:
            return None

        current_price = None
        try:
            current_price = obj.variant.get_current_price()
        except Exception:
            current_price = None

        # If variant has no active price, return null so frontend can handle it
        if current_price is None:
            return None

        return float(current_price)


class CartSerializer(serializers.ModelSerializer):
    items = CartItemSerializer(many=True, read_only=True)
    total_items = serializers.IntegerField(read_only=True, source='get_total_items')
    total_price = serializers.DecimalField(max_digits=10, decimal_places=2, read_only=True, source='get_total_price')
    
    class Meta:
        model = Cart
        fields = [
            'id', 'user', 'session_key', 'items', 
            'total_items', 'total_price', 'created_at', 'updated_at'
        ]
        read_only_fields = ['id', 'user', 'session_key', 'created_at', 'updated_at']


class AddToCartSerializer(serializers.Serializer):
    product_id = serializers.CharField()
    variant_id = serializers.CharField()
    quantity = serializers.IntegerField(min_value=1, default=1)


class UpdateCartItemSerializer(serializers.Serializer):
    quantity = serializers.IntegerField(min_value=0)
