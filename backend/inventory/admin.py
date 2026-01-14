from django.contrib import admin
from django.utils.html import format_html
from django.contrib import messages
from .models import (
    StockImport, StockItem
)


class StockItemInline(admin.TabularInline):
    model = StockItem
    extra = 1
    fields = ['variant', 'quantity', 'unit_cost', 'line_total_display', 'created_at']
    readonly_fields = ['created_at', 'line_total_display']
    autocomplete_fields = ['variant']
    
    def line_total_display(self, obj):
        if obj.pk:
            return f"${obj.quantity * obj.unit_cost:,.2f}"
        return "-"
    line_total_display.short_description = 'Line Total'
    
    def has_change_permission(self, request, obj=None):
        # Allow editing all items, but warn users about received imports
        return super().has_change_permission(request, obj)
    
    def has_delete_permission(self, request, obj=None):
        # Allow deleting, but warn about received imports
        return super().has_delete_permission(request, obj)


@admin.register(StockImport)
class StockImportAdmin(admin.ModelAdmin):
    list_display = ['import_number', 'status_badge', 'order_date', 'expected_date', 'received_date', 'total_cost', 'item_count', 'created_at']
    list_filter = ['status', 'order_date', 'created_at']
    search_fields = ['import_number']
    readonly_fields = ['import_number', 'created_by', 'created_at', 'updated_at']
    actions = ['recalculate_totals']
    inlines = [StockItemInline]
    date_hierarchy = 'order_date'
    
    fieldsets = (
        ('Import Information', {
            'fields': ('import_number', 'status', 'total_cost')
        }),
        ('Dates', {
            'fields': ('order_date', 'expected_date', 'received_date')
        }),
        ('Metadata', {
            'fields': ('created_by', 'created_at', 'updated_at'),
            'classes': ('collapse',)
        }),
    )
    
    def status_badge(self, obj):
        colors = {
            'pending': '#FFA500',
            'received': '#28A745',
        }
        color = colors.get(obj.status, '#6C757D')
        return format_html(
            '<span style="background-color: {}; color: white; padding: 3px 10px; border-radius: 3px;">{}</span>',
            color,
            obj.get_status_display()
        )
    status_badge.short_description = 'Status'
    
    def item_count(self, obj):
        return obj.items.count()
    item_count.short_description = 'Items'
    
    def save_model(self, request, obj, form, change):
        if not change:
            obj.created_by = request.user
        super().save_model(request, obj, form, change)
    
    def save_model(self, request, obj, form, change):
        if not change:
            obj.created_by = request.user
        
        # Warn if editing a received import
        if change and obj.status == 'received':
            messages.warning(
                request,
                f'⚠️ You are editing a received stock import. Changes to unit costs will affect '
                f'historical COGS calculations for all orders placed after this import date. '
                f'Reports may need to be refreshed.'
            )
        
        super().save_model(request, obj, form, change)
    
    def save_formset(self, request, form, formset, change):
        instances = formset.save(commit=False)
        for instance in instances:
            instance.save()
        formset.save_m2m()
        
        # Recalculate total cost after items change
        if hasattr(form.instance, 'items'):
            total = sum(item.quantity * item.unit_cost for item in form.instance.items.all())
            if form.instance.total_cost != total:
                old_total = form.instance.total_cost
                form.instance.total_cost = total
                form.instance.save()
                messages.info(
                    request,
                    f'Total cost updated: ${old_total:,.2f} → ${total:,.2f}'
                )
    
    def recalculate_totals(self, request, queryset):
        """Admin action to recalculate total_cost for selected imports"""
        count = 0
        for imp in queryset:
            old_total = imp.total_cost
            new_total = sum(item.quantity * item.unit_cost for item in imp.items.all())
            if old_total != new_total:
                imp.total_cost = new_total
                imp.save()
                count += 1
        
        if count > 0:
            messages.success(request, f'Recalculated totals for {count} stock import(s)')
        else:
            messages.info(request, 'All selected imports already have correct totals')
    
    recalculate_totals.short_description = 'Recalculate total cost from items'


@admin.register(StockItem)
class StockItemAdmin(admin.ModelAdmin):
    list_display = ['id', 'stock_import', 'variant', 'quantity', 'unit_cost_display', 'line_total', 'variant_selling_price', 'created_at']
    list_filter = ['created_at', 'stock_import__status']
    search_fields = ['stock_import__import_number', 'variant__product__name', 'variant__sku']
    readonly_fields = ['created_at', 'line_total', 'variant_selling_price']
    autocomplete_fields = ['variant']
    
    def unit_cost_display(self, obj):
        return f"${obj.unit_cost:,.2f}"
    unit_cost_display.short_description = 'Unit Cost'
    unit_cost_display.admin_order_field = 'unit_cost'
    
    def line_total(self, obj):
        return f"${obj.quantity * obj.unit_cost:,.2f}"
    line_total.short_description = 'Line Total'
    
    def variant_selling_price(self, obj):
        """Show the customer selling price from VariantPrice"""
        try:
            current_price = obj.variant.get_current_price()
            if current_price:
                return f"${current_price:,.2f}"
            return "No price set"
        except:
            return "N/A"
    variant_selling_price.short_description = 'Selling Price'
