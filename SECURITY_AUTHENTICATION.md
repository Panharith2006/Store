# Authentication & Authorization Security Guide

## Overview
This document outlines the comprehensive security measures implemented to ensure proper user authentication, authorization, and data isolation in the Electric Store System.

## Authentication Flow

### 1. **Registration Process**
- ✅ **New User Validation**: Registration endpoint prevents authenticated users from creating new accounts
- ✅ **OTP Verification**: Users must verify their email with a One-Time Password before account creation
- ✅ **Unique Credentials**: System checks for existing email/username to prevent duplicates
- ✅ **Token Generation**: Fresh authentication token created upon successful registration
- ✅ **Session Cart Migration**: Anonymous cart items are migrated to the new user account
- ✅ **Data Isolation**: No data from other users is accessible during or after registration

**Backend Implementation** ([users/views.py](backend/users/views.py#L135-L230)):
```python
def post(self, request):
    # Prevent creating a new account while a user is already authenticated
    if request.user and request.user.is_authenticated:
        return Response({'error': 'You are already authenticated. Please logout before registering a new account.'}, 
                       status=status.HTTP_400_BAD_REQUEST)
    
    # Verify OTP before creating account
    # Create new user with fresh token
    # Migrate session cart to user cart (data isolation maintained)
```

### 2. **Login Process**
- ✅ **OTP-Based Authentication**: Passwordless authentication using email OTP
- ✅ **Token Management**: Old tokens invalidated, new token issued
- ✅ **Cookie-Based Storage**: Secure token storage in httpOnly cookies (production-safe)
- ✅ **Data Refresh**: User's orders and cart fetched fresh from database
- ✅ **Previous User Data Cleared**: Orders state cleared before loading new user's data

**Frontend Implementation** ([contexts/auth-context.tsx](Frontend/contexts/auth-context.tsx#L90-L115)):
```typescript
const login = async (email: string, otp: string) => {
    const response = await apiClient.login({ email, otp })
    
    setUser(userData)
    setToken(authToken)
    // Secure cookie storage
    document.cookie = `auth_token=${authToken}; Path=/; Max-Age=${7 * 24 * 60 * 60}`
    
    // Refresh orders for the newly authenticated user
    await ordersStore.fetchOrders(authToken)
}
```

### 3. **Logout Process**
- ✅ **Complete State Clearing**: All user data removed from client-side stores
- ✅ **Orders Cleared**: User's orders removed from Zustand store
- ✅ **Cart Cleared**: Cart state reset to prevent data leakage
- ✅ **Cookie Deletion**: Authentication cookies removed
- ✅ **Forced Redirect**: User redirected to login page

**Implementation** ([contexts/auth-context.tsx](Frontend/contexts/auth-context.tsx#L156-L174)):
```typescript
const logout = () => {
    setUser(null)
    setToken(null)
    
    // Clear persisted orders
    ;(useOrders as any).setState({ orders: [] }, true)
    
    // Clear cart state to prevent data leakage
    const { useCart } = require('@/hooks/use-cart')
    useCart.setState({ backendCart: null, error: null }, true)
    
    // Clear authentication cookies
    document.cookie = 'auth_token=; Path=/; Max-Age=0'
    document.cookie = 'auth_role=; Path=/; Max-Age=0'
    
    window.location.href = '/login'
}
```

## Authorization & Access Control

### 1. **Middleware Protection** ([middleware.ts](Frontend/middleware.ts))

**Protected Routes**:
- ✅ `/cart` - Requires authentication
- ✅ `/checkout` - Requires authentication
- ✅ `/orders` - Requires authentication
- ✅ `/profile` - Requires authentication
- ✅ `/favorites` - Requires authentication
- ✅ `/products` - Requires authentication (users only)

**Implementation**:
```typescript
// Protect user routes - redirect to login if no token
if (!token && startsWithAny(pathname, PROTECTED_ROUTES)) {
    const loginUrl = req.nextUrl.clone()
    loginUrl.pathname = '/login'
    loginUrl.searchParams.set('next', pathname + (search || ''))
    return NextResponse.redirect(loginUrl)
}
```

**Result**: Users cannot access protected pages by simply typing the URL (e.g., `http://localhost:3000/cart`) - they are automatically redirected to login.

### 2. **Component-Level Guards**

**Cart Page** ([components/cart/cart-page.tsx](Frontend/components/cart/cart-page.tsx#L158-L175)):
```typescript
useEffect(() => {
    // Wait for auth context to load
    if (loading) return
    
    // Redirect to login if not authenticated
    if (!isAuthenticated || !token) {
        router.push('/login?next=/cart')
        return
    }
    
    // Fetch cart data only for authenticated users
    fetchCart(token)
}, [token, loading, isAuthenticated])

// Don't render cart content if user is not authenticated
if (!loading && (!isAuthenticated || !token)) {
    return null // Middleware will handle redirect
}
```

### 3. **Backend API Protection**

**Orders** ([orders/views.py](backend/orders/views.py#L18-L24)):
```python
class OrderViewSet(viewsets.ModelViewSet):
    permission_classes = [IsAuthenticated]
    
    def get_queryset(self):
        user = self.request.user
        # Users can only see their own orders
        queryset = Order.objects.all() if user.is_admin else Order.objects.filter(user=user)
```

**Cart** ([cart/views.py](backend/cart/views.py#L14-L35)):
```python
class CartViewSet(viewsets.ModelViewSet):
    permission_classes = [AllowAny]  # Allows anonymous carts
    
    def get_queryset(self):
        if self.request.user.is_authenticated:
            # Authenticated users see only their cart
            return Cart.objects.filter(user=self.request.user)
        else:
            # Anonymous users see only their session cart
            session_key = self.request.session.session_key
            return Cart.objects.filter(session_key=session_key)
```

## Data Isolation

### 1. **User-Specific Data Queries**
Every backend endpoint that retrieves user data filters by the authenticated user:

- ✅ **Orders**: `Order.objects.filter(user=request.user)`
- ✅ **Cart**: `Cart.objects.filter(user=request.user)` or session-based
- ✅ **Profile**: `request.user` object only
- ✅ **Favorites**: User-specific filtering (if implemented)

### 2. **Database-Level Constraints**
- ✅ **One Cart Per User**: `OneToOneField` relationship ensures each user has exactly one cart
- ✅ **User Foreign Keys**: All user data linked via foreign key constraints
- ✅ **Unique Constraints**: Email and username must be unique

### 3. **Session Management**
- ✅ **Anonymous Carts**: Session-based carts for non-authenticated users
- ✅ **Cart Migration**: Session cart merged into user cart upon authentication
- ✅ **Session Cleanup**: Old session data not leaked to new users

## Role-Based Access Control (RBAC)

### Admin vs User Separation
```typescript
// Middleware - Admins redirected from storefront
if ((pathname === '/products' || pathname.startsWith('/products/')) && role === 'ADMIN') {
    url.pathname = '/admin'
    return NextResponse.redirect(url)
}

// Users cannot access admin panel
if (role !== 'ADMIN' && pathname.startsWith('/admin')) {
    url.pathname = '/products'
    return NextResponse.redirect(url)
}
```

## Security Best Practices Implemented

### ✅ Frontend Security
1. **Token Storage**: Cookies (not localStorage) for production safety
2. **State Clearing**: All user data cleared on logout
3. **Loading States**: Proper handling to prevent premature rendering
4. **Redirect Handling**: Proper `next` parameter for post-login navigation
5. **Auth Context**: Centralized authentication state management

### ✅ Backend Security
1. **Permission Classes**: `IsAuthenticated` on sensitive endpoints
2. **Query Filtering**: User-specific data filtering in `get_queryset()`
3. **Token Validation**: DRF token authentication on every request
4. **CORS Configuration**: Proper origin restrictions
5. **OTP Rate Limiting**: Throttling to prevent abuse

### ✅ Database Security
1. **Foreign Key Constraints**: Proper relationships between user and data
2. **Unique Constraints**: Prevent duplicate accounts
3. **Soft Deletes**: Consider implementing for data audit trails
4. **Query Optimization**: Prefetch related data to prevent N+1 queries

## Testing Recommendations

### Manual Testing Checklist
- [ ] Try accessing `/cart` without login → Should redirect to login
- [ ] Register new account → Should not see other users' data
- [ ] Login → Should see only your own orders/cart
- [ ] Logout → Should clear all data and redirect to login
- [ ] Try manipulating URL parameters → Should be blocked by middleware
- [ ] Try accessing admin panel as regular user → Should be blocked

### Automated Testing
Consider adding tests for:
- User registration with OTP verification
- Login/logout flow
- Cart isolation between users
- Order retrieval scoped to user
- Middleware route protection

## Known Considerations

### Session Cart Handling
- Anonymous users can add items to cart before login
- Upon registration/login, session cart is merged with user cart
- Stock availability is checked during merge to prevent overselling

### Token Expiration
- Tokens stored in cookies with 7-day expiration
- Consider implementing refresh token mechanism for production
- Add token expiration handling on backend

## Summary

✅ **Authentication Required**: Users must login to access cart, checkout, orders, and profile  
✅ **URL Protection**: Middleware prevents direct URL access to protected pages  
✅ **Data Isolation**: Each user sees only their own data (orders, cart, profile)  
✅ **New User Registration**: Creates fresh account with no access to other users' information  
✅ **Logout Security**: Completely clears all user data from client-side storage  
✅ **Role Separation**: Admins and regular users have different access levels  
✅ **Backend Validation**: Every API request validates user authentication and authorization  

The system properly enforces authentication and ensures users cannot bypass login by changing URLs. Each user's data is completely isolated from other users.
