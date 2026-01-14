from rest_framework import viewsets, status, permissions
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.authtoken.models import Token
from django.contrib.auth import authenticate, login, logout
from django.core.mail import send_mail
from django.conf import settings
from django.utils import timezone
from django.db import transaction
from .models import User, OTP
from .serializers import (
    UserSerializer, UserRegistrationSerializer, EmailLoginSerializer,
    OTPVerificationSerializer, UserProfileSerializer, ChangePasswordSerializer,
    AdminUserSerializer, SendOTPSerializer
)
from .permissions import IsAdminUser, IsOwnerOrAdmin
from .email_service import EmailService
from .throttling import OTPRequestThrottle, OTPVerificationThrottle
from rest_framework.authtoken.models import Token as DRFToken
from django.db import IntegrityError
import logging

logger = logging.getLogger(__name__)

try:
    from cart.models import Cart, CartItem
except Exception:
    Cart = None
    CartItem = None


class SendOTPView(APIView):
    """Send OTP to email for registration or login"""
    permission_classes = [permissions.AllowAny]
    throttle_classes = [OTPRequestThrottle]  # Rate limit: 5 per hour per email
    
    def post(self, request):
        serializer = SendOTPSerializer(data=request.data)
        if serializer.is_valid():
            email = serializer.validated_data.get('email')
            phone = serializer.validated_data.get('phone')
            purpose = serializer.validated_data.get('purpose', 'login')

            # Determine whether this contact is already registered
            already_registered = False
            if email:
                already_registered = User.objects.filter(email=email).exists()

            # Create an OTP record with purpose
            contact_identifier = email or phone
            otp = OTP.create_otp(contact_identifier, purpose=purpose)

            # Debug: print OTP to server console when in DEBUG mode
            if settings.DEBUG:
                try:
                    print(f"[DEBUG] OTP for {contact_identifier} ({purpose}): {otp.otp_code}")
                except Exception:
                    pass

            # Prepare common response
            response_data = {
                'message': 'OTP generated',
                'contact': contact_identifier,
                'purpose': purpose,
                'already_registered': already_registered,
                'expires_in': f'{settings.OTP_EXPIRY_MINUTES} minutes'
            }

            # Attempt to send via email using the email service
            if email:
                try:
                    email_sent = EmailService.send_otp_email(email, otp.otp_code, purpose)
                    
                    if email_sent:
                        logger.info(f"OTP sent to {email} for {purpose}")
                        if settings.DEBUG:
                            response_data['otp_code'] = otp.otp_code  # DEV ONLY
                        response_data['sent_via'] = 'email'
                        return Response(response_data, status=status.HTTP_200_OK)
                    else:
                        # Email service failed but we still have OTP in dev mode
                        if settings.DEBUG:
                            response_data['otp_code'] = otp.otp_code
                        response_data['sent_via'] = 'email_failed'
                        response_data['message'] = 'Failed to send email. Check server logs.'
                        return Response(response_data, status=status.HTTP_200_OK)
                        
                except Exception as e:
                    logger.error(f"Error sending OTP email to {email}: {str(e)}")
                    if settings.DEBUG:
                        response_data['otp_code'] = otp.otp_code
                    response_data['sent_via'] = 'email_error'
                    response_data['error_detail'] = str(e) if settings.DEBUG else None
                    return Response(response_data, status=status.HTTP_200_OK)

            # SMS fallback (if phone provided and Twilio configured)
            if phone and settings.TWILIO_ACCOUNT_SID and settings.TWILIO_AUTH_TOKEN and settings.TWILIO_PHONE_NUMBER:
                try:
                    from twilio.rest import Client
                    client = Client(settings.TWILIO_ACCOUNT_SID, settings.TWILIO_AUTH_TOKEN)
                    msg = client.messages.create(
                        body=f'Your ElectroStore verification code is: {otp.otp_code}. Valid for {settings.OTP_EXPIRY_MINUTES} minutes.',
                        from_=settings.TWILIO_PHONE_NUMBER,
                        to=phone
                    )
                    if settings.DEBUG:
                        response_data['otp_code'] = otp.otp_code
                    response_data['sent_via'] = 'sms'
                    return Response(response_data, status=status.HTTP_200_OK)
                except Exception as e:
                    logger.error(f"Error sending OTP SMS to {phone}: {str(e)}")
                    if settings.DEBUG:
                        response_data['otp_code'] = otp.otp_code
                    response_data['sent_via'] = 'sms_failed'
                    return Response(response_data, status=status.HTTP_200_OK)

            # If neither email nor SMS was successfully used, return dev-only code when DEBUG
            if settings.DEBUG:
                response_data['otp_code'] = otp.otp_code
            response_data['sent_via'] = 'none'
            return Response(response_data, status=status.HTTP_200_OK)
        
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


