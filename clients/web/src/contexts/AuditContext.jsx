import React, { createContext, useContext, useCallback, useEffect } from 'react';
import { useAuth } from './AuthContext';
import { API_URL, notifyDataChange, setAuditActor } from '../lib/api';

const AuditContext = createContext();

export const useAudit = () => {
  const context = useContext(AuditContext);
  if (!context) throw new Error('useAudit must be used within AuditProvider');
  return context;
};

export const AuditProvider = ({ children }) => {
  const { user } = useAuth();

  // Every write made through apiFetch is audited automatically; tell it who is acting.
  useEffect(() => { setAuditActor(user); }, [user]);

  // Manual entries for events that are not API writes (e.g. LOGIN)
  const logAction = useCallback(async ({ action, resource, resourceId, oldValue, newValue }) => {
    try {
      await fetch(`${API_URL}/auditLog`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: user?.id,
          userName: user?.name || user?.username || 'Unknown',
          action,
          resource,
          resourceId,
          oldValue: oldValue ? JSON.stringify(oldValue) : null,
          newValue: newValue ? JSON.stringify(newValue) : null,
          timestamp: new Date().toISOString()
        })
      });
      notifyDataChange('auditLog');
    } catch (e) {
      // Audit log failures should not break the app
    }
  }, [user]);

  return (
    <AuditContext.Provider value={{ logAction }}>
      {children}
    </AuditContext.Provider>
  );
};
