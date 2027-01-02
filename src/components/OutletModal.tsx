import React, { useEffect, useMemo, useState } from 'react';
import { Minus, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { getSchellValveForOutlet, suggestAdapterForOutlet } from '../data/catalog';
import {
  ADAPTER_STATUS_LABELS,
  AdapterFittingStatus,
  CatalogItem,
  DIAMETERS,
  Diameter,
  MOUNTING_LABELS,
  OutletKind,
  OutletMounting,
  OutletPoint,
  PRESENT_FITTING_LABELS,
  PRESENT_STATUS_LABELS,
  PresentFittingStatus,
  PresentFittingType,
} from '../types/plumbing';

interface OutletModalProps {
  open: boolean;
  outlet: OutletPoint | null;
  catalog: CatalogItem[];
  onClose: () => void;
  onSave: (next: OutletPoint) => void;
  onDelete?: (id: string) => void;
}

export const OutletModal: React.FC<OutletModalProps> = ({
  open,
  outlet,
  catalog,
  onClose,
  onSave,
  onDelete,
}) => {
  const [draft, setDraft] = useState<OutletPoint | null>(null);
  const [manualAdapterEdit, setManualAdapterEdit] = useState(false);

  useEffect(() => {
    if (!open || !outlet) return;
    setDraft({ ...outlet });
    setManualAdapterEdit(Boolean(outlet.configured && outlet.adapterLabel));
  }, [open, outlet]);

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

  const fittingCatalog = useMemo(
    () => catalog.filter((c) => c.category === 'raccord' || c.category === 'vanne'),
    [catalog]
  );

  const suggestion = useMemo(() => {
    if (!draft) return null;
    return suggestAdapterForOutlet(draft, catalog);
  }, [draft, catalog]);

  const schellInfo = useMemo(() => {
    if (!draft) return null;
    return getSchellValveForOutlet(draft, catalog);
  }, [draft, catalog]);

  if (!open || !draft || !suggestion || !schellInfo) return null;

  const isInlet = draft.kind === 'alimentation';
  const waterBadge =
    draft.water === 'c'
      ? { label: 'Eau chaude (EC)', cls: 'text-[#C83228]' }
      : draft.water === 'fc'
      ? { label: 'EF + EC', cls: 'text-slate-700' }
      : { label: 'Eau froide (EF)', cls: 'text-[#174A86]' };

  const patchAndSuggest = (patch: Partial<OutletPoint>) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const merged = { ...prev, ...patch };
      if (!manualAdapterEdit && merged.adapterStatus !== 'aucun') {
        const nextSug = suggestAdapterForOutlet(merged, catalog);
        merged.adapterLabel = nextSug.recommended.label;
        merged.adapterCatalogId = nextSug.recommended.catalogId;
        merged.adapterQty = nextSug.recommended.qty;
      }
      return merged;
    });
  };

  const applySuggestion = (label: string, catalogId: string | undefined, qty: number) => {
    setManualAdapterEdit(true);
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            adapterStatus: 'a_acheter',
            adapterLabel: label,
            adapterCatalogId: catalogId,
            adapterQty: qty,
          }
        : prev
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      ...draft,
      name: draft.name.trim() || (isInlet ? 'Entrée d’alimentation' : 'Appareil'),
      configured: true,
    });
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
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-xs mb-1">
              <span className="font-semibold text-slate-700">
                {isInlet ? 'Entrée d’alimentation' : 'Appareil / point de puisage'}
              </span>
              <span className="text-slate-300">·</span>
              <span className={`font-semibold ${waterBadge.cls}`}>{waterBadge.label}</span>
            </div>
            <input
              type="text"
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              className="w-full text-base font-semibold text-slate-900 bg-transparent border-b border-transparent hover:border-slate-300 focus:border-[#174A86] focus:outline-none pb-0.5"
              placeholder="Nom de l'appareil ou de l'entrée"
            />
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

        {/* Body */}
        <div className="overflow-y-auto p-5 space-y-5">
          {/* Row 1: Implantation */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Nature du point
              </label>
              <select
                value={draft.kind}
                onChange={(e) =>
                  setDraft({ ...draft, kind: e.target.value as OutletKind })
                }
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#174A86]"
              >
                <option value="appareil">Appareil / robinet</option>
                <option value="alimentation">Entrée d’alimentation</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Raccord encastré / pose
              </label>
              <select
                value={draft.mounting}
                onChange={(e) =>
                  patchAndSuggest({ mounting: e.target.value as OutletMounting })
                }
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#174A86]"
              >
                {(Object.keys(MOUNTING_LABELS) as OutletMounting[]).map((k) => (
                  <option key={k} value={k}>
                    {MOUNTING_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Tube Ø
                </label>
                <select
                  value={draft.diameter}
                  onChange={(e) =>
                    patchAndSuggest({ diameter: e.target.value as Diameter })
                  }
                  className="w-full px-2 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#174A86]"
                >
                  {DIAMETERS.map((d) => (
                    <option key={d} value={d}>
                      Ø{d}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Circuit
                </label>
                <select
                  value={draft.water}
                  onChange={(e) =>
                    patchAndSuggest({ water: e.target.value as 'f' | 'c' | 'fc' })
                  }
                  className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#174A86]"
                >
                  <option value="f">EF</option>
                  <option value="c">EC</option>
                  <option value="fc">EF+EC</option>
                </select>
              </div>
            </div>
          </div>

          {/* Petite vanne d'arrêt type Schell */}
          <label
            className={`flex items-start justify-between gap-3 rounded-lg border px-3.5 py-2.5 cursor-pointer transition-colors ${
              draft.wallSchell
                ? 'bg-blue-50/60 border-[#174A86]/35'
                : 'bg-slate-50/60 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <input
                type="checkbox"
                checked={Boolean(draft.wallSchell)}
                onChange={(e) => setDraft({ ...draft, wallSchell: e.target.checked })}
                className="mt-0.5 w-4 h-4 rounded border-slate-300 text-[#174A86] focus:ring-[#174A86]"
              />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900">
                  Prévoir petite vanne d’arrêt type Schell / robinet d’appareil
                </div>
                <div className="text-[11px] text-slate-600 mt-0.5">
                  {draft.wallSchell
                    ? schellInfo.alreadyIncluded
                      ? `Déjà inclus dans le raccord retenu (${schellInfo.label}).`
                      : `Ajouté à la liste d’achat : ${schellInfo.qty}× ${schellInfo.label}`
                    : `Option désactivée (recommandé : ${schellInfo.label}).`}
                </div>
              </div>
            </div>
          </label>

          {/* Section 2: Raccord présent côté appareil / entrée */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wide">
                1. Raccord présent {isInlet ? 'à l’entrée' : 'sur l’appareil'}
              </h3>
              <select
                value={draft.presentStatus}
                onChange={(e) => {
                  const status = e.target.value as PresentFittingStatus;
                  setDraft((prev) =>
                    prev
                      ? {
                          ...prev,
                          presentStatus: status,
                          presentLabel:
                            status === 'a_acheter' && !prev.presentLabel
                              ? PRESENT_FITTING_LABELS[prev.presentType]
                              : prev.presentLabel,
                        }
                      : prev
                  );
                }}
                className={`px-2 py-1 text-xs font-medium rounded-md border focus:outline-none ${
                  draft.presentStatus === 'a_acheter'
                    ? 'bg-amber-50 border-amber-300 text-amber-900'
                    : 'bg-white border-slate-300 text-slate-700'
                }`}
              >
                {(Object.keys(PRESENT_STATUS_LABELS) as PresentFittingStatus[]).map((k) => (
                  <option key={k} value={k}>
                    {PRESENT_STATUS_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Filetage / tube présent
                </label>
                <select
                  value={draft.presentType}
                  onChange={(e) =>
                    patchAndSuggest({ presentType: e.target.value as PresentFittingType })
                  }
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#174A86]"
                >
                  {(Object.keys(PRESENT_FITTING_LABELS) as PresentFittingType[]).map((k) => (
                    <option key={k} value={k}>
                      {PRESENT_FITTING_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Quantité présente
                </label>
                <Stepper
                  value={draft.presentQty}
                  onChange={(v) => setDraft({ ...draft, presentQty: v })}
                  onStep={(d) =>
                    setDraft({ ...draft, presentQty: Math.max(1, draft.presentQty + d) })
                  }
                />
              </div>
            </div>

            {draft.presentStatus === 'a_acheter' && (
              <div className="pt-2 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-amber-900 mb-1">
                    Référence catalogue à acheter (optionnel)
                  </label>
                  <select
                    value={draft.presentCatalogId || ''}
                    onChange={(e) => {
                      const item = fittingCatalog.find((c) => c.id === e.target.value);
                      setDraft({
                        ...draft,
                        presentCatalogId: item?.id,
                        presentLabel: item ? item.label : draft.presentLabel,
                      });
                    }}
                    className="w-full px-2 py-1.5 text-xs bg-white border border-amber-300 rounded-md focus:outline-none"
                  >
                    <option value="">Choisir dans le catalogue…</option>
                    {fittingCatalog.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.label} ({item.priceTtc.toFixed(2)} €)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-amber-900 mb-1">
                    Libellé dans la liste d’achat
                  </label>
                  <input
                    type="text"
                    value={draft.presentLabel || ''}
                    onChange={(e) => setDraft({ ...draft, presentLabel: e.target.value })}
                    placeholder="Ex. Robinet extérieur 1/2&quot;"
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-amber-300 rounded-md focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Section 3: Raccord à poser pour se brancher dessus */}
          <div className="rounded-lg border border-slate-200 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wide">
                2. Raccord à poser (multicouche Ø{draft.diameter} → {isInlet ? 'entrée' : 'appareil'})
              </h3>
              <select
                value={draft.adapterStatus}
                onChange={(e) =>
                  setDraft({ ...draft, adapterStatus: e.target.value as AdapterFittingStatus })
                }
                className={`px-2 py-1 text-xs font-medium rounded-md border focus:outline-none ${
                  draft.adapterStatus === 'a_acheter'
                    ? 'bg-blue-50 border-[#174A86]/35 text-[#174A86]'
                    : 'bg-white border-slate-300 text-slate-700'
                }`}
              >
                {(Object.keys(ADAPTER_STATUS_LABELS) as AdapterFittingStatus[]).map((k) => (
                  <option key={k} value={k}>
                    {ADAPTER_STATUS_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>

            {draft.adapterStatus !== 'aucun' && (
              <>
                {/* Smart suggestion box */}
                <div className="rounded-md bg-slate-50 border border-slate-200 p-2.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs min-w-0">
                      <span className="inline-flex items-center gap-1 font-semibold text-[#174A86]">
                        <Sparkles className="w-3.5 h-3.5" />
                        Suggestion ({suggestion.recommended.reason})
                      </span>
                      <p className="text-slate-700 mt-0.5 truncate">
                        {suggestion.recommended.label}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        applySuggestion(
                          suggestion.recommended.label,
                          suggestion.recommended.catalogId,
                          suggestion.recommended.qty
                        )
                      }
                      className="px-2.5 py-1 text-[11px] font-semibold text-white bg-[#174A86] rounded hover:bg-[#123c6e] shrink-0"
                    >
                      Utiliser
                    </button>
                  </div>

                  {suggestion.alternatives.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-200">
                      {suggestion.alternatives.map((alt, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => applySuggestion(alt.label, alt.catalogId, alt.qty)}
                          className="px-2 py-1 text-[11px] text-slate-700 bg-white border border-slate-200 rounded hover:border-[#174A86] hover:text-[#174A86] transition-colors text-left"
                          title={alt.reason}
                        >
                          {alt.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Catalog selector + custom label + qty */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                  <div className="sm:col-span-5">
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Sélectionner dans le catalogue
                    </label>
                    <select
                      value={draft.adapterCatalogId || ''}
                      onChange={(e) => {
                        const item = fittingCatalog.find((c) => c.id === e.target.value);
                        setManualAdapterEdit(true);
                        setDraft({
                          ...draft,
                          adapterCatalogId: item?.id,
                          adapterLabel: item ? item.label : draft.adapterLabel,
                        });
                      }}
                      className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#174A86]"
                    >
                      <option value="">Libellé libre / autre…</option>
                      {fittingCatalog.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.label} ({item.priceTtc.toFixed(2)} €)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-4">
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Raccord retenu
                    </label>
                    <input
                      type="text"
                      value={draft.adapterLabel}
                      onChange={(e) => {
                        setManualAdapterEdit(true);
                        setDraft({ ...draft, adapterLabel: e.target.value });
                      }}
                      placeholder="Ex. Coude applique Ø16 F 1/2&quot;"
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#174A86]"
                    />
                  </div>

                  <div className="sm:col-span-3 flex sm:justify-end">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1 sm:text-right">
                        Quantité
                      </label>
                      <Stepper
                        value={draft.adapterQty}
                        onChange={(v) => setDraft({ ...draft, adapterQty: v })}
                        onStep={(d) =>
                          setDraft({ ...draft, adapterQty: Math.max(1, draft.adapterQty + d) })
                        }
                      />
                    </div>
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Note de pose (optionnel)
              </label>
              <input
                type="text"
                value={draft.notes || ''}
                onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                placeholder="Ex. prévoir joint fibre 15/21, platine double entraxe 150 mm, téflon…"
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#174A86]"
              />
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div>
            {onDelete && (
              <button
                type="button"
                onClick={() => onDelete(draft.id)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 rounded-md"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Supprimer ce point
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
      min={1}
      value={value}
      onChange={(e) => onChange(Math.max(1, Number(e.target.value) || 1))}
      className="w-12 px-1 py-1 text-xs text-center font-mono tabular-nums bg-white border border-slate-300 rounded focus:outline-none focus:border-[#174A86]"
    />
    <button
      type="button"
      onClick={() => onStep(1)}
      className="w-7 h-7 inline-flex items-center justify-center text-slate-600 bg-white border border-slate-200 rounded hover:bg-slate-50"
      aria-label="Augmenter"
    >
      <Plus className="w-3 h-3" />
    </button>
  </div>
);
