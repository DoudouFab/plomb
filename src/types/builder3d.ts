import { OutletMounting, PresentFittingType, TubeFinish, WaterType } from './plumbing';

export type DirKey = '+x' | '-x' | '+y' | '-y' | '+z' | '-z';

export type BuilderDiameter = '16' | '20' | '25' | '26' | '32';

export type BuilderNodeKind =
  | 'compteur'
  | 'tube'
  | 'coude'
  | 'te'
  | 'vanne'
  | 'collecteur'
  | 'raccord';

export type FittingConnectionMode = 'sertir' | 'visser';

export type StartFixtureType =
  | 'compteur_m_20_27'
  | 'compteur_f_20_27'
  | 'compteur_f_26_34'
  | 'groupe_hydro_f_26_34'
  | 'pehd_25'
  | 'pehd_32'
  | 'chauffe_eau'
  | 'attente_cuivre';

export type TerminalFixtureType =
  | 'raccord_f_15_21'
  | 'raccord_m_15_21'
  | 'raccord_f_20_27'
  | 'applique_cloison'
  | 'wc'
  | 'lavabo'
  | 'evier'
  | 'douche'
  | 'baignoire'
  | 'lave_linge'
  | 'lave_vaisselle'
  | 'robinet_ext'
  | 'chauffe_eau'
  | 'groupe_hydro'
  | 'adoucisseur';

export interface FixtureConnectionRef {
  nodeId: string;
  portIndex: number;
}

export interface BuilderNode {
  id: string;
  parentId: string | null;
  /** Which output port of the parent this node attaches to (0 for linear, 0..N-1 for collector, 0=straight / 1=branch for tee) */
  parentPort: number;
  /** World 3D coordinates for independent / detached root nodes (when parentId is null) */
  freePos?: Vec3Tuple;
  /** 3-axis Euler rotation in degrees (XYZ order) for independent / detached root nodes */
  freeRot?: Vec3Tuple;
  kind: BuilderNodeKind;
  label: string;
  water: WaterType;
  diameter: BuilderDiameter;
  /** Length in meters (used for 'tube') */
  lengthM?: number;
  /** Direction vector key along which this piece extends (or exits, for 'coude' / 'te' branch) */
  dir: DirKey;
  /** Roll orientation in degrees (0..359) around the incoming pipe axis for 'coude' (0=Haut, 90=Droite, 180=Bas, 270=Gauche) */
  elbowAngleDeg?: number;
  /** Secondary branch direction for 'te' */
  branchDir?: DirKey;
  /** Continuous roll orientation in degrees (0..359) around the incoming axis for 'te' branch */
  branchAngleDeg?: number;
  /** Secondary reduced diameter for 'coude' or 'te' branch */
  reducedTo?: BuilderDiameter;
  /** Finish for 'tube' */
  finish?: TubeFinish;
  /** Relative 3D vector from tube start to end when user drags the pipe endpoint freely */
  endOffset?: Vec3Tuple;
  /** 3D offset of the Quadratic Bézier control point from the chord midpoint when bending a tube */
  bendOffset?: Vec3Tuple;
  /** Number of outlet ports (2..8) for 'collecteur' */
  ways?: number;
  /** Direction toward which collector outlets exit (perpendicular to end-fed inlet axis) */
  outletDir?: DirKey;
  /** Continuous roll orientation in degrees (0..359) around the incoming axis for 'collecteur' outlets */
  outletAngleDeg?: number;
  /** Roll angle in degrees (0..359) for 'vanne' lever handle */
  rollAngleDeg?: number;
  /** Which threaded end the supply enters on ('femelle' => opposite end is 'male', and vice versa) */
  collectorInletGender?: 'male' | 'femelle';
  /** Whether collector outlets have integrated shutoff valves */
  integratedValves?: boolean;
  /** Start fixture subtype for 'compteur' */
  startType?: StartFixtureType;
  /** End fitting / appliance subtype for 'raccord' */
  terminalType?: TerminalFixtureType;
  /** Type de pose / encastrement de l'appareil ou sortie ('apparent' | 'encastre' | 'cloison_creuse' | 'sol' | 'exterieur') */
  mounting?: OutletMounting;
  /** Render and include small wall-mounted Schell / appliance stop valve(s) in BOM & shopping list */
  wallSchell?: boolean;
  /** Set on the final node of an auto-routed run connecting to a dual-water fixture's waiting inlet */
  connectsToFixture?: FixtureConnectionRef;
  /** Connection technology: press-fit ('sertir') by default on network fittings, threaded on appliances */
  fittingMode?: FittingConnectionMode;
  /** Free note */
  note?: string;
}

