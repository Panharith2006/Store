"use client"

import { useState, useEffect } from "react"
import { useAuth } from "@/contexts/auth-context"
import { useToast } from "@/hooks/use-toast"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Loader2 } from "lucide-react"

interface Product {
  id: string
  name: string
  description: string
  brand: { id: string; name: string }
  category: { id: string; name: string }
  launch_date: string | null
  is_active: boolean
}

interface Brand {
  id: string
  name: string
}

interface Category {
  id: string
  name: string
}

interface ProductFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  product: Product | null
  onSuccess: () => void
}

export function ProductFormDialog({
  open,
  onOpenChange,
  product,
  onSuccess,
}: ProductFormDialogProps) {
  const { token } = useAuth()
  const { toast } = useToast()
  const [isLoading, setIsLoading] = useState(false)
  const [brands, setBrands] = useState<Brand[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [formData, setFormData] = useState({
    name: "",
    description: "",
    brand: "",
    category: "",
    launch_date: "",
  })

  const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000/api"

  useEffect(() => {
    if (open) {
      fetchBrands()
      fetchCategories()
      if (product) {
        setFormData({
          name: product.name,
          description: product.description,
          brand: product.brand?.name || "",
          category: product.category?.name || "",
          launch_date: product.launch_date || "",
        })
        // Ensure current product brand/category are present in options
        if (product.brand && !brands.find((b) => b.id === product.brand.id)) {
          setBrands((prev) => [product.brand, ...prev])
        }
        if (product.category && !categories.find((c) => c.id === product.category.id)) {
          setCategories((prev) => [product.category, ...prev])
        }
      } else {
        setFormData({
          name: "",
          description: "",
          brand: "",
          category: "",
          launch_date: "",
        })
      }
    }
    // Re-run when token changes so fetchBrand/fetchCategories run once token is available
  }, [open, product, token])

  const fetchBrands = async () => {
    if (!token) return
    try {
      const res = await fetch(`${API_BASE}/products/brands/`, {
        headers: { Authorization: `Token ${token}` },
      })
      if (res.ok) {
        const data = await res.json()
        setBrands(data.results || data || [])
      }
    } catch (error) {
      console.error("Failed to fetch brands:", error)
    }
  }

  const fetchCategories = async () => {
    if (!token) return
    try {
      const res = await fetch(`${API_BASE}/products/categories/`, {
        headers: { Authorization: `Token ${token}` },
      })
      if (res.ok) {
        const data = await res.json()
        setCategories(data.results || data || [])
      }
    } catch (error) {
      console.error("Failed to fetch categories:", error)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!token) return

    if (!formData.name || !formData.brand || !formData.category) {
      toast({
        title: "Validation Error",
        description: "Name, brand, and category are required",
        variant: "destructive",
      })
      return
    }

    setIsLoading(true)
    try {
      const url = product
        ? `${API_BASE}/products/products/${product.id}/`
        : `${API_BASE}/products/products/`
      
      const method = product ? "PUT" : "POST"

      // Build payload using brand/category names for backend compatibility
      const payload: any = {
        name: formData.name,
        description: formData.description,
        brand: formData.brand,
        category: formData.category,
        launch_date: formData.launch_date || null,
      }

      const res = await fetch(url, {
        method,
        headers: {
          Authorization: `Token ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      })

      if (res.ok) {
        toast({
          title: "Success",
          description: product
            ? "Product updated successfully"
            : "Product created successfully",
        })
        onSuccess()
        onOpenChange(false)
      } else {
        const error = await res.json()
        toast({
          title: "Error",
          description: error.detail || "Failed to save product",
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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[600px]">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>{product ? "Edit Product" : "Create Product"}</DialogTitle>
            <DialogDescription>
              {product
                ? "Update product information. Changes will be saved immediately."
                : "Add a new product to the catalog. You can add variants and images after creation."}
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Label htmlFor="name">Product Name *</Label>
              <Input
                id="name"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="e.g., iPhone 15 Pro"
                required
              />
            </div>

            <div className="grid gap-2">
              <Label htmlFor="description">Description</Label>
              <Textarea
                id="description"
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder="Product description..."
                rows={4}
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label htmlFor="brand">Brand *</Label>
                <Select
                  value={formData.brand}
                  onValueChange={(value) => setFormData({ ...formData, brand: value })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select brand" />
                  </SelectTrigger>
                  <SelectContent>
                    {brands.map((brand) => (
                      <SelectItem key={brand.id} value={brand.name}>
                        {brand.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid gap-2">
                <Label htmlFor="category">Category *</Label>
                <Select
                  value={formData.category}
                  onValueChange={(value) => setFormData({ ...formData, category: value })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select category" />
                  </SelectTrigger>
                  <SelectContent>
                    {categories.map((category) => (
                      <SelectItem key={category.id} value={category.name}>
                        {category.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-2">
              <Label htmlFor="launch_date">Launch Date</Label>
              <Input
                id="launch_date"
                type="date"
                value={formData.launch_date}
                onChange={(e) => setFormData({ ...formData, launch_date: e.target.value })}
              />
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isLoading}>
              {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {product ? "Update" : "Create"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
