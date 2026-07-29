import { useState, useEffect, useCallback } from 'react';
import { api } from '../../../lib/api';
import type { ContractClause } from '../../../types';

export const useContractClauses = (category?: string) => {
  const [clauses, setClauses] = useState<ContractClause[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchClauses = useCallback(async () => {
    try {
      setLoading(true);
      const params = category ? `?category=${category}` : '';
      const data = await api.get<ContractClause[]>(`/contracts/clauses${params}`);
      setClauses(data);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [category]);

  useEffect(() => { fetchClauses(); }, [fetchClauses]);

  const createClause = async (data: Partial<ContractClause>) => {
    const created = await api.post<ContractClause>('/contracts/clauses', data);
    setClauses(prev => [...prev, created]);
    return created;
  };

  const updateClause = async (id: string, data: Partial<ContractClause>) => {
    const updated = await api.patch<ContractClause>(`/contracts/clauses/${id}`, data);
    setClauses(prev => prev.map(c => c.id === id ? updated : c));
    return updated;
  };

  const deleteClause = async (id: string) => {
    await api.delete(`/contracts/clauses/${id}`);
    setClauses(prev => prev.filter(c => c.id !== id));
  };

  return { clauses, loading, error, fetchClauses, createClause, updateClause, deleteClause };
};
