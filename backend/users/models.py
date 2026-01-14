from django.db import models
from django.contrib.auth.models import AbstractUser, BaseUserManager
from django.core.validators import RegexValidator
from django.utils import timezone
from datetime import timedelta
import random
import string


class UserManager(BaseUserManager):
    """Custom user manager that ensures roles are set correctly for users and superusers."""

    use_in_migrations = True

    def _create_user(self, username, email, password, **extra_fields):
        if not username:
            raise ValueError('The given username must be set')
        email = self.normalize_email(email)
        user = self.model(username=username, email=email, **extra_fields)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_user(self, username, email=None, password=None, **extra_fields):
        extra_fields.setdefault('is_staff', False)
        extra_fields.setdefault('is_superuser', False)
        # Ensure normal users get USER role unless explicitly provided (but serializers should not allow it)
        extra_fields.setdefault('role', 'USER')
        return self._create_user(username, email, password, **extra_fields)

    def create_superuser(self, username, email=None, password=None, **extra_fields):
        extra_fields.setdefault('is_staff', True)
        extra_fields.setdefault('is_superuser', True)
        # Force superuser role to ADMIN
        extra_fields['role'] = 'ADMIN'

        if extra_fields.get('is_staff') is not True:
            raise ValueError('Superuser must have is_staff=True.')
        if extra_fields.get('is_superuser') is not True:
            raise ValueError('Superuser must have is_superuser=True.')

        return self._create_user(username, email, password, **extra_fields)


class User(AbstractUser):
    """Custom User model with role-based access"""
    
    class Role(models.TextChoices):
        ADMIN = 'ADMIN', 'Admin'
        USER = 'USER', 'User'
    
    # Role field
    role = models.CharField(
        max_length=10,
        choices=Role.choices,
        default=Role.USER
    )
    # Override username to allow spaces in addition to the usual allowed characters
    username = models.CharField(
        max_length=150,
        unique=True,
        help_text='Required. 150 characters or fewer. Letters, digits, spaces and @/./+/-/_ only.',
        validators=[RegexValidator(r'^[\w.@+\- ]+$', 'Enter a valid username. This value may contain only letters, numbers, spaces and @/./+/-/_ characters.')],
        error_messages={'unique': 'A user with that username already exists.'},
    )
    # Override email field to allow NULL/blank for migration safety.
    # We'll add the unique constraint in a follow-up migration after
    # converting any empty-string emails to NULL.
    email = models.EmailField(blank=True, null=True)
    
    # Email verification
    email_verified = models.BooleanField(default=False)
    
    # Additional user information
    phone_number = models.CharField(
        max_length=15,
        blank=True,
        null=True,
        # Relax validation to accept shorter local formats (6-15 digits)
        validators=[RegexValidator(r'^\+?1?\d{6,15}$', 'Enter a valid phone number.')]
    )
    
    date_of_birth = models.DateField(blank=True, null=True)
    
    # Address fields
    address_line1 = models.CharField(max_length=255, blank=True, null=True)
    address_line2 = models.CharField(max_length=255, blank=True, null=True)
    city = models.CharField(max_length=100, blank=True, null=True)
    state = models.CharField(max_length=100, blank=True, null=True)
    postal_code = models.CharField(max_length=20, blank=True, null=True)
    country = models.CharField(max_length=2, default='US', blank=True, null=True, help_text='ISO 2-letter country code (e.g., US, GB, CA)')
    


    # Metadata
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    
    class Meta:
        ordering = ['-created_at']
    
    def __str__(self):
        return f"{self.username} ({self.get_role_display()})"
    
    @property
    def is_admin(self):
        return self.role == self.Role.ADMIN
    
    @property
    def is_regular_user(self):
        return self.role == self.Role.USER
    
    @property
    def full_name(self):
        # Deprecated: prefer `username` as the single display identifier.
        # Kept for backward-compatibility but returns `username` only.
        return self.username

    # Use custom manager so create_superuser sets role correctly
    objects = UserManager()


class OTP(models.Model):
    """OTP model for email verification"""
    email = models.EmailField()
    otp_code = models.CharField(max_length=6)
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    is_verified = models.BooleanField(default=False)
    attempts = models.IntegerField(default=0)
    purpose = models.CharField(max_length=20, default='login', choices=[
        ('login', 'Login'),
        ('register', 'Register'),
    ])
    
    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['email', 'is_verified', 'expires_at']),
        ]
    
    def __str__(self):
        return f"OTP for {self.email} - {self.otp_code} ({self.purpose})"
    
    def is_valid(self):
        """Check if OTP is still valid"""
        from django.conf import settings
        max_attempts = getattr(settings, 'OTP_MAX_ATTEMPTS', 3)
        return not self.is_verified and self.expires_at > timezone.now() and self.attempts < max_attempts
    
    @staticmethod
    def generate_otp():
        """Generate a 6-digit OTP"""
        from django.conf import settings
        length = getattr(settings, 'OTP_LENGTH', 6)
        return ''.join(random.choices(string.digits, k=length))
    
    @classmethod
    def create_otp(cls, email, purpose='login'):
        """Create a new OTP for email with specified purpose"""
        from django.conf import settings
        
        # Invalidate previous OTPs for this email with same purpose
        cls.objects.filter(
            email=email, 
            is_verified=False,
            purpose=purpose
        ).update(is_verified=True)
        
        otp_code = cls.generate_otp()
        expiry_minutes = getattr(settings, 'OTP_EXPIRY_MINUTES', 10)
        expires_at = timezone.now() + timedelta(minutes=expiry_minutes)
        
        return cls.objects.create(
            email=email,
            otp_code=otp_code,
            expires_at=expires_at,
            purpose=purpose
        )
