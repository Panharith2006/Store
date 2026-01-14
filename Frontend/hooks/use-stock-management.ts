"use client"

import { create } from "zustand"
import apiClient from "@/lib/api-client"

export interface StockItem {
  id: string // Stock record ID (backend pk)
  variantId: string // ProductVariant ID
  productId: string // Parent product ID
  productName: string
  variantName: string // e.g., "256GB Natural Titanium"
  sku: string
  category: string
  price: number
  images?: string[]
  thumbnail?: string
  totalStock: number
  available: number
  reserved: number
  lowStockThreshold: number
  lastRestocked: Date | string
}

interface StockManagementState {
  stockItems: StockItem[]
  loading: boolean
  fetchStock: (token?: string) => Promise<void>
  adjustStock: (stockId: string, adjustment: number, reason: string, token: string) => Promise<void>
  updateThreshold: (stockId: string, threshold: number, token: string) => Promise<void>
  getTotalStock: () => number
  getLowStockCount: () => number
  getOutOfStockCount: () => number
  syncWithProducts: () => void
}

export const useStockManagement = create<StockManagementState>()((set, get) => ({
  stockItems: [],
  loading: false,

  fetchStock: async (token?: string) => {
    set({ loading: true })
    try {
      // Backend doesn't expose /inventory/stock/ endpoint - derive from products API
      console.log('[Stock Management] Fetching from products API')
      const prodRes = await apiClient.getProducts()
      
      if (!prodRes.error && Array.isArray(prodRes.data)) {
        const allProducts = prodRes.data as any[]
        console.log('[Stock Management] Products fetched:', allProducts.length)
        
        const normalized: StockItem[] = []

        for (const p of allProducts) {
          const variants = Array.isArray(p.variants) ? p.variants : []
          
          if (variants.length === 0) {
            // Create synthetic entry for products without variants
            const synthId = `synthetic-${String(p.id ?? p.pk ?? p.slug ?? p.name)}`
            const derivedPrice = Number(p.base_price ?? p.price ?? 0)
            normalized.push({
              id: synthId,
              variantId: synthId.replace('synthetic-', ''),
              productId: String(p.id ?? p.pk ?? ''),
              productName: p.name ?? p.title ?? '',
              variantName: 'Default',
              sku: p.sku ?? '',
              category: p.category_name ?? p.category ?? '',
              price: derivedPrice,
              images: Array.isArray(p.images) ? p.images : p.images ? [p.images] : [],
              thumbnail: p.image ?? '',
              totalStock: 0,
              available: 0,
              reserved: 0,
              lowStockThreshold: 10,
              lastRestocked: new Date().toISOString(),
            })
          } else {
            for (const v of variants) {
              const vid = String(v.id ?? v.sku ?? '')
              if (!vid) continue
              
              const variantTotal = Number(v.total_stock ?? v.stock ?? 0)
              const variantAvailable = Number(v.available_quantity ?? v.available ?? variantTotal)
              const derivedPrice = Number(v.effective_price ?? v.price ?? p.base_price ?? 0)
              
              normalized.push({
                id: `stock-${vid}`,
                variantId: vid,
                productId: String(p.id ?? p.pk ?? ''),
                productName: p.name ?? p.title ?? '',
                variantName: [v.storage, v.color].filter(Boolean).join(' ') || 'Default',
                sku: v.sku ?? vid,
                category: p.category_name ?? p.category ?? '',
                price: derivedPrice,
                images: Array.isArray(v.images) ? v.images : v.images ? [v.images] : [],
                thumbnail: (Array.isArray(v.images) && v.images[0]) || p.image || '',
                totalStock: variantTotal,
                available: Math.max(0, variantAvailable),
                reserved: Number(v.reserved_quantity ?? 0),
                lowStockThreshold: Number(v.low_stock_threshold ?? 10),
                lastRestocked: v.last_restocked_at ?? new Date().toISOString(),
              })
            }
          }
        }

        console.log('[Stock Management] Normalized items:', normalized.length)
        set({ stockItems: normalized, loading: false })
      } else {
        console.warn('[Stock Management] Products fetch error:', prodRes.error)
        set({ loading: false })
      }
    } catch (e) {
      console.error('[Stock Management] Failed to fetch stock:', e)
      set({ loading: false })
    }
  },

  __startPolling: (() => {
    if (typeof window === 'undefined') return
    const poll = async () => {
      try {
        await (get().fetchStock as any)()
      } catch (e) {
        // ignore
      }
    }

    poll()
    const iv = setInterval(poll, 30000)

    if ((module as any).hot) {
      ;(module as any).hot.dispose(() => clearInterval(iv))
    }
  })(),

  adjustStock: async (stockId: string, adjustment: number, reason: string, token: string) => {
    try {
      // Extract variant ID from stockId (format: "stock-{variantId}" or "synthetic-{variantId}")
      const variantId = stockId.replace(/^(stock-|synthetic-)/, '')
      
      // Find current item to compute new stock
      const item = get().stockItems.find((i) => i.variantId === variantId || i.id === stockId)
      const current = item ? Number(item.totalStock ?? 0) : 0
      // Clamp new stock to zero minimum to avoid negative values
      const newStock = Math.max(0, current + Number(adjustment))

      // Update ProductVariant directly (backend supports stock field in PATCH)
      const res = await apiClient.updateVariant(token, variantId, { stock: newStock })
      if (!res.error) {
        // Re-fetch to get updated stock from server
        await get().fetchStock(token)
      } else {
        console.error('[Stock Management] Adjust stock failed:', res.error)
      }
    } catch (e) {
      console.error('Failed to adjust stock:', e)
    }
  },

  updateThreshold: async (stockId: string, threshold: number, token: string) => {
    try {
      // Extract variant ID from stockId
      const variantId = stockId.replace(/^(stock-|synthetic-)/, '')
      
      // Update variant's low_stock_threshold (backend supports this field)
      const res = await apiClient.updateVariant(token, variantId, { low_stock_threshold: threshold })
      if (!res.error) {
        // Update local state optimistically
        set((state) => ({
          stockItems: state.stockItems.map((item) =>
            (item.id === stockId || item.variantId === variantId) 
              ? { ...item, lowStockThreshold: threshold } 
              : item
          ),
        }))
      } else {
        console.error('[Stock Management] Update threshold failed:', res.error)
      }
    } catch (e) {
      console.error('Failed to update threshold:', e)
    }
  },

  // Apply a local optimistic adjustment so the UI updates immediately
  applyLocalAdjustment: (stockId: string, adjustment: number) => {
    const variantId = stockId.replace(/^(stock-|synthetic-)/, '')
    set((state) => ({
      stockItems: state.stockItems.map((item) => {
        if (item.id === stockId || item.variantId === variantId) {
          const newTotal = Math.max(0, Number(item.totalStock ?? 0) + Number(adjustment))
          const newAvailable = Math.max(0, Number(item.available ?? 0) + Number(adjustment))
          return { ...item, totalStock: newTotal, available: newAvailable }
        }
        return item
      }),
    }))
  },

  syncWithProducts: () => {
    // No-op for now; call fetchStock with token to sync
  },

  getTotalStock: () => {
    return get().stockItems.reduce((total, item) => total + item.totalStock, 0)
  },

  getLowStockCount: () => {
    return get().stockItems.filter((item) => item.totalStock > 0 && item.totalStock <= item.lowStockThreshold)
      .length
  },

  getOutOfStockCount: () => {
    return get().stockItems.filter((item) => item.totalStock === 0).length
  },
}))
