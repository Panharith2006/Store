"use client"

import { useState, useEffect } from "react"
import { AdminLayout } from "@/components/admin/admin-layout"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { BrandsTable } from "@/components/admin/brands-table"
import { BrandDialog } from "@/components/admin/brand-dialog"
import { useAuth } from "@/contexts/auth-context"
import { useToast } from "@/hooks/use-toast"
import { Plus, RefreshCw } from "lucide-react"

interface Brand {
  id: string
  name: string
  description?: string
  created_at?: string
}

export function AdminBrandsPage() {
  const { token } = useAuth()
  const { toast } = useToast()
  const [brands, setBrands] = useState<Brand[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [selectedBrand, setSelectedBrand] = useState<Brand | null>(null)

  const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000/api"

  const fetchBrands = async () => {
    setIsLoading(true)
    try {
      const res = await fetch(`${API_BASE}/products/brands/`, {
        headers: token ? { Authorization: `Token ${token}` } : {},
        cache: "no-store",
      })

      if (res.ok) {
        const data = await res.json()
        setBrands(data.results || data || [])
      } else {
        toast({ title: "Error", description: "Failed to fetch brands", variant: "destructive" })
      }
    } catch (error) {
      console.error("Failed to fetch brands:", error)
      toast({ title: "Error", description: "Network error while fetching brands", variant: "destructive" })
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    fetchBrands()
  }, [token])

  const handleEdit = (brand: Brand) => {
    setSelectedBrand(brand)
    setIsDialogOpen(true)
  }

  const handleDelete = async (id: string) => {
    if (!token) return
    if (!confirm("Are you sure you want to delete this brand?")) return

    try {
      const res = await fetch(`${API_BASE}/products/brands/${id}/`, {
        method: "DELETE",
        headers: { Authorization: `Token ${token}` },
      })

      if (res.ok) {
        toast({ title: "Success", description: "Brand deleted" })
        fetchBrands()
      } else {
        toast({ title: "Error", description: "Failed to delete brand", variant: "destructive" })
      }
    } catch (error) {
      console.error("Failed to delete brand:", error)
      toast({ title: "Error", description: "Network error while deleting brand", variant: "destructive" })
    }
  }

  const handleDialogClose = (refresh?: boolean) => {
    setIsDialogOpen(false)
    setSelectedBrand(null)
    if (refresh) fetchBrands()
  }

  return (
    <AdminLayout>
      <Card>
        <CardHeader className="flex items-center justify-between">
          <div>
            <CardTitle>Brands Management</CardTitle>
            <CardDescription>Manage product brands</CardDescription>
          </div>
          <div className="flex gap-2">
            <Button onClick={fetchBrands} variant="outline" size="sm">
              <RefreshCw className="h-4 w-4 mr-2" />
              Refresh
            </Button>
            <Button onClick={() => setIsDialogOpen(true)} size="sm">
              <Plus className="h-4 w-4 mr-2" />
              New Brand
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <BrandsTable brands={brands} onEdit={handleEdit} onDelete={handleDelete} />
        </CardContent>
      </Card>

      <BrandDialog open={isDialogOpen} brand={selectedBrand} onClose={handleDialogClose} />
    </AdminLayout>
  )
}
