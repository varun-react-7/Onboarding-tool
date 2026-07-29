import { useState } from 'react';
import { ArrowRight, Loader2 } from 'lucide-react';
import { projectsApi } from '../../api/api';

interface Step1Props {
  onSuccess: (clientId: string, clientName: string) => void;
}

export const Step1ClientDetails: React.FC<Step1Props> = ({ onSuccess }) => {
  const [clientName, setClientName] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleRegisterClient = async () => {
    if (!clientName.trim()) {
      setError('Please enter a client name');
      return;
    }

    setIsSubmitting(true);
    setError('');

    try {
      const result = await projectsApi.createClient({ name: clientName });
      onSuccess(result.data.id, clientName);
    } catch (err: any) {
      setError(err.message || 'An error occurred');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="glass glass-panel animate-fade-in w-full max-w-[600px]">
      <h2 className="mb-2">Register New Client</h2>
      <p className="text-muted mb-8">Provide basic identity details for the client workspace.</p>

      <div className="mb-8">
        <label>CLIENT NAME</label>
        <input 
          type="text" 
          placeholder="e.g. Client Corp" 
          value={clientName}
          onChange={(e) => { setClientName(e.target.value); setError(''); }}
          disabled={isSubmitting}
          autoFocus
        />
        {error && <p className="text-[var(--danger)] text-[0.8rem] mt-2">{error}</p>}
      </div>

      <div className="flex justify-end items-center">
        <button 
          className="btn btn-primary" 
          onClick={handleRegisterClient}
          disabled={isSubmitting}
        >
          {isSubmitting ? <Loader2 className="animate-spin" size={18} /> : 'Create Client & Continue'} <ArrowRight size={18} className="ml-2" />
        </button>
      </div>
    </div>
  );
};
