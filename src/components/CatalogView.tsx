import React, { useMemo, useRef, useState } from 'react';
import {
  Download,
  ExternalLink,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  DEFAULT_CATALOG,
  DP_BASE,
  dpSearchUrl,
} from '../data/catalog';
import {
  CatalogCategory,
  CatalogItem,
  DIAMETERS,
  Diameter,
} from '../types/plumbing';
import { downloadBlob } from '../utils/export';

interface CatalogViewProps {
  catalog: CatalogItem[];
  onChangeCatalog: (next: CatalogItem[]) => void;
}

export const CatalogView: React.FC<CatalogViewProps> = ({
  catalog,
  onChangeCatalog,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | CatalogCategory>('all');
  const [diameterFilter, setDiameterFilter] = useState<'all' | Diameter>('all');
  const [onlyEdited, setOnlyEdited] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (diameterFilter !== 'all' && item.diameter !== diameterFilter) return false;
      if (onlyEdited && !item.isPriceEdited && !item.isCustom) return false;
      if (q) {
        const hay = `${item.sku} ${item.label} ${item.dimensions || ''} ${item.diameter || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [catalog, search, categoryFilter, diameterFilter, onlyEdited]);

  const updateItem = (id: string, patch: Partial<CatalogItem>) => {
    onChangeCatalog(
      catalog.map((c) =>
        c.id === id
          ? {
              ...c,
              ...patch,
              isPriceEdited:
                patch.priceTtc !== undefined ? true : c.isPriceEdited,
              sourceNote:
                patch.priceTtc !== undefined
                  ? 'Prix saisi manuellement'
                  : c.sourceNote,
            }
          : c
      )
    );
  };

  const addItem = () => {
    const id = 'custom-' + Date.now();
    onChangeCatalog([
      {
        id,
        sku: 'DP-PERSO',
        label: 'Nouvel article Discount-Plomberie',
        category: categoryFilter === 'all' ? 'raccord' : categoryFilter,
        diameter: diameterFilter === 'all' ? '16' : diameterFilter,
        priceTtc: 0,
        unit: 'pc',
        url: dpSearchUrl('multicouche'),
        sourceNote: 'Référence ajoutée manuellement',
        isCustom: true,
        isPriceEdited: true,
      },
      ...catalog,
    ]);
  };

  const deleteItem = (id: string) => {
    onChangeCatalog(catalog.filter((c) => c.id !== id));
  };

  const handleExportCatalog = () => {
    downloadBlob(
      'catalogue_discount_plomberie.json',
      JSON.stringify(catalog, null, 2),
      'application/json'
    );
    setMsg('Catalogue exporté en JSON.');
    setTimeout(() => setMsg(null), 2500);
  };

  const handleImportCatalog = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!Array.isArray(parsed) || !parsed.length) throw new Error();
      onChangeCatalog(parsed as CatalogItem[]);
      setMsg(`${parsed.length} références importées.`);
    } catch {
      setMsg('Fichier JSON invalide.');
    }
    setTimeout(() => setMsg(null), 3000);
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[#F8FAFC]">
      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-6 space-y-5">
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Base de données Discount-Plomberie
              </h2>
              <p className="text-xs text-slate-500">
                Références, prix TTC et liens directs modifiables localement pour chiffrer votre
                liste d’achat.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {msg && (
                <span className="text-xs font-medium text-emerald-700 mr-1">{msg}</span>
              )}
              <button
                type="button"
                onClick={handleExportCatalog}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Export JSON
              </button>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                Import JSON
              </button>
              <button
                type="button"
                onClick={() => {
                  onChangeCatalog(DEFAULT_CATALOG);
                  setMsg('Prix indicatifs restaurés.');
                  setTimeout(() => setMsg(null), 2500);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Défaut
              </button>
              <button
                type="button"
                onClick={addItem}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#174A86] rounded-md hover:bg-[#123c6e] whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Ajouter
              </button>
              <input
                ref={fileRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={handleImportCatalog}
              />
            </div>
          </div>

          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Rechercher SKU, Ø, désignation…"
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#174A86]/20"
                />
              </div>

              <div className="inline-flex flex-wrap items-center p-0.5 bg-slate-200/70 rounded-md">
                <button
                  type="button"
                  onClick={() => setCategoryFilter('all')}
                  className={`px-2 py-1 text-xs font-medium rounded whitespace-nowrap ${
                    categoryFilter === 'all'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Toutes
                </button>
                {(Object.keys(CATEGORY_LABELS) as CatalogCategory[]).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`px-2 py-1 text-xs font-medium rounded whitespace-nowrap ${
                      categoryFilter === cat
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {CATEGORY_LABELS[cat].split(' ')[0]}
                  </button>
                ))}
              </div>

              <select
                value={diameterFilter}
                onChange={(e) => setDiameterFilter(e.target.value as 'all' | Diameter)}
                className="px-2 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-md"
              >
                <option value="all">Tous Ø</option>
                {DIAMETERS.map((d) => (
                  <option key={d} value={d}>
                    Ø{d}
                  </option>
                ))}
              </select>

              <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={onlyEdited}
                  onChange={(e) => setOnlyEdited(e.target.checked)}
                  className="w-3.5 h-3.5 rounded border-slate-300 text-[#174A86]"
                />
                Modifiés
              </label>
            </div>

            <a
              href={DP_BASE}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-[#174A86] hover:underline whitespace-nowrap"
            >
              discount-plomberie.com
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse min-w-[960px]">
              <thead>
                <tr className="bg-slate-50/70 text-slate-500 border-b border-slate-200">
                  <th className="px-3 py-2 text-left font-medium w-32">Référence</th>
                  <th className="px-3 py-2 text-left font-medium">Désignation</th>
                  <th className="px-2 py-2 text-left font-medium w-24">Catégorie</th>
                  <th className="px-2 py-2 text-left font-medium w-20">Ø</th>
                  <th className="px-2 py-2 text-right font-medium w-32">Prix TTC (€)</th>
                  <th className="px-3 py-2 text-left font-medium w-48">Source / lien</th>
                  <th className="px-2 py-2 w-10"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                      Aucune référence ne correspond à votre recherche.
                    </td>
                  </tr>
                ) : (
                  filtered.map((item) => {
                    const pricePerMeter =
                      item.category === 'tube' && item.coilLength
                        ? (item.priceTtc / item.coilLength).toFixed(2).replace('.', ',')
                        : null;
                    return (
                      <tr key={item.id} className="hover:bg-slate-50/60">
                        <td className="px-3 py-1.5">
                          <input
                            type="text"
                            value={item.sku}
                            onChange={(e) => updateItem(item.id, { sku: e.target.value })}
                            className="w-full px-1.5 py-1 text-xs font-mono bg-transparent border border-transparent hover:border-slate-200 focus:bg-white focus:border-[#174A86] rounded focus:outline-none"
                          />
                        </td>
                        <td className="px-3 py-1.5">
                          <input
                            type="text"
                            value={item.label}
                            onChange={(e) => updateItem(item.id, { label: e.target.value })}
                            className="w-full px-1.5 py-1 text-xs font-medium text-slate-900 bg-transparent border border-transparent hover:border-slate-200 focus:bg-white focus:border-[#174A86] rounded focus:outline-none"
                          />
                        </td>
                        <td className="px-2 py-1.5 text-slate-500 whitespace-nowrap">
                          {CATEGORY_LABELS[item.category].split(' ')[0]}
                        </td>
                        <td className="px-2 py-1.5">
                          <select
                            value={item.diameter || ''}
                            onChange={(e) =>
                              updateItem(item.id, {
                                diameter: (e.target.value as Diameter) || undefined,
                              })
                            }
                            className="px-1.5 py-1 text-xs font-mono bg-white border border-slate-200 rounded"
                          >
                            <option value="">—</option>
                            {DIAMETERS.map((d) => (
                              <option key={d} value={d}>
                                Ø{d}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-2 py-1.5 text-right">
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={item.priceTtc}
                            onChange={(e) =>
                              updateItem(item.id, {
                                priceTtc: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-20 px-1.5 py-1 text-xs text-right font-mono tabular-nums bg-white border border-slate-200 rounded focus:outline-none focus:border-[#174A86]"
                          />
                          {pricePerMeter && (
                            <div className="text-[11px] font-mono tabular-nums text-slate-400 mt-0.5 pr-1">
                              {pricePerMeter} €/m
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`truncate text-[11px] ${
                                item.isPriceEdited
                                  ? 'text-[#174A86] font-medium'
                                  : 'text-slate-500'
                              }`}
                              title={item.sourceNote}
                            >
                              {item.isPriceEdited ? 'Modifié' : 'Indicatif'}
                            </span>
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[#174A86] hover:underline shrink-0"
                            >
                              Voir
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        </td>
                        <td className="px-2 py-1.5 text-center">
                          <button
                            type="button"
                            onClick={() => deleteItem(item.id)}
                            className="p-1 text-slate-400 hover:text-red-600 rounded"
                            title="Supprimer cette référence"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
