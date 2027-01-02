import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Minus,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  DP_BASE,
  computeCoilPlan,
  dpSearchUrl,
  getSchellValveForOutlet,
  matchCatalogItem,
} from '../data/catalog';
import { AuditSummary, getReducedDim } from '../data/defaultSchema';
import {
  CatalogCategory,
  CatalogItem,
  DEFAULT_PREFS,
  Diameter,
  ExtraItem,
  FINISH_LABELS,
  MOUNTING_LABELS,
  PRESENT_FITTING_LABELS,
  ProjectState,
  ShoppingPrefs,
  TubeFinish,
} from '../types/plumbing';
import { CsvRow, exportShoppingListCsv } from '../utils/export';

interface ShoppingListViewProps {
  state: ProjectState;
  audit: AuditSummary;
  catalog: CatalogItem[];
  onCommit: (next: ProjectState, pushHistory?: boolean) => void;
  onOpenCatalog: () => void;
}

interface ComputedLine {
  key: string;
  category: CatalogCategory;
  needLabel: string;
  rawQty: number;
  rawUnit: string;
  purchaseQty: number;
  ownedQty: number;
  buyQty: number;
  purchaseUnit: string;
  helperNote?: string;
  matchedItem?: CatalogItem;
  candidates: CatalogItem[];
  unitPriceTtc: number;
  subtotalTtc: number;
  ownedValueTtc: number;
  bought: boolean;
  url: string;
  isPriceCustom: boolean;
}

