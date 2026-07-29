import React, { useState } from 'react';
import { BookOpen, Edit, Plus, Trash2, Loader2, ChevronDown, ChevronUp, Lock, Unlock } from 'lucide-react';
import { useContractClauses } from '../hooks/useContractClauses';
import { ClauseManageModal } from './ClauseManageModal';
import { PermissionGate } from '../../../components/auth/PermissionGate';
import { useModal } from '../../../components/ui/Modal';
import type { ContractClause } from '../../../types';

const CATEGORY_LABELS: Record<string, string> = {
  ip_rights: 'Intellectual Property Rights',
  confidentiality: 'Confidentiality',
  warranty: 'Warranty & Bug Fixes',
  payment: 'Payment & Penalties',
  termination: 'Termination',
  liability: 'Limitation of Liability',
  governing_law: 'Governing Law',
  other: 'Other / Custom Clauses',
};

export const ClauseLibraryPanel: React.FC = () => {
  const { clauses, loading, error, createClause, updateClause, deleteClause } = useContractClauses();
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({
    ip_rights: true,
    confidentiality: true,
  });
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingClause, setEditingClause] = useState<ContractClause | undefined>(undefined);
  const { confirm } = useModal();

  const toggleCategory = (cat: string) => {
    setExpandedCategories((prev) => ({
      ...prev,
      [cat]: !prev[cat],
    }));
  };

  const handleCreate = () => {
    setEditingClause(undefined);
    setIsModalOpen(true);
  };

  const handleEdit = (clause: ContractClause) => {
    setEditingClause(clause);
    setIsModalOpen(true);
  };

  const handleDelete = (id: string, title: string) => {
    confirm({
      title: 'Delete Clause',
      message: `Are you sure you want to delete the clause "${title}"? This will archive it and remove it from future generated contracts.`,
      variant: 'danger',
      onConfirm: async () => {
        try {
          await deleteClause(id);
        } catch (err) {
          console.error('Failed to delete clause', err);
        }
      }
    });
  };

  if (loading) {
    return (
      <div className="flex justify-center p-10">
        <Loader2 className="animate-spin text-primary" size={36} />
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-5 text-center text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl">
        Failed to load clause library: {error}
      </div>
    );
  }

  // Group clauses by category
  const clausesByCategory: Record<string, ContractClause[]> = {
    ip_rights: [],
    confidentiality: [],
    warranty: [],
    payment: [],
    termination: [],
    liability: [],
    governing_law: [],
    other: [],
  };

  clauses.forEach((c) => {
    const cat = c.category in clausesByCategory ? c.category : 'other';
    clausesByCategory[cat].push(c);
  });

  return (
    <div className="flex flex-col gap-6 animate-fade-in">
      <div className="glass card p-6 flex flex-col gap-4">
        <div className="flex items-center justify-between pb-4 border-b border-white/[0.06] flex-wrap gap-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-primary/10 rounded-lg text-primary">
              <BookOpen size={18} />
            </div>
            <div>
              <div className="font-bold text-sm">Default Clause Library</div>
              <div className="text-xs text-slate-500">Legal clauses automatically appended or optional during wizard generation</div>
            </div>
          </div>
          <PermissionGate permission="contracts.clauses.manage">
            <button
              onClick={handleCreate}
              className="btn btn-primary flex items-center gap-2 text-xs py-2.5 px-4"
            >
              <Plus size={14} /> Add New Clause
            </button>
          </PermissionGate>
        </div>

        <div className="flex flex-col gap-4 mt-2">
          {Object.entries(CATEGORY_LABELS).map(([catKey, catLabel]) => {
            const list = clausesByCategory[catKey] || [];
            const isExpanded = expandedCategories[catKey] ?? false;

            return (
              <div
                key={catKey}
                className="border border-white/[0.05] rounded-2xl overflow-hidden bg-white/[0.01] transition-all duration-200"
              >
                <div
                  onClick={() => toggleCategory(catKey)}
                  className="flex items-center justify-between px-5 py-4 cursor-pointer hover:bg-white/[0.03] transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <span className="font-bold text-sm text-slate-200">{catLabel}</span>
                    <span className="text-[0.65rem] font-bold px-2 py-0.5 rounded-full bg-white/[0.06] text-slate-400">
                      {list.length} {list.length === 1 ? 'clause' : 'clauses'}
                    </span>
                  </div>
                  <div className="text-slate-400">
                    {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                  </div>
                </div>

                {isExpanded && (
                  <div className="px-5 pb-5 border-t border-white/[0.04] flex flex-col gap-4 pt-4 bg-black/10">
                    {list.length === 0 ? (
                      <div className="text-center text-xs text-slate-500 py-4 italic">
                        No default clauses created for this category.
                      </div>
                    ) : (
                      list.map((c) => (
                        <div
                          key={c.id}
                          className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.04] flex flex-col gap-3 relative group"
                        >
                          <div className="flex items-center justify-between flex-wrap gap-2">
                            <div className="flex items-center gap-2.5">
                              <span className="font-semibold text-sm text-slate-300">{c.title}</span>
                              {c.is_required ? (
                                <span className="flex items-center gap-1 text-[0.65rem] font-bold text-amber-400 bg-amber-400/10 px-2 py-0.5 rounded-full">
                                  <Lock size={10} /> Required
                                </span>
                              ) : (
                                <span className="flex items-center gap-1 text-[0.65rem] font-bold text-slate-400 bg-white/5 px-2 py-0.5 rounded-full">
                                  <Unlock size={10} /> Optional
                                </span>
                              )}
                            </div>
                            <PermissionGate permission="contracts.clauses.manage">
                              <div className="flex items-center gap-2 md:opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                                <button
                                  onClick={() => handleEdit(c)}
                                  className="p-1.5 text-slate-400 hover:text-primary hover:bg-primary/10 rounded-lg transition-colors"
                                  title="Edit clause"
                                >
                                  <Edit size={13} />
                                </button>
                                <button
                                  onClick={() => handleDelete(c.id, c.title)}
                                  className="p-1.5 text-slate-400 hover:text-red-400 hover:bg-red-400/10 rounded-lg transition-colors"
                                  title="Delete clause"
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            </PermissionGate>
                          </div>
                          <p className="text-xs text-slate-400 leading-relaxed m-0 whitespace-pre-wrap">
                            {c.body}
                          </p>
                          <div className="text-[0.6rem] text-slate-600 font-medium">
                            Display Order: {c.display_order}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {isModalOpen && (
        <ClauseManageModal
          clause={editingClause}
          onClose={() => setIsModalOpen(false)}
          onCreate={async (data) => {
            await createClause(data);
            setIsModalOpen(false);
          }}
          onUpdate={async (id, data) => {
            await updateClause(id, data);
            setIsModalOpen(false);
          }}
        />
      )}
    </div>
  );
};
