"use client"

import { useState, useEffect } from "react"
import Image from "next/image"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Heart, ShoppingCart, Check, ChevronLeft, Gift, AlertCircle } from "lucide-react"
import { useFavorites } from "@/hooks/use-favorites"
import { useCart } from "@/hooks/use-cart"
import { useAuth } from "@/contexts/auth-context"
import { useToast } from "@/hooks/use-toast"
import { cn } from "@/lib/utils"
import type { Product, ProductVariant } from "./product-card"
import { useSearchParams } from 'next/navigation'
import { BundleSuggestions } from "./bundle-suggestions"
import { RelatedProducts } from "./related-products"

interface ProductDetailsProps {
  product: Product
}

/**
 * Get available colors from active variants
 */
function getAvailableColors(product: Product): string[] {
  const activeVariants = product.variants?.filter(v => v.is_active && v.color) || []
  return [...new Set(activeVariants.map(v => v.color!))].filter(Boolean)
}

/**
 * Get available storage options from active variants
 */
function getAvailableStorages(product: Product): string[] {
  const activeVariants = product.variants?.filter(v => v.is_active && v.storage) || []
  return [...new Set(activeVariants.map(v => v.storage!))].filter(Boolean)
}

/**
 * Get specific variant by color and storage
 */
function getVariantByColorAndStorage(
  product: Product,
  color: string,
  storage: string
): ProductVariant | undefined {
  return product.variants?.find(v => 
    v.is_active && v.color === color && v.storage === storage
  )
}

