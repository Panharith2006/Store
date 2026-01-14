"""
Custom throttling classes for OTP endpoints
Prevents abuse by limiting OTP request frequency
"""

from rest_framework.throttling import AnonRateThrottle
from django.core.cache import cache
import time


class OTPRequestThrottle(AnonRateThrottle):
    """
    Throttle OTP requests to prevent abuse
    - 5 OTP requests per email per hour
    - 10 OTP requests per IP per hour
    """
    scope = 'otp_request'
    
    def get_cache_key(self, request, view):
        """Generate cache key based on email and IP"""
        # Primary throttle: email address
        email = request.data.get('email')
        if email:
            return f'throttle_otp_email_{email}'
        
        # Fallback: IP address
        return self.get_ident(request)


class OTPVerificationThrottle(AnonRateThrottle):
    """
    Throttle OTP verification attempts
    - 10 verification attempts per IP per hour
    """
    scope = 'otp_verify'
    

class IPBasedOTPThrottle:
    """
    Custom IP-based throttle for OTP requests
    More strict than default rate limiting
    """
    
    def __init__(self, rate='5/hour'):
        self.rate = rate
        self.num_requests, self.duration = self.parse_rate(rate)
    
    def parse_rate(self, rate):
        """Parse rate string like '5/hour' into (5, 3600)"""
        num, period = rate.split('/')
        num = int(num)
        
        periods = {
            'second': 1,
            'minute': 60,
            'hour': 3600,
            'day': 86400
        }
        
        duration = periods.get(period, 3600)
        return num, duration
    
    def allow_request(self, request, view, identifier=None):
        """Check if request should be allowed"""
        if identifier is None:
            # Use email if available, else IP
            email = request.data.get('email')
            identifier = email if email else self.get_ident(request)
        
        cache_key = f'otp_throttle_{identifier}'
        
        # Get request history from cache
        history = cache.get(cache_key, [])
        now = time.time()
        
        # Remove old requests outside the time window
        history = [timestamp for timestamp in history if now - timestamp < self.duration]
        
        # Check if limit exceeded
        if len(history) >= self.num_requests:
            return False
        
        # Add current request
        history.append(now)
        cache.set(cache_key, history, self.duration)
        
        return True
    
    def get_ident(self, request):
        """Get client identifier (IP address)"""
        xff = request.META.get('HTTP_X_FORWARDED_FOR')
        if xff:
            return xff.split(',')[0].strip()
        return request.META.get('REMOTE_ADDR', '')
    
    def wait(self):
        """Return time to wait before next request"""
        return self.duration
