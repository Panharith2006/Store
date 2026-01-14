"use client"

import { Suspense } from "react"
import { ProductList } from "@/components/products/product-list"
import { ShopHeader } from "@/components/shop/shop-header"
import { Loader2 } from "lucide-react"

function ProductListFallback() {
  return (
    <div className="container mx-auto px-4 py-20 flex justify-center">
      <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
    </div>
  )
}

export default function ProductsPage() {
  return (
    <div className="min-h-screen bg-background">
      <ShopHeader />
      <Suspense fallback={<ProductListFallback />}>
        <ProductList />
      </Suspense>
    </div>
  )
}