class RegisterView(APIView):
    """User registration with OTP verification"""
    permission_classes = [permissions.AllowAny]
    
    def post(self, request):
        # Prevent creating a new account while a user is already authenticated
        if request.user and request.user.is_authenticated:
            return Response({'error': 'You are already authenticated. Please logout before registering a new account.'}, status=status.HTTP_400_BAD_REQUEST)

        serializer = UserRegistrationSerializer(data=request.data)
        if serializer.is_valid():
            email = serializer.validated_data['email']
            otp_code = serializer.validated_data['otp']
            
            # Verify OTP
            try:
                otp = OTP.objects.get(email=email, otp_code=otp_code)
                
                if not otp.is_valid():
                    return Response(
                        {'error': 'Invalid or expired OTP'},
                        status=status.HTTP_400_BAD_REQUEST
                    )
                
                # Increment attempts
                otp.attempts += 1
                otp.save()
                
                # Create user
                user = serializer.save()
                user.email_verified = True
                user.save()
                
                # Mark OTP as verified
                otp.is_verified = True
                otp.save()
                
                # Create token
                # Invalidate any token provided in the request to avoid token reuse
                auth_header = request.META.get('HTTP_AUTHORIZATION', '')
                if auth_header.startswith('Token '):
                    presented = auth_header.split(' ', 1)[1].strip()
                    try:
                        DRFToken.objects.filter(key=presented).delete()
                    except Exception:
                        pass

                # Delete any existing tokens for this user and issue a fresh one
                DRFToken.objects.filter(user=user).delete()
                token = DRFToken.objects.create(user=user)
                # Merge any session cart into the newly created user cart (DEV: silent failure if cart app missing)
                try:
                    if Cart is not None:
                        session_key = request.session.session_key
                        if session_key:
                            try:
                                session_cart = Cart.objects.get(session_key=session_key)
                                user_cart, _ = Cart.objects.get_or_create(user=user)
                                # Move items from session cart to user cart
                                for item in session_cart.items.all():
                                    try:
                                        existing, created = CartItem.objects.get_or_create(
                                            cart=user_cart,
                                            product=item.product,
                                            variant=item.variant,
                                            defaults={'quantity': item.quantity}
                                        )
                                        if not created:
                                            # Prefer Stock record availability when present
                                            try:
                                                from inventory.models import Stock
                                                s = Stock.objects.get(variant=item.variant, warehouse='default')
                                                avail = s.available_quantity
                                            except Exception:
                                                avail = getattr(item.variant, 'stock', None) or 0
                                            existing.quantity = min(existing.quantity + item.quantity, avail)
                                            existing.save()
                                    except IntegrityError:
                                        # Unique constraint race; skip merging this item
                                        pass
                                session_cart.delete()
                            except Cart.DoesNotExist:
                                pass
                except Exception:
                    pass
                
                # Send welcome email (non-blocking - don't fail registration if email fails)
                try:
                    EmailService.send_welcome_email(user.email, user.username)
                except Exception as e:
                    logger.warning(f"Failed to send welcome email to {user.email}: {str(e)}")
                
                return Response({
                    'user': UserSerializer(user).data,
                    'token': token.key,
                    'message': 'Registration successful'
                }, status=status.HTTP_201_CREATED)
                
            except OTP.DoesNotExist:
                return Response(
                    {'error': 'Invalid OTP'},
                    status=status.HTTP_400_BAD_REQUEST
                )
        
        # Return a single friendly error message instead of the full field error dict
        errors = serializer.errors
        if 'email' in errors:
            msg = errors.get('email')
            message = msg[0] if isinstance(msg, (list, tuple)) and msg else str(msg)
        elif 'username' in errors:
            msg = errors.get('username')
            message = msg[0] if isinstance(msg, (list, tuple)) and msg else str(msg)
        else:
            # Fallback to first error message available
            try:
                first_field = next(iter(errors))
                msg = errors[first_field]
                message = msg[0] if isinstance(msg, (list, tuple)) and msg else str(msg)
            except StopIteration:
                message = 'Invalid registration data.'

        return Response({'error': message}, status=status.HTTP_400_BAD_REQUEST)


