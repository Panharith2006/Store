"use client"

import { create } from "zustand"
import { persist } from "zustand/middleware"
import { apiClient } from "@/lib/api-client"

/* =======================
   Types
======================= */

export interface Category {
  id: string
  name: string
  description: string
  productCount?: number
}

interface CategoriesState {
  categories: Category[]
  loading: boolean
  error: string | null

  setCategories: (categories: Category[]) => void
  resetCategories: () => void

  addCategory: (
    category: Omit<Category, "id" | "productCount">,
    token: string
  ) => Promise<void>

  updateCategory: (
    id: string,
    category: Omit<Category, "id" | "productCount">,
    token: string
  ) => Promise<void>

  deleteCategory: (id: string, token: string) => Promise<void>
}

/* =======================
   Store
======================= */

export const useCategories = create<CategoriesState>()(
  persist(
    (set, get) => ({
      categories: [],
      loading: false,
      error: null,

      /* ---------- helpers ---------- */

      setCategories: (categories) => {
        set({ categories })
      },

      resetCategories: () => {
        set({ categories: [], loading: false, error: null })
      },

      /* ---------- CRUD ---------- */

      addCategory: async (category, token) => {
        if (!token) throw new Error("Authentication required")

        set({ loading: true, error: null })

        try {
          const res = await apiClient.createCategory(token, category)
          if (!res || res.error || !res.data) {
            throw new Error(res?.error?.message || "Failed to create category")
          }

          const c = res.data
          const created: Category = {
            id: String(c.id ?? c.pk ?? c.slug ?? c.name),
            name: c.name,
            description: c.description ?? "",
            productCount: c.product_count ?? 0,
          }

          set((state) => ({
            categories: [
              ...state.categories.filter((cc) => cc.id !== created.id),
              created,
            ],
            loading: false,
          }))
        } catch (err: any) {
          set({ error: err.message, loading: false })
          throw err
        }
      },

      updateCategory: async (id, category, token) => {
        if (!token) throw new Error("Authentication required")

        set({ loading: true, error: null })

        try {
          const res = await apiClient.updateCategory(token, id, category)
          if (!res || res.error || !res.data) {
            throw new Error(res?.error?.message || "Failed to update category")
          }

          const c = res.data
          const updated: Category = {
            id: String(c.id ?? c.pk ?? c.slug ?? c.name),
            name: c.name,
            description: c.description ?? "",
            productCount: c.product_count ?? 0,
          }

          set((state) => ({
            categories: state.categories.map((cc) =>
              cc.id === id ? updated : cc
            ),
            loading: false,
          }))
        } catch (err: any) {
          set({ error: err.message, loading: false })
          throw err
        }
      },

      deleteCategory: async (id, token) => {
        if (!token) throw new Error("Authentication required")

        set({ loading: true, error: null })

        try {
          const res = await apiClient.deleteCategory(token, id)
          if (!res || res.error) {
            throw new Error(res?.error?.message || "Failed to delete category")
          }

          set((state) => ({
            categories: state.categories.filter((c) => c.id !== id),
            loading: false,
          }))
        } catch (err: any) {
          set({ error: err.message, loading: false })
          throw err
        }
      },
    }),
    {
      name: "categories-storage",
    }
  )
)

/* =======================
   Initialization
======================= */

export async function initCategories(token?: string) {
  if (!token) return

  const { setCategories } = useCategories.getState()

  try {
    const res = await apiClient.getCategories(token)

    if (res && !res.error && Array.isArray(res.data)) {
      const categories: Category[] = res.data.map((c: any) => ({
        id: String(c.id ?? c.pk ?? c.slug ?? c.name),
        name: c.name ?? "",
        description: c.description ?? "",
        productCount:
          typeof c.product_count === "number"
            ? c.product_count
            : c.productCount ?? 0,
      }))

      setCategories(categories)
    }
  } catch (e) {
    console.error("Failed to init categories", e)
  }
}
