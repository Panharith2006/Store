"use client"

import { useState, useEffect, useCallback, useRef } from "react"
import { useSearchParams } from "next/navigation"
import { ProductCard, type Product } from "./product-card"
import { ProductFilters } from "./product-filters"
import { Button } from "@/components/ui/button"
import { SlidersHorizontal, Loader2 } from "lucide-react"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000/api"

interface FilterState {
  category: string
  brand: string
  minPrice: number
  maxPrice: number
  sortBy: string
  search: string
}

/**
 * ProductList component
 * Fetches products from backend with filters
 * Backend ensures: is_active=true, effective_price from variant_price (start_date <= today, end_date IS NULL)
 */
export function ProductList() {
  const searchParams = useSearchParams()
  const [mounted, setMounted] = useState(false)
  const [loading, setLoading] = useState(true)
  const [products, setProducts] = useState<Product[]>([])
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [nextPageUrl, setNextPageUrl] = useState<string | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [currentPage, setCurrentPage] = useState(1)
  const [hasMore, setHasMore] = useState(true)
  const sentinelRef = useRef<HTMLDivElement | null>(null)
  const isFetchingRef = useRef(false)
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([])
  const [brands, setBrands] = useState<{ id: string; name: string }[]>([])
  
  const [filters, setFilters] = useState<FilterState>({
    category: "",
    brand: "",
    minPrice: 0,
    maxPrice: 10000,
    sortBy: "featured",
    search: searchParams.get("search") || "",
  })

  useEffect(() => {
    setMounted(true)
  }, [])

  // Sync search param from URL
  useEffect(() => {
    const search = searchParams.get("search") || ""
    const category = searchParams.get("category") || ""
    setFilters(prev => ({ ...prev, search, category }))
  }, [searchParams])

  // Fetch categories and brands (from product_category and product_brand tables)
  useEffect(() => {
    const fetchMetadata = async () => {
      try {
        const [catRes, brandRes] = await Promise.all([
          fetch(`${API_BASE}/products/categories/`),
          fetch(`${API_BASE}/products/brands/`),
        ])
        if (catRes.ok) {
          const data = await catRes.json()
          setCategories(Array.isArray(data) ? data : data.results || [])
        }
        if (brandRes.ok) {
          const data = await brandRes.json()
          setBrands(Array.isArray(data) ? data : data.results || [])
        }
      } catch (e) {
        console.warn("Failed to fetch categories/brands:", e)
      }
    }
    fetchMetadata()
  }, [])

  /**
   * Fetch products from backend
   * Backend API returns:
   * - Only products with is_active=true
   * - Only variants with is_active=true
   * - effective_price calculated from variant_price (start_date <= today, end_date IS NULL)
   * - min_price, max_price, total_stock, in_stock calculated from active variants
   */
  const fetchProducts = useCallback(async (page = 1, append = false) => {
    // prevent concurrent fetches
    if (isFetchingRef.current) return
    isFetchingRef.current = true
    if (append) setLoadingMore(true)
    else setLoading(true)
    try {
      const params = new URLSearchParams()
      
      // Apply backend filters
      if (filters.search) params.append("search", filters.search)
      if (filters.category) params.append("category", filters.category)
      if (filters.brand) params.append("brand", filters.brand)
      
      // Backend sorting (only for fields that exist on Product model)
      switch (filters.sortBy) {
        case "name":
          params.append("ordering", "name")
          break
        case "newest":
          params.append("ordering", "-created_at")
          break
        default:
          // Price sorting handled client-side (prices are in related variant_price table)
          break
      }

      // Use explicit page parameter to avoid issues with next URLs
      params.append('page', String(page))
      const fetchUrl = `${API_BASE}/products/products/?${params.toString()}`
      const res = await fetch(fetchUrl)
      if (!res.ok) {
        // attempt to read response body for debugging
        let bodyText = ''
        try {
          bodyText = await res.text()
        } catch (e) {
          bodyText = '<failed to read body>'
        }
        
        // Handle rate limiting gracefully
        if (res.status === 429) {
          console.warn('Rate limit hit, will retry automatically')
          setHasMore(false) // temporarily disable infinite scroll
          return
        }
        
        const msg = `Products API error: ${res.status} ${res.statusText} - ${bodyText}`
        console.error(msg)
        setErrorMessage(msg)
        throw new Error(msg)
      }

      const data = await res.json()
      const items = Array.isArray(data) ? data : data.results || []
      const next = data && (data.next || null)
      
      /**
       * Normalize backend response
       * Backend provides:
       * - brand_name, category_name (from FK relationships)
       * - min_price (MIN of active variant effective_prices)
       * - variants with effective_price, total_stock
       */
      const normalized: Product[] = items.map((item: any) => ({
        id: item.id,
        name: item.name,
        description: item.description || "",
        brand_name: item.brand_name || "",
        brand_id: item.brand_id || item.brand || "",
        category_name: item.category_name || "",
        category_id: item.category_id || item.category || "",
        launch_date: item.launch_date,
        is_active: item.is_active !== false,
        image: item.image || item.images?.[0] || "",
        images: item.images || [],
        min_price: item.min_price ?? 0,
        max_price: item.max_price ?? 0,
        in_stock: item.in_stock ?? item.total_stock > 0,
        total_stock: item.total_stock ?? 0,
        variants: (item.variants || []).map((v: any) => ({
          id: v.id,
          sku: v.sku || "",
          storage: v.storage || "",
          color: v.color || "",
          price: v.price ?? 0,
          effective_price: v.effective_price ?? v.price ?? 0,
          total_stock: v.total_stock ?? v.stock?.quantity ?? 0,
          is_active: v.is_active !== false,
          images: v.images || [],
        })),
      }))
      
      // Client-side price filtering (backend doesn't support filtering by calculated min_price)
      let final = normalized
      if (filters.minPrice > 0 || filters.maxPrice < 10000) {
        final = final.filter(p => {
          const price = p.min_price || 0
          return price >= filters.minPrice && price <= filters.maxPrice
        })
      }

      // Client-side price sorting
      if (filters.sortBy === 'price-low') {
        final = final.sort((a, b) => (a.min_price || 0) - (b.min_price || 0))
      } else if (filters.sortBy === 'price-high') {
        final = final.sort((a, b) => (b.min_price || 0) - (a.min_price || 0))
      }

      setProducts(prev => append ? [...prev, ...final] : final)
      setNextPageUrl(next)
      setHasMore(Boolean(next))
      if (append) setCurrentPage(page)
      else setCurrentPage(1)
    } catch (e) {
      console.error("Product fetch error:", e)
      if (!append) setProducts([])
    } finally {
      if (append) setLoadingMore(false)
      else setLoading(false)
      isFetchingRef.current = false
    }
  }, [filters])

  useEffect(() => {
    if (!mounted) return
    fetchProducts()
  }, [mounted, fetchProducts])

  const loadMore = useCallback(() => {
    if (!hasMore) return
    fetchProducts(currentPage + 1, true)
  }, [hasMore, currentPage, fetchProducts])

  // Setup IntersectionObserver for infinite scroll
  useEffect(() => {
    const el = sentinelRef.current
    if (!el) return
    const obs = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting && hasMore && !isFetchingRef.current) {
          loadMore()
        }
      })
    }, { root: null, rootMargin: '400px', threshold: 0.1 })

    obs.observe(el)
    return () => obs.disconnect()
  }, [hasMore, loadMore])

  const updateFilter = useCallback((key: keyof FilterState, value: any) => {
    setFilters(prev => ({ ...prev, [key]: value }))
  }, [])

  const clearFilters = useCallback(() => {
    setFilters({
      category: "",
      brand: "",
      minPrice: 0,
      maxPrice: 10000,
      sortBy: "featured",
      search: "",
    })
  }, [])

  if (!mounted) return null

  if (errorMessage) {
    return (
      <div className="container mx-auto px-4 py-8">
        <div className="text-center text-red-600">
          <p className="font-semibold">Error loading products</p>
          <pre className="whitespace-pre-wrap text-sm">{errorMessage}</pre>
          <div className="mt-4">
            <Button onClick={() => { setErrorMessage(null); fetchProducts(1, false) }}>Retry</Button>
          </div>
        </div>
      </div>
    )
  }

  const filterProps = {
    categories,
    brands,
    selectedCategory: filters.category,
    setSelectedCategory: (v: string) => updateFilter("category", v),
    selectedBrand: filters.brand,
    setSelectedBrand: (v: string) => updateFilter("brand", v),
    priceRange: [filters.minPrice, filters.maxPrice] as [number, number],
    setPriceRange: (range: number[]) => {
      setFilters(prev => ({ ...prev, minPrice: range[0], maxPrice: range[1] }))
    },
    sortBy: filters.sortBy,
    setSortBy: (v: string) => updateFilter("sortBy", v),
    onClearFilters: clearFilters,
  }

  return (
    <div className="container mx-auto px-4 py-8">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Products</h1>
          <p className="text-muted-foreground mt-1">
            {loading ? "Loading..." : `${products.length} products found`}
          </p>
        </div>

        {/* Mobile Filter Button */}
        <Sheet>
          <SheetTrigger asChild>
            <Button variant="outline" className="md:hidden gap-2">
              <SlidersHorizontal className="h-4 w-4" />
              Filters
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-80 overflow-y-auto">
            <SheetHeader>
              <SheetTitle>Filters</SheetTitle>
              <SheetDescription>Refine your product search</SheetDescription>
            </SheetHeader>
            <div className="mt-6">
              <ProductFilters {...filterProps} />
            </div>
          </SheetContent>
        </Sheet>
      </div>

      <div className="flex gap-8">
        {/* Desktop Filters Sidebar */}
        <aside className="hidden md:block w-64 flex-shrink-0">
          <div className="sticky top-24">
            <ProductFilters {...filterProps} />
          </div>
        </aside>

        {/* Product Grid */}
        <div className="flex-1">
          {loading ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : products.length === 0 ? (
            <div className="text-center py-12">
              <p className="text-muted-foreground text-lg">No products found.</p>
              <Button variant="outline" className="mt-4" onClick={clearFilters}>
                Clear Filters
              </Button>
            </div>
          ) : (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {products.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          )}
          <div ref={sentinelRef} className="w-full h-1" />
          {nextPageUrl && (
            <div className="mt-6 flex justify-center" aria-hidden>
              {loadingMore ? (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading more...
                </div>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