export const ShoppingListView: React.FC<ShoppingListViewProps> = ({
  state,
  audit,
  catalog,
  onCommit,
  onOpenCatalog,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'todo' | 'done'>('all');
  const [copied, setCopied] = useState(false);

  const prefs: ShoppingPrefs = {
    ...DEFAULT_PREFS,
    ...(state.S.prefs || {}),
  };

  const updatePrefs = (patch: Partial<ShoppingPrefs>) => {
    onCommit(
      {
        ...state,
        S: {
          ...state.S,
          prefs: { ...prefs, ...patch },
        },
      },
      false
    );
  };

  const toggleBought = (key: string, checked: boolean) => {
    onCommit(
      {
        ...state,
        S: {
          ...state.S,
          ok: { ...state.S.ok, [key]: checked },
        },
      },
      true
    );
  };

  const computedItems = useMemo<ComputedLine[]>(() => {
    const lines: ComputedLine[] = [];

    // 1. Tubes grouped by (diameter, finish)
    const tubeMeters = new Map<string, { d: Diameter; finish: TubeFinish; m: number }>();
    for (const l of state.S.L) {
      const m = Number(l.m) || 0;
      if (m <= 0) continue;
      const finish = l.finish || prefs.defaultFinish;
      const mapKey = `${l.d}|${finish}`;
      const existing = tubeMeters.get(mapKey);
      if (existing) existing.m += m;
      else tubeMeters.set(mapKey, { d: l.d, finish, m });
    }

    Array.from(tubeMeters.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .forEach(([, info]) => {
        const key = `Tube multicouche ${FINISH_LABELS[info.finish]} Ø${info.d}`;
        const neededWithMargin =
          Math.round(info.m * (1 + prefs.wasteMarginPct / 100) * 100) / 100;
        const overrideId = prefs.catalogOverrides[key];
        const candidates = catalog.filter(
          (c) => c.category === 'tube' && c.diameter === info.d
        );
        let chosenItem = overrideId
          ? catalog.find((c) => c.id === overrideId)
          : undefined;
        let coilSummary = '';
        let purchaseQty = 1;
        let purchaseUnit = 'couronne';

        if (chosenItem && chosenItem.coilLength) {
          purchaseQty = Math.max(1, Math.ceil(neededWithMargin / chosenItem.coilLength));
          const totalM = purchaseQty * chosenItem.coilLength;
          coilSummary = `${purchaseQty} × ${chosenItem.coilLength} m (${totalM} m fournis, chute ${Math.round((totalM - neededWithMargin) * 100) / 100} m)`;
        } else {
          const plan = computeCoilPlan(
            catalog,
            info.d,
            info.finish,
            neededWithMargin,
            prefs.coilPreference
          );
          if (plan) {
            chosenItem = plan.item;
            purchaseQty = plan.coilsCount;
            coilSummary = plan.summaryText;
          } else {
            purchaseQty = Math.ceil(neededWithMargin);
            purchaseUnit = 'm';
          }
        }

        const customPrice = prefs.customUnitPrices[key];
        const unitPriceTtc =
          customPrice !== undefined ? customPrice : chosenItem?.priceTtc ?? 0;

        lines.push({
          key,
          category: 'tube',
          needLabel: key,
          rawQty: Math.round(info.m * 100) / 100,
          rawUnit: 'm',
          purchaseQty,
          ownedQty: 0,
          buyQty: purchaseQty,
          purchaseUnit,
          helperNote:
            prefs.wasteMarginPct > 0
              ? `Besoin avec +${prefs.wasteMarginPct}% : ${neededWithMargin} m · ${coilSummary}`
              : coilSummary,
          matchedItem: chosenItem,
          candidates,
          unitPriceTtc,
          subtotalTtc: Math.round(purchaseQty * unitPriceTtc * 100) / 100,
          ownedValueTtc: 0,
          bought: Boolean(state.S.ok[key]),
          url: chosenItem?.url || dpSearchUrl(key),
          isPriceCustom: customPrice !== undefined,
        });
      });

    // 2. Fittings (Coudes & Tés)
    const fittings = new Map<
      string,
      { category: 'coude' | 'te'; d: Diameter; dims?: string; q: number }
    >();
    const addFitting = (
      label: string,
      category: 'coude' | 'te',
      d: Diameter,
      q: number,
      dims?: string
    ) => {
      if (q <= 0) return;
      const cur = fittings.get(label);
      if (cur) cur.q += q;
      else fittings.set(label, { category, d, dims, q });
    };

    for (const l of state.S.L) {
      addFitting(`Coude égal Ø${l.d}`, 'coude', l.d, Number(l.ce) || 0, l.d);
      const crDim = getReducedDim(l, 'cr');
      addFitting(`Coude réduit ${crDim}`, 'coude', l.d, Number(l.cr) || 0, crDim);
      addFitting(`Té égal Ø${l.d}`, 'te', l.d, Number(l.te) || 0, `${l.d}×${l.d}×${l.d}`);
      const trDim = getReducedDim(l, 'tr');
      addFitting(`Té réduit ${trDim}`, 'te', l.d, Number(l.tr) || 0, trDim);
    }

    Array.from(fittings.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .forEach(([key, f]) => {
        const candidates = catalog.filter((c) => c.category === f.category);
        const matchedItem = matchCatalogItem(catalog, {
          category: f.category,
          diameter: f.d,
          dimensions: f.dims,
          overrideId: prefs.catalogOverrides[key],
        });
        const customPrice = prefs.customUnitPrices[key];
        const unitPriceTtc =
          customPrice !== undefined ? customPrice : matchedItem?.priceTtc ?? 0;

        lines.push({
          key,
          category: f.category,
          needLabel: key,
          rawQty: f.q,
          rawUnit: 'pc',
          purchaseQty: f.q,
          ownedQty: 0,
          buyQty: f.q,
          purchaseUnit: 'pc',
          matchedItem,
          candidates,
          unitPriceTtc,
          subtotalTtc: Math.round(f.q * unitPriceTtc * 100) / 100,
          ownedValueTtc: 0,
          bought: Boolean(state.S.ok[key]),
          url: matchedItem?.url || dpSearchUrl(`${key} multicouche sertir`),
          isPriceCustom: customPrice !== undefined,
        });
      });

    // 3. Collectors
    const cols = new Map<string, { v: number; d: Diameter; f: 'froid' | 'chaud'; q: number }>();
    for (const c of state.S.C) {
      const q = Number(c.q) || 0;
      if (q <= 0) continue;
      const key = `Collecteur ${c.v} voies Ø${c.d} (${c.f})`;
      const cur = cols.get(key);
      if (cur) cur.q += q;
      else cols.set(key, { v: c.v, d: c.d, f: c.f, q });
    }

    Array.from(cols.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .forEach(([key, c]) => {
        const candidates = catalog.filter((item) => item.category === 'collecteur');
        const matchedItem = matchCatalogItem(catalog, {
          category: 'collecteur',
          diameter: c.d,
          ways: c.v,
          overrideId: prefs.catalogOverrides[key],
        });
        const customPrice = prefs.customUnitPrices[key];
        const unitPriceTtc =
          customPrice !== undefined ? customPrice : matchedItem?.priceTtc ?? 0;

        lines.push({
          key,
          category: 'collecteur',
          needLabel: key,
          rawQty: c.q,
          rawUnit: 'pc',
          purchaseQty: c.q,
          ownedQty: 0,
          buyQty: c.q,
          purchaseUnit: 'pc',
          matchedItem,
          candidates,
          unitPriceTtc,
          subtotalTtc: Math.round(c.q * unitPriceTtc * 100) / 100,
          ownedValueTtc: 0,
          bought: Boolean(state.S.ok[key]),
          url: matchedItem?.url || dpSearchUrl(`collecteur laiton vanne ${c.v} voies`),
          isPriceCustom: customPrice !== undefined,
        });
      });

    // 4. Standalone valves ONLY (valves linked to a collector are already included in the brass collector)
    if (audit.valvesStandalone > 0) {
      const key = 'Vanne d’arrêt individuelle (hors collecteurs à vannes)';
      const candidates = catalog.filter((item) => item.category === 'vanne');
      const matchedItem = matchCatalogItem(catalog, {
        category: 'vanne',
        overrideId: prefs.catalogOverrides[key],
      });
      const customPrice = prefs.customUnitPrices[key];
      const unitPriceTtc =
        customPrice !== undefined ? customPrice : matchedItem?.priceTtc ?? 0;

      lines.push({
        key,
        category: 'vanne',
        needLabel: key,
        rawQty: audit.valvesStandalone,
        rawUnit: 'pc',
        purchaseQty: audit.valvesStandalone,
        ownedQty: 0,
        buyQty: audit.valvesStandalone,
        purchaseUnit: 'pc',
        helperNote:
          audit.valvesGrouped > 0
            ? `${audit.valvesGrouped} autre(s) vanne(s) déjà intégrée(s) dans vos collecteurs (non doublées)`
            : undefined,
        matchedItem,
        candidates,
        unitPriceTtc,
        subtotalTtc: Math.round(audit.valvesStandalone * unitPriceTtc * 100) / 100,
        ownedValueTtc: 0,
        bought: Boolean(state.S.ok[key]),
        url: matchedItem?.url || dpSearchUrl('vanne arret laiton 1/4 tour'),
        isPriceCustom: customPrice !== undefined,
      });
    }

    // 5. Optional auto-suggested collector accessories (écrou tournant & bouchons)
    if (prefs.includeCollectorAccessories && state.S.C.length > 0) {
      let outletsTotal = 0;
      let inlets20 = 0;
      let inlets26 = 0;
      let plugs20 = 0;
      let plugs26 = 0;

      state.S.C.forEach((c) => {
        const q = Math.max(0, Number(c.q) || 0);
        if (q === 0) return;
        outletsTotal += q * (Number(c.v) || 0);
        if (c.d === '26' || c.d === '32') {
          inlets26 += q;
          plugs26 += q;
        } else {
          inlets20 += q;
          plugs20 += q;
        }
      });

      const accessoryDefs: { key: string; q: number; defaultId: string; note: string }[] = [
        {
          key: 'Raccord écrou tournant Ø16 — 1/2" (départs collecteurs)',
          q: outletsTotal,
          defaultId: 'rac-ecrou-16-1521',
          note: 'Estimation : 1 par départ de collecteur',
        },
        {
          key: 'Raccord écrou tournant Ø20 — 3/4" (entrées collecteurs)',
          q: inlets20,
          defaultId: 'rac-ecrou-20-2027',
          note: 'Estimation : 1 par collecteur Ø20',
        },
        {
          key: 'Raccord écrou tournant Ø26 — 1" (entrées collecteurs)',
          q: inlets26,
          defaultId: 'rac-ecrou-26-2634',
          note: 'Estimation : 1 par collecteur Ø26',
        },
        {
          key: 'Bouchon laiton 3/4" (fin de nourrice Ø20)',
          q: plugs20,
          defaultId: 'bouchon-34',
          note: 'Estimation : 1 par collecteur Ø20',
        },
        {
          key: 'Bouchon laiton 1" (fin de nourrice Ø26)',
          q: plugs26,
          defaultId: 'bouchon-1',
          note: 'Estimation : 1 par collecteur Ø26',
        },
      ];

      const racCandidates = catalog.filter((c) => c.category === 'raccord');
      accessoryDefs.forEach((def) => {
        if (def.q <= 0) return;
        const overrideId = prefs.catalogOverrides[def.key];
        const matchedItem =
          (overrideId ? catalog.find((c) => c.id === overrideId) : undefined) ||
          catalog.find((c) => c.id === def.defaultId);
        const customPrice = prefs.customUnitPrices[def.key];
        const unitPriceTtc =
          customPrice !== undefined ? customPrice : matchedItem?.priceTtc ?? 0;

        lines.push({
          key: def.key,
          category: 'raccord',
          needLabel: def.key,
          rawQty: def.q,
          rawUnit: 'pc',
          purchaseQty: def.q,
          ownedQty: 0,
          buyQty: def.q,
          purchaseUnit: 'pc',
          helperNote: def.note,
          matchedItem,
          candidates: racCandidates,
          unitPriceTtc,
          subtotalTtc: Math.round(def.q * unitPriceTtc * 100) / 100,
          ownedValueTtc: 0,
          bought: Boolean(state.S.ok[def.key]),
          url: matchedItem?.url || dpSearchUrl(def.key),
          isPriceCustom: customPrice !== undefined,
        });
      });
    }

    // 6. Fittings from clickable appliances & supply inlets (presentStatus/adapterStatus === 'a_acheter')
    const outlets = state.S.O || [];
    if (outlets.length > 0) {
      const grouped = new Map<
        string,
        {
          label: string;
          qty: number;
          catalogId?: string;
          sources: string[];
          category: CatalogCategory;
        }
      >();

      const pushOutletItem = (
        label: string,
        qty: number,
        catalogId: string | undefined,
        sourceDesc: string
      ) => {
        const clean = label.trim();
        if (!clean || qty <= 0) return;
        const catItem = catalogId ? catalog.find((c) => c.id === catalogId) : undefined;
        const mapKey = clean;
        const existing = grouped.get(mapKey);
        if (existing) {
          existing.qty += qty;
          existing.sources.push(sourceDesc);
          if (!existing.catalogId && catalogId) existing.catalogId = catalogId;
        } else {
          grouped.set(mapKey, {
            label: clean,
            qty,
            catalogId,
            sources: [sourceDesc],
            category: catItem?.category || 'raccord',
          });
        }
      };

      for (const o of outlets) {
        const mountTag = o.mounting !== 'apparent' ? ` (${MOUNTING_LABELS[o.mounting].toLowerCase()})` : '';
        if (o.presentStatus === 'a_acheter' && (Number(o.presentQty) || 0) > 0) {
          const lbl = o.presentLabel?.trim() || PRESENT_FITTING_LABELS[o.presentType];
          pushOutletItem(
            lbl,
            Number(o.presentQty) || 1,
            o.presentCatalogId,
            `${o.name}${mountTag}`
          );
        }
        if (o.adapterStatus === 'a_acheter' && (Number(o.adapterQty) || 0) > 0 && o.adapterLabel.trim()) {
          pushOutletItem(
            o.adapterLabel,
            Number(o.adapterQty) || 1,
            o.adapterCatalogId,
            `${o.name}${mountTag}`
          );
        }
        if (o.wallSchell) {
          const sv = getSchellValveForOutlet(o, catalog);
          if (!sv.alreadyIncluded) {
            pushOutletItem(
              sv.label,
              sv.qty,
              sv.catalogId,
              `${o.name}${mountTag}`
            );
          }
        }
      }

      const fitCandidates = catalog.filter(
        (c) => c.category === 'raccord' || c.category === 'vanne'
      );

      Array.from(grouped.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .forEach(([key, info]) => {
          const overrideId = prefs.catalogOverrides[key];
          const matchedItem =
            (overrideId ? catalog.find((c) => c.id === overrideId) : undefined) ||
            (info.catalogId ? catalog.find((c) => c.id === info.catalogId) : undefined) ||
            catalog.find((c) => c.label.toLowerCase() === info.label.toLowerCase());
          const customPrice = prefs.customUnitPrices[key];
          const unitPriceTtc =
            customPrice !== undefined ? customPrice : matchedItem?.priceTtc ?? 0;
          const uniqueSources = Array.from(new Set(info.sources));
          const previewSources =
            uniqueSources.length > 4
              ? `${uniqueSources.slice(0, 4).join(', ')} +${uniqueSources.length - 4}`
              : uniqueSources.join(', ');

          lines.push({
            key,
            category: info.category,
            needLabel: info.label,
            rawQty: info.qty,
            rawUnit: 'pc',
            purchaseQty: info.qty,
            ownedQty: 0,
            buyQty: info.qty,
            purchaseUnit: 'pc',
            helperNote: `Pour : ${previewSources}`,
            matchedItem,
            candidates: fitCandidates,
            unitPriceTtc,
            subtotalTtc: Math.round(info.qty * unitPriceTtc * 100) / 100,
            ownedValueTtc: 0,
            bought: Boolean(state.S.ok[key]),
            url: matchedItem?.url || dpSearchUrl(info.label),
            isPriceCustom: customPrice !== undefined,
          });
        });
    }

    const ownedMap = prefs.ownedQty || {};
    return lines.map((line) => {
      const ownedQty = Math.max(0, Math.round((Number(ownedMap[line.key]) || 0) * 100) / 100);
      const buyQty = Math.max(0, Math.round((line.purchaseQty - ownedQty) * 100) / 100);
      const subtotalTtc = Math.round(buyQty * line.unitPriceTtc * 100) / 100;
      const ownedValueTtc =
        Math.round(Math.min(ownedQty, line.purchaseQty) * line.unitPriceTtc * 100) / 100;
      return {
        ...line,
        ownedQty,
        buyQty,
        subtotalTtc,
        ownedValueTtc,
      };
    });
  }, [state.S.L, state.S.C, state.S.O, state.S.ok, audit.valvesStandalone, audit.valvesGrouped, catalog, prefs]);

  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return computedItems.filter((it) => {
      if (statusFilter === 'todo' && it.bought) return false;
      if (statusFilter === 'done' && !it.bought) return false;
      if (q) {
        const hay = `${it.needLabel} ${it.matchedItem?.sku || ''} ${it.matchedItem?.label || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [computedItems, search, statusFilter]);

  const totals = useMemo(() => {
    let ttc = 0;
    let remainingTtc = 0;
    let deductedTtc = 0;
    let boughtCount = 0;
    let ownedItemsCount = 0;
    const totalCount = computedItems.length + state.S.X.length;

    for (const item of computedItems) {
      ttc += item.subtotalTtc;
      deductedTtc += item.ownedValueTtc;
      if (item.ownedQty > 0) ownedItemsCount += 1;
      if (item.bought || item.buyQty === 0) boughtCount += 1;
      else remainingTtc += item.subtotalTtc;
    }

    for (const x of state.S.X) {
      const sub = (Number(x.q) || 0) * (Number(x.price) || 0);
      ttc += sub;
      if (x.ok) boughtCount += 1;
      else remainingTtc += sub;
    }

    const ht = ttc / (1 + prefs.vatRate / 100);
    return {
      ttc: Math.round(ttc * 100) / 100,
      ht: Math.round(ht * 100) / 100,
      remainingTtc: Math.round(remainingTtc * 100) / 100,
      deductedTtc: Math.round(deductedTtc * 100) / 100,
      ownedItemsCount,
      boughtCount,
      totalCount,
    };
  }, [computedItems, state.S.X, prefs.vatRate]);

  const setOwnedQty = (key: string, nextVal: number) => {
    const clean = Math.max(0, Math.round(nextVal * 100) / 100);
    const nextMap = { ...(prefs.ownedQty || {}) };
    if (clean <= 0) delete nextMap[key];
    else nextMap[key] = clean;
    updatePrefs({ ownedQty: nextMap });
  };

  const allChecked =
    totals.totalCount > 0 && totals.boughtCount === totals.totalCount;

  const toggleAllBought = () => {
    const target = !allChecked;
    const nextOk: Record<string, boolean> = { ...state.S.ok };
    computedItems.forEach((it) => {
      nextOk[it.key] = target;
    });
    const nextX = state.S.X.map((x) => ({ ...x, ok: target }));
    onCommit({ ...state, S: { ...state.S, ok: nextOk, X: nextX } }, true);
  };

  const addExtraItem = () => {
    onCommit(
      {
        ...state,
        S: {
          ...state.S,
          X: [
            ...state.S.X,
            { n: '', q: 1, ok: false, price: 0, unit: 'pc', url: '' },
          ],
        },
      },
      true
    );
  };

  const updateExtraItem = (idx: number, patch: Partial<ExtraItem>) => {
    onCommit(
      {
        ...state,
        S: {
          ...state.S,
          X: state.S.X.map((x, i) => (i === idx ? { ...x, ...patch } : x)),
        },
      },
      false
    );
  };

  const removeExtraItem = (idx: number) => {
    onCommit(
      {
        ...state,
        S: {
          ...state.S,
          X: state.S.X.filter((_, i) => i !== idx),
        },
      },
      true
    );
  };

  const formatEur = (v: number) =>
    v.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });

  const handleExportCsv = () => {
    const rows: CsvRow[] = [
      ...computedItems.map((it) => ({
        bought: it.bought || it.buyQty === 0,
        category: CATEGORY_LABELS[it.category],
        article: it.matchedItem ? it.matchedItem.label : it.needLabel,
        sku: it.matchedItem?.sku || '',
        quantity:
          it.ownedQty > 0
            ? `${it.buyQty} ${it.purchaseUnit} (besoin ${it.purchaseQty}, stock ${it.ownedQty})`
            : `${it.buyQty} ${it.purchaseUnit}`,
        unitPriceTtc: it.unitPriceTtc,
        subtotalTtc: it.subtotalTtc,
        url: it.url,
      })),
      ...state.S.X.map((x) => {
        const sub = Math.round((Number(x.q) || 0) * (Number(x.price) || 0) * 100) / 100;
        return {
          bought: Boolean(x.ok),
          category: 'Article manuel',
          article: x.n || '(sans nom)',
          sku: '',
          quantity: `${x.q} ${x.unit || 'pc'}`,
          unitPriceTtc: Number(x.price) || 0,
          subtotalTtc: sub,
          url: x.url || dpSearchUrl(x.n || 'plomberie'),
        };
      }),
    ];
    exportShoppingListCsv(rows);
  };

  const handleCopyText = async () => {
    const linesText = [
      `LISTE D'ACHAT — ${prefs.projectName || 'PlombPlan'} (discount-plomberie.com)`,
      `Total estimé TTC (net stock déduit) : ${formatEur(totals.ttc)} | Reste : ${formatEur(totals.remainingTtc)}${
        totals.deductedTtc > 0 ? ` | Déjà en stock : ${formatEur(totals.deductedTtc)}` : ''
      }`,
      '',
      ...computedItems.map((it) => {
        const stockNote = it.ownedQty > 0 ? ` [stock: -${it.ownedQty}]` : '';
        return `${it.bought || it.buyQty === 0 ? '[x]' : '[ ]'} ${it.buyQty} ${it.purchaseUnit}${stockNote} — ${
          it.matchedItem ? `${it.matchedItem.sku} ${it.matchedItem.label}` : it.needLabel
        } (${formatEur(it.subtotalTtc)})`;
      }),
      ...state.S.X.map((x) => {
        const sub = (Number(x.q) || 0) * (Number(x.price) || 0);
        return `${x.ok ? '[x]' : '[ ]'} ${x.q} ${x.unit || 'pc'} — ${x.n || 'Article'} (${formatEur(sub)})`;
      }),
    ];
    try {
      await navigator.clipboard.writeText(linesText.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard blocked in sandbox
    }
  };

  const grouped = useMemo(() => {
    const order: CatalogCategory[] = ['tube', 'coude', 'te', 'collecteur', 'vanne', 'raccord'];
    return order
      .map((cat) => ({
        cat,
        label: CATEGORY_LABELS[cat],
        items: visibleItems.filter((it) => it.category === cat),
      }))
      .filter((g) => g.items.length > 0);
  }, [visibleItems]);

  return (
    <div className="flex-1 overflow-y-auto bg-[#F8FAFC] print-full">
      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-6 space-y-5 print-full">
        {/* Print-only header */}
        <div className="hidden print:block border-b border-slate-300 pb-3 mb-4">
          <h1 className="text-xl font-bold text-slate-900">
            {prefs.projectName || 'PlombPlan'} — Liste d’achat Discount-Plomberie
          </h1>
          <p className="text-xs text-slate-600 mt-1">
            Imprimé le {new Date().toLocaleDateString('fr-FR')} · Total estimé TTC :{' '}
            {formatEur(totals.ttc)} · Reste à acheter : {formatEur(totals.remainingTtc)}
          </p>
        </div>

        {/* Budget KPI strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
            <div className="text-xs text-slate-500">Total estimé TTC</div>
            <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900">
              {formatEur(totals.ttc)}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
            <div className="text-xs text-slate-500">Total HT (TVA {prefs.vatRate}%)</div>
            <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-700">
              {formatEur(totals.ht)}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
            <div className="text-xs text-slate-500">Reste à acheter TTC</div>
            <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-[#174A86]">
              {formatEur(totals.remainingTtc)}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
            <div className="text-xs text-slate-500">Déduit du stock</div>
            <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-emerald-700">
              {formatEur(totals.deductedTtc)}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg px-4 py-3">
            <div className="text-xs text-slate-500">Progression</div>
            <div className="mt-1 text-xl font-semibold font-mono tabular-nums text-slate-900">
              {totals.boughtCount} / {totals.totalCount}
            </div>
          </div>
        </div>

        {/* Calculation preferences & actions */}
        <div className="no-print bg-white border border-slate-200 rounded-lg px-4 py-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="flex items-center gap-2">
                <span className="text-slate-500">Tube :</span>
                <select
                  value={prefs.defaultFinish}
                  onChange={(e) =>
                    updatePrefs({ defaultFinish: e.target.value as TubeFinish })
                  }
                  className="px-2 py-1 bg-white border border-slate-200 rounded-md font-medium text-slate-800"
                >
                  <option value="nu">Nu</option>
                  <option value="gaine">Gainé</option>
                  <option value="isole">Isolé</option>
                </select>
              </label>

              <label className="flex items-center gap-2">
                <span className="text-slate-500">Couronnes :</span>
                <select
                  value={prefs.coilPreference}
                  onChange={(e) =>
                    updatePrefs({
                      coilPreference: e.target.value as ShoppingPrefs['coilPreference'],
                    })
                  }
                  className="px-2 py-1 bg-white border border-slate-200 rounded-md font-medium text-slate-800"
                >
                  <option value="auto">Auto (moins cher)</option>
                  <option value="25">25 m</option>
                  <option value="50">50 m</option>
                  <option value="100">100 m</option>
                </select>
              </label>

              <label className="flex items-center gap-2">
                <span className="text-slate-500">Chute :</span>
                <select
                  value={prefs.wasteMarginPct}
                  onChange={(e) =>
                    updatePrefs({ wasteMarginPct: Number(e.target.value) })
                  }
                  className="px-2 py-1 bg-white border border-slate-200 rounded-md font-mono font-medium text-slate-800"
                >
                  <option value={0}>0%</option>
                  <option value={10}>+10%</option>
                  <option value={15}>+15%</option>
                  <option value={20}>+20%</option>
                </select>
              </label>

              <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={Boolean(prefs.includeCollectorAccessories)}
                  onChange={(e) =>
                    updatePrefs({ includeCollectorAccessories: e.target.checked })
                  }
                  className="w-3.5 h-3.5 rounded border-slate-300 text-[#174A86]"
                />
                Inclure écrous tournants & bouchons (estimés)
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyText}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copié' : 'Copier'}
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                CSV
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                Imprimer
              </button>
              <a
                href={DP_BASE}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#174A86] rounded-md hover:bg-[#123c6e] whitespace-nowrap"
              >
                Discount-Plomberie
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>

          <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filtrer la liste…"
                  className="w-full pl-8 pr-3 py-1 text-xs bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#174A86]/20"
                />
              </div>

              <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-md">
                {(
                  [
                    ['all', 'Tous'],
                    ['todo', 'À acheter'],
                    ['done', 'Achetés'],
                  ] as const
                ).map(([v, label]) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setStatusFilter(v)}
                    className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap ${
                      statusFilter === v
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-4 text-xs">
              {totals.ownedItemsCount > 0 && (
                <button
                  type="button"
                  onClick={() => updatePrefs({ ownedQty: {} })}
                  className="inline-flex items-center gap-1 text-emerald-700 hover:text-emerald-900 font-medium"
                  title="Remettre toutes les quantités possédées à 0"
                >
                  <RotateCcw className="w-3 h-3" />
                  Réinitialiser stock ({totals.ownedItemsCount})
                </button>
              )}
              <button
                type="button"
                onClick={toggleAllBought}
                className="text-slate-600 hover:text-slate-900 font-medium"
              >
                {allChecked ? 'Tout décocher' : 'Tout cocher'}
              </button>
              <button
                type="button"
                onClick={onOpenCatalog}
                className="text-[#174A86] font-medium hover:underline whitespace-nowrap"
              >
                Catalogue ({catalog.length} réf.)
              </button>
            </div>
          </div>
        </div>

        {/* Shopping table */}
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          {audit.totalMeters === 0 && (
            <div className="no-print px-4 py-2.5 bg-amber-50/70 border-b border-amber-200 text-xs text-amber-900">
              Aucun mètre de tube n’est encore saisi dans l’onglet Lignes : les couronnes
              apparaîtront ici dès que vous renseignerez vos longueurs.
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse min-w-[1060px]">
              <thead>
                <tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <th className="px-3 py-2.5 text-center font-medium w-12">Fait</th>
                  <th className="px-3 py-2.5 text-left font-medium">Besoin du schéma</th>
                  <th className="px-3 py-2.5 text-left font-medium">Référence Discount-Plomberie</th>
                  <th className="px-3 py-2.5 text-right font-medium w-20">Besoin</th>
                  <th className="px-3 py-2.5 text-center font-medium w-28">Possédé</th>
                  <th className="px-3 py-2.5 text-right font-medium w-24">À acheter</th>
                  <th className="px-3 py-2.5 text-right font-medium w-24">Prix u. TTC</th>
                  <th className="px-3 py-2.5 text-right font-medium w-24">Sous-total</th>
                  <th className="no-print px-3 py-2.5 text-right font-medium w-16">Lien</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {grouped.length === 0 && state.S.X.length === 0 && (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center text-slate-500">
                      Aucun article affiché avec ces filtres.
                    </td>
                  </tr>
                )}
                {grouped.map((group) => (
                  <React.Fragment key={group.cat}>
                    <tr className="bg-slate-50/60">
                      <td
                        colSpan={9}
                        className="px-3 py-1.5 text-xs font-semibold text-slate-700"
                      >
                        {group.label}
                      </td>
                    </tr>
                    {group.items.map((item) => (
                      <tr
                        key={item.key}
                        className={
                          item.bought || item.buyQty === 0
                            ? 'bg-slate-50/60 opacity-70'
                            : 'hover:bg-slate-50/60'
                        }
                      >
                        <td className="px-3 py-2 text-center">
                          <input
                            type="checkbox"
                            checked={item.bought || item.buyQty === 0}
                            disabled={item.buyQty === 0}
                            onChange={(e) => toggleBought(item.key, e.target.checked)}
                            className="w-4 h-4 rounded border-slate-300 text-[#174A86] focus:ring-[#174A86] disabled:accent-emerald-600"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <div
                            className={`font-medium ${
                              item.bought || item.buyQty === 0 ? 'line-through text-slate-500' : 'text-slate-900'
                            }`}
                          >
                            {item.needLabel}
                          </div>
                          {item.helperNote && (
                            <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                              {item.helperNote}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          {item.candidates.length > 0 ? (
                            <select
                              value={item.matchedItem?.id || ''}
                              onChange={(e) => {
                                const nextOverrides = { ...prefs.catalogOverrides };
                                const nextPrices = { ...prefs.customUnitPrices };
                                if (e.target.value) nextOverrides[item.key] = e.target.value;
                                else delete nextOverrides[item.key];
                                delete nextPrices[item.key];
                                updatePrefs({
                                  catalogOverrides: nextOverrides,
                                  customUnitPrices: nextPrices,
                                });
                              }}
                              className="w-full max-w-[320px] px-2 py-1 text-xs bg-white border border-slate-200 rounded focus:outline-none focus:border-[#174A86]"
                            >
                              {item.candidates.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.sku} — {c.label}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="text-slate-400">Aucune référence associée</span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap text-slate-600">
                          <div>
                            {item.purchaseQty} {item.purchaseUnit}
                          </div>
                          {item.purchaseUnit !== item.rawUnit && (
                            <div className="text-[11px] text-slate-400">
                              ({item.rawQty} {item.rawUnit})
                            </div>
                          )}
                        </td>
                        <td className="px-2 py-2 text-center">
                          <div className="inline-flex items-center border border-slate-200 rounded bg-white overflow-hidden">
                            <button
                              type="button"
                              onClick={() => setOwnedQty(item.key, item.ownedQty - 1)}
                              className="p-1 text-slate-500 hover:bg-slate-50 disabled:opacity-30 cursor-pointer"
                              disabled={item.ownedQty <= 0}
                              aria-label="Diminuer le stock possédé"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <input
                              type="number"
                              min={0}
                              step={1}
                              value={item.ownedQty === 0 ? '' : item.ownedQty}
                              placeholder="0"
                              onChange={(e) => setOwnedQty(item.key, Number(e.target.value) || 0)}
                              className={`w-10 px-1 py-0.5 text-xs text-center font-mono tabular-nums focus:outline-none ${
                                item.ownedQty > 0 ? 'text-emerald-700 font-semibold' : 'text-slate-700'
                              }`}
                              title="Quantité déjà en votre possession (déduite du besoin)"
                            />
                            <button
                              type="button"
                              onClick={() => setOwnedQty(item.key, item.ownedQty + 1)}
                              className="p-1 text-slate-500 hover:bg-slate-50 cursor-pointer"
                              aria-label="Augmenter le stock possédé"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                          {item.buyQty === 0 ? (
                            <span className="text-[11px] font-semibold text-emerald-700">
                              En stock
                            </span>
                          ) : (
                            <span className="font-semibold text-slate-900">
                              {item.buyQty} {item.purchaseUnit}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            value={item.unitPriceTtc}
                            onChange={(e) => {
                              const val = Math.max(0, Number(e.target.value) || 0);
                              updatePrefs({
                                customUnitPrices: {
                                  ...prefs.customUnitPrices,
                                  [item.key]: val,
                                },
                              });
                            }}
                            className={`w-20 px-1.5 py-1 text-xs text-right font-mono tabular-nums bg-white border rounded focus:outline-none focus:border-[#174A86] ${
                              item.isPriceCustom
                                ? 'border-[#174A86]/50 text-[#174A86]'
                                : 'border-slate-200 text-slate-900'
                            }`}
                            title={
                              item.isPriceCustom
                                ? 'Prix personnalisé'
                                : 'Prix indicatif modifiable'
                            }
                          />
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {formatEur(item.subtotalTtc)}
                        </td>
                        <td className="no-print px-3 py-2 text-right">
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#174A86] hover:underline font-medium whitespace-nowrap"
                          >
                            Voir
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </td>
                      </tr>
                    ))}
                  </React.Fragment>
                ))}

                {/* Manual extra items */}
                <tr className="bg-slate-50/60">
                  <td colSpan={9} className="px-3 py-1.5 text-xs font-semibold text-slate-700">
                    Articles complémentaires (ajout manuel)
                  </td>
                </tr>
                {state.S.X.map((x, idx) => {
                  const sub = Math.round((Number(x.q) || 0) * (Number(x.price) || 0) * 100) / 100;
                  return (
                    <tr key={idx} className={x.ok ? 'bg-slate-50/60 opacity-65' : ''}>
                      <td className="px-3 py-2 text-center">
                        <input
                          type="checkbox"
                          checked={Boolean(x.ok)}
                          onChange={(e) => updateExtraItem(idx, { ok: e.target.checked })}
                          className="w-4 h-4 rounded border-slate-300 text-[#174A86]"
                        />
                      </td>
                      <td className="px-3 py-2" colSpan={4}>
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={x.n}
                            placeholder="Ex : Ruban Téflon, colliers isophoniques, pince à sertir…"
                            onChange={(e) => updateExtraItem(idx, { n: e.target.value })}
                            className="flex-1 px-2 py-1 text-xs bg-white border border-slate-200 rounded focus:outline-none focus:border-[#174A86]"
                          />
                          <input
                            type="url"
                            value={x.url || ''}
                            placeholder="URL discount-plomberie (optionnel)"
                            onChange={(e) => updateExtraItem(idx, { url: e.target.value })}
                            className="hidden md:block w-52 px-2 py-1 text-xs bg-white border border-slate-200 rounded focus:outline-none focus:border-[#174A86]"
                          />
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right">
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={x.q}
                          onChange={(e) =>
                            updateExtraItem(idx, { q: Math.max(0, Number(e.target.value) || 0) })
                          }
                          className="w-16 px-1.5 py-1 text-xs text-right font-mono tabular-nums bg-white border border-slate-200 rounded"
                        />
                      </td>
                      <td className="px-3 py-2 text-right">
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={x.price ?? 0}
                          onChange={(e) =>
                            updateExtraItem(idx, {
                              price: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-20 px-1.5 py-1 text-xs text-right font-mono tabular-nums bg-white border border-slate-200 rounded"
                        />
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {formatEur(sub)}
                      </td>
                      <td className="no-print px-3 py-2 text-right">
                        <div className="inline-flex items-center gap-2">
                          <a
                            href={x.url || dpSearchUrl(x.n || 'plomberie')}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[#174A86] hover:underline"
                            title="Rechercher sur Discount-Plomberie"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                          <button
                            type="button"
                            onClick={() => removeExtraItem(idx)}
                            className="text-slate-400 hover:text-red-600"
                            title="Supprimer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="no-print px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={addExtraItem}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100"
            >
              <Plus className="w-3.5 h-3.5" />
              Ajouter un article manuel
            </button>
            <div className="text-sm font-semibold font-mono tabular-nums text-slate-900">
              Total estimé TTC : {formatEur(totals.ttc)}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
