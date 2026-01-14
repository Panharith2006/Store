"use client"

import { useState, useEffect } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { useCart } from "@/hooks/use-cart"
import { useAuth } from "@/contexts/auth-context"
import { useToast } from "@/hooks/use-toast"
import { TrendingUp, TrendingDown, Lock, CreditCard, Loader2 } from "lucide-react"
import apiClient from "@/lib/api-client"


export function CheckoutPage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { backendCart, isLoading: isCartLoading, fetchCart } = useCart()
  const { token: authToken, user } = useAuth()
  const { toast } = useToast()
  
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [promotionDiscount, setPromotionDiscount] = useState<number>(0)
  const promotionId = searchParams.get('promotion_id')
  const [shippingInfo, setShippingInfo] = useState({
    shipping_name: user?.username || '',
    shipping_email: user?.email || '',
    shipping_phone: '',
    shipping_address_line1: '',
    shipping_address_line2: '',
    shipping_city: '',
    shipping_state: '',
    shipping_postal_code: '',
    shipping_country: 'US',
    customer_notes: ''
  })

  // Fetch cart on mount
  useEffect(() => {
    if (authToken) {
      fetchCart(authToken)
    }
  }, [authToken])

  // Fetch promotion discount if promotion_id provided
  useEffect(() => {
    const fetchDiscount = async () => {
      if (promotionId && authToken) {
        try {
          const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000/api"
          const response = await fetch(`${API_BASE}/cart/calculate-discount/`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Token ${authToken}`
            },
            body: JSON.stringify({ promotion_id: parseInt(promotionId) })
          })

          // Guard against HTML responses (e.g. auth redirect or 404) which would
          // cause `response.json()` to throw with "Unexpected token '<'"
          if (!response.ok) {
            const txt = await response.text().catch(() => '')
            console.error('Failed to fetch promotion discount', response.status, txt)
            return
          }

          const data = await response.json()
          if (data.discount) {
            setPromotionDiscount(parseFloat(data.discount))
          }
        } catch (error) {
          console.error('Failed to fetch promotion discount:', error)
        }
      }
    }
    fetchDiscount()
  }, [promotionId, authToken])

  // Update shipping info when user loads
  useEffect(() => {
    if (user) {
      setShippingInfo(prev => ({
        ...prev,
        shipping_name: user.username || prev.shipping_name,
        shipping_email: user.email || prev.shipping_email,
      }))
    }
  }, [user])

  // Calculate totals from locked prices
  const calculateTotals = () => {
    if (!backendCart || !backendCart.items) {
      return { subtotal: 0, shipping: 0, total: 0 }
    }

    const subtotal = backendCart.items.reduce((sum, item) => {
      const price = typeof item.locked_price === 'number'
        ? item.locked_price
        : parseFloat(String(item.locked_price) || '0')
      return sum + (price * item.quantity)
    }, 0)

    // Shipping removed - always zero
    const shipping = 0
    // Apply promotion discount
    const discount = promotionDiscount
    const total = subtotal - discount

    return { subtotal, shipping, total, discount }
  }

  const { subtotal, shipping, total, discount } = calculateTotals()

  // Check if any prices have changed
  const hasPriceChanges = backendCart?.items?.some(item => {
    const lockedPrice = typeof item.locked_price === 'number' 
      ? item.locked_price 
      : parseFloat(String(item.locked_price) || '0')
    const currentPrice = item.current_price !== null && item.current_price !== undefined
      ? (typeof item.current_price === 'number' 
          ? item.current_price 
          : parseFloat(String(item.current_price)))
      : null
    return currentPrice !== null && Math.abs(currentPrice - lockedPrice) > 0.01
  })


  const handleCheckout = async () => {
    if (!authToken) {
      toast({
        title: "Not Authenticated",
        description: "Please sign in to continue",
        variant: "destructive",
      })
      router.push('/login')
      return
    }

    if (!backendCart || !backendCart.items || backendCart.items.length === 0) {
      toast({
        title: "Cart Empty",
        description: "Your cart is empty",
        variant: "destructive",
      })
      return
    }

    // Validate shipping info
    if (!shippingInfo.shipping_name || !shippingInfo.shipping_email || 
        !shippingInfo.shipping_phone || !shippingInfo.shipping_address_line1 || 
        !shippingInfo.shipping_city) {
      toast({
        title: "Missing Information",
        description: "Please fill in all required shipping fields",
        variant: "destructive",
      })
      return
    }

    setIsSubmitting(true)

    try {
      // Step 1: Create Order with shipping info and promotion
      const orderResponse = await apiClient.post('/orders/orders/', {
        ...shippingInfo,
        payment_method: 'stripe',
        promotion_id: promotionId ? parseInt(promotionId) : null
      })
      
      if (orderResponse.error || !orderResponse.data) {
        toast({
          title: "Order Creation Failed",
          description: orderResponse.error || "Could not create order",
          variant: "destructive",
        })
        setIsSubmitting(false)
        return
      }

      const orderId = orderResponse.data.id
      
      // Step 2: Create Stripe Checkout Session with order_id
      const stripeResponse = await apiClient.createCheckoutSessionForOrder(orderId)
      
      if (stripeResponse.error) {
        toast({
          title: "Checkout Failed",
          description: stripeResponse.error,
          variant: "destructive",
        })
        setIsSubmitting(false)
        return
      }

      // Step 3: Redirect to Stripe Checkout
      const sessionUrl = (stripeResponse.data as any)?.session_url
      if (sessionUrl) {
        window.location.href = sessionUrl
      } else {
        toast({
          title: "Checkout Failed",
          description: "Could not create checkout session",
          variant: "destructive",
        })
        setIsSubmitting(false)
      }
    } catch (error: any) {
      console.error('Checkout error:', error)
      toast({
        title: "Checkout Failed",
        description: error.message || "An error occurred",
        variant: "destructive",
      })
      setIsSubmitting(false)
    }
  }

  // Show loading state
  if (isCartLoading) {
    return (
      <div className="container mx-auto px-4 py-8">
        <h1 className="mb-8 text-3xl font-bold">Checkout</h1>
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <span className="ml-3">Loading cart...</span>
        </div>
      </div>
    )
  }

  // Show login prompt if not authenticated
  if (!authToken) {
    return (
      <div className="container mx-auto px-4 py-8">
        <h1 className="mb-8 text-3xl font-bold">Checkout</h1>
        <Card>
          <CardContent className="py-12 text-center">
            <p className="text-muted-foreground mb-4">Please sign in to proceed with checkout.</p>
            <Button onClick={() => router.push('/login')}>
              Sign In
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  // Show empty cart message
  if (!backendCart || !backendCart.items || backendCart.items.length === 0) {
    return (
      <div className="container mx-auto px-4 py-8">
        <h1 className="mb-8 text-3xl font-bold">Checkout</h1>
        <Card>
          <CardContent className="py-12 text-center">
            <p className="text-muted-foreground mb-4">Your cart is empty.</p>
            <Button onClick={() => router.push('/products')}>
              Continue Shopping
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="container mx-auto px-4 py-8">
      <h1 className="mb-8 text-3xl font-bold">Checkout</h1>

      {/* Price Change Alert */}
      {hasPriceChanges && (
        <Alert className="mb-6 border-yellow-500 bg-yellow-50 dark:bg-yellow-950">
          <TrendingUp className="h-4 w-4 text-yellow-600" />
          <AlertDescription className="text-yellow-800 dark:text-yellow-200">
            Some prices have changed since you added items to your cart. Your order will use the locked prices shown below.
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-8 lg:grid-cols-3">
        {/* Checkout Form */}
        <div className="lg:col-span-2 space-y-6">
          {/* Shipping Information */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-primary-foreground text-sm font-bold">
                  1
                </span>
                Shipping Information
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="name">Full Name *</Label>
                  <Input
                    id="name"
                    value={shippingInfo.shipping_name}
                    onChange={(e) => setShippingInfo({ ...shippingInfo, shipping_name: e.target.value })}
                    placeholder="John Doe"
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="email">Email *</Label>
                  <Input
                    id="email"
                    type="email"
                    value={shippingInfo.shipping_email}
                    onChange={(e) => setShippingInfo({ ...shippingInfo, shipping_email: e.target.value })}
                    placeholder="john@example.com"
                    required
                  />
                </div>
              </div>
              <div>
                <Label htmlFor="phone">Phone Number *</Label>
                <Input
                  id="phone"
                  type="tel"
                  value={shippingInfo.shipping_phone}
                  onChange={(e) => setShippingInfo({ ...shippingInfo, shipping_phone: e.target.value })}
                  placeholder=""
                  required
                />
              </div>
              <div>
                <Label htmlFor="address1">Address Line 1 *</Label>
                <Input
                  id="address1"
                  value={shippingInfo.shipping_address_line1}
                  onChange={(e) => setShippingInfo({ ...shippingInfo, shipping_address_line1: e.target.value })}
                  placeholder="123 Main Street"
                  required
                />
              </div>
              <div>
                <Label htmlFor="address2">Address Line 2</Label>
                <Input
                  id="address2"
                  value={shippingInfo.shipping_address_line2}
                  onChange={(e) => setShippingInfo({ ...shippingInfo, shipping_address_line2: e.target.value })}
                  placeholder="Apt, Suite, etc. (optional)"
                />
              </div>
              <div>
                <Label htmlFor="city">City *</Label>
                <Input
                  id="city"
                  value={shippingInfo.shipping_city}
                  onChange={(e) => setShippingInfo({ ...shippingInfo, shipping_city: e.target.value })}
                  placeholder="Phnom Penh"
                  required
                />
              </div>
              <div>
                <Label htmlFor="notes">Order Notes (Optional)</Label>
                <Textarea
                  id="notes"
                  value={shippingInfo.customer_notes}
                  onChange={(e) => setShippingInfo({ ...shippingInfo, customer_notes: e.target.value })}
                  placeholder="Special delivery instructions..."
                  rows={3}
                />
              </div>
            </CardContent>
          </Card>

          {/* Payment Method */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-primary-foreground text-sm font-bold">
                  2
                </span>
                Payment Method
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex items-center gap-3 p-4 border rounded-lg">
                <CreditCard className="h-6 w-6 text-primary" />
                <div className="flex-1">
                  <p className="font-medium">Credit Card via Stripe</p>
                  <p className="text-sm text-muted-foreground">Secure payment processing</p>
                </div>
                <Badge variant="secondary">Secure</Badge>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Order Summary */}
        <div className="lg:col-span-1">
          <Card className="sticky top-4">
            <CardHeader>
              <CardTitle>Order Summary</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Cart Items */}
              <div className="space-y-3">
                {backendCart.items.map((item) => {
                  const lockedPrice = typeof item.locked_price === 'number' 
                    ? item.locked_price 
                    : parseFloat(String(item.locked_price) || '0')
                  const currentPrice = item.current_price !== null && item.current_price !== undefined
                    ? (typeof item.current_price === 'number' 
                        ? item.current_price 
                        : parseFloat(String(item.current_price)))
                    : null
                  const priceDiff = currentPrice !== null ? currentPrice - lockedPrice : null
                  
                  return (
                    <div key={item.id} className="flex gap-3">
                      {item.variant_image && (
                        <img 
                          src={item.variant_image} 
                          alt={item.product_name}
                          className="w-16 h-16 object-cover rounded"
                        />
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">{item.product_name}</p>
                        <p className="text-xs text-muted-foreground">
                          {item.storage && `${item.storage} | `}
                          {item.color}
                        </p>
                        <div className="flex items-center gap-2 mt-1">
                          <Badge variant="secondary" className="text-xs">
                            <Lock className="h-3 w-3 mr-1" />
                            ${lockedPrice.toFixed(2)}
                          </Badge>
                          {priceDiff !== null && Math.abs(priceDiff) > 0.01 && (
                            <span className="text-xs flex items-center gap-1">
                              {priceDiff > 0 ? (
                                <>
                                  <TrendingUp className="h-3 w-3 text-red-500" />
                                  <span className="text-red-500">+${priceDiff.toFixed(2)}</span>
                                </>
                              ) : (
                                <>
                                  <TrendingDown className="h-3 w-3 text-green-500" />
                                  <span className="text-green-500">${priceDiff.toFixed(2)}</span>
                                </>
                              )}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="text-sm">x{item.quantity}</p>
                        <p className="text-sm font-medium">${(lockedPrice * item.quantity).toFixed(2)}</p>
                      </div>
                    </div>
                  )
                })}
              </div>
              
              <hr className="border-border" />
              
              {/* Price Breakdown */}
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span>${subtotal.toFixed(2)}</span>
                </div>
                {/* Display promotion discount if applied */}
                {discount > 0 && (
                  <div className="flex justify-between text-green-600">
                    <span>Promotion Discount</span>
                    <span>-${discount.toFixed(2)}</span>
                  </div>
                )}
                {/* Shipping removed - not charged */}
                {/* Tax removed: totals no longer include tax */}
              </div>
              
              <hr className="border-border" />
              
              {/* Promotion Banner */}
              {discount > 0 && (
                <Alert className="bg-green-50 border-green-200">
                  <AlertDescription className="text-green-800 text-sm">
                    🎉 Promotion Applied! You're saving ${discount.toFixed(2)}
                  </AlertDescription>
                </Alert>
              )}
              
              <div className="flex justify-between font-bold text-lg">
                <span>Total</span>
                <span>${total.toFixed(2)}</span>
              </div>

              {/* Price Lock Info */}
              <div className="bg-muted p-3 rounded-lg text-xs text-muted-foreground">
                <Lock className="h-4 w-4 inline mr-1" />
                Prices are locked and protected from changes
              </div>

              <Button
                onClick={handleCheckout}
                disabled={isSubmitting}
                className="w-full"
                size="lg"
              >
                {isSubmitting ? (
                  <div className="flex items-center justify-center">
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    <span>Processing...</span>
                  </div>
                ) : (
                  <div className="flex items-center justify-center">
                    <CreditCard className="mr-2 h-4 w-4" />
                    <span>Pay ${""}{total.toFixed(2)} with Stripe</span>
                  </div>
                )}
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
