"""
Promotion Service - Handles discount calculations and bundle detection
"""
from decimal import Decimal
from typing import List, Dict, Optional, Tuple
from django.utils import timezone
from django.db.models import Q
from products.models import Promotion, PromotionProduct, PromotionBundle


class PromotionService:
    """
    Service to detect eligible promotions and calculate discounts for cart items.
    
    Promotion Types:
    1. Single Product/Variant Discount - PromotionProduct with product_id or variant_id
    2. Bundle Discount - PromotionBundle requires multiple products in cart
    
    Logic Flow:
    1. Get all active promotions (is_active=True, within date range)
    2. For each promotion, check if cart is eligible
    3. Calculate discount amount based on discount_type (percentage/fixed)
    4. Return best applicable promotion and discount amount
    """
    
    @staticmethod
    def get_active_promotions():
        """Get all currently active promotions"""
        today = timezone.now().date()
        return Promotion.objects.filter(
            is_active=True,
            start_date__lte=today,
            end_date__gte=today
        ).prefetch_related('promotion_products', 'bundles')
    
    @staticmethod
    def check_single_product_eligibility(promotion: Promotion, cart_items) -> bool:
        """
        Check if cart contains products/variants in promotion_product table
        
        Args:
            promotion: Promotion instance
            cart_items: QuerySet or list of CartItem objects
            
        Returns:
            True if any cart item matches the promotion product/variant
        """
        promotion_products = promotion.promotion_products.all()
        
        if not promotion_products.exists():
            return False
        
        # Get all product and variant IDs from promotion
        promo_product_ids = set(
            pp.product_id for pp in promotion_products if pp.product_id
        )
        promo_variant_ids = set(
            pp.variant_id for pp in promotion_products if pp.variant_id
        )
        
        # Check if any cart item matches
        for cart_item in cart_items:
            # Check variant match
            if str(cart_item.variant.id) in promo_variant_ids:
                return True
            # Check product match
            if str(cart_item.variant.product.id) in promo_product_ids:
                return True
        
        return False
    
    @staticmethod
    def check_bundle_eligibility(promotion: Promotion, cart_items) -> bool:
        """
        Check if cart contains ALL required products in bundle
        
        Args:
            promotion: Promotion instance
            cart_items: QuerySet or list of CartItem objects
            
        Returns:
            True if cart contains all required products for the bundle
        """
        bundle_requirements = promotion.bundles.all()
        
        if not bundle_requirements.exists():
            return False
        
        # Get all required product IDs
        required_product_ids = set(
            str(br.required_product_id) for br in bundle_requirements
        )
        
        # Get all product IDs in cart
        cart_product_ids = set(
            str(item.variant.product.id) for item in cart_items
        )
        
        # Check if cart contains ALL required products
        return required_product_ids.issubset(cart_product_ids)
    
    @staticmethod
    def calculate_discount(promotion: Promotion, subtotal: Decimal) -> Decimal:
        """
        Calculate discount amount based on promotion type
        
        Args:
            promotion: Promotion instance
            subtotal: Order subtotal amount
            
        Returns:
            Discount amount as Decimal
        """
        if promotion.discount_type == 'percentage':
            # Percentage discount
            discount = (subtotal * promotion.discount_value) / Decimal('100')
        elif promotion.discount_type == 'fixed':
            # Fixed amount discount
            discount = promotion.discount_value
        else:
            discount = Decimal('0')
        
        # Ensure discount doesn't exceed subtotal
        discount = min(discount, subtotal)
        
        # Ensure discount is non-negative
        discount = max(discount, Decimal('0'))
        
        return discount
    
    @classmethod
    def find_best_promotion(cls, cart_items, subtotal: Decimal) -> Tuple[Optional[Promotion], Decimal]:
        """
        Find the best applicable promotion for the cart
        
        Logic:
        1. Check all active promotions
        2. Filter by eligibility (single product or bundle)
        3. Calculate discount for each eligible promotion
        4. Return promotion with highest discount
        
        Args:
            cart_items: QuerySet or list of CartItem objects
            subtotal: Order subtotal amount
            
        Returns:
            Tuple of (best_promotion, discount_amount)
            Returns (None, 0) if no eligible promotion found
        """
        active_promotions = cls.get_active_promotions()
        
        best_promotion = None
        best_discount = Decimal('0')
        
        for promotion in active_promotions:
            # Check if promotion is applicable
            is_single_eligible = cls.check_single_product_eligibility(promotion, cart_items)
            is_bundle_eligible = cls.check_bundle_eligibility(promotion, cart_items)
            
            # Skip if not eligible for either type
            if not is_single_eligible and not is_bundle_eligible:
                continue
            
            # Calculate discount
            discount = cls.calculate_discount(promotion, subtotal)
            
            # Track best discount
            if discount > best_discount:
                best_discount = discount
                best_promotion = promotion
        
        return best_promotion, best_discount
    
    @classmethod
    def get_applicable_promotions(cls, cart_items) -> List[Dict]:
        """
        Get all applicable promotions for the cart (for display purposes)
        
        Args:
            cart_items: QuerySet or list of CartItem objects
            
        Returns:
            List of promotion dictionaries with eligibility info
        """
        active_promotions = cls.get_active_promotions()
        applicable_promotions = []
        
        for promotion in active_promotions:
            is_single_eligible = cls.check_single_product_eligibility(promotion, cart_items)
            is_bundle_eligible = cls.check_bundle_eligibility(promotion, cart_items)
            
            if is_single_eligible or is_bundle_eligible:
                applicable_promotions.append({
                    'id': promotion.id,
                    'name': promotion.name,
                    'discount_type': promotion.discount_type,
                    'discount_value': promotion.discount_value,
                    'is_bundle': is_bundle_eligible,
                    'is_single': is_single_eligible,
                })
        
        return applicable_promotions
    
    @classmethod
    def apply_promotion_to_cart(cls, cart, promotion_id: Optional[int] = None) -> Dict:
        """
        Apply a specific promotion or find the best one
        
        Args:
            cart: Cart instance
            promotion_id: Optional promotion ID to apply (if None, finds best)
            
        Returns:
            Dictionary with promotion info and discount amount
        """
        cart_items = cart.items.all()
        subtotal = cart.get_total_price()
        
        if promotion_id:
            # Apply specific promotion
            try:
                today = timezone.now().date()
                # Ensure the promotion is active and within date range
                promotion = Promotion.objects.get(
                    id=promotion_id,
                    is_active=True,
                    start_date__lte=today,
                    end_date__gte=today,
                )
                
                # Verify eligibility
                is_single_eligible = cls.check_single_product_eligibility(promotion, cart_items)
                is_bundle_eligible = cls.check_bundle_eligibility(promotion, cart_items)
                
                if not is_single_eligible and not is_bundle_eligible:
                    return {
                        'error': 'This promotion is not applicable to your cart',
                        'discount': Decimal('0'),
                        'promotion': None
                    }
                
                discount = cls.calculate_discount(promotion, subtotal)
                
                return {
                    'promotion': promotion,
                    'discount': discount,
                    'subtotal': subtotal,
                    'final_total': subtotal - discount
                }
            except Promotion.DoesNotExist:
                return {
                    'error': 'Promotion not found, inactive, or expired',
                    'discount': Decimal('0'),
                    'promotion': None
                }
        else:
            # Find best promotion automatically
            promotion, discount = cls.find_best_promotion(cart_items, subtotal)
            
            return {
                'promotion': promotion,
                'discount': discount,
                'subtotal': subtotal,
                'final_total': subtotal - discount
            }
