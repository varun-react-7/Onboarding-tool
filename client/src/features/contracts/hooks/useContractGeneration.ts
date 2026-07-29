import { useState, useCallback } from 'react';
import { api } from '../../../lib/api';
import type { Contract } from '../../../types';

interface WizardConfig {
  effective_date: string;
  pricing_model_id?: string;
  signatory_agency_name?: string;
  signatory_agency_title?: string;
  signatory_client_name?: string;
  signatory_client_title?: string;
  included_clause_ids?: string[];
  custom_variables?: Record<string, any>;
  additional_terms?: string;
  generate_signature?: boolean;
}

interface GenerateRequest {
  project_id: string;
  client_id: string;
  contract_config: WizardConfig;
}

export const useContractGeneration = (projectId?: string) => {
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchContracts = useCallback(async () => {
    if (!projectId) return;
    try {
      setLoading(true);
      const data = await api.get<Contract[]>(`/contracts/?project_id=${projectId}`);
      setContracts(data);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  /** Generate without letterhead — standard JSON POST */
  const generate = useCallback(async (request: GenerateRequest): Promise<Contract> => {
    setGenerating(true);
    setError(null);
    try {
      const res = await api.post<{ status: string; data: Contract }>('/contracts/generate', request);
      return res.data;
    } catch (err: any) {
      setError(err.message);
      throw err;
    } finally {
      setGenerating(false);
    }
  }, []);

  /**
   * Generate with a client letterhead.
   * Sends a multipart/form-data request so the file can be included alongside
   * the JSON contract config.
   */
  const generateWithLetterhead = useCallback(
    async (request: GenerateRequest, letterheadFile: File): Promise<Contract> => {
      setGenerating(true);
      setError(null);
      try {
        const formData = new FormData();
        formData.append('contract_data', JSON.stringify(request));
        formData.append('letterhead', letterheadFile, letterheadFile.name);

        // Use fetch directly for multipart (api helper may not handle FormData)
        const baseUrl = import.meta.env.VITE_API_BASE_URL ?? '';
        // Auth store persists session as JSON under 'onboarding_session'
        let token = '';
        try {
          const raw = localStorage.getItem('onboarding_session');
          if (raw) token = JSON.parse(raw)?.access_token ?? '';
        } catch {}
        const response = await fetch(`${baseUrl}/contracts/generate-with-letterhead`, {
          method: 'POST',
          headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: formData,
        });

        if (!response.ok) {
          let detail = `Request failed (${response.status})`;
          try {
            const errJson = await response.json();
            detail = errJson.detail ?? detail;
          } catch {}
          throw new Error(detail);
        }

        const res: { status: string; data: Contract } = await response.json();
        return res.data;
      } catch (err: any) {
        setError(err.message);
        throw err;
      } finally {
        setGenerating(false);
      }
    },
    []
  );

  const updateStatus = useCallback(async (contractId: string, status: string) => {
    const updated = await api.patch<Contract>(`/contracts/${contractId}/status`, { status });
    setContracts(prev => prev.map(c => c.id === contractId ? updated : c));
    return updated;
  }, []);

  const deleteContract = useCallback(async (contractId: string) => {
    await api.delete(`/contracts/${contractId}`);
    setContracts(prev => prev.filter(c => c.id !== contractId));
  }, []);

  const getDownloadUrl = (contractId: string, fmt: 'docx' | 'pdf') =>
    `${import.meta.env.VITE_API_BASE_URL}/contracts/${contractId}/download?fmt=${fmt}`;

  return {
    contracts,
    loading,
    generating,
    error,
    fetchContracts,
    generate,
    generateWithLetterhead,
    updateStatus,
    deleteContract,
    getDownloadUrl,
  };
};
