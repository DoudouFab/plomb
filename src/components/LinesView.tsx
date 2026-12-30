import React, { useEffect, useMemo, useState } from 'react';
import { LocateFixed, Plus, Search, Trash2 } from 'lucide-react';
import {
  AuditSummary,
  getLineWaterHint,
  getLineZone,
  getReducedDim,
  makeLine,
} from '../data/defaultSchema';
import {
  Collector,
  DIAMETERS,
  Diameter,
  FINISH_LABELS,
  ProjectState,
  TubeFinish,
  WaterLine,
} from '../types/plumbing';

interface LinesViewProps {
  state: ProjectState;
  audit: AuditSummary;
  highlightedLineId: string | null;
  onClearHighlight: () => void;
  onCommit: (next: ProjectState, pushHistory?: boolean) => void;
  onLocateOnSchema: (lineId: string) => void;
}

export const LinesView: React.FC<LinesViewProps> = ({
  state,
  audit,
  highlightedLineId,
  onClearHighlight,
  onCommit,
  onLocateOnSchema,
}) => {
  const [search, setSearch] = useState('');
  const [diameterFilter, setDiameterFilter] = useState<'all' | Diameter>('all');
  const [waterFilter, setWaterFilter] = useState<'all' | 'froid' | 'chaud'>('all');
  const [onlyUnmeasured, setOnlyUnmeasured] = useState(false);
  const [addMetersMap, setAddMetersMap] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!highlightedLineId) return;
    const row = document.getElementById(`line-row-${highlightedLineId}`);
    if (row) {
      row.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    const t = setTimeout(onClearHighlight, 3500);
    return () => clearTimeout(t);
  }, [highlightedLineId, onClearHighlight]);

  const linkedIdsOnSchema = useMemo(() => {
    const s = new Set<string>();
    state.D.forEach((el) => {
      if (el.t === 'p' && el.l) s.add(el.l);
    });
    return s;
  }, [state.D]);

  const filteredLines = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.S.L.filter((l) => {
      if (diameterFilter !== 'all' && l.d !== diameterFilter) return false;
      if (onlyUnmeasured && (Number(l.m) || 0) > 0) return false;
      if (waterFilter !== 'all') {
        const hint = getLineWaterHint(l);
        if (waterFilter === 'chaud' && hint === 'froid') return false;
        if (waterFilter === 'froid' && hint === 'chaud') return false;
      }
      if (q) {
        const hay = `${l.n} ${l.id} ${getLineZone(l)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [state.S.L, search, diameterFilter, waterFilter, onlyUnmeasured]);

  const filteredTotals = useMemo(() => {
    return filteredLines.reduce(
      (acc, l) => {
        acc.m += Number(l.m) || 0;
        acc.ce += Number(l.ce) || 0;
        acc.cr += Number(l.cr) || 0;
        acc.te += Number(l.te) || 0;
        acc.tr += Number(l.tr) || 0;
        return acc;
      },
      { m: 0, ce: 0, cr: 0, te: 0, tr: 0 }
    );
  }, [filteredLines]);

  const progressPct =
    audit.linesTotal > 0 ? Math.round((audit.linesWithMeters / audit.linesTotal) * 100) : 0;

  const updateLine = (id: string, patch: Partial<WaterLine>, pushHistory = false) => {
    onCommit(
      {
        ...state,
        S: {
          ...state.S,
          L: state.S.L.map((l) => (l.id === id ? { ...l, ...patch } : l)),
        },
      },
      pushHistory
    );
  };

  const applyQuickAddMeters = (line: WaterLine) => {
    const raw = addMetersMap[line.id];
    const delta = parseFloat((raw || '').replace(',', '.'));
    if (!delta || Number.isNaN(delta)) return;
    const nextM = Math.max(0, Math.round((Number(line.m) + delta) * 100) / 100);
    updateLine(line.id, { m: nextM }, true);
    setAddMetersMap((prev) => ({ ...prev, [line.id]: '' }));
  };

  const addNewLine = () => {
    const id = 'l' + Date.now();
    onCommit(
      {
        ...state,
        S: {
          ...state.S,
          L: [...state.S.L, makeLine(id, 'Nouvelle ligne', '16')],
        },
      },
      true
    );
  };

  const deleteLine = (id: string) => {
    onCommit(
      {
        ...state,
        S: {
          ...state.S,
          L: state.S.L.filter((l) => l.id !== id),
        },
      },
      true
    );
  };

  const updateCollector = (id: string, patch: Partial<Collector>, pushHistory = false) => {
    onCommit(
      {
        ...state,
        S: {
          ...state.S,
          C: state.S.C.map((c) => (c.id === id ? { ...c, ...patch } : c)),
        },
      },
      pushHistory
    );
  };

  const addCollector = () => {
    const id = 'c' + Date.now();
    onCommit(
      {
        ...state,
        S: {
          ...state.S,
          C: [
            ...state.S.C,
            { id, n: 'Nouveau collecteur', v: 3, d: '20', f: 'froid', q: 1 },
          ],
        },
      },
      true
    );
  };

  const deleteCollector = (id: string) => {
    onCommit(
      {
        ...state,
        S: {
          ...state.S,
          C: state.S.C.filter((c) => c.id !== id),
        },
      },
      true
    );
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[#F8FAFC]">
      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Top summary strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
          <SummaryCell label="Total mètres" value={`${audit.totalMeters} m`} />
          <SummaryCell
            label="Tube Ø16"
            value={`${Math.round(audit.metersByDiameter['16'] * 100) / 100} m`}
          />
          <SummaryCell
            label="Tube Ø20"
            value={`${Math.round(audit.metersByDiameter['20'] * 100) / 100} m`}
          />
          <SummaryCell
            label="Tube Ø26"
            value={`${Math.round(audit.metersByDiameter['26'] * 100) / 100} m`}
          />
          <div className="bg-white border border-slate-200 rounded-lg px-3.5 py-2.5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Lignes saisies</span>
              <span className="font-mono tabular-nums">{progressPct}%</span>
            </div>
            <div className="mt-0.5 text-base font-semibold font-mono tabular-nums text-slate-900">
              {audit.linesWithMeters} / {audit.linesTotal}
            </div>
            <div className="mt-1.5 h-1 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#174A86] transition-all duration-200"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
          <SummaryCell label="Collecteurs" value={`${audit.collectorsCount} pc`} />
        </div>

        {/* Lines section */}
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Lignes d’alimentation et raccords
              </h2>
              <p className="text-xs text-slate-500">
                Les longueurs et diamètres mettent immédiatement à jour le schéma et la liste d’achat.
              </p>
            </div>
            <button
              type="button"
              onClick={addNewLine}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#174A86] rounded-md hover:bg-[#123c6e] whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Nouvelle ligne
            </button>
          </div>

          {/* Search & filters */}
          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher une ligne ou pièce…"
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#174A86]/20"
              />
            </div>

            <div className="inline-flex items-center p-0.5 bg-slate-200/70 rounded-md">
              {(['all', '16', '20', '26', '32'] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDiameterFilter(d)}
                  className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap transition-colors ${
                    diameterFilter === d
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {d === 'all' ? 'Tous Ø' : `Ø${d}`}
                </button>
              ))}
            </div>

            <div className="inline-flex items-center p-0.5 bg-slate-200/70 rounded-md">
              {(
                [
                  ['all', 'Toutes'],
                  ['froid', 'Froid'],
                  ['chaud', 'Chaud'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setWaterFilter(val)}
                  className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap transition-colors ${
                    waterFilter === val
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none ml-auto">
              <input
                type="checkbox"
                checked={onlyUnmeasured}
                onChange={(e) => setOnlyUnmeasured(e.target.checked)}
                className="w-3.5 h-3.5 rounded border-slate-300 text-[#174A86]"
              />
              À mesurer seulement (0 m)
            </label>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse min-w-[1080px]">
              <thead>
                <tr className="bg-slate-50/70 text-slate-500 border-b border-slate-200">
                  <th className="px-3 py-2 text-left font-medium">Zone</th>
                  <th className="px-3 py-2 text-left font-medium">Ligne</th>
                  <th className="px-2 py-2 text-left font-medium">Ø</th>
                  <th className="px-2 py-2 text-left font-medium">Finition</th>
                  <th className="px-2 py-2 text-right font-medium">Mètres</th>
                  <th className="px-2 py-2 text-left font-medium">Ajouter m</th>
                  <th className="px-2 py-2 text-right font-medium">Coudes ég.</th>
                  <th className="px-2 py-2 text-left font-medium">Coudes réd.</th>
                  <th className="px-2 py-2 text-right font-medium">Tés ég.</th>
                  <th className="px-2 py-2 text-left font-medium">Tés réd.</th>
                  <th className="px-2 py-2 text-center font-medium w-16">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLines.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="px-4 py-8 text-center text-slate-500">
                      Aucune ligne ne correspond à vos filtres.
                    </td>
                  </tr>
                ) : (
                  filteredLines.map((line) => {
                    const isHl = highlightedLineId === line.id;
                    const waterHint = getLineWaterHint(line);
                    const hasOnSchema = linkedIdsOnSchema.has(line.id);
                    return (
                      <tr
                        key={line.id}
                        id={`line-row-${line.id}`}
                        className={`transition-colors ${
                          isHl ? 'bg-amber-50' : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <td className="px-3 py-1.5 text-slate-500 whitespace-nowrap">
                          <span>{getLineZone(line)}</span>
                          <span className="mx-1 text-slate-300">·</span>
                          <span
                            className={
                              waterHint === 'chaud'
                                ? 'text-[#C83228]'
                                : waterHint === 'mixte'
                                ? 'text-slate-600'
                                : 'text-[#174A86]'
                            }
                          >
                            {waterHint === 'chaud' ? 'EC' : waterHint === 'mixte' ? 'EF/EC' : 'EF'}
                          </span>
                        </td>
                        <td className="px-3 py-1.5">
                          <input
                            type="text"
                            value={line.n}
                            onChange={(e) => updateLine(line.id, { n: e.target.value })}
                            className="w-full min-w-[140px] px-2 py-1 text-xs font-medium text-slate-900 bg-transparent border border-transparent hover:border-slate-200 focus:bg-white focus:border-[#174A86] rounded focus:outline-none"
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <select
                            value={line.d}
                            onChange={(e) =>
                              updateLine(line.id, { d: e.target.value as Diameter }, true)
                            }
                            className="px-1.5 py-1 text-xs font-mono bg-white border border-slate-200 rounded focus:outline-none focus:border-[#174A86]"
                          >
                            {DIAMETERS.map((d) => (
                              <option key={d} value={d}>
                                Ø{d}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-2 py-1.5">
                          <select
                            value={line.finish || ''}
                            onChange={(e) =>
                              updateLine(
                                line.id,
                                {
                                  finish: e.target.value
                                    ? (e.target.value as TubeFinish)
                                    : undefined,
                                },
                                true
                              )
                            }
                            className="px-1.5 py-1 text-xs bg-white border border-slate-200 rounded focus:outline-none focus:border-[#174A86]"
                          >
                            <option value="">Défaut</option>
                            {(['nu', 'gaine', 'isole'] as TubeFinish[]).map((f) => (
                              <option key={f} value={f}>
                                {FINISH_LABELS[f]}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-2 py-1.5 text-right">
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={line.m}
                            onChange={(e) =>
                              updateLine(line.id, {
                                m: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className={`w-16 px-1.5 py-1 text-xs text-right font-mono tabular-nums bg-white border rounded focus:outline-none focus:border-[#174A86] ${
                              (Number(line.m) || 0) === 0
                                ? 'border-amber-200 text-amber-900'
                                : 'border-slate-200 text-slate-900'
                            }`}
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <div className="inline-flex items-center gap-1">
                            <input
                              type="number"
                              min={0}
                              step="any"
                              placeholder="+ m"
                              value={addMetersMap[line.id] || ''}
                              onChange={(e) =>
                                setAddMetersMap((prev) => ({
                                  ...prev,
                                  [line.id]: e.target.value,
                                }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') applyQuickAddMeters(line);
                              }}
                              className="w-14 px-1.5 py-1 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded focus:outline-none focus:border-[#174A86]"
                            />
                            <button
                              type="button"
                              onClick={() => applyQuickAddMeters(line)}
                              className="px-1.5 py-1 text-xs font-medium text-[#174A86] bg-slate-100 hover:bg-slate-200 rounded"
                              title="Additionner"
                            >
                              +
                            </button>
                          </div>
                        </td>
                        <td className="px-2 py-1.5 text-right">
                          <input
                            type="number"
                            min={0}
                            value={line.ce}
                            onChange={(e) =>
                              updateLine(line.id, {
                                ce: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-12 px-1.5 py-1 text-xs text-right font-mono tabular-nums bg-white border border-slate-200 rounded focus:outline-none focus:border-[#174A86]"
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <div className="inline-flex items-center gap-1">
                            <input
                              type="number"
                              min={0}
                              value={line.cr}
                              onChange={(e) =>
                                updateLine(line.id, {
                                  cr: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className="w-11 px-1.5 py-1 text-xs text-right font-mono tabular-nums bg-white border border-slate-200 rounded"
                            />
                            <input
                              type="text"
                              value={line.crd}
                              placeholder={getReducedDim(line, 'cr')}
                              onChange={(e) => updateLine(line.id, { crd: e.target.value })}
                              className="w-16 px-1.5 py-1 text-xs font-mono bg-white border border-slate-200 rounded"
                              title="Dimensions du coude réduit"
                            />
                          </div>
                        </td>
                        <td className="px-2 py-1.5 text-right">
                          <input
                            type="number"
                            min={0}
                            value={line.te}
                            onChange={(e) =>
                              updateLine(line.id, {
                                te: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-12 px-1.5 py-1 text-xs text-right font-mono tabular-nums bg-white border border-slate-200 rounded"
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <div className="inline-flex items-center gap-1">
                            <input
                              type="number"
                              min={0}
                              value={line.tr}
                              onChange={(e) =>
                                updateLine(line.id, {
                                  tr: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className="w-11 px-1.5 py-1 text-xs text-right font-mono tabular-nums bg-white border border-slate-200 rounded"
                            />
                            <input
                              type="text"
                              value={line.trd}
                              placeholder={getReducedDim(line, 'tr')}
                              onChange={(e) => updateLine(line.id, { trd: e.target.value })}
                              className="w-20 px-1.5 py-1 text-xs font-mono bg-white border border-slate-200 rounded"
                              title="Dimensions du té réduit"
                            />
                          </div>
                        </td>
                        <td className="px-2 py-1.5 text-center">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onLocateOnSchema(line.id)}
                              disabled={!hasOnSchema}
                              className="p-1 text-slate-400 hover:text-[#174A86] disabled:opacity-25 disabled:cursor-not-allowed rounded"
                              title={
                                hasOnSchema
                                  ? 'Localiser sur le schéma'
                                  : 'Non reliée à un tracé du schéma'
                              }
                            >
                              <LocateFixed className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteLine(line.id)}
                              className="p-1 text-slate-400 hover:text-red-600 rounded"
                              title="Supprimer cette ligne"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              {filteredLines.length > 0 && (
                <tfoot>
                  <tr className="bg-slate-50 border-t border-slate-200 font-semibold text-slate-900">
                    <td colSpan={4} className="px-3 py-2 text-xs">
                      Total ({filteredLines.length} ligne{filteredLines.length > 1 ? 's' : ''})
                    </td>
                    <td className="px-2 py-2 text-right font-mono tabular-nums">
                      {Math.round(filteredTotals.m * 100) / 100} m
                    </td>
                    <td className="px-2 py-2" />
                    <td className="px-2 py-2 text-right font-mono tabular-nums">
                      {filteredTotals.ce}
                    </td>
                    <td className="px-2 py-2 font-mono tabular-nums pl-4">
                      {filteredTotals.cr}
                    </td>
                    <td className="px-2 py-2 text-right font-mono tabular-nums">
                      {filteredTotals.te}
                    </td>
                    <td className="px-2 py-2 font-mono tabular-nums pl-4">
                      {filteredTotals.tr}
                    </td>
                    <td className="px-2 py-2" />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </section>

        {/* Collectors section */}
        <div className="grid grid-cols-1 xl:grid-cols-[1fr_320px] gap-6">
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Collecteurs et nourrices
                </h2>
                <p className="text-xs text-slate-500">
                  Le nombre de voies met à jour automatiquement les étiquettes sur le schéma.
                </p>
              </div>
              <button
                type="button"
                onClick={addCollector}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Ajouter
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50/70 text-slate-500 border-b border-slate-200">
                    <th className="px-3 py-2 text-left font-medium">Emplacement</th>
                    <th className="px-3 py-2 text-right font-medium">Voies</th>
                    <th className="px-3 py-2 text-right font-medium">Vannes liées</th>
                    <th className="px-3 py-2 text-left font-medium">Entrée Ø</th>
                    <th className="px-3 py-2 text-left font-medium">Eau</th>
                    <th className="px-3 py-2 text-right font-medium">Quantité</th>
                    <th className="px-2 py-2 w-9"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {state.S.C.map((col) => {
                    const linkedValves = audit.valveCountByCollector[col.id] || 0;
                    const overflow = linkedValves > col.v;
                    return (
                    <tr key={col.id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-1.5">
                        <input
                          type="text"
                          value={col.n}
                          onChange={(e) => updateCollector(col.id, { n: e.target.value })}
                          className="w-full px-2 py-1 text-xs font-medium text-slate-900 bg-transparent border border-transparent hover:border-slate-200 focus:bg-white focus:border-[#174A86] rounded focus:outline-none"
                        />
                      </td>
                      <td className="px-3 py-1.5 text-right">
                        <input
                          type="number"
                          min={2}
                          max={12}
                          value={col.v}
                          onChange={(e) =>
                            updateCollector(
                              col.id,
                              { v: Math.max(1, Number(e.target.value) || 1) },
                              true
                            )
                          }
                          className="w-14 px-1.5 py-1 text-xs text-right font-mono tabular-nums bg-white border border-slate-200 rounded"
                        />
                      </td>
                      <td
                        className={`px-3 py-1.5 text-right font-mono tabular-nums whitespace-nowrap ${
                          overflow
                            ? 'text-amber-700 font-semibold'
                            : linkedValves > 0
                            ? 'text-[#174A86]'
                            : 'text-slate-400'
                        }`}
                        title={
                          overflow
                            ? 'Plus de vannes liées que de voies sur ce collecteur'
                            : 'Vannes rattachées sur le schéma'
                        }
                      >
                        {linkedValves}/{col.v}
                      </td>
                      <td className="px-3 py-1.5">
                        <select
                          value={col.d}
                          onChange={(e) =>
                            updateCollector(col.id, { d: e.target.value as Diameter }, true)
                          }
                          className="px-1.5 py-1 text-xs font-mono bg-white border border-slate-200 rounded"
                        >
                          {DIAMETERS.map((d) => (
                            <option key={d} value={d}>
                              Ø{d}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-3 py-1.5">
                        <select
                          value={col.f}
                          onChange={(e) =>
                            updateCollector(
                              col.id,
                              { f: e.target.value as 'froid' | 'chaud' },
                              true
                            )
                          }
                          className={`px-2 py-1 text-xs font-medium bg-white border border-slate-200 rounded ${
                            col.f === 'chaud' ? 'text-[#C83228]' : 'text-[#174A86]'
                          }`}
                        >
                          <option value="froid">Froid</option>
                          <option value="chaud">Chaud</option>
                        </select>
                      </td>
                      <td className="px-3 py-1.5 text-right">
                        <input
                          type="number"
                          min={0}
                          value={col.q}
                          onChange={(e) =>
                            updateCollector(col.id, {
                              q: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-14 px-1.5 py-1 text-xs text-right font-mono tabular-nums bg-white border border-slate-200 rounded"
                        />
                      </td>
                      <td className="px-2 py-1.5 text-center">
                        <button
                          type="button"
                          onClick={() => deleteCollector(col.id)}
                          className="p-1 text-slate-400 hover:text-red-600 rounded"
                          title="Supprimer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <aside className="bg-white border border-slate-200 rounded-lg p-4 h-fit">
            <h3 className="text-sm font-semibold text-slate-900 mb-1">
              Comparaison croquis papier
            </h3>
            <p className="text-xs text-slate-500 mb-3">
              Totaux inscrits en haut à gauche de la photo manuscrite.
            </p>
            <table className="w-full text-xs">
              <thead>
                <tr className="text-slate-500 border-b border-slate-200">
                  <th className="py-1.5 text-left font-medium">Voies</th>
                  <th className="py-1.5 text-right font-medium">Papier</th>
                  <th className="py-1.5 text-right font-medium">Actuel</th>
                  <th className="py-1.5 text-right font-medium">Écart</th>
                </tr>
              </thead>
              <tbody className="font-mono tabular-nums divide-y divide-slate-100">
                {audit.collectorComparison.map((r) => (
                  <tr key={r.ways}>
                    <td className="py-2 text-slate-800">{r.ways} voies</td>
                    <td className="py-2 text-right text-slate-500">{r.handDrawn}</td>
                    <td className="py-2 text-right font-medium text-slate-900">{r.current}</td>
                    <td
                      className={`py-2 text-right font-medium ${
                        r.diff === 0
                          ? 'text-emerald-700'
                          : r.diff > 0
                          ? 'text-[#174A86]'
                          : 'text-amber-700'
                      }`}
                    >
                      {r.diff === 0 ? 'OK' : r.diff > 0 ? `+${r.diff}` : r.diff}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </aside>
        </div>
      </div>
    </div>
  );
};

const SummaryCell: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="bg-white border border-slate-200 rounded-lg px-3.5 py-2.5">
    <div className="text-xs text-slate-500">{label}</div>
    <div className="mt-0.5 text-base font-semibold font-mono tabular-nums text-slate-900">
      {value}
    </div>
  </div>
);
