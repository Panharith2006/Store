/**
 * Cart Hook with Price Locking
 * 
 * Features:
 * - Automatic price locking when items are added
 * - Show price changes (locked vs current price)
 * - Update quantities
 * - Remove items
 * - Clear cart
 * - Fetch cart from backend
 */

import { create } from 'zustand'
import apiClient from '@/lib/api-client'

export interface CartItemData {
  id: number
  variant_id: string
  variant_sku: string
  product_id: string
  product_name: string
  storage?: string
  color?: string
  quantity: number
  locked_price: number | string
  price_locked_at: string
  current_price: number | string | null
  variant_image?: string
  total_price: number
}

export interface BackendCart {
  id: number
  items: CartItemData[]
  total_items: number
  total_price: string
  user_id?: number
  session_key?: string
  created_at: string
  updated_at: string
}

interface CartStore {
  backendCart: BackendCart | null
  isLoading: boolean
  error: string | null
  _normalizeBackendCart?: (raw: any) => any
  
  // Actions
  fetchCart: (token?: string | null) => Promise<void>
  addItem: (
    product: any,
    variant: any,
    quantity: number,
    token?: string | null
  ) => Promise<void>
  updateItemQuantity: (itemId: number, quantity: number, token?: string | null) => Promise<void>
  removeItem: (productId: string, variantId: string, token?: string | null) => Promise<void>
  clearCart: (token?: string | null) => Promise<void>
  getTotalItems: () => number
  getTotalPrice: () => number
}