export interface BuilderNetwork {
  name: string;
  nodes: BuilderNode[];
}

export interface Vec3Tuple {
  x: number;
  y: number;
  z: number;
}

export interface PortPlacement {
  nodeId: string;
  portIndex: number;
  label: string;
  pos: Vec3Tuple;
  dir: DirKey;
  /** Exact 3D unit exit direction (used when following an angled elbow orientation in °) */
  dirVec?: Vec3Tuple;
  water: WaterType;
  diameter: BuilderDiameter;
  occupiedById: string | null;
  /** 'fixture_target' marks the waiting complementary inlet (EC or EF) of a dual-water appliance */
  role?: 'outlet' | 'fixture_target';
  /** Set when another routed pipe terminates into this fixture inlet */
  connectedById?: string | null;
}

export interface ComputedPlacement {
  node: BuilderNode;
  start: Vec3Tuple;
  end: Vec3Tuple;
  inDir: DirKey;
  outDir: DirKey;
  inVec?: Vec3Tuple;
  outVec?: Vec3Tuple;
  /** Exact incoming flow unit vector for fitting rotation gizmo alignment */
  curveControl?: Vec3Tuple;
  curveMinRadiusM?: number;
  curveArcLengthM?: number;
  curveDtuStatus?: 'ok' | 'tool_required' | 'limit';
  ports: PortPlacement[];
  depth: number;
  /** Unrotated local-space placement snapshot when a detached root node carries freeRot */
  baseLocal?: {
    end: Vec3Tuple;
    inDir: DirKey;
    outDir: DirKey;
    inVec?: Vec3Tuple;
    outVec?: Vec3Tuple;
    curveControl?: Vec3Tuple;
  };
}

export interface BuilderBomItem {
  key: string;
  category: 'tube' | 'coude' | 'te' | 'collecteur' | 'vanne' | 'raccord';
  label: string;
  qty: number;
  unit: string;
  diameter?: string;
  water?: WaterType | 'fc';
}

export interface BuilderBomSummary {
  totalMeters: number;
  tubeCount: number;
  elbowCount: number;
  teeCount: number;
  valveCount: number;
  collectorCount: number;
  terminalCount: number;
  items: BuilderBomItem[];
}

export const DIR_LABELS: Record<DirKey, string> = {
  '+x': 'Droite (+X)',
  '-x': 'Gauche (−X)',
  '+y': 'Haut (+Y)',
  '-y': 'Bas (−Y)',
  '+z': 'Avant (+Z)',
  '-z': 'Arrière (−Z)',
};

export const DIR_SHORT: Record<DirKey, string> = {
  '+x': '→ Droite',
  '-x': '← Gauche',
  '+y': '↑ Haut',
  '-y': '↓ Bas',
  '+z': '↙ Avant',
  '-z': '↗ Arrière',
};

export const DIR_VEC: Record<DirKey, Vec3Tuple> = {
  '+x': { x: 1, y: 0, z: 0 },
  '-x': { x: -1, y: 0, z: 0 },
  '+y': { x: 0, y: 1, z: 0 },
  '-y': { x: 0, y: -1, z: 0 },
  '+z': { x: 0, y: 0, z: 1 },
  '-z': { x: 0, y: 0, z: -1 },
};

export const DIR_KEYS: DirKey[] = ['+x', '-x', '+y', '-y', '+z', '-z'];

export const BUILDER_DIAMETERS: BuilderDiameter[] = ['16', '20', '25', '26', '32'];

