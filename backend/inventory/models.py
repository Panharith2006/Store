from django.db import models
from django.conf import settings
import uuid
import datetime
from django.utils import timezone


def get_today_date():
    return timezone.now().date()


# -----------------------------------
# Stock Import (inventory_stock_import table)
# -----------------------------------

class StockImport(models.Model):
    """Stock Import Header - inventory_stock_import table"""
    
    STATUS_CHOICES = (
        ('pending', 'Pending'),
        ('received', 'Received'),
    )
    
    id = models.BigAutoField(primary_key=True)
    import_number = models.CharField(max_length=50, unique=True, editable=False)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='pending')
    order_date = models.DateField(default=get_today_date)
    expected_date = models.DateField(default=get_today_date)
    received_date = models.DateField(null=True, blank=True)
    total_cost = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, db_column='created_by_id')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'inventory_stock_import'
        ordering = ['-created_at']

    def __str__(self):
        return f"Import {self.import_number}"

    def save(self, *args, **kwargs):
        if not self.import_number:
            timestamp = datetime.datetime.now().strftime('%Y%m%d%H%M%S')
            self.import_number = f"IMP-{timestamp}-{uuid.uuid4().hex[:6].upper()}"
        super().save(*args, **kwargs)


# -----------------------------------
# Stock Import Items (inventory_stock_item table)
# -----------------------------------

class StockItem(models.Model):
    """Stock Import Line Items - inventory_stock_item table"""
    id = models.BigAutoField(primary_key=True)
    stock_import = models.ForeignKey(StockImport, on_delete=models.CASCADE, related_name='items', db_column='stock_import_id')
    variant = models.ForeignKey('products.ProductVariant', on_delete=models.CASCADE, related_name='stock_items', db_column='variant_id')
    quantity = models.IntegerField()
    unit_cost = models.DecimalField(max_digits=10, decimal_places=2)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'inventory_stock_item'
        ordering = ['id']

    def __str__(self):
        return f"{self.stock_import.import_number} - {self.variant} x {self.quantity}"
