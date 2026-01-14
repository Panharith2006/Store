# Manual Refund Support

## Overview
Added support for processing refunds on orders that don't have Stripe payment transactions (manual/test orders).

## Problem
Orders created without completing the Stripe checkout flow (e.g., manual test orders) don't have a `payment_transaction_id`. Previously, attempting to refund these orders would fail with:
```
No transaction ID found for this order. Cannot process refund.
```

## Solution

### Backend Changes

#### `orders/payment.py` - `process_refund()`
- **Before**: Returned error if no `payment_transaction_id` exists
- **After**: Automatically detects manual/test orders and processes them differently:
  - Skips Stripe API call
  - Updates order status to 'refunded'
  - Sets `refunded_at` timestamp
  - Updates `payment_status` to 'refunded'
  - Returns success with `method: 'manual'` flag

```python
if not order.payment_transaction_id:
    # Manual refund - no Stripe transaction
    order.status = 'refunded'
    order.refunded_at = timezone.now()
    order.payment_status = 'refunded'
    order.save()
    return {
        'success': True,
        'method': 'manual',
        'amount': float(amount or order.total_price),
        'refund_id': f'MANUAL-{order.order_number}',
        'message': 'Order marked as refunded (no Stripe transaction)'
    }
```

#### `orders/views.py` - `refund()` endpoint
- **Relaxed validation**: Now allows refunds on orders with `payment_status` of 'pending' OR 'paid'
- **Transaction ID check**: Allows refund if transaction ID exists, even if payment status isn't 'paid'
- This handles edge cases where payment completed but status wasn't updated

### Frontend Changes

#### `components/admin/admin-order-details.tsx`
1. **Toast Message**: Differentiates between Stripe and manual refunds
   ```tsx
   const isManualRefund = data.refund?.method === 'manual'
   description: isManualRefund 
     ? `Order marked as refunded. No Stripe transaction to process.`
     : `Successfully refunded via Stripe`
   ```

2. **Confirmation Dialog**: Shows different messages based on transaction ID presence
   - **With Stripe transaction**: Shows standard refund workflow (5-10 business days)
   - **Without transaction**: Shows manual refund warning (admin must handle refund separately)

## Use Cases

### 1. Test Orders (No Payment)
- Order created for testing without actual payment
- Admin can mark as refunded for cleanup
- No Stripe API call made

### 2. Manual Orders
- Orders created manually in admin panel
- Payment handled outside the system
- Refund tracked in system only

### 3. Failed Checkout Recovery
- Order created but Stripe session failed
- Transaction ID never saved
- Admin can clean up order status

## Security
- **Admin-only**: Refund endpoint still requires admin authentication
- **Audit logging**: All refund attempts logged regardless of type
- **Validation**: Still validates order isn't already refunded
- **Amount check**: Still validates refund amount doesn't exceed total

## Testing

### Manual Refund Test
1. Create order without going through Stripe checkout
2. Verify order has no `payment_transaction_id`
3. Login as admin
4. Navigate to order details
5. Click "Process Refund"
6. Confirm in dialog (should show manual refund warning)
7. Verify:
   - Order status changed to 'refunded'
   - Success message indicates manual refund
   - Backend logs show "Processing as manual refund"

### Stripe Refund Test
1. Complete normal checkout with Stripe
2. Verify order has `payment_transaction_id`
3. Process refund
4. Verify:
   - Stripe API called
   - Actual refund created in Stripe
   - Success message indicates Stripe refund

## Backwards Compatibility
✅ Existing Stripe refund flow unchanged
✅ No breaking changes to API responses
✅ Admin interface handles both cases automatically
