"use client"

import { useEffect, useState } from "react"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { PersonalInfo } from "./personal-info"
import { AddressManagement } from "./address-management"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Package, ShoppingBag, TrendingUp, Clock } from "lucide-react"
import { useAuth } from "@/contexts/auth-context"
import apiClient from "@/lib/api-client"

export function CustomerProfile() {
  const { token } = useAuth()
  const [orderStats, setOrderStats] = useState<any>(null)
  const [recentOrders, setRecentOrders] = useState<any[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (token) {
      fetchOrderData()
    }
  }, [token])

  const fetchOrderData = async () => {
    setLoading(true)
    try {
      const response = await apiClient.getOrders(token || undefined)
      if (response.data && !response.error) {
        const orders = Array.isArray(response.data) ? response.data : (response.data as any)?.results || []
        
        // Calculate stats
        const totalOrders = orders.length
        const deliveredOrders = orders.filter((o: any) => o.status === 'delivered').length
        const inProgressOrders = orders.filter((o: any) => 
          o.status === 'pending' || o.status === 'processing' || o.status === 'shipped'
        ).length
        const totalSpent = orders.reduce((sum: number, o: any) => {
          const subtotal = parseFloat(String(o.subtotal || 0)) || 0
          const discount = parseFloat(String(o.discount || 0)) || 0
          return sum + (subtotal - discount)
        }, 0)

        setOrderStats({
          totalOrders,
          deliveredOrders,
          inProgressOrders,
          totalSpent
        })

        // Get 3 most recent orders
        setRecentOrders(orders.slice(0, 3))
      }
    } catch (error) {
      console.error('Failed to fetch order data:', error)
    } finally {
      setLoading(false)
    }
  }

  const formatPrice = (price: number) => {
    return `$${price.toFixed(2)}`
  }

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    })
  }

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-8 flex items-center justify-between">
        <div>
          <h1 className="mb-2 text-3xl font-bold text-foreground">My Profile</h1>
          <p className="text-muted-foreground">Manage your account information and view your order history</p>
        </div>
        <Link href="/orders">
          <Button variant="outline" className="gap-2 bg-transparent">
            <Package className="h-4 w-4" />
            View All Orders
          </Button>
        </Link>
      </div>

      {/* Order Summary Cards */}
      {orderStats && (
        <div className="grid gap-4 md:grid-cols-4 mb-8">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Orders</CardTitle>
              <ShoppingBag className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{orderStats.totalOrders}</div>
              <p className="text-xs text-muted-foreground">All time orders</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Delivered</CardTitle>
              <Package className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{orderStats.deliveredOrders}</div>
              <p className="text-xs text-muted-foreground">Completed orders</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">In Progress</CardTitle>
              <Clock className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{orderStats.inProgressOrders}</div>
              <p className="text-xs text-muted-foreground">Active orders</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Spent</CardTitle>
              <TrendingUp className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{formatPrice(orderStats.totalSpent)}</div>
              <p className="text-xs text-muted-foreground">Lifetime value</p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Recent Orders */}
      {recentOrders.length > 0 && (
        <Card className="mb-8">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Recent Orders</CardTitle>
            <Link href="/orders">
              <Button variant="ghost" size="sm">View All</Button>
            </Link>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {recentOrders.map((order: any) => (
                <div key={order.id} className="flex items-center justify-between p-3 border rounded-lg hover:bg-accent/50 transition-colors">
                  <div className="flex-1">
                    <p className="font-medium">Order #{order.order_number || order.id}</p>
                    <p className="text-sm text-muted-foreground">
                      {formatDate(order.created_at)} • {order.total_items || 0} item{order.total_items !== 1 ? 's' : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <p className="font-semibold">{formatPrice(parseFloat(String((order.subtotal || 0)) - parseFloat(String(order.discount || 0))))}</p>
                      <p className="text-xs text-muted-foreground capitalize">{order.status || 'pending'}</p>
                    </div>
                    <Link href={`/orders/${order.id}`}>
                      <Button variant="outline" size="sm">View</Button>
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Profile Tabs */}
      <Tabs defaultValue="personal" className="space-y-6">
        <TabsList className="grid w-full grid-cols-2 bg-muted">
          <TabsTrigger value="personal">Personal Info</TabsTrigger>
          <TabsTrigger value="addresses">Addresses</TabsTrigger>
        </TabsList>

        <TabsContent value="personal">
          <PersonalInfo />
        </TabsContent>

        <TabsContent value="addresses">
          <AddressManagement />
        </TabsContent>
      </Tabs>
    </div>
  )
}