class LoginView(APIView):
    """User login with OTP verification"""
    permission_classes = [permissions.AllowAny]
    throttle_classes = [OTPVerificationThrottle]  # Rate limit: 10 per hour
    
    def post(self, request):
        serializer = OTPVerificationSerializer(data=request.data)
        if serializer.is_valid():
            email = serializer.validated_data['email']
            otp_code = serializer.validated_data['otp']
            
            # Verify OTP
            try:
                otp = OTP.objects.get(email=email, otp_code=otp_code)
                
                if not otp.is_valid():
                    return Response(
                        {'error': 'The OTP you entered is incorrect or has expired. Please try again.'},
                        status=status.HTTP_400_BAD_REQUEST
                    )
                
                # Increment attempts
                otp.attempts += 1
                otp.save()
                
                # Get user (handle potential duplicates gracefully)
                try:
                    users_qs = User.objects.filter(email=email)
                    if not users_qs.exists():
                        return Response(
                            {'error': 'This email is not registered. Please sign up first.'},
                            status=status.HTTP_404_NOT_FOUND
                        )

                    if users_qs.count() > 1:
                        return Response(
                            {'error': 'Multiple accounts found for this email. Please log in using your username or contact support.'},
                            status=status.HTTP_400_BAD_REQUEST
                        )

                    user = users_qs.first()

                    # Mark OTP as verified
                    otp.is_verified = True
                    otp.save()

                    # Invalidate any token provided in the request to avoid token reuse
                    auth_header = request.META.get('HTTP_AUTHORIZATION', '')
                    if auth_header.startswith('Token '):
                        presented = auth_header.split(' ', 1)[1].strip()
                        try:
                            DRFToken.objects.filter(key=presented).delete()
                        except Exception:
                            pass

                    # Delete any existing tokens for this user and issue a fresh one
                    DRFToken.objects.filter(user=user).delete()
                    token = DRFToken.objects.create(user=user)

                    # Login user (session) and return new token
                    login(request, user)

                    return Response({
                        'user': UserSerializer(user).data,
                        'token': token.key,
                        'message': 'Login successful'
                    }, status=status.HTTP_200_OK)

                except Exception as e:
                    return Response(
                        {'error': str(e) or 'An unexpected error occurred while retrieving the user.'},
                        status=status.HTTP_500_INTERNAL_SERVER_ERROR
                    )

            except OTP.DoesNotExist:
                return Response(
                    {'error': 'The OTP you entered is incorrect or has expired. Please try again.'},
                    status=status.HTTP_400_BAD_REQUEST
                )

        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


