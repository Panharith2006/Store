"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { useAuth } from "@/contexts/auth-context"
import { useToast } from "@/hooks/use-toast"
import { 
  ArrowLeft, Loader2, Package, User, CreditCard, 
  Calendar, FileText, RefreshCw, DollarSign 
} from "lucide-react"
import Image from "next/image"

interface OrderItem {
  id: number
  product_id: string
  product_name: string
  product_image?: string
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
  user: {
    id: number
    username: string
    email: string
  }
  // Shipping / contact fields
  shipping_name?: string
  shipping_email?: string
  shipping_phone?: string
  shipping_address_line1?: string
  shipping_address_line2?: string
  shipping_city?: string
  shipping_state?: string
  shipping_postal_code?: string
  shipping_country?: string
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
  admin_notes?: string
  items: OrderItem[]
  total_items: number
  created_at: string
  paid_at?: string
  shipped_at?: string
  delivered_at?: string
  refunded_at?: string | null
  refund_amount?: string | number
}

interface AdminOrderDetailsProps {
  orderId: string
}

export function AdminOrderDetails({ orderId }: AdminOrderDetailsProps) {
  const router = useRouter()
  const { token } = useAuth()
  const { toast } = useToast()
  const [order, setOrder] = useState<Order | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [adminNotes, setAdminNotes] = useState("")
  const [newStatus, setNewStatus] = useState("")
  const [newPaymentStatus, setNewPaymentStatus] = useState("")

  const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000/api"

  useEffect(() => {
    fetchOrderDetails()
  }, [orderId, token])

  const fetchOrderDetails = async () => {
    if (!token) return

    setIsLoading(true)
    try {
      const res = await fetch(`${API_BASE}/orders/orders/${orderId}/`, {
        headers: {
          Authorization: `Token ${token}`,
        },
        cache: "no-store",
      })

      if (res.ok) {
        const data = await res.json()
        setOrder(data)
        setAdminNotes(data.admin_notes || "")
        setNewStatus(data.status)
        setNewPaymentStatus(data.payment_status)
      } else {
        toast({
          title: "Error",
          description: "Failed to fetch order details",
          variant: "destructive",
        })
      }
    } catch (error) {
      console.error("Failed to fetch order:", error)
      toast({
        title: "Error",
        description: "Network error while fetching order",
        variant: "destructive",
      })
    } finally {
      setIsLoading(false)
    }
  }

  const updateOrderStatus = async () => {
    if (!token || !order) return

    setIsSaving(true)
    try {
      const res = await fetch(`${API_BASE}/orders/orders/${orderId}/`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Token ${token}`,
        },
        body: JSON.stringify({ status: newStatus }),
      })

      if (res.ok) {
        toast({
          title: "Success",
          description: "Order status updated successfully",
        })
        fetchOrderDetails()
      } else {
        toast({
          title: "Error",
          description: "Failed to update order status",
          variant: "destructive",
        })
      }
    } catch (error) {
      console.error("Failed to update order:", error)
      toast({
        title: "Error",
        description: "Network error",
        variant: "destructive",
      })
    } finally {
      setIsSaving(false)
    }
  }

  const updatePaymentStatus = async () => {
    if (!token || !order) return

    setIsSaving(true)
    try {
      const res = await fetch(`${API_BASE}/orders/orders/${orderId}/`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Token ${token}`,
        },
        body: JSON.stringify({ payment_status: newPaymentStatus }),
      })

      if (res.ok) {
        toast({
          title: "Success",
          description: "Payment status updated successfully",
        })
        fetchOrderDetails()
      } else {
        toast({
          title: "Error",
          description: "Failed to update payment status",
          variant: "destructive",
        })
      }
    } catch (error) {
      console.error("Failed to update payment:", error)
      toast({
        title: "Error",
        description: "Network error",
        variant: "destructive",
      })
    } finally {
      setIsSaving(false)
    }
  }

  const updateAdminNotes = async () => {
    if (!token) return

    setIsSaving(true)
    try {
      const res = await fetch(`${API_BASE}/orders/orders/${orderId}/update-admin-notes/`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Token ${token}`,
        },
        body: JSON.stringify({ admin_notes: adminNotes }),
      })

      if (res.ok) {
        toast({
          title: "Success",
          description: "Admin notes updated successfully",
        })
        fetchOrderDetails()
      } else {
        toast({
          title: "Error",
          description: "Failed to update admin notes",
          variant: "destructive",
        })
      }
    } catch (error) {
      console.error("Failed to update notes:", error)
      toast({
        title: "Error",
        description: "Network error",
        variant: "destructive",
      })
    } finally {
      setIsSaving(false)
    }
  }

  const processRefund = async () => {
    if (!token) {
      toast({
        title: "Error",
        description: "Authentication required",
        variant: "destructive",
      })
      return
    }

    setIsSaving(true)
    try {
      const res = await fetch(`${API_BASE}/orders/orders/${orderId}/refund/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Token ${token}`,
        },
        body: JSON.stringify({}), // Full refund
      })

      const data = await res.json()

      if (res.ok) {
        const isManualRefund = data.refund?.method === 'manual'
        const refundAmount = data.refund?.amount || order.total_price
        
        toast({
          title: "Refund Processed",
          description: isManualRefund 
            ? `Order marked as refunded ($${refundAmount}). No Stripe transaction to process.`
            : `Successfully refunded $${refundAmount} via Stripe`,
        })
        fetchOrderDetails()
      } else if (res.status === 403) {
        toast({
          title: "Permission Denied",
          description: "Only administrators can process refunds",
          variant: "destructive",
        })
      } else {
        toast({
          title: "Refund Failed",
          description: data.error || "Failed to process refund. Please try again.",
          variant: "destructive",
        })
      }
    } catch (error) {
      console.error("Failed to process refund:", error)
      toast({
        title: "Network Error",
        description: "Unable to connect to server. Please check your connection.",
        variant: "destructive",
      })
    } finally {
      setIsSaving(false)
    }
  }

  const getStatusColor = (status: string) => {
    const colors: Record<string, string> = {
      pending: "bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200",
      processing: "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200",
      shipped: "bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200",
      delivered: "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200",
      cancelled: "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200",
      paid: "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200",
      failed: "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200",
    }
    return colors[status.toLowerCase()] || "bg-gray-100 text-gray-800"
  }

  const formatPrice = (price: string | number) => {
    return `$${parseFloat(String(price)).toFixed(2)}`
  }

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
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

  if (!order) {
    return (
      <div className="container mx-auto px-4 py-8">
        <Card>
          <CardHeader>
            <CardTitle className="text-red-600">Order Not Found</CardTitle>
          </CardHeader>
          <CardContent>
            <Button onClick={() => router.push("/admin/orders")} variant="outline">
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
          onClick={() => router.push("/admin/orders")}
          className="mb-4"
        >
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back to Orders
        </Button>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold">Order Management</h1>
            <p className="text-muted-foreground mt-1">
              Order #{order.order_number}
            </p>
          </div>
          <div className="flex gap-2">
            <Button onClick={fetchOrderDetails} variant="outline" size="sm">
              <RefreshCw className="mr-2 h-4 w-4" />
              Refresh
            </Button>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={
                    order.payment_status !== "paid" || 
                    order.status === "refunded" || 
                    isSaving
                  }
                >
                  <DollarSign className="mr-2 h-4 w-4" />
                  {order.status === "refunded" ? "Already Refunded" : "Process Refund"}
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>⚠️ Process Full Refund?</AlertDialogTitle>
                  <AlertDialogDescription asChild>
                    <div className="space-y-2">
                      <div className="font-semibold text-destructive">
                        This will process a full refund of {formatPrice(order.total_price)} to the customer
                        {order.payment_transaction_id ? ' via Stripe' : ''}.
                      </div>
                      {order.payment_transaction_id ? (
                        <>
                          <div className="text-sm">• This action is permanent and cannot be undone</div>
                          <div className="text-sm">• The customer will receive the refund in 5-10 business days</div>
                          <div className="text-sm">• Order status will be changed to "Refunded"</div>
                        </>
                      ) : (
                        <>
                          <div className="text-sm">• Order will be marked as refunded in the system</div>
                          <div className="text-sm">• You must process the actual refund separately</div>
                        </>
                      )}
                    </div>
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={processRefund} disabled={isSaving}>
                    {isSaving ? "Processing..." : "Confirm Refund"}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        {/* Main Content */}
        <div className="md:col-span-2 space-y-4">
          {/* Customer Information */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <User className="h-5 w-5" />
                Customer Information
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <Label className="text-muted-foreground">Full Name</Label>
                      <p className="font-medium">{order.shipping_name || order.user.username}</p>
                    </div>
                    <div>
                      <Label className="text-muted-foreground">Email</Label>
                      <p className="font-medium">{order.shipping_email || order.user.email}</p>
                    </div>
                    <div>
                      <Label className="text-muted-foreground">Phone</Label>
                      <p className="font-medium">{order.shipping_phone || "-"}</p>
                    </div>
                    <div>
                      {/* <Label className="text-muted-foreground">Customer ID</Label>
                      <p className="font-medium">#{order.user.id}</p> */}
                    </div>
                    <div className="sm:col-span-2">
                      <Label className="text-muted-foreground">Shipping Address</Label>
                      <p className="font-medium">
                        {(
                          order.shipping_address_line1 ||
                          order.shipping_address_line2 ||
                          order.shipping_city
                        ) ? (
                          <>
                            {order.shipping_address_line1}
                            {order.shipping_address_line2 ? ", " + order.shipping_address_line2 : ""}
                            {order.shipping_city ? ", " + order.shipping_city : ""}

                            {order.shipping_country ? ", " + order.shipping_country : ""}
                          </>
                        ) : (
                          "-"
                        )}
                      </p>
                    </div>
                  </div>
            </CardContent>
          </Card>

          {/* Order Items */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Package className="h-5 w-5" />
                Order Items ({order.total_items} {order.total_items === 1 ? "item" : "items"})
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
                          {[item.variant_storage, item.variant_color]
                            .filter(Boolean)
                            .join(" • ")}
                        </p>
                      )}
                      {item.variant_sku && (
                        <p className="text-xs text-muted-foreground">
                          SKU: {item.variant_sku}
                        </p>
                      )}
                      <div className="mt-2 flex items-center gap-4">
                        <span className="text-sm">
                          Qty: <span className="font-semibold">{item.quantity}</span>
                        </span>
                        <span className="text-sm">
                          Price:{" "}
                          <span className="font-semibold">
                            {formatPrice(item.unit_price)}
                          </span>
                        </span>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="font-bold text-lg">{formatPrice(item.subtotal)}</p>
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

          {/* Admin Notes */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileText className="h-5 w-5" />
                Admin Notes (Internal)
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <Textarea
                value={adminNotes}
                onChange={(e) => setAdminNotes(e.target.value)}
                placeholder="Add internal notes about this order..."
                rows={4}
              />
              <Button onClick={updateAdminNotes} disabled={isSaving}>
                {isSaving ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Saving...
                  </>
                ) : (
                  "Save Notes"
                )}
              </Button>
            </CardContent>
          </Card>
        </div>

        {/* Sidebar */}
        <div className="space-y-4">
          {/* Status Management */}
          <Card>
            <CardHeader>
              <CardTitle>Status Management</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label>Order Status</Label>
                <Select value={newStatus} onValueChange={setNewStatus}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pending">Pending</SelectItem>
                    <SelectItem value="processing">Processing</SelectItem>
                    <SelectItem value="shipped">Shipped</SelectItem>
                    <SelectItem value="delivered">Delivered</SelectItem>
                    <SelectItem value="cancelled">Cancelled</SelectItem>
                  </SelectContent>
                </Select>
                {newStatus !== order.status && (
                  <Button
                    onClick={updateOrderStatus}
                    disabled={isSaving}
                    className="w-full"
                    size="sm"
                  >
                    Update Status
                  </Button>
                )}
              </div>

              <Separator />

              <div className="space-y-2">
                <Label>Payment Status</Label>
                <Select
                  value={newPaymentStatus}
                  onValueChange={setNewPaymentStatus}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pending">Pending</SelectItem>
                    <SelectItem value="paid">Paid</SelectItem>
                    <SelectItem value="failed">Failed</SelectItem>
                  </SelectContent>
                </Select>
                {newPaymentStatus !== order.payment_status && (
                  <Button
                    onClick={updatePaymentStatus}
                    disabled={isSaving}
                    className="w-full"
                    size="sm"
                  >
                    Update Payment
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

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

              {/* Tax removed from display per new billing rules */}

              {/* Shipping removed - not charged */}

              <Separator />

              <div className="flex justify-between font-bold text-lg">
                <span>Total:</span>
                <span>{formatPrice(parseFloat(String(order.subtotal || 0)) - parseFloat(String(order.discount || 0)))}</span>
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
              <div className="pt-2">
                <Badge className={getStatusColor(order.payment_status)}>
                  {order.payment_status.toUpperCase()}
                </Badge>
              </div>
            </CardContent>
          </Card>

          {/* Timeline */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Calendar className="h-5 w-5" />
                Order Timeline
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Placed:</span>
                  <span className="font-medium text-right text-xs">
                    {formatDate(order.created_at)}
                  </span>
                </div>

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
