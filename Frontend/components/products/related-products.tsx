"use client"

import { useEffect, useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Plus, Check } from "lucide-react"
import { useCart } from "@/hooks/use-cart"
import { useAuth } from "@/contexts/auth-context"
import { useToast } from "@/hooks/use-toast"

interface SimpleProduct {
  id: string
  name: string
  image?: string | null
  min_price?: number | null
}

interface RelatedProductsProps {
  productId: string
}

export function RelatedProducts({ productId }: RelatedProductsProps) {
  const [products, setProducts] = useState<SimpleProduct[]>([])
  const [loading, setLoading] = useState(true)
  const [adding, setAdding] = useState(false)
  const { token: authToken } = useAuth()
  const { items: cartItems, addItem } = useCart()
  const { toast } = useToast()

  useEffect(() => {
    const fetchRelated = async () => {
      try {
        const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000/api"
        const res = await fetch(`${API_BASE}/products/products/${productId}/recommendations/`)
        if (!res.ok) return
        const data = await res.json()
        setProducts(data || [])
      } catch (e) {
        // ignore
      } finally {
        setLoading(false)
      }
    }
    fetchRelated()
  }, [productId])

  const isProductInCart = (pid: string) => {
    return cartItems.some(item => item.variant?.product?.id === pid)
  }

  const handleAddAll = async () => {
    if (!authToken) {
      toast({ title: "Sign in required", description: "Please sign in to add items to cart." })
      return
    }

    setAdding(true)
    try {
      // Add current product first (product details page already has current product added elsewhere in UI,
      // but we'll attempt to fetch and add each recommended product here)
      const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000/api"

      for (const p of products) {
        // Skip if already in cart
        if (isProductInCart(p.id)) continue

        const productRes = await fetch(`${API_BASE}/products/products/${p.id}/`)
        if (!productRes.ok) continue

        const productData = await productRes.json()
        const defaultVariant = productData.variants?.find((v: any) => v.is_active)
        if (defaultVariant) {
          await addItem(productData, defaultVariant, 1, authToken)
        }
      }

      toast({ title: "Added related products", description: "Related items added to your cart." })
    } catch (err) {
      toast({ title: "Failed to add related products", description: "An error occurred.", variant: "destructive" })
    } finally {
      setAdding(false)
    }
  }

  if (loading || !products || products.length === 0) return null

  return (
    <div className="space-y-4 mt-8">
      <h2 className="text-2xl font-bold">Related Products</h2>

      <div className="grid gap-4 grid-cols-2 md:grid-cols-4">
        {products.map((p) => (
          <Card key={p.id} className="overflow-hidden">
            <CardHeader>
              <CardTitle className="text-sm line-clamp-2">{p.name}</CardTitle>
            </CardHeader>
            <CardContent className="p-2">
              <Link href={`/products/${p.id}`}>
                <div className="w-36 h-36 mx-auto rounded overflow-hidden bg-muted flex items-center justify-center">
                  <Image
                    src={p.image || "/placeholder.svg"}
                    alt={p.name}
                    width={140}
                    height={140}
                    className="object-contain"
                  />
                </div>
              </Link>
              <div className="mt-2 flex items-center justify-between">
                <div className="text-sm text-muted-foreground">{p.min_price ? `$${p.min_price.toFixed(2)}` : ''}</div>
                {isProductInCart(p.id) ? (
                  <div className="text-green-600 flex items-center gap-1"><Check className="h-4 w-4"/> In cart</div>
                ) : (
                  <Link href={`/products/${p.id}`}>
                    <Button variant="ghost" size="sm">View</Button>
                  </Link>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="mt-4">
        <Button onClick={handleAddAll} disabled={adding} size="lg" className="gap-2">
          <Plus className="h-5 w-5" />
          {adding ? 'Adding...' : 'Add All Related to Cart'}
        </Button>
      </div>
    </div>
  )
}
