"use client";

import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";

interface ProductTrend {
  product_id: number;
  product_name: string;
  timeline: {
    period: string;
    quantity_sold: number;
    revenue: number;
    order_count: number;
    fav_count?: number;
    cart_adds?: number;
    norm_sales?: number;
    norm_interest?: number;
    trend_score?: number;
    growth_rate?: number;
  }[];
}

interface ProductTrendsChartProps {
  products: ProductTrend[];
  period: "monthly" | "yearly";
}

const COLORS = [
  "var(--color-chart-1)",
  "var(--color-chart-2)",
  "var(--color-chart-3)",
  "var(--color-chart-4)",
  "var(--color-chart-5)",
  "#8b5cf6",
  "#ec4899",
  "#f59e0b",
  "#10b981",
  "#3b82f6",
];

export function ProductTrendsChart({ products, period }: ProductTrendsChartProps) {
  if (!products || products.length === 0) {
    return (
      <div className="flex h-[400px] items-center justify-center">
        <p className="text-sm text-muted-foreground">No product data available</p>
      </div>
    );
  }

  // Compute top products by total trend_score (sum across timeline)
  const topProducts = products
    .map((product) => ({
      ...product,
      totalTrend: product.timeline.reduce((sum, item) => sum + (item.trend_score || 0), 0),
    }))
    .sort((a, b) => b.totalTrend - a.totalTrend)
    .slice(0, 5);

  // Build a complete time series based on the period type
  // Infer the years window from the data (assume backend returns last N years)
  const allPeriods = new Set<string>();
  topProducts.forEach((product) => {
    product.timeline.forEach((item) => allPeriods.add(item.period));
  });
  const sortedPeriods = Array.from(allPeriods).sort();

  // Determine the window size (years) from the earliest and latest period
  const today = new Date();
  let windowYears = 3; // default
  if (sortedPeriods.length > 0) {
    const earliest = sortedPeriods[0];
    const latest = sortedPeriods[sortedPeriods.length - 1];
    if (period === "monthly") {
      const [yE, mE] = earliest.split("-");
      const [yL, mL] = latest.split("-");
      const monthsDiff = (parseInt(yL) - parseInt(yE)) * 12 + (parseInt(mL) - parseInt(mE)) + 1;
      windowYears = Math.ceil(monthsDiff / 12);
    } else {
      // yearly
      windowYears = parseInt(latest) - parseInt(earliest) + 1;
    }
  }

  // Generate complete period list (fill missing buckets)
  const completePeriods: string[] = [];
  if (period === "monthly") {
    const start = new Date(today.getFullYear(), today.getMonth() - (windowYears * 12 - 1), 1);
    for (let i = 0; i < windowYears * 12; i++) {
      const m = new Date(start.getFullYear(), start.getMonth() + i, 1);
      const key = `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, "0")}`;
      completePeriods.push(key);
    }
  } else {
    // yearly
    const startYear = today.getFullYear() - (windowYears - 1);
    for (let i = 0; i < windowYears; i++) {
      completePeriods.push(String(startYear + i));
    }
  }

  // Map backend data for quick lookup
  const productDataMap = new Map<number, Map<string, any>>();
  topProducts.forEach((product) => {
    const timelineMap = new Map<string, any>();
    product.timeline.forEach((item) => {
      timelineMap.set(item.period, item);
    });
    productDataMap.set(product.product_id, timelineMap);
  });

  // Create chart data with human-friendly labels and fill zeros (trend_score values)
  const chartData = completePeriods.map((p) => {
    const dataPoint: any = { period: p };

    // produce a readable label depending on range (monthly -> 'Jan 2026', yearly -> '2026')
    if (period === "monthly") {
      const [y, m] = p.split("-");
      const d = new Date(parseInt(y), parseInt(m) - 1);
      dataPoint.label = d.toLocaleDateString("en-US", { month: "short", year: "numeric" });
    } else {
      // yearly
      dataPoint.label = p;
    }

    topProducts.forEach((product) => {
      const timelineMap = productDataMap.get(product.product_id);
      const timelineItem = timelineMap?.get(p);
      dataPoint[`product_${product.product_id}`] = timelineItem?.trend_score || 0;
    });

    return dataPoint;
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {topProducts.map((product, index) => (
          <div key={product.product_id} className="flex items-center gap-2">
            <div
              className="h-3 w-3 rounded-full"
              style={{ backgroundColor: COLORS[index % COLORS.length] }}
            />
            <span className="text-xs text-foreground">
              {product.product_name}
            </span>
          </div>
        ))}
      </div>

      <ResponsiveContainer width="100%" height={400}>
        <LineChart data={chartData}>
          <CartesianGrid stroke="var(--color-border)" strokeDasharray="3 3" />
          <XAxis
            dataKey="label"
            className="text-xs"
            tick={{ fill: "var(--color-muted-foreground)" }}
          />
          <YAxis
            className="text-xs"
            tick={{ fill: "var(--color-muted-foreground)" }}
            tickFormatter={(value) => `${(value * 100).toFixed(0)}%`}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "var(--color-popover)",
              border: "1px solid var(--color-border)",
              borderRadius: "var(--radius)",
            }}
            formatter={(value: number) => `${(value * 100).toFixed(2)}%`}
          />
          {topProducts.map((product, index) => (
            <Line
              key={product.product_id}
              type="monotone"
              dataKey={`product_${product.product_id}`}
              name={product.product_name}
              stroke={COLORS[index % COLORS.length]}
              strokeWidth={2}
              dot={{ strokeWidth: 2 }}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>

      {/* Table removed - chart-only view requested */}
    </div>
  );
}
