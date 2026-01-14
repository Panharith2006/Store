"use client"

// Home page - redirects to appropriate location based on auth status
// Project starts with login page for unauthenticated users

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "@/contexts/auth-context"

export default function HomePage() {
  const router = useRouter()
  const { isAuthenticated, isAdmin, loading } = useAuth()

  useEffect(() => {
    // Wait for auth context to finish loading
    if (loading) return

    // Redirect based on authentication status
    if (isAuthenticated) {
      // Route authenticated users based on their role
      if (isAdmin) {
        router.replace("/admin")
      } else {
        router.replace("/products")
      }
    } else {
      // Project always starts with login page
      router.replace("/login")
    }
  }, [isAuthenticated, isAdmin, loading, router])

  // Show loading spinner while redirecting
  return (
    <div className="min-h-screen bg-background flex items-center justify-center">
      <div className="text-center">
        <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-current border-r-transparent align-[-0.125em]"></div>
        <p className="mt-4 text-muted-foreground">Loading...</p>
      </div>
    </div>
  )
}

// ==================== COMMENTED OUT - NO LONGER NEEDED ====================
// Home page marketing content removed - project starts directly with login
// 
// import Link from "next/link"
// import { Button } from "@/components/ui/button"
// import { Card, CardContent } from "@/components/ui/card"
// import { ShoppingBag, Shield, Smartphone, User } from "lucide-react"
// import { Navigation } from "@/components/navigation"
//
// {/* Hero Section */}
// {/* <section className="container mx-auto px-4 py-20">
//   <div className="mx-auto max-w-3xl text-center">
//     <h1 className="mb-6 text-5xl font-bold leading-tight text-balance">
//       Your Trusted Electronics Store Management System
//     </h1>
//     <p className="mb-8 text-lg text-muted-foreground text-pretty">
//       Secure, fast, and reliable platform for managing your electronic store operations with advanced customer features
//     </p>
//     <div className="flex flex-col items-center gap-6">
//       <div className="flex flex-wrap justify-center gap-4">
//         <Link href="/register">
//           <Button size="lg" className="gap-2">
//             <User className="h-5 w-5" />
//             Create Customer Account
//           </Button>
//         </Link>
//         <Link href="/login">
//           <Button size="lg" variant="outline">
//             Customer Sign In
//           </Button>
//         </Link>
//       </div>
//       <div className="flex items-center gap-2 text-sm text-muted-foreground">
//         <Shield className="h-4 w-4" />
//         <span>Admin user?</span>
//         <Link href="/admin/login" className="font-medium text-primary hover:underline">
//           Login as Admin
//         </Link>
//       </div>
//     </div>
//   </div>
// </section> */}
//
// {/* Features Section */}
// {/* <section className="container mx-auto px-4 py-16">
//   <div className="grid gap-6 md:grid-cols-3">
//     <Card className="border-border bg-card">
//       <CardContent className="pt-6">
//         <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-primary/10">
//           <Smartphone className="h-6 w-6 text-primary" />
//         </div>
//         <h3 className="mb-2 text-xl font-semibold text-card-foreground">Phone Authentication</h3>
//         <p className="text-muted-foreground">
//           Secure login with phone number and OTP verification for enhanced security
//         </p>
//       </CardContent>
//     </Card>
//     <Card className="border-border bg-card">
//       <CardContent className="pt-6">
//         <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-accent/10">
//           <Shield className="h-6 w-6 text-accent" />
//         </div>
//         <h3 className="mb-2 text-xl font-semibold text-card-foreground">Secure Profile</h3>
//         <p className="text-muted-foreground">
//           Manage your personal information, addresses, and payment methods safely
//         </p>
//       </CardContent>
//     </Card>
//     <Card className="border-border bg-card">
//       <CardContent className="pt-6">
//         <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-primary/10">
//           <User className="h-6 w-6 text-primary" />
//         </div>
//         <h3 className="mb-2 text-xl font-semibold text-card-foreground">Customer Dashboard</h3>
//         <p className="text-muted-foreground">
//           Access your orders, preferences, and account settings in one place
//         </p>
//       </CardContent>
//     </Card>
//   </div>
// </section> */}
