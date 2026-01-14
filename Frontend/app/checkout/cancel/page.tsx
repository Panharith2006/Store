"use client"

import { useRouter } from "next/navigation"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { XCircle, ShoppingCart, ArrowLeft } from "lucide-react"

export default function CheckoutCancelPage() {
  const router = useRouter()

  return (
    <div className="container mx-auto px-4 py-16">
      <div className="max-w-2xl mx-auto">
        <Card>
          <CardHeader className="text-center">
            <div className="flex justify-center mb-4">
              <div className="rounded-full bg-yellow-100 dark:bg-yellow-900 p-3">
                <XCircle className="h-12 w-12 text-yellow-600 dark:text-yellow-400" />
              </div>
            </div>
            <CardTitle className="text-3xl">Payment Cancelled</CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="text-center space-y-2">
              <p className="text-lg text-muted-foreground">
                Your payment was cancelled.
              </p>
              <p className="text-sm text-muted-foreground">
                No charges have been made to your account.
              </p>
            </div>

            <div className="space-y-3 pt-4">
              <div className="flex items-start gap-3 p-4 border rounded-lg bg-blue-50 dark:bg-blue-950/20 border-blue-200 dark:border-blue-900">
                <ShoppingCart className="h-5 w-5 text-blue-600 dark:text-blue-400 mt-0.5" />
                <div className="flex-1">
                  <p className="font-medium text-blue-900 dark:text-blue-100">
                    Your cart is still available
                  </p>
                  <p className="text-sm text-blue-700 dark:text-blue-300 mt-1">
                    All items remain in your cart with their locked prices. You can complete your purchase whenever you're ready.
                  </p>
                </div>
              </div>

              <div className="p-4 border rounded-lg">
                <p className="font-medium mb-2">Why did this happen?</p>
                <ul className="text-sm text-muted-foreground space-y-1">
                  <li>• You clicked the back button or cancelled the payment</li>
                  <li>• The payment window was closed</li>
                  <li>• There was a timeout during the payment process</li>
                </ul>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 pt-4">
              <Button
                onClick={() => router.push("/cart")}
                className="flex-1"
                size="lg"
              >
                <ArrowLeft className="mr-2 h-4 w-4" />
                Return to Cart
              </Button>
              <Button
                onClick={() => router.push("/products")}
                variant="outline"
                className="flex-1"
                size="lg"
              >
                Continue Shopping
              </Button>
            </div>

            <div className="text-center pt-2">
              <p className="text-xs text-muted-foreground">
                Need help? <a href="/contact" className="text-primary hover:underline">Contact our support team</a>
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
