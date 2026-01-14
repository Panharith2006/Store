"use client"

import { useState, useEffect } from "react"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import { useToast } from "@/hooks/use-toast"
import { useAuth } from "@/contexts/auth-context"
import { X, Plus } from "lucide-react"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

interface Product {
  id: string
  name: string
}

interface ProductVariant {
  id: string
  sku: string
  product_name: string
}

interface PromotionDialogProps {
  open: boolean
  onClose: (refresh?: boolean) => void
  promotion?: any
}

export function PromotionDialog({ open, onClose, promotion }: PromotionDialogProps) {
  const [loading, setLoading] = useState(false)
  const [products, setProducts] = useState<Product[]>([])
  const [variants, setVariants] = useState<ProductVariant[]>([])
  const { toast } = useToast()

  const [formData, setFormData] = useState({
    name: "",
    discount_type: "percentage" as "percentage" | "fixed",
    discount_value: "",
    start_date: "",
    end_date: "",
    is_active: true,
  })

  const [promotionType, setPromotionType] = useState<"single" | "bundle">("single")
  const [selectedProducts, setSelectedProducts] = useState<string[]>([])
  const [selectedVariants, setSelectedVariants] = useState<string[]>([])
  const [bundleProducts, setBundleProducts] = useState<string[]>([])

  useEffect(() => {
    if (open) {
      fetchProducts()
      fetchVariants()

      if (promotion) {
        // Edit mode - populate form
        setFormData({
          name: promotion.name,
          discount_type: promotion.discount_type,
          discount_value: promotion.discount_value.toString(),
          start_date: promotion.start_date,
          end_date: promotion.end_date,
          is_active: promotion.is_active,
        })

        // Determine promotion type and populate selections
        if (promotion.bundles && promotion.bundles.length > 0) {
          setPromotionType("bundle")
          setBundleProducts(promotion.bundles.map((b: any) => b.required_product_id))
        } else if (promotion.promotion_products && promotion.promotion_products.length > 0) {
          setPromotionType("single")
          const productIds = promotion.promotion_products
            .filter((p: any) => p.product_id)
            .map((p: any) => p.product_id)
          const variantIds = promotion.promotion_products
            .filter((p: any) => p.variant_id)
            .map((p: any) => p.variant_id)
          setSelectedProducts(productIds)
          setSelectedVariants(variantIds)
        }
      } else {
        // Create mode - reset form
        resetForm()
      }
    }
  }, [open, promotion])

    const { token } = useAuth()

  const resetForm = () => {
    setFormData({
      name: "",
      discount_type: "percentage",
      discount_value: "",
      start_date: new Date().toISOString().split("T")[0],
      end_date: "",
      is_active: true,
    })
    setPromotionType("single")
    setSelectedProducts([])
    setSelectedVariants([])
    setBundleProducts([])
  }

  const fetchProducts = async () => {
    try {
      const response = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api"}/products/products/`,
        {
          headers: {
            ...(token ? { Authorization: `Token ${token}` } : {}),
          },
        }
      )
      if (response.ok) {
        const data = await response.json()
        setProducts(data.results || data)
      }
    } catch (error) {
      console.error("Failed to fetch products:", error)
    }
  }

  const fetchVariants = async () => {
    try {
      const response = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api"}/products/variants/`,
        {
          headers: {
            ...(token ? { Authorization: `Token ${token}` } : {}),
          },
        }
      )
      if (response.ok) {
        const data = await response.json()
        setVariants(data.results || data)
      }
    } catch (error) {
      console.error("Failed to fetch variants:", error)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)

    try {
      // Prepare payload based on promotion type
      const payload: any = {
        name: formData.name,
        discount_type: formData.discount_type,
        discount_value: parseFloat(formData.discount_value),
        start_date: formData.start_date,
        end_date: formData.end_date,
        is_active: formData.is_active,
      }

      if (promotionType === "bundle") {
        // Bundle promotion
        payload.bundle_products = bundleProducts
      } else {
        // Single product/variant promotion
        payload.products = selectedProducts
        payload.variants = selectedVariants
      }

      const url = promotion
        ? `${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api"}/products/promotions/${promotion.id}/`
        : `${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api"}/products/promotions/`

      const method = promotion ? "PUT" : "POST"

      const response = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Token ${token}` } : {}),
        },
        body: JSON.stringify(payload),
      })

      if (response.ok) {
        toast({
          title: "Success",
          description: `Promotion ${promotion ? "updated" : "created"} successfully`,
        })
        onClose(true)
      } else {
        // Try to parse JSON error, otherwise fall back to raw text
        let errMsg = 'Failed to save promotion'
        try {
          const error = await response.json()
          errMsg = error.detail || error.error || error.message || JSON.stringify(error) || errMsg
        } catch (e) {
          try {
            const txt = await response.text()
            if (txt) errMsg = txt
          } catch (e2) {
            // ignore
          }
        }
        throw new Error(errMsg)
      }
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to save promotion",
        variant: "destructive",
      })
    } finally {
      setLoading(false)
    }
  }

  const handleProductToggle = (productId: string) => {
    setSelectedProducts((prev) =>
      prev.includes(productId)
        ? prev.filter((id) => id !== productId)
        : [...prev, productId]
    )
  }

  const handleVariantToggle = (variantId: string) => {
    setSelectedVariants((prev) =>
      prev.includes(variantId)
        ? prev.filter((id) => id !== variantId)
        : [...prev, variantId]
    )
  }

  const handleBundleProductToggle = (productId: string) => {
    setBundleProducts((prev) =>
      prev.includes(productId)
        ? prev.filter((id) => id !== productId)
        : [...prev, productId]
    )
  }

  return (
    <Dialog open={open} onOpenChange={() => onClose()}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {promotion ? "Edit Promotion" : "Create New Promotion"}
          </DialogTitle>
          <DialogDescription>
            {promotionType === "bundle"
              ? "Create a bundle deal requiring multiple products in cart"
              : "Create a discount for specific products or variants"}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Basic Info */}
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="name">Promotion Name *</Label>
              <Input
                id="name"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="e.g., iPhone + AirPods Bundle Deal"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="discount_type">Discount Type *</Label>
                <Select
                  value={formData.discount_type}
                  onValueChange={(value: "percentage" | "fixed") =>
                    setFormData({ ...formData, discount_type: value })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="percentage">Percentage (%)</SelectItem>
                    <SelectItem value="fixed">Fixed Amount ($)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="discount_value">
                  Discount Value *{" "}
                  {formData.discount_type === "percentage" ? "(%)" : "($)"}
                </Label>
                <Input
                  id="discount_value"
                  type="number"
                  step="0.01"
                  value={formData.discount_value}
                  onChange={(e) =>
                    setFormData({ ...formData, discount_value: e.target.value })
                  }
                  placeholder={formData.discount_type === "percentage" ? "10" : "50.00"}
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="start_date">Start Date *</Label>
                <Input
                  id="start_date"
                  type="date"
                  value={formData.start_date}
                  onChange={(e) =>
                    setFormData({ ...formData, start_date: e.target.value })
                  }
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="end_date">End Date *</Label>
                <Input
                  id="end_date"
                  type="date"
                  value={formData.end_date}
                  onChange={(e) =>
                    setFormData({ ...formData, end_date: e.target.value })
                  }
                  required
                />
              </div>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="is_active"
                checked={formData.is_active}
                onChange={(e) =>
                  setFormData({ ...formData, is_active: e.target.checked })
                }
                className="rounded"
              />
              <Label htmlFor="is_active" className="cursor-pointer">
                Active (promotion is live)
              </Label>
            </div>
          </div>

          {/* Promotion Type Selector */}
          <div className="space-y-4 border-t pt-4">
            <Label>Promotion Type</Label>
            <Tabs value={promotionType} onValueChange={(v) => setPromotionType(v as any)}>
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="single">Single Product Discount</TabsTrigger>
                <TabsTrigger value="bundle">Bundle Deal</TabsTrigger>
              </TabsList>

              <TabsContent value="single" className="space-y-4">
                <p className="text-sm text-muted-foreground">
                  Select products or variants to apply this discount. Customer gets discount when they buy any of these items.
                </p>

                {/* Products Selection */}
                <div className="space-y-2">
                  <Label>Select Products</Label>
                  <div className="border rounded-lg p-4 max-h-48 overflow-y-auto space-y-2">
                    {products.map((product) => (
                      <div key={product.id} className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          id={`product-${product.id}`}
                          checked={selectedProducts.includes(product.id)}
                          onChange={() => handleProductToggle(product.id)}
                          className="rounded"
                        />
                        <label htmlFor={`product-${product.id}`} className="text-sm cursor-pointer flex-1">
                          {product.name}
                        </label>
                      </div>
                    ))}
                  </div>
                  {selectedProducts.length > 0 && (
                    <p className="text-xs text-muted-foreground">
                      {selectedProducts.length} product(s) selected
                    </p>
                  )}
                </div>

                {/* Variants Selection */}
                <div className="space-y-2">
                  <Label>Or Select Specific Variants</Label>
                  <div className="border rounded-lg p-4 max-h-48 overflow-y-auto space-y-2">
                    {variants.map((variant) => (
                      <div key={variant.id} className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          id={`variant-${variant.id}`}
                          checked={selectedVariants.includes(variant.id)}
                          onChange={() => handleVariantToggle(variant.id)}
                          className="rounded"
                        />
                        <label htmlFor={`variant-${variant.id}`} className="text-sm cursor-pointer flex-1">
                          {variant.product_name} - {variant.sku}
                        </label>
                      </div>
                    ))}
                  </div>
                  {selectedVariants.length > 0 && (
                    <p className="text-xs text-muted-foreground">
                      {selectedVariants.length} variant(s) selected
                    </p>
                  )}
                </div>
              </TabsContent>

              <TabsContent value="bundle" className="space-y-4">
                <p className="text-sm text-muted-foreground">
                  Select products required for this bundle. Customer must have ALL selected products in cart to get discount.
                </p>

                <div className="space-y-2">
                  <Label>Required Products (all must be in cart)</Label>
                  <div className="border rounded-lg p-4 max-h-64 overflow-y-auto space-y-2">
                    {products.map((product) => (
                      <div key={product.id} className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          id={`bundle-${product.id}`}
                          checked={bundleProducts.includes(product.id)}
                          onChange={() => handleBundleProductToggle(product.id)}
                          className="rounded"
                        />
                        <label htmlFor={`bundle-${product.id}`} className="text-sm cursor-pointer flex-1">
                          {product.name}
                        </label>
                      </div>
                    ))}
                  </div>
                  {bundleProducts.length > 0 && (
                    <div className="flex flex-wrap gap-2 mt-2">
                      {bundleProducts.map((productId) => {
                        const product = products.find((p) => p.id === productId)
                        return (
                          <Badge key={productId} variant="secondary" className="gap-1">
                            {product?.name}
                            <X
                              className="h-3 w-3 cursor-pointer"
                              onClick={() => handleBundleProductToggle(productId)}
                            />
                          </Badge>
                        )
                      })}
                    </div>
                  )}
                  {bundleProducts.length >= 2 ? (
                    <p className="text-xs text-green-600">
                      ✓ Bundle configured: requires {bundleProducts.length} products
                    </p>
                  ) : (
                    <p className="text-xs text-amber-600">
                      ⚠ Bundle requires at least 2 products
                    </p>
                  )}
                </div>
              </TabsContent>
            </Tabs>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onClose()} disabled={loading}>
              Cancel
            </Button>
            <Button type="submit" disabled={loading}>
              {loading ? "Saving..." : promotion ? "Update Promotion" : "Create Promotion"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
