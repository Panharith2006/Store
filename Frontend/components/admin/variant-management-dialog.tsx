"use client"

import { useState, useEffect } from "react"
import { useAuth } from "@/contexts/auth-context"
import { useToast } from "@/hooks/use-toast"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Plus, Edit, Ban, CheckCircle, Loader2, Image } from "lucide-react"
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
import { VariantImageDialog } from "@/components/admin/variant-image-dialog"
import { VariantPriceDialog } from "@/components/admin/variant-price-dialog"

interface Product {
  id: string
  name: string
}

interface Variant {
  id: string
  sku: string
  storage: string
  color: string
  is_active: boolean
  created_at: string
  stock?: {
    quantity: number
    min_stock_level: number
  }
}

interface VariantManagementDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  product: Product | null
  onSuccess: () => void
}

export function VariantManagementDialog({
  open,
  onOpenChange,
  product,
  onSuccess,
}: VariantManagementDialogProps) {
  const { token, isAdmin } = useAuth()
  const { toast } = useToast()
  const [variants, setVariants] = useState<Variant[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [isMinDialogOpen, setIsMinDialogOpen] = useState(false)
  const [isImageDialogOpen, setIsImageDialogOpen] = useState(false)
  const [isPriceDialogOpen, setIsPriceDialogOpen] = useState(false)
  const [selectedVariant, setSelectedVariant] = useState<Variant | null>(null)
  const [imageVariant, setImageVariant] = useState<Variant | null>(null)
  const [deactivateVariant, setDeactivateVariant] = useState<Variant | null>(null)
  const [minTargetVariant, setMinTargetVariant] = useState<Variant | null>(null)
  const [minLevel, setMinLevel] = useState<string>("0")
  const [inlineEditingId, setInlineEditingId] = useState<string | null>(null)
  const [inlineValue, setInlineValue] = useState<string>("0")
  const [formData, setFormData] = useState({
    sku: "",
    storage: "",
    color: "",
  })

  const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000/api"

  useEffect(() => {
    if (open && product) {
      fetchVariants()
    }
  }, [open, product])

  const fetchVariants = async () => {
    if (!token || !product) return

    setIsLoading(true)
    try {
      // Use the variants viewset list with product filter so admin users receive inactive variants too
      const res = await fetch(`${API_BASE}/products/variants/?product=${product.id}`, {
        headers: { Authorization: `Token ${token}` },
      })

      if (res.ok) {
        const data = await res.json()
        setVariants(data.results || data || [])
      }
    } catch (error) {
      console.error("Failed to fetch variants:", error)
    } finally {
      setIsLoading(false)
    }
  }

  const handleOpenForm = (variant?: Variant) => {
    if (variant) {
      setSelectedVariant(variant)
      setFormData({
        sku: variant.sku,
        storage: variant.storage,
        color: variant.color,
      })
    } else {
      setSelectedVariant(null)
      setFormData({
        sku: "",
        storage: "",
        color: "",
      })
    }
    setIsFormOpen(true)
  }

  const handleSubmitVariant = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!token || !product) return

    if (!formData.sku) {
      toast({
        title: "Validation Error",
        description: "SKU is required",
        variant: "destructive",
      })
      return
    }

    setIsLoading(true)
    try {
      const url = selectedVariant
        ? `${API_BASE}/products/variants/${selectedVariant.id}/`
        : `${API_BASE}/products/variants/`

      const method = selectedVariant ? "PUT" : "POST"

      const payload = selectedVariant
        ? formData
        : { ...formData, product: product.id }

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
          description: selectedVariant
            ? "Variant updated successfully"
            : "Variant created successfully",
        })
        fetchVariants()
        setIsFormOpen(false)
        if (onSuccess) onSuccess()
      } else {
        const error = await res.json()
        toast({
          title: "Error",
          description: error.detail || error.sku?.[0] || "Failed to save variant",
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

  const handleDeactivate = async (variant: Variant) => {
    if (!token) return

    try {
      const res = await fetch(`${API_BASE}/products/variants/${variant.id}/`, {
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
          description: "Variant deactivated successfully",
        })
        fetchVariants()
        if (onSuccess) onSuccess()
      } else {
        toast({
          title: "Error",
          description: "Failed to deactivate variant",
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
    setDeactivateVariant(null)
  }

  const handleActivate = async (variant: Variant) => {
    if (!token) return

    try {
      const res = await fetch(`${API_BASE}/products/variants/${variant.id}/`, {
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
          description: "Variant activated successfully",
        })
        fetchVariants()
        if (onSuccess) onSuccess()
      } else {
        toast({
          title: "Error",
          description: "Failed to activate variant",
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

  const handleSetMinStock = (variant: Variant) => {
    // open modal as before
    setMinTargetVariant(variant)
    setMinLevel(String(variant.stock?.min_stock_level ?? 0))
    setIsMinDialogOpen(true)
  }

  const startInlineEdit = (variant: Variant) => {
    setInlineEditingId(variant.id)
    setInlineValue(String(variant.stock?.min_stock_level ?? 0))
  }

  const cancelInlineEdit = () => {
    setInlineEditingId(null)
    setInlineValue("0")
  }

  const saveInlineEdit = async (variant: Variant) => {
    if (!token) return
    const lvl = parseInt(inlineValue)
    if (isNaN(lvl) || lvl < 0) {
      toast({ title: 'Invalid value', description: 'Please enter a non-negative integer', variant: 'destructive' })
      return
    }
    setIsLoading(true)
    try {
      const res = await fetch(`${API_BASE}/products/variants/${variant.id}/`, {
        method: 'PATCH',
        headers: {
          Authorization: `Token ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ min_stock_level: lvl }),
      })
      if (res.ok) {
        toast({ title: 'Saved', description: 'Min stock level updated' })
        fetchVariants()
        if (onSuccess) onSuccess()
        cancelInlineEdit()
      } else {
        const error = await res.json()
        toast({ title: 'Error', description: error.error || error.detail || 'Failed to update', variant: 'destructive' })
      }
    } catch (err) {
      toast({ title: 'Error', description: 'Network error', variant: 'destructive' })
    } finally {
      setIsLoading(false)
    }
  }

  const submitMinStock = async (e?: React.FormEvent) => {
    e?.preventDefault()
    if (!token || !minTargetVariant) return

    const lvl = parseInt(minLevel)
    if (isNaN(lvl) || lvl < 0) {
      toast({ title: 'Invalid value', description: 'Please enter a non-negative integer', variant: 'destructive' })
      return
    }

    setIsLoading(true)
    try {
      const res = await fetch(`${API_BASE}/products/variants/${minTargetVariant.id}/`, {
        method: 'PATCH',
        headers: {
          Authorization: `Token ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ min_stock_level: lvl }),
      })

      if (res.ok) {
        toast({ title: 'Saved', description: 'Min stock level updated' })
        fetchVariants()
        if (onSuccess) onSuccess()
        setIsMinDialogOpen(false)
        setMinTargetVariant(null)
      } else {
        const error = await res.json()
        toast({ title: 'Error', description: error.error || error.detail || 'Failed to update', variant: 'destructive' })
      }
    } catch (error) {
      toast({ title: 'Error', description: 'Network error', variant: 'destructive' })
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-[800px] max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Manage Variants - {product?.name}</DialogTitle>
            <DialogDescription>
              Add, edit, or deactivate product variants. Each variant must have a unique SKU.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="text-sm font-medium">Variants ({variants.length})</h3>
              <Button onClick={() => handleOpenForm()} size="sm">
                <Plus className="mr-2 h-4 w-4" />
                Add Variant
              </Button>
            </div>

            {isLoading ? (
              <div className="text-center py-8 text-muted-foreground">Loading variants...</div>
            ) : variants.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                No variants yet. Add one to get started.
              </div>
            ) : (
              <div className="rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-left">SKU</TableHead>
                      <TableHead className="text-center">Storage + RAM </TableHead>
                      <TableHead className="text-center">Color</TableHead>
                      <TableHead className="text-center">Min</TableHead>
                      <TableHead className="text-center">Status</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {variants.map((variant) => (
                      <TableRow key={variant.id}>
                        <TableCell className="font-medium">{variant.sku}</TableCell>
                        <TableCell className="text-center">{variant.storage || "-"}</TableCell>
                        <TableCell className="text-center">{variant.color || "-"}</TableCell>
                        <TableCell className="text-center">{variant.stock?.min_stock_level ?? "-"}</TableCell>
                        {/* Stock display removed (no more 0/0) 
                        <TableCell>
                          {(variant.stock?.quantity ?? 0)} / {(variant.stock?.min_stock_level ?? 0)}
                        </TableCell>
                        */}
                        <TableCell className="text-center">
                          {variant.is_active ? (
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
                              onClick={() => handleOpenForm(variant)}
                            >
                              <Edit className="h-4 w-4" />
                            </Button>
                            {isAdmin && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setImageVariant(variant)
                                  setIsImageDialogOpen(true)
                                }}
                              >
                                <Image className="h-4 w-4" />
                              </Button>
                            )}
                            {isAdmin && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setSelectedVariant(variant)
                                  setIsPriceDialogOpen(true)
                                }}
                              >
                                Prices
                              </Button>
                            )}
                            {isAdmin && (
                              inlineEditingId === variant.id ? (
                                <div className="flex items-center gap-2">
                                  <Input
                                    value={inlineValue}
                                    onChange={(e) => setInlineValue(e.target.value)}
                                    className="w-20"
                                    inputMode="numeric"
                                    pattern="[0-9]*"
                                  />
                                  <Button size="sm" onClick={() => saveInlineEdit(variant)}>Save</Button>
                                  <Button size="sm" variant="outline" onClick={cancelInlineEdit}>Cancel</Button>
                                </div>
                              ) : (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => startInlineEdit(variant)}
                                  title="Set min stock level"
                                >
                                  Min
                                </Button>
                              )
                            )}
                            {variant.is_active ? (
                              <Button
                                variant="destructive"
                                size="sm"
                                onClick={() => setDeactivateVariant(variant)}
                              >
                                <Ban className="h-4 w-4" />
                              </Button>
                            ) : (
                              <Button
                                variant="default"
                                size="sm"
                                onClick={() => handleActivate(variant)}
                              >
                                <CheckCircle className="h-4 w-4" />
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
          </div>
        </DialogContent>
      </Dialog>

      {/* Min Stock Dialog */}
      <Dialog open={isMinDialogOpen} onOpenChange={setIsMinDialogOpen}>
        <DialogContent>
          <form onSubmit={(e) => submitMinStock(e)}>
            <DialogHeader>
              <DialogTitle>Set Minimum Stock</DialogTitle>
              <DialogDescription>
                Set the minimum stock threshold for variant "{minTargetVariant?.sku}".
              </DialogDescription>
            </DialogHeader>

            <div className="grid gap-4 py-4">
              <div className="grid gap-2">
                <Label htmlFor="min-level">Minimum Stock Level</Label>
                <Input
                  id="min-level"
                  value={minLevel}
                  onChange={(e) => setMinLevel(e.target.value)}
                  inputMode="numeric"
                  pattern="[0-9]*"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => { setIsMinDialogOpen(false); setMinTargetVariant(null) }}>
                Cancel
              </Button>
              <Button type="submit" disabled={isLoading}>
                {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Save
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Variant Form Dialog */}
      <Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
        <DialogContent>
          <form onSubmit={handleSubmitVariant}>
            <DialogHeader>
              <DialogTitle>
                {selectedVariant ? "Edit Variant" : "Add Variant"}
              </DialogTitle>
              <DialogDescription>
                Enter variant details. SKU must be unique across all products.
              </DialogDescription>
            </DialogHeader>

            <div className="grid gap-4 py-4">
              <div className="grid gap-2">
                <Label htmlFor="sku">SKU *</Label>
                <Input
                  id="sku"
                  value={formData.sku}
                  onChange={(e) => setFormData({ ...formData, sku: e.target.value })}
                  placeholder="e.g., IPH15PRO-256-BLK"
                  required
                />
              </div>

              <div className="grid gap-2">
                <Label htmlFor="storage">Storage + RAM </Label>
                <Input
                  id="storage"
                  value={formData.storage}
                  onChange={(e) => setFormData({ ...formData, storage: e.target.value })}
                  placeholder="e.g., 256GB"
                />
              </div>

              <div className="grid gap-2">
                <Label htmlFor="color">Color</Label>
                <Input
                  id="color"
                  value={formData.color}
                  onChange={(e) => setFormData({ ...formData, color: e.target.value })}
                  placeholder="e.g., Black"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setIsFormOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isLoading}>
                {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {selectedVariant ? "Update" : "Create"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Deactivate Confirmation */}
      <AlertDialog
        open={!!deactivateVariant}
        onOpenChange={(open) => !open && setDeactivateVariant(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Deactivate Variant</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to deactivate variant "{deactivateVariant?.sku}"? It will be
              hidden from customers but data will not be deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deactivateVariant && handleDeactivate(deactivateVariant)}
            >
              Deactivate
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Variant Image Dialog */}
      <VariantImageDialog
        open={isImageDialogOpen}
        onOpenChange={setIsImageDialogOpen}
        variant={imageVariant}
        onSuccess={fetchVariants}
      />

      {/* Variant Price Dialog */}
      <VariantPriceDialog
        open={isPriceDialogOpen}
        onOpenChange={setIsPriceDialogOpen}
        variant={selectedVariant}
        productName={product?.name ?? null}
        onSaved={() => { fetchVariants(); if (onSuccess) onSuccess() }}
      />
    </>
  )
}
