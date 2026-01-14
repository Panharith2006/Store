from django.contrib import admin
from django.utils import timezone
from .models import (
    Product, ProductVariant, Category, Brand, Promotion, PromotionProduct, PromotionBundle, UserFavorite,
    VariantPrice, VariantStock, ProductImage, VariantImage
)


@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):
    list_display = ['name', 'created_at', 'updated_at']
    search_fields = ['name', 'description']
    ordering = ['name']


@admin.register(Brand)
class BrandAdmin(admin.ModelAdmin):
    list_display = ['name', 'created_at', 'updated_at']
    search_fields = ['name', 'description']
    ordering = ['name']


class ProductVariantInline(admin.TabularInline):
    model = ProductVariant
    extra = 1
    fields = ['id', 'sku', 'storage', 'color', 'is_active']
    readonly_fields = ['id']


class VariantPriceInline(admin.TabularInline):
    """Inline admin for managing variant prices"""
    model = VariantPrice
    extra = 1
    fields = ['price', 'start_date', 'end_date', 'reason', 'created_at']
    readonly_fields = ['created_at']
    ordering = ['-start_date', '-id']
    
    def get_formset(self, request, obj=None, **kwargs):
        formset = super().get_formset(request, obj, **kwargs)
        # Set default start_date to today
        if hasattr(formset.form.base_fields.get('start_date'), 'initial'):
            formset.form.base_fields['start_date'].initial = timezone.now().date()
        return formset


class VariantStockInline(admin.TabularInline):
    """Inline admin for managing variant stock levels"""
    model = VariantStock
    extra = 0
    fields = ['quantity', 'min_stock_level', 'updated_at']
    readonly_fields = ['updated_at']
    can_delete = False
    max_num = 1


@admin.register(Product)
class ProductAdmin(admin.ModelAdmin):
    list_display = ['id', 'name', 'brand', 'category', 'launch_date', 'is_active', 'created_at']
    list_filter = ['brand', 'category', 'is_active', 'created_at']
    search_fields = ['id', 'name', 'description']
    ordering = ['-created_at']
    
    fieldsets = (
        ('Basic Information', {
            'fields': ('id', 'name', 'brand', 'category', 'is_active')
        }),
        ('Launch Information', {
            'fields': ('launch_date',)
        }),
        ('Details', {
            'fields': ('description',)
        }),
        ('Timestamps', {
            'fields': ('created_at', 'updated_at'),
            'classes': ('collapse',)
        }),
    )


@admin.register(ProductVariant)
class ProductVariantAdmin(admin.ModelAdmin):
    list_display = ['id', 'product', 'sku', 'storage', 'color', 'current_price', 'stock_quantity', 'is_active', 'created_at']
    list_filter = ['product', 'storage', 'color', 'is_active']
    search_fields = ['id', 'product__name', 'sku', 'storage', 'color']
    ordering = ['product', 'storage', 'color']
    readonly_fields = ['id', 'created_at', 'updated_at', 'current_price']
    inlines = [VariantPriceInline, VariantStockInline]
    
    fieldsets = (
        ('Product Information', {
            'fields': ('id', 'product')
        }),
        ('Variant Details', {
            'fields': ('sku', 'storage', 'color', 'is_active')
        }),
        ('Current Price', {
            'fields': ('current_price',),
            'description': 'This shows the active selling price from the Variant Prices section below.'
        }),
        ('Timestamps', {
            'fields': ('created_at', 'updated_at'),
            'classes': ('collapse',)
        }),
    )
    
    def current_price(self, obj):
        """Display the current active selling price"""
        price = obj.get_current_price()
        if price:
            return f"${price}"
        return "No active price"
    current_price.short_description = "Current Selling Price"
    
    def stock_quantity(self, obj):
        """Display current stock quantity"""
        try:
            if hasattr(obj, 'stock') and obj.stock:
                return obj.stock.quantity
            return 0
        except:
            return 0
    stock_quantity.short_description = "Stock Qty"

@admin.register(Promotion)
class PromotionAdmin(admin.ModelAdmin):
    list_display = ['name', 'discount_type', 'discount_value', 'start_date', 'end_date', 'is_active', 'bundle_count', 'created_at']
    list_filter = ['discount_type', 'is_active', 'start_date', 'end_date']
    search_fields = ['name']
    readonly_fields = ['created_at', 'bundle_count']
    
    fieldsets = (
        ('Promotion Details', {
            'fields': ('name', 'discount_type', 'discount_value', 'start_date', 'end_date', 'is_active'),
            'description': 'Basic promotion information'
        }),
        ('Metadata', {
            'fields': ('created_by', 'created_at', 'bundle_count'),
            'classes': ('collapse',),
            'description': 'System information'
        }),
    )
    
    def bundle_count(self, obj):
        """Show how many products are in this bundle"""
        if obj.pk:
            count = obj.bundles.count()
            if count == 0:
                return "⚠️ No products - Add bundle products below!"
            elif count == 1:
                return f"⚠️ Only 1 product - Add more for bundle discount"
            else:
                return f"✓ {count} products in bundle"
        return "Save promotion first"
    bundle_count.short_description = "Bundle Status"


