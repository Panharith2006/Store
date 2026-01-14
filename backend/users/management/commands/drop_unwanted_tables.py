from django.core.management.base import BaseCommand
from django.db import connection, transaction


class Command(BaseCommand):
    help = 'Drop all database tables except a whitelist of allowed tables.'

    def add_arguments(self, parser):
        parser.add_argument(
            '--yes',
            action='store_true',
            help='Confirm dropping of tables (dangerous).',
        )

    def handle(self, *args, **options):
        allowed = {
            'auth_group',
            'auth_group_permissions',
            'auth_permission',
            'authtoken_token',
            'cart_cart',
            'cart_cartitem',
            'django_admin_log',
            'django_content_type',
            'django_migrations',
            'django_session',
            'inventory_stockimport',
            'orders_favorite',
            'orders_order',
            'orders_orderitem',
            'products_brand',
            'products_category',
            # pricing rules removed from DB; do not keep these tables
            'products_product',
            'products_productvariant',
            'products_promotion',
            'users_otp',
            'users_user',
            'users_user_groups',
        }

        self.stdout.write(self.style.WARNING('Gathering existing tables...'))
        with connection.cursor() as cursor:
            # Introspection may return tables in different casing depending on DB
            existing = set(connection.introspection.table_names())

        # Normalize to lower-case for comparison (MySQL may be case-insensitive)
        existing_lc = {t.lower(): t for t in existing}

        to_drop = [existing_lc[name] for name in existing_lc.keys() if name not in allowed]

        if not to_drop:
            self.stdout.write(self.style.SUCCESS('No tables to drop.'))
            return

        self.stdout.write(self.style.ERROR('The following tables will be dropped:'))
        for t in to_drop:
            self.stdout.write(f' - {t}')

        if not options.get('yes'):
            self.stdout.write(self.style.ERROR('Aborting. Re-run with --yes to confirm.'))
            return

        self.stdout.write(self.style.WARNING('Disabling foreign key checks and dropping tables...'))
        with connection.cursor() as cursor:
            cursor.execute('SET FOREIGN_KEY_CHECKS=0;')
            for t in to_drop:
                try:
                    cursor.execute(f'DROP TABLE IF EXISTS `{t}`;')
                    self.stdout.write(self.style.SUCCESS(f'Dropped {t}'))
                except Exception as e:
                    self.stdout.write(self.style.ERROR(f'Failed to drop {t}: {e}'))
            cursor.execute('SET FOREIGN_KEY_CHECKS=1;')

        # Ensure transaction commit
        try:
            transaction.commit()
        except Exception:
            pass

        self.stdout.write(self.style.SUCCESS('Finished dropping tables.'))
