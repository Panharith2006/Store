"use client";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";

interface TopProduct {
  product_id: number;
  product_name: string;
  quantity_sold: number;
  revenue: number;
  order_count: number;
}

interface TopProductsTableProps {
  products: TopProduct[];
}

export function TopProductsTable({ products }: TopProductsTableProps) {
  return (
    <div className="rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-12">#</TableHead>
            <TableHead>Product Name</TableHead>
            <TableHead className="text-right">Units Sold</TableHead>
            <TableHead className="text-right">Revenue</TableHead>
            <TableHead className="text-right">Orders</TableHead>
            <TableHead className="text-right">Avg Price</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {products.map((product, index) => {
            const avgPrice = product.quantity_sold ? product.revenue / product.quantity_sold : 0;
            return (
              <TableRow key={product.product_id}>
                <TableCell>
                  {index === 0 && (
                    <Badge variant="default" className="h-6 w-6 justify-center rounded-full p-0">
                      1
                    </Badge>
                  )}
                  {index === 1 && (
                    <Badge variant="secondary" className="h-6 w-6 justify-center rounded-full p-0">
                      2
                    </Badge>
                  )}
                  {index === 2 && (
                    <Badge variant="outline" className="h-6 w-6 justify-center rounded-full p-0">
                      3
                    </Badge>
                  )}
                  {index > 2 && (
                    <span className="text-sm text-muted-foreground">{index + 1}</span>
                  )}
                </TableCell>
                <TableCell className="font-medium">{product.product_name}</TableCell>
                <TableCell className="text-right">{product.quantity_sold}</TableCell>
                <TableCell className="text-right font-mono text-foreground">
                  ${product.revenue.toFixed(2)}
                </TableCell>
                <TableCell className="text-right">{product.order_count}</TableCell>
                <TableCell className="text-right font-mono text-foreground">
                  {product.quantity_sold ? `$${avgPrice.toFixed(2)}` : "-"}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
