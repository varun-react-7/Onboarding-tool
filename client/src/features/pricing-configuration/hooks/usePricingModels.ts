import { useState, useEffect, useCallback } from 'react';
import { pricingApi } from '../api/api';
import type { PricingModel } from '../types/types';

export const usePricingModels = () => {
  const [models, setModels] = useState<PricingModel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchModels = useCallback(async () => {
    try {
      setLoading(true);
      const data = await pricingApi.getPricingModels();
      setModels(data);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchModels(); }, [fetchModels]);

  const createModel = async (data: Partial<PricingModel>) => {
    const created = await pricingApi.createPricingModel(data);
    setModels(prev => [...prev, created]);
    return created;
  };

  const updateModel = async (id: string, data: Partial<PricingModel>) => {
    const updated = await pricingApi.updatePricingModel(id, data);
    setModels(prev => prev.map(m => m.id === id ? updated : m));
    return updated;
  };

  const setDefault = async (id: string) => {
    const updated = await pricingApi.setDefaultPricingModel(id);
    setModels(prev => prev.map(m => ({ ...m, is_default: m.id === id })));
    return updated;
  };

  const deleteModel = async (id: string) => {
    await pricingApi.deletePricingModel(id);
    setModels(prev => prev.filter(m => m.id !== id));
  };

  return { models, loading, error, fetchModels, createModel, updateModel, setDefault, deleteModel };
};
