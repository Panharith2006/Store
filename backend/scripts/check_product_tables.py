import os
import sys
from pathlib import Path

BASE = Path(__file__).resolve().parents[1]
if str(BASE) not in sys.path:
    sys.path.insert(0, str(BASE))

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'core.settings')

try:
    import django
    django.setup()
    from django.db import connection

    def show_columns(table):
        try:
            with connection.cursor() as cursor:
                cursor.execute(f"SHOW COLUMNS FROM `{table}`;")
                cols = cursor.fetchall()
            print(f"COLUMNS_FOR_{table.upper()}_START")
            for c in cols:
                print(c)
            print(f"COLUMNS_FOR_{table.upper()}_END")
        except Exception as e:
            print(f"ERROR_SHOWING_{table.upper()}:", e)

    def table_exists(table):
        with connection.cursor() as cursor:
            cursor.execute("SHOW TABLES LIKE %s", [table])
            return bool(cursor.fetchall())

    tables = ["product_variant", "product", "product_brand", "product_category", "cart", "cart_item"]
    for t in tables:
        exists = table_exists(t)
        print(f"TABLE_EXISTS {t}: {exists}")
        if exists:
            show_columns(t)

except Exception as e:
    print('ERROR:', e)
