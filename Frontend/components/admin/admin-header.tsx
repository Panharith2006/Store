"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Package, ShoppingCart, LogOut, Tag, Grid, Upload, Percent } from "lucide-react"
import { useAuth } from "@/contexts/auth-context"
import { useRouter } from "next/navigation"

export function AdminHeader() {
  const pathname = usePathname()
  const { logout } = useAuth()
  const router = useRouter()

  const handleLogout = () => {
    logout()
    router.push("/login")
  }

  const navItems = [
    { href: "/admin/product-management", label: "Product Management", icon: Package },
    { href: "/admin/brands", label: "Brands", icon: Tag },
    { href: "/admin/categories", label: "Categories", icon: Grid },
    { href: "/admin/stock-import", label: "Stock Import", icon: Upload },
    { href: "/admin/orders", label: "Order Management", icon: ShoppingCart },
    { href: "/admin/promotions", label: "Promotions", icon: Percent },
  ]

  return (
    <header className="border-b bg-card">
      <div className="container mx-auto px-4 py-4">
        <div className="flex items-center justify-between">
          <Link href="/admin/products" className="text-2xl font-bold text-primary">
            Admin Panel
          </Link>
          
          <nav className="flex items-center gap-1">
            {navItems.map((item) => {
              const Icon = item.icon
              const isActive = pathname === item.href
              return (
                <Link key={item.href} href={item.href}>
                  <Button
                    variant={isActive ? "default" : "ghost"}
                    className="gap-2"
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </Button>
                </Link>
              )
            })}
          </nav>

          <Button variant="ghost" onClick={handleLogout} className="gap-2">
            <LogOut className="h-4 w-4" />
            Logout
          </Button>
        </div>
      </div>
    </header>
  )
}
