/**
 * API Client for Electric Store Management System
 * Centralized API configuration and error handling
 * 
 * Backend API Structure:
 * - /api/products/ - Product, Variant, Category, Brand, Promotion, Favorites
 * - /api/cart/ - Cart and CartItem management
 * - /api/orders/ - Order management and payment
 * - /api/users/ - User authentication and profile
 * - /api/inventory/ - Stock management (admin)
 */

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://127.0.0.1:8000/api'

export interface ApiResponse<T = any> {
  data: T | null
  error: string | null
  status: number
}

class ApiClient {
  private baseURL: string

  constructor(baseURL: string) {
    this.baseURL = baseURL
  }

  // Generic request methods
  async post<T>(endpoint: string, data?: any, headers?: any): Promise<ApiResponse<T>> {
    return this.request<T>(endpoint, {
      method: 'POST',
      body: data ? JSON.stringify(data) : undefined,
      headers,
    })
  }

  async get<T>(endpoint: string, options?: { params?: Record<string, any>; headers?: any }): Promise<ApiResponse<T>> {
    const { params, headers } = options || {}
    let urlEndpoint = endpoint
    if (params && Object.keys(params).length > 0) {
      const esc = encodeURIComponent
      const query = Object.keys(params)
        .map(k => `${esc(k)}=${esc(String(params[k]))}`)
        .join('&')
      // Append query string to endpoint
      urlEndpoint = endpoint.includes('?') ? `${endpoint}&${query}` : `${endpoint}?${query}`
    }
    return this.request<T>(urlEndpoint, { method: 'GET', headers })
  }

  private async request<T>(
    endpoint: string,
    options: RequestInit = {}
  ): Promise<ApiResponse<T>> {
    try {
      const url = `${this.baseURL}${endpoint}`
      const headers: any = {
        'Content-Type': 'application/json',
        ...options.headers,
      }
      
      // Only auto-attach token for protected endpoints (not public auth endpoints)
      const publicEndpoints = ['/users/send-otp/', '/users/register/', '/users/login/']
      const isPublicEndpoint = publicEndpoints.some(ep => endpoint.includes(ep))
      
      if (!isPublicEndpoint) {
        try {
          if (typeof window !== 'undefined' && !headers.Authorization && !headers.authorization) {
            const getCookie = (name: string) => {
              const match = document.cookie.match(new RegExp('(^| )' + name + '=([^;]+)'))
              return match ? decodeURIComponent(match[2]) : null
            }
            const token = getCookie('auth_token')
            if (token) headers.Authorization = `Token ${token}`
          }
        } catch (e) {
          // ignore cookie access errors
        }
      }

      const response = await fetch(url, {
        ...options,
        headers,
      })

      const text = await response.text()
      let data: any = null
      try {
        data = text ? JSON.parse(text) : null
      } catch (e) {
        // not JSON, keep raw text
        data = text
      }

      // Debug: if this is a profile endpoint, surface headers and status
      try {
        if (endpoint.includes('/users/profile/')) {
          console.debug('[ApiClient] Request headers for', endpoint, headers)
        }
      } catch (e) {}

      if (!response.ok) {
        // Surface structured error messages (including field errors returned
        // by DRF) in a readable form so callers see validation details.
        let errMsg: any = response.statusText || `HTTP ${response.status}`
        if (data) {
          if (typeof data === 'string') {
            errMsg = data
          } else if (data.error || data.detail || data.message) {
            errMsg = data.error || data.detail || data.message
          } else {
            // Fallback: stringify the entire error object (field errors)
            try {
              errMsg = JSON.stringify(data)
            } catch (e) {
              errMsg = String(data)
            }
          }
        }

        return {
          data: null,
          error: typeof errMsg === 'string' ? errMsg : JSON.stringify(errMsg),
          status: response.status,
        }
      }

      // Debug: log profile response body for easier troubleshooting
      try {
        if (endpoint.includes('/users/profile/')) {
          console.debug('[ApiClient] Response data for', endpoint, data)
        }
      } catch (e) {}

      return {
        data,
        error: null,
        status: response.status,
      }
    } catch (error: any) {
      return {
        data: null,
        error: error.message || 'Network error',
        status: 0,
      }
    }
  }

