import React, { useEffect, useState } from 'react';
import { ArrowUpRight, Minus, Plus, X } from 'lucide-react';
import { getLineZone, getReducedDim } from '../data/defaultSchema';
import {
  DIAMETERS,
  Diameter,
  FINISH_LABELS,
  TubeFinish,
  WaterLine,
  WaterType,
} from '../types/plumbing';
import { DetectedSegment } from '../utils/pipeSegment';

interface SegmentModalProps {
  open: boolean;
  segment: DetectedSegment | null;
  allLines: WaterLine[];
  linkedLine: WaterLine | null;
  onClose: () => void;
  onSaveLine: (line: WaterLine, isNew: boolean, water: WaterType) => void;
  onSwitchLinkedLine: (lineId: string | null) => void;
  onOpenInLinesView: (lineId: string) => void;
}

export const SegmentModal: React.FC<SegmentModalProps> = ({
  open,
  segment,
  allLines,
  linkedLine,
  onClose,
  onSaveLine,
  onSwitchLinkedLine,
  onOpenInLinesView,
}) => {
  const [draft, setDraft] = useState<WaterLine | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [water, setWater] = useState<WaterType>('f');

  useEffect(() => {
    if (!open || !segment) return;
    setWater(segment.water);
    if (linkedLine) {
      setDraft({ ...linkedLine });
      setIsNew(false);
    } else {
      const id = 'seg' + Date.now();
      const fromLabel = segment.endpoints[0]?.label || 'Départ';
      const toLabel = segment.endpoints[1]?.label || 'Arrivée';
      setDraft({
        id,
        n: `${fromLabel} → ${toLabel}`,
        d: '16',
        m: 0,
        ce: 0,
        cr: 0,
        te: 0,
        tr: 0,
        crd: '',
        trd: '',
      });
      setIsNew(true);
    }
  }, [open, segment, linkedLine]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || !segment || !draft) return null;

  const ep0 = segment.endpoints[0];
  const ep1 = segment.endpoints[1];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveLine(draft, isNew, water);
  };

  const bump = (field: 'ce' | 'cr' | 'te' | 'tr', delta: number) => {
    setDraft((prev) =>
      prev ? { ...prev, [field]: Math.max(0, (Number(prev[field]) || 0) + delta) } : prev
    );
  };

  const bumpMeters = (delta: number) => {
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            m: Math.max(0, Math.round(((Number(prev.m) || 0) + delta) * 100) / 100),
          }
        : prev
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/35 flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="bg-white border border-slate-200 rounded-t-xl sm:rounded-lg shadow-2xl w-full max-w-2xl max-h-[92dvh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-xs mb-1.5">
              <div
                className="inline-flex items-center p-0.5 bg-slate-100 rounded-md"
                role="group"
                aria-label="Circuit du tronçon"
              >
                <button
                  type="button"
                  onClick={() => setWater('f')}
                  className={`px-2 py-0.5 text-[11px] font-semibold rounded transition-colors cursor-pointer ${
                    water === 'f'
                      ? 'bg-[#174A86] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Eau froide (EF)
                </button>
                <button
                  type="button"
                  onClick={() => setWater('c')}
                  className={`px-2 py-0.5 text-[11px] font-semibold rounded transition-colors cursor-pointer ${
                    water === 'c'
                      ? 'bg-[#C83228] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Eau chaude (EC)
                </button>
              </div>
              {!isNew && (
                <span className="text-slate-500">{getLineZone(draft)}</span>
              )}
            </div>
            <h2 className="text-base font-semibold text-slate-900 truncate">
              Pièces du tronçon sélectionné
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {ep0 ? ep0.label : 'Départ'} <span className="mx-1">↔</span>{' '}
              {ep1 ? ep1.label : 'Fin de ligne'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-900 rounded-md hover:bg-slate-100 shrink-0"
            aria-label="Fermer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Linked line selector & name */}
        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              Nom du tronçon / ligne
            </label>
            <input
              type="text"
              value={draft.n}
              onChange={(e) => setDraft({ ...draft, n: e.target.value })}
              className="w-full px-2.5 py-1.5 text-sm font-medium text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#174A86]/25 focus:border-[#174A86]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              Ligne associée (tableau Lignes)
            </label>
            <select
              value={linkedLine?.id || '__new__'}
              onChange={(e) => {
                onSwitchLinkedLine(e.target.value === '__new__' ? null : e.target.value);
              }}
              className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#174A86]"
            >
              <option value="__new__">+ Créer une nouvelle ligne</option>
              {allLines.map((l) => (
                <option key={l.id} value={l.id}>
                  {getLineZone(l)} — {l.n} (Ø{l.d})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Clean pieces entry table */}
        <div className="p-4 sm:p-5 overflow-y-auto overflow-x-auto flex-1">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="text-xs text-slate-500 border-b border-slate-200">
                <th className="py-2 text-left font-medium">Pièce / Tube</th>
                <th className="py-2 text-left font-medium w-44">Dimension / Finition</th>
                <th className="py-2 text-right font-medium w-40">Quantité</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {/* Tube multicouche */}
              <tr>
                <td className="py-3 font-medium text-slate-900">
                  Tube multicouche
                  <div className="flex items-center gap-1 mt-1.5">
                    {[0.5, 1, 2, 5, 10].map((inc) => (
                      <button
                        key={inc}
                        type="button"
                        onClick={() => bumpMeters(inc)}
                        className="px-1.5 py-0.5 text-[11px] font-mono font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
                      >
                        +{inc}m
                      </button>
                    ))}
                  </div>
                </td>
                <td className="py-3">
                  <div className="flex items-center gap-1.5">
                    <select
                      value={draft.d}
                      onChange={(e) =>
                        setDraft({ ...draft, d: e.target.value as Diameter })
                      }
                      className="px-2 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                    >
                      {DIAMETERS.map((d) => (
                        <option key={d} value={d}>
                          Ø{d}
                        </option>
                      ))}
                    </select>
                    <select
                      value={draft.finish || ''}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          finish: e.target.value
                            ? (e.target.value as TubeFinish)
                            : undefined,
                        })
                      }
                      className="px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                    >
                      <option value="">Défaut</option>
                      {(['nu', 'gaine', 'isole'] as TubeFinish[]).map((f) => (
                        <option key={f} value={f}>
                          {FINISH_LABELS[f]}
                        </option>
                      ))}
                    </select>
                  </div>
                </td>
                <td className="py-3 text-right">
                  <div className="inline-flex items-center gap-1.5">
                    <input
                      type="number"
                      min={0}
                      step="any"
                      autoFocus
                      value={draft.m}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          m: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-24 px-2.5 py-1.5 text-sm text-right font-mono tabular-nums font-semibold bg-white border border-[#174A86] rounded-md focus:outline-none focus:ring-2 focus:ring-[#174A86]/25"
                    />
                    <span className="text-xs text-slate-500 w-4 text-left">m</span>
                  </div>
                </td>
              </tr>

              {/* Coudes égaux */}
              <tr>
                <td className="py-2.5 font-medium text-slate-900">
                  Coudes égaux à sertir
                </td>
                <td className="py-2.5 font-mono text-xs text-slate-500">
                  Ø{draft.d}
                </td>
                <td className="py-2.5 text-right">
                  <Stepper
                    value={draft.ce}
                    onChange={(v) => setDraft({ ...draft, ce: v })}
                    onStep={(d) => bump('ce', d)}
                  />
                </td>
              </tr>

              {/* Coudes réduits */}
              <tr>
                <td className="py-2.5 font-medium text-slate-900">
                  Coudes réduits à sertir
                </td>
                <td className="py-2.5">
                  <input
                    type="text"
                    value={draft.crd}
                    placeholder={getReducedDim(draft, 'cr')}
                    onChange={(e) => setDraft({ ...draft, crd: e.target.value })}
                    className="w-28 px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md"
                  />
                </td>
                <td className="py-2.5 text-right">
                  <Stepper
                    value={draft.cr}
                    onChange={(v) => setDraft({ ...draft, cr: v })}
                    onStep={(d) => bump('cr', d)}
                  />
                </td>
              </tr>

              {/* Tés égaux */}
              <tr>
                <td className="py-2.5 font-medium text-slate-900">
                  Tés égaux à sertir
                </td>
                <td className="py-2.5 font-mono text-xs text-slate-500">
                  Ø{draft.d}×{draft.d}×{draft.d}
                </td>
                <td className="py-2.5 text-right">
                  <Stepper
                    value={draft.te}
                    onChange={(v) => setDraft({ ...draft, te: v })}
                    onStep={(d) => bump('te', d)}
                  />
                </td>
              </tr>

              {/* Tés réduits */}
              <tr>
                <td className="py-2.5 font-medium text-slate-900">
                  Tés réduits à sertir
                </td>
                <td className="py-2.5">
                  <input
                    type="text"
                    value={draft.trd}
                    placeholder={getReducedDim(draft, 'tr')}
                    onChange={(e) => setDraft({ ...draft, trd: e.target.value })}
                    className="w-28 px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md"
                  />
                </td>
                <td className="py-2.5 text-right">
                  <Stepper
                    value={draft.tr}
                    onChange={(v) => setDraft({ ...draft, tr: v })}
                    onStep={(d) => bump('tr', d)}
                  />
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div>
            {!isNew && (
              <button
                type="button"
                onClick={() => onOpenInLinesView(draft.id)}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#174A86] hover:underline"
              >
                Voir dans le tableau Lignes
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-[#174A86] rounded-md hover:bg-[#123c6e]"
            >
              Enregistrer
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};

interface StepperProps {
  value: number;
  onChange: (next: number) => void;
  onStep: (delta: number) => void;
}

const Stepper: React.FC<StepperProps> = ({ value, onChange, onStep }) => (
  <div className="inline-flex items-center gap-1">
    <button
      type="button"
      onClick={() => onStep(-1)}
      className="w-7 h-7 inline-flex items-center justify-center text-slate-600 bg-white border border-slate-200 rounded hover:bg-slate-50"
      aria-label="Diminuer"
    >
      <Minus className="w-3 h-3" />
    </button>
    <input
      type="number"
      min={0}
      value={value}
      onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))}
      className="w-14 px-1.5 py-1 text-sm text-center font-mono tabular-nums bg-white border border-slate-300 rounded focus:outline-none focus:border-[#174A86]"
    />
    <button
      type="button"
      onClick={() => onStep(1)}
      className="w-7 h-7 inline-flex items-center justify-center text-slate-600 bg-white border border-slate-200 rounded hover:bg-slate-50"
      aria-label="Augmenter"
    >
      <Plus className="w-3 h-3" />
    </button>
    <span className="text-xs text-slate-500 w-4 text-left">pc</span>
  </div>
);