export function ProductDetails({ product }: ProductDetailsProps) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [selectedImage, setSelectedImage] = useState(0)
  const [localProduct, setLocalProduct] = useState<Product>(product)

  const availableColors = getAvailableColors(localProduct)
  const availableStorages = getAvailableStorages(localProduct)
  const [selectedColor, setSelectedColor] = useState<string>(availableColors[0] || "")
  const [selectedStorage, setSelectedStorage] = useState<string>(availableStorages[0] || "")

  const { favorites, toggleFavorite } = useFavorites()
  const isFavorite = Array.isArray(favorites) && favorites.includes(String(product.id))
  const { addItem } = useCart()
  const { token: authToken } = useAuth()
  const { toast } = useToast()

  // Redirect unauthenticated users to login
  useEffect(() => {
    if (!authToken) {
      router.push(`/login?next=/products/${localProduct.id}`)
    }
  }, [authToken, localProduct.id, router])

  const selectedVariant = getVariantByColorAndStorage(localProduct, selectedColor, selectedStorage)
  const promotionIdParam = typeof window !== 'undefined' ? searchParams.get('promotion_id') : null
  const [promotionDiscount, setPromotionDiscount] = useState<number | null>(null)
  const [activePromotion, setActivePromotion] = useState<any>(null)
  
  /**
   * Use effective_price from backend (calculated from variant_price table)
   * Backend ensures: start_date <= today AND end_date IS NULL
   */
  const currentPrice = selectedVariant?.effective_price ?? selectedVariant?.price ?? localProduct.min_price ?? 0
  
  /**
   * Show original price only if different from effective price (indicates discount)
   */
  const currentOriginalPrice = (selectedVariant?.price && selectedVariant.price > currentPrice) 
    ? selectedVariant.price 
    : undefined
  
  /**
   * Stock from variant_stock table via total_stock field
   */
  const isInStock = (selectedVariant?.total_stock ?? 0) > 0
  const stockLevel = selectedVariant?.total_stock ?? 0

  /**
   * Prefer images from the selected variant. If no exact variant is selected,
   * fall back to the first variant that has images. Finally fall back to product images.
   */
  const displayImages = (() => {
    if (selectedVariant && selectedVariant.images && selectedVariant.images.length > 0) {
      return selectedVariant.images
    }
    // Find any variant with images
    const variantWithImages = (localProduct.variants || []).find((v: any) => v.images && v.images.length > 0)
    if (variantWithImages) return variantWithImages.images
    return localProduct.images || []
  })()

  // Auto-fetch applicable promotions for this product/variant
  useEffect(() => {
    let cancelled = false
    const fetchApplicablePromotions = async () => {
      try {
        const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000/api"
        
        // If promotion_id param is present, fetch that specific promotion
        if (promotionIdParam) {
          const res = await fetch(`${API_BASE}/products/promotions/${promotionIdParam}/`)
          if (!res.ok) return
          const promo = await res.json()
          if (!promo || !promo.is_valid) return
          
          const applies = (promo.promotion_products || []).some((pp: any) => {
            if (pp.product_id && String(pp.product_id) === String(localProduct.id)) return true
            if (pp.variant_id && selectedVariant && String(pp.variant_id) === String(selectedVariant.id)) return true
            if (pp.resolved_product_id && String(pp.resolved_product_id) === String(localProduct.id)) return true
            return false
          })
          
          if (applies && !cancelled) {
            setActivePromotion(promo)
            const discount = computeDiscount(promo, currentPrice)
            setPromotionDiscount(discount)
          }
          return
        }
        
        // Otherwise, auto-fetch applicable promotions for this product/variant
        const params = new URLSearchParams()
        params.append('product_id', String(localProduct.id))
        if (selectedVariant?.id) {
          params.append('variant_id', String(selectedVariant.id))
        }
        
        const res = await fetch(`${API_BASE}/products/promotions/?${params.toString()}`)
        if (!res.ok) return
        
        const promotions = await res.json()
        if (!Array.isArray(promotions) || promotions.length === 0) {
          if (!cancelled) {
            setActivePromotion(null)
            setPromotionDiscount(null)
          }
          return
        }
        
        // Filter valid promotions and pick the best one (highest discount)
        const validPromotions = promotions.filter((p: any) => p.is_valid)
        if (validPromotions.length === 0) {
          if (!cancelled) {
            setActivePromotion(null)
            setPromotionDiscount(null)
          }
          return
        }
        
        // Calculate discount for each and pick the best
        let bestPromo = validPromotions[0]
        let bestDiscount = computeDiscount(bestPromo, currentPrice)
        
        for (const promo of validPromotions.slice(1)) {
          const discount = computeDiscount(promo, currentPrice)
          if (discount > bestDiscount) {
            bestPromo = promo
            bestDiscount = discount
          }
        }
        
        if (!cancelled) {
          setActivePromotion(bestPromo)
          setPromotionDiscount(bestDiscount)
        }
      } catch (e) {
        // Silently ignore errors
        if (!cancelled) {
          setActivePromotion(null)
          setPromotionDiscount(null)
        }
      }
    }
    
    fetchApplicablePromotions()
    return () => { cancelled = true }
  }, [promotionIdParam, localProduct.id, selectedVariant?.id, currentPrice])
  
  // Helper to compute discount amount
  function computeDiscount(promo: any, price: number): number {
    if (!promo) return 0
    if (promo.discount_type === 'percentage') {
      return (price * (parseFloat(String(promo.discount_value)) || 0)) / 100
    } else if (promo.discount_type === 'fixed') {
      return parseFloat(String(promo.discount_value)) || 0
    }
    return 0
  }

  useEffect(() => {
    if (selectedColor) {
      setSelectedImage(0)
    }
  }, [selectedColor])

  useEffect(() => {
    setLocalProduct(product)
  }, [product])

  // Refetch product when tab regains focus (to reflect DB changes)
  useEffect(() => {
    const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000/api"
    let cancelled = false

    const refetch = async () => {
      try {
        const res = await fetch(`${API_BASE}/products/products/${localProduct.id}/`, { cache: 'no-store' })
        if (res.ok) {
          const fresh = await res.json()
          if (!cancelled) {
            setLocalProduct({
              ...fresh,
              brand_name: fresh.brand_name || "",
              category_name: fresh.category_name || "",
              variants: (fresh.variants || []).map((v: any) => ({
                ...v,
                effective_price: v.effective_price ?? v.price ?? 0,
                total_stock: v.total_stock ?? v.stock?.quantity ?? 0,
              })),
            })
          }
        }
      } catch (err) {
        // Ignore network errors
      }
    }

    const onFocus = () => refetch()
    const onVisibility = () => {
      if (document.visibilityState === 'visible') refetch()
    }

    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      cancelled = true
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [localProduct.id])

  const handleAddToCart = async () => {
    if (!authToken) {
      toast({
        title: "Sign in required",
        description: "Please sign in or create an account to add items to your cart.",
      })
      setTimeout(() => {
        router.push(`/login?next=/products/${localProduct.id}`)
      }, 1500)
      return
    }

    if (!selectedVariant) {
      toast({
        title: "Selection required",
        description: "Please select a color and storage option.",
        variant: "destructive",
      })
      return
    }

    try {
      await addItem(localProduct, selectedVariant, 1, authToken)
      toast({
        title: "Added to cart",
        description: `${localProduct.name} has been added to your cart.`,
      })
    } catch (error) {
      toast({
        title: "Failed to add to cart",
        description: "There was an error adding this item to your cart. Please try again.",
        variant: "destructive",
      })
    }
  }

  const displayPrice = promotionDiscount ? (currentPrice - promotionDiscount) : currentPrice

  return (
    <div className="container mx-auto px-4 py-8">
      {/* Breadcrumb */}
      <div className="mb-6 flex items-center gap-2 text-sm text-muted-foreground">
        <Link href="/products" className="hover:text-foreground flex items-center gap-1">
          <ChevronLeft className="h-4 w-4" />
          Back to Products
        </Link>
      </div>

      <div className="grid gap-8 lg:grid-cols-2">
        {/* Image Gallery */}
        <div className="space-y-4">
          <div className="flex items-center justify-center overflow-hidden rounded-lg bg-muted">
            <Image
              src={displayImages[selectedImage] || "/placeholder.svg"}
              alt={`${product.name} - ${selectedColor}`}
              width={560}
              height={560}
              priority
              className="object-contain w-full h-auto max-w-[560px] max-h-[560px]"
            />
            {currentOriginalPrice && (currentOriginalPrice - currentPrice) > 0 && (
              <Badge className="absolute left-4 top-4 bg-destructive text-lg px-3 py-1">
                Save ${(currentOriginalPrice - currentPrice).toFixed(2)}
              </Badge>
            )}
          </div>

          {/* Thumbnail Gallery */}
          {displayImages.length > 1 && (
            <div className="grid grid-cols-4 gap-4">
              {displayImages.map((image, index) => (
                <button
                  key={index}
                  onClick={() => setSelectedImage(index)}
                  className={cn(
                    "relative aspect-square overflow-hidden rounded-lg border-2 transition-all",
                    selectedImage === index ? "border-primary" : "border-transparent hover:border-muted-foreground",
                  )}
                >
                  <Image
                    src={image || "/placeholder.svg"}
                    alt={`${product.name} view ${index + 1}`}
                    fill
                    className="object-cover"
                    sizes="100px"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Product Info */}
        <div className="space-y-6">

          {availableColors.length > 0 && (
            <div className="space-y-3">
              <label className="text-sm font-medium text-foreground">
                Color: <span className="text-primary">{selectedColor}</span>
              </label>
              <div className="flex flex-wrap gap-2">
                {availableColors.map((color) => {
                  const variantForColor = getVariantByColorAndStorage(product, color, selectedStorage)
                  const hasStockForColor = (variantForColor?.total_stock ?? 0) > 0

                  return (
                    <Button
                      key={color}
                      variant={selectedColor === color ? "default" : "outline"}
                      className={cn("min-w-[120px]", !hasStockForColor && "opacity-60")}
                      onClick={() => setSelectedColor(color)}
                    >
                      {selectedColor === color && <Check className="h-4 w-4 mr-2" />}
                      {color}
                    </Button>
                  )
                })}
              </div>
            </div>
          )}

          {availableStorages.length > 0 && (
            <div className="space-y-3">
              <label className="text-sm font-medium text-foreground">Storage</label>
              <div className="flex flex-wrap gap-2">
                {availableStorages.map((storage) => {
                  const variantForStorage = getVariantByColorAndStorage(product, selectedColor, storage)
                  const hasStockForStorage = (variantForStorage?.total_stock ?? 0) > 0

                  return (
                    <Button
                      key={storage}
                      variant={selectedStorage === storage ? "default" : "outline"}
                      className={cn("min-w-[100px]", !hasStockForStorage && "opacity-60")}
                      onClick={() => setSelectedStorage(storage)}
                    >
                      <div className="flex flex-col items-center gap-0.5">
                        <span className="font-semibold">{storage}</span>
                        {variantForStorage && (
                          <span className="text-xs">
                            ${variantForStorage.effective_price ?? variantForStorage.price}
                          </span>
                        )}
                      </div>
                    </Button>
                  )
                })}
              </div>
            </div>
          )}

          <div className="flex items-baseline gap-3">
            <span className="text-4xl font-bold text-foreground">${displayPrice.toFixed(2)}</span>
            {promotionDiscount && (
              <Badge className="text-sm bg-green-600">-{Math.round((promotionDiscount / currentPrice) * 100)}%</Badge>
            )}
            {currentOriginalPrice && (
              <span className="text-xl text-muted-foreground line-through">
                ${currentOriginalPrice.toFixed(2)}
              </span>
            )}
          </div>
          {activePromotion && (
            <div className="flex items-center gap-2 text-sm text-green-600">
              <Gift className="h-4 w-4" />
              <span className="font-medium">{activePromotion.name}</span>
            </div>
          )}

          <div>
            {isInStock ? (
              <div className="flex items-center gap-2 text-green-600">
                <Check className="h-5 w-5" />
                <span className="font-medium">In Stock ({stockLevel} available)</span>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-destructive">
                <AlertCircle className="h-5 w-5" />
                <span className="font-medium">Out of Stock</span>
              </div>
            )}
          </div>

          <p className="text-muted-foreground leading-relaxed">{product.description}</p>

          {/* Actions */}
          <div className="flex gap-3">
            <Button 
              size="lg" 
              className="flex-1 gap-2" 
              disabled={!isInStock || !selectedVariant} 
              onClick={handleAddToCart}
            >
              <ShoppingCart className="h-5 w-5" />
              Add to Cart
            </Button>
            <Button
              size="lg"
              variant="outline"
              className="gap-2"
              onClick={() => toggleFavorite(String(product.id), authToken)}
            >
              <Heart className={cn("h-5 w-5", isFavorite && "fill-destructive text-destructive")} />
              {isFavorite ? "Saved" : "Save"}
            </Button>
          </div>

          <div>
            <Badge variant="secondary" className="text-sm">
              {product.category_name}
            </Badge>
          </div>
        </div>
      </div>

      {/* Bundle Suggestions - Full Width Below Product Details */}
      <BundleSuggestions productId={product.id} />

      {/* Related Products - Full Width */}
      <RelatedProducts productId={product.id} />
    </div>
  )
}