export const START_FIXTURE_LABELS: Record<StartFixtureType, string> = {
  compteur_m_20_27: 'Compteur d’eau — Mâle 3/4" (20×27)',
  compteur_f_20_27: 'Compteur d’eau — Femelle 3/4" (20×27)',
  compteur_f_26_34: 'Compteur d’eau — Femelle 1" (26×34)',
  groupe_hydro_f_26_34: 'Groupe hydrophore (hydro) — Femelle 1" (26×34)',
  pehd_25: 'Arrivée principale PEHD Ø25',
  pehd_32: 'Arrivée principale PEHD Ø32',
  chauffe_eau: 'Sortie chauffe-eau / ballon — Mâle 3/4" (20×27)',
  attente_cuivre: 'Attente tube cuivre existant',
};

export const TERMINAL_FIXTURE_LABELS: Record<TerminalFixtureType, string> = {
  raccord_f_15_21: 'Raccord Femelle 1/2" (15×21)',
  raccord_m_15_21: 'Raccord Mâle 1/2" (15×21)',
  raccord_f_20_27: 'Raccord Femelle 3/4" (20×27)',
  applique_cloison: 'Applique cloison creuse (Placo)',
  wc: 'WC / Réservoir chasse d’eau',
  lavabo: 'Lavabo / Vasque',
  evier: 'Évier de cuisine',
  douche: 'Douche / Mitigeur',
  baignoire: 'Baignoire',
  lave_linge: 'Lave-linge',
  lave_vaisselle: 'Lave-vaisselle',
  robinet_ext: 'Robinet extérieur / Arrosage',
  chauffe_eau: 'Chauffe-eau / Ballon ECS',
  groupe_hydro: 'Groupe hydrophore (hydro) — F 1" (26×34)',
  adoucisseur: 'Adoucisseur / Filtre',
};

export const TERMINAL_DEFAULT_DIAMETER: Record<TerminalFixtureType, BuilderDiameter> = {
  raccord_f_15_21: '16',
  raccord_m_15_21: '16',
  raccord_f_20_27: '20',
  applique_cloison: '16',
  wc: '16',
  lavabo: '16',
  evier: '16',
  douche: '16',
  baignoire: '16',
  lave_linge: '16',
  lave_vaisselle: '16',
  robinet_ext: '16',
  chauffe_eau: '20',
  groupe_hydro: '26',
  adoucisseur: '26',
};

export const DUAL_WATER_FIXTURES: TerminalFixtureType[] = [
  'lavabo',
  'douche',
  'baignoire',
  'evier',
];

export function isDualWaterFixture(t?: TerminalFixtureType): boolean {
  return Boolean(t && DUAL_WATER_FIXTURES.includes(t));
}

export interface StartFixtureSpec {
  presentType: PresentFittingType;
  defaultDiameter: BuilderDiameter;
  defaultWater: WaterType;
  threadLabel: string;
}

export const START_FIXTURE_SPEC: Record<StartFixtureType, StartFixtureSpec> = {
  compteur_m_20_27: {
    presentType: 'm_20_27',
    defaultDiameter: '26',
    defaultWater: 'f',
    threadLabel: 'Mâle 3/4" (20×27)',
  },
  compteur_f_20_27: {
    presentType: 'f_20_27',
    defaultDiameter: '26',
    defaultWater: 'f',
    threadLabel: 'Femelle 3/4" (20×27)',
  },
  compteur_f_26_34: {
    presentType: 'f_26_34',
    defaultDiameter: '26',
    defaultWater: 'f',
    threadLabel: 'Femelle 1" (26×34)',
  },
  groupe_hydro_f_26_34: {
    presentType: 'f_26_34',
    defaultDiameter: '26',
    defaultWater: 'f',
    threadLabel: 'Femelle 1" (26×34)',
  },
  pehd_25: {
    presentType: 'pe_25',
    defaultDiameter: '26',
    defaultWater: 'f',
    threadLabel: 'PEHD Ø25',
  },
  pehd_32: {
    presentType: 'pe_32',
    defaultDiameter: '26',
    defaultWater: 'f',
    threadLabel: 'PEHD Ø32',
  },
  chauffe_eau: {
    presentType: 'm_20_27',
    defaultDiameter: '20',
    defaultWater: 'c',
    threadLabel: 'Mâle 3/4" (20×27)',
  },
  attente_cuivre: {
    presentType: 'cuivre_16',
    defaultDiameter: '16',
    defaultWater: 'f',
    threadLabel: 'Cuivre existant Ø16',
  },
};

