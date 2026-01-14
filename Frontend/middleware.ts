import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

// Public routes (no auth required)
const PUBLIC_ROUTES: string[] = [
  '/',
  '/login',
  '/register',
  '/admin/login',
  '/otp',
  '/_next',
  '/favicon.ico',
  '/robots.txt',
  '/sitemap.xml',
  '/images',
  '/public',
]

// Auth-required routes
const PROTECTED_ROUTES: string[] = [
  '/checkout',
  '/cart',
  '/orders',
  '/profile',
  '/favorites',
  '/products',
]

// Helper
const startsWithAny = (p: string, prefixes: string[]) =>
  prefixes.some((x) => p === x || p.startsWith(x + '/'))

function isPublicPath(pathname: string) {
  return PUBLIC_ROUTES.some((pub) => pathname === pub || pathname.startsWith(pub + '/'))
}

export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl
  const role = req.cookies.get('auth_role')?.value || 'USER'
  const token = req.cookies.get('auth_token')?.value

  // Admin should not use storefront
  if ((pathname === '/products' || pathname.startsWith('/products/')) && role === 'ADMIN') {
    const url = req.nextUrl.clone()
    url.pathname = '/admin'
    return NextResponse.redirect(url)
  }

  // Allow public routes
  if (isPublicPath(pathname)) {
    return NextResponse.next()
  }

  // Protect user routes
  if (!token && startsWithAny(pathname, PROTECTED_ROUTES)) {
    const loginUrl = req.nextUrl.clone()
    loginUrl.pathname = '/login'
    loginUrl.searchParams.set('next', pathname + (search || ''))
    return NextResponse.redirect(loginUrl)
  }

  // Role-based access
  if (role === 'ADMIN' && startsWithAny(pathname, ['/cart', '/orders', '/favorites'])) {
    const url = req.nextUrl.clone()
    url.pathname = '/admin'
    return NextResponse.redirect(url)
  }

  if (role !== 'ADMIN' && pathname.startsWith('/admin')) {
    const url = req.nextUrl.clone()
    url.pathname = '/products'
    return NextResponse.redirect(url)
  }

  return NextResponse.next()
}

export const config = {
  // Match all paths; internal Next and API routes are excluded in code above.
  matcher: ['/:path*'],
}
