"use client"

import { useEffect } from "react"
import { create } from "zustand"
import apiClient from "@/lib/api-client"
import { useAuth } from "@/contexts/auth-context"

interface FavoritesStore {
  favorites: string[] // product ids
  mapping: Record<string, string> // productId -> favoriteId (backend)
  loading: boolean
  initFromServer: (token?: string | null) => Promise<void>
  toggleFavorite: (productId: string, token?: string | null) => Promise<void>
  clearFavorites: () => void
}

// NO localStorage persistence - favorites are ONLY stored in the database
// This ensures complete user data isolation
export const useFavorites = create<FavoritesStore>((set, get) => ({
  favorites: [],
  mapping: {},
  loading: false,

  initFromServer: async (token) => {
    if (!token) {
      // No token means no user - clear favorites
      set({ favorites: [], mapping: {}, loading: false })
      return
    }
    set({ loading: true })
    try {
      const res = await apiClient.getFavorites(token)
      if (!res.error && Array.isArray(res.data)) {
        const favs: any[] = res.data
        const ids: string[] = []
        const map: Record<string, string> = {}
        for (const f of favs) {
          const pid = f.product?.id ?? f.product_id ?? null
          if (pid) {
            ids.push(String(pid))
            map[String(pid)] = String(f.id)
          }
        }
        set({ favorites: ids, mapping: map })
        console.debug('[useFavorites] Loaded', ids.length, 'favorites from server')
      } else {
        console.warn('[useFavorites] Failed to load favorites:', res.error)
        set({ favorites: [], mapping: {} })
      }
    } catch (e) {
      console.error('[useFavorites] Failed to init from server', e)
      set({ favorites: [], mapping: {} })
    } finally {
      set({ loading: false })
    }
  },

  toggleFavorite: async (productId: string, token?: string | null) => {
    const state = get()

    // Must be authenticated to manage favorites
    if (!token) {
      console.warn('[useFavorites] Cannot toggle favorite without authentication')
      return
    }

    // Authenticated flow: sync with backend
    try {
      // If currently favorited -> remove
      if (state.favorites.includes(productId)) {
        const favId = state.mapping[productId]
        console.debug('[useFavorites] Removing favorite:', productId, 'favId:', favId)
        
        if (favId) {
          const res = await apiClient.removeFavorite(token, favId)
          if (!res.error) {
            set((s) => {
              const next = s.favorites.filter((id) => id !== productId)
              const nextMap = { ...s.mapping }
              delete nextMap[productId]
              console.debug('[useFavorites] Removed favorite successfully')
              return { favorites: next, mapping: nextMap }
            })
          } else {
            console.error('[useFavorites] Failed to remove favorite:', res.error)
            // Refresh from server to get accurate state
            await get().initFromServer(token)
          }
        } else {
          console.warn('[useFavorites] No backend favorite id known, refreshing from server')
          // No backend favorite id known: refresh server list
          await get().initFromServer(token)
        }
        return
      }

      // Not currently favorited -> create backend favorite
      console.debug('[useFavorites] Adding favorite:', productId)
      const res = await apiClient.addFavorite(token, productId)
      if (!res.error && res.data) {
        // res.data is the created favorite object
        const fav = res.data
        const pid = fav.product?.id ?? fav.product_id ?? productId
        const fid = fav.id
        set((s) => ({
          favorites: Array.from(new Set([...s.favorites, String(pid)])),
          mapping: { ...s.mapping, [String(pid)]: String(fid) },
        }))
        console.debug('[useFavorites] Added favorite successfully')
      } else {
        console.error('[useFavorites] Failed to add favorite:', res.error)
        // Refresh from server to get accurate state
        await get().initFromServer(token)
      }
    } catch (e) {
      console.error('[useFavorites] toggleFavorite failed', e)
      // Refresh from server on any error
      if (token) {
        await get().initFromServer(token)
      }
    }
  },

  clearFavorites: () => {
    console.debug('[useFavorites] Clearing all favorites')
    set({ favorites: [], mapping: {} })
  },
}))

// Helper hook that auto-inits server favorites when user logs in
export function useFavoritesSync() {
  const auth = useAuth()
  const store = useFavorites()

  // When token becomes available, initialize from server
  // and when user logs out, clear server mapping but keep local favorites
  useEffect(() => {
    const t = auth.token
    if (t) {
      store.initFromServer(t)
    }
  }, [auth.token])

  return store
}
