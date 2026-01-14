"use client"

import { useState, useEffect } from "react"
import { AdminLayout } from "@/components/admin/admin-layout"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { CategoriesTable } from "@/components/admin/categories-table"
import { CategoryDialog } from "@/components/admin/category-dialog"
import { useAuth } from "@/contexts/auth-context"
import { useToast } from "@/hooks/use-toast"
import { Plus, RefreshCw } from "lucide-react"

interface Category {
  id: string
  name: string
  description: string
  product_count?: number
  created_at: string
  updated_at: string
}

export function AdminCategoriesPage() {
  const { token } = useAuth()
  const { toast } = useToast()
  const [categories, setCategories] = useState<Category[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [selectedCategory, setSelectedCategory] = useState<Category | null>(null)

  const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000/api"

  const fetchCategories = async () => {
    setIsLoading(true)
    try {
      const res = await fetch(`${API_BASE}/products/categories/`, {
        headers: token ? { Authorization: `Token ${token}` } : {},
        cache: "no-store",
      })

      if (res.ok) {
        const data = await res.json()
        setCategories(data.results || data || [])
      } else {
        toast({
          title: "Error",
          description: "Failed to fetch categories",
          variant: "destructive",
        })
      }
    } catch (error) {
      console.error("Failed to fetch categories:", error)
      toast({
        title: "Error",
        description: "Network error while fetching categories",
        variant: "destructive",
      })
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    fetchCategories()
  }, [token])

  const handleEdit = (category: Category) => {
    setSelectedCategory(category)
    setIsDialogOpen(true)
  }

  const handleDelete = async (id: string) => {
    if (!token) return
    if (!confirm("Are you sure you want to delete this category?")) return

    try {
      const res = await fetch(`${API_BASE}/products/categories/${id}/`, {
        method: "DELETE",
        headers: {
          Authorization: `Token ${token}`,
        },
      })

      if (res.ok) {
        toast({
          title: "Success",
          description: "Category deleted successfully",
        })
        fetchCategories()
      } else {
        toast({
          title: "Error",
          description: "Failed to delete category",
          variant: "destructive",
        })
      }
    } catch (error) {
      console.error("Failed to delete category:", error)
      toast({
        title: "Error",
        description: "Network error while deleting category",
        variant: "destructive",
      })
    }
  }

  const handleDialogClose = (shouldRefresh?: boolean) => {
    setIsDialogOpen(false)
    setSelectedCategory(null)
    if (shouldRefresh) {
      fetchCategories()
    }
  }

  return (
    <AdminLayout>
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Categories Management</CardTitle>
            <CardDescription>Organize products into categories</CardDescription>
          </div>
          <div className="flex gap-2">
            <Button onClick={fetchCategories} variant="outline" size="sm">
              <RefreshCw className="h-4 w-4 mr-2" />
              Refresh
            </Button>
            <Button onClick={() => setIsDialogOpen(true)} size="sm">
              <Plus className="h-4 w-4 mr-2" />
              New Category
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex items-center justify-center py-8">
              <RefreshCw className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : (
            <CategoriesTable
              categories={categories}
              onEdit={handleEdit}
              onDelete={handleDelete}
            />
          )}
        </CardContent>
      </Card>

      <CategoryDialog
        open={isDialogOpen}
        category={selectedCategory}
        onClose={handleDialogClose}
      />
    </AdminLayout>
  )
}
