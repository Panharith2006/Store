import io
p='backend/products/views.py'
with io.open(p,'r',encoding='utf-8') as f:
    for i,line in enumerate(f, start=1):
        if '"""' in line:
            print(i, line.rstrip())

# Also print total count
with io.open(p,'r',encoding='utf-8') as f:
    s=f.read()
    print('\nTOTAL', s.count('"""'))
