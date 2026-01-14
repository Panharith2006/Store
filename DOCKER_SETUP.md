# Docker Setup Guide for Electric Store System

This guide explains how to run the Electric Store System using Docker and Docker Compose.

## Prerequisites

- Docker Desktop (Windows/Mac) or Docker Engine (Linux)
- Docker Compose v2.0 or higher
- At least 4GB of available RAM

## Quick Start

### 1. Environment Configuration

Copy the example environment file and configure it:

```bash
cp .env.example .env
```

Edit `.env` and update the following critical values:
- `SECRET_KEY` - Generate a secure Django secret key
- `DB_PASSWORD` - Set a strong database password
- `DB_ROOT_PASSWORD` - Set a strong root password
- `STRIPE_SECRET_KEY` - Your Stripe secret key
- `STRIPE_PUBLISHABLE_KEY` - Your Stripe publishable key
- `STRIPE_WEBHOOK_SECRET` - Your Stripe webhook secret

### 2. Build and Run

Build and start all services:

```bash
docker-compose up --build
```

Or run in detached mode (background):

```bash
docker-compose up -d --build
```

### 3. Access the Application

- **Frontend**: http://localhost:3000
- **Backend API**: http://localhost:8000
- **Django Admin**: http://localhost:8000/admin

### 4. Create a Superuser (First Time Only)

```bash
docker-compose exec backend python manage.py createsuperuser
```

## Docker Services

### Services Overview

| Service  | Port | Description |
|----------|------|-------------|
| frontend | 3000 | Next.js frontend application |
| backend  | 8000 | Django REST API |
| db       | 3306 | MySQL 8.0 database |

## Useful Commands

### View Logs

```bash
# All services
docker-compose logs -f

# Specific service
docker-compose logs -f backend
docker-compose logs -f frontend
docker-compose logs -f db
```

### Stop Services

```bash
docker-compose stop
```

### Restart Services

```bash
docker-compose restart
```

### Stop and Remove Containers

```bash
docker-compose down
```

### Remove Everything (including volumes)

```bash
docker-compose down -v
```

### Execute Commands in Containers

```bash
# Django management commands
docker-compose exec backend python manage.py makemigrations
docker-compose exec backend python manage.py migrate
docker-compose exec backend python manage.py collectstatic

# Shell access
docker-compose exec backend bash
docker-compose exec frontend sh
docker-compose exec db mysql -u root -p
```

### Database Operations

```bash
# Access MySQL shell
docker-compose exec db mysql -u admin -p electric_store

# Backup database
docker-compose exec db mysqldump -u admin -p electric_store > backup.sql

# Restore database
docker-compose exec -T db mysql -u admin -p electric_store < backup.sql
```

## Development Mode

For development with hot-reloading:

1. Modify `docker-compose.yml` backend command to use `runserver`:
```yaml
command: >
  sh -c "python manage.py migrate &&
         python manage.py runserver 0.0.0.0:8000"
```

2. For frontend development, you might prefer running it locally:
```bash
cd Frontend
pnpm install
pnpm dev
```

## Production Deployment

### Security Checklist

Before deploying to production:

1. ✅ Set `DEBUG=False` in `.env`
2. ✅ Use strong, unique passwords for database
3. ✅ Generate a new, secure `SECRET_KEY`
4. ✅ Update `ALLOWED_HOSTS` with your domain
5. ✅ Use production Stripe keys (not test keys)
6. ✅ Configure proper CORS settings
7. ✅ Enable HTTPS/SSL
8. ✅ Set up proper backup strategy
9. ✅ Configure email settings for notifications

### Build for Production

The `docker-compose.yml` is configured for production by default with:
- Gunicorn WSGI server for Django
- Optimized Next.js standalone output
- Health checks for database
- Volume persistence for data

### Environment-Specific Overrides

Create `docker-compose.prod.yml` for production-specific settings:

```yaml
version: '3.8'

services:
  backend:
    environment:
      - DEBUG=False
    restart: always

  frontend:
    environment:
      - NODE_ENV=production
    restart: always

  db:
    restart: always
```

Run with:
```bash
docker-compose -f docker-compose.yml -f docker-compose.prod.yml up -d
```

## Troubleshooting

### Frontend Container Exits Immediately

The Next.js Dockerfile uses standalone output. Make sure to:
1. Set `FORCE_STANDALONE=true` when building on Windows
2. Rebuild the frontend: `docker-compose build --no-cache frontend`

### Database Connection Issues

1. Wait for database to be ready:
```bash
docker-compose logs db
```

2. Check database is healthy:
```bash
docker-compose ps
```

### Port Already in Use

If ports 3000, 8000, or 3306 are already in use:

1. Stop conflicting services
2. Or modify ports in `docker-compose.yml`:
```yaml
ports:
  - "8001:8000"  # Map to different host port
```

### Permission Issues (Linux)

```bash
sudo chown -R $USER:$USER .
```

### Reset Everything

```bash
# Stop and remove containers, volumes, and images
docker-compose down -v --rmi all

# Rebuild from scratch
docker-compose up --build
```

## Volume Management

### Persistent Data Locations

- `mysql_data` - Database files
- `static_volume` - Django static files
- `media_volume` - User uploaded files

### Backup Volumes

```bash
# Backup media files
docker run --rm -v electric_store_system_media_volume:/data -v $(pwd):/backup ubuntu tar czf /backup/media_backup.tar.gz /data

# Restore media files
docker run --rm -v electric_store_system_media_volume:/data -v $(pwd):/backup ubuntu tar xzf /backup/media_backup.tar.gz -C /
```

## Performance Optimization

### Backend

- Increase Gunicorn workers: Modify `--workers 3` to `--workers $((2 * $(nproc) + 1))`
- Enable Redis for caching (uncomment in requirements.txt and configure)
- Use Celery for background tasks

### Database

- Adjust MySQL configuration in `docker-compose.yml`:
```yaml
command: --default-authentication-plugin=mysql_native_password --max_connections=200
```

### Frontend

- The Next.js build is already optimized with standalone output
- Consider adding a reverse proxy (Nginx) for static file serving

## Monitoring

### Health Checks

```bash
# Check service health
docker-compose ps

# View resource usage
docker stats
```

### Container Inspection

```bash
# Inspect container
docker inspect electric_store_backend

# View container processes
docker-compose top
```

## Support

For issues or questions:
1. Check Docker logs: `docker-compose logs`
2. Verify environment variables in `.env`
3. Ensure all required services are running: `docker-compose ps`
4. Review the application logs within containers

## License

This Docker configuration is part of the Electric Store System project.
