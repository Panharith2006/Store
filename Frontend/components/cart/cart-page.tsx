"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { useCart, CartItemData } from "@/hooks/use-cart"
import { useAuth } from "@/contexts/auth-context"
import { useToast } from "@/hooks/use-toast"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"
import { Minus, Plus, X, ShoppingBag, AlertTriangle, TrendingUp, TrendingDown } from "lucide-react"
import Link from "next/link"
import Image from "next/image"
import PromotionSelector from "@/components/cart/promotion-selector"
import { BundleDiscountIndicator } from "@/components/cart/bundle-discount-indicator"

function CartItemRow({ item, onUpdateQuantity, onRemove }: {
  item: CartItemData
  onUpdateQuantity: (itemId: number, quantity: number) => Promise<void>
  onRemove: (productId: string, variantId: string) => Promise<void>
}) {
  const { toast } = useToast()
  const lockedPrice = parseFloat(String(item.locked_price))
  const currentPrice = item.current_price ? parseFloat(String(item.current_price)) : null
  
  // Calculate price difference
  const priceDiff = currentPrice !== null ? currentPrice - lockedPrice : null
  const hasPriceChange = priceDiff !== null && Math.abs(priceDiff) >= 0.01
  const priceIncreased = priceDiff !== null && priceDiff > 0
  const priceDecreased = priceDiff !== null && priceDiff < 0

  const handleQuantityChange = async (newQuantity: number) => {
    try {
      await onUpdateQuantity(item.id, newQuantity)
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to update quantity",
        variant: "destructive",
      })
    }
  }

  const itemSubtotal = parseFloat(String(item.total_price || 0))

  const handleRemove = async () => {
    try {
      await onRemove(item.product_id, item.variant_id)
      toast({
        title: "Removed",
        description: "Item removed from cart",
      })
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to remove item",
        variant: "destructive",
      })
    }
  }

  return (
    <div className="flex gap-4 py-4">
      {/* Product Image */}
      <div className="relative h-24 w-24 flex-shrink-0 overflow-hidden rounded-md bg-muted">
        <Image
          src={item.variant_image || "/placeholder.svg"}
          alt={item.product_name || 'Product image'}
          fill
          className="object-cover"
        />
      </div>

      {/* Product Details */}
      <div className="flex-1 space-y-2">
        <div className="flex items-start justify-between">
          <div>
            <Link href={`/products/${item.product_id}`} className="font-semibold hover:text-primary">
              {item.product_name}
            </Link>
            <p className="text-sm text-muted-foreground">
              {item.storage && item.color ? `${item.storage} • ${item.color}` : item.storage || item.color || ''}
            </p>
            <p className="text-xs text-muted-foreground">SKU: {item.variant_sku}</p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={handleRemove}
            className="h-8 w-8"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        {/* Price Information */}
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-lg font-bold">${lockedPrice.toFixed(2)}</span>
            <Badge variant="secondary" className="text-xs">Locked</Badge>
          </div>
          
          {/* Price Change Alert */}
          {hasPriceChange && (
            <div className="flex items-center gap-1 text-sm">
              {priceIncreased && (
                <>
                  <TrendingUp className="h-4 w-4 text-red-500" />
                  <span className="text-red-500">
                    Price increased to ${currentPrice!.toFixed(2)} (+${Math.abs(priceDiff!).toFixed(2)})
                  </span>
                </>
              )}
              {priceDecreased && (
                <>
                  <TrendingDown className="h-4 w-4 text-green-500" />
                  <span className="text-green-500">
                    Price decreased to ${currentPrice!.toFixed(2)} (-${Math.abs(priceDiff!).toFixed(2)})
                  </span>
                </>
              )}
            </div>
          )}
          
          <p className="text-xs text-muted-foreground">
            Locked at: {new Date(item.price_locked_at).toLocaleDateString()}
          </p>
        </div>

        {/* Quantity Controls */}
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            className="h-8 w-8"
            onClick={() => handleQuantityChange(Math.max(1, item.quantity - 1))}
            disabled={item.quantity <= 1}
          >
            <Minus className="h-3 w-3" />
          </Button>
          <span className="w-12 text-center font-medium">{item.quantity}</span>
          <Button
            variant="outline"
            size="icon"
            className="h-8 w-8"
            onClick={() => handleQuantityChange(item.quantity + 1)}
          >
            <Plus className="h-3 w-3" />
          </Button>
          <span className="ml-4 text-sm text-muted-foreground">
            Subtotal: ${itemSubtotal.toFixed(2)}
          </span>
        </div>
      </div>
    </div>
  )
}

