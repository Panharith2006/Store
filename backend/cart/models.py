from django.db import models
from django.conf import settings
from django.utils import timezone


# -----------------------------------
# Cart (cart table)
# -----------------------------------

class Cart(models.Model):
    """Shopping Cart - cart table"""
    id = models.BigAutoField(primary_key=True)
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, null=True, blank=True, related_name='cart', db_column='user_id')
    session_key = models.CharField(max_length=100, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'cart'
        ordering = ['-updated_at']

    def __str__(self):
        if self.user:
            return f"Cart for {self.user.username}"
        return f"Cart {self.session_key}"

    def get_total_items(self):
        """Get total number of items in cart"""
        return sum(item.quantity for item in self.items.all())

    def get_total_price(self):
        """Get total price of all items in cart"""
        return sum(item.get_total_price() for item in self.items.all())
    
    def lock_prices(self):
        """Lock all cart item prices at checkout time"""
        for item in self.items.all():
            if not item.locked_price:
                # Get current price from variant
                current_price = item.variant.get_current_price()
                item.locked_price = current_price
                item.price_locked_at = timezone.now()
                item.save()


# -----------------------------------
# Cart Item (cart_item table)
# -----------------------------------

class CartItem(models.Model):
    """Cart Items - cart_item table"""
    id = models.BigAutoField(primary_key=True)
    cart = models.ForeignKey(Cart, on_delete=models.CASCADE, related_name='items', db_column='cart_id')
    variant = models.ForeignKey('products.ProductVariant', on_delete=models.CASCADE, db_column='variant_id')
    quantity = models.IntegerField()
    locked_price = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    price_locked_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'cart_item'
        ordering = ['-created_at']
        unique_together = ['cart', 'variant']

    def __str__(self):
        return f"{self.quantity}x {self.variant}"

    def get_total_price(self):
        """Get total price - uses locked price if available, otherwise current price"""
        if self.locked_price:
            price = self.locked_price
        else:
            price = self.variant.get_current_price()
        
        # Handle missing prices gracefully
        if price is None:
            return 0
        
        return price * self.quantity
