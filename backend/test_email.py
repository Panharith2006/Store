"""
Test email configuration
Run this to verify Gmail SMTP is working: python test_email.py
"""
import os
import django

# Setup Django
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'core.settings')
django.setup()

from django.core.mail import send_mail
from django.conf import settings
import smtplib

print("=" * 60)
print("EMAIL CONFIGURATION TEST")
print("=" * 60)

print(f"\nEmail Backend: {settings.EMAIL_BACKEND}")
print(f"Email Host: {settings.EMAIL_HOST}")
print(f"Email Port: {settings.EMAIL_PORT}")
print(f"Email Use TLS: {settings.EMAIL_USE_TLS}")
print(f"Email User: {settings.EMAIL_HOST_USER}")
print(f"Email Password: {'*' * len(settings.EMAIL_HOST_PASSWORD) if settings.EMAIL_HOST_PASSWORD else '(not set)'}")
print(f"From Email: {settings.DEFAULT_FROM_EMAIL}")

# Test 1: Basic SMTP connection
print("\n" + "=" * 60)
print("TEST 1: Testing SMTP Connection")
print("=" * 60)

try:
    print(f"Connecting to {settings.EMAIL_HOST}:{settings.EMAIL_PORT}...")
    server = smtplib.SMTP(settings.EMAIL_HOST, settings.EMAIL_PORT, timeout=10)
    server.ehlo()
    print("✓ Connected successfully")
    
    if settings.EMAIL_USE_TLS:
        print("Starting TLS...")
        server.starttls()
        server.ehlo()
        print("✓ TLS started successfully")
    
    if settings.EMAIL_HOST_USER and settings.EMAIL_HOST_PASSWORD:
        print(f"Logging in as {settings.EMAIL_HOST_USER}...")
        server.login(settings.EMAIL_HOST_USER, settings.EMAIL_HOST_PASSWORD)
        print("✓ Login successful")
    
    server.quit()
    print("✓ SMTP connection test PASSED")
    
except smtplib.SMTPAuthenticationError as e:
    print(f"✗ Authentication failed: {e}")
    print("\nPossible solutions:")
    print("1. Enable 'Less secure app access' in Gmail (not recommended)")
    print("2. Generate an App Password:")
    print("   - Go to https://myaccount.google.com/apppasswords")
    print("   - Generate a new app password")
    print("   - Update EMAIL_HOST_PASSWORD in .env")
    print("3. Enable 2-Step Verification first if needed")
    
except Exception as e:
    print(f"✗ Connection failed: {e}")
    print("\nCheck:")
    print("1. Internet connection")
    print("2. Firewall settings")
    print("3. Email credentials in .env file")

# Test 2: Send actual email using Django
print("\n" + "=" * 60)
print("TEST 2: Sending Test Email via Django")
print("=" * 60)

test_email = input("\nEnter email address to send test to (or press Enter to skip): ").strip()

if test_email:
    try:
        print(f"Sending test email to {test_email}...")
        result = send_mail(
            subject='Test Email from ElectroStore',
            message='This is a test email. If you received this, your email configuration is working!',
            from_email=settings.DEFAULT_FROM_EMAIL,
            recipient_list=[test_email],
            fail_silently=False,
        )
        if result == 1:
            print("✓ Email sent successfully!")
        else:
            print("✗ Email sending failed (no exception raised)")
    except Exception as e:
        print(f"✗ Failed to send email: {e}")
else:
    print("Skipped email sending test")

print("\n" + "=" * 60)
print("Test complete!")
print("=" * 60)
