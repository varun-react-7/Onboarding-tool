import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Users, Trash2, Plus, ExternalLink, Loader2, Calendar, Edit2, Mail, Phone } from 'lucide-react';
import { PermissionGate } from '../../../components/auth/PermissionGate';
import { useModal } from '../../../components/ui/Modal';
import { clientsApi } from '../api/api';
import type { Client } from '../types/types';
import { PageHeader } from '../../../components/layout/PageHeader';
import { ClientEditModal } from './ClientEditModal';

export const ClientsListView = () => {
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const { alert, confirm, openModal, closeModal } = useModal();

  const fetchClients = async () => {
    try {
      const data = await clientsApi.getClients();
      setClients(data);
    } catch (error: any) {
      console.error("Failed to fetch clients", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchClients();
  }, []);

  const deleteClient = async (id: string, name: string) => {
    confirm({
      title: 'Delete Client',
      message: `Are you sure you want to delete client "${name}"? This will remove all their documents and generated artifacts.`,
      variant: 'danger',
      onConfirm: async () => {
        try {
          await clientsApi.deleteClient(id);
          setClients(prev => prev.filter(c => c.id !== id));
        } catch (error: any) {
          alert({
            title: 'Error',
            message: error.message || 'Failed to delete client.',
            variant: 'error'
          });
        }
      }
    });
  };

  if (loading) return <div className="flex justify-center p-10"><Loader2 className="animate-spin text-primary" size={48} /></div>;

  return (
    <div className="container">
      <PageHeader 
        title="Active Clients"
        description="Manage your client portfolio and track their onboarding progress."
        icon={<Users />}
        actions={[
          {
            label: 'Register New Client',
            icon: <Plus size={18} />,
            onClick: () => navigate('/clients/new'),
            permission: 'clients.manage'
          }
        ]}
      />

      {clients.length === 0 ? (
        <div className="glass glass-panel text-center py-16 px-8">
          <Users size={48} className="mx-auto block text-[var(--surface-border)] mb-6" />
          <h3>No Clients Registered</h3>
          <p className="text-muted">Register a client to begin the onboarding and document generation process.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {clients.map(client => (
            <div key={client.id} className="glass p-8 flex items-center justify-between flex-wrap gap-6 rounded-[var(--radius-xl)] mb-4">
              <div className="flex items-center gap-6 min-w-[min(100%,200px)] flex-1">
                <div className="w-[50px] h-[50px] bg-[var(--surface)] rounded-full flex items-center justify-center text-[var(--primary)] font-bold text-[1.2rem] shrink-0">
                  {client.name.charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <h3 className="m-0 overflow-hidden text-ellipsis whitespace-nowrap">{client.name}</h3>
                  <div className="flex gap-4 mt-1.5 text-[#94a3b8] text-[0.85rem] flex-wrap">
                    <span className="flex items-center gap-1"><Calendar size={14} /> {new Date(client.created_at).toLocaleDateString()}</span>
                    {client.email && <span className="flex items-center gap-1"><Mail size={14} /> {client.email}</span>}
                    {client.phone && <span className="flex items-center gap-1"><Phone size={14} /> {client.phone}</span>}
                    <span>ID: {client.id.split('-')[0]}...</span>
                  </div>
                </div>
              </div>

              <div className="flex gap-4 w-full justify-end mt-2">
                <PermissionGate permission="clients.manage">
                  <button 
                    onClick={() => openModal(
                      <ClientEditModal 
                        client={client}
                        onSave={() => {
                          fetchClients();
                          closeModal();
                          alert({ title: 'Success', message: 'Client updated successfully.', variant: 'success' });
                        }}
                        onCancel={closeModal}
                      />,
                      { title: '', size: 'md' }
                    )}
                    className="btn btn-secondary flex items-center gap-2 bg-transparent" 
                  >
                    <Edit2 size={16} /> Edit Client
                  </button>
                </PermissionGate>
                <button 
                  onClick={() => navigate(`/clients/${client.id}/projects`)} 
                  className="btn btn-secondary flex items-center gap-2 bg-transparent" 
                >
                  Manage Projects <ExternalLink size={16} />
                </button>
                <PermissionGate permission="clients.manage">
                  <button 
                    onClick={() => deleteClient(client.id, client.name)}
                    className="btn-delete"
                    title="Delete Client"
                  >
                    <Trash2 size={18} />
                  </button>
                </PermissionGate>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
