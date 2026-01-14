from django.db import models
from django.conf import settings
from django.core.validators import MinValueValidator, MaxValueValidator
from django.utils import timezone
import uuid
from decimal import Decimal


# -----------------------------------
# Brand & Category (product_brand, product_category)
# -----------------------------------

class Brand(models.Model):
    """Product Brand - product_brand table"""
    id = models.CharField(max_length=36, primary_key=True, default=lambda: str(uuid.uuid4()), editable=False)
    name = models.CharField(max_length=100, unique=True)
    description = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'product_brand'
        ordering = ['name']

    def __str__(self):
        return self.name

    def save(self, *args, **kwargs):
        if not self.id:
            self.id = str(uuid.uuid4())
        super().save(*args, **kwargs)


class Category(models.Model):
    """Product Category - product_category table"""
    id = models.CharField(max_length=36, primary_key=True, default=lambda: str(uuid.uuid4()), editable=False)
    name = models.CharField(max_length=100, unique=True)
    description = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'product_category'
        verbose_name_plural = "Categories"
        ordering = ['name']

    def __str__(self):
        return self.name

    def save(self, *args, **kwargs):
        if not self.id:
            self.id = str(uuid.uuid4())
        super().save(*args, **kwargs)


# -----------------------------------
# Product (product table)
# -----------------------------------

class Product(models.Model):
    """Main Product - product table"""
    id = models.CharField(max_length=36, primary_key=True, default=lambda: str(uuid.uuid4()), editable=False)
    name = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    brand = models.ForeignKey(Brand, on_delete=models.CASCADE, related_name='products', db_column='brand_id')
    category = models.ForeignKey(Category, on_delete=models.CASCADE, related_name='products', db_column='category_id')
    launch_date = models.DateField(null=True, blank=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'product'
        ordering = ['-created_at']

    def __str__(self):
        return self.name

    def save(self, *args, **kwargs):
        if not self.id:
            self.id = str(uuid.uuid4())
        super().save(*args, **kwargs)


# -----------------------------------
# Product Variant (product_variant table)
# -----------------------------------

class ProductVariant(models.Model):
    """Product Variant - product_variant table"""
    id = models.CharField(max_length=36, primary_key=True, default=lambda: str(uuid.uuid4()), editable=False)
    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name='variants', db_column='product_id')
    sku = models.CharField(max_length=100, unique=True)
    storage = models.CharField(max_length=50, blank=True)
    color = models.CharField(max_length=50, blank=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'product_variant'
        ordering = ['product', 'storage', 'color']

    def __str__(self):
        return f"{self.product.name} - {self.storage} - {self.color}"

    def save(self, *args, **kwargs):
        if not self.id:
            self.id = str(uuid.uuid4())
        if not self.sku:
            self.sku = f"SKU-{uuid.uuid4().hex[:12].upper()}"
        super().save(*args, **kwargs)

    def get_current_price(self):
        """Get current active price for this variant"""
        from django.utils import timezone
        now = timezone.now().date()
        
        # Get the most recent active price
        active_price = self.prices.filter(start_date__lte=now).filter(
            models.Q(end_date__isnull=True) | models.Q(end_date__gte=now)
        ).order_by('-start_date').first()

        if active_price:
            return active_price.price

        # If no currently active price exists (all price records have end_date in the past),
        # treat the most recent past price as still active (last price continues) —
        # this avoids gaps when an end_date has passed but no new price was added.
        last_price = self.prices.filter(start_date__lte=now).order_by('-start_date').first()
        return last_price.price if last_price else None


# -----------------------------------
# Product Images (product_image table)
# -----------------------------------

class ProductImage(models.Model):
    """Product Images - product_image table"""
    id = models.BigAutoField(primary_key=True)
    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name='images', db_column='product_id')
    image_url = models.CharField(max_length=500)
    is_primary = models.BooleanField(default=False)
    sort_order = models.IntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'product_image'
        ordering = ['-is_primary', 'sort_order', 'id']

    def __str__(self):
        return f"Image for {self.product.name}"


# -----------------------------------
# Variant Images (variant_image table)
# -----------------------------------

class VariantImage(models.Model):
    """Variant Images - variant_image table"""
    id = models.BigAutoField(primary_key=True)
    variant = models.ForeignKey(ProductVariant, on_delete=models.CASCADE, related_name='images', db_column='variant_id')
    image_url = models.CharField(max_length=500)
    is_primary = models.BooleanField(default=False)
    sort_order = models.IntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'variant_image'
        ordering = ['sort_order', 'id']

    def __str__(self):
        return f"Image for {self.variant}"


