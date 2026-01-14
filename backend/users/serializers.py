from rest_framework import serializers
from django.contrib.auth.password_validation import validate_password
from .models import User, OTP


class UserSerializer(serializers.ModelSerializer):
    """Basic user serializer"""
    is_admin = serializers.ReadOnlyField()
    
    class Meta:
        model = User
        fields = [
            'id', 'username', 'email',
            'role', 'is_admin', 'email_verified', 'phone_number',
            'created_at', 'updated_at'
        ]
        read_only_fields = ['id', 'created_at', 'updated_at', 'role']


class SendOTPSerializer(serializers.Serializer):
    """Serializer for sending OTP. Accepts either email or phone (one required)."""
    email = serializers.EmailField(required=False, allow_null=True)
    phone = serializers.CharField(required=False, allow_blank=True, allow_null=True)
    purpose = serializers.ChoiceField(choices=['login', 'register'], default='login')

    def validate(self, attrs):
        email = attrs.get('email')
        phone = attrs.get('phone')
        if not email and not phone:
            raise serializers.ValidationError('Either email or phone is required.')
        return attrs


class OTPVerificationSerializer(serializers.Serializer):
    """Serializer for OTP verification"""
    email = serializers.EmailField(required=True)
    otp = serializers.CharField(required=True, max_length=6, min_length=6)


class UserRegistrationSerializer(serializers.Serializer):
    """Serializer for user registration with OTP (passwordless).

    Registration creates users with an unusable password since auth is
    performed via OTP only.
    """
    email = serializers.EmailField(required=True)
    username = serializers.CharField(required=True, max_length=150)
    # Registration uses only username/email/otp (no separate first/last name)
    phone_number = serializers.CharField(required=False, max_length=15, allow_blank=True)
    otp = serializers.CharField(required=True, max_length=6, min_length=6)

    def validate_email(self, value):
        if User.objects.filter(email=value).exists():
            raise serializers.ValidationError("Email already exists.")
        return value

    def validate_username(self, value):
        if User.objects.filter(username=value).exists():
            raise serializers.ValidationError("Username already exists.")
        return value

    def create(self, validated_data):
        # Remove otp and optional password from data before creating the user
        validated_data.pop('otp', None)
        validated_data.pop('password', None)

        # Create user with USER role by default and no usable password
        user = User.objects.create(**validated_data, role=User.Role.USER)
        user.set_unusable_password()
        user.save()

        return user


class EmailLoginSerializer(serializers.Serializer):
    """Serializer for email-based login"""
    email = serializers.EmailField(required=True)


class UserProfileSerializer(serializers.ModelSerializer):
    """Serializer for user profile with full details"""
    is_admin = serializers.ReadOnlyField()
    
    class Meta:
        model = User
        fields = [
            'id', 'username', 'email',
            'role', 'is_admin', 'email_verified', 'phone_number', 'date_of_birth',
            'address_line1', 'address_line2', 'city', 'state', 'postal_code', 'country',
            'created_at', 'updated_at'
        ]
        # Allow username to be updated via profile PATCH; validate uniqueness below
        read_only_fields = ['id', 'email', 'role', 'email_verified', 'created_at', 'updated_at']

    def validate_username(self, value):
        """Ensure username uniqueness when users attempt to change it."""
        if not value or not str(value).strip():
            raise serializers.ValidationError('Username cannot be empty.')
        qs = User.objects.filter(username__iexact=value)
        # Exclude current user from uniqueness check
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError('This username is already taken.')
        return value

    def validate_phone_number(self, value):
        """
        Normalize common phone formats by stripping non-digit characters
        and converting to an international-like format that the model
        RegexValidator accepts (e.g., +1XXXXXXXXXX for 10-digit US numbers).
        """
        if value in [None, '']:
            return value

        # Remove non-digit characters but preserve leading + if present
        raw = str(value).strip()
        has_plus = raw.startswith('+')
        digits = ''.join(ch for ch in raw if ch.isdigit())

        if not digits:
            raise serializers.ValidationError('Enter a valid phone number.')

        # Accept a broad range of common local/international formats (6-15 digits).
        # Normalize by returning a '+'-prefixed digits-only string. This keeps the
        # stored format consistent and satisfies the model-level regex (adjusted
        # to accept 6-15 digits).
        if 6 <= len(digits) <= 15:
            return '+' + digits

        raise serializers.ValidationError('Enter a valid phone number.')


class ChangePasswordSerializer(serializers.Serializer):
    """Serializer for changing password"""
    # `old_password` is optional to support users created via OTP who do
    # not have a usable password yet. The view will enforce verification
    # when the user has a usable password.
    old_password = serializers.CharField(
        required=False,
        write_only=True,
        style={'input_type': 'password'}
    )
    new_password = serializers.CharField(
        required=True,
        write_only=True,
        validators=[validate_password],
        style={'input_type': 'password'}
    )
    new_password_confirm = serializers.CharField(
        required=True,
        write_only=True,
        style={'input_type': 'password'}
    )
    
    def validate(self, attrs):
        if attrs['new_password'] != attrs['new_password_confirm']:
            raise serializers.ValidationError({
                "new_password": "Password fields didn't match."
            })
        return attrs


class AdminUserSerializer(serializers.ModelSerializer):
    """Detailed serializer for admin to view all user information"""
    is_admin = serializers.ReadOnlyField()
    order_count = serializers.SerializerMethodField()
    total_spent = serializers.SerializerMethodField()
    
    class Meta:
        model = User
        fields = [
            'id', 'username', 'email',
            'role', 'is_admin', 'is_active', 'is_staff', 'is_superuser', 'email_verified',
            'phone_number', 'date_of_birth', 'address_line1', 'address_line2', 'city', 'state', 'postal_code', 'country',
            'order_count', 'total_spent', 'last_login', 'date_joined', 'created_at', 'updated_at'
        ]
        read_only_fields = ['id', 'last_login', 'date_joined', 'created_at', 'updated_at']
    
    def get_order_count(self, obj):
        """Get total number of orders for this user"""
        return obj.orders.count()
    
    def get_total_spent(self, obj):
        """Get total amount spent by this user"""
        from django.db.models import Sum
        total = obj.orders.filter(payment_status='paid').aggregate(
            total=Sum('total_price')
        )['total']
        return float(total) if total else 0.0
