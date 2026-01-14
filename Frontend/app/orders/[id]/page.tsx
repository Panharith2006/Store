import { OrderDetailsPage } from "@/components/orders/order-details-page"
import { ShopHeader } from "@/components/shop/shop-header"
import { cookies } from 'next/headers'

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://127.0.0.1:8000/api'

async function fetchOrder(id: string) {
  const cookieStore = await cookies()
  const token = cookieStore.get('auth_token')?.value

  if (!token) {
    // No token available on server, component will fetch client-side
    return null
  }

  try {
    const res = await fetch(`${API_BASE}/orders/orders/${id}/`, {
      headers: {
        'Authorization': `Token ${token}`
      },
      // ensure we always fetch fresh on the server
      cache: 'no-store',
    })

    if (!res.ok) {
      console.error(`Failed to fetch order ${id}, status: ${res.status}`)
      return null
    }
    const o = await res.json()

    // Normalize to frontend Order shape expected by OrderDetailsPage
    const normalized = {
      id: o.id,
      order_number: o.order_number || String(o.id),
      status: o.status || 'pending',
      payment_status: o.payment_status || 'pending',
      payment_method: o.payment_method || '',
      payment_transaction_id: o.payment_transaction_id || '',
      subtotal: o.subtotal ? Number(o.subtotal) : 0,
      discount: o.discount ? Number(o.discount) : 0,
      tax: 0,
      shipping_cost: o.shipping_cost ? Number(o.shipping_cost) : 0,
      total_price: o.total_price ? Number(o.total_price) : 0,
      customer_notes: o.customer_notes || '',
      items: (o.items || []).map((it: any) => ({
        id: it.id,
        product_id: it.product_id || it.product || '',
        product_name: it.product_name || (it.product && it.product.name) || '',
        product_image: it.product_image || null,
        variant: it.variant,
        variant_storage: it.variant_storage || '',
        variant_color: it.variant_color || '',
        variant_sku: it.variant_sku || '',
        unit_price: it.unit_price ? Number(it.unit_price) : Number(it.price || 0),
        quantity: Number(it.quantity || 0),
        subtotal: it.subtotal ? Number(it.subtotal) : (Number(it.unit_price || it.price || 0) * Number(it.quantity || 0)),
        created_at: it.created_at,
      })),
        total_items: o.total_items ? Number(o.total_items) : ((o.items || []).reduce((acc: number, it: any) => acc + Number(it.quantity || 0), 0)),
        refunded_at: o.refunded_at || null,
        refund_amount: o.refund_amount ? Number(o.refund_amount) : 0,
      created_at: o.created_at,
      paid_at: o.paid_at || null,
      shipped_at: o.shipped_at || null,
      delivered_at: o.delivered_at || null,
    }

    return normalized
  } catch (e) {
    console.error("Error fetching or normalizing order:", e)
    return null
  }
}

export default async function OrderDetails({ params }: { params: { id: string } }) {
  const serverOrder = await fetchOrder(params.id)

  return (
    <div className="min-h-screen bg-background">
      <ShopHeader />
      <OrderDetailsPage orderId={params.id} initialOrder={serverOrder} />
    </div>
  )
}
