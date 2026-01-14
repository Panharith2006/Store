"use client"

import { useState, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { AdminLayout } from "@/components/admin/admin-layout"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Plus, Edit, Trash2, Percent, DollarSign, Calendar, Tag, Eye } from "lucide-react"
import { useToast } from "@/hooks/use-toast"
import { useAuth } from "@/contexts/auth-context"
import { PromotionDialog } from "./promotion-dialog"

interface Promotion {
  id: number
  name: string
  discount_type: "percentage" | "fixed"
  discount_value: number
  start_date: string
  end_date: string
  is_active: boolean
  created_at: string
  promotion_products: any[]
  bundles: any[]
  is_bundle: boolean
}

export function PromotionsPage() {
  const [promotions, setPromotions] = useState<Promotion[]>([])
  const [loading, setLoading] = useState(true)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingPromotion, setEditingPromotion] = useState<Promotion | null>(null)
  const { toast } = useToast()

  const { token } = useAuth()

  useEffect(() => {
    fetchPromotions()
  }, [token])

  const fetchPromotions = async () => {
    try {
      setLoading(true)
      const response = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api"}/products/promotions/`,
        {
          headers: {
            ...(token ? { Authorization: `Token ${token}` } : {}),
          },
        }
      )

      if (response.ok) {
        const data = await response.json()
        setPromotions(data.results || data)
      } else {
        throw new Error("Failed to fetch promotions")
      }
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to load promotions",
        variant: "destructive",
      })
    } finally {
      setLoading(false)
    }
  }

  const handleDelete = async (id: number) => {
    if (!confirm("Are you sure you want to delete this promotion?")) return

    try {
      const response = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api"}/products/promotions/${id}/`,
        {
          method: "DELETE",
          headers: {
            ...(token ? { Authorization: `Token ${token}` } : {}),
          },
        }
      )

      if (response.ok) {
        toast({
          title: "Success",
          description: "Promotion deleted successfully",
        })
        fetchPromotions()
      } else {
        throw new Error("Failed to delete promotion")
      }
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to delete promotion",
        variant: "destructive",
      })
    }
  }

  const handleToggleActive = async (promotion: Promotion) => {
    try {
      const response = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api"}/products/promotions/${promotion.id}/`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Token ${token}` } : {}),
          },
          body: JSON.stringify({
            is_active: !promotion.is_active,
          }),
        }
      )

      if (response.ok) {
        toast({
          title: "Success",
          description: `Promotion ${!promotion.is_active ? "activated" : "deactivated"}`,
        })
        fetchPromotions()
      } else {
        throw new Error("Failed to update promotion")
      }
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to update promotion status",
        variant: "destructive",
      })
    }
  }

  const handleEdit = (promotion: Promotion) => {
    setEditingPromotion(promotion)
    setDialogOpen(true)
  }

  const handleCreate = () => {
    setEditingPromotion(null)
    setDialogOpen(true)
  }

  const handleDialogClose = (refresh?: boolean) => {
    setDialogOpen(false)
    setEditingPromotion(null)
    if (refresh) {
      fetchPromotions()
    }
  }

  const isExpired = (endDate: string) => {
    return new Date(endDate) < new Date()
  }

  const isUpcoming = (startDate: string) => {
    return new Date(startDate) > new Date()
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <p className="text-muted-foreground">Loading promotions...</p>
      </div>
    )
  }

  return (
    <AdminLayout>
      <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Promotions Management</h1>
          <p className="text-muted-foreground">
            Manage discount promotions and bundle deals
          </p>
        </div>
        <Button onClick={handleCreate} className="gap-2">
          <Plus className="h-4 w-4" />
          Create Promotion
        </Button>
      </div>

      {/* Promotions List */}
      <div className="grid gap-4">
        {promotions.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center justify-center h-64">
              <Tag className="h-12 w-12 text-muted-foreground mb-4" />
              <p className="text-muted-foreground text-center">
                No promotions found. Create your first promotion to get started.
              </p>
            </CardContent>
          </Card>
        ) : (
          promotions.map((promotion) => (
            <Card key={promotion.id}>
              <CardHeader>
                <div className="flex items-start justify-between">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <CardTitle className="text-xl">{promotion.name}</CardTitle>
                      {promotion.is_active && !isExpired(promotion.end_date) && !isUpcoming(promotion.start_date) && (
                        <Badge variant="default" className="bg-green-600">
                          Active
                        </Badge>
                      )}
                      {!promotion.is_active && (
                        <Badge variant="secondary">Inactive</Badge>
                      )}
                      {isExpired(promotion.end_date) && (
                        <Badge variant="destructive">Expired</Badge>
                      )}
                      {isUpcoming(promotion.start_date) && (
                        <Badge variant="outline">Upcoming</Badge>
                      )}
                      {promotion.is_bundle && (
                        <Badge variant="outline" className="gap-1">
                          <Tag className="h-3 w-3" />
                          Bundle Deal
                        </Badge>
                      )}
                    </div>
                    <CardDescription className="flex items-center gap-4 text-sm">
                      <span className="flex items-center gap-1">
                        <Calendar className="h-3 w-3" />
                        {new Date(promotion.start_date).toLocaleDateString()} - {new Date(promotion.end_date).toLocaleDateString()}
                      </span>
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleEdit(promotion)}
                      className="gap-2"
                    >
                      <Edit className="h-4 w-4" />
                      Edit
                    </Button>
                    
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleDelete(promotion.id)}
                      className="gap-2 text-destructive hover:text-destructive"
                    >
                      <Trash2 className="h-4 w-4" />
                      Delete
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <div className="grid gap-4 md:grid-cols-2">
                  {/* Discount Info */}
                  <div className="space-y-2">
                    <h4 className="font-semibold text-sm">Discount</h4>
                    <div className="flex items-center gap-2">
                      {promotion.discount_type === "percentage" ? (
                        <>
                          <Percent className="h-4 w-4 text-primary" />
                          <span className="text-2xl font-bold text-primary">
                            {promotion.discount_value}%
                          </span>
                          <span className="text-sm text-muted-foreground">off</span>
                        </>
                      ) : (
                        <>
                          <DollarSign className="h-4 w-4 text-primary" />
                          <span className="text-2xl font-bold text-primary">
                            ${promotion.discount_value}
                          </span>
                          <span className="text-sm text-muted-foreground">off</span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Applicable Products/Bundles */}
                  <div className="space-y-2">
                    {/* <h4 className="font-semibold text-sm">Applies To</h4> */}
                    {promotion.is_bundle ? (
                      <div className="text-sm">
                        <Badge variant="outline" className="mb-2">Bundle Deal</Badge>
                        <p className="text-muted-foreground">
                          Requires {promotion.bundles?.length || 0} product(s) in cart
                        </p>
                        {promotion.bundles && promotion.bundles.length > 0 && (
                          <ul className="list-disc list-inside mt-2 space-y-1">
                            {promotion.bundles.map((bundle: any, idx: number) => (
                              <li key={idx} className="text-xs">
                                {bundle.required_product_name || `Product ID: ${bundle.required_product_id}`}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    ) : (
                      <div className="text-sm">
                        {/* <p className="text-muted-foreground">
                          {promotion.promotion_products?.length || 0} product(s)/variant(s)
                        </p> */}
                        {promotion.promotion_products && promotion.promotion_products.length > 0 && (
                          <ul className="list-disc list-inside mt-2 space-y-1">
                            {promotion.promotion_products.slice(0, 3).map((item: any, idx: number) => (
                              <li key={idx} className="text-xs">
                                {item.product_name || item.variant_sku || "Product"}
                              </li>
                            ))}
                            {promotion.promotion_products.length > 3 && (
                              <li className="text-xs text-muted-foreground">
                                +{promotion.promotion_products.length - 3} more
                              </li>
                            )}
                          </ul>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Toggle Active Button */}
                <div className="mt-4 pt-4 border-t">
                  <Button
                    variant={promotion.is_active ? "outline" : "default"}
                    size="sm"
                    onClick={() => handleToggleActive(promotion)}
                  >
                    {promotion.is_active ? "Deactivate" : "Activate"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>

      {/* Create/Edit Dialog */}
      <PromotionDialog
        open={dialogOpen}
        onClose={handleDialogClose}
        promotion={editingPromotion}
      />
      </div>
    </AdminLayout>
  )
}
