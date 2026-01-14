"""
Custom pagination classes for the API
"""
from rest_framework.pagination import PageNumberPagination


class StandardResultsSetPagination(PageNumberPagination):
    """
    Standard pagination with configurable page size.
    Allows clients to request larger page sizes for admin interfaces.
    """
    page_size = 20
    page_size_query_param = 'page_size'
    max_page_size = 10000  # Allow large page sizes for admin panels
