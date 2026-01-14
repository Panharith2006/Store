import { create } from 'zustand'
import apiClient from '@/lib/api-client'

interface Order {
  id: string | number
  order_number?: string
  status: string
  payment_status?: string
  total: number
  created_at: string
  items?: any[]
}

interface OrdersStore {
  orders: Order[]
  isLoading: boolean
  error: string | null
  
  // Actions
  fetchOrders: (token?: string | null) => Promise<void>
  addOrder: (order: Order) => void
  clearOrders: () => void
}

export const useOrders = create<OrdersStore>((set, get) => ({
  orders: [],
  isLoading: false,
  error: null,

  fetchOrders: async (token) => {
    set({ isLoading: true, error: null })
    try {
      const response = await apiClient.getOrders()
      
      if (response.error) {
        set({ error: response.error, isLoading: false })
      } else {
        const ordersData = Array.isArray(response.data) 
          ? response.data 
          : (response.data as any)?.results || []
        set({ orders: ordersData, isLoading: false })
      }
    } catch (error: any) {
      set({ error: error.message || 'Failed to fetch orders', isLoading: false })
    }
  },

  addOrder: (order) => {
    set((state) => ({ orders: [order, ...state.orders] }))
  },

  clearOrders: () => {
    set({ orders: [], error: null })
  },
}))
