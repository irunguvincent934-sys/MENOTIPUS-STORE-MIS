import React, { createContext, useContext, useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { apiFetch } from '../lib/api';
import { useLiveRefresh, useStableSetter } from '../hooks/useLive';
import { useAuth } from './AuthContext';

const InventoryContext = createContext();

export const useInventory = () => {
  const context = useContext(InventoryContext);
  if (!context) {
    throw new Error('useInventory must be used within an InventoryProvider');
  }
  return context;
};

// Demo products template for new stores
const DEMO_PRODUCTS = [
  {
    name: "Demo Product 1",
    category: "General",
    sku: "DEMO-001",
    barcode: "DEMO001",
    costPrice: 10,
    sellingPrice: 15,
    stock: 100,
    minStock: 10,
    supplierId: null,
    description: "Demo product for new store",
    baseUnit: "piece",
    sellUnits: ["piece"],
    conversionFactors: { "piece": 1 },
    status: "active"
  },
  {
    name: "Demo Product 2",
    category: "General",
    sku: "DEMO-002",
    barcode: "DEMO002",
    costPrice: 20,
    sellingPrice: 30,
    stock: 50,
    minStock: 5,
    supplierId: null,
    description: "Demo product for new store",
    baseUnit: "piece",
    sellUnits: ["piece"],
    conversionFactors: { "piece": 1 },
    status: "active"
  }
];

export const InventoryProvider = ({ children }) => {
  const { user } = useAuth();
  const [allProducts, setAllProducts] = useState([]); // Single source of truth: every product from the API
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedStoreId, setSelectedStoreId] = useState(null);
  const setAllProductsStable = useStableSetter(setAllProducts);
  const setSuppliersStable = useStableSetter(setSuppliers);
  const initializingStores = useRef(new Set());

  // Products visible in the current context (selected store + role restrictions)
  const products = useMemo(() => {
    let list = allProducts;
    if (selectedStoreId) {
      // Products that belong to this store OR have no storeId (global products)
      list = list.filter(p => p.storeId === selectedStoreId || !p.storeId);
    }
    if (user?.role === 'owner' && user?.stores?.length > 0) {
      list = list.filter(p => !p.storeId || user.stores.includes(p.storeId));
    }
    return list;
  }, [allProducts, selectedStoreId, user]);

  const fetchProducts = useCallback(async () => {
    try {
      const response = await apiFetch('/products');
      const data = await response.json();
      setAllProductsStable(ensureUniqueIds(data));
    } catch (error) {
      console.error('Failed to fetch products:', error);
    } finally {
      setLoading(false);
    }
  }, [setAllProductsStable]);

  const fetchSuppliers = useCallback(async () => {
    try {
      const response = await apiFetch('/suppliers');
      setSuppliersStable(await response.json());
    } catch (error) {
      console.error('Failed to fetch suppliers:', error);
    }
  }, [setSuppliersStable]);

  useEffect(() => {
    fetchProducts();
    fetchSuppliers();
  }, [fetchProducts, fetchSuppliers]);

  useLiveRefresh('products', fetchProducts);
  useLiveRefresh('suppliers', fetchSuppliers);

  // If the user's own store has no products yet, seed it with demo products (once)
  useEffect(() => {
    if (loading || !selectedStoreId || products.length > 0) return;
    if (!user?.stores?.includes(selectedStoreId)) return;
    if (initializingStores.current.has(selectedStoreId)) return;
    initializingStores.current.add(selectedStoreId);
    initializeStoreWithDemoProducts(selectedStoreId);
  }, [loading, selectedStoreId, products.length, user]);

  const initializeStoreWithDemoProducts = async (storeId) => {
    try {
      const createdProducts = [];
      for (const demoProduct of DEMO_PRODUCTS) {
        const response = await apiFetch('/products', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            ...demoProduct,
            storeId: storeId,
            createdAt: new Date().toISOString().split('T')[0],
            currencyAtCreation: 'USD'
          }),
        });
        
        if (response.ok) {
          const newProduct = await response.json();
          createdProducts.push(newProduct);
        }
      }
      
      if (createdProducts.length > 0) {
        setAllProducts(prev => [...prev, ...createdProducts]);
        console.log(`Initialized store ${storeId} with ${createdProducts.length} demo products`);
      }
    } catch (error) {
      console.error('Failed to initialize store with demo products:', error);
    }
  };

  const ensureUniqueIds = (products) => {
    if (!products || products.length === 0) return [];
    
    const seenIds = new Set();
    const uniqueProducts = [];
    const duplicatesFound = [];
    
    products.forEach(product => {
      let uniqueId = product.id;
      let counter = 1;
      
      while (seenIds.has(uniqueId)) {
        uniqueId = `${product.id}_${counter}`;
        counter++;
        duplicatesFound.push(product.id);
      }
      
      seenIds.add(uniqueId);
      
      if (uniqueId !== product.id) {
        console.warn(`Duplicate product ID found: ${product.id}. Assigned new ID: ${uniqueId}`);
        uniqueProducts.push({
          ...product,
          id: uniqueId
        });
      } else {
        uniqueProducts.push(product);
      }
    });
    
    if (duplicatesFound.length > 0) {
      console.warn(`Found ${duplicatesFound.length} duplicate product IDs:`, [...new Set(duplicatesFound)]);
    }
    
    return uniqueProducts;
  };

  const addProduct = async (product) => {
    try {
      // Get current currency from settings
      const settingsResponse = await apiFetch('/businessSettings');
      let currency = 'USD';
      if (settingsResponse.ok) {
        const settings = await settingsResponse.json();
        currency = settings.currency || 'USD';
      }

      const productWithStore = {
        ...product,
        storeId: product.storeId || selectedStoreId, // Always associate with current store
        status: 'active',
        createdAt: new Date().toISOString().split('T')[0],
        currencyAtCreation: currency
      };

      const response = await apiFetch('/products', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(productWithStore),
      });

      if (response.ok) {
        const newProduct = await response.json();
        setAllProducts(prev => [...prev, newProduct]);
        return { success: true, product: newProduct };
      } else {
        return { success: false, message: 'Failed to add product' };
      }
    } catch (error) {
      console.error('Add product error:', error);
      return { success: false, message: 'Network error' };
    }
  };

  const bulkAddProducts = async (productsArray) => {
    const results = [];
    for (const product of productsArray) {
      const result = await addProduct(product);
      results.push({
        product: product.name,
        success: result.success,
        message: result.message
      });
    }
    return results;
  };

  const updateProduct = async (id, updates) => {
    try {
      const response = await apiFetch(`/products/${id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(updates),
      });

      if (response.ok) {
        const updatedProduct = await response.json();
        setAllProducts(prev => prev.map(product => (product.id === id ? updatedProduct : product)));
        return { success: true, product: updatedProduct };
      } else {
        return { success: false, message: 'Failed to update product' };
      }
    } catch (error) {
      return { success: false, message: 'Network error' };
    }
  };

  const deleteProduct = async (id) => {
    try {
      const response = await apiFetch(`/products/${id}`, {
        method: 'DELETE',
      });

      if (response.ok) {
        setAllProducts(prev => prev.filter(product => product.id !== id));
        return { success: true };
      } else {
        return { success: false, message: 'Failed to delete product' };
      }
    } catch (error) {
      return { success: false, message: 'Network error' };
    }
  };

  const updateStock = async (id, newStock) => {
    setAllProducts(prev => prev.map(product => (product.id === id ? { ...product, stock: newStock } : product)));
    return await updateProduct(id, { stock: newStock });
  };

  const getLowStockProducts = () => {
    return products.filter(product => product.stock <= product.minStock && product.stock > 0);
  };

  const getOutOfStockProducts = () => {
    return products.filter(product => product.stock === 0);
  };

  const getSupplierName = (supplierId) => {
    const supplier = suppliers.find(s => s.id === supplierId);
    return supplier ? supplier.name : 'Unknown Supplier';
  };

  const getProductsByDate = (date) => {
    return products.filter(product => product.createdAt === date);
  };

  const setSelectedStore = useCallback((storeId) => {
    setSelectedStoreId(storeId || null);
  }, []);

  const getAllProductsCrossStore = () => {
    return allProducts;
  };

  const getLowStockProductsCrossStore = () => {
    return allProducts.filter(product => product.stock <= product.minStock && product.stock > 0);
  };

  const getOutOfStockProductsCrossStore = () => {
    return allProducts.filter(product => product.stock === 0);
  };

  return (
    <InventoryContext.Provider value={{
      products,
      allProducts,
      suppliers,
      loading,
      selectedStoreId,
      setSelectedStore,
      addProduct,
      bulkAddProducts,
      updateProduct,
      deleteProduct,
      updateStock,
      getLowStockProducts,
      getOutOfStockProducts,
      getLowStockProductsCrossStore,
      getOutOfStockProductsCrossStore,
      getAllProductsCrossStore,
      getSupplierName,
      getProductsByDate,
      fetchProducts
    }}>
      {children}
    </InventoryContext.Provider>
  );
};