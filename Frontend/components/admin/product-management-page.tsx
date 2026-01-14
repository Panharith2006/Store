"use client"

import { useState, useEffect } from "react"
import { AdminLayout } from "@/components/admin/admin-layout"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useAuth } from "@/contexts/auth-context"
import { useToast } from "@/hooks/use-toast"
import { Plus, RefreshCw, Search, Edit, Ban, CheckCircle, Package } from "lucide-react"
import { ProductFormDialog } from "@/components/admin/product-form-dialog"
import { VariantManagementDialog } from "@/components/admin/variant-management-dialog"
import { ImageUploadDialog } from "@/components/admin/image-upload-dialog"
import { Badge } from "@/components/ui/badge"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"

interface Product {
  id: string
  name: string
  description: string
  brand?: { id: string; name: string } | null
  category?: { id: string; name: string } | null
  brand_name?: string | null
  category_name?: string | null
  launch_date: string | null
  is_active: boolean
  created_at: string
  updated_at: string
  variant_count?: number
  images?: Array<{ id: number; image_url: string; is_primary: boolean }>
}

export function ProductManagementPage() {
  const { token, isAdmin } = useAuth()
  const { toast } = useToast()
  const [products, setProducts] = useState<Product[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState("")
  const [isProductDialogOpen, setIsProductDialogOpen] = useState(false)
  const [isVariantDialogOpen, setIsVariantDialogOpen] = useState(false)
  const [isImageDialogOpen, setIsImageDialogOpen] = useState(false)
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null)
  const [deactivateProduct, setDeactivateProduct] = useState<Product | null>(null)

  const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000/api"

  const fetchProducts = async () => {
    if (!token) return

    setIsLoading(true)
    try {
      // Fetch all products for admin - use large page size to get everything
      const res = await fetch(`${API_BASE}/products/products/?page_size=1000`, {
        headers: {
          Authorization: `Token ${token}`,
        },
        cache: "no-store",
      })

      if (res.ok) {
        const data = await res.json()
        setProducts(data.results || data || [])
      } else {
        toast({
          title: "Error",
          description: "Failed to load products",
          variant: "destructive",
        })
      }
    } catch (error) {
      toast({
        title: "Error",
        description: "Network error",
        variant: "destructive",
      })
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    fetchProducts()
  }, [token])

  const handleDeactivate = async (product: Product) => {
    if (!token) return

    try {
      const res = await fetch(`${API_BASE}/products/products/${product.id}/`, {
        method: "PATCH",
        headers: {
          Authorization: `Token ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ is_active: false }),
      })

      if (res.ok) {
        toast({
          title: "Success",
          description: "Product deactivated successfully",
        })
        fetchProducts()
      } else {
        toast({
          title: "Error",
          description: "Failed to deactivate product",
          variant: "destructive",
        })
      }
    } catch (error) {
      toast({
        title: "Error",
        description: "Network error",
        variant: "destructive",
      })
    }
    setDeactivateProduct(null)
  }

  const handleActivate = async (product: Product) => {
    if (!token) return

    try {
      const res = await fetch(`${API_BASE}/products/products/${product.id}/`, {
        method: "PATCH",
        headers: {
          Authorization: `Token ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ is_active: true }),
      })

      if (res.ok) {
        toast({
          title: "Success",
          description: "Product activated successfully",
        })
        fetchProducts()
      } else {
        toast({
          title: "Error",
          description: "Failed to activate product",
          variant: "destructive",
        })
      }
    } catch (error) {
      toast({
        title: "Error",
        description: "Network error",
        variant: "destructive",
      })
    }
  }

  const filteredProducts = products.filter((product) => {
    const q = searchTerm.toLowerCase()
    const name = product.name?.toLowerCase() || ''
    const brandName = product.brand?.name?.toLowerCase() || product.brand_name?.toLowerCase() || ''
    const categoryName = product.category?.name?.toLowerCase() || product.category_name?.toLowerCase() || ''
    return name.includes(q) || brandName.includes(q) || categoryName.includes(q)
  })

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Product Management</h1>
            <p className="text-muted-foreground">
              Manage products, variants, and images (CRUD operations)
            </p>
          </div>
          <div className="flex gap-2">
            <Button onClick={fetchProducts} variant="outline" size="icon">
              <RefreshCw className="h-4 w-4" />
            </Button>
            <Button onClick={() => {
              setSelectedProduct(null)
              setIsProductDialogOpen(true)
            }}>
              <Plus className="mr-2 h-4 w-4" />
              Add Product
            </Button>
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Products</CardTitle>
            <CardDescription>
              Create, update, and deactivate products. No data deletion (soft delete only).
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="mb-4">
              <div className="relative">
                <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search by name, brand, or category..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-8"
                />
              </div>
            </div>

            {isLoading ? (
              <div className="text-center py-8 text-muted-foreground">Loading products...</div>
            ) : filteredProducts.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">No products found</div>
            ) : (
              <div className="rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>Brand</TableHead>
                      <TableHead>Category</TableHead>
                      <TableHead>Launch Date</TableHead>
                      <TableHead>Variants</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredProducts.map((product) => (
                      <TableRow key={product.id}>
                        <TableCell className="font-medium">{product.name}</TableCell>
                        <TableCell>{product.brand?.name || product.brand_name || "-"}</TableCell>
                        <TableCell>{product.category?.name || product.category_name || "-"}</TableCell>
                        <TableCell>
                          {product.launch_date
                            ? new Date(product.launch_date).toLocaleDateString()
                            : "-"}
                        </TableCell>
                        <TableCell>{product.variant_count || 0}</TableCell>
                        <TableCell>
                          {product.is_active ? (
                            <Badge variant="default">Active</Badge>
                          ) : (
                            <Badge variant="secondary">Inactive</Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setSelectedProduct(product)
                                setIsProductDialogOpen(true)
                              }}
                            >
                              <Edit className="h-4 w-4 mr-1" />
                              Edit
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setSelectedProduct(product)
                                setIsVariantDialogOpen(true)
                              }}
                            >
                              <Package className="h-4 w-4 mr-1" />
                              Variants
                            </Button>
                            {isAdmin && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setSelectedProduct(product)
                                  setIsImageDialogOpen(true)
                                }}
                              >
                                Images
                              </Button>
                            )}
                            {product.is_active ? (
                              <Button
                                variant="destructive"
                                size="sm"
                                onClick={() => setDeactivateProduct(product)}
                              >
                                <Ban className="h-4 w-4 mr-1" />
                                Deactivate
                              </Button>
                            ) : (
                              <Button
                                variant="default"
                                size="sm"
                                onClick={() => handleActivate(product)}
                              >
                                <CheckCircle className="h-4 w-4 mr-1" />
                                Activate
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <ProductFormDialog
        open={isProductDialogOpen}
        onOpenChange={setIsProductDialogOpen}
        product={selectedProduct}
        onSuccess={fetchProducts}
      />

      <VariantManagementDialog
        open={isVariantDialogOpen}
        onOpenChange={setIsVariantDialogOpen}
        product={selectedProduct}
        onSuccess={fetchProducts}
      />

      <ImageUploadDialog
        open={isImageDialogOpen}
        onOpenChange={setIsImageDialogOpen}
        product={selectedProduct}
        onSuccess={fetchProducts}
      />

      <AlertDialog open={!!deactivateProduct} onOpenChange={(open) => !open && setDeactivateProduct(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Deactivate Product</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to deactivate "{deactivateProduct?.name}"? The product will be
              hidden from customers but data will not be deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => deactivateProduct && handleDeactivate(deactivateProduct)}>
              Deactivate
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AdminLayout>
  )
}