  // Products
  async getProduct(id: string) {
    return this.request(`/products/products/${id}/`)
  }

  async getProducts() {
    return this.request('/products/products/')
  }

  async createProduct(token: string, data: any) {
    // Send only stable fields; avoid top-level image/base_price which backend may not persist
    const payload: any = {
      name: data.name,
      description: data.description,
      category: data.category,
      brand: data.brand,
      is_active: data.is_active !== undefined ? data.is_active : true,
    }

    if (data.launch_date) payload.launch_date = data.launch_date
    if (data.initial_stock !== undefined) payload.initial_stock = data.initial_stock

    // Include nested variants if provided (backend will handle VariantPrice/VariantStock creation)
    if (Array.isArray(data.variants) && data.variants.length > 0) {
      payload.variants = data.variants.map((v: any) => ({
        id: v.id || '',
        sku: v.sku || '',
        storage: v.storage || '',
        color: v.color || '',
        price: v.price !== undefined ? Number(v.price) : undefined,
        stock: v.stock !== undefined ? Number(v.stock) : undefined,
        images: Array.isArray(v.images) ? v.images : undefined,
        is_active: v.is_active !== undefined ? v.is_active : true,
      }))
    }

    return this.request('/products/products/', {
      method: 'POST',
      headers: {
        Authorization: `Token ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    })
  }

  async updateProduct(token: string, id: string, data: any) {
    // Send only stable fields; avoid top-level base_price/image which backend may not persist
    const payload: any = {}
    if (data.name !== undefined) payload.name = data.name
    if (data.description !== undefined) payload.description = data.description
    if (data.category !== undefined) payload.category = data.category
    if (data.brand !== undefined) payload.brand = data.brand
    if (data.is_active !== undefined) payload.is_active = data.is_active
    if (data.launch_date !== undefined) payload.launch_date = data.launch_date
    if (data.initial_stock !== undefined) payload.initial_stock = data.initial_stock

    if (Array.isArray(data.variants)) {
      payload.variants = data.variants.map((v: any) => ({
        id: v.id || '',
        sku: v.sku || '',
        storage: v.storage || '',
        color: v.color || '',
        price: v.price !== undefined ? Number(v.price) : undefined,
        stock: v.stock !== undefined ? Number(v.stock) : undefined,
        images: Array.isArray(v.images) ? v.images : undefined,
        is_active: v.is_active !== undefined ? v.is_active : true,
      }))
    }

    return this.request(`/products/products/${id}/`, {
      method: 'PATCH',
      headers: {
        Authorization: `Token ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    })
  }

  async deleteProduct(token: string, id: string) {
    return this.request(`/products/products/${id}/`, {
      method: 'DELETE',
      headers: {
        Authorization: `Token ${token}`,
      },
    })
  }

  async uploadProductImage(token: string | null | undefined, file: File) {
    const formData = new FormData()
    formData.append('image', file)
    
    try {
      const url = `${this.baseURL}/products/upload-image/`
      const headers: any = {}
      if (token) headers.Authorization = `Token ${token}`
      const response = await fetch(url, {
        method: 'POST',
        headers,
        body: formData,
      })

      if (!response.ok) {
        let errorMsg = response.statusText
        try {
          const data = await response.json()
          errorMsg = data.error || errorMsg
        } catch (e) {
          // Response might not be JSON
        }
        return {
          data: null,
          error: errorMsg,
          status: response.status,
        }
      }

      const data = await response.json()
      return {
        data,
        error: null,
        status: response.status,
      }
    } catch (error: any) {
      return {
        data: null,
        error: error.message || 'Upload failed',
        status: 0,
      }
    }
  }

  async deleteProductImage(token: string, imageUrl: string) {
    return this.request('/products/upload-image/', {
      method: 'DELETE',
      headers: {
        Authorization: `Token ${token}`,
      },
      body: JSON.stringify({ url: imageUrl }),
    })
  }

  async getCategories() {
    return this.request('/products/products/categories/')
  }

  async createCategory(token: string, data: any) {
    return this.request('/products/categories/', {
      method: 'POST',
      headers: {
        Authorization: `Token ${token}`,
      },
      body: JSON.stringify(data),
    })
  }

  async updateCategory(token: string, id: string, data: any) {
    return this.request(`/products/categories/${id}/`, {
      method: 'PATCH',
      headers: {
        Authorization: `Token ${token}`,
      },
      body: JSON.stringify(data),
    })
  }

  async deleteCategory(token: string, id: string) {
    return this.request(`/products/categories/${id}/`, {
      method: 'DELETE',
      headers: {
        Authorization: `Token ${token}`,
      },
    })
  }

  async getBrands() {
    return this.request('/products/products/brands/')
  }

  async getProductVariants(productId: string) {
    return this.request(`/products/products/${productId}/variants/`)
  }

  // Variant prices (admin)
  async getVariantPrices(variantId?: string) {
    const params = variantId ? `?variant=${variantId}` : ''
    return this.request(`/products/variant-prices/${params}`)
  }

  async createVariantPrice(token: string, data: any) {
    return this.request('/products/variant-prices/', {
      method: 'POST',
      headers: { Authorization: `Token ${token}` },
      body: JSON.stringify(data),
    })
  }

  async updateVariantPrice(token: string, id: string, data: any) {
    return this.request(`/products/variant-prices/${id}/`, {
      method: 'PATCH',
      headers: { Authorization: `Token ${token}` },
      body: JSON.stringify(data),
    })
  }

  async deleteVariantPrice(token: string, id: string) {
    return this.request(`/products/variant-prices/${id}/`, {
      method: 'DELETE',
      headers: { Authorization: `Token ${token}` },
    })
  }

  async updateVariant(token: string, variantId: string, data: any) {
    const headers: any = {}
    if (token) headers.Authorization = `Token ${token}`
    return this.request(`/products/variants/${variantId}/`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify(data),
    })
  }

