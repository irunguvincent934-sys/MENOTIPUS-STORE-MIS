import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { apiFetch } from '../lib/api';
import { useLiveRefresh, useStableSetter } from '../hooks/useLive';

const SupportTicketsContext = createContext();

export const useSupportTickets = () => {
  return useContext(SupportTicketsContext);
};

export const SupportTicketsProvider = ({ children }) => {
  const [supportTickets, setSupportTickets] = useState([]);
  const setTicketsStable = useStableSetter(setSupportTickets);

  const fetchSupportTickets = useCallback(async () => {
    try {
      const res = await apiFetch('/supportTickets');
      if (res.ok) setTicketsStable(await res.json());
    } catch (err) {
      console.error('Failed to fetch support tickets', err);
    }
  }, [setTicketsStable]);

  useEffect(() => { fetchSupportTickets(); }, [fetchSupportTickets]);
  useLiveRefresh('supportTickets', fetchSupportTickets);

  return (
    <SupportTicketsContext.Provider value={{ supportTickets, refreshSupportTickets: fetchSupportTickets }}>
      {children}
    </SupportTicketsContext.Provider>
  );
};
