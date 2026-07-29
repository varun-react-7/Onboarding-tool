import { useState, useEffect, useCallback } from 'react';
import { api } from '../../../lib/api';
import type { CompanyConfig } from '../../../types';

export const useContractConfig = () => {
  const [config, setConfig] = useState<CompanyConfig>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchConfig = useCallback(async () => {
    try {
      setLoading(true);
      const data = await api.get<CompanyConfig>('/contracts/config');
      setConfig(data);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchConfig(); }, [fetchConfig]);

  const updateConfig = useCallback(async (updates: Partial<CompanyConfig>) => {
    setSaving(true);
    try {
      const data = await api.patch<CompanyConfig>('/contracts/config', updates);
      setConfig(data);
      return data;
    } catch (err: any) {
      setError(err.message);
      throw err;
    } finally {
      setSaving(false);
    }
  }, []);

  const generateSignature = useCallback(async (): Promise<string> => {
    const res = await api.post<{ signature_base64: string }>('/contracts/config/generate-signature');
    return res.signature_base64;
  }, []);

  const getSignaturePreview = useCallback(async (): Promise<string | null> => {
    const res = await api.get<{ signature_base64: string | null }>('/contracts/config/signature-preview');
    return res.signature_base64;
  }, []);

  const getLogoPreview = useCallback(async (bustCache = false): Promise<string | null> => {
    const url = bustCache
      ? `/contracts/config/logo-preview?t=${Date.now()}`
      : '/contracts/config/logo-preview';
    const res = await api.get<{ logo_base64: string | null }>(url);
    return res.logo_base64;
  }, []);

  return { 
    config, 
    loading, 
    saving, 
    error, 
    updateConfig, 
    fetchConfig, 
    generateSignature, 
    getSignaturePreview,
    getLogoPreview
  };
};
