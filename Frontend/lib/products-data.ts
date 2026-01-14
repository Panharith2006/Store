export interface ProductVariant {
  id: string // SKU
  storage: string
  color: string
  price: number // Base price from VariantPrice table
  originalPrice?: number // Deprecated - use price field
  effective_price?: number // Active price from VariantPrice (start_date <= today, end_date IS NULL)
  stock: number // Deprecated - use total_stock
  total_stock?: number // Actual stock from VariantStock.quantity
  images?: string[] // Color-specific images for this variant from variant_image table
  is_active?: boolean // From product_variant.is_active
}

export interface Product {
  id: string // Parent product ID
  name: string
  brand: string
  category: string
  basePrice: number // Starting price for display
  image: string // Default image
  images: string[] // Default images
  specs: {
    [key: string]: string
  }
  description: string
  features: string[]
  variants: ProductVariant[] // All color+storage combinations
  gifts?: string[]
  relatedProducts?: string[]
}


export const categories: string[] = []
export const brands: string[] = []
export const products: Product[] = []

// ============================================================================
// UTILITY FUNCTIONS - These work with dynamic product data
// ============================================================================

export function getAvailableColors(product: Product): string[] {
  if (!product?.variants) return []
  return Array.from(new Set(product.variants.map((v) => v.color).filter(Boolean)))
}

export function getAvailableStorages(product: Product): string[] {
  if (!product?.variants) return []
  return Array.from(new Set(product.variants.map((v) => v.storage).filter(Boolean)))
}

export function getVariantByColorAndStorage(
  product: Product,
  color: string,
  storage: string,
): ProductVariant | undefined {
  if (!product?.variants) return undefined
  return product.variants.find((v) => v.color === color && v.storage === storage)
}

export function getLowestPrice(product: Product): number {
  if (!product?.variants || product.variants.length === 0) return product?.basePrice || 0
  // Use effective_price (from active VariantPrice) if available, otherwise fall back to price
  return Math.min(...product.variants.map((v) => v.effective_price ?? v.price))
}

export function hasStock(product: Product): boolean {
  if (!product?.variants || product.variants.length === 0) return false
  // Use total_stock (from VariantStock) if available, otherwise fall back to stock
  return product.variants.some((v) => (v.total_stock ?? v.stock ?? 0) > 0)
}