export const useCart = create<CartStore>((set, get) => ({
  backendCart: null,
  isLoading: false,
  error: null,

  // Helper to normalize backend cart payload to frontend-friendly shape
  // Re-uses the same logic as in fetchCart so all actions produce consistent items
  _normalizeBackendCart: (raw: any) => {
    if (!raw) return raw
    try {
      const items = (raw.items || []).map((it: any) => {
        const product = it.product || {}
        const variant = it.variant || {}

        let variantImage: string | undefined = undefined
        if (variant.images && Array.isArray(variant.images) && variant.images.length > 0) {
          variantImage = variant.images[0]
        } else if (product.image) {
          variantImage = product.image
        } else if (product.images && Array.isArray(product.images) && product.images.length > 0) {
          variantImage = product.images[0]
        }

        return {
          id: it.id,
          variant_id: it.variant_id || variant.id,
          variant_sku: variant.sku || it.variant_sku || '',
          product_id: it.product_id || product.id,
          product_name: product.name || it.product_name || '',
          storage: variant.storage || it.storage,
          color: variant.color || it.color,
          quantity: it.quantity,
          locked_price: typeof it.locked_price === 'number' ? it.locked_price : parseFloat(String(it.locked_price || 0)),
          price_locked_at: it.price_locked_at,
          current_price: (variant.effective_price !== undefined && variant.effective_price !== null) ? parseFloat(String(variant.effective_price)) : (it.price !== undefined ? parseFloat(String(it.price)) : null),
          variant_image: variantImage,
          total_price: typeof it.total_price === 'number' ? it.total_price : parseFloat(String(it.total_price || 0)),
          created_at: it.created_at,
          updated_at: it.updated_at,
        }
      })
      return { ...raw, items }
    } catch (err) {
      return raw
    }
  },

  fetchCart: async (token) => {
    set({ isLoading: true, error: null })
    try {
      const response = await apiClient.getCart()
      if (response.error) {
        set({ error: response.error, isLoading: false })
      } else {
        // Normalize items so frontend can rely on consistent fields
        const raw = response.data
        try {
          const items = (raw.items || []).map((it: any) => {
            const product = it.product || {}
            const variant = it.variant || {}

            // Prefer variant image, fallback to product image or first of images arrays
            let variantImage: string | undefined = undefined
            if (variant.images && Array.isArray(variant.images) && variant.images.length > 0) {
              variantImage = variant.images[0]
            } else if (product.image) {
              variantImage = product.image
            } else if (product.images && Array.isArray(product.images) && product.images.length > 0) {
              variantImage = product.images[0]
            }

            return {
              id: it.id,
              variant_id: it.variant_id || variant.id,
              variant_sku: variant.sku || it.variant_sku || '',
              product_id: it.product_id || product.id,
              product_name: product.name || it.product_name || '',
              storage: variant.storage || it.storage,
              color: variant.color || it.color,
              quantity: it.quantity,
              locked_price: typeof it.locked_price === 'number' ? it.locked_price : parseFloat(String(it.locked_price || 0)),
              price_locked_at: it.price_locked_at,
              current_price: (variant.effective_price !== undefined && variant.effective_price !== null) ? parseFloat(String(variant.effective_price)) : (it.price !== undefined ? parseFloat(String(it.price)) : null),
              variant_image: variantImage,
              total_price: typeof it.total_price === 'number' ? it.total_price : parseFloat(String(it.total_price || 0)),
              created_at: it.created_at,
              updated_at: it.updated_at,
            }
          })
          const normalized = { ...raw, items }
          set({ backendCart: normalized, isLoading: false })
        } catch (err) {
          // Fallback if mapping fails
          set({ backendCart: response.data, isLoading: false })
        }
      }
    } catch (error: any) {
      set({ error: error.message || 'Failed to fetch cart', isLoading: false })
    }
  },

  addItem: async (product, variant, quantity, token) => {
    set({ isLoading: true, error: null })
    try {
      const response = await apiClient.addToCart({
        product_id: product.id,
        variant_id: variant.id,
        quantity,
      })
      
      if (response.error) {
        set({ error: response.error, isLoading: false })
        throw new Error(response.error)
      } else {
        const normalized = (get() as any)._normalizeBackendCart(response.data)
        set({ backendCart: normalized, isLoading: false })
      }
    } catch (error: any) {
      set({ error: error.message || 'Failed to add item', isLoading: false })
      throw error
    }
  },

  updateItemQuantity: async (itemId, quantity, token) => {
    set({ isLoading: true, error: null })
    try {
      const response = await apiClient.updateCartItem({ item_id: itemId, quantity })
      
      if (response.error) {
        set({ error: response.error, isLoading: false })
        throw new Error(response.error)
      } else {
        const normalized = (get() as any)._normalizeBackendCart(response.data)
        set({ backendCart: normalized, isLoading: false })
      }
    } catch (error: any) {
      set({ error: error.message || 'Failed to update item', isLoading: false })
      throw error
    }
  },

  removeItem: async (productId, variantId, token) => {
    set({ isLoading: true, error: null })
    try {
      const response = await apiClient.removeFromCart(productId, variantId)
      
      if (response.error) {
        set({ error: response.error, isLoading: false })
        throw new Error(response.error)
      } else {
        const normalized = (get() as any)._normalizeBackendCart(response.data)
        set({ backendCart: normalized, isLoading: false })
      }
    } catch (error: any) {
      set({ error: error.message || 'Failed to remove item', isLoading: false })
      throw error
    }
  },

  clearCart: async (token) => {
    set({ isLoading: true, error: null })
    try {
      const response = await apiClient.clearCart()
      
      if (response.error) {
        set({ error: response.error, isLoading: false })
        throw new Error(response.error)
      } else {
        const normalized = (get() as any)._normalizeBackendCart(response.data)
        set({ backendCart: normalized, isLoading: false })
      }
    } catch (error: any) {
      set({ error: error.message || 'Failed to clear cart', isLoading: false })
      throw error
    }
  },

  getTotalItems: () => {
    const { backendCart } = get()
    return backendCart?.total_items || 0
  },

  getTotalPrice: () => {
    const { backendCart } = get()
    return backendCart ? parseFloat(backendCart.total_price) : 0
  },
}))
