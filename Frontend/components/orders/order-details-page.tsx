"use client"

import { useEffect, useState } from "react"
import { useAuth } from "@/contexts/auth-context"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Loader2, Package, ArrowLeft, MapPin, CreditCard, Calendar } from "lucide-react"
import apiClient from "@/lib/api-client"
import { useRouter } from "next/navigation"
import Image from "next/image"

interface OrderItem {
  id: number
  product_id: string
  product_name: string
  product_image?: string
  variant: string
  variant_storage?: string
  variant_color?: string
  variant_sku?: string
  unit_price: string | number
  quantity: number
  subtotal: string | number
}

interface Order {
  id: number | string
  order_number: string
  status: string
  payment_status: string
  payment_method: string
  payment_transaction_id?: string
  subtotal: string | number
  discount: string | number
  tax: string | number
  shipping_cost: string | number
  total_price: string | number
  customer_notes?: string
  items: OrderItem[]
  total_items: number
  created_at: string
  paid_at?: string
  shipped_at?: string
  delivered_at?: string
  refunded_at?: string | null
  refund_amount?: string | number
}

interface OrderDetailsPageProps {
  orderId: string
  initialOrder?: any
}

export function OrderDetailsPage({ orderId, initialOrder }: OrderDetailsPageProps) {
  const router = useRouter()
  const { token } = useAuth()
  const [order, setOrder] = useState<Order | null>(initialOrder)
  const [isLoading, setIsLoading] = useState(!initialOrder)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!initialOrder && token) {
      fetchOrderDetails()
    }
  }, [orderId, token, initialOrder])

  const fetchOrderDetails = async () => {
    setIsLoading(true)
    setError(null)
    try {
      const response = await apiClient.getOrder(orderId)
      if (response.error) {
        setError(response.error)
      } else {
        setOrder(response.data as Order)
      }
    } catch (err: any) {
      setError(err.message || 'Failed to fetch order details')
    } finally {
      setIsLoading(false)
    }
  }

  const getStatusColor = (status?: string | null) => {
    const colors: Record<string, string> = {
      pending: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200',
      processing: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200',
      shipped: 'bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200',
      delivered: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200',
      paid: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200',
      failed: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200',
    }
    const s = (status || '').toString().toLowerCase()
    if (!s) return 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200'
    return colors[s] || 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200'
  }

  const formatPrice = (price: string | number | null | undefined) => {
    const n = Number(price ?? 0)
    if (!Number.isFinite(n)) return '$0.00'
    return `$${n.toFixed(2)}`
  }

  const totalExcludingShipping = (o: any) => {
    const subtotal = Number(o.subtotal || 0)
    const discount = Number(o.discount || 0)
    return subtotal - discount
  }

  const formatDate = (dateString?: string | null) => {
    if (!dateString) return ''
    const d = new Date(dateString)
    if (Number.isNaN(d.getTime())) return ''
    return d.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    })
  }

  if (isLoading) {
    return (
      <div className="container mx-auto px-4 py-8">
        <div className="flex items-center justify-center min-h-[400px]">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <span className="ml-3 text-lg">Loading order details...</span>
        </div>
      </div>
    )
  }

  if (error || !order) {
    return (
      <div className="container mx-auto px-4 py-8">
        <Card>
          <CardHeader>
            <CardTitle className="text-red-600">Error Loading Order</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground mb-4">
              {error || 'Order not found'}
            </p>
            <Button onClick={() => router.push('/orders')} variant="outline">
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back to Orders
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="container mx-auto px-4 py-8">
      {/* Header */}
      <div className="mb-6">
        <Button 
          variant="ghost" 
          onClick={() => router.push('/orders')}
          className="mb-4"
        >
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back to Orders
        </Button>
        
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold">Order Details</h1>
            <p className="text-muted-foreground mt-1">
              Order #{order.order_number}
            </p>
          </div>
          <div className="flex gap-2">
            <Badge className={getStatusColor(order.status)}>
              {order.status ? order.status.charAt(0).toUpperCase() + order.status.slice(1) : 'Unknown'}
            </Badge>
            <Badge className={getStatusColor(order.payment_status)}>
              {order.payment_status ? order.payment_status.charAt(0).toUpperCase() + order.payment_status.slice(1) : 'Unknown'}
            </Badge>
          </div>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        {/* Order Items */}
        <div className="md:col-span-2 space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Package className="h-5 w-5" />
                Order Items ({order.total_items ?? 0} {(order.total_items ?? 0) === 1 ? 'item' : 'items'})
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {order.items.map((item) => (
                  <div key={item.id} className="flex gap-4 p-4 border rounded-lg">
                    {item.product_image && (
                      <div className="relative w-20 h-20 flex-shrink-0 bg-gray-100 rounded-md overflow-hidden">
                        <Image
                          src={item.product_image}
                          alt={item.product_name}
                          fill
                          className="object-cover"
                        />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <h3 className="font-semibold text-lg truncate">
                        {item.product_name}
                      </h3>
                      {(item.variant_storage || item.variant_color) && (
                        <p className="text-sm text-muted-foreground">
                          {[item.variant_storage, item.variant_color].filter(Boolean).join(' • ')}
                        </p>
                      )}
                      {item.variant_sku && (
                        <p className="text-xs text-muted-foreground">
                          SKU: {item.variant_sku}
                        </p>
                      )}
                      <div className="mt-2 flex items-center gap-4">
                        <span className="text-sm">
                          Quantity: <span className="font-semibold">{item.quantity ?? 0}</span>
                        </span>
                        <span className="text-sm">
                          Price: <span className="font-semibold">{formatPrice(item.unit_price)}</span>
                        </span>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="font-bold text-lg">
                        {formatPrice(item.subtotal)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Customer Notes */}
          {order.customer_notes && (
            <Card>
              <CardHeader>
                <CardTitle>Customer Notes</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground">{order.customer_notes}</p>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Order Summary Sidebar */}
        <div className="space-y-4">
          {/* Order Summary */}
          <Card>
            <CardHeader>
              <CardTitle>Order Summary</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Subtotal:</span>
                <span>{formatPrice(order.subtotal)}</span>
              </div>
              
              {parseFloat(String(order.discount)) > 0 && (
                <div className="flex justify-between text-sm text-green-600">
                  <span>Discount:</span>
                  <span>-{formatPrice(order.discount)}</span>
                </div>
              )}
              
                {/* Tax removed per request - kept here for reference
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Tax:</span>
                  <span>{formatPrice(order.tax)}</span>
                </div>
                */}
              
                {/* Shipping removed - not charged */}
              
              <Separator />
              
              <div className="flex justify-between font-bold text-lg">
                <span>Total:</span>
                <span>{formatPrice(totalExcludingShipping(order))}</span>
              </div>
              {order.refunded_at && (
                <div className="flex justify-between text-sm text-red-600">
                  <span>Refunded:</span>
                  <span>{formatPrice(Number(order.refund_amount || 0))} • {formatDate(order.refunded_at)}</span>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Payment Info */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CreditCard className="h-5 w-5" />
                Payment Information
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Method:</span>
                <span className="font-medium capitalize">{order.payment_method}</span>
              </div>
              {order.payment_transaction_id && (
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Transaction ID:</span>
                  <span className="font-mono text-xs truncate max-w-[150px]">
                    {order.payment_transaction_id}
                  </span>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Order Timeline */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Calendar className="h-5 w-5" />
                Order Timeline
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
                <div className="space-y-2 text-sm">
                {/* <div className="flex justify-between">
                  <span className="text-muted-foreground">Placed:</span>
                  <span className="font-medium text-right text-xs">
                    {formatDate(order.created_at)}
                  </span>
                </div> */}
                
                {order.paid_at && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Paid:</span>
                    <span className="font-medium text-right text-xs">
                      {formatDate(order.paid_at)}
                    </span>
                  </div>
                )}
                
                {order.shipped_at && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Shipped:</span>
                    <span className="font-medium text-right text-xs">
                      {formatDate(order.shipped_at)}
                    </span>
                  </div>
                )}
                
                {order.delivered_at && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Delivered:</span>
                    <span className="font-medium text-right text-xs">
                      {formatDate(order.delivered_at)}
                    </span>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
