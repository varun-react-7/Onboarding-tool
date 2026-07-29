import React, { useState, useEffect, useCallback } from 'react';
import { Phone, Plus, Tag, AlertCircle, Loader2 } from 'lucide-react';
import { useModal } from '../../../components/ui/Modal';
import { callTypesApi } from '../api/api';
import type { CallType, CallTypeParameter } from '../types/types';
import { CallTypeCard } from './CallTypeCard';
import { AddCallTypeForm } from './AddCallTypeForm';

export const CallTypesView: React.FC = () => {
  const { confirm } = useModal();
  const [callTypes, setCallTypes] = useState<CallType[]>([]);
  const [loading, setLoading] = useState(true);
  const [addingCallType, setAddingCallType] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchCallTypes = useCallback(async () => {
    setLoading(true);
    try {
      const data = await callTypesApi.getCallTypes();
      setCallTypes(data);
      setError(null);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCallTypes();
  }, [fetchCallTypes]);

  // ── Call Type CRUD ─────────────────────────────────────────────────────────
  const handleAdd = async (data: Partial<CallType>) => {
    const created = await callTypesApi.createCallType(data);
    setCallTypes(p => [...p, { ...created, parameter_count: 0 }]);
  };

  const handleUpdate = async (id: string, data: Partial<CallType>) => {
    const updated = await callTypesApi.updateCallType(id, data);
    setCallTypes(p => p.map(ct => (ct.id === id ? { ...ct, ...updated } : ct)));
  };

  const handleDelete = async (id: string) => {
    const ct = callTypes.find(c => c.id === id);
    confirm({
      title: 'Delete Call Type',
      message: `Delete "${ct?.name}" and all its parameters?`,
      variant: 'danger',
      confirmText: 'Delete',
      onConfirm: async () => {
        await callTypesApi.deleteCallType(id);
        setCallTypes(p => p.filter(c => c.id !== id));
      },
    });
  };

  // ── Parameter CRUD ─────────────────────────────────────────────────────────
  const fetchParams = useCallback(
    async (cid: string): Promise<CallTypeParameter[]> => {
      try {
        return await callTypesApi.getParameters(cid);
      } catch {
        return [];
      }
    },
    []
  );

  const handleAddParam = async (cid: string, data: Partial<CallTypeParameter>) => {
    const created = await callTypesApi.createParameter(cid, data);
    setCallTypes(p => p.map(ct => (ct.id === cid ? { ...ct, parameter_count: ct.parameter_count + 1 } : ct)));
    return created;
  };

  const handleUpdateParam = async (id: string, data: Partial<CallTypeParameter>) => {
    await callTypesApi.updateParameter(id, data);
  };

  const handleDeleteParam = async (id: string) => {
    await callTypesApi.deleteParameter(id);
  };

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="container max-w-[900px] mx-auto px-4 animate-fade-in">
      {/* Page header */}
      <div className="mb-8">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <div className="flex items-center gap-3 mb-2">
              <div className="w-10 h-10 rounded-lg bg-sky-500/10 border border-sky-500/25 flex items-center justify-center text-sky-400">
                <Phone size={20} />
              </div>
              <h1 className="m-0 text-[1.5rem] font-extrabold text-slate-100">Call Types</h1>
            </div>
            <p className="m-0 text-slate-500 text-[0.875rem] max-w-[560px] leading-relaxed">
              Define call categories and AI evaluation parameters. When a transcript is uploaded, the AI
              identifies its call type and generates coaching analysis using these parameters.
            </p>
          </div>
          {!addingCallType && (
            <button
              className="flex items-center gap-1.5 px-4.5 py-2.5 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/30 text-sky-400 font-semibold text-[0.85rem] rounded-lg cursor-pointer transition-all duration-150 flex-shrink-0"
              onClick={() => setAddingCallType(true)}
            >
              <Plus size={16} /> New Call Type
            </button>
          )}
        </div>

        {/* Info banner */}
        <div className="mt-6 px-5 py-3.5 rounded-lg bg-sky-500/[0.04] border border-sky-500/10 flex items-start gap-3">
          <Tag size={15} className="text-sky-400 flex-shrink-0 mt-[0.15rem]" />
          <div className="text-[0.8rem] text-slate-400 leading-relaxed">
            <strong className="text-sky-400">How it works:</strong> After a transcript upload, the AI
            categorises it into one of these call types. The{' '}
            <strong className="text-slate-200">AI Parameters</strong> you define here are injected verbatim
            into the analysis prompt — driving the <em>What did you do?</em>, <em>Mistakes</em>,{' '}
            <em>Pros/Cons</em>, and <em>What to avoid</em> sections shown in the{' '}
            <strong className="text-slate-200">Document Generation</strong> AI Suggestions panel.
          </div>
        </div>
      </div>

      {/* New call type form */}
      {addingCallType && <AddCallTypeForm onAdd={handleAdd} onCancel={() => setAddingCallType(false)} />}

      {/* States */}
      {loading ? (
        <div className="flex items-center gap-3 text-slate-600 py-12 justify-center">
          <Loader2 size={20} className="animate-spin" /> Loading call types...
        </div>
      ) : error ? (
        <div className="flex items-center gap-3 p-5 bg-red-500/5 border border-red-500/20 rounded-xl text-red-400">
          <AlertCircle size={18} /> {error}
        </div>
      ) : callTypes.length === 0 && !addingCallType ? (
        <div className="text-center py-16 px-8 border border-dashed border-white/5 rounded-[14px] text-slate-600">
          <Phone size={40} className="mx-auto mb-4 opacity-25" />
          <div className="text-[1rem] font-semibold mb-2 text-slate-400">
            No call types yet
          </div>
          <div className="text-[0.85rem] mb-6 text-slate-500">
            Create your first call type to define AI analysis parameters.
          </div>
          <button
            className="flex items-center gap-1.5 px-4.5 py-2.5 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/30 text-sky-400 font-semibold text-[0.85rem] rounded-lg cursor-pointer transition-all duration-150 mx-auto"
            onClick={() => setAddingCallType(true)}
          >
            <Plus size={16} /> Create First Call Type
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {callTypes.map(ct => (
            <CallTypeCard
              key={ct.id}
              callType={ct}
              onUpdate={handleUpdate}
              onDelete={handleDelete}
              onAddParam={handleAddParam}
              onUpdateParam={handleUpdateParam}
              onDeleteParam={handleDeleteParam}
              fetchParams={fetchParams}
            />
          ))}
        </div>
      )}
    </div>
  );
};
