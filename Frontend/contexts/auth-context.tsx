"use client"

import { createContext, useContext, useState, useEffect, ReactNode } from 'react'
import apiClient from '@/lib/api-client'
import { useOrders } from '@/hooks/use-orders'

interface User {
  id: string
  username: string
  email: string
  role: 'ADMIN' | 'USER'
  is_admin: boolean
  email_verified: boolean
  phone_number?: string
  date_of_birth?: string
    address_line1?: string
    address_line2?: string
    city?: string
    state?: string
    postal_code?: string
    country?: string
  created_at?: string
  updated_at?: string
}

interface AuthContextType {
  user: User | null
  token: string | null
  loading: boolean
  login: (email: string, otp: string) => Promise<any>
  register: (data: RegisterData) => Promise<any>
  logout: () => void
  isAuthenticated: boolean
  isAdmin: boolean
  updateUser?: (user: User) => void
}

interface RegisterData {
  email: string
  username: string
  password: string // Ignored by backend (passwordless OTP auth)
  otp: string
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [token, setToken] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  // Load user from database on mount
  useEffect(() => {
    const loadUser = async () => {
      const getCookie = (name: string) => {
        if (typeof document === 'undefined') return null
        const match = document.cookie.match(new RegExp('(^| )' + name + '=([^;]+)'))
        return match ? decodeURIComponent(match[2]) : null
      }

      // Always prefer the cookie for production-safe authentication persistence
      const cookieToken = getCookie('auth_token')
      console.debug('[AuthProvider] Token used to load profile (from cookie):', cookieToken)

      if (cookieToken) {
        setToken(cookieToken)
        try {
          const res = await apiClient.getProfile(cookieToken)
          console.debug('[AuthProvider] Profile response:', res)
          if (res && !res.error && res.data) {
            setUser(res.data as any)
            console.debug('[AuthProvider] User loaded from database:', res.data)
          }
        } catch (e) {
          console.error('[AuthProvider] Failed to load user:', e)
        }
      }
      setLoading(false)
    }
    loadUser()
  }, [])

  // local orders store actions
  const ordersStore = useOrders()

  const login = async (email: string, otp: string) => {
    const response = await apiClient.login({ email, otp })

    if (response.error || !response.data) {
      return response
    }

    const { user: userData, token: authToken } = response.data as any

    setUser(userData)
    setToken(authToken)
    // Persist only in cookie for production safety (no localStorage)
    document.cookie = `auth_token=${authToken}; Path=/; Max-Age=${7 * 24 * 60 * 60}`
    document.cookie = `auth_role=${encodeURIComponent(userData.role || (userData.is_admin ? 'ADMIN' : 'USER'))}; Path=/; Max-Age=${7 * 24 * 60 * 60}`

    // Refresh orders for the newly authenticated user so we don't show
    // another user's persisted orders from localStorage
    try {
      // ensure localStorage has latest token before fetching
      await ordersStore.fetchOrders(authToken)
    } catch (e) {
      console.error('[AuthProvider] Failed to refresh orders after login', e)
    }
    
    // Clear and re-initialize favorites from server for logged-in user
    try {
      const { useFavorites } = require('@/hooks/use-favorites')
      useFavorites.getState().clearFavorites()
      await useFavorites.getState().initFromServer(authToken)
    } catch (e) {
      console.error('[AuthProvider] Failed to refresh favorites after login', e)
    }

    return response
  }
  

  const register = async (data: RegisterData) => {
    const response = await apiClient.register(data)

    if (response.error || !response.data) {
      // Only log detailed response in non-production environments
      if (process.env.NODE_ENV !== 'production') {
        // eslint-disable-next-line no-console
        console.error('Registration error:', response)
      }

      // Normalize the error we return to the caller so UI never receives
      // a raw empty object. Prefer structured `response.error` when present,
      // otherwise try common DRF error shapes or fallback message.
      const message =
        (typeof response.error === 'string' && response.error) ||
        (response.data && (response.data as any).error) ||
        (response.data && (response.data as any).detail) ||
        'Registration failed'

      return { error: message, data: null, status: response.status }
    }

    const { user: userData, token: authToken } = response.data as any

    // Clear all previous user data BEFORE setting new user
    try {
      const { useFavorites } = require('@/hooks/use-favorites')
      useFavorites.getState().clearFavorites()
    } catch (e) {
      console.error('[AuthProvider] Failed to clear favorites on register', e)
    }
    
    try {
      const { useCart } = require('@/hooks/use-cart')
      useCart.setState({ backendCart: null, error: null }, true)
    } catch (e) {
      console.error('[AuthProvider] Failed to clear cart on register', e)
    }

    setUser(userData)
    setToken(authToken)
    // Persist only in cookie for production safety (no localStorage)
    document.cookie = `auth_token=${authToken}; Path=/; Max-Age=${7 * 24 * 60 * 60}`
    document.cookie = `auth_role=${encodeURIComponent(userData.role || (userData.is_admin ? 'ADMIN' : 'USER'))}; Path=/; Max-Age=${7 * 24 * 60 * 60}`

    // Refresh orders and favorites for the newly registered user
    try {
      await ordersStore.fetchOrders(authToken)
    } catch (e) {
      console.error('[AuthProvider] Failed to refresh orders after register', e)
    }
    
    // Initialize favorites from server for new user
    try {
      const { useFavorites } = require('@/hooks/use-favorites')
      await useFavorites.getState().initFromServer(authToken)
    } catch (e) {
      console.error('[AuthProvider] Failed to init favorites after register', e)
    }

    return response
  }

  const logout = () => {
    setUser(null)
    setToken(null)
    // Clear persisted orders when logging out
    try {
      ;(useOrders as any).setState({ orders: [] }, true)
    } catch (e) {
      console.error('[AuthProvider] Failed to clear orders on logout', e)
    }
    // Clear cart state when logging out to prevent data leakage
    try {
      const { useCart } = require('@/hooks/use-cart')
      useCart.setState({ backendCart: null, error: null }, true)
    } catch (e) {
      console.error('[AuthProvider] Failed to clear cart on logout', e)
    }
    // Clear favorites when logging out to prevent data leakage
    try {
      const { useFavorites } = require('@/hooks/use-favorites')
      useFavorites.getState().clearFavorites()
    } catch (e) {
      console.error('[AuthProvider] Failed to clear favorites on logout', e)
    }
    // Clear cookie-based auth token
    document.cookie = 'auth_token=; Path=/; Max-Age=0'
    document.cookie = 'auth_role=; Path=/; Max-Age=0'
    window.location.href = '/login'
  }

  const updateUser = (userData: User) => {
    // Debug: log when auth context user is updated so UI components can diagnose
    console.debug('[AuthProvider] updateUser called with:', userData)
    setUser(userData)
    document.cookie = `auth_role=${encodeURIComponent(userData.role || (userData.is_admin ? 'ADMIN' : 'USER'))}; Path=/; Max-Age=${7 * 24 * 60 * 60}`
  }

  const value = {
    user,
    token,
    loading,
    login,
    register,
    logout,
    updateUser,
    isAuthenticated: !!user && !!token,
    isAdmin: user?.is_admin || user?.role === 'ADMIN' || false,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
