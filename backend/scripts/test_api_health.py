"""
Backend API Health Check
Tests key endpoints to ensure backend is properly configured
"""

import requests
import json

BASE_URL = "http://127.0.0.1:8000/api"

def test_endpoint(name, method, url, data=None, token=None):
    """Test a single endpoint"""
    headers = {'Content-Type': 'application/json'}
    if token:
        headers['Authorization'] = f'Token {token}'
    
    try:
        if method == 'GET':
            response = requests.get(url, headers=headers)
        elif method == 'POST':
            response = requests.post(url, json=data, headers=headers)
        elif method == 'PATCH':
            response = requests.patch(url, json=data, headers=headers)
        elif method == 'DELETE':
            response = requests.delete(url, headers=headers)
        
        print(f"✓ {name}: {response.status_code}")
        if response.status_code >= 400:
            print(f"  Error: {response.text[:200]}")
        return response
    except Exception as e:
        print(f"✗ {name}: {str(e)}")
        return None

def main():
    print("=" * 50)
    print("Backend API Health Check")
    print("=" * 50)
    
    # Test public endpoints
    print("\n📋 Testing Public Endpoints:")
    test_endpoint("Products List", "GET", f"{BASE_URL}/products/products/")
    test_endpoint("Categories List", "GET", f"{BASE_URL}/products/products/categories/")
    test_endpoint("Brands List", "GET", f"{BASE_URL}/products/products/brands/")
    
    # Test cart endpoints (anonymous)
    print("\n🛒 Testing Cart Endpoints (Anonymous):")
    cart_response = test_endpoint("Get Cart", "GET", f"{BASE_URL}/cart/")
    
    # Test auth endpoints
    print("\n🔐 Testing Auth Endpoints:")
    test_endpoint("Send OTP", "POST", f"{BASE_URL}/users/send-otp/", 
                 {"email": "test@example.com", "purpose": "register"})
    
    # Test categories CRUD
    print("\n📁 Testing Categories Endpoints:")
    test_endpoint("List Categories", "GET", f"{BASE_URL}/products/categories/")
    
    # Test variants
    print("\n🎨 Testing Variants Endpoints:")
    test_endpoint("List Variants", "GET", f"{BASE_URL}/products/variants/")
    
    # Test favorites (should require auth)
    print("\n⭐ Testing Favorites Endpoints:")
    test_endpoint("List Favorites (No Auth)", "GET", f"{BASE_URL}/products/favorites/")
    
    print("\n" + "=" * 50)
    print("Health check complete!")
    print("=" * 50)

if __name__ == "__main__":
    main()
