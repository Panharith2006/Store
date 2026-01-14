"use client"

import { useEffect, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { CheckCircle2, Loader2, Package } from "lucide-react"
import { useAuth } from "@/contexts/auth-context"
import { useCart } from "@/hooks/use-cart"

export default function CheckoutSuccessPage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { token } = useAuth()
  const { fetchCart } = useCart()
  
  const [isLoading, setIsLoading] = useState(true)
  const [processingError, setProcessingError] = useState<string | null>(null)
  const sessionId = searchParams.get("session_id")

  useEffect(() => {
    const processPayment = async () => {
      if (!token || !sessionId) {
        setIsLoading(false)
        return
      }

      try {
        // Call fallback endpoint to process the checkout session
        // This ensures order is marked paid even when webhooks don't reach localhost
        const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000/api"
        const response = await fetch(`${API_BASE}/orders/process-checkout-session/`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Token ${token}`,
          },
          body: JSON.stringify({ session_id: sessionId }),
        })

        if (!response.ok) {
          // Try JSON error first, otherwise fallback to text
          let errMsg = 'Failed to process payment'
          try {
            const error = await response.json()
            errMsg = error.error || error.detail || JSON.stringify(error) || errMsg
            console.error("Failed to process checkout session:", error)
          } catch (e) {
            try {
              const txt = await response.text()
              if (txt) errMsg = txt
              console.error("Failed to process checkout session:", txt)
            } catch (e2) {
              // ignore
            }
          }
          setProcessingError(errMsg)
        }
      } catch (error) {
        console.error("Error processing checkout session:", error)
        setProcessingError("Network error while processing payment")
      }

      // Refresh cart regardless of processing result
      if (token) {
        fetchCart(token).finally(() => {
          setIsLoading(false)
        })
      } else {
        setIsLoading(false)
      }
    }

    processPayment()
  }, [token, sessionId])

  if (isLoading) {
    return (
      <div className="container mx-auto px-4 py-16">
        <div className="max-w-2xl mx-auto">
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <span className="ml-3">Processing your order...</span>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="container mx-auto px-4 py-16">
      <div className="max-w-2xl mx-auto">
        <Card>
          <CardHeader className="text-center">
            <div className="flex justify-center mb-4">
              <div className="rounded-full bg-green-100 dark:bg-green-900 p-3">
                <CheckCircle2 className="h-12 w-12 text-green-600 dark:text-green-400" />
              </div>
            </div>
            <CardTitle className="text-3xl">Payment Successful!</CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="text-center space-y-2">
              <p className="text-lg text-muted-foreground">
                Thank you for your purchase!
              </p>
              <p className="text-sm text-muted-foreground">
                Your order has been confirmed and is being processed.
              </p>
              {sessionId && (
                <div className="mt-4 p-3 bg-muted rounded-lg">
                  <p className="text-xs text-muted-foreground">Session ID</p>
                  <p className="text-sm font-mono break-all">{sessionId}</p>
                </div>
              )}
            </div>

            <div className="space-y-3 pt-4">
              <div className="flex items-start gap-3 p-4 border rounded-lg">
                <Package className="h-5 w-5 text-primary mt-0.5" />
                <div>
                  <p className="font-medium">What's Next?</p>
                  <ul className="text-sm text-muted-foreground mt-2 space-y-1">
                    <li>• You will receive an order confirmation email shortly</li>
                    <li>• Track your order status in the Orders section</li>
                    <li>• Your items will be shipped within 1-2 business days</li>
                  </ul>
                </div>
              </div>

              <div className="flex items-center gap-2 p-4 border rounded-lg bg-green-50 dark:bg-green-950/20 border-green-200 dark:border-green-900">
                <CheckCircle2 className="h-5 w-5 text-green-600 dark:text-green-400" />
                <div className="flex-1">
                  <p className="text-sm font-medium text-green-900 dark:text-green-100">
                    Payment processed successfully
                  </p>
                  <p className="text-xs text-green-700 dark:text-green-300">
                    Your locked prices were applied to this order
                  </p>
                </div>
                <Badge variant="secondary" className="bg-green-100 dark:bg-green-900 text-green-700 dark:text-green-300">
                  Paid
                </Badge>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 pt-4">
              <Button
                onClick={() => router.push("/orders")}
                className="flex-1"
                size="lg"
              >
                View My Orders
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
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
