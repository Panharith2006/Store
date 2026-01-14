"""
Email Service for OTP and User Authentication
Handles sending OTP emails with professional HTML templates
"""

from django.core.mail import send_mail, EmailMultiAlternatives
from django.conf import settings
from django.template.loader import render_to_string
from django.utils.html import strip_tags
import logging

logger = logging.getLogger(__name__)


class EmailService:
    """Service for sending authentication emails"""
    
    @staticmethod
    def send_otp_email(email: str, otp_code: str, purpose: str = 'login') -> bool:
        """
        Send OTP verification email
        
        Args:
            email: Recipient email address
            otp_code: 6-digit OTP code
            purpose: 'login' or 'register'
            
        Returns:
            bool: True if sent successfully, False otherwise
        """
        try:
            # Determine subject and action based on purpose
            if purpose == 'register':
                subject = 'Complete Your Registration - ElectroStore'
                action_text = 'complete your registration'
            else:
                subject = 'Your Login Code - ElectroStore'
                action_text = 'sign in to your account'
            
            # Create HTML email content
            html_content = f"""
<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <style>
        body {{
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
            line-height: 1.6;
            color: #333333;
            background-color: #f4f4f4;
            margin: 0;
            padding: 0;
        }}
        .container {{
            max-width: 600px;
            margin: 0 auto;
            background-color: #ffffff;
            padding: 20px;
        }}
        .header {{
            text-align: center;
            padding: 20px 0;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            color: white;
            border-radius: 8px 8px 0 0;
        }}
        .header h1 {{
            margin: 0;
            font-size: 28px;
        }}
        .content {{
            padding: 30px 20px;
            text-align: center;
        }}
        .otp-box {{
            background-color: #f8f9fa;
            border: 2px dashed #667eea;
            border-radius: 8px;
            padding: 20px;
            margin: 30px 0;
            font-size: 36px;
            font-weight: bold;
            letter-spacing: 8px;
            color: #667eea;
            font-family: 'Courier New', monospace;
        }}
        .info {{
            color: #666666;
            font-size: 14px;
            margin: 20px 0;
        }}
        .warning {{
            background-color: #fff3cd;
            border-left: 4px solid #ffc107;
            padding: 15px;
            margin: 20px 0;
            text-align: left;
            border-radius: 4px;
        }}
        .footer {{
            text-align: center;
            padding: 20px;
            color: #999999;
            font-size: 12px;
            border-top: 1px solid #eeeeee;
            margin-top: 30px;
        }}
        .button {{
            display: inline-block;
            padding: 12px 30px;
            background-color: #667eea;
            color: white;
            text-decoration: none;
            border-radius: 6px;
            margin: 20px 0;
            font-weight: bold;
        }}
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>🛒 ElectroStore</h1>
        </div>
        
        <div class="content">
            <h2>Verification Code</h2>
            <p>Enter this code to {action_text}:</p>
            
            <div class="otp-box">
                {otp_code}
            </div>
            
            <div class="info">
                <p><strong>⏰ This code will expire in {settings.OTP_EXPIRY_MINUTES} minutes</strong></p>
                <p>You have {settings.OTP_MAX_ATTEMPTS} attempts to enter the correct code.</p>
            </div>
            
            <div class="warning">
                <strong>⚠️ Security Notice:</strong><br>
                Never share this code with anyone. ElectroStore staff will never ask for your verification code.
                If you didn't request this code, please ignore this email.
            </div>
        </div>
        
        <div class="footer">
            <p>This is an automated message from ElectroStore.</p>
            <p>If you have any questions, please contact our support team.</p>
            <p>&copy; 2026 ElectroStore. All rights reserved.</p>
        </div>
    </div>
</body>
</html>
            """
            
            # Create plain text version
            text_content = f"""
ElectroStore - Verification Code

Enter this code to {action_text}:

{otp_code}

This code will expire in {settings.OTP_EXPIRY_MINUTES} minutes.
You have {settings.OTP_MAX_ATTEMPTS} attempts to enter the correct code.

SECURITY NOTICE:
Never share this code with anyone. ElectroStore staff will never ask for your verification code.
If you didn't request this code, please ignore this email.

---
This is an automated message from ElectroStore.
© 2026 ElectroStore. All rights reserved.
            """
            
            # Send email with both HTML and plain text versions
            msg = EmailMultiAlternatives(
                subject=subject,
                body=text_content.strip(),
                from_email=settings.DEFAULT_FROM_EMAIL,
                to=[email]
            )
            msg.attach_alternative(html_content, "text/html")
            msg.send(fail_silently=False)
            
            logger.info(f"OTP email sent successfully to {email} for {purpose}")
            return True
            
        except Exception as e:
            logger.error(f"Failed to send OTP email to {email}: {str(e)}")
            return False
    
    @staticmethod
    def send_welcome_email(email: str, username: str) -> bool:
        """
        Send welcome email after successful registration
        
        Args:
            email: User email address
            username: User's username
            
        Returns:
            bool: True if sent successfully
        """
        try:
            subject = 'Welcome to ElectroStore! 🎉'
            
            html_content = f"""
<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <style>
        body {{
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            line-height: 1.6;
            color: #333333;
            background-color: #f4f4f4;
            margin: 0;
            padding: 0;
        }}
        .container {{
            max-width: 600px;
            margin: 0 auto;
            background-color: #ffffff;
            padding: 20px;
        }}
        .header {{
            text-align: center;
            padding: 30px 0;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            color: white;
            border-radius: 8px 8px 0 0;
        }}
        .content {{
            padding: 30px 20px;
        }}
        .footer {{
            text-align: center;
            padding: 20px;
            color: #999999;
            font-size: 12px;
            border-top: 1px solid #eeeeee;
        }}
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>🎉 Welcome to ElectroStore!</h1>
        </div>
        
        <div class="content">
            <h2>Hi {username}! 👋</h2>
            <p>Your account has been successfully created and verified.</p>
            <p>You can now browse our wide selection of electronic products and enjoy:</p>
            <ul>
                <li>✅ Exclusive deals and promotions</li>
                <li>✅ Fast and secure checkout</li>
                <li>✅ Order tracking and history</li>
                <li>✅ Personalized recommendations</li>
            </ul>
            <p>Start shopping now and discover amazing tech products!</p>
        </div>
        
        <div class="footer">
            <p>&copy; 2026 ElectroStore. All rights reserved.</p>
        </div>
    </div>
</body>
</html>
            """
            
            text_content = f"""
Welcome to ElectroStore!

Hi {username}!

Your account has been successfully created and verified.
Start shopping now and discover amazing tech products!

© 2026 ElectroStore. All rights reserved.
            """
            
            msg = EmailMultiAlternatives(
                subject=subject,
                body=text_content.strip(),
                from_email=settings.DEFAULT_FROM_EMAIL,
                to=[email]
            )
            msg.attach_alternative(html_content, "text/html")
            msg.send(fail_silently=False)
            
            logger.info(f"Welcome email sent to {email}")
            return True
            
        except Exception as e:
            logger.error(f"Failed to send welcome email to {email}: {str(e)}")
            return False
