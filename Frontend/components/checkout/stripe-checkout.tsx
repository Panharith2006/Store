"use client"

import { Elements } from "@stripe/react-stripe-js"
import { loadStripe, StripeElementsOptions } from "@stripe/stripe-js"
import { CheckoutForm } from "./checkout-form"
import { useEffect, useState } from "react"
import apiClient from "@/lib/api-client"
import { useAuth } from "@/contexts/auth-context"

const stripePromise = loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || "")

interface StripeCheckoutProps {
  amount: number
  orderId: string
  onSuccess: () => void
  onCancel: () => void
}

export function StripeCheckout({ amount, orderId, onSuccess, onCancel }: StripeCheckoutProps) {
  const [clientSecret, setClientSecret] = useState<string>("")
  const [error, setError] = useState<string>("")
  const { token } = useAuth()

  useEffect(() => {
    // Create PaymentIntent as soon as the page loads
    const createPaymentIntent = async () => {
      try {
        const response = await apiClient.request("/orders/create-payment-intent/", {
          method: "POST",
          token,
          body: JSON.stringify({
            order_id: orderId,
            amount: Math.round(amount * 100), // Convert to cents
          }),
        })

        if (response.error) {
          setError(response.error)
        } else {
          setClientSecret(response.data.client_secret)
        }
      } catch (err: any) {
        setError(err.message || "Failed to initialize payment")
      }
    }

    createPaymentIntent()
  }, [amount, orderId, token])

  const options: StripeElementsOptions = {
    clientSecret,
    appearance: {
      theme: "stripe",
    },
  }

  if (error) {
    return (
      <div className="p-6 text-center">
        <p className="text-destructive mb-4">{error}</p>
        <button onClick={onCancel} className="text-primary underline">
          Go back
        </button>
      </div>
    )
  }

  if (!clientSecret) {
    return (
      <div className="p-6 text-center">
        <p className="text-muted-foreground">Loading payment...</p>
      </div>
    )
  }

  return (
    <Elements options={options} stripe={stripePromise}>
      <CheckoutForm onSuccess={onSuccess} onCancel={onCancel} />
    </Elements>
  )
}
