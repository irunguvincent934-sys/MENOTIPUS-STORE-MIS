import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  TrendingUp,
  Package,
  ShoppingCart,
  Users,
  DollarSign,
  Activity,
  Download,
  Eye,
  AlertTriangle
} from 'lucide-react';
import { LineChart, Line, BarChart, Bar, Pie, PieChart as RechartsPieChart, Cell, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import * as XLSX from 'xlsx';
import { useInventory } from '../contexts/InventoryContext';
import { useSales } from '../contexts/SalesContext';
import { useCustomers } from '../contexts/CustomerContext';
import { useAppSettings } from '../contexts/AppSettingsContext';

const RANGE_DAYS = { week: 7, month: 30, quarter: 90, year: 365 };
const COLORS = ['#0088FE', '#00C49F', '#FFBB28', '#FF8042', '#8884D8', '#82CA9D'];

const saleDate = (s) => new Date(s.timestamp || s.date);
const itemName = (i) => i.productName || i.name || `Product ${i.productId}`;

const MasterData = ({ onNavigate }) => {
  const [timeRange, setTimeRange] = useState('month');
  const [showAllAlerts, setShowAllAlerts] = useState(false);
  const { products, loading: inventoryLoading } = useInventory();
  const { sales, loading: salesLoading } = useSales();
  const { customers } = useCustomers();
  const { settings } = useAppSettings();

  const sym = { USD: '$', EUR: '€', GBP: '£', CAD: 'C$', KES: 'KSh', TZS: 'TSh', UGX: 'USh' }[settings?.currency] || '$';
  const fmt = (n) => `${sym}${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

  const data = useMemo(() => {
    const days = RANGE_DAYS[timeRange];
    const since = new Date();
    since.setDate(since.getDate() - days);
    const productById = new Map(products.map(p => [String(p.id), p]));
    const completed = sales.filter(s => s.status !== 'refunded' && s.status !== 'voided');
    const inRange = completed.filter(s => saleDate(s) >= since);

    // Revenue & profit, bucketed by day (week/month) or by month (quarter/year)
    const byMonth = days > 31;
    const bucketKey = (d) => (byMonth ? d.toISOString().slice(0, 7) : d.toISOString().slice(0, 10));
    const buckets = new Map();
    inRange.forEach(s => {
      const key = bucketKey(saleDate(s));
      const cost = (s.items || []).reduce((sum, i) => {
        const p = productById.get(String(i.productId));
        return sum + (p ? (Number(p.costPrice) || 0) * (Number(i.quantity) || 0) : 0);
      }, 0);
      const b = buckets.get(key) || { date: key, revenue: 0, orders: 0, profit: 0 };
      b.revenue += Number(s.total) || 0;
      b.orders += 1;
      b.profit += (Number(s.subtotal ?? s.total) || 0) - cost;
      buckets.set(key, b);
    });
    const salesSeries = [...buckets.values()]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map(b => ({ ...b, revenue: Math.round(b.revenue * 100) / 100, profit: Math.round(b.profit * 100) / 100 }));

    // Inventory distribution by category
    const categories = new Map();
    products.forEach(p => {
      const c = p.category || 'Uncategorised';
      categories.set(c, (categories.get(c) || 0) + 1);
    });
    const inventory = [...categories.entries()].map(([category, count]) => ({ name: category, category, count }));

    // Top selling products in range
    const sold = new Map();
    inRange.forEach(s => (s.items || []).forEach(i => {
      const key = String(i.productId ?? itemName(i));
      const t = sold.get(key) || { name: itemName(i), sold: 0, revenue: 0 };
      t.sold += Number(i.quantity) || 0;
      t.revenue += Number(i.total ?? (i.price * i.quantity)) || 0;
      sold.set(key, t);
    }));
    const topProducts = [...sold.values()].sort((a, b) => b.sold - a.sold).slice(0, 5);

    // Customer growth: last 6 months
    const customerGrowth = Array.from({ length: 6 }, (_, idx) => {
      const d = new Date();
      d.setDate(1);
      d.setMonth(d.getMonth() - (5 - idx));
      const key = d.toISOString().slice(0, 7);
      const newIds = new Set(customers.filter(c => (c.createdAt || '').startsWith(key)).map(c => c.id));
      const buyers = new Set(completed.filter(s => s.customerId && (s.date || '').startsWith(key)).map(s => s.customerId));
      const returning = [...buyers].filter(id => !newIds.has(id)).length;
      return { month: d.toLocaleString(undefined, { month: 'short' }), new: newIds.size, returning };
    });

    // Alerts from live stock levels
    const alerts = [
      ...products.filter(p => Number(p.stock) === 0).map(p => ({
        id: `out-${p.id}`, severity: 'high', message: `${p.name} is out of stock`
      })),
      ...products.filter(p => Number(p.stock) > 0 && Number(p.stock) <= Number(p.minStock)).map(p => ({
        id: `low-${p.id}`, severity: 'medium', message: `${p.name} is running low (${p.stock} left, minimum ${p.minStock})`
      }))
    ];

    const lowStock = products
      .filter(p => Number(p.stock) <= Number(p.minStock))
      .sort((a, b) => Number(a.stock) - Number(b.stock));

    return {
      sales: salesSeries,
      inventory,
      topProducts,
      customers: customerGrowth,
      alerts,
      lowStock,
      recentSales: [...completed].sort((a, b) => saleDate(b) - saleDate(a)).slice(0, 5),
      totals: {
        revenue: inRange.reduce((sum, s) => sum + (Number(s.total) || 0), 0),
        orders: inRange.length,
        activeProducts: products.filter(p => (p.status || 'active') === 'active').length,
        newCustomers: customers.filter(c => c.createdAt && new Date(c.createdAt) >= since).length
      }
    };
  }, [products, sales, customers, timeRange]);

  const rangeLabel = { week: 'last 7 days', month: 'last 30 days', quarter: 'last 90 days', year: 'last 12 months' }[timeRange];
  const stats = [
    { title: 'Total Revenue', value: fmt(data.totals.revenue), change: rangeLabel, icon: DollarSign, color: 'text-green-500' },
    { title: 'Total Orders', value: data.totals.orders.toLocaleString(), change: rangeLabel, icon: ShoppingCart, color: 'text-blue-500' },
    { title: 'Active Products', value: data.totals.activeProducts.toLocaleString(), change: `${products.length} in catalogue`, icon: Package, color: 'text-purple-500' },
    { title: 'New Customers', value: data.totals.newCustomers.toLocaleString(), change: rangeLabel, icon: Users, color: 'text-yellow-500' }
  ];

  const exportReport = () => {
    const wb = XLSX.utils.book_new();
    const sheet = (rows, name) => XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows.length ? rows : [{}]), name);
    sheet(stats.map(s => ({ Metric: s.title, Value: s.value, Period: s.change })), 'Summary');
    sheet(data.sales.map(s => ({ Period: s.date, Revenue: s.revenue, Profit: s.profit, Orders: s.orders })), 'Revenue');
    sheet(data.topProducts.map(p => ({ Product: p.name, 'Units Sold': p.sold, Revenue: p.revenue })), 'Top Products');
    sheet(data.inventory.map(i => ({ Category: i.category, Products: i.count })), 'Inventory');
    sheet(data.lowStock.map(p => ({ Product: p.name, Stock: p.stock, 'Min Stock': p.minStock, Category: p.category })), 'Low Stock');
    XLSX.writeFile(wb, `master-data-${timeRange}-${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  if (inventoryLoading || salesLoading) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-900 flex items-center justify-center">
        <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  const visibleAlerts = showAllAlerts ? data.alerts : data.alerts.slice(0, 5);
  const emptyChart = (text) => (
    <div className="h-[300px] flex items-center justify-center text-sm text-gray-500 dark:text-gray-400">{text}</div>
  );

  return (
    <div className="p-6">
      <div className="flex justify-between items-center mb-8">
        <div>
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white flex items-center">
            <BarChart3 className="mr-3 h-8 w-8 text-blue-600" />
            Master Data Dashboard
          </h1>
          <p className="text-gray-600 dark:text-gray-400 mt-2">
            Comprehensive overview of all business data
          </p>
        </div>
        <div className="flex space-x-3">
          <select
            value={timeRange}
            onChange={(e) => setTimeRange(e.target.value)}
            className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:outline-none transition dark:bg-gray-700 dark:text-white dark:border-gray-600"
          >
            <option value="week">Last Week</option>
            <option value="month">Last Month</option>
            <option value="quarter">Last Quarter</option>
            <option value="year">Last Year</option>
          </select>
          <button onClick={exportReport} className="flex items-center bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg transition">
            <Download className="mr-2 h-5 w-5" />
            Export Report
          </button>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        {stats.map((stat, index) => (
          <div key={index} className="bg-white dark:bg-gray-800 rounded-xl shadow-md p-6 border border-gray-200 dark:border-gray-700">
            <div className="flex justify-between items-start">
              <div>
                <p className="text-sm font-medium text-gray-600 dark:text-gray-400">{stat.title}</p>
                <p className="text-2xl font-bold text-gray-900 dark:text-white mt-1">{stat.value}</p>
                <p className={`text-sm mt-1 ${stat.color}`}>{stat.change}</p>
              </div>
              <div className="p-3 rounded-lg bg-blue-100 dark:bg-blue-900/30">
                <stat.icon className="h-6 w-6 text-blue-600 dark:text-blue-400" />
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Alerts Section */}
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-md p-6 mb-8 border border-gray-200 dark:border-gray-700">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-xl font-semibold text-gray-900 dark:text-white flex items-center">
            <AlertTriangle className="mr-2 h-5 w-5 text-yellow-500" />
            System Alerts ({data.alerts.length})
          </h2>
          {data.alerts.length > 5 && (
            <button
              onClick={() => setShowAllAlerts(v => !v)}
              className="text-sm text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300"
            >
              {showAllAlerts ? 'Show Less' : 'View All'}
            </button>
          )}
        </div>
        <div className="space-y-3">
          {visibleAlerts.length === 0 && (
            <p className="text-sm text-gray-500 dark:text-gray-400">No alerts — all products are sufficiently stocked.</p>
          )}
          {visibleAlerts.map(alert => (
            <div
              key={alert.id}
              className={`flex items-center p-3 rounded-lg ${
                alert.severity === 'high'
                  ? 'bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800'
                  : 'bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800'
              }`}
            >
              <AlertTriangle className={`h-5 w-5 mr-3 ${alert.severity === 'high' ? 'text-red-500' : 'text-yellow-500'}`} />
              <div className="flex-1">
                <p className="text-sm font-medium text-gray-900 dark:text-white">{alert.message}</p>
              </div>
              <button
                onClick={() => onNavigate?.('inventory')}
                title="Open in Inventory"
                className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
              >
                <Eye className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
        <div className="bg-white dark:bg-gray-800 rounded-xl shadow-md p-6 border border-gray-200 dark:border-gray-700">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4 flex items-center">
            <TrendingUp className="mr-2 h-5 w-5 text-green-500" />
            Revenue Overview
          </h2>
          {data.sales.length === 0 ? emptyChart(`No sales in the ${rangeLabel}`) : (
            <ResponsiveContainer width="100%" height={300}>
              <LineChart data={data.sales}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.1} />
                <XAxis dataKey="date" />
                <YAxis />
                <Tooltip formatter={(v) => fmt(v)} />
                <Legend />
                <Line type="monotone" dataKey="revenue" name="Revenue" stroke="#3b82f6" strokeWidth={2} activeDot={{ r: 8 }} />
                <Line type="monotone" dataKey="profit" name="Gross Profit" stroke="#10b981" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="bg-white dark:bg-gray-800 rounded-xl shadow-md p-6 border border-gray-200 dark:border-gray-700">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4 flex items-center">
            <Package className="mr-2 h-5 w-5 text-purple-500" />
            Inventory Distribution
          </h2>
          {data.inventory.length === 0 ? emptyChart('No products yet') : (
            <ResponsiveContainer width="100%" height={300}>
              <RechartsPieChart>
                <Pie
                  data={data.inventory}
                  cx="50%"
                  cy="50%"
                  labelLine={false}
                  outerRadius={80}
                  fill="#8884d8"
                  dataKey="count"
                  label={({ name, percent }) => `${name}: ${(percent * 100).toFixed(0)}%`}
                >
                  {data.inventory.map((entry, index) => (
                    <Cell key={`cell-${entry.category}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
              </RechartsPieChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Additional Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
        <div className="bg-white dark:bg-gray-800 rounded-xl shadow-md p-6 border border-gray-200 dark:border-gray-700 lg:col-span-2">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4 flex items-center">
            <ShoppingCart className="mr-2 h-5 w-5 text-blue-500" />
            Top Selling Products
          </h2>
          {data.topProducts.length === 0 ? emptyChart(`No products sold in the ${rangeLabel}`) : (
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={data.topProducts}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.1} />
                <XAxis dataKey="name" />
                <YAxis yAxisId="left" orientation="left" />
                <YAxis yAxisId="right" orientation="right" />
                <Tooltip />
                <Legend />
                <Bar yAxisId="left" dataKey="sold" fill="#3b82f6" name="Units Sold" />
                <Bar yAxisId="right" dataKey="revenue" fill="#10b981" name={`Revenue (${sym})`} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="bg-white dark:bg-gray-800 rounded-xl shadow-md p-6 border border-gray-200 dark:border-gray-700">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4 flex items-center">
            <Users className="mr-2 h-5 w-5 text-green-500" />
            Customer Growth
          </h2>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={data.customers}>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.1} />
              <XAxis dataKey="month" />
              <YAxis allowDecimals={false} />
              <Tooltip />
              <Legend />
              <Bar dataKey="new" fill="#8b5cf6" name="New Customers" />
              <Bar dataKey="returning" fill="#ec4899" name="Returning Customers" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Data Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-gray-800 rounded-xl shadow-md p-6 border border-gray-200 dark:border-gray-700">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4 flex items-center">
            <Activity className="mr-2 h-5 w-5 text-blue-500" />
            Recent Sales
          </h2>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
              <thead>
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Order ID</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Customer</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Amount</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                {data.recentSales.length === 0 && (
                  <tr><td colSpan={4} className="px-4 py-3 text-sm text-gray-500 dark:text-gray-400">No sales yet</td></tr>
                )}
                {data.recentSales.map((sale) => (
                  <tr key={sale.id}>
                    <td className="px-4 py-3 text-sm text-gray-900 dark:text-white">#{sale.id}</td>
                    <td className="px-4 py-3 text-sm text-gray-900 dark:text-white">{sale.customerName || sale.customer?.name || 'Walk-in Customer'}</td>
                    <td className="px-4 py-3 text-sm text-gray-900 dark:text-white">{fmt(sale.total)}</td>
                    <td className="px-4 py-3 text-sm">
                      <span className="px-2 inline-flex text-xs leading-5 font-semibold rounded-full bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300 capitalize">
                        {sale.status || 'completed'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white dark:bg-gray-800 rounded-xl shadow-md p-6 border border-gray-200 dark:border-gray-700">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4 flex items-center">
            <AlertTriangle className="mr-2 h-5 w-5 text-red-500" />
            Low Stock Items
          </h2>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
              <thead>
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Product</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Stock</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Category</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                {data.lowStock.length === 0 && (
                  <tr><td colSpan={4} className="px-4 py-3 text-sm text-gray-500 dark:text-gray-400">All products are sufficiently stocked</td></tr>
                )}
                {data.lowStock.slice(0, 5).map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 text-sm text-gray-900 dark:text-white">{p.name}</td>
                    <td className="px-4 py-3 text-sm text-gray-900 dark:text-white">{p.stock}</td>
                    <td className="px-4 py-3 text-sm text-gray-900 dark:text-white">{p.category || '—'}</td>
                    <td className="px-4 py-3 text-sm">
                      <span className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${
                        Number(p.stock) === 0
                          ? 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300'
                          : 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300'
                      }`}>
                        {Number(p.stock) === 0 ? 'Out of Stock' : 'Low Stock'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};

export default MasterData;
