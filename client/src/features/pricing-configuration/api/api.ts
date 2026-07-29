import { api } from '../../../lib/api';
import type { PricingModel } from '../types/types';

export const pricingApi = {
  getPricingModels: () =>
    api.get<PricingModel[]>('/contracts/pricing'),

  createPricingModel: (data: Partial<PricingModel>) =>
    api.post<PricingModel>('/contracts/pricing', data),

  updatePricingModel: (id: string, data: Partial<PricingModel>) =>
    api.patch<PricingModel>(`/contracts/pricing/${id}`, data),

  setDefaultPricingModel: (id: string) =>
    api.patch<PricingModel>(`/contracts/pricing/${id}/set-default`),

  deletePricingModel: (id: string) =>
    api.delete<void>(`/contracts/pricing/${id}`)
};
