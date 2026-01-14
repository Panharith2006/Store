"use client"

import { useEffect, useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Gift, Plus, Check } from "lucide-react"
import { useCart } from "@/hooks/use-cart"
import { useAuth } from "@/contexts/auth-context"
import { useToast } from "@/hooks/use-toast"

interface BundleProduct {
  id: string
  name: string
  image: string | null
  min_price: number | null
}

interface BundlePromotion {
  promotion_id: number
  promotion_name: string
  discount_type: "percentage" | "fixed"
  discount_value: number
  start_date: string
  end_date: string
  required_products: BundleProduct[]
}

interface BundleSuggestionsProps {
  productId: string
}

export function BundleSuggestions({ productId }: BundleSuggestionsProps) {
  const [bundles, setBundles] = useState<BundlePromotion[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [addingBundles, setAddingBundles] = useState<Set<number>>(new Set())
  const { token: authToken } = useAuth()
  const { toast } = useToast()
  const { backendCart, addItem } = useCart()
  const cartItems = backendCart?.items || []

  useEffect(() => {
    const fetchBundles = async () => {
      try {
        const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000/api"
        const url = `${API_BASE}/products/products/${productId}/bundle_suggestions/`
        console.log('[BundleSuggestions] Fetching from:', url)
        
        const res = await fetch(url)
        
        console.log('[BundleSuggestions] Response status:', res.status)
        
        if (!res.ok) {
          const text = await res.text()
          console.error('[BundleSuggestions] Failed to fetch:', res.status, text)
          setError(`Failed to load bundles (${res.status})`)
          return
        }
        
        const data = await res.json()
        console.log('[BundleSuggestions] Data received:', data)
        setBundles(data.bundle_promotions || [])
      } catch (e) {
        console.error('[BundleSuggestions] Error:', e)
        setError('Network error')
      } finally {
        setLoading(false)
      }
    }

    fetchBundles()
  }, [productId])

  const handleAddBundleToCart = async (bundle: BundlePromotion) => {
    if (!authToken) {
      toast({
        title: "Sign in required",
        description: "Please sign in to add items to your cart.",
      })
      return
    }

    setAddingBundles(prev => new Set(prev).add(bundle.promotion_id))

    try {
      // Add all products in the bundle to cart
      for (const product of bundle.required_products) {
        // Fetch product details to get default variant
        const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000/api"
        const productRes = await fetch(`${API_BASE}/products/products/${product.id}/`)
        
        if (!productRes.ok) continue
        
        const productData = await productRes.json()
        
        // Get first active variant
        const defaultVariant = productData.variants?.find((v: any) => v.is_active)
        
        if (defaultVariant) {
          await addItem(productData, defaultVariant, 1, authToken)
        }
      }

      toast({
        title: "Bundle added!",
        description: `${bundle.promotion_name} has been added to your cart.`,
      })
    } catch (error) {
      toast({
        title: "Failed to add bundle",
        description: "There was an error adding the bundle to your cart.",
        variant: "destructive",
      })
    } finally {
      setAddingBundles(prev => {
        const next = new Set(prev)
        next.delete(bundle.promotion_id)
        return next
      })
    }
  }

  const isProductInCart = (productId: string) => {
    return cartItems.some(item => item.product_id === productId)
  }

  const isBundleComplete = (bundle: BundlePromotion) => {
    return bundle.required_products.every(product => isProductInCart(product.id))
  }

  // Show loading state
  if (loading) {
    return (
      <div className="space-y-4 mt-8 border-2 border-gray-300 rounded-lg p-6">
        <p className="text-muted-foreground">Loading bundle offers...</p>
      </div>
    )
  }

  // Show error state
  if (error) {
    return (
      <div className="space-y-4 mt-8 border-2 border-red-300 rounded-lg p-6 bg-red-50">
        <p className="text-red-600">⚠️ {error}</p>
        <p className="text-sm text-muted-foreground">
          Make sure Django server is running and you've restarted it to apply permission changes.
        </p>
      </div>
    )
  }

  // Show "no bundles" message instead of returning null
  if (bundles.length === 0) {
    return (
      <div className="space-y-4 mt-8 border-2 border-gray-300 rounded-lg p-6">
        <p className="text-muted-foreground">ℹ️ No bundle promotions available for this product.</p>
      </div>
    )
  }

  return (
    <div className="space-y-4 mt-8 border-2 border-green-600 rounded-lg p-6 bg-gradient-to-br from-green-50 to-emerald-50 dark:from-green-950 dark:to-emerald-950">
      <div className="flex items-center gap-3">
        <Gift className="h-8 w-8 text-green-600" />
        <div>
          <h2 className="text-3xl font-bold text-green-600">Special Bundle Offer!</h2>
          <p className="text-muted-foreground">Save money by buying these products together</p>
        </div>
      </div>
      
      <div className="grid gap-4">
        {bundles.map((bundle) => {
          const isComplete = isBundleComplete(bundle)
          const isAdding = addingBundles.has(bundle.promotion_id)
          
          // Calculate total price and savings
          const totalPrice = bundle.required_products.reduce((sum, p) => sum + (p.min_price || 0), 0)
          const discountAmount = bundle.discount_type === 'percentage' 
            ? (totalPrice * bundle.discount_value) / 100
            : bundle.discount_value
          const finalPrice = totalPrice - discountAmount
          
          return (
            <Card key={bundle.promotion_id} className="overflow-hidden border-2 border-green-600">
              <CardHeader className="bg-gradient-to-r from-green-100 to-emerald-100 dark:from-green-900 dark:to-emerald-900">
                <div className="flex items-start justify-between flex-wrap gap-3">
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <CardTitle className="text-xl">{bundle.promotion_name}</CardTitle>
                    </div>
                    <CardDescription className="text-base">
                      Buy all {bundle.required_products.length} items together
                    </CardDescription>
                    <div className="flex items-baseline gap-3 flex-wrap">
                      <span className="text-3xl font-bold text-green-600">${finalPrice.toFixed(2)}</span>
                      <span className="text-xl text-muted-foreground line-through">${totalPrice.toFixed(2)}</span>
                      <Badge className="bg-green-600 text-white text-lg px-4 py-1">
                        Save ${discountAmount.toFixed(2)} ({bundle.discount_value}% OFF)
                      </Badge>
                    </div>
                  </div>
                </div>
              </CardHeader>
              
              <CardContent className="p-6">
                <div className="grid gap-4 md:grid-cols-3">
                  {bundle.required_products.map((product, index) => {
                    const inCart = isProductInCart(product.id)
                    
                    return (
                      <div key={product.id} className="relative">
                        <Link href={`/products/${product.id}`}>
                          <div className="relative w-full h-48 rounded-lg overflow-hidden border bg-muted hover:border-primary transition-colors flex items-center justify-center">
                            <Image
                              src={product.image || "/placeholder.svg"}
                              alt={product.name}
                              width={180}
                              height={180}
                              className="object-contain"
                            />
                            {inCart && (
                              <div className="absolute top-2 right-2 bg-green-600 text-white rounded-full p-1">
                                <Check className="h-4 w-4" />
                              </div>
                            )}
                          </div>
                        </Link>
                        
                        <div className="mt-2 space-y-1">
                          <h3 className="font-medium text-sm line-clamp-2">{product.name}</h3>
                          {product.min_price && (
                            <p className="text-sm text-muted-foreground">${product.min_price.toFixed(2)}</p>
                          )}
                        </div>
                        
                        {index < bundle.required_products.length - 1 && (
                          <Plus className="hidden md:block absolute -right-6 top-1/3 h-5 w-5 text-muted-foreground" />
                        )}
                      </div>
                    )
                  })}
                </div>
                
                <div className="mt-6 flex flex-col gap-3">
                  {isComplete ? (
                    <div className="flex items-center gap-2 text-green-600 p-4 bg-green-100 dark:bg-green-900 rounded-lg">
                      <Check className="h-6 w-6" />
                      <span className="font-bold text-lg">Bundle complete - Discount will be applied at checkout!</span>
                    </div>
                  ) : (
                    <>
                      <div className="p-4 bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-300 rounded-lg">
                        <p className="text-sm font-medium">
                          ✨ Add all products to your cart now and save ${((bundle.discount_type === 'percentage' 
                            ? (bundle.required_products.reduce((sum, p) => sum + (p.min_price || 0), 0) * bundle.discount_value) / 100
                            : bundle.discount_value)).toFixed(2)} instantly!
                        </p>
                      </div>
                      <Button
                        onClick={() => handleAddBundleToCart(bundle)}
                        disabled={isAdding}
                        className="gap-2 text-lg py-6 bg-green-600 hover:bg-green-700"
                        size="lg"
                      >
                        <Gift className="h-6 w-6" />
                        {isAdding ? "Adding Bundle..." : "Add Complete Bundle to Cart"}
                      </Button>
                    </>
                  )}
                </div>
              </CardContent>
            </Card>
          )
        })}
      </div>
    </div>
  )
}
