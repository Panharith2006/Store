"use client"

import Link from "next/link"
import Image from "next/image"
import { useRouter } from "next/navigation"
import { Card, CardContent, CardFooter } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Heart } from "lucide-react"
import { useFavorites } from "@/hooks/use-favorites"
import { useAuth } from "@/contexts/auth-context"
import { cn } from "@/lib/utils"

/**
 * Product interface matching backend API response
 * Prices calculated from variant_price table (start_date <= today, end_date IS NULL)
 */
export interface ProductVariant {
  id: string                    // product_variant.id
  sku: string                   // product_variant.sku
  storage?: string              // product_variant.storage
  color?: string                // product_variant.color
  price: number                 // Base price from variant_price
  effective_price: number       // Active price from variant_price (start_date <= today, end_date IS NULL)
  total_stock: number          // From variant_stock.quantity
  is_active: boolean           // product_variant.is_active
  images?: string[]            // From variant_image table
}

export interface Product {
  id: string                    // product.id
  name: string                  // product.name
  description?: string          // product.description
  brand_name: string           // product_brand.name
  brand_id: string             // product_brand.id
  category_name: string        // product_category.name
  category_id: string          // product_category.id
  launch_date?: string         // product.launch_date
  is_active: boolean           // product.is_active
  image?: string               // Primary image from product_image
  images?: string[]            // All images from product_image
  variants: ProductVariant[]   // Related product_variant records
  min_price: number            // Calculated: MIN(variant.effective_price) where is_active=true
  max_price: number            // Calculated: MAX(variant.effective_price) where is_active=true
  in_stock: boolean            // Calculated: ANY(variant.total_stock > 0) where is_active=true
  total_stock: number          // Calculated: SUM(variant.total_stock) where is_active=true
}

interface ProductCardProps {
  product: Product
}

/**
 * Get the lowest effective price from active variants
 * Uses effective_price from variant_price table (start_date <= today, end_date IS NULL)
 */
function getLowestPrice(product: Product): number {
  const activeVariants = product.variants?.filter(v => v.is_active) || []
  if (activeVariants.length === 0) return Number.isFinite(product.min_price) ? product.min_price : 0

  const vals = activeVariants
    .map(v => (v.effective_price ?? v.price ?? null))
    .map(Number)
    .filter(v => Number.isFinite(v))
  if (vals.length === 0) return Number.isFinite(product.min_price) ? product.min_price : 0
  return Math.min(...vals)
}

/**
 * Get the highest base price to show discount
 * Only if different from effective_price (indicates promotion/discount)
 */
function getOriginalPrice(product: Product): number | null {
  const activeVariants = product.variants?.filter(v => v.is_active) || []
  if (activeVariants.length === 0) return null
  
  const lowestEffective = getLowestPrice(product)
  const bases = activeVariants.map(v => (v.price ?? null)).map(Number).filter(v => Number.isFinite(v))
  if (bases.length === 0) return null
  const lowestBase = Math.min(...bases)
  // Only return original if it's higher than effective (indicating a discount)
  return lowestBase > lowestEffective ? lowestBase : null
}

/**
 * Check if any active variant has stock
 */
function hasStock(product: Product): boolean {
  if (product.in_stock !== undefined) return product.in_stock
  const activeVariants = product.variants?.filter(v => v.is_active) || []
  return activeVariants.some(v => (v.total_stock ?? 0) > 0)
}

/**
 * Get unique storage options from active variants
 */
function getStorageOptions(product: Product): string[] {
  const activeVariants = product.variants?.filter(v => v.is_active && v.storage) || []
  return [...new Set(activeVariants.map(v => v.storage!))].sort()
}

export function ProductCard({ product }: ProductCardProps) {
  const { favorites, toggleFavorite } = useFavorites()
  const { token: authToken } = useAuth()
  const router = useRouter()
  const isFavorite = Array.isArray(favorites) && favorites.includes(String(product.id))

  const lowestPrice = getLowestPrice(product)
  const originalPrice = getOriginalPrice(product)
  const inStock = hasStock(product)
  const storages = getStorageOptions(product)
  
  // Calculate discount percentage
  const discountPercent = originalPrice 
    ? Math.round(((originalPrice - lowestPrice) / originalPrice) * 100)
    : 0

  const handleLinkClick = (e: any, href: string) => {
    if (!authToken) {
      e.preventDefault()
      router.push(`/login?next=${encodeURIComponent(href)}`)
    }
  }

  return (
    <Card className="group overflow-hidden transition-all hover:shadow-lg">
      <Link href={`/products/${product.id}`} onClick={(e) => handleLinkClick(e, `/products/${product.id}`)}>
        <div className="relative aspect-square overflow-hidden bg-muted">
          <Image
            src={product.image || product.images?.[0] || "/placeholder.svg"}
            alt={product.name}
            fill
            className="object-cover transition-transform group-hover:scale-105"
            sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
          />
          {discountPercent > 0 && (
            <Badge className="absolute left-3 top-3 bg-green-600 hover:bg-green-700">
              {discountPercent}% OFF
            </Badge>
          )}
          {!inStock && (
            <Badge className="absolute left-3 top-3 bg-muted-foreground">
              Out of Stock
            </Badge>
          )}
        </div>
      </Link>

      <CardContent className="p-4">
        <div className="mb-2 flex items-start justify-between gap-2">
          <Link href={`/products/${product.id}`} className="flex-1" onClick={(e) => handleLinkClick(e, `/products/${product.id}`)}>
            <p className="text-xs text-muted-foreground">{product.brand_name}</p>
            <h3 className="font-semibold text-foreground line-clamp-2 group-hover:text-primary transition-colors">
              {product.name}
            </h3>
          </Link>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 flex-shrink-0"
            aria-label={isFavorite ? "Remove from favorites" : "Add to favorites"}
            onClick={(e) => {
              e.preventDefault()
              e.stopPropagation()
              toggleFavorite(String(product.id), authToken)
            }}
          >
            <Heart className={cn("h-4 w-4", isFavorite && "fill-destructive text-destructive")} />
          </Button>
        </div>

        <div className="flex items-baseline gap-2 flex-wrap">
          <span className="text-2xl font-bold text-foreground">
            {Number.isFinite(lowestPrice) ? `$${lowestPrice.toLocaleString()}` : '-'}
          </span>
          {originalPrice && (
            <span className="text-sm text-muted-foreground line-through">
              ${originalPrice.toLocaleString()}
            </span>
          )}
        </div>

        {storages.length > 0 && (
          <p className="text-xs text-muted-foreground mt-1">
            {storages.length > 1 ? `${storages.length} storage options` : storages[0]}
          </p>
        )}
      </CardContent>

      <CardFooter className="p-4 pt-0">
        <Link href={`/products/${product.id}`} className="w-full" onClick={(e) => handleLinkClick(e, `/products/${product.id}`)}>
          <Button className="w-full" disabled={!inStock}>
            {inStock ? "View Details" : "Out of Stock"}
          </Button>
        </Link>
      </CardFooter>
    </Card>
  )
}