  async createVariant(token: string, data: any) {
    const headers: any = {
      Authorization: `Token ${token}`,
    }
    return this.request(`/products/variants/`, {
      method: 'POST',
      headers,
      body: JSON.stringify(data),
    })
  }

  // Cart - matches backend cart/urls.py and cart/views.py
  async getCart() {
    return this.request('/cart/')
  }

  async addToCart(data: { product_id: string | number; variant_id: string | number; quantity: number }) {
    return this.request('/cart/add_item/', {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async updateCartItem(data: { item_id: number; quantity: number }) {
    return this.request('/cart/update_item/', {
      method: 'PATCH',
      body: JSON.stringify(data),
    })
  }

  async removeFromCart(productId: string | number, variantId: string | number) {
    return this.request(`/cart/remove_item/?product_id=${productId}&variant_id=${variantId}`, {
      method: 'DELETE',
    })
  }

  async clearCart() {
    return this.request('/cart/clear/', {
      method: 'POST',
    })
  }

  async lockCartPrices() {
    return this.request('/cart/lock_prices/', {
      method: 'POST',
    })
  }

  async getCartSummary() {
    return this.request('/cart/summary/')
  }

  // Stripe Checkout - matches backend orders/stripe_views.py
  async createCheckoutSession() {
    return this.request('/orders/create-checkout-session/', {
      method: 'POST',
    })
  }

  async createCheckoutSessionForOrder(orderId: string | number) {
    return this.request('/orders/create-checkout-session-for-order/', {
      method: 'POST',
      body: JSON.stringify({ order_id: orderId }),
    })
  }

  async createPaymentIntent(data: { order_id: string | number; amount: number }) {
    return this.request('/orders/create-payment-intent/', {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  // Orders
  async getOrders(token?: string) {
    const headers: any = {}
    if (token) headers.Authorization = `Token ${token}`
    return this.request('/orders/orders/', { headers })
  }

  async getOrder(id: string) {
    return this.request(`/orders/orders/${id}/`)
  }

  async createOrder(data: any) {
    return this.request('/orders/orders/', {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async cancelOrder(id: string) {
    return this.request(`/orders/orders/${id}/cancel/`, {
      method: 'POST',
    })
  }

  // Users & Auth
  async sendOTP(data: { email: string; purpose?: string }) {
    return this.request('/users/send-otp/', {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async register(data: { 
    email: string
    username: string
    password: string  // Ignored by backend (uses passwordless OTP)
    otp: string
    // phone is handled separately in profile updates
  }) {
    return this.request('/users/register/', {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async login(data: { email: string; password?: string; otp?: string }) {
    return this.request('/users/login/', {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async getProfile(token?: string | null) {
    const headers: any = {}
    if (token) {
      headers.Authorization = `Token ${token}`
    }
    // If no token provided, the request() method will auto-attach from localStorage
    return this.request('/users/profile/', { headers })
  }

  async updateProfile(token: string | null | undefined, data: any) {
    const headers: any = {}
    if (token) {
      headers.Authorization = `Token ${token}`
    }
    // If no token provided, the request() method will auto-attach from localStorage
    return this.request('/users/profile/', {
      method: 'PATCH',
      headers,
      body: JSON.stringify(data),
    })
  }

  // Favorites - matches backend products/urls.py
  async getFavorites(token: string) {
    return this.request('/products/favorites/', {
      headers: {
        Authorization: `Token ${token}`,
      },
    })
  }

  async addFavorite(token: string, productId: string | number) {
    return this.request('/products/favorites/', {
      method: 'POST',
      headers: {
        Authorization: `Token ${token}`,
      },
      body: JSON.stringify({ product_id: productId }),
    })
  }

  async removeFavorite(token: string, id: string | number) {
    return this.request(`/products/favorites/${id}/`, {
      method: 'DELETE',
      headers: {
        Authorization: `Token ${token}`,
      },
    })
  }

  // Stock Management (Admin with optional token for read access)
  async getStock(token?: string) {
    const headers: any = {}
    if (token) {
      headers.Authorization = `Token ${token}`
    }
    return this.request('/inventory/stock/', { headers })
  }

  async adjustStock(token: string, stockId: string, adjustment: number, reason?: string) {
    return this.request(`/inventory/stock/${stockId}/adjust/`, {
      method: 'POST',
      headers: { Authorization: `Token ${token}` },
      body: JSON.stringify({ adjustment, reason: reason || 'Manual adjustment' }),
    })
  }

  async updateStockThreshold(token: string, stockId: string, threshold: number) {
    return this.request(`/inventory/stock/${stockId}/`, {
      method: 'PATCH',
      headers: { Authorization: `Token ${token}` },
      body: JSON.stringify({ low_stock_threshold: threshold }),
    })
  }

  async getLowStock(token: string) {
    return this.request('/inventory/stock/low_stock/', {
      headers: { Authorization: `Token ${token}` },
    })
  }

  async getOutOfStock(token: string) {
    return this.request('/inventory/stock/out_of_stock/', {
      headers: { Authorization: `Token ${token}` },
    })
  }

  // Stock Import Management (Warehouse-style workflow)
  async createStockImport(token: string, data: { supplier?: string; notes?: string; items: Array<{ variant: string; quantity: number; unit_cost?: number }> }) {
    return this.request('/inventory/stock-imports/', {
      method: 'POST',
      headers: { Authorization: `Token ${token}` },
      body: JSON.stringify(data),
    })
  }

  async getStockImports(token: string, status?: 'pending' | 'received' | 'cancelled') {
    const params = status ? `?status=${status}` : ''
    return this.request(`/inventory/stock-imports/${params}`, {
      headers: { Authorization: `Token ${token}` },
    })
  }

  async getStockImport(token: string, importId: string) {
    return this.request(`/inventory/stock-imports/${importId}/`, {
      headers: { Authorization: `Token ${token}` },
    })
  }

  async receiveStockImport(token: string, importId: string) {
    return this.request(`/inventory/stock-imports/${importId}/receive/`, {
      method: 'POST',
      headers: { Authorization: `Token ${token}` },
    })
  }

  async cancelStockImport(token: string, importId: string) {
    return this.request(`/inventory/stock-imports/${importId}/`, {
      method: 'DELETE',
      headers: { Authorization: `Token ${token}` },
    })
  }
}

export const apiClient = new ApiClient(API_BASE_URL)
export default apiClient
