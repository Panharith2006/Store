"use client"

import { useState, useEffect } from "react"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { useAuth } from "@/contexts/auth-context"
import { useToast } from "@/hooks/use-toast"
import { Loader2 } from "lucide-react"

interface Category {
  id?: string
  name: string
  description?: string
}

export function CategoryDialog({ open, category, onClose }: { open: boolean; category: Category | null; onClose: (refresh?: boolean) => void }) {
  const { token } = useAuth()
  const { toast } = useToast()
  const [isLoading, setIsLoading] = useState(false)
  const [form, setForm] = useState<Category>({ name: "", description: "" })

  const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000/api"

  useEffect(() => {
    if (open) {
      if (category) setForm({ id: category.id, name: category.name, description: category.description })
      else setForm({ name: "", description: "" })
    }
  }, [open, category])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!token) return
    if (!form.name) {
      toast({ title: "Validation", description: "Name is required", variant: "destructive" })
      return
    }
    setIsLoading(true)
    try {
      const url = category ? `${API_BASE}/products/categories/${category.id}/` : `${API_BASE}/products/categories/`
      const method = category ? "PUT" : "POST"
      const res = await fetch(url, {
        method,
        headers: { Authorization: `Token ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ name: form.name, description: form.description }),
      })
      if (res.ok) {
        toast({ title: "Success", description: category ? "Category updated" : "Category created" })
        onClose(true)
      } else {
        const err = await res.json()
        toast({ title: "Error", description: err.detail || "Failed to save category", variant: "destructive" })
      }
    } catch (error) {
      toast({ title: "Error", description: "Network error", variant: "destructive" })
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose(false)}>
      <DialogContent className="sm:max-w-[600px]">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>{category ? "Edit Category" : "New Category"}</DialogTitle>
            <DialogDescription>{category ? "Update category details" : "Create a new category"}</DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Label htmlFor="name">Name *</Label>
              <Input id="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="desc">Description</Label>
              <Input id="desc" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onClose(false)} disabled={isLoading}>Cancel</Button>
            <Button type="submit" disabled={isLoading}>{isLoading ? <Loader2 className="animate-spin h-4 w-4" /> : (category ? "Update" : "Create")}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
