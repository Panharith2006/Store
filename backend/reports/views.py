from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from django.db.models import Sum, Count, Avg, F, Q, DecimalField
from django.db.models.functions import TruncDate, TruncWeek, TruncMonth, TruncYear
from django.utils import timezone
from datetime import timedelta, datetime
from decimal import Decimal
import math

from users.permissions import IsAdminUser
from orders.models import Order, OrderItem
from products.models import Product, ProductVariant
from reports.reporting import _compute_cogs_for_orders


class AnalyticsViewSet(viewsets.ViewSet):
    """
    ViewSet for general analytics endpoints (trimmed).
    This version avoids references to models/serializers that were not imported
    and returns core business metrics using `Order` and `Product` only.
    """
    permission_classes = [IsAuthenticated, IsAdminUser]

    @action(detail=False, methods=['get'])
    def overview(self, request):
        """Get overall business analytics"""
        today = timezone.now().date()
        this_month_start = today.replace(day=1)
        last_month_start = (this_month_start - timedelta(days=1)).replace(day=1)

        total_orders = Order.objects.filter(status=Order.OrderStatus.DELIVERED).count()
        total_revenue = Order.objects.filter(
            status=Order.OrderStatus.DELIVERED
        ).aggregate(Sum('subtotal'))['subtotal__sum'] or 0

        this_month = Order.objects.filter(
            created_at__date__gte=this_month_start,
            status=Order.OrderStatus.DELIVERED
        )
        this_month_revenue = this_month.aggregate(Sum('subtotal'))['subtotal__sum'] or 0

        last_month = Order.objects.filter(
            created_at__date__gte=last_month_start,
            created_at__date__lt=this_month_start,
            status=Order.OrderStatus.DELIVERED
        )
        last_month_revenue = last_month.aggregate(Sum('subtotal'))['subtotal__sum'] or 0

        growth = 0
        if last_month_revenue > 0:
            growth = ((this_month_revenue - last_month_revenue) / last_month_revenue) * 100

        total_customers = Order.objects.values('user').distinct().count()
        total_products = Product.objects.filter(is_active=True).count()

        return Response({
            'total_orders': total_orders,
            'total_revenue': float(total_revenue),
            'this_month_revenue': float(this_month_revenue),
            'last_month_revenue': float(last_month_revenue),
            'growth_percentage': round(growth, 2),
            'total_customers': total_customers,
            'total_products': total_products,
        })


