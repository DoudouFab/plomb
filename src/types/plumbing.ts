export type WaterType = 'f' | 'c';
export type Diameter = '16' | '20' | '26' | '32';
export type TubeFinish = 'nu' | 'gaine' | 'isole';
export type ToolMode = 'sel' | 'seg' | 'f' | 'c' | 'v' | 'o' | 't';
export type AppTab = 'plan' | 'builder3d' | 'lignes' | 'courses' | 'catalogue';

export interface PipeEl {
  t: 'p';
  c: WaterType;
  p: [number, number][];
  l?: string;
}

export interface ValveEl {
  t: 'v';
  x: number;
  y: number;
  /** ID du collecteur (S.C) auquel cette vanne est intégrée ; vide = vanne individuelle */
  c?: string;
}

export interface TextEl {
  t: 't';
  x: number;
  y: number;
  s: string;
  r: number;
}

export type SchemaElement = PipeEl | ValveEl | TextEl;

export interface WaterLine {
  id: string;
  n: string;
  d: Diameter;
  m: number;
  ce: number;
  cr: number;
  te: number;
  tr: number;
  crd: string;
  trd: string;
  /** Optional tube finish override (defaults to project preference) */
  finish?: TubeFinish;
}

export interface Collector {
  id: string;
  n: string;
  v: number;
  d: Diameter;
  f: 'froid' | 'chaud';
  q: number;
}

export interface ExtraItem {
  n: string;
  q: number;
  ok?: boolean;
  price?: number;
  unit?: string;
  url?: string;
  category?: string;
}

export interface ShoppingPrefs {
  defaultFinish: TubeFinish;
  wasteMarginPct: number; // e.g., 0 or 10
  coilPreference: 'auto' | '25' | '50' | '100';
  vatRate: number; // 20
  catalogOverrides: Record<string, string>; // shoppingKey -> catalogItemId
  customUnitPrices: Record<string, number>; // shoppingKey -> manual price override
  includeCollectorAccessories?: boolean;
  projectName?: string;
  schemaSpacing?: number;
  schemaSpacingX?: number;
  schemaSpacingY?: number;
  schemaSpacingLinked?: boolean;
  ownedQty?: Record<string, number>;
}

export type OutletKind = 'appareil' | 'alimentation';

export type OutletMounting =
  | 'apparent'
  | 'encastre'
  | 'cloison_creuse'
  | 'sol'
  | 'exterieur';

export type PresentFittingType =
  | 'm_12_17'
  | 'f_12_17'
  | 'm_15_21'
  | 'f_15_21'
  | 'm_20_27'
  | 'f_20_27'
  | 'm_26_34'
  | 'f_26_34'
  | 'flexible_38'
  | 'flexible_12'
  | 'cuivre_12'
  | 'cuivre_14'
  | 'cuivre_16'
  | 'pe_25'
  | 'pe_32'
  | 'autre';

export type PresentFittingStatus = 'fourni' | 'existant' | 'a_acheter';
export type AdapterFittingStatus = 'a_acheter' | 'fourni' | 'aucun';

export interface OutletPoint {
  id: string;
  name: string;
  kind: OutletKind;
  water: 'f' | 'c' | 'fc';
  x: number;
  y: number;
  lineId?: string;
  diameter: Diameter;
  mounting: OutletMounting;
  /** Raccord présent côté appareil / entrée d'alimentation */
  presentType: PresentFittingType;
  presentStatus: PresentFittingStatus;
  presentQty: number;
  presentLabel?: string;
  presentCatalogId?: string;
  /** Raccord à poser pour se raccorder dessus (adaptation vers multicouche) */
  adapterStatus: AdapterFittingStatus;
  adapterLabel: string;
  adapterQty: number;
  adapterCatalogId?: string;
  /** Petite vanne / robinet d'arrêt type Schell associé à ce point */
  wallSchell?: boolean;
  configured?: boolean;
  notes?: string;
}

export interface ProjectData {
  L: WaterLine[];
  C: Collector[];
  X: ExtraItem[];
  O?: OutletPoint[];
  ok: Record<string, boolean>;
  prefs?: ShoppingPrefs;
}

export interface ProjectState {
  D: SchemaElement[];
  S: ProjectData;
}

export const MOUNTING_LABELS: Record<OutletMounting, string> = {
  apparent: 'Apparent',
  encastre: 'Encastré (mur plein)',
  cloison_creuse: 'Cloison creuse (Placo)',
  sol: 'Sortie de sol',
  exterieur: 'Extérieur / façade',
};

export const PRESENT_FITTING_LABELS: Record<PresentFittingType, string> = {
  m_12_17: 'Mâle 3/8" (12×17)',
  f_12_17: 'Femelle 3/8" (12×17)',
  m_15_21: 'Mâle 1/2" (15×21)',
  f_15_21: 'Femelle 1/2" (15×21)',
  m_20_27: 'Mâle 3/4" (20×27)',
  f_20_27: 'Femelle 3/4" (20×27)',
  m_26_34: 'Mâle 1" (26×34)',
  f_26_34: 'Femelle 1" (26×34)',
  flexible_38: 'Flexible écrou 3/8" (12×17)',
  flexible_12: 'Flexible écrou 1/2" (15×21)',
  cuivre_12: 'Tube cuivre Ø12',
  cuivre_14: 'Tube cuivre Ø14',
  cuivre_16: 'Tube cuivre Ø16',
  pe_25: 'Tube PEHD Ø25',
  pe_32: 'Tube PEHD Ø32',
  autre: 'Autre raccord / attente libre',
};

export const PRESENT_STATUS_LABELS: Record<PresentFittingStatus, string> = {
  fourni: 'Fourni avec l’appareil',
  existant: 'Déjà existant',
  a_acheter: 'À ajouter à la liste',
};

export const ADAPTER_STATUS_LABELS: Record<AdapterFittingStatus, string> = {
  a_acheter: 'À ajouter à la liste',
  fourni: 'Fourni / en stock',
  aucun: 'Aucun raccord à poser',
};

export type CatalogCategory =
  | 'tube'
  | 'coude'
  | 'te'
  | 'collecteur'
  | 'vanne'
  | 'raccord';

export interface CatalogItem {
  id: string;
  sku: string;
  label: string;
  category: CatalogCategory;
  diameter?: Diameter;
  dimensions?: string;
  finish?: TubeFinish;
  coilLength?: number; // meters (25, 50, 100) for tubes
  ways?: number; // for collectors
  priceTtc: number;
  unit: string; // 'm', 'couronne', 'pc'
  url: string;
  sourceNote: string;
  isCustom?: boolean;
  isPriceEdited?: boolean;
}

export interface SelectionRef {
  i: number;
  j?: number;
}

export const REFERENCE_PHOTO_URL =
  './assets/aistudio/fb879f3f-3c02-4eee-9784-f2e1e9b234ce_ca835166.jpg';

export const HAND_DRAWN_TALLY: Record<number, number> = {
  2: 4,
  3: 3,
  4: 3,
  5: 1,
  6: 1,
};

export const DIAMETERS: Diameter[] = ['16', '20', '26', '32'];

export const FINISH_LABELS: Record<TubeFinish, string> = {
  nu: 'Nu',
  gaine: 'Gainé',
  isole: 'Isolé',
};

export const DEFAULT_PREFS: ShoppingPrefs = {
  defaultFinish: 'gaine',
  wasteMarginPct: 10,
  coilPreference: 'auto',
  vatRate: 20,
  catalogOverrides: {},
  customUnitPrices: {},
  includeCollectorAccessories: false,
  projectName: 'Réseau d’eau — Maison',
  ownedQty: {},
};
