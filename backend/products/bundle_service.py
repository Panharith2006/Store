"""
Bundle Promotion Service - Detect and suggest bundles for products
"""
from typing import List, Dict, Optional
from django.utils import timezone
from django.db.models import Prefetch
from .models import Product, Promotion, PromotionBundle, PromotionProduct


class BundleService:
    """Service to find and suggest bundle promotions for products"""
    
    @staticmethod
    def get_bundle_suggestions_for_product(product_id: str) -> List[Dict]:
        """
        Find all bundle promotions that include this product
        
        Args:
            product_id: Product ID to find bundles for
            
        Returns:
            List of bundle promotion dictionaries with related products
            
        Example:
            [
                {
                    'promotion_id': 1,
                    'promotion_name': 'iPhone + AirPods Bundle',
                    'discount_type': 'fixed',
                    'discount_value': 50.00,
                    'start_date': '2026-01-01',
                    'end_date': '2026-12-31',
                    'required_products': [
                        {'id': '101', 'name': 'iPhone 12 Pro', 'image': '...'},
                        {'id': '202', 'name': 'AirPods', 'image': '...'}
                    ]
                }
            ]
        """
        today = timezone.now().date()
        
        # Find all active bundle promotions that require this product
        bundle_promotions = Promotion.objects.filter(
            is_active=True,
            start_date__lte=today,
            end_date__gte=today,
            bundles__required_product_id=product_id
        ).prefetch_related(
            Prefetch('bundles', queryset=PromotionBundle.objects.select_related('required_product'))
        ).distinct()
        
        result = []
        
        for promotion in bundle_promotions:
            # Get all products required for this bundle
            bundle_requirements = promotion.bundles.all()
            
            if not bundle_requirements:
                continue
            
            required_products = []
            for bundle_req in bundle_requirements:
                product = bundle_req.required_product
                
                # Get first available image
                first_image = None
                if hasattr(product, 'images') and product.images.exists():
                    first_image_obj = product.images.first()
                    first_image = first_image_obj.image_url if first_image_obj else None
                elif hasattr(product, 'variants'):
                    # Try to get image from first variant
                    first_variant = product.variants.filter(is_active=True).first()
                    if first_variant and hasattr(first_variant, 'images') and first_variant.images.exists():
                        first_variant_image = first_variant.images.first()
                        first_image = first_variant_image.image_url if first_variant_image else None
                
                # Get price range from active variants
                min_price = None
                active_variants = product.variants.filter(is_active=True)
                if active_variants.exists():
                    prices = []
                    for variant in active_variants:
                        # Try to get effective_price from variant_price table
                        latest_price = variant.prices.filter(
                            start_date__lte=today
                        ).order_by('-start_date').first()
                        
                        if latest_price:
                            prices.append(float(latest_price.price))
                    
                    if prices:
                        min_price = min(prices)
                
                required_products.append({
                    'id': str(product.id),
                    'name': product.name,
                    'image': first_image,
                    'min_price': min_price
                })
            
            result.append({
                'promotion_id': promotion.id,
                'promotion_name': promotion.name,
                'discount_type': promotion.discount_type,
                'discount_value': float(promotion.discount_value),
                'start_date': promotion.start_date.isoformat(),
                'end_date': promotion.end_date.isoformat(),
                'required_products': required_products
            })
        
        return result
    
    @staticmethod
    def get_single_product_promotions(product_id: str) -> List[Dict]:
        """
        Get single product/variant promotions for this product
        
        Args:
            product_id: Product ID
            
        Returns:
            List of promotion dictionaries
        """
        today = timezone.now().date()
        
        promotions = Promotion.objects.filter(
            is_active=True,
            start_date__lte=today,
            end_date__gte=today,
            promotion_products__product_id=product_id
        ).distinct()
        
        result = []
        for promotion in promotions:
            result.append({
                'promotion_id': promotion.id,
                'promotion_name': promotion.name,
                'discount_type': promotion.discount_type,
                'discount_value': float(promotion.discount_value),
                'start_date': promotion.start_date.isoformat(),
                'end_date': promotion.end_date.isoformat()
            })
        
        return result
