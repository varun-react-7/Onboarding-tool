import React, { useEffect } from 'react';
import { 
  FileText, 
  Trash2, 
  Loader2, 
  Calendar, 
  User, 
  FileSignature, 
  AlertCircle
} from 'lucide-react';
import { useContractGeneration } from '../hooks/useContractGeneration';
import { ContractStatusBadge } from './ContractStatusBadge';
import { ContractDownload } from './ContractDownload';
import { useModal } from '../../../components/ui/Modal';
import { PermissionGate } from '../../../components/auth/PermissionGate';
import { Dropdown } from '../../../components/ui/Dropdown';

interface ContractListProps {
  projectId: string;
  refreshKey?: number;
  isVisible?: boolean;
}

export const ContractList: React.FC<ContractListProps> = ({ projectId, refreshKey = 0, isVisible = true }) => {
  const { 
    contracts, 
    loading, 
    error, 
    fetchContracts, 
    updateStatus, 
    deleteContract 
  } = useContractGeneration(projectId);

  const { confirm, alert } = useModal();

  useEffect(() => {
    if (isVisible) {
      fetchContracts();
    }
  }, [fetchContracts, refreshKey, isVisible]);

  const handleDelete = (id: string, ref: string) => {
    confirm({
      title: 'Delete Contract',
      message: `Are you sure you want to delete contract "${ref}"? This is permanent.`,
      variant: 'danger',
      onConfirm: async () => {
        try {
          await deleteContract(id);
          alert({ title: 'Deleted', message: 'Contract document deleted.', variant: 'success' });
        } catch (err: any) {
          alert({ title: 'Error', message: err.message || 'Failed to delete contract.', variant: 'error' });
        }
      }
    });
  };

  const handleStatusChange = async (id: string, newStatus: string) => {
    try {
      await updateStatus(id, newStatus);
      alert({ title: 'Status Updated', message: `Contract status updated to ${newStatus.toUpperCase()}`, variant: 'success' });
    } catch (err: any) {
      alert({ title: 'Error', message: err.message || 'Failed to update contract status.', variant: 'error' });
    }
  };

  if (loading && contracts.length === 0) {
    return (
      <div className="flex justify-center p-10">
        <Loader2 className="animate-spin text-primary" size={32} />
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-5 text-center text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-2xl flex items-center gap-2.5 justify-center">
        <AlertCircle size={18} />
        <span>Failed to load contracts: {error}</span>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 animate-fade-in">
      {contracts.length === 0 ? (
        <div className="glass glass-panel text-center py-12 px-6 rounded-3xl">
          <FileText size={40} className="mx-auto block text-slate-600 mb-4 opacity-30" />
          <h4 className="text-slate-300 m-0 mb-1">No Contracts Generated Yet</h4>
          <p className="text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">
            Click the "Generate Contract" wizard to compile and package your first legal document for this project onboarding flow.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5">
          {contracts.map(contract => {
            const clientSnapshot  = typeof contract.client_snapshot  === 'string'
              ? JSON.parse(contract.client_snapshot)
              : (contract.client_snapshot  || {});
            const clientName = clientSnapshot.name || 'Unnamed Client';
            const companySnapshot = typeof contract.company_snapshot === 'string'
              ? JSON.parse(contract.company_snapshot)
              : (contract.company_snapshot || {});
            const agencyName = companySnapshot.contract_company_name || 'Our Company';

            return (
              <div 
                key={contract.id} 
                className="glass p-6 rounded-2xl border border-white/[0.05] hover:bg-white/[0.02] transition-all flex flex-col md:flex-row md:items-center justify-between gap-6"
              >
                {/* Left details */}
                <div className="flex items-start gap-4 min-w-0 flex-1">
                  <div className="w-12 h-12 bg-primary/10 rounded-xl flex items-center justify-center text-primary shrink-0 mt-0.5">
                    <FileText size={22} />
                  </div>
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex items-center gap-3 flex-wrap">
                      <span className="font-extrabold text-sm text-slate-200 truncate">{contract.contract_reference}</span>
                      <ContractStatusBadge status={contract.status} />
                    </div>
                    
                    <div className="flex items-center gap-4 text-[10px] text-slate-500 flex-wrap">
                      <span className="flex items-center gap-1"><Calendar size={12} /> {new Date(contract.created_at).toLocaleDateString()}</span>
                      <span className="flex items-center gap-1"><User size={12} /> Agency: {agencyName}</span>
                      <span className="flex items-center gap-1"><FileSignature size={12} /> Client: {clientName}</span>
                    </div>
                  </div>
                </div>

                {/* Right controls / actions */}
                <div className="flex items-center gap-3 flex-wrap shrink-0 justify-end">
                  {/* Status update dropdown */}
                  <Dropdown
                    value={contract.status}
                    onChange={(newStatus) => handleStatusChange(contract.id, newStatus)}
                    options={[
                      { value: 'draft',        label: 'Draft' },
                      { value: 'sent',         label: 'Sent' },
                      { value: 'under_review', label: 'Under Review' },
                      { value: 'signed',       label: 'Signed' },
                      { value: 'cancelled',    label: 'Cancelled' },
                    ]}
                    className="min-w-[150px] max-w-[175px] text-xs"
                  />

                  <ContractDownload 
                    contractId={contract.id} 
                    contractRef={contract.contract_reference} 
                    format="docx" 
                    label="DOCX" 
                  />
                  
                  <ContractDownload 
                    contractId={contract.id} 
                    contractRef={contract.contract_reference} 
                    format="pdf" 
                    label="PDF" 
                  />

                  <PermissionGate permission="contracts.manage">
                    <button 
                      onClick={() => handleDelete(contract.id, contract.contract_reference)}
                      className="p-2.5 bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/10 rounded-xl transition-all cursor-pointer active:scale-95 shrink-0"
                      title="Delete Contract"
                    >
                      <Trash2 size={15} />
                    </button>
                  </PermissionGate>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