export interface TerminalFixtureSpec {
  defaultDiameter: BuilderDiameter;
  defaultMounting: OutletMounting;
  presentType: PresentFittingType;
  defaultSchell: boolean;
  schellShortLabel: string;
  schellCatalogId: string;
  schellLabel: string;
  threadLabel: string;
  isDual: boolean;
  forceColdWater?: boolean;
  isSupplySource?: boolean;
}

export const TERMINAL_FIXTURE_SPEC: Record<TerminalFixtureType, TerminalFixtureSpec> = {
  wc: {
    defaultDiameter: '16',
    defaultMounting: 'apparent',
    presentType: 'm_12_17',
    defaultSchell: true,
    schellShortLabel: 'Robinet équerre WC 3/8"',
    schellCatalogId: 'rob-wc-1217',
    schellLabel: 'Robinet d’arrêt WC équerre M/M 3/8" (12×17)',
    threadLabel: '3/8" (12×17)',
    isDual: false,
  },
  lave_vaisselle: {
    defaultDiameter: '16',
    defaultMounting: 'apparent',
    presentType: 'f_20_27',
    defaultSchell: true,
    schellShortLabel: 'Robinet L-V 3/4"',
    schellCatalogId: 'rob-mal-2027',
    schellLabel: 'Robinet machine à laver / L-V mâle 3/4" (20×27)',
    threadLabel: '3/4" (20×27)',
    isDual: false,
    forceColdWater: true,
  },
  lave_linge: {
    defaultDiameter: '16',
    defaultMounting: 'apparent',
    presentType: 'f_20_27',
    defaultSchell: true,
    schellShortLabel: 'Robinet M-A-L 3/4"',
    schellCatalogId: 'rob-mal-2027',
    schellLabel: 'Robinet machine à laver / L-V mâle 3/4" (20×27)',
    threadLabel: '3/4" (20×27)',
    isDual: false,
    forceColdWater: true,
  },
  lavabo: {
    defaultDiameter: '16',
    defaultMounting: 'cloison_creuse',
    presentType: 'flexible_38',
    defaultSchell: true,
    schellShortLabel: 'Vannes Schell (×2)',
    schellCatalogId: 'rob-schell-1217',
    schellLabel: 'Robinet d’arrêt Schell équerre chromé M 1/2" → M 3/8" (12×17)',
    threadLabel: '3/8" (12×17)',
    isDual: true,
  },
  evier: {
    defaultDiameter: '16',
    defaultMounting: 'cloison_creuse',
    presentType: 'flexible_38',
    defaultSchell: true,
    schellShortLabel: 'Vannes Schell (×2)',
    schellCatalogId: 'rob-schell-1217',
    schellLabel: 'Robinet d’arrêt Schell équerre chromé M 1/2" → M 3/8" (12×17)',
    threadLabel: '3/8" (12×17)',
    isDual: true,
  },
  douche: {
    defaultDiameter: '16',
    defaultMounting: 'encastre',
    presentType: 'm_15_21',
    defaultSchell: false,
    schellShortLabel: 'Vannes Schell (×2)',
    schellCatalogId: 'rob-schell-1521',
    schellLabel: 'Robinet d’arrêt Schell équerre chromé M 1/2" → M 1/2" (15×21)',
    threadLabel: '1/2" (15×21)',
    isDual: true,
  },
  baignoire: {
    defaultDiameter: '16',
    defaultMounting: 'encastre',
    presentType: 'm_15_21',
    defaultSchell: false,
    schellShortLabel: 'Vannes Schell (×2)',
    schellCatalogId: 'rob-schell-1521',
    schellLabel: 'Robinet d’arrêt Schell équerre chromé M 1/2" → M 1/2" (15×21)',
    threadLabel: '1/2" (15×21)',
    isDual: true,
  },
  robinet_ext: {
    defaultDiameter: '16',
    defaultMounting: 'exterieur',
    presentType: 'm_15_21',
    defaultSchell: true,
    schellShortLabel: 'Robinet puisage ext. 1/2"',
    schellCatalogId: 'rob-ext-1521',
    schellLabel: 'Robinet de puisage extérieur 1/2" (15×21) + nez 3/4"',
    threadLabel: '1/2" (15×21)',
    isDual: false,
    forceColdWater: true,
  },
  chauffe_eau: {
    defaultDiameter: '20',
    defaultMounting: 'apparent',
    presentType: 'm_20_27',
    defaultSchell: false,
    schellShortLabel: 'Vanne d’arrêt 3/4"',
    schellCatalogId: 'vanne-mf-20',
    schellLabel: 'Vanne d’arrêt laiton 1/4 tour M/F 3/4" (20×27)',
    threadLabel: 'Mâle 3/4" (20×27)',
    isDual: false,
    forceColdWater: true,
  },
  groupe_hydro: {
    defaultDiameter: '26',
    defaultMounting: 'apparent',
    presentType: 'f_26_34',
    defaultSchell: false,
    schellShortLabel: 'Vanne sortie 1" (auto)',
    schellCatalogId: 'vanne-mf-26',
    schellLabel: 'Vanne d’arrêt laiton 1/4 tour M/F 1" (26×34)',
    threadLabel: 'Femelle 1" (26×34)',
    isDual: false,
    forceColdWater: true,
    isSupplySource: true,
  },
  adoucisseur: {
    defaultDiameter: '26',
    defaultMounting: 'apparent',
    presentType: 'm_26_34',
    defaultSchell: false,
    schellShortLabel: 'Vanne d’arrêt 1"',
    schellCatalogId: 'vanne-mf-26',
    schellLabel: 'Vanne d’arrêt laiton 1/4 tour M/F 1" (26×34)',
    threadLabel: '1" (26×34)',
    isDual: false,
    forceColdWater: true,
  },
  applique_cloison: {
    defaultDiameter: '16',
    defaultMounting: 'cloison_creuse',
    presentType: 'm_15_21',
    defaultSchell: false,
    schellShortLabel: 'Vanne Schell 1/2"',
    schellCatalogId: 'rob-schell-1521',
    schellLabel: 'Robinet d’arrêt Schell équerre chromé M 1/2" → M 1/2" (15×21)',
    threadLabel: '1/2" (15×21)',
    isDual: false,
  },
  raccord_f_15_21: {
    defaultDiameter: '16',
    defaultMounting: 'apparent',
    presentType: 'f_15_21',
    defaultSchell: false,
    schellShortLabel: 'Vanne Schell 1/2"',
    schellCatalogId: 'rob-schell-1521',
    schellLabel: 'Robinet d’arrêt Schell équerre chromé M 1/2" → M 1/2" (15×21)',
    threadLabel: 'Femelle 1/2" (15×21)',
    isDual: false,
  },
  raccord_m_15_21: {
    defaultDiameter: '16',
    defaultMounting: 'apparent',
    presentType: 'm_15_21',
    defaultSchell: false,
    schellShortLabel: 'Vanne Schell 1/2"',
    schellCatalogId: 'rob-schell-1521',
    schellLabel: 'Robinet d’arrêt Schell équerre chromé M 1/2" → M 1/2" (15×21)',
    threadLabel: 'Mâle 1/2" (15×21)',
    isDual: false,
  },
  raccord_f_20_27: {
    defaultDiameter: '20',
    defaultMounting: 'apparent',
    presentType: 'f_20_27',
    defaultSchell: false,
    schellShortLabel: 'Vanne d’arrêt 3/4"',
    schellCatalogId: 'vanne-mf-20',
    schellLabel: 'Vanne d’arrêt laiton 1/4 tour M/F 3/4" (20×27)',
    threadLabel: 'Femelle 3/4" (20×27)',
    isDual: false,
  },
};


