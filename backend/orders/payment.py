"""
Payment gateway integration for Stripe
"""
import stripe
from decimal import Decimal
from django.conf import settings
from typing import Dict, Optional
from django.utils import timezone
import logging

logger = logging.getLogger(__name__)

# Initialize Stripe (add STRIPE_SECRET_KEY to settings)
if hasattr(settings, 'STRIPE_SECRET_KEY'):
    stripe.api_key = settings.STRIPE_SECRET_KEY


class PaymentProcessor:
    """Base payment processor class"""
    
    def create_payment_intent(self, amount: Decimal, currency: str, metadata: Dict) -> Dict:
        """Create a payment intent"""
        raise NotImplementedError
    
    def confirm_payment(self, payment_id: str) -> Dict:
        """Confirm a payment"""
        raise NotImplementedError
    
    def refund_payment(self, payment_id: str, amount: Optional[Decimal] = None) -> Dict:
        """Process a refund"""
        raise NotImplementedError


class StripePaymentProcessor(PaymentProcessor):
    """Stripe payment integration"""
    
    def create_payment_intent(self, amount: Decimal, currency: str = 'usd', metadata: Dict = None) -> Dict:
       
        try:
            # Convert dollars to cents
            amount_cents = int(amount * 100)
            
            payment_intent = stripe.PaymentIntent.create(
                amount=amount_cents,
                currency=currency,
                metadata=metadata or {},
                automatic_payment_methods={
                    'enabled': True,
                },
            )
            
            return {
                'success': True,
                'client_secret': payment_intent.client_secret,
                'payment_intent_id': payment_intent.id,
                'status': payment_intent.status,
            }
        except stripe.error.StripeError as e:
            logger.error(f"Stripe payment intent creation failed: {e}")
            return {
                'success': False,
                'error': str(e),
            }
    
    def confirm_payment(self, payment_intent_id: str) -> Dict:
        
        try:
            payment_intent = stripe.PaymentIntent.retrieve(payment_intent_id)
            
            return {
                'success': True,
                'status': payment_intent.status,
                'amount': Decimal(payment_intent.amount) / 100,
                'currency': payment_intent.currency,
                'payment_method': payment_intent.payment_method,
            }
        except stripe.error.StripeError as e:
            logger.error(f"Stripe payment confirmation failed: {e}")
            return {
                'success': False,
                'error': str(e),
            }
    
    def refund_payment(self, payment_intent_id: str, amount: Optional[Decimal] = None) -> Dict:
        """
        Process Stripe refund (Production Ready)
        
        Args:
            payment_intent_id: Stripe PaymentIntent ID
            amount: Refund amount (None for full refund)
        
        Returns:
            Dict with success status and refund details
        """
        try:
            # Validate payment intent exists
            if not payment_intent_id:
                return {
                    'success': False,
                    'error': 'Missing payment intent ID',
                }
            
            refund_data = {'payment_intent': payment_intent_id}
            
            if amount is not None:
                # Stripe expects amount in cents
                refund_data['amount'] = int(amount * 100)
                logger.info(f"Processing partial refund: ${amount} for payment {payment_intent_id}")
            else:
                logger.info(f"Processing full refund for payment {payment_intent_id}")
            
            # Create refund in Stripe
            refund = stripe.Refund.create(**refund_data)
            
            logger.info(
                f"Stripe refund successful: {refund.id} - Status: {refund.status} - "
                f"Amount: ${Decimal(refund.amount) / 100}"
            )
            
            return {
                'success': True,
                'refund_id': refund.id,
                'status': refund.status,
                'amount': Decimal(refund.amount) / 100,
            }
        except stripe.error.InvalidRequestError as e:
            logger.error(f"Stripe invalid request error during refund: {e}")
            return {
                'success': False,
                'error': f'Invalid refund request: {str(e)}',
            }
        except stripe.error.StripeError as e:
            logger.error(f"Stripe refund failed: {e}")
            return {
                'success': False,
                'error': str(e),
            }
    
    def create_customer(self, email: str, name: str, metadata: Dict = None) -> Dict:
        """Create a Stripe customer for recurring payments"""
        try:
            customer = stripe.Customer.create(
                email=email,
                name=name,
                metadata=metadata or {},
            )
            
            return {
                'success': True,
                'customer_id': customer.id,
            }
        except stripe.error.StripeError as e:
            logger.error(f"Stripe customer creation failed: {e}")
            return {
                'success': False,
                'error': str(e),
            }