class SalesReportViewSet(viewsets.ViewSet):
    """
    ViewSet for Sales Reports & Trends
    
    Endpoints:
    - /api/reports/sales/daily/ - Daily sales aggregation
    - /api/reports/sales/weekly/ - Weekly sales aggregation  
    - /api/reports/sales/monthly/ - Monthly sales aggregation
    - /api/reports/sales/yearly/ - Yearly sales aggregation
    - /api/reports/sales/product-trends/ - Product trends over 3+ years
    - /api/reports/sales/top-products/ - Best selling products
    """
    permission_classes = [IsAuthenticated, IsAdminUser]

    def _get_paid_orders_queryset(self):
        """
        Base queryset for paid orders only.
        Include orders that are paid regardless of delivery status.
        """
        return Order.objects.filter(payment_status='paid')

    @action(detail=False, methods=['get'])
    def daily(self, request):
        """
        Daily Sales Report
        
        Query params:
        - days: Number of days to look back (default: 30)
        
        Returns: List of daily sales with date, revenue, orders count
        
        Django ORM Explanation:
        1. Filter paid orders
        2. TruncDate() groups orders by date (ignores time)
        3. Aggregate: Sum total_price and count orders per date
        4. Order by date descending
        """
        days = int(request.query_params.get('days', 30))
        group_by = request.query_params.get('group_by', 'variant')
        start_date = timezone.now().date() - timedelta(days=days)
        
        daily_sales = (
            self._get_paid_orders_queryset()
            .filter(created_at__date__gte=start_date)
            .annotate(date=TruncDate('created_at'))
            .values('date')
            .annotate(
                revenue=Sum('subtotal'),
                order_count=Count('id'),
                avg_order_value=Avg('subtotal')
            )
            .order_by('-date')
        )
        
        # Compute metrics per day using OrderItems (revenue = sum(price*quantity)) and optionally return per-variant rows
        data_with_cogs = []
        if group_by == 'variant':
            from reports.reporting import _get_variant_unit_cost_at
            for item in daily_sales:
                day = item['date']
                day_orders_qs = self._get_paid_orders_queryset().filter(created_at__date=day)
                order_ids = list(day_orders_qs.values_list('id', flat=True))

                # Group by variant for the day
                variant_items = OrderItem.objects.filter(order_id__in=order_ids).annotate(
                    line_revenue=F('price') * F('quantity')
                ).values(
                    'variant_id',
                    'variant__product__name',
                    'variant__color',
                    'variant__storage'
                ).annotate(
                    quantity=Sum('quantity'),
                    revenue=Sum('line_revenue')
                ).order_by('-revenue')

                for vitem in variant_items:
                    variant_id = vitem['variant_id']
                    quantity = vitem['quantity'] or 0
                    revenue = vitem['revenue'] or Decimal('0')

                    # Compute COGS for this variant in this day
                    variant_order_items = OrderItem.objects.filter(order_id__in=order_ids, variant_id=variant_id).select_related('order')
                    cogs = Decimal('0')
                    for oi in variant_order_items:
                        unit_cost = _get_variant_unit_cost_at(variant_id, oi.order.created_at)
                        if unit_cost:
                            cogs += Decimal(unit_cost) * Decimal(oi.quantity)

                    profit = revenue - cogs
                    product_label = vitem['variant__product__name']
                    if vitem.get('variant__color') or vitem.get('variant__storage'):
                        variant_attrs = []
                        if vitem.get('variant__color'):
                            variant_attrs.append(vitem['variant__color'])
                        if vitem.get('variant__storage'):
                            variant_attrs.append(vitem['variant__storage'])
                        product_label += f" ({', '.join(variant_attrs)})"

                    data_with_cogs.append({
                        'date': day.strftime('%Y-%m-%d'),
                        'product': product_label,
                        'variant_id': variant_id,
                        'quantity': int(quantity),
                        'revenue': float(revenue),
                        'cogs': float(cogs),
                        'profit': float(profit)
                    })
        else:
            for item in daily_sales:
                day = item['date']
                day_orders_qs = self._get_paid_orders_queryset().filter(created_at__date=day)
                order_ids = list(day_orders_qs.values_list('id', flat=True))
                orders_t = len(order_ids)

                # revenue = SUM(quantity * price) across order items in the period
                revenue_agg = OrderItem.objects.filter(order_id__in=order_ids).aggregate(
                    rev=Sum(F('price') * F('quantity'))
                )['rev'] or Decimal('0')

                cogs = _compute_cogs_for_orders(day_orders_qs)
                gross_profit = revenue_agg - cogs
                avg_order_value = (revenue_agg / orders_t) if orders_t > 0 else Decimal('0')

                data_with_cogs.append({
                    'date': day.strftime('%Y-%m-%d'),
                    'revenue': float(revenue_agg),
                    'cogs': float(cogs),
                    'gross_profit': float(gross_profit),
                    'order_count': orders_t,
                    'avg_order_value': float(avg_order_value)
                })
        
        return Response({
            'period': 'daily',
            'days': days,
            'data': data_with_cogs
        })

    @action(detail=False, methods=['get'])
    def weekly(self, request):
        """
        Weekly Sales Report
        
        Query params:
        - weeks: Number of weeks to look back (default: 12)
        
        Returns: List of weekly sales grouped by week start date
        
        Django ORM Explanation:
        1. Filter paid orders
        2. TruncWeek() groups by week (Monday as week start)
        3. Aggregate: Sum revenue and count orders per week
        4. Order by week descending
        """
        weeks = int(request.query_params.get('weeks', 12))
        group_by = request.query_params.get('group_by', 'variant')
        start_date = timezone.now().date() - timedelta(weeks=weeks)
        
        weekly_sales = (
            self._get_paid_orders_queryset()
            .filter(created_at__date__gte=start_date)
            .annotate(week=TruncWeek('created_at'))
            .values('week')
            .annotate(
                revenue=Sum('subtotal'),
                order_count=Count('id'),
                avg_order_value=Avg('subtotal')
            )
            .order_by('-week')
        )
        
        # Compute metrics per week using OrderItems and optionally return per-variant rows
        data_with_cogs = []
        if group_by == 'variant':
            from reports.reporting import _get_variant_unit_cost_at
            for item in weekly_sales:
                week_start = item['week'].date()
                week_end = week_start + timedelta(days=6)
                week_orders_qs = self._get_paid_orders_queryset().filter(
                    created_at__date__gte=week_start,
                    created_at__date__lte=week_end
                )
                order_ids = list(week_orders_qs.values_list('id', flat=True))

                variant_items = OrderItem.objects.filter(order_id__in=order_ids).annotate(
                    line_revenue=F('price') * F('quantity')
                ).values(
                    'variant_id',
                    'variant__product__name',
                    'variant__color',
                    'variant__storage'
                ).annotate(
                    quantity=Sum('quantity'),
                    revenue=Sum('line_revenue')
                ).order_by('-revenue')

                for vitem in variant_items:
                    variant_id = vitem['variant_id']
                    quantity = vitem['quantity'] or 0
                    revenue = vitem['revenue'] or Decimal('0')

                    variant_order_items = OrderItem.objects.filter(order_id__in=order_ids, variant_id=variant_id).select_related('order')
                    cogs = Decimal('0')
                    for oi in variant_order_items:
                        unit_cost = _get_variant_unit_cost_at(variant_id, oi.order.created_at)
                        if unit_cost:
                            cogs += Decimal(unit_cost) * Decimal(oi.quantity)

                    profit = revenue - cogs
                    product_label = vitem['variant__product__name']
                    if vitem.get('variant__color') or vitem.get('variant__storage'):
                        variant_attrs = []
                        if vitem.get('variant__color'):
                            variant_attrs.append(vitem['variant__color'])
                        if vitem.get('variant__storage'):
                            variant_attrs.append(vitem['variant__storage'])
                        product_label += f" ({', '.join(variant_attrs)})"

                    data_with_cogs.append({
                        'week_start': week_start.strftime('%Y-%m-%d'),
                        'product': product_label,
                        'variant_id': variant_id,
                        'quantity': int(quantity),
                        'revenue': float(revenue),
                        'cogs': float(cogs),
                        'profit': float(profit)
                    })
        else:
            for item in weekly_sales:
                week_start = item['week'].date()
                week_end = week_start + timedelta(days=6)
                week_orders_qs = self._get_paid_orders_queryset().filter(
                    created_at__date__gte=week_start,
                    created_at__date__lte=week_end
                )
                order_ids = list(week_orders_qs.values_list('id', flat=True))
                orders_t = len(order_ids)

                revenue_agg = OrderItem.objects.filter(order_id__in=order_ids).aggregate(
                    rev=Sum(F('price') * F('quantity'))
                )['rev'] or Decimal('0')

                cogs = _compute_cogs_for_orders(week_orders_qs)
                gross_profit = revenue_agg - cogs

                data_with_cogs.append({
                    'week_start': week_start.strftime('%Y-%m-%d'),
                    'revenue': float(revenue_agg),
                    'cogs': float(cogs),
                    'gross_profit': float(gross_profit),
                    'order_count': orders_t,
                    'avg_order_value': float((revenue_agg / orders_t) if orders_t > 0 else Decimal('0'))
                })
        
        return Response({
            'period': 'weekly',
            'weeks': weeks,
            'data': data_with_cogs
        })

    @action(detail=False, methods=['get'])
    def monthly(self, request):
        """
        Monthly Sales Report
        
        Query params:
        - months: Number of months to look back (default: 12)
        - group_by: 'variant' for per-product detail, or 'period' for period totals (default: 'variant')
        
        Returns: List of monthly sales grouped by month and optionally by variant
        """
        from reports.reporting import _get_variant_unit_cost_at
        
        months = int(request.query_params.get('months', 12))
        group_by = request.query_params.get('group_by', 'variant')
        start_date = timezone.now().date() - timedelta(days=months * 30)
        
        monthly_sales = (
            self._get_paid_orders_queryset()
            .filter(created_at__date__gte=start_date)
            .annotate(month=TruncMonth('created_at'))
            .values('month')
            .annotate(
                revenue=Sum('subtotal'),
                order_count=Count('id'),
                avg_order_value=Avg('subtotal')
            )
            .order_by('-month')
        )
        
        data_with_cogs = []
        
        if group_by == 'variant':
            # Return per-variant detail for each month
            for item in monthly_sales:
                m = item['month']
                month_orders_qs = self._get_paid_orders_queryset().filter(
                    created_at__date__year=m.year,
                    created_at__date__month=m.month
                )
                order_ids = list(month_orders_qs.values_list('id', flat=True))
                
                # Group by variant
                variant_items = OrderItem.objects.filter(order_id__in=order_ids).annotate(
                    line_revenue=F('price') * F('quantity')
                ).values(
                    'variant_id',
                    'variant__product__name',
                    'variant__color',
                    'variant__storage'
                ).annotate(
                    quantity=Sum('quantity'),
                    revenue=Sum('line_revenue')
                ).order_by('-revenue')
                
                for vitem in variant_items:
                    variant_id = vitem['variant_id']
                    quantity = vitem['quantity'] or 0
                    revenue = vitem['revenue'] or Decimal('0')
                    
                    # Compute COGS for this variant in this month
                    variant_order_items = OrderItem.objects.filter(
                        order_id__in=order_ids,
                        variant_id=variant_id
                    ).select_related('order')
                    
                    cogs = Decimal('0')
                    for oi in variant_order_items:
                        unit_cost = _get_variant_unit_cost_at(variant_id, oi.order.created_at)
                        if unit_cost:
                            cogs += Decimal(unit_cost) * Decimal(oi.quantity)
                    
                    profit = revenue - cogs
                    product_label = vitem['variant__product__name']
                    if vitem.get('variant__color') or vitem.get('variant__storage'):
                        variant_attrs = []
                        if vitem.get('variant__color'):
                            variant_attrs.append(vitem['variant__color'])
                        if vitem.get('variant__storage'):
                            variant_attrs.append(vitem['variant__storage'])
                        product_label += f" ({', '.join(variant_attrs)})"
                    
                    data_with_cogs.append({
                        'month': m.strftime('%Y-%m'),
                        'product': product_label,
                        'variant_id': variant_id,
                        'quantity': int(quantity),
                        'revenue': float(revenue),
                        'cogs': float(cogs),
                        'profit': float(profit)
                    })
        else:
            # Return period totals (original behavior)
            for item in monthly_sales:
                m = item['month']
                month_orders_qs = self._get_paid_orders_queryset().filter(
                    created_at__date__year=m.year,
                    created_at__date__month=m.month
                )
                order_ids = list(month_orders_qs.values_list('id', flat=True))
                orders_t = len(order_ids)

                revenue_agg = OrderItem.objects.filter(order_id__in=order_ids).aggregate(
                    rev=Sum(F('price') * F('quantity'))
                )['rev'] or Decimal('0')

                cogs = _compute_cogs_for_orders(month_orders_qs)
                gross_profit = revenue_agg - cogs

                data_with_cogs.append({
                    'month': m.strftime('%Y-%m'),
                    'revenue': float(revenue_agg),
                    'cogs': float(cogs),
                    'gross_profit': float(gross_profit),
                    'order_count': orders_t,
                    'avg_order_value': float((revenue_agg / orders_t) if orders_t > 0 else Decimal('0'))
                })
        
        return Response({
            'period': 'monthly',
            'months': months,
            'group_by': group_by,
            'data': data_with_cogs
        })

    @action(detail=False, methods=['get'])
    def yearly(self, request):
        """
        Yearly Sales Report
        
        Query params:
        - years: Number of years to look back (default: 5)
        
        Returns: List of yearly sales grouped by year
        
        Django ORM Explanation:
        1. Filter paid orders
        2. TruncYear() groups by year (Jan 1st)
        3. Aggregate: Sum revenue and count orders per year
        4. Order by year descending
        """
        years = int(request.query_params.get('years', 5))
        group_by = request.query_params.get('group_by', 'variant')
        start_date = timezone.now().date() - timedelta(days=years * 365)
        
        yearly_sales = (
            self._get_paid_orders_queryset()
            .filter(created_at__date__gte=start_date)
            .annotate(year=TruncYear('created_at'))
            .values('year')
            .annotate(
                revenue=Sum('subtotal'),
                order_count=Count('id'),
                avg_order_value=Avg('subtotal')
            )
            .order_by('-year')
        )
        
        # Compute metrics per year using OrderItems and optionally return per-variant rows
        data_with_cogs = []
        if group_by == 'variant':
            from reports.reporting import _get_variant_unit_cost_at
            for item in yearly_sales:
                y = item['year']
                year_orders_qs = self._get_paid_orders_queryset().filter(
                    created_at__date__year=y.year
                )
                order_ids = list(year_orders_qs.values_list('id', flat=True))

                variant_items = OrderItem.objects.filter(order_id__in=order_ids).annotate(
                    line_revenue=F('price') * F('quantity')
                ).values(
                    'variant_id',
                    'variant__product__name',
                    'variant__color',
                    'variant__storage'
                ).annotate(
                    quantity=Sum('quantity'),
                    revenue=Sum('line_revenue')
                ).order_by('-revenue')

                for vitem in variant_items:
                    variant_id = vitem['variant_id']
                    quantity = vitem['quantity'] or 0
                    revenue = vitem['revenue'] or Decimal('0')

                    variant_order_items = OrderItem.objects.filter(order_id__in=order_ids, variant_id=variant_id).select_related('order')
                    cogs = Decimal('0')
                    for oi in variant_order_items:
                        unit_cost = _get_variant_unit_cost_at(variant_id, oi.order.created_at)
                        if unit_cost:
                            cogs += Decimal(unit_cost) * Decimal(oi.quantity)

                    profit = revenue - cogs
                    product_label = vitem['variant__product__name']
                    if vitem.get('variant__color') or vitem.get('variant__storage'):
                        variant_attrs = []
                        if vitem.get('variant__color'):
                            variant_attrs.append(vitem['variant__color'])
                        if vitem.get('variant__storage'):
                            variant_attrs.append(vitem['variant__storage'])
                        product_label += f" ({', '.join(variant_attrs)})"

                    data_with_cogs.append({
                        'year': y.strftime('%Y'),
                        'product': product_label,
                        'variant_id': variant_id,
                        'quantity': int(quantity),
                        'revenue': float(revenue),
                        'cogs': float(cogs),
                        'profit': float(profit)
                    })
        else:
            for item in yearly_sales:
                y = item['year']
                year_orders_qs = self._get_paid_orders_queryset().filter(
                    created_at__date__year=y.year
                )
                order_ids = list(year_orders_qs.values_list('id', flat=True))
                orders_t = len(order_ids)

                revenue_agg = OrderItem.objects.filter(order_id__in=order_ids).aggregate(
                    rev=Sum(F('price') * F('quantity'))
                )['rev'] or Decimal('0')

                cogs = _compute_cogs_for_orders(year_orders_qs)
                gross_profit = revenue_agg - cogs

                data_with_cogs.append({
                    'year': y.strftime('%Y'),
                    'revenue': float(revenue_agg),
                    'cogs': float(cogs),
                    'gross_profit': float(gross_profit),
                    'order_count': orders_t,
                    'avg_order_value': float((revenue_agg / orders_t) if orders_t > 0 else Decimal('0'))
                })
        
        return Response({
            'period': 'yearly',
            'years': years,
            'data': data_with_cogs
        })

    @action(detail=False, methods=['get'], url_path='product-trends')
    def product_trends(self, request):
        """
        Product Trends Over Time (3+ years)
        
        Query params:
        - years: Number of years to analyze (default: 3)
        - period: 'monthly' or 'yearly' (default: 'monthly')
        - product_id: Filter by specific product (optional)
        
        Returns: Sales trends for products over time
        
        Django ORM Explanation:
        1. Join OrderItem with Order (paid orders only)
        2. Group by product and time period (month or year)
        3. Aggregate: Sum quantities and revenue per product per period
        4. Order by period and product
        """
        years = int(request.query_params.get('years', 3))
        period = request.query_params.get('period', 'monthly')
        product_id = request.query_params.get('product_id')
        
        today = timezone.now().date()
        # Use a consistent start based on requested years so bucket generation is deterministic
        # For monthly we will cover `years * 12` months ending at current month
        # For yearly we will cover `years` years ending at current year
        # Compute a conservative start_date to use as filter for the DB query
        if period == 'yearly':
            # For yearly: go back (years - 1) years from current year
            # e.g., years=3 in 2026 -> start from 2024-01-01
            start_date = datetime(today.year - (years - 1), 1, 1).date()
        else:
            # monthly: go back (years * 12) months from current month
            # e.g., years=3 in 2026-01 -> 36 months back = 2023-01-01
            from dateutil.relativedelta import relativedelta
            start_date = (today.replace(day=1) - relativedelta(months=(years * 12 - 1)))

        # Base queryset: OrderItems from paid orders
        queryset = (
            OrderItem.objects
            .filter(
                order__payment_status='paid',
                order__created_at__date__gte=start_date
            )
            .select_related('variant__product', 'order')
        )
        
        # Filter by product if specified
        if product_id:
            queryset = queryset.filter(variant__product_id=product_id)
        
        # Annotate time period
        if period == 'yearly':
            queryset = queryset.annotate(time_period=TruncYear('order__created_at'))
        else:  # monthly
            queryset = queryset.annotate(time_period=TruncMonth('order__created_at'))
        
        # Aggregate by product and time period
        trends = (
            queryset
            .values(
                'time_period',
                'variant__product__id',
                'variant__product__name'
            )
            .annotate(
                quantity_sold=Sum('quantity'),
                revenue=Sum(F('quantity') * F('price'), output_field=DecimalField()),
                order_count=Count('order__id', distinct=True)
            )
            .order_by('variant__product__id', 'time_period')
        )
        
        # Build a complete list of period keys (chronological)
        period_keys: list = []
        if period == 'yearly':
            # Generate exactly 'years' number of year strings
            start_year = start_date.year
            period_keys = [str(start_year + i) for i in range(years)]
            period_format = '%Y'
        else:
            # monthly: generate exactly 'years * 12' months
            from dateutil.relativedelta import relativedelta
            current = start_date
            for i in range(years * 12):
                period_keys.append(current.strftime('%Y-%m'))
                current = current + relativedelta(months=1)
            period_format = '%Y-%m'

        # Collect aggregated results into a map: product_id -> { period_key -> data }
        product_map = {}
        for item in trends:
            pid = item['variant__product__id']
            pname = item['variant__product__name']
            key = item['time_period'].strftime(period_format)
            if pid not in product_map:
                product_map[pid] = {
                    'product_id': pid,
                    'product_name': pname,
                    'by_period': {}
                }
            product_map[pid]['by_period'][key] = {
                'quantity_sold': item['quantity_sold'] or 0,
                'revenue': float(item['revenue'] or 0),
                'order_count': item['order_count'] or 0,
            }

        # Aggregate interest signals: favorites (UserFavorite), add-to-cart (CartItem)
        from products.models import UserFavorite
        from cart.models import CartItem

        # Favorites aggregated by same period
        fav_qs = (
            UserFavorite.objects
            .filter(created_at__date__gte=start_date)
            .annotate(time_period=(TruncYear('created_at') if period == 'yearly' else TruncMonth('created_at')))
            .values('time_period', 'product')
            .annotate(fav_count=Count('id'))
        )

        for item in fav_qs:
            pid = item['product']
            key = item['time_period'].strftime(period_format)
            if pid not in product_map:
                # ensure product_name available
                try:
                    prod = Product.objects.filter(id=pid).first()
                    pname = prod.name if prod else ''
                except Exception:
                    pname = ''
                product_map[pid] = {'product_id': pid, 'product_name': pname, 'by_period': {}}
            bp = product_map[pid]['by_period']
            if key not in bp:
                bp[key] = {'quantity_sold': 0, 'revenue': 0.0, 'order_count': 0}
            bp[key]['fav_count'] = item.get('fav_count', 0)

        # Cart additions aggregated by same period (CartItem.created_at)
        cart_qs = (
            CartItem.objects
            .filter(created_at__date__gte=start_date)
            .select_related('variant__product')
            .annotate(time_period=(TruncYear('created_at') if period == 'yearly' else TruncMonth('created_at')))
            .values('time_period', 'variant__product__id')
            .annotate(cart_adds=Count('id'))
        )

        for item in cart_qs:
            pid = item.get('variant__product__id')
            key = item['time_period'].strftime(period_format)
            if pid not in product_map:
                try:
                    prod = Product.objects.filter(id=pid).first()
                    pname = prod.name if prod else ''
                except Exception:
                    pname = ''
                product_map[pid] = {'product_id': pid, 'product_name': pname, 'by_period': {}}
            bp = product_map[pid]['by_period']
            if key not in bp:
                bp[key] = {'quantity_sold': 0, 'revenue': 0.0, 'order_count': 0}
            bp[key]['cart_adds'] = item.get('cart_adds', 0)

        # Build final timeline per product filling missing periods with zeros
        product_trends = []
        for pid, pdata in product_map.items():
            timeline = []
            for k in period_keys:
                v = pdata['by_period'].get(k, None)
                if v:
                    timeline.append({
                        'period': k,
                        'quantity_sold': v.get('quantity_sold', 0),
                        'revenue': v.get('revenue', 0.0),
                        'order_count': v.get('order_count', 0),
                        'fav_count': v.get('fav_count', 0),
                        'cart_adds': v.get('cart_adds', 0),
                    })
                else:
                    timeline.append({'period': k, 'quantity_sold': 0, 'revenue': 0.0, 'order_count': 0, 'fav_count': 0, 'cart_adds': 0})
            product_trends.append({'product_id': pid, 'product_name': pdata['product_name'], 'timeline': timeline})

        # Compute trend scores using time-based analysis
        # This normalizes across ALL periods and products, then computes growth trends
        try:
            alpha = float(request.query_params.get('alpha', 0.6))
            if alpha < 0 or alpha > 1:
                alpha = 0.6
        except Exception:
            alpha = 0.6

        if product_trends:
            periods_count = len(product_trends[0]['timeline'])
            
            # Step 1: Find global max values across ALL periods and products
            global_max_revenue = 0.0
            global_max_interest = 0
            for p in product_trends:
                for item in p['timeline']:
                    revenue = item.get('revenue', 0.0) or 0.0
                    interest_metric = (item.get('fav_count', 0) or 0) + (item.get('cart_adds', 0) or 0)
                    if revenue > global_max_revenue:
                        global_max_revenue = revenue
                    if interest_metric > global_max_interest:
                        global_max_interest = interest_metric
            
            # Step 2: Normalize each period against global context using log-scale to reduce spike dominance
            # Also compute a robust cap (95th percentile) to avoid single huge spikes controlling the scale.
            all_revenues = []
            for p in product_trends:
                for item in p['timeline']:
                    all_revenues.append(item.get('revenue', 0.0) or 0.0)

            rev_cap = global_max_revenue
            if all_revenues:
                sorted_rev = sorted(all_revenues)
                idx95 = int(0.95 * (len(sorted_rev) - 1))
                rev95 = sorted_rev[max(0, idx95)]
                # Use the 95th percentile as a robust scale; ensure non-zero
                rev_cap = max(rev95, global_max_revenue, 1.0)

            # denom for log normalization
            denom = math.log1p(rev_cap) if rev_cap > 0 else 1.0

            for p in product_trends:
                for idx, item in enumerate(p['timeline']):
                    revenue = item.get('revenue', 0.0) or 0.0
                    interest_metric = (item.get('fav_count', 0) or 0) + (item.get('cart_adds', 0) or 0)

                    # Log-normalize revenue to reduce influence of spikes
                    norm_sales = (math.log1p(revenue) / denom) if denom > 0 else 0.0
                    # Interest signals are typically low-cardinality; use linear normalization
                    norm_interest = (interest_metric / global_max_interest) if global_max_interest > 0 else 0.0

                    # Combined metric with time-decay weighting (recent periods weighted more)
                    time_weight = 0.5 + (idx / max(periods_count - 1, 1))
                    raw_score = alpha * norm_sales + (1.0 - alpha) * norm_interest
                    trend_score = raw_score * time_weight

                    item['norm_sales'] = round(norm_sales, 6)
                    item['norm_interest'] = round(norm_interest, 6)
                    item['trend_score'] = round(trend_score, 6)
            
            # Step 3: Compute growth rate for each product (linear regression slope)
            for p in product_trends:
                revenues = [it.get('revenue', 0.0) for it in p['timeline']]
                # Simple linear regression for trend direction
                n = len(revenues)
                if n > 1:
                    x_mean = (n - 1) / 2
                    y_mean = sum(revenues) / n
                    numerator = sum((i - x_mean) * (revenues[i] - y_mean) for i in range(n))
                    denominator = sum((i - x_mean) ** 2 for i in range(n))
                    slope = numerator / denominator if denominator != 0 else 0
                    
                    # Normalize slope relative to average revenue
                    avg_revenue = y_mean if y_mean > 0 else 0.0
                    growth_rate = (slope / (avg_revenue + 1e-9)) * 100  # percentage growth per period

                    # Strength factor reduces impact for low-volume products
                    growth_reg = max(global_max_revenue * 0.02, 1.0)
                    strength = avg_revenue / (avg_revenue + growth_reg)

                    # Apply growth modifier scaled by strength to avoid amplifying tiny volumes
                    raw_multiplier = max(-0.5, min(0.5, growth_rate / 100))
                    growth_multiplier = 1.0 + raw_multiplier * strength
                    growth_multiplier = max(0.6, min(1.4, growth_multiplier))

                    for item in p['timeline']:
                        item['trend_score'] = round(item['trend_score'] * growth_multiplier, 6)
                        item['growth_rate'] = round(growth_rate, 4)

        # Apply moving average smoothing to `trend_score` across the timeline.
        # Query param: `ma_window` (integer, default=3) - number of periods to average.
        try:
            ma_window = int(request.query_params.get('ma_window', 3))
        except Exception:
            ma_window = 3
        if ma_window < 1:
            ma_window = 1

        if product_trends and ma_window > 1:
            for p in product_trends:
                scores = [it.get('trend_score', 0.0) for it in p['timeline']]
                smoothed = []
                for i in range(len(scores)):
                    start = max(0, i - ma_window + 1)
                    window_vals = scores[start:i+1]
                    ma = sum(window_vals) / len(window_vals) if window_vals else 0.0
                    smoothed.append(round(ma, 6))
                for i, val in enumerate(smoothed):
                    p['timeline'][i]['trend_score'] = val

        return Response({
            'period': period,
            'years': years,
            'alpha': alpha,
            'products': product_trends
        })

    @action(detail=False, methods=['get'], url_path='top-products')
    def top_products(self, request):
        """
        Top Selling Products
        
        Query params:
        - limit: Number of products to return (default: 10)
        - days: Time period in days (default: 30)
        - sort_by: 'quantity' or 'revenue' (default: 'revenue')
        
        Returns: List of best performing products
        
        Django ORM Explanation:
        1. Join OrderItem with paid Orders
        2. Group by product
        3. Aggregate: Sum quantities and revenue
        4. Order by specified metric (quantity or revenue)
        5. Limit results
        """
        limit = int(request.query_params.get('limit', 10))
        days = int(request.query_params.get('days', 30))
        sort_by = request.query_params.get('sort_by', 'revenue')
        period = request.query_params.get('period')  # 'monthly' or 'yearly'
        year = request.query_params.get('year')
        month = request.query_params.get('month')

        # Base queryset: OrderItems from paid orders
        qs = OrderItem.objects.filter(order__payment_status='paid')

        # Apply period/year/month filters if provided
        if period == 'monthly' and year and month:
            try:
                y = int(year)
                m = int(month)
                qs = qs.filter(order__created_at__year=y, order__created_at__month=m)
            except ValueError:
                pass
        elif period == 'yearly' and year:
            try:
                y = int(year)
                qs = qs.filter(order__created_at__year=y)
            except ValueError:
                pass
        else:
            start_date = timezone.now().date() - timedelta(days=days)
            qs = qs.filter(order__created_at__date__gte=start_date)

        annotated = (
            qs
            .values('variant__product__id', 'variant__product__name')
            .annotate(
                quantity_sold=Sum('quantity'),
                revenue=Sum(F('quantity') * F('price'), output_field=DecimalField()),
                order_count=Count('order__id', distinct=True)
            )
        )

        # Ordering: prefer DB ordering when possible (quantity or revenue). If sorting by avg_price, sort in Python.
        if sort_by == 'quantity':
            annotated = annotated.order_by('-quantity_sold')[:limit]
        elif sort_by == 'revenue':
            annotated = annotated.order_by('-revenue')[:limit]
        else:
            # leave unsliced for Python-side sorting (e.g. avg_price)
            annotated = list(annotated)

        # Build response list with avg_price
        results = []
        for item in annotated:
            qty = item.get('quantity_sold') or 0
            rev = item.get('revenue') or Decimal('0')
            avg_price = (Decimal(rev) / qty) if qty else Decimal('0')
            results.append({
                'product_id': item.get('variant__product__id'),
                'product_name': item.get('variant__product__name'),
                'quantity_sold': int(qty),
                'revenue': float(rev),
                'orders': int(item.get('order_count') or 0),
                'avg_price': float(round(avg_price, 2))
            })

        # If sort_by is avg_price, sort in Python and slice
        if sort_by == 'avg_price':
            results.sort(key=lambda x: x['avg_price'], reverse=True)
            results = results[:limit]

        return Response({
            'period': period or f'last_{days}_days',
            'year': year,
            'month': month,
            'sort_by': sort_by,
            'data': results
        })


