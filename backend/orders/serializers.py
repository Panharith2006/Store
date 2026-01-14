from rest_framework import serializers
from .models import Order, OrderItem
from products.serializers import ProductListSerializer


class OrderItemSerializer(serializers.ModelSerializer):
    """Serializer for OrderItem with nested product/variant details"""
    product_id = serializers.CharField(source='variant.product.id', read_only=True)
    product_name = serializers.CharField(source='variant.product.name', read_only=True)
    product_image = serializers.SerializerMethodField()
    variant_storage = serializers.CharField(source='variant.storage', read_only=True)
    variant_color = serializers.CharField(source='variant.color', read_only=True)
    variant_sku = serializers.CharField(source='variant.sku', read_only=True)
    unit_price = serializers.DecimalField(source='price', max_digits=10, decimal_places=2, read_only=True)
    subtotal = serializers.SerializerMethodField()
    
    class Meta:
        model = OrderItem
        fields = [
            'id', 'product_id', 'product_name', 'product_image',
            'variant', 'variant_storage', 'variant_color', 'variant_sku',
            'unit_price', 'quantity', 'subtotal', 'created_at'
        ]
        read_only_fields = ['id', 'created_at']
    
    def get_product_image(self, obj):
        """Get the first image from the variant's images"""
        try:
            if obj.variant and hasattr(obj.variant, 'images') and obj.variant.images.exists():
                first_image = obj.variant.images.first()
                if first_image and first_image.image:
                    request = self.context.get('request')
                    if request:
                        return request.build_absolute_uri(first_image.image.url)
                    return first_image.image.url
        except Exception:
            pass
        return None
    
    def get_subtotal(self, obj):
        """Calculate subtotal for this item"""
        return obj.price * obj.quantity


class OrderSerializer(serializers.ModelSerializer):
    """Detailed order serializer with nested items"""
    items = OrderItemSerializer(many=True, read_only=True)
    total_items = serializers.SerializerMethodField()
    user_email = serializers.EmailField(source='user.email', read_only=True)
    user_name = serializers.CharField(source='user.username', read_only=True)
    
    class Meta:
        model = Order
        fields = [
            'id', 'order_number', 'user', 'user_email', 'user_name', 
            # Shipping/contact fields
            'shipping_name', 'shipping_email', 'shipping_phone',
            'shipping_address_line1', 'shipping_address_line2', 'shipping_city', 'shipping_state', 'shipping_postal_code', 'shipping_country',
            'status', 'payment_method', 'payment_status', 'payment_transaction_id',
            'subtotal', 'discount', 'tax', 'shipping_cost', 'total_price',
            'refunded_at', 'refund_amount',
            'customer_notes', 'admin_notes', 'items', 'total_items',
            'created_at', 'paid_at', 'shipped_at', 'delivered_at'
        ]
        read_only_fields = [
            'id', 'order_number', 'user', 'created_at',
            'paid_at', 'shipped_at', 'delivered_at', 'refunded_at', 'refund_amount'
        ]
    
    def get_total_items(self, obj):
        """Calculate total quantity of items in order"""
        return obj.get_total_items()


class OrderListSerializer(serializers.ModelSerializer):
    """Lightweight serializer for order lists"""
    user_name = serializers.CharField(source='user.username', read_only=True)
    user_email = serializers.EmailField(source='user.email', read_only=True)
    total_items = serializers.SerializerMethodField()
    payment_status_display = serializers.CharField(source='get_payment_status_display', read_only=True)
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    
    class Meta:
        model = Order
        fields = [
            'id', 'order_number', 'status', 'status_display',
            'payment_status', 'payment_status_display', 'payment_method',
            'subtotal', 'discount', 'tax', 'shipping_cost', 'total_price', 
            'total_items', 'created_at',
            # include basic user/shipping info for admin list views
            'user_name', 'user_email', 'shipping_name', 'shipping_email'
        ]
    
    def get_total_items(self, obj):
        """Calculate total quantity of items in order"""
        return obj.get_total_items()


class CreateOrderSerializer(serializers.Serializer):
    """Serializer for creating new orders"""
    shipping_name = serializers.CharField(max_length=255)
    shipping_email = serializers.EmailField()
    shipping_phone = serializers.CharField(max_length=15)
    shipping_address_line1 = serializers.CharField(max_length=255)
    shipping_address_line2 = serializers.CharField(max_length=255, required=False, allow_blank=True)
    shipping_city = serializers.CharField(max_length=100)
    shipping_state = serializers.CharField(max_length=100, required=False, allow_blank=True)
    shipping_postal_code = serializers.CharField(max_length=20, required=False, allow_blank=True)
    shipping_country = serializers.CharField(max_length=2, default='US', help_text='ISO 2-letter country code')
    payment_method = serializers.ChoiceField(choices=Order.PAYMENT_METHOD_CHOICES)
    customer_notes = serializers.CharField(required=False, allow_blank=True)
    promotion_id = serializers.IntegerField(required=False, allow_null=True, help_text='Optional promotion ID to apply')

