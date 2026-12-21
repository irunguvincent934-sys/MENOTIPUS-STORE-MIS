import React, { useState, useEffect } from 'react';
import { 
  Building2, 
  Users, 
  ShoppingCart, 
  Package, 
  DollarSign, 
  BarChart3, 
  TrendingUp, 
  Eye,
  Store,
  Plus,
  Activity
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useStores } from '../contexts/StoresContext';
import { useInventory } from '../contexts/InventoryContext';
import { useSales } from '../contexts/SalesContext';
import { useCustomers } from '../contexts/CustomerContext';
import { useAppSettings } from '../contexts/AppSettingsContext';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import TrialCountdown from './TrialCountdown';

const CompanyDashboard = ({ onSelectStore, onNavigate }) => {
  const { user } = useAuth();
  const { stores } = useStores();
  const { allProducts } = useInventory();
  const { allSales } = useSales();
  const { customers } = useCustomers();
  const { settings } = useAppSettings();
  const sym = { USD: '$', EUR: '€', GBP: '£', CAD: 'C$', KES: 'KSh', TZS: 'TSh', UGX: 'USh' }[settings?.currency] || '$';
  const fmt = (n) => `${sym}${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

  // Filter stores that belong to this user's company
  // systems_admin and admin see ALL stores (god's view)
  const userStores = ['systems_admin', 'admin', 'engineer'].includes(user?.role)
    ? stores // Show all stores
    : stores.filter(store =>
        user && (store.createdBy === user.id || (user.stores && user.stores.includes(store.id)))
      );

  // Live company-wide statistics from the backend data
  const thisMonth = new Date().toISOString().slice(0, 7);
  const completedSales = allSales.filter(s => s.status !== 'refunded' && s.status !== 'voided');
  const monthSales = completedSales.filter(s => (s.date || '').startsWith(thisMonth));
  const companyStats = {
    totalRevenue: completedSales.reduce((sum, s) => sum + (Number(s.total) || 0), 0),
    totalOrders: completedSales.length,
    totalProducts: allProducts.length,
    totalCustomers: customers.length,
    storesCount: userStores.length
  };

  const stats = [
    { title: 'Total Revenue', value: fmt(companyStats.totalRevenue), change: `${fmt(monthSales.reduce((s, x) => s + (Number(x.total) || 0), 0))} this month`, icon: DollarSign, color: 'text-green-500' },
    { title: 'Total Orders', value: companyStats.totalOrders.toLocaleString(), change: `${monthSales.length} this month`, icon: ShoppingCart, color: 'text-blue-500' },
    { title: 'Total Products', value: companyStats.totalProducts.toLocaleString(), change: `${allProducts.filter(p => p.stock <= p.minStock).length} low / out of stock`, icon: Package, color: 'text-purple-500' },
    { title: 'Total Customers', value: companyStats.totalCustomers.toLocaleString(), change: `${customers.filter(c => (c.createdAt || '').startsWith(thisMonth)).length} new this month`, icon: Users, color: 'text-yellow-500' },
    { title: 'Stores', value: companyStats.storesCount, change: `${stores.length} in total`, icon: Store, color: 'text-indigo-500' }
  ];

  // Revenue for the last 6 months
  const chartData = Array.from({ length: 6 }, (_, i) => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - (5 - i));
    const key = d.toISOString().slice(0, 7);
    const monthly = completedSales.filter(s => (s.date || '').startsWith(key));
    return {
      month: d.toLocaleString(undefined, { month: 'short', year: '2-digit' }),
      revenue: Math.round(monthly.reduce((s, x) => s + (Number(x.total) || 0), 0) * 100) / 100,
      orders: monthly.length
    };
  });

  return (
    <div className="p-6">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-900 dark:text-white flex items-center">
          <Building2 className="mr-3 h-8 w-8 text-blue-600" />
          Company Dashboard
        </h1>
        <p className="text-gray-600 dark:text-gray-400 mt-2">
          Welcome back, {user?.name || 'User'}. Here's an overview of your company.
        </p>
      </div>
      
      {/* Trial Countdown for non-demo users */}
      <TrialCountdown user={user} />

      {/* Company Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-6 mb-8">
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

      {/* Company Stores Section */}
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-md p-6 mb-8 border border-gray-200 dark:border-gray-700">
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-xl font-semibold text-gray-900 dark:text-white flex items-center">
            <Store className="mr-2 h-5 w-5 text-indigo-600" />
            Your Stores
          </h2>
          <button onClick={() => onNavigate?.('stores')} className="flex items-center bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg transition">
            <Plus className="mr-2 h-5 w-5" />
            Add Store
          </button>
        </div>

        {userStores.length === 0 ? (
          <div className="text-center py-12">
            <Store className="h-16 w-16 mx-auto text-gray-300 dark:text-gray-600 mb-4" />
            <h3 className="text-lg font-medium text-gray-900 dark:text-white mb-2">No stores yet</h3>
            <p className="text-gray-500 dark:text-gray-400 mb-4">
              You don't have any stores set up. Create your first store to get started.
            </p>
            <button onClick={() => onNavigate?.('stores')} className="inline-flex items-center bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg transition">
              <Plus className="mr-2 h-5 w-5" />
              Create Store
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {userStores.map(store => (
              <div key={store.id} className="border border-gray-200 dark:border-gray-700 rounded-lg p-6 hover:shadow-md transition-shadow">
                <div className="flex justify-between items-start mb-4">
                  <h3 className="text-lg font-semibold text-gray-900 dark:text-white">{store.name}</h3>
                  <span className="px-2 py-1 text-xs rounded-full bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300">
                    Active
                  </span>
                </div>
                <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">{store.address}</p>
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500 dark:text-gray-400">Manager: {store.manager}</span>
                  <span className="text-gray-500 dark:text-gray-400">Type: {store.storeType}</span>
                </div>
                <button
                  onClick={() => onSelectStore(store)}
                  className="mt-4 w-full py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition flex items-center justify-center"
                >
                  <Eye className="mr-2 h-4 w-4" />
                  Enter Store
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Company Performance Chart */}
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-md p-6 border border-gray-200 dark:border-gray-700">
        <h2 className="text-xl font-semibold text-gray-900 dark:text-white mb-4 flex items-center">
          <BarChart3 className="mr-2 h-5 w-5 text-green-600" />
          Company Performance
        </h2>
        {completedSales.length === 0 ? (
          <div className="h-80 flex items-center justify-center bg-gray-50 dark:bg-gray-700/50 rounded-lg">
            <div className="text-center">
              <Activity className="h-12 w-12 mx-auto text-gray-400 dark:text-gray-500 mb-2" />
              <p className="text-gray-500 dark:text-gray-400">No sales recorded yet</p>
            </div>
          </div>
        ) : (
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="month" />
                <YAxis />
                <Tooltip formatter={(value, name) => (name === 'Revenue' ? fmt(value) : value)} />
                <Bar dataKey="revenue" name="Revenue" fill="#2563eb" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
};

export default CompanyDashboard;