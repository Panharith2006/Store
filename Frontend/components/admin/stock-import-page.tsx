"use client"

import { useState, useEffect } from "react"
import { AdminLayout } from "@/components/admin/admin-layout"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useAuth } from "@/contexts/auth-context"
import { useToast } from "@/hooks/use-toast"
import { Plus, RefreshCw, Search, Package, AlertTriangle } from "lucide-react"
import { StockImportDialog } from "@/components/admin/stock-import-dialog"
import { StockImportDetailsDialog } from "@/components/admin/stock-import-details-dialog"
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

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
  items?: StockItem[]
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

interface LowStockVariant {
  id: string
  sku: string
  storage: string
  color: string
  product: {
    name: string
  }
  stock: {
    quantity: number
    min_stock_level: number
  }
}

export function StockImportPage() {
  const { token } = useAuth()
  const { toast } = useToast()
  const [stockImports, setStockImports] = useState<StockImport[]>([])
  const [lowStockVariants, setLowStockVariants] = useState<LowStockVariant[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState("")
  const [statusFilter, setStatusFilter] = useState<string>("all")
  const [isImportDialogOpen, setIsImportDialogOpen] = useState(false)
  const [isDetailsDialogOpen, setIsDetailsDialogOpen] = useState(false)
  const [selectedImport, setSelectedImport] = useState<StockImport | null>(null)
  const [showAllLowStock, setShowAllLowStock] = useState(false)

  const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000/api"

  const fetchStockImports = async () => {
    if (!token) return

    setIsLoading(true)
    try {
      const url = statusFilter !== "all"
        ? `${API_BASE}/inventory/stock-imports/?status=${statusFilter}`
        : `${API_BASE}/inventory/stock-imports/`

      const res = await fetch(url, {
        headers: {
          Authorization: `Token ${token}`,
        },
        cache: "no-store",
      })

      if (res.ok) {
        const data = await res.json()
        setStockImports(data.results || data || [])
      } else {
        toast({
          title: "Error",
          description: "Failed to load stock imports",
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

  const fetchLowStockVariants = async () => {
    if (!token) return

    try {
      const res = await fetch(`${API_BASE}/products/variants/?low_stock=true`, {
        headers: {
          Authorization: `Token ${token}`,
        },
      })

      if (res.ok) {
        const data = await res.json()
        setLowStockVariants(data.results || data || [])
      }
    } catch (error) {
      console.error("Failed to fetch low stock variants:", error)
    }
  }

  useEffect(() => {
    fetchStockImports()
    fetchLowStockVariants()
  }, [token, statusFilter])

  const handleMarkAsReceived = async (importId: number) => {
    if (!token) return

    if (!confirm("Mark this stock import as received? This will update variant stock quantities.")) {
      return
    }

    try {
      const res = await fetch(`${API_BASE}/inventory/stock-imports/${importId}/receive/`, {
        method: "POST",
        headers: {
          Authorization: `Token ${token}`,
        },
      })

      if (res.ok) {
        toast({
          title: "Success",
          description: "Stock import marked as received and stock quantities updated",
        })
        fetchStockImports()
        fetchLowStockVariants()
      } else {
        const error = await res.json()
        toast({
          title: "Error",
          description: error.error || "Failed to mark as received",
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

  const filteredImports = stockImports.filter((imp) =>
    imp.import_number.toLowerCase().includes(searchTerm.toLowerCase())
  )

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Stock Import Management</h1>
            <p className="text-muted-foreground">
              Warehouse-style stock import system 
            </p>
          </div>
          <div className="flex gap-2">
            <Button onClick={fetchStockImports} variant="outline" size="icon">
              <RefreshCw className="h-4 w-4" />
            </Button>
            <Button onClick={() => setIsImportDialogOpen(true)}>
              <Plus className="mr-2 h-4 w-4" />
              New Stock Import
            </Button>
          </div>
        </div>

        {/* Low Stock Alert */}
        {lowStockVariants.length > 0 && (
          <Card className="border-orange-500">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-orange-600">
                <AlertTriangle className="h-5 w-5" />
                Low Stock Alert
              </CardTitle>
              <CardDescription>
                {lowStockVariants.length} variant(s) below minimum stock level
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {(showAllLowStock ? lowStockVariants : lowStockVariants.slice(0, 5)).map((variant) => (
                  <div
                    key={variant.id}
                    className="flex items-center justify-between p-2 border rounded"
                  >
                    <div>
                      <div className="font-medium">{variant.product?.name || (variant as any).product_name || "-"}</div>
                      <div className="text-sm text-muted-foreground">
                        SKU: {variant.sku} | {variant.storage} {variant.color}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-medium text-orange-600">
                        {variant.stock?.quantity ?? "-"} / {variant.stock?.min_stock_level ?? "-"}
                      </div>
                      <div className="text-xs text-muted-foreground">Current / Min</div>
                    </div>
                  </div>
                ))}
                {lowStockVariants.length > 5 && (
                  <div className="text-sm text-muted-foreground text-center pt-2">
                    {!showAllLowStock ? (
                      <button
                        className="underline hover:text-foreground"
                        onClick={() => setShowAllLowStock(true)}
                      >
                        +{lowStockVariants.length - 5} more variants
                      </button>
                    ) : (
                      <button
                        className="underline hover:text-foreground"
                        onClick={() => setShowAllLowStock(false)}
                      >
                        Show less
                      </button>
                    )}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Stock Imports Table */}
        <Card>
          <CardHeader>
            <CardTitle>Stock Imports</CardTitle>
            <CardDescription>
              Manage stock imports from suppliers. Mark as "received" to update inventory.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex gap-4 mb-4">
              <div className="relative flex-1">
                <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search by import number..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-8"
                />
              </div>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-[200px]">
                  <SelectValue placeholder="Filter by status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Status</SelectItem>
                  <SelectItem value="pending">Pending</SelectItem>
                  <SelectItem value="received">Received</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {isLoading ? (
              <div className="text-center py-8 text-muted-foreground">Loading imports...</div>
            ) : filteredImports.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">No stock imports found</div>
            ) : (
              <div className="rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Import Number</TableHead>
                      <TableHead>Order Date</TableHead>
                      <TableHead>Expected Date</TableHead>
                      <TableHead>Total Cost</TableHead>
                      <TableHead>Status</TableHead>
                      {/* <TableHead>Created By</TableHead> */}
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredImports.map((imp) => (
                      <TableRow key={imp.id}>
                        <TableCell className="font-medium">{imp.import_number}</TableCell>
                        <TableCell>
                          {new Date(imp.order_date).toLocaleDateString()}
                        </TableCell>
                        <TableCell>
                          {new Date(imp.expected_date).toLocaleDateString()}
                        </TableCell>
                        <TableCell>${parseFloat(imp.total_cost).toFixed(2)}</TableCell>
                        <TableCell>
                          {imp.status === "pending" ? (
                            <Badge variant="secondary">Pending</Badge>
                          ) : (
                            <Badge variant="default">Received</Badge>
                          )}
                        </TableCell>
                        {/* <TableCell>{imp.created_by.username}</TableCell> */}
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setSelectedImport(imp)
                                setIsDetailsDialogOpen(true)
                              }}
                            >
                              <Package className="h-4 w-4 mr-1" />
                              Details
                            </Button>
                            {imp.status === "pending" && (
                              <Button
                                variant="default"
                                size="sm"
                                onClick={() => handleMarkAsReceived(imp.id)}
                              >
                                Mark as Received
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

      <StockImportDialog
        open={isImportDialogOpen}
        onOpenChange={setIsImportDialogOpen}
        onSuccess={() => {
          fetchStockImports()
          fetchLowStockVariants()
        }}
      />

      <StockImportDetailsDialog
        open={isDetailsDialogOpen}
        onOpenChange={setIsDetailsDialogOpen}
        stockImport={selectedImport}
      />
    </AdminLayout>
  )
}