export function CartPage() {
  const router = useRouter()
  const { token, user, loading, isAuthenticated } = useAuth()
  const { backendCart, isLoading, fetchCart, updateItemQuantity, removeItem, clearCart } = useCart()
  const { toast } = useToast()
  const [selectedPromotion, setSelectedPromotion] = useState<number | null>(null)

  useEffect(() => {
    // Wait for auth context to load before checking authentication
    if (loading) return
    
    // Redirect to login if not authenticated
    if (!isAuthenticated || !token) {
      router.push('/login?next=/cart')
      return
    }
    
    // Fetch cart data only for authenticated users
    fetchCart(token)
  }, [token, loading, isAuthenticated])

  // Don't render cart content if user is not authenticated
  if (!loading && (!isAuthenticated || !token)) {
    return null // Middleware will handle redirect
  }

  const handleGoBack = () => {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.back()
    } else {
      router.push('/products')
    }
  }

  const handleClearCart = async () => {
    if (confirm('Are you sure you want to clear your cart?')) {
      try {
        await clearCart(token)
        toast({
          title: "Cart Cleared",
          description: "All items have been removed from your cart",
        })
      } catch (error: any) {
        toast({
          title: "Error",
          description: error.message || "Failed to clear cart",
          variant: "destructive",
        })
      }
    }
  }

  const handleCheckout = () => {
    // Pass selected promotion to checkout
    if (selectedPromotion) {
      router.push(`/checkout?promotion_id=${selectedPromotion}`)
    } else {
      router.push('/checkout')
    }
  }

  if (isLoading) {
    return (
      <div className="container mx-auto px-4 py-8">
        <div className="flex items-center justify-center min-h-[400px]">
          <div className="text-center">
            <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-current border-r-transparent align-[-0.125em] motion-reduce:animate-[spin_1.5s_linear_infinite]"></div>
            <p className="mt-4 text-muted-foreground">Loading cart...</p>
          </div>
        </div>
      </div>
    )
  }

  const isEmpty = !backendCart || backendCart.items.length === 0

  if (isEmpty) {
    return (
      <div className="container mx-auto px-4 py-8">
        <div className="flex flex-col items-center justify-center min-h-[400px] text-center">
          <ShoppingBag className="h-16 w-16 text-muted-foreground mb-4" />
          <h2 className="text-2xl font-bold mb-2">Your cart is empty</h2>
          <p className="text-muted-foreground mb-6">Add some products to get started</p>
          <Button onClick={() => router.push('/products')}>
            Continue Shopping
          </Button>
        </div>
      </div>
    )
  }

  const totalItems = backendCart.total_items
  const totalPrice = parseFloat(backendCart.total_price)
  
  // Check if any prices have changed
  const hasPriceChanges = backendCart.items.some(item => {
    const locked = parseFloat(String(item.locked_price))
    const current = item.current_price ? parseFloat(String(item.current_price)) : null
    return current !== null && Math.abs(current - locked) >= 0.01
  })

  return (
    <div className="container mx-auto px-4 py-8">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-3xl font-bold">Shopping Cart</h1>
          <p className="text-muted-foreground">{totalItems} {totalItems === 1 ? 'item' : 'items'}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" onClick={handleGoBack}>
            Go Back
          </Button>
          {backendCart.items.length > 0 && (
            <Button variant="outline" onClick={handleClearCart}>
              Clear Cart
            </Button>
          )}
        </div>
      </div>

      {/* Price Change Alert */}
      {hasPriceChanges && (
        <Card className="mb-6 border-yellow-500">
          <CardContent className="py-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-yellow-500 mt-0.5" />
              <div>
                <h3 className="font-semibold">Price Changes Detected</h3>
                <p className="text-sm text-muted-foreground">
                  Some items in your cart have different prices now. Your checkout will use the <strong>locked prices</strong> shown below.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-8 lg:grid-cols-3">
        {/* Cart Items */}
        <div className="lg:col-span-2">
          <Card>
            <CardContent className="p-6">
              <div className="divide-y">
                {backendCart.items.map((item) => (
                  <CartItemRow
                    key={item.id}
                    item={item}
                    onUpdateQuantity={updateItemQuantity}
                    onRemove={removeItem}
                  />
                ))}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Order Summary */}
        <div>
          <Card className="sticky top-4">
            <CardContent className="p-6 space-y-4">
              <h2 className="text-xl font-bold">Order Summary</h2>
              
              <div className="space-y-2">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Subtotal ({totalItems} items)</span>
                  <span className="font-medium">${totalPrice.toFixed(2)}</span>
                </div>
                {/* Shipping removed - not charged */}
              </div>

              <Separator />

              <div className="flex justify-between text-lg font-bold">
                <span>Total</span>
                <span>${totalPrice.toFixed(2)}</span>
              </div>

              <Button
                className="w-full"
                size="lg"
                onClick={handleCheckout}
              >
                Proceed to Checkout
              </Button>

              <Button
                variant="outline"
                className="w-full"
                onClick={() => router.push('/products')}
              >
                Continue Shopping
              </Button>

              {/* Price Lock Information */}
              <div className="pt-4 text-xs text-muted-foreground space-y-1">
                <p>✓ Prices are locked when added to cart</p>
                <p>✓ You pay the locked price at checkout</p>
                <p>✓ Price changes won't affect your total</p>
              </div>
            </CardContent>
          </Card>

          {/* Promotion Selector */}
          <div className="mt-4 space-y-4">
            {/* Bundle Discount Indicator */}
            <BundleDiscountIndicator />
            
            <PromotionSelector onSelect={setSelectedPromotion} />
          </div>
        </div>
      </div>
    </div>
  )
}
