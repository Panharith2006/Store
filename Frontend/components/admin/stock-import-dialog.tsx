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
import { Plus, Trash2, Loader2 } from "lucide-react"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

interface Variant {
  id: string
  sku: string
  storage: string
  color: string
  product: {
    id: string
    name: string
  }
}

interface StockImportItem {
  variant_id: string
  variant?: Variant
  quantity: number
  unit_cost: number
}

interface StockImportDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSuccess: () => void
}

export function StockImportDialog({
  open,
  onOpenChange,
  onSuccess,
}: StockImportDialogProps) {
  const { token } = useAuth()
  const { toast } = useToast()
  const [isLoading, setIsLoading] = useState(false)
  const [variants, setVariants] = useState<Variant[]>([])
  const [formData, setFormData] = useState({
    order_date: new Date().toISOString().split("T")[0],
    expected_date: new Date().toISOString().split("T")[0],
  })
  const [items, setItems] = useState<StockImportItem[]>([])
  const [newItem, setNewItem] = useState<StockImportItem>({
    variant_id: "",
    quantity: 0,
    unit_cost: 0,
  })

  const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000/api"

  useEffect(() => {
    if (open) {
      fetchVariants()
      setItems([])
      setFormData({
        order_date: new Date().toISOString().split("T")[0],
        expected_date: new Date().toISOString().split("T")[0],
      })
      setNewItem({
        variant_id: "",
        quantity: 0,
        unit_cost: 0,
      })
    }
  }, [open])

  const fetchVariants = async () => {
    if (!token) return

    try {
      const res = await fetch(`${API_BASE}/products/variants/`, {
        headers: { Authorization: `Token ${token}` },
      })

      if (res.ok) {
        const data = await res.json()
        setVariants(data.results || data || [])
      }
    } catch (error) {
      console.error("Failed to fetch variants:", error)
    }
  }

  const handleAddItem = () => {
    if (!newItem.variant_id || newItem.quantity <= 0 || newItem.unit_cost <= 0) {
      toast({
        title: "Validation Error",
        description: "Please select a variant and enter valid quantity and unit cost",
        variant: "destructive",
      })
      return
    }

    // Check if variant already added
    if (items.some((item) => item.variant_id === newItem.variant_id)) {
      toast({
        title: "Duplicate Variant",
        description: "This variant is already in the list",
        variant: "destructive",
      })
      return
    }

    const variant = variants.find((v) => v.id === newItem.variant_id)
    setItems([...items, { ...newItem, variant }])
    setNewItem({
      variant_id: "",
      quantity: 0,
      unit_cost: 0,
    })
  }

  const handleRemoveItem = (index: number) => {
    setItems(items.filter((_, i) => i !== index))
  }

  const calculateTotalCost = () => {
    return items.reduce((sum, item) => sum + item.quantity * item.unit_cost, 0)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!token) return

    if (items.length === 0) {
      toast({
        title: "Validation Error",
        description: "Please add at least one item to the stock import",
        variant: "destructive",
      })
      return
    }

    setIsLoading(true)
    try {
      const payload = {
        order_date: formData.order_date,
        expected_date: formData.expected_date,
        items: items.map((item) => ({
          variant_id: item.variant_id,
          quantity: item.quantity,
          unit_cost: item.unit_cost,
        })),
      }

      const res = await fetch(`${API_BASE}/inventory/stock-imports/`, {
        method: "POST",
        headers: {
          Authorization: `Token ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      })

      if (res.ok) {
        toast({
          title: "Success",
          description: "Stock import created successfully",
        })
        onSuccess()
        onOpenChange(false)
      } else {
        const error = await res.json()
        toast({
          title: "Error",
          description: error.detail || "Failed to create stock import",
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
      <DialogContent className="sm:max-w-[900px] max-h-[90vh] overflow-y-auto">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>Create Stock Import</DialogTitle>
            <DialogDescription>
              Create a new stock import with multiple items. Status will be "pending" until marked as
              received.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-6 py-4">
            {/* Header Information */}
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label htmlFor="order_date">Order Date *</Label>
                <Input
                  id="order_date"
                  type="date"
                  value={formData.order_date}
                  onChange={(e) => setFormData({ ...formData, order_date: e.target.value })}
                  required
                />
              </div>

              <div className="grid gap-2">
                <Label htmlFor="expected_date">Expected Date *</Label>
                <Input
                  id="expected_date"
                  type="date"
                  value={formData.expected_date}
                  onChange={(e) => setFormData({ ...formData, expected_date: e.target.value })}
                  required
                />
              </div>
            </div>

            {/* Add Item Section */}
            <div className="border rounded-lg p-4 space-y-3">
              <h3 className="text-sm font-medium">Add Stock Item</h3>
              <div className="grid grid-cols-4 gap-3">
                <div className="col-span-2">
                  <Label htmlFor="variant">Variant</Label>
                  <Select
                    value={newItem.variant_id}
                    onValueChange={(value) => setNewItem({ ...newItem, variant_id: value })}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select variant" />
                    </SelectTrigger>
                    <SelectContent>
                      {variants.map((variant) => (
                        <SelectItem key={variant.id} value={variant.id}>
                          {(variant.product?.name || (variant as any).product_name || variant.sku)} - {variant.sku} ({variant.storage} {variant.color})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label htmlFor="quantity">Quantity</Label>
                  <Input
                    id="quantity"
                    type="number"
                    min={1}
                    value={newItem.quantity || ""}
                    onChange={(e) =>
                      setNewItem({ ...newItem, quantity: parseInt(e.target.value) || 0 })
                    }
                    placeholder="0"
                  />
                </div>

                <div>
                  <Label htmlFor="unit_cost">Unit Cost ($)</Label>
                  <Input
                    id="unit_cost"
                    type="number"
                    step="0.01"
                    min={0}
                    value={newItem.unit_cost || ""}
                    onChange={(e) =>
                      setNewItem({ ...newItem, unit_cost: parseFloat(e.target.value) || 0 })
                    }
                    placeholder="0.00"
                  />
                </div>
              </div>
              <Button type="button" onClick={handleAddItem} size="sm" className="w-full">
                <Plus className="mr-2 h-4 w-4" />
                Add Item
              </Button>
            </div>

            {/* Items List */}
            <div>
              <div className="flex justify-between items-center mb-2">
                <h3 className="text-sm font-medium">Items ({items.length})</h3>
                <div className="text-sm font-medium">
                  Total Cost: ${calculateTotalCost().toFixed(2)}
                </div>
              </div>

              {items.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground border rounded">
                  No items added yet
                </div>
              ) : (
                <div className="rounded-md border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Product</TableHead>
                        <TableHead>SKU</TableHead>
                        <TableHead>Variant</TableHead>
                        <TableHead className="text-right">Quantity</TableHead>
                        <TableHead className="text-right">Unit Cost</TableHead>
                        <TableHead className="text-right">Subtotal</TableHead>
                        <TableHead className="w-[50px]"></TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {items.map((item, index) => (
                        <TableRow key={index}>
                            <TableCell className="font-medium">
                              {item.variant?.product?.name || item.variant_details?.product_name || (item.variant as any)?.product_name || (item as any).product_name || item.variant?.sku || item.variant_details?.sku || (item as any).sku || "-"}
                            </TableCell>
                            <TableCell>{item.variant?.sku || item.variant_details?.sku || (item as any).sku || "-"}</TableCell>
                            <TableCell>
                              {(item.variant?.storage || item.variant_details?.storage || (item as any).storage || (item as any).variant_storage || "").trim()} {(item.variant?.color || item.variant_details?.color || (item as any).color || (item as any).variant_color || "").trim()}
                            </TableCell>
                          <TableCell className="text-right">{item.quantity}</TableCell>
                          <TableCell className="text-right">
                            ${item.unit_cost.toFixed(2)}
                          </TableCell>
                          <TableCell className="text-right">
                            ${(item.quantity * item.unit_cost).toFixed(2)}
                          </TableCell>
                          <TableCell>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => handleRemoveItem(index)}
                            >
                              <Trash2 className="h-4 w-4 text-destructive" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-4 border-t">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isLoading || items.length === 0}>
              {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Create Import
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