def get_payment_processor(method: str) -> PaymentProcessor:
    if not method:
        raise ValueError(f"Unsupported payment method: {method}")

    m = method.lower()
    if m in ['card', 'credit_card', 'stripe']:
        return StripePaymentProcessor()
    else:
        raise ValueError(f"Unsupported payment method: {method}")


def process_payment(order, payment_method: str) -> Dict:
    # Cash on delivery doesn't need processing
    if payment_method == 'COD':
        return {
            'success': True,
            'payment_method': 'COD',
            'message': 'Order will be paid on delivery',
        }
    
    # Get appropriate processor
    try:
        processor = get_payment_processor(payment_method)
    except ValueError as e:
        return {
            'success': False,
            'error': str(e),
        }
    
    # Create payment intent
    metadata = {
        'order_number': order.order_number,
        'customer_email': order.user.email if order.user else order.shipping_email,
        'customer_name': order.shipping_name,
    }
    
    # Use the order's stored total_price field
    amount = getattr(order, 'total_price', None)
    result = processor.create_payment_intent(
        amount=amount,
        currency='usd',
        metadata=metadata,
    )
    
    return result


def confirm_payment_for_order(order, payment_intent_id: str) -> Dict:
    """Confirm payment and reduce stock after successful payment"""
    processor = get_payment_processor(order.payment_method)
    result = processor.confirm_payment(payment_intent_id)
    
    if result.get('success'):
        # Update order (normalize to lowercase to match DB choices)
        order.payment_status = 'paid'
        order.payment_transaction_id = payment_intent_id
        order.save()
        
        # Reduce stock only after successful payment
        order.mark_payment_successful()
    
    return result


def process_refund(order, amount: Optional[Decimal] = None) -> Dict:
    """
    Process order refund (Production Ready)
    
    Args:
        order: Order object to refund
        amount: Refund amount (None for full refund)
    
    Returns:
        Dict with success status and refund details
    
    Handles:
        - Payment gateway interaction
        - Order status updates
        - Refund metadata recording
    """
    import logging
    logger = logging.getLogger(__name__)
    
    # Check if order has Stripe transaction ID
    # If no transaction ID, this is likely a manual/test order
    if not order.payment_transaction_id:
        logger.warning(
            f"Order {order.order_number} has no transaction ID. "
            f"Processing as manual refund (no Stripe transaction)."
        )
        # For orders without Stripe payment (manual/test orders),
        # just update the order status without calling Stripe
        order.status = 'refunded'
        order.refunded_at = timezone.now()
        order.payment_status = 'refunded'
        order.save()
        
        return {
            'success': True,
            'refund_id': f'MANUAL-{order.order_number}',
            'amount': float(amount) if amount else float(order.total_price),
            'method': 'manual',
            'message': 'Order marked as refunded (no Stripe transaction to process)'
        }
    
    # Validate order isn't already refunded
    if order.status == 'refunded':
        return {
            'success': False,
            'error': 'Order has already been refunded',
        }
    
    # Validate amount if partial refund
    if amount is not None:
        if amount <= 0:
            return {
                'success': False,
                'error': 'Refund amount must be greater than zero',
            }
        if amount > Decimal(str(order.total_price)):
            return {
                'success': False,
                'error': f'Refund amount (${amount}) cannot exceed order total (${order.total_price})',
            }
    
    logger.info(
        f"Processing refund for order {order.order_number} - "
        f"Amount: {amount or 'FULL'} - Payment method: {order.payment_method}"
    )
    
    # Get payment processor and process refund
    processor = get_payment_processor(order.payment_method)
    result = processor.refund_payment(order.payment_transaction_id, amount)
    
    if result.get('success'):
        # Update order status and record refund metadata
        logger.info(f"Refund successful for order {order.order_number}")
        
        order.status = 'refunded'
        order.refunded_at = timezone.now()
        
        # Record refund amount
        refund_amt = result.get('amount')
        if refund_amt is not None:
            try:
                order.refund_amount = Decimal(str(refund_amt))
            except (ValueError, TypeError) as e:
                logger.warning(f"Failed to set refund amount: {e}")
        
        order.save()
        
        logger.info(
            f"Order {order.order_number} updated - Status: refunded, "
            f"Refund amount: ${order.refund_amount}"
        )
    else:
        logger.error(
            f"Refund failed for order {order.order_number}: {result.get('error')}"
        )
    
    return result
