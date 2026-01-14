"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { useOrders } from "@/hooks/use-orders"
import { useAuth } from "@/contexts/auth-context"
import { Loader2, Package, Calendar, CreditCard, Eye, ArrowLeft } from "lucide-react"

export function OrdersPage() {
  const router = useRouter()
  const { orders, isLoading, fetchOrders } = useOrders()
  const { token } = useAuth()

  useEffect(() => {
    if (token) fetchOrders(token)
  }, [token])

  const getStatusColor = (status: string) => {
    const colors: Record<string, string> = {
      pending: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200',
      processing: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200',
      shipped: 'bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200',
      delivered: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200',
      paid: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200',
      failed: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200',
    }
    return colors[status?.toLowerCase()] || 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200'
  }

  const formatPrice = (price: number | string) => {
    return `$${parseFloat(String(price || 0)).toFixed(2)}`
  }

  const totalExcludingShipping = (order: any) => {
    const subtotal = parseFloat(String(order.subtotal || 0)) || 0
    const discount = parseFloat(String(order.discount || 0)) || 0
    return subtotal - discount
  }

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    })
  }

  if (isLoading) {
    return (
      <div className="container mx-auto px-4 py-8">
        <div className="flex items-center justify-center min-h-[240px]">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <span className="ml-3">Loading orders...</span>
        </div>
      </div>
    )
  }

  if (!orders || orders.length === 0) {
    return (
      <div className="container mx-auto px-4 py-8">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Package className="h-6 w-6" />
              No Orders Yet
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground mb-6">
              You haven't placed any orders yet. Start shopping to see your orders here!
            </p>
            <Button onClick={() => router.push('/products')}>
              Browse Products
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="container mx-auto px-4 py-8">
      <div className="mb-6">
        <Button variant="ghost" onClick={() => router.push('/profile')} className="mb-3">
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back to Profile
        </Button>
        <h1 className="text-3xl font-bold mb-2">My Orders</h1>
        <p className="text-muted-foreground">
          View and track all your orders
        </p>
      </div>

      <div className="space-y-4">
        {orders.map((order: any) => (
          <Card key={order.id} className="hover:shadow-md transition-shadow">
            <CardContent className="p-6">
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                {/* Order Info */}
                <div className="flex-1 space-y-2">
                  <div className="flex items-center gap-3 flex-wrap">
                    <h3 className="font-semibold text-lg">
                      Order #{order.order_number || order.id}
                    </h3>
                    {/* Show customer name/email for admin views */}
                    {(order.user_name || order.shipping_name) && (
                      <div className="ml-3 text-sm text-muted-foreground">
                        {order.user_name ? (
                          <span>{order.user_name}{order.user_email ? ` • ${order.user_email}` : ''}</span>
                        ) : (
                          <span>{order.shipping_name}{order.shipping_email ? ` • ${order.shipping_email}` : ''}</span>
                        )}
                      </div>
                    )}
                    <div className="flex gap-2">
                      <Badge className={getStatusColor(order.status)}>
                        {order.status_display || order.status || 'Pending'}
                      </Badge>
                      {order.payment_status && (
                        <Badge className={getStatusColor(order.payment_status)}>
                          {order.payment_status_display || order.payment_status}
                        </Badge>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-2 text-sm text-muted-foreground">
                    <div className="flex items-center gap-2">
                      <Calendar className="h-4 w-4" />
                      <span>{formatDate(order.created_at)}</span>
                    </div>
                    
                    {order.payment_method && (
                      <div className="flex items-center gap-2">
                        <CreditCard className="h-4 w-4" />
                        <span className="capitalize">{order.payment_method}</span>
                      </div>
                    )}
                    
                    {order.total_items && (
                      <div className="flex items-center gap-2">
                        <Package className="h-4 w-4" />
                        <span>
                          {order.total_items} {order.total_items === 1 ? 'item' : 'items'}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Price and Actions */}
                <div className="flex items-center gap-4 lg:flex-col lg:items-end">
                  <div className="text-right">
                    <p className="text-sm text-muted-foreground">Total </p>
                    <p className="text-2xl font-bold">
                      {formatPrice(totalExcludingShipping(order))}
                    </p>
                  </div>
                  
                  <Button 
                    variant="outline" 
                    onClick={() => router.push(`/orders/${order.id}`)}
                    className="whitespace-nowrap"
                  >
                    <Eye className="mr-2 h-4 w-4" />
                    View Details
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Summary Stats */}
      {orders.length > 0 && (
        <Card className="mt-8">
          <CardHeader>
            <CardTitle>Order Statistics</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4 text-center">
              <div>
                <p className="text-2xl font-bold">{orders.length}</p>
                <p className="text-sm text-muted-foreground">Total Orders</p>
              </div>
              <div>
                <p className="text-2xl font-bold">
                  {orders.filter((o: any) => o.status === 'delivered').length}
                </p>
                <p className="text-sm text-muted-foreground">Delivered</p>
              </div>
              <div>
                <p className="text-2xl font-bold">
                  {orders.filter((o: any) => o.status === 'pending' || o.status === 'processing').length}
                </p>
                <p className="text-sm text-muted-foreground">In Progress</p>
              </div>
              {/* Total Spent removed as it's redundant in the detail view */}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
