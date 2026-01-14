"use client"

import { useState, useEffect } from "react"
import { useAuth } from "@/contexts/auth-context"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Badge } from "@/components/ui/badge"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

interface StockImport {
  id: number
  import_number: string
  status: "pending" | "received"
  order_date: string
  expected_date: string
  received_date: string | null
  total_cost: string
  created_by: {
    id: number
    username: string
  }
  created_at: string
}

interface StockItem {
  id: number
  variant: {
    id: string
    sku: string
    storage: string
    color: string
    product: {
      id: string
      name: string
    }
  }
  quantity: number
  unit_cost: string
}

interface StockImportDetailsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  stockImport: StockImport | null
}

export function StockImportDetailsDialog({
  open,
  onOpenChange,
  stockImport,
}: StockImportDetailsDialogProps) {
  const { token } = useAuth()
  const [items, setItems] = useState<StockItem[]>([])
  const [isLoading, setIsLoading] = useState(false)

  const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000/api"

  useEffect(() => {
    if (open && stockImport) {
      fetchItems()
    }
  }, [open, stockImport])

  const fetchItems = async () => {
    if (!token || !stockImport) return

    setIsLoading(true)
    try {
      const res = await fetch(`${API_BASE}/inventory/stock-imports/${stockImport.id}/`, {
        headers: { Authorization: `Token ${token}` },
      })

      if (res.ok) {
        const data = await res.json()
        setItems(data.items || [])
      }
    } catch (error) {
      console.error("Failed to fetch items:", error)
    } finally {
      setIsLoading(false)
    }
  }

  if (!stockImport) return null

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[900px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Stock Import Details</DialogTitle>
          <DialogDescription>
            View details of stock import {stockImport.import_number}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          {/* Header Information */}
          <div className="grid grid-cols-2 gap-4 p-4 border rounded-lg">
            <div>
              <div className="text-sm text-muted-foreground">Import Number</div>
              <div className="font-medium">{stockImport.import_number}</div>
            </div>
            <div>
              <div className="text-sm text-muted-foreground">Status</div>
              <div>
                {stockImport.status === "pending" ? (
                  <Badge variant="secondary">Pending</Badge>
                ) : (
                  <Badge variant="default">Received</Badge>
                )}
              </div>
            </div>
            <div>
              <div className="text-sm text-muted-foreground">Order Date</div>
              <div className="font-medium">
                {new Date(stockImport.order_date).toLocaleDateString()}
              </div>
            </div>
            <div>
              <div className="text-sm text-muted-foreground">Expected Date</div>
              <div className="font-medium">
                {new Date(stockImport.expected_date).toLocaleDateString()}
              </div>
            </div>
            {stockImport.received_date && (
              <div>
                <div className="text-sm text-muted-foreground">Received Date</div>
                <div className="font-medium">
                  {new Date(stockImport.received_date).toLocaleDateString()}
                </div>
              </div>
            )}
            <div>
              <div className="text-sm text-muted-foreground">Total Cost</div>
              <div className="font-medium">${parseFloat(stockImport.total_cost).toFixed(2)}</div>
            </div>
            <div>
              {/* <div className="text-sm text-muted-foreground">Created By</div>
              <div className="font-medium">{stockImport.created_by.username}</div> */}
            </div>
            <div>
              <div className="text-sm text-muted-foreground">Created At</div>
              <div className="font-medium">
                {new Date(stockImport.created_at).toLocaleString()}
              </div>
            </div>
          </div>

          {/* Items Table */}
          <div>
            <h3 className="text-sm font-medium mb-3">Items ({items.length})</h3>
            {isLoading ? (
              <div className="text-center py-8 text-muted-foreground">Loading items...</div>
            ) : items.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">No items found</div>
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
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {items.map((item) => (
                      <TableRow key={item.id}>
                        <TableCell className="font-medium">
                          {item.variant?.product?.name || item.variant_details?.product_name || item.variant?.product_name || (item as any).product_name || "-"}
                        </TableCell>
                        <TableCell>{item.variant?.sku || item.variant_details?.sku || (item as any).sku || "-"}</TableCell>
                        <TableCell>
                          {(item.variant?.storage || item.variant_details?.storage || (item as any).storage || (item as any).variant_storage || "").trim()} {(item.variant?.color || item.variant_details?.color || (item as any).color || (item as any).variant_color || "").trim()}
                        </TableCell>
                        <TableCell className="text-right">{item.quantity}</TableCell>
                        <TableCell className="text-right">
                          ${parseFloat(item.unit_cost).toFixed(2)}
                        </TableCell>
                        <TableCell className="text-right">
                          ${(item.quantity * parseFloat(item.unit_cost)).toFixed(2)}
                        </TableCell>
                      </TableRow>
                    ))}
                    <TableRow>
                      <TableCell colSpan={5} className="text-right font-medium">
                        Total
                      </TableCell>
                      <TableCell className="text-right font-bold">
                        ${parseFloat(stockImport.total_cost).toFixed(2)}
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
