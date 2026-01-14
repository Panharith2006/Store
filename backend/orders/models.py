from django.db import models
from django.conf import settings
import uuid
import datetime


# -----------------------------------
# Order Status Workflow (Real-World Scenario)
# -----------------------------------
"""
ORDER LIFECYCLE:

1. 🟡 PENDING (Payment Pending or Payment Confirmed but Not Reviewed)
   - User clicks Buy/Pay
   - Order is created in database
   - Payment status: 'pending' (before Stripe) or 'paid' (after Stripe confirms)
   - Admin cannot ship yet - needs to review first
   - Admin Action: Wait for payment confirmation, then review order details

2. 🔵 PROCESSING (Payment Successful + Admin Reviewed)
   - Stripe webhook confirms payment → payment_status = 'paid'
   - Admin reviews order and clicks "Process" → status = 'processing'
   - User can see status in their account order history
   - Admin Action: Prepare product for shipping

3. 🚚 SHIPPED (Product Sent)
   - Admin marks as shipped
   - Tracking number may be added
   - User can see status in their account order history
   - Admin Action: Update with tracking code

4. 🟢 DELIVERED (Product Arrived)
   - Product delivered to customer
   - Order is completed
   - User can see status in their account order history
   - Admin Action: Mark as delivered

5. 🔴 CANCELLED (Order Cancelled)
   - Order cancelled by admin or user
   - Can only cancel from PENDING or PROCESSING status
   - Stock is restored to inventory
   - User can see status in their account order history
   - Admin Action: Process refund if payment was made

PAYMENT STATUS:
- 'pending': Payment not confirmed
- 'paid': Payment successful (Stripe confirmed)
- 'failed': Payment failed

NOTE: No email/SMS notifications - users check order status in their account.
"""


# -----------------------------------
# Order (order table)
# -----------------------------------

class Order(models.Model):
    """Order - order table"""
    
    class OrderStatus(models.TextChoices):
        PENDING = 'pending', 'Pending'
        PROCESSING = 'processing', 'Processing'
        SHIPPED = 'shipped', 'Shipped'
        DELIVERED = 'delivered', 'Delivered'
        REFUNDED = 'refunded', 'Refunded'
        CANCELLED = 'cancelled', 'Cancelled'
    
    STATUS_CHOICES = (
        ('pending', 'Pending'),
        ('processing', 'Processing'),
        ('shipped', 'Shipped'),
        ('delivered', 'Delivered'),
        ('cancelled', 'Cancelled'),
    )
    
    PAYMENT_STATUS_CHOICES = (
        ('pending', 'Pending'),
        ('paid', 'Paid'),
        ('failed', 'Failed'),
    )
    
    PAYMENT_METHOD_CHOICES = (
        ('stripe', 'Stripe'),
        ('paypal', 'PayPal'),
        ('cash', 'Cash on Delivery'),
    )
    
    id = models.BigAutoField(primary_key=True)
    order_number = models.CharField(max_length=50, unique=True, editable=False)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='orders', db_column='user_id')
    
    # Order status
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='pending')
    
    # Payment information
    payment_method = models.CharField(max_length=20, choices=PAYMENT_METHOD_CHOICES, default='stripe')
    payment_status = models.CharField(max_length=20, choices=PAYMENT_STATUS_CHOICES, default='pending')
    payment_transaction_id = models.CharField(max_length=100, blank=True)
    # Stripe session id for idempotent webhook processing
    stripe_session_id = models.CharField(max_length=200, null=True, blank=True, unique=True)
    
    # Pricing
    subtotal = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    discount = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    tax = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    shipping_cost = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    total_price = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    
    # Timestamps
    created_at = models.DateTimeField(auto_now_add=True)
    paid_at = models.DateTimeField(null=True, blank=True)
    shipped_at = models.DateTimeField(null=True, blank=True)
    delivered_at = models.DateTimeField(null=True, blank=True)
    refunded_at = models.DateTimeField(null=True, blank=True)
    refund_amount = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    
    # Notes
    admin_notes = models.TextField(blank=True)
    customer_notes = models.TextField(blank=True)
    # Shipping information (optional) - populated from checkout or create order flow
    shipping_name = models.CharField(max_length=255, blank=True)
    shipping_email = models.EmailField(blank=True)
    shipping_phone = models.CharField(max_length=50, blank=True)
    shipping_address_line1 = models.CharField(max_length=255, blank=True)
    shipping_address_line2 = models.CharField(max_length=255, blank=True)
    shipping_city = models.CharField(max_length=100, blank=True)
    shipping_state = models.CharField(max_length=100, blank=True)
    shipping_postal_code = models.CharField(max_length=20, blank=True)
    shipping_country = models.CharField(max_length=2, blank=True)

    class Meta:
        db_table = 'order'
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['-created_at']),
            models.Index(fields=['user', '-created_at']),
            models.Index(fields=['status']),
            models.Index(fields=['order_number']),
        ]

    def __str__(self):
        return f"Order {self.order_number}"

    def save(self, *args, **kwargs):
        if not self.order_number:
            timestamp = datetime.datetime.now().strftime('%Y%m%d%H%M%S')
            random_str = str(uuid.uuid4())[:8].upper()
            self.order_number = f"ORD-{timestamp}-{random_str}"
        super().save(*args, **kwargs)

    def get_total_items(self):
        """Calculate total number of items in the order"""
        return sum(item.quantity for item in self.items.all())


# -----------------------------------
# Order Item (order_item table)
# -----------------------------------

class OrderItem(models.Model):
    """Order Items - order_item table"""
    id = models.BigAutoField(primary_key=True)
    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name='items', db_column='order_id')
    variant = models.ForeignKey('products.ProductVariant', on_delete=models.PROTECT, db_column='variant_id')
    quantity = models.IntegerField()
    price = models.DecimalField(max_digits=10, decimal_places=2)  # Locked final price
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'order_item'
        ordering = ['created_at']

    def __str__(self):
        return f"{self.order.order_number} - {self.variant} x {self.quantity}"
