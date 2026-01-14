"use client"

import { create } from "zustand"
import { apiClient } from "@/lib/api-client"

/* =======================
   Types
======================= */

export interface ProductVariant {
  id: string
  name?: string
  price: number
  sku?: string
  storage?: string
  color?: string
  images?: string[]
  stock?: number
  is_active?: boolean
}

export interface Product {
  id: string
  name: string
  description: string
  price: number
  base_price: number
  category: string
  brand: string
  image?: string
  images?: string[]
  inStock: boolean
  rating?: number
  variants?: ProductVariant[]
  is_active?: boolean
  created_at?: string
  updated_at?: string
}

interface ProductsState {
  products: Product[]
  loading: boolean
  error: string | null

  setProducts: (products: Product[]) => void
  resetProducts: () => void

  addProduct: (
    product: Omit<Product, "id">,
    token: string
  ) => Promise<void>

  updateProduct: (
    id: string,
    product: Partial<Product>,
    token: string
  ) => Promise<void>

  deleteProduct: (id: string, token: string) => Promise<void>
}

/* =======================
   Helpers
======================= */

function normalizeProduct(p: any): Product {
  const variants = Array.isArray(p.variants) ? p.variants : []
  const firstVariant = variants[0]

  const derivedPrice = firstVariant
    ? Number(firstVariant.effective_price ?? firstVariant.price ?? 0)
    : Number(p.price ?? p.base_price ?? 0)

  return {
    id: String(p.id ?? ""),
    name: p.name ?? "",
    description: p.description ?? "",
    price: derivedPrice,
    base_price: Number(p.base_price ?? p.price ?? derivedPrice ?? 0),
    category: p.category ?? "",
    brand: p.brand ?? "",
    image: Array.isArray(p.images) ? p.images[0] : p.image,
    images: Array.isArray(p.images) ? p.images : p.image ? [p.image] : [],
    inStock: p.is_active !== false,
    rating: Number(p.rating ?? 0),
    is_active: p.is_active !== false,
    variants: variants.map((v: any) => ({
      id: String(v.id ?? ""),
      name: v.name ?? "",
      price: Number(v.effective_price ?? v.price ?? 0),
      stock: Number(v.stock ?? v.total_stock ?? 0),
      images: Array.isArray(v.images) ? v.images : v.image ? [v.image] : [],
      sku: v.sku,
      storage: v.storage,
      color: v.color,
      is_active: v.is_active !== false,
    })),
  }
}

/* =======================
   Store
======================= */

export const useProducts = create<ProductsState>()((set) => ({
  products: [],
  loading: false,
  error: null,

  setProducts: (products) => set({ products }),

  resetProducts: () =>
    set({ products: [], loading: false, error: null }),

  addProduct: async (product, token) => {
    if (!token) throw new Error("Authentication required")

    set({ loading: true, error: null })

    try {
      const res = await apiClient.createProduct(token, product)
      if (!res || res.error || !res.data) {
        throw new Error(res?.error?.message || "Create failed")
      }

      const normalized = normalizeProduct(res.data)

      set((state) => ({
        products: [...state.products, normalized],
        loading: false,
      }))
    } catch (e: any) {
      set({ error: e.message, loading: false })
      throw e
    }
  },

  updateProduct: async (id, product, token) => {
    if (!token) throw new Error("Authentication required")

    set({ loading: true, error: null })

    try {
      const res = await apiClient.updateProduct(token, id, product)
      if (!res || res.error || !res.data) {
        throw new Error(res?.error?.message || "Update failed")
      }

      const normalized = normalizeProduct(res.data)

      set((state) => ({
        products: state.products.map((p) =>
          p.id === id ? normalized : p
        ),
        loading: false,
      }))
    } catch (e: any) {
      set({ error: e.message, loading: false })
      throw e
    }
  },

  deleteProduct: async (id, token) => {
    if (!token) throw new Error("Authentication required")

    set({ loading: true, error: null })

    try {
      const res = await apiClient.deleteProduct(token, id)
      if (res?.error) {
        throw new Error(res.error.message || "Delete failed")
      }

      set((state) => ({
        products: state.products.filter((p) => p.id !== id),
        loading: false,
      }))
    } catch (e: any) {
      set({ error: e.message, loading: false })
      throw e
    }
  },
}))

/* =======================
   Loader
======================= */

export async function loadProducts(token: string) {
  const { setProducts } = useProducts.getState()

  try {
    const res = await apiClient.getProducts(token)
    if (res && !res.error && Array.isArray(res.data)) {
      setProducts(res.data.map(normalizeProduct))
    }
  } catch (e) {
    console.error("Load products failed", e)
  }
}
