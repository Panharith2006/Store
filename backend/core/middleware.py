from typing import Callable


class AuthTokenFromCookieMiddleware:
    """Middleware that populates HTTP_AUTHORIZATION from an `auth_token` cookie.

    This allows token authentication to work when the client stores the token
    in a cookie (recommended for production with HttpOnly cookies) instead of
    sending it in localStorage.
    """

    def __init__(self, get_response: Callable):
        self.get_response = get_response

    def __call__(self, request):
        # If request already has Authorization header, do nothing
        if not request.META.get('HTTP_AUTHORIZATION'):
            token = request.COOKIES.get('auth_token')
            if token:
                # Prepend Token scheme expected by DRF TokenAuthentication
                request.META['HTTP_AUTHORIZATION'] = f'Token {token}'
        return self.get_response(request)
