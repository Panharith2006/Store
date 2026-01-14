from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin
from .models import User, OTP

# ----------------------------
# User Admin
# ----------------------------
@admin.register(User)
class UserAdmin(BaseUserAdmin):
    # Columns shown in the list page
    list_display = ['username', 'email', 'role', 'is_active', 'is_staff', 'email_verified', 'created_at']
    
    # Filters on the right sidebar
    list_filter = ['role', 'is_active', 'is_staff', 'email_verified']
    
    # Search bar fields
    search_fields = ['username', 'email', 'phone_number']
    
    # Ordering
    ordering = ['-created_at']
    
    # Fields when viewing/editing a user
    fieldsets = (
        (None, {'fields': ('username', 'password')}),
        ('Personal Info', {'fields': ('email', 'phone_number')}),
        ('Permissions', {'fields': ('role', 'is_active', 'is_staff', 'is_superuser', 'groups', 'user_permissions')}),
        ('Important Dates', {'fields': ('last_login', 'date_joined')}),
    )
    
    # Fields when adding a new user
    add_fieldsets = (
        (None, {'classes': ('wide',), 'fields': ('username', 'email', 'password1', 'password2', 'role')}),
    )
    
    # Make fields read-only
    readonly_fields = ['last_login', 'date_joined']

    # Custom actions
    actions = ['make_admin', 'make_user', 'activate_users', 'deactivate_users', 'verify_email']

    def make_admin(self, request, queryset):
        updated = queryset.update(role=User.Role.ADMIN, is_staff=True)
        self.message_user(request, f'{updated} user(s) promoted to admin.')
    make_admin.short_description = "Promote selected users to Admin"

    def make_user(self, request, queryset):
        updated = queryset.update(role=User.Role.USER, is_staff=False)
        self.message_user(request, f'{updated} user(s) demoted to User.')
    make_user.short_description = "Demote selected users to User"

    def activate_users(self, request, queryset):
        updated = queryset.update(is_active=True)
        self.message_user(request, f'{updated} user(s) activated.')
    activate_users.short_description = "Activate selected users"

    def deactivate_users(self, request, queryset):
        updated = queryset.update(is_active=False)
        self.message_user(request, f'{updated} user(s) deactivated.')
    deactivate_users.short_description = "Deactivate selected users"

    def verify_email(self, request, queryset):
        updated = queryset.update(email_verified=True)
        self.message_user(request, f'{updated} user(s) email verified.')
    verify_email.short_description = "Verify email for selected users"


# ----------------------------
# OTP Admin
# ----------------------------
@admin.register(OTP)
class OTPAdmin(admin.ModelAdmin):
    list_display = ['email', 'otp_code', 'is_verified', 'attempts', 'created_at', 'expires_at', 'is_valid_display']
    list_filter = ['is_verified', 'created_at']
    search_fields = ['email', 'otp_code']
    ordering = ['-created_at']
    readonly_fields = ['created_at']

    def is_valid_display(self, obj):
        return obj.is_valid()
    is_valid_display.short_description = 'Is Valid'
    is_valid_display.boolean = True
