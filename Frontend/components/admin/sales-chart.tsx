"use client";

import React, { useMemo, useState } from "react";

interface SalesChartProps {
  data: {
    period: string;
    data: {
      date?: string;
      week_start?: string;
      month?: string;
      year?: string;
      revenue: number;
      cogs?: number;
      gross_profit?: number;
      order_count: number;
      avg_order_value: number;
    }[];
  } | null;
  period: "daily" | "weekly" | "monthly" | "yearly";
}

export function SalesChart({ data, period }: SalesChartProps) {
  if (!data || !data.data || data.data.length === 0) {
    return (
      <div className="flex h-[400px] items-center justify-center">
        <p className="text-sm text-muted-foreground">No data available</p>
      </div>
    );
  }

  // Build a complete time series for the requested window and fill missing buckets with zeros.
  const bucketKey = period === "daily" ? "date" : period === "weekly" ? "week_start" : period === "monthly" ? "month" : "year";

  // Check if data contains per-product rows (has 'product' or 'quantity' field)
  const hasProductDetail = data.data.length > 0 && (data.data[0].hasOwnProperty('product') || data.data[0].hasOwnProperty('quantity'));

  const chartData: any[] = [];

  if (hasProductDetail) {
    // Use product rows directly from backend
    data.data.forEach((row: any) => {
      const productName = row.product || row.product_name || row.variant || row.variant_label || "";
      const soldQty = row.quantity ?? row.sold_qty ?? 0;
      const revenue = row.revenue || 0;
      const cogs = row.cogs || 0;
      const profit = row.profit ?? (revenue - cogs);
      const unitPrice = soldQty > 0 ? revenue / soldQty : 0;
      const unitCost = soldQty > 0 ? cogs / soldQty : 0;
      const periodLabel = row[bucketKey] ? String(row[bucketKey]) : "";

      chartData.push({
        key: `${periodLabel}-${row.variant_id || row.product_id || productName}`,
        periodLabel,
        label: productName || periodLabel,
        productName: productName || null,
        soldQty,
        revenue,
        cogs,
        profit,
        unitPrice,
        unitCost,
        orders: row.order_count || 0,
        avgOrderValue: row.avg_order_value || 0,
      });
    });
  } else {
    // Original time-bucket logic for period aggregates
    const windowSize =
      period === "daily" ? (data as any).days || 30 : period === "weekly" ? (data as any).weeks || 12 : period === "monthly" ? (data as any).months || 12 : (data as any).years || 5;

    // Map backend rows by their bucket key for quick lookup
    const rowMap = new Map<string, any>();
    data.data.forEach((item) => {
      const key = item[bucketKey];
      rowMap.set(String(key), item);
    });

    // Build the time buckets for the requested window and populate chartData
    const today = new Date();

    const buckets: string[] = [];
    for (let i = 0; i < windowSize; i++) {
      const offset = windowSize - 1 - i;
      if (period === "daily") {
        const d = new Date(today);
        d.setDate(today.getDate() - offset);
        buckets.push(d.toISOString().slice(0, 10)); // YYYY-MM-DD
      } else if (period === "weekly") {
        const d = new Date(today);
        d.setDate(today.getDate() - offset * 7);
        const day = d.getDay();
        const diff = (day + 6) % 7;
        d.setDate(d.getDate() - diff);
        buckets.push(d.toISOString().slice(0, 10));
      } else if (period === "monthly") {
        const d = new Date(today.getFullYear(), today.getMonth() - offset, 1);
        const monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
        buckets.push(monthKey);
      } else {
        const y = today.getFullYear() - offset;
        buckets.push(String(y));
      }
    }

    const formatBucketLabel = (k: string) => {
      if (!k || k === "0") return "-";
      if (period === "daily") return k; // YYYY-MM-DD
      if (period === "weekly") return `Week of ${k}`;
      if (period === "monthly") return k; // YYYY-MM
      return k; // year
    };

    buckets.forEach((key) => {
      const row = rowMap.get(String(key)) || null;
      const defaultLabel = formatBucketLabel(String(key));
      const productName = row ? (row.product || row.product_name || row.variant || row.variant_label || "") : "";
      const soldQty = row ? (row.quantity ?? row.sold_qty ?? row.soldQuantity ?? 0) : 0;
      const revenue = row ? row.revenue || 0 : 0;
      const cogs = row ? row.cogs || 0 : 0;
      const profit = row ? (row.profit ?? (revenue - cogs)) : (revenue - cogs);
      const unitPrice = soldQty > 0 ? revenue / soldQty : 0;
      const unitCost = soldQty > 0 ? cogs / soldQty : 0;

      chartData.push({
        key: String(key),
        periodLabel: defaultLabel,
        label: productName || defaultLabel,
        productName: productName || null,
        soldQty,
        revenue,
        cogs,
        profit,
        unitPrice,
        unitCost,
        orders: row ? row.order_count : 0,
        avgOrderValue: row ? row.avg_order_value : 0,
      });
    });
  }

  const formatCurrency = (value: number | null | undefined) => {
    const n = Number(value ?? NaN);
    if (!isFinite(n) || n === 0) return "–";
    return n.toLocaleString(undefined, { style: "currency", currency: "USD", maximumFractionDigits: 2 });
  };

  // Table filters and sorting
  const [search, setSearch] = useState("");
  const [minRevenue, setMinRevenue] = useState<number | "">("");
  const [sortBy, setSortBy] = useState<
    "label" | "revenue" | "cogs" | "gross_profit" | "orders" | "soldQty" | "unitPrice" | "unitCost" | "profit"
  >("label");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const filtered = useMemo(() => {
    let rows = chartData.slice();
    if (search.trim()) {
      const s = search.trim().toLowerCase();
      rows = rows.filter((r) => String(r.label).toLowerCase().includes(s));
    }
    if (minRevenue !== "") {
      const m = Number(minRevenue) || 0;
      rows = rows.filter((r) => (r.revenue || 0) >= m);
    }
    rows.sort((a, b) => {
      const av = (a as any)[sortBy] ?? 0;
      const bv = (b as any)[sortBy] ?? 0;
      if (av < bv) return sortDir === "asc" ? -1 : 1;
      if (av > bv) return sortDir === "asc" ? 1 : -1;
      return 0;
    });

    return rows;
  }, [chartData, search, minRevenue, sortBy, sortDir]);

  // Totals for the currently displayed rows
  const totals = useMemo(() => {
    const t = filtered.reduce(
      (acc, r) => {
        acc.soldQty += r.soldQty ?? 0;
        acc.revenue += r.revenue ?? 0;
        acc.cogs += r.cogs ?? 0;
        acc.profit += r.profit ?? 0;
        return acc;
      },
      { soldQty: 0, revenue: 0, cogs: 0, profit: 0 }
    );
    return {
      ...t,
      avgUnitPrice: t.soldQty > 0 ? t.revenue / t.soldQty : 0,
      avgUnitCost: t.soldQty > 0 ? t.cogs / t.soldQty : 0,
    };
  }, [filtered]);

  const toggleSort = (col: typeof sortBy) => {
    if (sortBy === col) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortBy(col);
      setSortDir("desc");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div className="flex items-center gap-2">
          <input aria-label="Filter label" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filter label" className="input input-sm" />
          <input
            aria-label="Min revenue"
            value={minRevenue}
            onChange={(e) => setMinRevenue(e.target.value === "" ? "" : Number(e.target.value))}
            placeholder="Min revenue"
            className="input input-sm w-36"
            type="number"
          />
          <button className="btn btn-sm" onClick={() => { setSearch(""); setMinRevenue(""); setSortBy("label"); setSortDir("desc"); }}>Reset</button>
        </div>
        <div className="text-sm text-muted-foreground">Showing {filtered.length} of {chartData.length}</div>
      </div>

      <div className="overflow-x-auto border rounded">
        <table className="w-full table-auto text-sm">
          <thead className="bg-muted">
            <tr>
              <th className="p-2 text-left cursor-pointer" onClick={() => toggleSort("label")}>Product</th>
              <th className="p-2 text-right cursor-pointer" onClick={() => toggleSort("soldQty")}>Sold Qty</th>
              <th className="p-2 text-right cursor-pointer" onClick={() => toggleSort("unitPrice")}>Unit Price</th>
              <th className="p-2 text-right cursor-pointer" onClick={() => toggleSort("unitCost")}>Unit Cost</th>
              <th className="p-2 text-right cursor-pointer" onClick={() => toggleSort("revenue")}>Revenue</th>
              <th className="p-2 text-right cursor-pointer" onClick={() => toggleSort("cogs")}>COGS</th>
              <th className="p-2 text-right cursor-pointer" onClick={() => toggleSort("profit")}>Profit</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((row, idx) => {
              const soldQty = row.soldQty ?? 0;
              const revenue = row.revenue || 0;
              const cogs = row.cogs || 0;
              const profit = (row.gross_profit ?? (revenue - cogs)) || (revenue - cogs);
              const unitPrice = soldQty > 0 ? revenue / soldQty : 0;
              const unitCost = soldQty > 0 ? cogs / soldQty : 0;

              return (
                <tr key={`${row.productName || row.label}-${idx}`} className="border-t">
                    <td className="p-2">{row.productName || row.periodLabel || row.label}</td>
                    <td className="p-2 text-right">{soldQty}</td>
                    <td className="p-2 text-right">{formatCurrency(row.unitPrice)}</td>
                    <td className="p-2 text-right">{formatCurrency(row.unitCost)}</td>
                    <td className="p-2 text-right">{formatCurrency(row.revenue)}</td>
                    <td className="p-2 text-right">{formatCurrency(row.cogs)}</td>
                    <td className="p-2 text-right">{formatCurrency(row.profit)}</td>
                  </tr>
              );
            })}
          </tbody>
          <tfoot className="bg-muted font-semibold">
            <tr>
              <td className="p-2">Totals</td>
              <td className="p-2 text-right">{totals.soldQty}</td>
              <td className="p-2 text-right">{formatCurrency(totals.avgUnitPrice)}</td>
              <td className="p-2 text-right">{formatCurrency(totals.avgUnitCost)}</td>
              <td className="p-2 text-right">{formatCurrency(totals.revenue)}</td>
              <td className="p-2 text-right">{formatCurrency(totals.cogs)}</td>
              <td className="p-2 text-right">{formatCurrency(totals.profit)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

