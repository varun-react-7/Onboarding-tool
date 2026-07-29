import React, { useState, useRef } from 'react';
import { Phone, ChevronDown, Edit3, Trash2, X, Save, Sliders, Plus, Loader2 } from 'lucide-react';
import type { CallType, CallTypeParameter } from '../types/types';
import { ICON_MAP, ICON_OPTIONS, COLOR_OPTIONS } from '../constants';
import { ParameterRow } from './ParameterRow';
import { AddParameterForm } from './AddParameterForm';

interface CallTypeCardProps {
  callType: CallType;
  onUpdate: (id: string, d: Partial<CallType>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onAddParam: (cid: string, d: Partial<CallTypeParameter>) => Promise<unknown>;
  onUpdateParam: (id: string, d: Partial<CallTypeParameter>) => Promise<void>;
  onDeleteParam: (id: string) => Promise<void>;
  fetchParams: (cid: string) => Promise<CallTypeParameter[]>;
}

export const CallTypeCard: React.FC<CallTypeCardProps> = ({
  callType,
  onUpdate,
  onDelete,
  onAddParam,
  onUpdateParam,
  onDeleteParam,
  fetchParams,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [editHeader, setEditHeader] = useState(false);
  const [params, setParams] = useState<CallTypeParameter[]>([]);
  const [loadingParams, setLoadingParams] = useState(false);
  const [addingParam, setAddingParam] = useState(false);
  const fetchingRef = useRef(false);
  const fetchedRef = useRef(false);
  const [form, setForm] = useState({
    name: callType.name,
    description: callType.description ?? '',
    color: callType.color,
    icon: callType.icon,
    is_active: callType.is_active,
  });

  const ensureParams = async () => {
    if (fetchedRef.current || fetchingRef.current) return;
    fetchingRef.current = true;
    setLoadingParams(true);
    const data = await fetchParams(callType.id);
    setParams(data);
    setLoadingParams(false);
    fetchedRef.current = true;
    fetchingRef.current = false;
  };

  const toggle = async () => {
    if (!expanded) await ensureParams();
    setExpanded(e => !e);
  };

  const saveHeader = async () => {
    await onUpdate(callType.id, form);
    setEditHeader(false);
  };

  const handleAddParam = async (cid: string, d: Partial<CallTypeParameter>) => {
    const created = (await onAddParam(cid, d)) as CallTypeParameter;
    if (created?.id) setParams(p => [...p, created]);
    else {
      const r = await fetchParams(callType.id);
      setParams(r);
    }
  };

  return (
    <div
      className={`bg-slate-900/40 rounded-[14px] overflow-hidden transition-all duration-300 border ${
        expanded
          ? 'shadow-[0_8px_32px_rgba(0,0,0,0.35)]'
          : 'border-white/5 hover:border-white/10'
      }`}
      style={{
        borderColor: expanded ? `${callType.color}45` : undefined,
        boxShadow: expanded
          ? `0 0 0 1px ${callType.color}18, 0 8px 32px rgba(0,0,0,0.35)`
          : undefined,
      }}
    >
      {/* ── Card header ─────────────────────────────────────────────────── */}
      <div
        className={`flex items-center gap-4 p-4.5 cursor-pointer transition-colors hover:bg-white/[0.01] ${
          expanded ? 'border-b border-white/5' : ''
        }`}
        onClick={toggle}
      >
        <div
          className="w-9 h-9 rounded-lg flex-shrink-0 flex items-center justify-center border bg-[var(--theme-bg)] border-[var(--theme-border)] text-[var(--theme-color)]"
          style={{
            '--theme-bg': `${callType.color}15`,
            '--theme-border': `${callType.color}35`,
            '--theme-color': callType.color,
          } as React.CSSProperties}
        >
          {ICON_MAP[callType.icon] ?? <Phone size={15} />}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="font-bold text-slate-200 text-[0.95rem]">{callType.name}</span>
            {!callType.is_active && (
              <span className="text-[0.62rem] text-slate-400 font-bold bg-slate-500/10 p-[0.12rem_0.45rem] rounded-full tracking-[0.05em]">
                INACTIVE
              </span>
            )}
            <span className="text-[0.73rem] text-slate-500">
              {callType.parameter_count} param{callType.parameter_count !== 1 ? 's' : ''}
            </span>
          </div>
          {callType.description && (
            <div className="text-[0.8rem] text-slate-500 mt-0.5 whitespace-nowrap overflow-hidden text-ellipsis">
              {callType.description}
            </div>
          )}
        </div>

        <div className="flex gap-1.5 items-center flex-shrink-0">
          <button
            className="w-8 h-8 rounded-lg flex items-center justify-center border border-white/10 text-slate-400 transition-all duration-200 hover:border-[var(--theme-color)] hover:text-[var(--theme-color)] hover:bg-[var(--theme-bg)]"
            onClick={e => {
              e.stopPropagation();
              setEditHeader(true);
              if (!expanded) toggle();
            }}
            style={{
              '--theme-color': callType.color,
              '--theme-bg': `${callType.color}08`,
            } as React.CSSProperties}
          >
            <Edit3 size={13} />
          </button>
          <button
            className="w-8 h-8 rounded-lg flex items-center justify-center border border-white/10 text-slate-400 hover:border-red-500 hover:text-red-500 hover:bg-red-500/10 transition-all duration-200"
            onClick={e => {
              e.stopPropagation();
              onDelete(callType.id);
            }}
          >
            <Trash2 size={13} />
          </button>
          <span
            className={`text-slate-600 flex transition-transform duration-300 ${
              expanded ? 'rotate-180' : ''
            }`}
          >
            <ChevronDown size={17} />
          </span>
        </div>
      </div>

      {/* ── Expanded body ────────────────────────────────────────────────── */}
      {expanded && (
        <div className="p-5.5">
          {/* Edit header */}
          {editHeader && (
            <div
              className="rounded-[10px] p-5 mb-6 border bg-[var(--theme-bg)] border-[var(--theme-border)]"
              style={{
                '--theme-bg': `${callType.color}08`,
                '--theme-border': `${callType.color}30`,
              } as React.CSSProperties}
            >
              <div
                className="text-[0.73rem] font-extrabold mb-4 tracking-[0.06em] text-[var(--theme-color)]"
                style={{ '--theme-color': callType.color } as React.CSSProperties}
              >
                EDIT CALL TYPE
              </div>

              <div className="grid grid-cols-2 gap-3 mb-3">
                <div>
                  <label className="text-[0.73rem] text-slate-500 font-bold block mb-1 tracking-[0.04em]">NAME</label>
                  <input
                    className="w-full px-3 py-2 rounded-lg bg-slate-950/60 border border-white/10 text-slate-200 text-sm outline-none focus:border-sky-500 transition-colors"
                    value={form.name}
                    onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="text-[0.73rem] text-slate-500 font-bold block mb-1 tracking-[0.04em]">ICON</label>
                  <select
                    className="w-full px-3 py-2 rounded-lg bg-slate-950/60 border border-white/10 text-slate-200 text-sm outline-none focus:border-sky-500 transition-colors"
                    value={form.icon}
                    onChange={e => setForm(f => ({ ...f, icon: e.target.value }))}
                  >
                    {ICON_OPTIONS.map(i => (
                      <option key={i} value={i} className="bg-slate-900">
                        {i}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="mb-3">
                <label className="text-[0.73rem] text-slate-500 font-bold block mb-1 tracking-[0.04em]">DESCRIPTION</label>
                <input
                  className="w-full px-3 py-2 rounded-lg bg-slate-950/60 border border-white/10 text-slate-200 text-sm outline-none focus:border-sky-500 transition-colors"
                  value={form.description}
                  onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                />
              </div>
              <div className="mb-3.5">
                <label className="text-[0.73rem] text-slate-500 font-bold block mb-2 tracking-[0.04em]">COLOUR</label>
                <div className="flex gap-2 flex-wrap">
                  {COLOR_OPTIONS.map(c => (
                    <div
                      key={c}
                      onClick={() => setForm(f => ({ ...f, color: c }))}
                      className={`w-[26px] h-[26px] rounded-full cursor-pointer transition-all ${
                        form.color === c ? 'border-2 border-white shadow-[0_0_0_2px_var(--theme-color)]' : ''
                      }`}
                      style={{
                        backgroundColor: c,
                        '--theme-color': c,
                      } as React.CSSProperties}
                    />
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-4">
                <label className="flex items-center gap-2 cursor-pointer text-[0.82rem] text-slate-500 font-medium select-none">
                  <input
                    type="checkbox"
                    checked={form.is_active}
                    onChange={e => setForm(f => ({ ...f, is_active: e.target.checked }))}
                    className="rounded border-white/10 bg-slate-950/60 text-sky-500 focus:ring-sky-500"
                  />
                  Active
                </label>
                <div className="ml-auto display flex gap-2">
                  <button
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/5 border border-white/10 text-slate-400 font-semibold text-[0.85rem] cursor-pointer hover:bg-white/10 hover:text-white transition-all"
                    onClick={() => setEditHeader(false)}
                  >
                    <X size={13} /> Cancel
                  </button>
                  <button
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg font-semibold text-[0.85rem] cursor-pointer hover:brightness-110 transition-all border bg-[var(--theme-bg)] border-[var(--theme-border)] text-[var(--theme-color)]"
                    style={{
                      '--theme-bg': `${callType.color}18`,
                      '--theme-border': `${callType.color}40`,
                      '--theme-color': callType.color,
                    } as React.CSSProperties}
                    onClick={saveHeader}
                  >
                    <Save size={13} /> Save
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Parameters header */}
          <div className="flex items-center justify-between mb-3.5">
            <div className="flex items-center gap-2">
              <Sliders size={13} className="text-[var(--theme-color)]" style={{ '--theme-color': callType.color } as React.CSSProperties} />
              <span className="font-bold text-[0.78rem] text-slate-500 tracking-[0.07em] uppercase">
                AI Parameters
              </span>
            </div>
            {!addingParam && (
              <button
                className="flex items-center gap-1 px-3 py-1.5 rounded-lg font-semibold text-[0.78rem] cursor-pointer transition-all border bg-transparent border-[var(--theme-border)] text-[var(--theme-color)] hover:bg-[var(--theme-bg-hover)]"
                style={{
                  '--theme-border': `${callType.color}40`,
                  '--theme-color': callType.color,
                  '--theme-bg-hover': `${callType.color}10`,
                } as React.CSSProperties}
                onClick={() => setAddingParam(true)}
              >
                <Plus size={12} /> Add Parameter
              </button>
            )}
          </div>

          {addingParam && (
            <AddParameterForm
              callTypeId={callType.id}
              color={callType.color}
              onAdd={handleAddParam}
              onCancel={() => setAddingParam(false)}
            />
          )}

          {loadingParams ? (
            <div className="flex items-center gap-2 text-slate-500 py-3 text-sm">
              <Loader2 size={15} className="animate-spin" /> Loading parameters...
            </div>
          ) : params.length === 0 ? (
            <div className="p-7 text-center border border-dashed border-white/5 rounded-xl text-slate-500 text-[0.82rem]">
              <Sliders size={22} className="mx-auto mb-2.5 opacity-30" />
              <div className="font-semibold text-slate-400">No parameters yet.</div>
              <div className="text-[0.75rem] mt-1 text-slate-600 max-w-[280px] mx-auto leading-relaxed">
                Parameters define what the AI evaluates in transcripts of this type.
              </div>
            </div>
          ) : (
            params.map(p => (
              <ParameterRow
                key={p.id}
                param={p}
                onUpdate={async (id, d) => {
                  await onUpdateParam(id, d);
                  setParams(ps => ps.map(x => (x.id === id ? { ...x, ...d } : x)));
                }}
                onDelete={async id => {
                  await onDeleteParam(id);
                  setParams(ps => ps.filter(x => x.id !== id));
                }}
              />
            ))
          )}
        </div>
      )}
    </div>
  );
};
