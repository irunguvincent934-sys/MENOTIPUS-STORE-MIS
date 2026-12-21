import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { api } from '../lib/api';
import { useLiveRefresh } from '../hooks/useLive';

const AppSettingsContext = createContext();

export const useAppSettings = () => {
  const context = useContext(AppSettingsContext);
  if (!context) {
    throw new Error('useAppSettings must be used within AppSettingsProvider');
  }
  return context;
};

const DEFAULT_SETTINGS = {
  currency: 'USD',
  receiptFooter: 'Thank you for shopping with us!',
  autoBackup: true,
  sessionTimeout: '30',
  twoFactorAuth: false,
  lowStockAlerts: true,
  salesReports: false,
  systemUpdates: true,
  purchaseOrderUpdates: true,
  darkMode: false
};

// Preferences that belong to this browser only and are never sent to the backend
const LOCAL_ONLY_KEYS = ['darkMode'];

const readCache = () => {
  try {
    return JSON.parse(localStorage.getItem('appSettings') || '{}');
  } catch {
    return {};
  }
};

const applyDarkMode = (enabled) => {
  document.documentElement.classList.toggle('dark', !!enabled);
};

export const AppSettingsProvider = ({ children }) => {
  const [settings, setSettings] = useState(() => ({ ...DEFAULT_SETTINGS, ...readCache() }));
  const lastServerJson = useRef(null);

  useEffect(() => {
    if (settings.darkMode) applyDarkMode(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load the shared business settings from the backend (db.json -> businessSettings)
  const fetchSettings = useCallback(async () => {
    try {
      const server = await api.get('/businessSettings');
      const serialized = JSON.stringify(server);
      if (serialized === lastServerJson.current) return;
      lastServerJson.current = serialized;
      setSettings(prev => {
        const local = Object.fromEntries(LOCAL_ONLY_KEYS.filter(k => k in prev).map(k => [k, prev[k]]));
        const merged = { ...DEFAULT_SETTINGS, ...server, ...local };
        localStorage.setItem('appSettings', JSON.stringify(merged));
        return merged;
      });
    } catch (e) {
      console.error('Failed to load business settings, using cached values', e);
    }
  }, []);

  useEffect(() => { fetchSettings(); }, [fetchSettings]);
  useLiveRefresh('businessSettings', fetchSettings);

  const updateSettings = async (newSettings) => {
    const updated = { ...settings, ...newSettings };
    setSettings(updated);
    localStorage.setItem('appSettings', JSON.stringify(updated));
    applyDarkMode(updated.darkMode);

    const shared = Object.fromEntries(
      Object.entries(newSettings).filter(([k]) => !LOCAL_ONLY_KEYS.includes(k))
    );
    if (Object.keys(shared).length > 0) {
      // Throws on failure so callers (e.g. the Settings page) can show an error
      await api.patch('/businessSettings', shared);
    }
    return updated;
  };

  return (
    <AppSettingsContext.Provider value={{ settings, updateSettings, refreshSettings: fetchSettings }}>
      {children}
    </AppSettingsContext.Provider>
  );
};
