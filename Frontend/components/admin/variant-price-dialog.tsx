"use client"

import { useState, useEffect } from "react"
import { useAuth } from "@/contexts/auth-context"
import { useToast } from "@/hooks/use-toast"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"

interface VariantPrice {
  id: number
  price: number
  start_date: string
  end_date?: string | null
  reason: string
  is_currently_active?: boolean
}

interface Variant {
  id: string
  sku: string
  storage: string
  color: string
}

interface Product {
  id: string
  name: string
}

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  variant: Variant | null
  productName: string | null
  onSaved?: () => void
}

export function VariantPriceDialog({ open, onOpenChange, variant, productName, onSaved }: Props) {
  const variantId = variant?.id ?? null
  const { token } = useAuth()
  const { toast } = useToast()
  const [prices, setPrices] = useState<VariantPrice[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [form, setForm] = useState({ price: "", start_date: "", end_date: "", reason: "launch" })
  const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000/api"

  const fmtCurrency = (v: number | string | undefined) => {
    try {
      if (v === null || v === undefined || v === "") return '-'
      const n = typeof v === 'string' ? Number(v) : v
      return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(n))
    } catch (e) {
      return String(v)
    }
  }

  useEffect(() => {
    if (open && variantId) fetchPrices()
  }, [open, variantId])

  const fetchPrices = async () => {
    if (!variantId) return
    setIsLoading(true)
    try {
      const res = await fetch(`${API_BASE}/products/variant-prices/?variant=${variantId}`, {
        headers: { Authorization: `Token ${token}` },
      })
      if (res.ok) {
        const data = await res.json()
        setPrices(data.results || data || [])
      } else {
        toast({ title: 'Error', description: 'Failed to load prices', variant: 'destructive' })
      }
    } catch (e) {
      toast({ title: 'Error', description: 'Network error', variant: 'destructive' })
    } finally {
      setIsLoading(false)
    }
  }

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!variantId) return
    if (!form.price || !form.start_date) {
      toast({ title: 'Validation', description: 'Price and start date are required', variant: 'destructive' })
      return
    }
    try {
      const res = await fetch(`${API_BASE}/products/variant-prices/`, {
        method: 'POST',
        headers: { Authorization: `Token ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ variant: variantId, price: Number(form.price), start_date: form.start_date, end_date: form.end_date || null, reason: form.reason }),
      })
      if (res.ok) {
        toast({ title: 'Saved', description: 'Price created' })
        setForm({ price: "", start_date: "", end_date: "", reason: "launch" })
        fetchPrices()
        onSaved && onSaved()
      } else {
        const err = await res.json()
        toast({ title: 'Error', description: err.detail || 'Failed to create price', variant: 'destructive' })
      }
    } catch (e) {
      toast({ title: 'Error', description: 'Network error', variant: 'destructive' })
    }
  }

  const handleDelete = async (id: number) => {
    try {
      const res = await fetch(`${API_BASE}/products/variant-prices/${id}/`, {
        method: 'DELETE',
        headers: { Authorization: `Token ${token}` },
      })
      if (res.ok) {
        toast({ title: 'Deleted', description: 'Price removed' })
        fetchPrices()
        onSaved && onSaved()
      } else {
        toast({ title: 'Error', description: 'Failed to delete', variant: 'destructive' })
      }
    } catch (e) {
      toast({ title: 'Error', description: 'Network error', variant: 'destructive' })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl w-full">
        <DialogHeader>
          <DialogTitle>Manage Prices</DialogTitle>
          <DialogDescription>
            {productName && (
              <>
                <span className="mt-2 block font-semibold text-foreground">{productName}</span>
                {variant && (
                  <span className="text-sm mt-1 block">
                    <span className="font-medium">{variant.color}</span> • <span className="font-medium">{variant.storage}</span>
                    {variant.sku && <span className="text-muted-foreground"> (SKU: {variant.sku})</span>}
                  </span>
                )}
              </>
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <form onSubmit={handleCreate} className="grid grid-cols-1 md:grid-cols-4 gap-2 items-end">
            <div>
              <Label>Price</Label>
              <Input type="number" step="0.01" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} placeholder="999.99" />
            </div>
            <div>
              <Label>Start Date</Label>
              <Input type="date" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} />
            </div>
            <div>
              <Label>End Date</Label>
              <Input type="date" value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} />
            </div>
            <div>
              <Label>Reason</Label>
              <select
                value={form.reason}
                onChange={(e) => setForm({ ...form, reason: e.target.value })}
                className="w-full rounded-md border px-2 py-1"
              >
                <option value="launch">Launch Price</option>
                <option value="monthly_drop">Monthly Drop</option>
                <option value="promotion">Promotion</option>
              </select>
            </div>
            <div className="md:col-span-4 flex justify-end">
              <Button type="submit">Create Price</Button>
            </div>
          </form>

          <div className="rounded-md border">
            {isLoading ? (
              <div className="p-6 text-center">
                <svg className="animate-spin mx-auto h-6 w-6 text-gray-600" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"></path>
                </svg>
                <div className="mt-2 text-sm text-muted-foreground">Loading prices...</div>
              </div>
            ) : (
              <>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Price</TableHead>
                      <TableHead>Start</TableHead>
                      <TableHead>End</TableHead>
                      <TableHead>Reason</TableHead>
                      <TableHead></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {prices.map((p) => (
                      <TableRow key={p.id}>
                        <TableCell>{fmtCurrency(p.price)}</TableCell>
                        <TableCell>{p.start_date}</TableCell>
                        <TableCell>{p.end_date || '-'}</TableCell>
                        <TableCell>{p.reason}</TableCell>
                        
                        <TableCell className="text-right">
                          <Button variant="destructive" size="sm" onClick={() => handleDelete(p.id)}>Delete</Button>
                        </TableCell>
                      </TableRow>
                    ))}
                    {prices.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={5} className="text-center">No prices</TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