class LogoutView(APIView):
    """User logout endpoint"""
    permission_classes = [permissions.IsAuthenticated]
    
    def post(self, request):
        try:
            # Delete the user's token
            request.user.auth_token.delete()
            logout(request)
            return Response(
                {'message': 'Logout successful'},
                status=status.HTTP_200_OK
            )
        except Exception as e:
            return Response(
                {'error': str(e)},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class UserProfileView(APIView):
    """Get and update user profile"""
    permission_classes = [permissions.IsAuthenticated]
    
    def get(self, request):
        """Get current user profile"""
        serializer = UserProfileSerializer(request.user)
        return Response(serializer.data)
    
    def patch(self, request):
        """Update current user profile"""
        # Debug: log incoming payload for troubleshooting persistent-save issues
        try:
            print(f"[DEBUG] UserProfile PATCH request by user={request.user.id if request.user else 'anon'} payload={request.data}")
        except Exception:
            pass

        serializer = UserProfileSerializer(
            request.user,
            data=request.data,
            partial=True
        )
        if serializer.is_valid():
            try:
                serializer.save()
            except IntegrityError as e:
                # Handle unique constraint errors (e.g., username already taken)
                return Response({'error': 'Failed to save profile. The username may already be taken.'}, status=status.HTTP_400_BAD_REQUEST)
            try:
                # Log the saved phone and address fields to help verify persistence
                print(f"[DEBUG] UserProfile saved for user={request.user.id}: phone={request.user.phone_number}, address1={request.user.address_line1}, city={request.user.city}")
            except Exception:
                pass
            return Response(serializer.data)
        # Log validation errors for easier debugging
        try:
            print(f"[DEBUG] UserProfile PATCH validation errors for user={request.user.id}: {serializer.errors}")
        except Exception:
            pass
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


class UserOrderHistoryView(APIView):
    """Get current user's order history"""
    permission_classes = [permissions.IsAuthenticated]
    
    def get(self, request):
        """Get order history for the authenticated user"""
        from orders.models import Order
        from orders.serializers import OrderListSerializer
        
        user = request.user
        orders = Order.objects.filter(user=user).prefetch_related(
            'items__variant__product',
            'items__variant__images'
        ).order_by('-created_at')
        
        # Calculate user statistics
        total_orders = orders.count()
        completed_orders = orders.filter(status='delivered').count()
        pending_orders = orders.filter(status__in=['pending', 'processing']).count()
        total_spent = sum(
            float(order.total_price) 
            for order in orders.filter(payment_status='paid')
        )
        
        serializer = OrderListSerializer(orders, many=True, context={'request': request})
        
        return Response({
            'statistics': {
                'total_orders': total_orders,
                'completed_orders': completed_orders,
                'pending_orders': pending_orders,
                'total_spent': round(total_spent, 2)
            },
            'orders': serializer.data
        })


class ChangePasswordView(APIView):
    """Change user password"""
    permission_classes = [permissions.IsAuthenticated]
    
    def post(self, request):
        serializer = ChangePasswordSerializer(data=request.data)
        if serializer.is_valid():
            user = request.user
            # If the user already has a usable password, require the old
            # password to be provided and valid. For OTP-created users who
            # have no usable password, allow setting a new password directly.
            if user.has_usable_password():
                old = serializer.validated_data.get('old_password')
                if not old or not user.check_password(old):
                    return Response(
                        {'error': 'Invalid old password'},
                        status=status.HTTP_400_BAD_REQUEST
                    )

            # Set new password (serializer validation already ensured match)
            user.set_password(serializer.validated_data['new_password'])
            user.save()
            
            return Response(
                {'message': 'Password changed successfully'},
                status=status.HTTP_200_OK
            )
        
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


class UserViewSet(viewsets.ModelViewSet):
    """Admin endpoint for managing users"""
    queryset = User.objects.all()
    permission_classes = [IsAdminUser]
    
    def get_serializer_class(self):
        if self.action in ['list', 'retrieve']:
            return AdminUserSerializer
        return UserSerializer
    
    @action(detail=True, methods=['post'])
    def promote_to_admin(self, request, pk=None):
        """Promote user to admin role"""
        user = self.get_object()
        user.role = User.Role.ADMIN
        user.is_staff = True
        user.save()
        return Response(
            {'message': f'{user.username} promoted to admin'},
            status=status.HTTP_200_OK
        )
    
    @action(detail=True, methods=['post'])
    def demote_to_user(self, request, pk=None):
        """Demote admin to regular user"""
        user = self.get_object()
        if user == request.user:
            return Response(
                {'error': 'You cannot demote yourself'},
                status=status.HTTP_400_BAD_REQUEST
            )
        user.role = User.Role.USER
        user.is_staff = False
        user.save()
        return Response(
            {'message': f'{user.username} demoted to user'},
            status=status.HTTP_200_OK
        )
    
    @action(detail=False, methods=['get'])
    def admins(self, request):
        """Get all admin users"""
        admins = User.objects.filter(role=User.Role.ADMIN)
        serializer = AdminUserSerializer(admins, many=True)
        return Response(serializer.data)
    
    @action(detail=False, methods=['get'])
    def customers(self, request):
        """Get all regular users"""
        customers = User.objects.filter(role=User.Role.USER)
        serializer = AdminUserSerializer(customers, many=True)
        return Response(serializer.data)
    
    @action(detail=True, methods=['get'], url_path='orders')
    def user_orders(self, request, pk=None):
        """Get order history for a specific user (admin only)"""
        from orders.models import Order
        from orders.serializers import OrderListSerializer
        
        user = self.get_object()
        orders = Order.objects.filter(user=user).prefetch_related(
            'items__variant__product',
            'items__variant__images'
        ).order_by('-created_at')
        
        serializer = OrderListSerializer(orders, many=True, context={'request': request})
        return Response({
            'user_id': user.id,
            'username': user.username,
            'email': user.email,
            'total_orders': orders.count(),
            'orders': serializer.data
        })