# -----------------------------------
# Variant Price (variant_price table)
# -----------------------------------

class VariantPrice(models.Model):
    """Variant Pricing - variant_price table"""
    
    REASON_CHOICES = (
        ('launch', 'Launch Price'),
        ('monthly_drop', 'Monthly Drop'),
        ('promotion', 'Promotion'),
    )
    
    id = models.BigAutoField(primary_key=True)
    variant = models.ForeignKey(ProductVariant, on_delete=models.CASCADE, related_name='prices', db_column='variant_id')
    price = models.DecimalField(max_digits=10, decimal_places=2)
    start_date = models.DateField()
    end_date = models.DateField(null=True, blank=True)
    reason = models.CharField(max_length=50, choices=REASON_CHOICES, default='launch')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'variant_price'
        ordering = ['-start_date', '-id']

    def __str__(self):
        return f"{self.variant} - ${self.price} ({self.reason})"


# -----------------------------------
# Variant Stock (variant_stock table)
# -----------------------------------

class VariantStock(models.Model):
    """Variant Stock Levels - variant_stock table"""
    variant = models.OneToOneField(
        ProductVariant, 
        on_delete=models.CASCADE, 
        primary_key=True, 
        related_name='stock',
        db_column='variant_id'
    )
    quantity = models.IntegerField(default=0)
    min_stock_level = models.IntegerField(default=0)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'variant_stock'

    def __str__(self):
        return f"{self.variant} - Stock: {self.quantity}"


# -----------------------------------
# User Favorites (user_favorite table)
# -----------------------------------

class UserFavorite(models.Model):
    """User Favorites - user_favorite table"""
    id = models.BigAutoField(primary_key=True)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='favorites', db_column='user_id')
    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name='favorited_by', db_column='product_id')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'user_favorite'
        unique_together = ['user', 'product']
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.user.username} - {self.product.name}"


# -----------------------------------
# Promotion (promotion table)
# -----------------------------------

class Promotion(models.Model):
    """Promotions - promotion table"""
    
    DISCOUNT_TYPE_CHOICES = (
        ('percentage', 'Percentage'),
        ('fixed', 'Fixed Amount'),
    )
    
    id = models.BigAutoField(primary_key=True)
    name = models.CharField(max_length=100)
    discount_type = models.CharField(max_length=20, choices=DISCOUNT_TYPE_CHOICES)
    discount_value = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    start_date = models.DateField()
    end_date = models.DateField()
    is_active = models.BooleanField(default=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, db_column='created_by_id')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'promotion'
        ordering = ['-created_at']

    def __str__(self):
        return self.name

    def is_valid(self):
        """Check if promotion is currently valid"""
        from django.utils import timezone
        today = timezone.now().date()
        return self.is_active and self.start_date <= today <= self.end_date


# -----------------------------------
# Promotion Product (promotion_product table)
# -----------------------------------

class PromotionProduct(models.Model):
    """Promotion Products - promotion_product table"""
    id = models.BigAutoField(primary_key=True)
    promotion = models.ForeignKey(Promotion, on_delete=models.CASCADE, related_name='promotion_products', db_column='promotion_id')
    product = models.ForeignKey(Product, on_delete=models.CASCADE, null=True, blank=True, related_name='promotion_mappings', db_column='product_id')
    variant = models.ForeignKey(ProductVariant, on_delete=models.CASCADE, null=True, blank=True, related_name='promotion_mappings', db_column='variant_id')

    class Meta:
        db_table = 'promotion_product'

    def __str__(self):
        if self.product:
            return f"{self.promotion.name} - {self.product.name}"
        return f"{self.promotion.name} - {self.variant}"


# -----------------------------------
# Promotion Bundle (promotion_bundle table)
# -----------------------------------

class PromotionBundle(models.Model):
    """Promotion Bundles - promotion_bundle table"""
    id = models.BigAutoField(primary_key=True)
    promotion = models.ForeignKey(Promotion, on_delete=models.CASCADE, related_name='bundles', db_column='promotion_id')
    required_product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name='bundle_requirements', db_column='required_product_id')

    class Meta:
        db_table = 'promotion_bundle'

    def __str__(self):
        return f"{self.promotion.name} - Requires {self.required_product.name}"