class PromotionProductInline(admin.TabularInline):
    """Inline admin for PromotionProduct mappings (product or variant)"""
    model = PromotionProduct
    extra = 1
    fields = ['product', 'variant']
    raw_id_fields = ['product', 'variant']


class PromotionBundleInline(admin.TabularInline):
    """Inline admin for PromotionBundle required products"""
    model = PromotionBundle
    extra = 2
    fields = ['required_product']
    raw_id_fields = ['required_product']
    verbose_name = "Bundle Product"
    verbose_name_plural = "Bundle Products (Add 2+ products for bundle discount)"


# Attach inlines to PromotionAdmin for easier management
PromotionAdmin.inlines = [PromotionProductInline, PromotionBundleInline]


@admin.register(PromotionProduct)
class PromotionProductAdmin(admin.ModelAdmin):
    list_display = ['promotion', 'product', 'variant']
    search_fields = ['promotion__name', 'product__name', 'variant__sku']
    list_filter = ['promotion']


@admin.register(PromotionBundle)
class PromotionBundleAdmin(admin.ModelAdmin):
    list_display = ['promotion', 'required_product']
    search_fields = ['promotion__name', 'required_product__name']
    list_filter = ['promotion']


@admin.register(UserFavorite)
class UserFavoriteAdmin(admin.ModelAdmin):
    list_display = ['user', 'product', 'created_at']
    list_filter = ['created_at']
    search_fields = ['user__username', 'product__name']
    ordering = ['-created_at']


@admin.register(VariantPrice)
class VariantPriceAdmin(admin.ModelAdmin):
    """Admin interface for managing customer selling prices"""
    list_display = ['id', 'variant_sku', 'product_name', 'price', 'start_date', 'end_date', 'reason', 'is_currently_active', 'created_at']
    list_filter = ['reason', 'start_date', 'end_date', 'variant__product__brand']
    search_fields = ['variant__sku', 'variant__product__name']
    ordering = ['-start_date', '-created_at']
    readonly_fields = ['created_at', 'is_currently_active']
    
    fieldsets = (
        ('Variant', {
            'fields': ('variant',)
        }),
        ('Price Details', {
            'fields': ('price', 'reason'),
            'description': 'This is the customer-facing SELLING PRICE (not cost price)'
        }),
        ('Date Range', {
            'fields': ('start_date', 'end_date'),
            'description': 'Leave end_date blank for ongoing price. Price is active when: start_date ≤ today AND (end_date IS NULL OR end_date ≥ today)'
        }),
        ('Status', {
            'fields': ('is_currently_active', 'created_at'),
            'classes': ('collapse',)
        }),
    )
    
    def variant_sku(self, obj):
        return obj.variant.sku if obj.variant else 'N/A'
    variant_sku.short_description = "SKU"
    variant_sku.admin_order_field = 'variant__sku'
    
    def product_name(self, obj):
        return obj.variant.product.name if obj.variant and obj.variant.product else 'N/A'
    product_name.short_description = "Product"
    product_name.admin_order_field = 'variant__product__name'
    
    def is_currently_active(self, obj):
        """Check if this price is currently active"""
        now = timezone.now().date()
        is_active = (obj.start_date <= now) and (obj.end_date is None or obj.end_date >= now)
        if is_active:
            return "✓ Active"
        elif obj.start_date > now:
            return f"⏳ Future (starts {obj.start_date})"
        else:
            return f"✗ Expired (ended {obj.end_date})"
    is_currently_active.short_description = "Status"
    
    def save_model(self, request, obj, form, change):
        """Set default start_date to today if not provided"""
        if not obj.start_date:
            obj.start_date = timezone.now().date()
        super().save_model(request, obj, form, change)


@admin.register(VariantStock)
class VariantStockAdmin(admin.ModelAdmin):
    """Admin interface for managing variant stock levels"""
    list_display = ['variant_sku', 'product_name', 'quantity', 'min_stock_level', 'is_low_stock', 'updated_at']
    list_filter = ['variant__product__brand', 'variant__product__category']
    search_fields = ['variant__sku', 'variant__product__name']
    ordering = ['quantity']
    readonly_fields = ['updated_at', 'is_low_stock']
    
    fieldsets = (
        ('Variant', {
            'fields': ('variant',)
        }),
        ('Stock Levels', {
            'fields': ('quantity', 'min_stock_level', 'is_low_stock')
        }),
        ('Timestamps', {
            'fields': ('updated_at',),
            'classes': ('collapse',)
        }),
    )
    
    def variant_sku(self, obj):
        return obj.variant.sku if obj.variant else 'N/A'
    variant_sku.short_description = "SKU"
    variant_sku.admin_order_field = 'variant__sku'
    
    def product_name(self, obj):
        return obj.variant.product.name if obj.variant and obj.variant.product else 'N/A'
    product_name.short_description = "Product"
    product_name.admin_order_field = 'variant__product__name'
    
    def is_low_stock(self, obj):
        """Check if stock is below minimum level"""
        if obj.quantity <= obj.min_stock_level:
            return f"⚠️ LOW ({obj.quantity} ≤ {obj.min_stock_level})"
        return f"✓ OK ({obj.quantity} > {obj.min_stock_level})"
    is_low_stock.short_description = "Stock Status"


