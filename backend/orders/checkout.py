from decimal import Decimal
from django.utils import timezone
from django.db import transaction
from cart.models import Cart, CartItem
from orders.models import Order, OrderItem
import logging

logger = logging.getLogger(__name__)


class CheckoutService:
    """Service to handle checkout process: cart to order conversion with price locking"""
    
    def __init__(self, cart, user=None):
        self.cart = cart
        self.user = user or cart.user
    
    def validate_stock(self):
        """Validate that all items in cart have sufficient stock"""
        errors = []
        
        for item in self.cart.items.all():
            try:
                # If a Stock model exists, implementations should check it.
                # Keep a simple availability fallback using variant attributes.
                available = getattr(item.variant, 'available_quantity', None)
                if available is None:
                    # If no stock info is available, we skip strict validation here.
                    continue

                if available < item.quantity:
                    errors.append(
                        f"{item.product.name} - Only {available} available, but {item.quantity} requested"
                    )
            except Exception as e:
                errors.append(f"{item.product.name} - Error checking stock: {str(e)}")
        
        return len(errors) == 0, errors
    
    def lock_cart_prices(self):
        """Lock all cart item prices at current calculated prices"""
        try:
            for item in self.cart.items.all():
                # Calculate current price with all reductions and promotions
                current_price = calculate_variant_price(item.variant, item.quantity)
                item.locked_price = current_price
                item.price_locked_at = timezone.now()
                item.save()
            return True
        except Exception as e:
            logger.error(f"Error locking cart prices: {str(e)}")
            return False
    
    def calculate_order_totals(self):
        """Calculate order totals with locked prices"""
        subtotal = Decimal('0')
        
        for item in self.cart.items.all():
            price = item.locked_price if item.locked_price else item.price
            subtotal += price * item.quantity
        
        return {
            'subtotal': subtotal,
            'tax': Decimal('0'),  # Calculate based on your tax rules
            'shipping': Decimal('0'),  # Calculate based on your shipping rules
            'discount': Decimal('0'),  # Apply any cart-level discounts
            'total': subtotal
        }
    
    @transaction.atomic
    def create_order(self, order_data):
        """
        Create order from cart with price locking and stock reservation
        
        Args:
            order_data: dict with shipping and payment info
        
        Returns:
            tuple: (success, order_or_error)
        """
        try:
            # 2. Lock cart prices
            if not self.lock_cart_prices():
                return False, "Failed to lock cart prices"
            
            # 3. Calculate totals
            totals = self.calculate_order_totals()
            
            # 4. Create order
            order = Order.objects.create(
                user=self.user,
                status=Order.OrderStatus.PENDING,
                payment_method=order_data.get('payment_method', 'CREDIT_CARD'),
                shipping_name=order_data['shipping_name'],
                shipping_email=order_data['shipping_email'],
                shipping_phone=order_data['shipping_phone'],
                shipping_address_line1=order_data['shipping_address_line1'],
                shipping_address_line2=order_data.get('shipping_address_line2', ''),
                shipping_city=order_data['shipping_city'],
                shipping_state=order_data['shipping_state'],
                shipping_postal_code=order_data['shipping_postal_code'],
                shipping_country=order_data.get('shipping_country', 'USA'),
                subtotal=totals['subtotal'],
                tax=totals['tax'],
                shipping_cost=totals['shipping'],
                discount=totals['discount'],
                total=totals['total'],
                customer_notes=order_data.get('customer_notes', ''),
            )
            
            # 5. Create order items with locked prices
            for cart_item in self.cart.items.all():
                order_item = OrderItem.objects.create(
                    order=order,
                    product=cart_item.product,
                    variant=cart_item.variant,
                    product_name=cart_item.product.name,
                    variant_storage=cart_item.storage,
                    variant_color=cart_item.color,
                    unit_price=cart_item.locked_price if cart_item.locked_price else cart_item.price,
                    quantity=cart_item.quantity,
                    product_image=cart_item.image,
                )
            
            # 6. Reserve stock
            reserved = order.reserve_stock()
            if not reserved:
                # Rollback on stock reservation failure
                order.delete()
                return False, "Failed to reserve stock"
            
            logger.info(f"Order {order.order_number} created successfully with {order.get_total_items()} items")
            
            return True, order
            
        except Exception as e:
            logger.error(f"Error creating order: {str(e)}")
            return False, f"Error creating order: {str(e)}"
    
    def clear_cart(self):
        """Clear cart items after successful order creation"""
        try:
            self.cart.items.all().delete()
            return True
        except Exception as e:
            logger.error(f"Error clearing cart: {str(e)}")
            return False


def get_cart_summary(cart):
    """Get detailed summary of cart contents with current pricing"""
    items = []
    
    for item in cart.items.all():
        # Use locked price if available, otherwise current price
        if item.locked_price:
            price = item.locked_price
        else:
            try:
                price = calculate_variant_price(item.variant, item.quantity)
            except:
                price = item.price
        
        items.append({
            'id': item.id,
            'product_id': item.product.id,
            'product_name': item.product.name,
            'variant_id': item.variant.id,
            'storage': item.storage,
            'color': item.color,
            'quantity': item.quantity,
            'unit_price': float(price),
            'subtotal': float(price * item.quantity),
            'image': item.image,
            'is_price_locked': item.locked_price is not None,
            'locked_at': item.price_locked_at.isoformat() if item.price_locked_at else None,
        })
    
    total_price = sum(item['subtotal'] for item in items)
    
    return {
        'items': items,
        'item_count': len(items),
        'total_quantity': sum(item['quantity'] for item in items),
        'total_price': float(total_price),
    }
