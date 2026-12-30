import { createBaseData, createDefaultOutlets } from '../data/defaultSchema';
import { DEFAULT_PREFS, ProjectState, SchemaElement } from '../types/plumbing';

export function downloadBlob(filename: string, content: BlobPart, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportProjectJson(state: ProjectState): void {
  downloadBlob(
    'schema_eau.json',
    JSON.stringify({ D: state.D, S: state.S }, null, 2),
    'application/json'
  );
}

export function parseImportedProjectJson(rawText: string): ProjectState {
  const parsed = JSON.parse(rawText);
  // Compatible with schema_eau_v1 (array of elements)
  if (Array.isArray(parsed)) {
    return {
      D: parsed as SchemaElement[],
      S: createBaseData(),
    };
  }
  // Compatible with schema_eau_v2 & v3 ({ D, S })
  if (parsed && Array.isArray(parsed.D) && parsed.S && Array.isArray(parsed.S.L)) {
    return {
      D: parsed.D,
      S: {
        L: parsed.S.L,
        C: Array.isArray(parsed.S.C) ? parsed.S.C : createBaseData().C,
        X: Array.isArray(parsed.S.X) ? parsed.S.X : [],
        O:
          Array.isArray(parsed.S.O) && parsed.S.O.length > 0
            ? parsed.S.O
            : createDefaultOutlets(),
        ok: parsed.S.ok || {},
        prefs: { ...DEFAULT_PREFS, ...(parsed.S.prefs || {}) },
      },
    };
  }
  throw new Error('Format JSON non reconnu. Choisissez un fichier enregistré depuis PlombPlan ou schéma_eau.');
}

export function exportSvgToPng(svgElement: SVGSVGElement, filename = 'schema_eau.png'): void {
  const cloned = svgElement.cloneNode(true) as SVGSVGElement;
  cloned.setAttribute('width', '1400');
  cloned.setAttribute('height', '980');
  cloned.setAttribute('viewBox', '0 0 1400 980');
  // Remove any transform zoom applied during interactive view
  cloned.style.transform = '';
  const xml = new XMLSerializer().serializeToString(cloned);
  const img = new Image();
  img.onload = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 2800;
    canvas.height = 1960;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (blob) {
        downloadBlob(filename, blob, 'image/png');
      }
    }, 'image/png');
  };
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
}

export interface CsvRow {
  bought: boolean;
  category: string;
  article: string;
  sku: string;
  quantity: string;
  unitPriceTtc: number;
  subtotalTtc: number;
  url: string;
}

export function exportShoppingListCsv(rows: CsvRow[], filename = 'liste_achat_plomberie.csv'): void {
  const headers = [
    'Acheté',
    'Catégorie',
    'Article',
    'Référence',
    'Quantité',
    'Prix unitaire TTC (€)',
    'Sous-total TTC (€)',
    'Lien Discount-Plomberie',
  ];
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const lines = [
    headers.map(esc).join(';'),
    ...rows.map((r) =>
      [
        r.bought ? 'Oui' : 'Non',
        r.category,
        r.article,
        r.sku,
        r.quantity,
        r.unitPriceTtc.toFixed(2).replace('.', ','),
        r.subtotalTtc.toFixed(2).replace('.', ','),
        r.url,
      ]
        .map(esc)
        .join(';')
    ),
  ];
  // UTF-8 BOM for proper French accent rendering in Excel
  downloadBlob(filename, `\uFEFF${lines.join('\r\n')}`, 'text/csv;charset=utf-8');
}
