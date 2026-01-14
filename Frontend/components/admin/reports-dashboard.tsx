"use client";

import { useState, useEffect } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SalesChart } from "./sales-chart";
import { ProductTrendsChart } from "./product-trends-chart";
import { TopProductsTable } from "./top-products-table";
import { apiClient } from "@/lib/api-client";
import { useAuth } from "@/contexts/auth-context";
import { Loader2, TrendingUp, DollarSign, ShoppingCart, Package } from "lucide-react";

interface SalesData {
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
}

interface ProductTrend {
  product_id: number;
  product_name: string;
  timeline: {
    period: string;
    quantity_sold: number;
    revenue: number;
    order_count: number;
  }[];
}

interface TopProduct {
  product_id: number;
  product_name: string;
  quantity_sold: number;
  revenue: number;
  order_count: number;
}

export function ReportsDashboard() {
  const { token } = useAuth();
  const [loading, setLoading] = useState(true);
  const [salesPeriod, setSalesPeriod] = useState<"daily" | "weekly" | "monthly" | "yearly">("monthly");
  const [salesTimeRange, setSalesTimeRange] = useState("12");
  const [salesData, setSalesData] = useState<SalesData | null>(null);
  const [productTrends, setProductTrends] = useState<ProductTrend[]>([]);
  const [topProducts, setTopProducts] = useState<TopProduct[]>([]);
  const [trendPeriod, setTrendPeriod] = useState<"monthly" | "yearly">("monthly");
  const [trendYears, setTrendYears] = useState("3");
  const [topPeriod, setTopPeriod] = useState<"recent" | "monthly" | "yearly">("recent");
  const [topYear, setTopYear] = useState<string | null>(String(new Date().getFullYear()));
  const [topMonth, setTopMonth] = useState<string | null>(String(new Date().getMonth() + 1));

  // Fetch sales data
  useEffect(() => {
    const fetchSalesData = async () => {
      if (!token) return;
      setLoading(true);
      try {
        const params: Record<string, string> = {};
        
        if (salesPeriod === "daily") params.days = salesTimeRange;
        else if (salesPeriod === "weekly") params.weeks = salesTimeRange;
        else if (salesPeriod === "monthly") {
          params.months = salesTimeRange;
          params.group_by = "variant"; // Get per-product detail
        }
        else if (salesPeriod === "yearly") params.years = salesTimeRange;

        const response = await apiClient.get(`/reports/sales/${salesPeriod}/`, {
          params,
          headers: { Authorization: `Token ${token}` },
        });
        
        // Safely set sales data with null check
        if (response && response.data) {
          setSalesData(response.data as SalesData);
        } else {
          console.warn("Sales data response invalid:", response);
          setSalesData(null);
        }
      } catch (error) {
        console.error("Failed to fetch sales data:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchSalesData();
  }, [token, salesPeriod, salesTimeRange]);

  // Fetch product trends
  useEffect(() => {
    const fetchProductTrends = async () => {
      if (!token) return;
      try {
        const response = await apiClient.get("/reports/sales/product-trends/", {
          params: {
            years: trendYears,
            period: trendPeriod,
          },
          headers: { Authorization: `Token ${token}` },
        });
        
        // Safely access products with null checks
        const data = response.data as any;
        if (response && data && Array.isArray(data.products)) {
          setProductTrends(data.products);
        } else {
          console.warn("Product trends response invalid:", response);
          setProductTrends([]);
        }
      } catch (error) {
        console.error("Failed to fetch product trends:", error);
        setProductTrends([]);
      }
    };

    fetchProductTrends();
  }, [token, trendPeriod, trendYears]);

  // Fetch top products
  useEffect(() => {
    const fetchTopProducts = async () => {
      if (!token) return;
      try {
        const params: Record<string, any> = { limit: 10, sort_by: "revenue" };

        if (topPeriod === "recent") {
          params.days = 30;
        } else if (topPeriod === "monthly") {
          params.period = "monthly";
          params.year = topYear;
          params.month = topMonth;
        } else if (topPeriod === "yearly") {
          params.period = "yearly";
          params.year = topYear;
        }

        const response = await apiClient.get("/reports/sales/top-products/", {
          params,
          headers: { Authorization: `Token ${token}` },
        });

        const data = response.data as any;
        if (response && data && Array.isArray(data.data)) {
          // Normalize backend keys to existing frontend shape
          const mapped = data.data.map((it: any) => ({
            product_id: it.product_id,
            product_name: it.product_name,
            quantity_sold: it.quantity_sold || 0,
            revenue: it.revenue || 0,
            order_count: it.order_count ?? it.orders ?? 0,
          }));
          setTopProducts(mapped);
        } else {
          console.warn("Top products response invalid:", response);
          setTopProducts([]);
        }
      } catch (error) {
        console.error("Failed to fetch top products:", error);
        setTopProducts([]);
      }
    };

    fetchTopProducts();
  }, [token, topPeriod, topYear, topMonth]);

  // Summary cards removed per request

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Reports & Analytics</h1>
        <p className="text-muted-foreground">
          Sales trends, product performance, and business insights
        </p>
      </div>

      {/* Summary cards removed */}

      <Tabs defaultValue="sales" className="space-y-4">
        <TabsList>
          <TabsTrigger value="sales">Sales Overview</TabsTrigger>
          <TabsTrigger value="trends">Product Trends</TabsTrigger>
          <TabsTrigger value="top">Top Products</TabsTrigger>
        </TabsList>

        {/* Sales Overview Tab */}
        <TabsContent value="sales" className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle>Sales Performance</CardTitle>
                  <CardDescription>
                    Revenue and orders over time
                  </CardDescription>
                </div>
                <div className="flex gap-2">
                  <Select value={salesPeriod} onValueChange={(value: any) => setSalesPeriod(value)}>
                    <SelectTrigger className="w-[140px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="daily">Daily</SelectItem>
                      <SelectItem value="weekly">Weekly</SelectItem>
                      <SelectItem value="monthly">Monthly</SelectItem>
                      <SelectItem value="yearly">Yearly</SelectItem>
                    </SelectContent>
                  </Select>

                  <Select value={salesTimeRange} onValueChange={setSalesTimeRange}>
                    <SelectTrigger className="w-[120px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {salesPeriod === "daily" && (
                        <>
                          <SelectItem value="7">Last 7 days</SelectItem>
                          <SelectItem value="30">Last 30 days</SelectItem>
                          <SelectItem value="60">Last 60 days</SelectItem>
                          <SelectItem value="90">Last 90 days</SelectItem>
                        </>
                      )}
                      {salesPeriod === "weekly" && (
                        <>
                          <SelectItem value="4">Last 4 weeks</SelectItem>
                          <SelectItem value="12">Last 12 weeks</SelectItem>
                          <SelectItem value="24">Last 24 weeks</SelectItem>
                          <SelectItem value="52">Last 52 weeks</SelectItem>
                        </>
                      )}
                      {salesPeriod === "monthly" && (
                        <>
                          <SelectItem value="6">Last 6 months</SelectItem>
                          <SelectItem value="12">Last 12 months</SelectItem>
                          <SelectItem value="24">Last 24 months</SelectItem>
                          <SelectItem value="36">Last 36 months</SelectItem>
                        </>
                      )}
                      {salesPeriod === "yearly" && (
                        <>
                          <SelectItem value="3">Last 3 years</SelectItem>
                          <SelectItem value="5">Last 5 years</SelectItem>
                          <SelectItem value="10">Last 10 years</SelectItem>
                        </>
                      )}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {loading ? (
                <div className="flex h-[400px] items-center justify-center">
                  <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                </div>
              ) : (
                <SalesChart data={salesData} period={salesPeriod} />
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Product Trends Tab */}
        <TabsContent value="trends" className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle>Product Trends</CardTitle>
                  <CardDescription>
                    Track product sales over time
                  </CardDescription>
                </div>
                <div className="flex gap-2">
                  <Select value={trendPeriod} onValueChange={(value: any) => setTrendPeriod(value)}>
                    <SelectTrigger className="w-[140px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="monthly">Monthly</SelectItem>
                      {/* <SelectItem value="yearly">Yearly</SelectItem> */}
                    </SelectContent>
                  </Select>

                  <Select value={trendYears} onValueChange={setTrendYears}>
                    <SelectTrigger className="w-[120px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="1">Last 1 year</SelectItem>
                      <SelectItem value="2">Last 2 years</SelectItem>
                      <SelectItem value="3">Last 3 years</SelectItem>
                      {/* <SelectItem value="5">Last 5 years</SelectItem> */}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {productTrends.length === 0 ? (
                <div className="flex h-[400px] items-center justify-center">
                  <div className="text-center">
                    <Package className="mx-auto h-12 w-12 text-muted-foreground" />
                    <p className="mt-2 text-sm text-muted-foreground">
                      No product data available for this period
                    </p>
                  </div>
                </div>
              ) : (
                <ProductTrendsChart products={productTrends} period={trendPeriod} />
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Top Products Tab */}
        <TabsContent value="top" className="space-y-4">
          <Card>
              <CardHeader>
                <div className="flex items-center justify-between w-full">
                  <div>
                    <CardTitle>Top Selling Products</CardTitle>
                    <CardDescription>
                      Best performing products
                    </CardDescription>
                  </div>
                  <div className="flex gap-2 items-center">
                    <Select value={topPeriod} onValueChange={(v: any) => setTopPeriod(v)}>
                      <SelectTrigger className="w-[150px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="recent">Last 30 days</SelectItem>
                        <SelectItem value="monthly">Specific month</SelectItem>
                        <SelectItem value="yearly">Specific year</SelectItem>
                      </SelectContent>
                    </Select>

                    {topPeriod === 'monthly' && (
                      <>
                        <Select value={topYear || ''} onValueChange={(v: any) => setTopYear(v)}>
                          <SelectTrigger className="w-[110px]"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value={String(new Date().getFullYear())}>{String(new Date().getFullYear())}</SelectItem>
                            <SelectItem value={String(new Date().getFullYear() - 1)}>{String(new Date().getFullYear() - 1)}</SelectItem>
                          </SelectContent>
                        </Select>

                        <Select value={topMonth || ''} onValueChange={(v: any) => setTopMonth(v)}>
                          <SelectTrigger className="w-[100px]"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {[...Array(12)].map((_, i) => (
                              <SelectItem key={i} value={String(i + 1)}>{String(i + 1)}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </>
                    )}

                    {topPeriod === 'yearly' && (
                      <Select value={topYear || ''} onValueChange={(v: any) => setTopYear(v)}>
                        <SelectTrigger className="w-[110px]"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value={String(new Date().getFullYear())}>{String(new Date().getFullYear())}</SelectItem>
                          <SelectItem value={String(new Date().getFullYear() - 1)}>{String(new Date().getFullYear() - 1)}</SelectItem>
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                </div>
              </CardHeader>
            <CardContent>
              {topProducts.length === 0 ? (
                <div className="flex h-[400px] items-center justify-center">
                  <div className="text-center">
                    <Package className="mx-auto h-12 w-12 text-muted-foreground" />
                    <p className="mt-2 text-sm text-muted-foreground">
                      No sales data available
                    </p>
                  </div>
                </div>
              ) : (
                <TopProductsTable products={topProducts} />
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