class AnalyticsViewSet(viewsets.ViewSet):
    """
    ViewSet for general analytics endpoints
    """
    permission_classes = [IsAuthenticated, IsAdminUser]
    
    @action(detail=False, methods=['get'])
    def overview(self, request):
        """Get overall business analytics"""
        # Time periods
        today = timezone.now().date()
        this_month_start = today.replace(day=1)
        last_month_start = (this_month_start - timedelta(days=1)).replace(day=1)
        this_year_start = today.replace(month=1, day=1)
        
        # Total statistics
        total_orders = Order.objects.filter(status=Order.OrderStatus.DELIVERED).count()
        total_revenue = Order.objects.filter(
            status=Order.OrderStatus.DELIVERED
        ).aggregate(Sum('subtotal'))['subtotal__sum'] or 0
        
        # Monthly comparison
        this_month = Order.objects.filter(
            created_at__date__gte=this_month_start,
            status=Order.OrderStatus.DELIVERED
        )
        this_month_revenue = this_month.aggregate(Sum('subtotal'))['subtotal__sum'] or 0
        
        last_month = Order.objects.filter(
            created_at__date__gte=last_month_start,
            created_at__date__lt=this_month_start,
            status=Order.OrderStatus.DELIVERED
        )
        last_month_revenue = last_month.aggregate(Sum('subtotal'))['subtotal__sum'] or 0
        
        # Calculate growth
        growth = 0
        if last_month_revenue > 0:
            growth = ((this_month_revenue - last_month_revenue) / last_month_revenue) * 100
        
        # Get unique customers from orders
        total_customers = Order.objects.values('user').distinct().count()
        total_products = Product.objects.filter(is_active=True).count()
        
        return Response({
            'total_orders': total_orders,
            'total_revenue': float(total_revenue),
            'this_month_revenue': float(this_month_revenue),
            'last_month_revenue': float(last_month_revenue),
            'growth_percentage': round(growth, 2),
            'total_customers': total_customers,
            'total_products': total_products,
        })
