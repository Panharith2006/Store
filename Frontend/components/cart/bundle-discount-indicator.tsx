"use client"

import { useEffect, useState } from "react"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Gift, Check } from "lucide-react"
import { useAuth } from "@/contexts/auth-context"

interface BundleDiscount {
  promotion_id: number
  promotion_name: string
  discount_type: "percentage" | "fixed"
  discount_value: number
  is_bundle: boolean
  is_complete: boolean
  missing_products?: string[]
}

export function BundleDiscountIndicator() {
  const [bundles, setBundles] = useState<BundleDiscount[]>([])
  const [loading, setLoading] = useState(true)
  const { token } = useAuth()

  useEffect(() => {
    if (!token) {
      setLoading(false)
      return
    }

    const fetchBundleStatus = async () => {
      try {
        const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000/api"
        const res = await fetch(`${API_BASE}/cart/bundle-status/`, {
          headers: {
            Authorization: `Token ${token}`,
          },
        })

        if (!res.ok) {
          setLoading(false)
          return
        }

        const data = await res.json()
        setBundles(data.bundles || [])
      } catch (e) {
        // Silently fail
      } finally {
        setLoading(false)
      }
    }

    fetchBundleStatus()
  }, [token])

  if (loading || bundles.length === 0) {
    return null
  }

  const completeBundles = bundles.filter(b => b.is_complete)
  const incompleteBundles = bundles.filter(b => !b.is_complete)

  return (
    <div className="space-y-3">
      {/* Complete Bundles - Applied Discounts */}
      {completeBundles.length > 0 && (
        <Card className="bg-gradient-to-r from-green-50 to-emerald-50 dark:from-green-950 dark:to-emerald-950 border-green-200">
          <CardContent className="p-4">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-green-700 dark:text-green-300">
                <Check className="h-5 w-5" />
                <span className="font-semibold">Bundle Discount Applied!</span>
              </div>
              {completeBundles.map((bundle) => (
                <div key={bundle.promotion_id} className="flex items-center justify-between text-sm">
                  <span className="flex items-center gap-2">
                    <Gift className="h-4 w-4" />
                    {bundle.promotion_name}
                  </span>
                  <Badge className="bg-green-600 text-white">
                    {bundle.discount_type === "percentage"
                      ? `${bundle.discount_value}% OFF`
                      : `$${bundle.discount_value} OFF`}
                  </Badge>
                </div>
              ))}
              <p className="text-xs text-green-600 dark:text-green-400 mt-2">
                Discount will be applied at checkout
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Incomplete Bundles - Almost There */}
      {incompleteBundles.length > 0 && (
        <Card className="border-amber-200 bg-amber-50/50 dark:bg-amber-950/20">
          <CardContent className="p-4">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-amber-700 dark:text-amber-300">
                <Gift className="h-5 w-5" />
                <span className="font-semibold">Almost there!</span>
              </div>
              {incompleteBundles.map((bundle) => (
                <div key={bundle.promotion_id} className="text-sm">
                  <div className="flex items-center justify-between mb-1">
                    <span>{bundle.promotion_name}</span>
                    <Badge variant="outline">
                      {bundle.discount_type === "percentage"
                        ? `${bundle.discount_value}% OFF`
                        : `$${bundle.discount_value} OFF`}
                    </Badge>
                  </div>
                  {bundle.missing_products && bundle.missing_products.length > 0 && (
                    <p className="text-xs text-muted-foreground">
                      Add: {bundle.missing_products.join(", ")}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
