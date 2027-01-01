import {
  BUILDER_DIAMETERS,
  BuilderBomItem,
  BuilderBomSummary,
  BuilderDiameter,
  BuilderNetwork,
  BuilderNode,
  ComputedPlacement,
  DIR_VEC,
  DirKey,
  PortPlacement,
  START_FIXTURE_LABELS,
  StartFixtureType,
  TERMINAL_FIXTURE_LABELS,
  TerminalFixtureType,
  Vec3Tuple,
  isDualWaterFixture,
} from '../types/builder3d';
import {
  Collector,
  Diameter,
  OutletPoint,
  ProjectState,
  SchemaElement,
  TubeFinish,
  WaterLine,
} from '../types/plumbing';

export const STORAGE_KEY_BUILDER3D = 'plombplan_builder3d_v1';

/** Fixed 3D length (in world meters) for compact fitting bodies so geometry never overlaps */
export const FITTING_LENGTH = {
  compteur: 0.42,
  coudeArm: 0.16,
  teArm: 0.18,
  vanne: 0.24,
  collecteurInlet: 0.18,
  collecteurPortPitch: 0.28,
  collecteurPortRise: 0.16,
  raccord: 0.26,
};

function addVec(a: Vec3Tuple, dir: DirKey, dist: number): Vec3Tuple {
  const v = DIR_VEC[dir];
  return {
    x: a.x + v.x * dist,
    y: a.y + v.y * dist,
    z: a.z + v.z * dist,
  };
}

export function normalizeVec(v: Vec3Tuple): Vec3Tuple {
  const len = Math.hypot(v.x, v.y, v.z);
  if (len < 1e-6) return { x: 1, y: 0, z: 0 };
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

export function addVecDir(a: Vec3Tuple, dirVec: Vec3Tuple, dist: number): Vec3Tuple {
  return {
    x: a.x + dirVec.x * dist,
    y: a.y + dirVec.y * dist,
    z: a.z + dirVec.z * dist,
  };
}

function crossVec(a: Vec3Tuple, b: Vec3Tuple): Vec3Tuple {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function dotVec(a: Vec3Tuple, b: Vec3Tuple): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function normalizeAngleDeg(deg: number): number {
  const n = Math.round(deg) % 360;
  return n < 0 ? n + 360 : n;
}

export function nearestDirKey(v: Vec3Tuple): DirKey {
  const ax = Math.abs(v.x);
  const ay = Math.abs(v.y);
  const az = Math.abs(v.z);
  if (ax >= ay && ax >= az) return v.x >= 0 ? '+x' : '-x';
  if (ay >= ax && ay >= az) return v.y >= 0 ? '+y' : '-y';
  return v.z >= 0 ? '+z' : '-z';
}

/**
 * Orthonormal clock-face frame perpendicular to any incoming unit flow vector:
 * - Horizontal pipe: 0° = ↑ Haut (+Y), 90° = → Droite, 180° = ↓ Bas (−Y), 270° = ← Gauche
 * - Vertical pipe:   0° = Avant (+Z), 90° = Droite (+X), 180° = Arrière (−Z), 270° = Gauche (−X)
 */
export function getElbowFrame(inVec: Vec3Tuple): { up: Vec3Tuple; right: Vec3Tuple; isVertical: boolean } {
  const f = normalizeVec(inVec);
  if (Math.abs(f.y) > 0.9) {
    return {
      up: { x: 0, y: 0, z: 1 },
      right: { x: 1, y: 0, z: 0 },
      isVertical: true,
    };
  }
  const worldUp = { x: 0, y: 1, z: 0 };
  const right = normalizeVec(crossVec(f, worldUp));
  const up = normalizeVec(crossVec(right, f));
  return { up, right, isVertical: false };
}

export function elbowOutVecFromAngle(inVec: Vec3Tuple, angleDeg: number): Vec3Tuple {
  const { up, right } = getElbowFrame(inVec);
  const rad = (normalizeAngleDeg(angleDeg) * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return normalizeVec({
    x: up.x * c + right.x * s,
    y: up.y * c + right.y * s,
    z: up.z * c + right.z * s,
  });
}

export function angleFromOutVec(inVec: Vec3Tuple, targetVec: Vec3Tuple): number {
  const { up, right } = getElbowFrame(inVec);
  const tv = normalizeVec(targetVec);
  const cy = dotVec(tv, up);
  const sx = dotVec(tv, right);
  if (Math.abs(cy) < 1e-4 && Math.abs(sx) < 1e-4) return 0;
  return normalizeAngleDeg((Math.atan2(sx, cy) * 180) / Math.PI);
}

export function angleFromDirKey(inVec: Vec3Tuple, targetDir: DirKey): number {
  return angleFromOutVec(inVec, DIR_VEC[targetDir]);
}

export interface DtuBendLimits {
  outerMm: number;
  handMinMm: number;
  toolMinMm: number;
  handMinM: number;
  toolMinM: number;
}

/**
 * French DTU 60.11 / CSTB Avis Technique minimum bend radius rules for multilayer pipe (tube multicouche):
 * - Manual bend (sans ressort / sans cintreuse): R_min = 5 × D_ext
 * - With bending spring or mechanical bender (ressort à cintrer / cintreuse): R_min = 3.5 × D_ext
 */
export function getDtuBendLimits(diameter: BuilderDiameter): DtuBendLimits {
  const outerMm = Number(diameter) || 16;
  const handMinMm = Math.round(outerMm * 5);
  const toolMinMm = Math.round(outerMm * 3.5);
  return {
    outerMm,
    handMinMm,
    toolMinMm,
    handMinM: handMinMm / 1000,
    toolMinM: toolMinMm / 1000,
  };
}

export interface TubeCurveMetrics {
  arcLengthM: number;
  minRadiusM: number;
  startTangent: Vec3Tuple;
  endTangent: Vec3Tuple;
  midPoint: Vec3Tuple;
  dtuStatus: 'ok' | 'tool_required' | 'limit';
}

function quadBezierPoint(p0: Vec3Tuple, p1: Vec3Tuple, p2: Vec3Tuple, t: number): Vec3Tuple {
  const u = 1 - t;
  return {
    x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
    y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y,
    z: u * u * p0.z + 2 * u * t * p1.z + t * t * p2.z,
  };
}

export function evaluateTubeCurve(
  start: Vec3Tuple,
  end: Vec3Tuple,
  control: Vec3Tuple,
  diameter: BuilderDiameter
): TubeCurveMetrics {
  const limits = getDtuBendLimits(diameter);
  const samples = 28;
  let arcLength = 0;
  let prev = start;
  let maxKappa = 0;

  // Constant second derivative of Quadratic Bézier: B''(t) = 2(P2 - 2P1 + P0)
  const ddx = 2 * (end.x - 2 * control.x + start.x);
  const ddy = 2 * (end.y - 2 * control.y + start.y);
  const ddz = 2 * (end.z - 2 * control.z + start.z);

  for (let i = 1; i <= samples; i++) {
    const t = i / samples;
    const pt = quadBezierPoint(start, control, end, t);
    arcLength += Math.hypot(pt.x - prev.x, pt.y - prev.y, pt.z - prev.z);
    prev = pt;

    // First derivative: B'(t) = 2(1-t)(P1-P0) + 2t(P2-P1)
    const u = 1 - t;
    const dx = 2 * u * (control.x - start.x) + 2 * t * (end.x - control.x);
    const dy = 2 * u * (control.y - start.y) + 2 * t * (end.y - control.y);
    const dz = 2 * u * (control.z - start.z) + 2 * t * (end.z - control.z);
    const speedSq = dx * dx + dy * dy + dz * dz;
    if (speedSq > 1e-8) {
      const cx = dy * ddz - dz * ddy;
      const cy = dz * ddx - dx * ddz;
      const cz = dx * ddy - dy * ddx;
      const crossMag = Math.hypot(cx, cy, cz);
      const kappa = crossMag / Math.pow(speedSq, 1.5);
      if (kappa > maxKappa) maxKappa = kappa;
    }
  }

  const minRadiusM = maxKappa > 1e-4 ? 1 / maxKappa : Infinity;
  const startRaw = {
    x: control.x - start.x,
    y: control.y - start.y,
    z: control.z - start.z,
  };
  const endRaw = {
    x: end.x - control.x,
    y: end.y - control.y,
    z: end.z - control.z,
  };
  const chord = { x: end.x - start.x, y: end.y - start.y, z: end.z - start.z };
  const startTangent =
    Math.hypot(startRaw.x, startRaw.y, startRaw.z) > 1e-5
      ? normalizeVec(startRaw)
      : normalizeVec(chord);
  const endTangent =
    Math.hypot(endRaw.x, endRaw.y, endRaw.z) > 1e-5
      ? normalizeVec(endRaw)
      : normalizeVec(chord);

  let dtuStatus: 'ok' | 'tool_required' | 'limit' = 'ok';
  if (minRadiusM < limits.toolMinM - 0.0005) dtuStatus = 'limit';
  else if (minRadiusM < limits.handMinM) dtuStatus = 'tool_required';

  return {
    arcLengthM: Math.max(0.05, Math.round(arcLength * 100) / 100),
    minRadiusM,
    startTangent,
    endTangent,
    midPoint: quadBezierPoint(start, control, end, 0.5),
    dtuStatus,
  };
}

/**
 * Clamps a requested Quadratic Bézier control point toward the straight chord midpoint
 * so the bend radius NEVER drops below the strict DTU limit (3.5 × D with bending tool).
 */
export function clampControlToDtu(
  start: Vec3Tuple,
  end: Vec3Tuple,
  rawControl: Vec3Tuple,
  diameter: BuilderDiameter
): { control: Vec3Tuple; clamped: boolean; metrics: TubeCurveMetrics } {
  const rawMetrics = evaluateTubeCurve(start, end, rawControl, diameter);
  if (rawMetrics.dtuStatus !== 'limit') {
    return { control: rawControl, clamped: false, metrics: rawMetrics };
  }

  const mid: Vec3Tuple = {
    x: (start.x + end.x) / 2,
    y: (start.y + end.y) / 2,
    z: (start.z + end.z) / 2,
  };
  let lo = 0;
  let hi = 1;
  let bestControl = mid;
  for (let i = 0; i < 14; i++) {
    const f = (lo + hi) / 2;
    const cand: Vec3Tuple = {
      x: mid.x + (rawControl.x - mid.x) * f,
      y: mid.y + (rawControl.y - mid.y) * f,
      z: mid.z + (rawControl.z - mid.z) * f,
    };
    const m = evaluateTubeCurve(start, end, cand, diameter);
    if (m.dtuStatus === 'limit') {
      hi = f;
    } else {
      lo = f;
      bestControl = cand;
    }
  }
  const metrics = evaluateTubeCurve(start, end, bestControl, diameter);
  return {
    control: bestControl,
    clamped: true,
    metrics: { ...metrics, dtuStatus: 'limit' },
  };
}

export function formatElbowAngleShort(angleDeg: number, inVec?: Vec3Tuple): string {
  const a = normalizeAngleDeg(angleDeg);
  const isVert = inVec ? Math.abs(inVec.y) > 0.9 : false;
  if (a === 0) return isVert ? '0° (↙ Avant)' : '0° (↑ Haut)';
  if (a === 90) return '90° (→ Droite)';
  if (a === 180) return isVert ? '180° (↗ Arrière)' : '180° (↓ Bas)';
  if (a === 270) return '270° (← Gauche)';
  return `${a}°`;
}

export function oppositeDir(d: DirKey): DirKey {
  switch (d) {
    case '+x': return '-x';
    case '-x': return '+x';
    case '+y': return '-y';
    case '-y': return '+y';
    case '+z': return '-z';
    case '-z': return '+z';
  }
}

export function perpendicularDirs(d: DirKey): DirKey[] {
  if (d === '+x' || d === '-x') return ['+y', '-y', '+z', '-z'];
  if (d === '+y' || d === '-y') return ['+x', '-x', '+z', '-z'];
  return ['+x', '-x', '+y', '-y'];
}

export interface RelativeDirOption {
  key: DirKey;
  label: string;
  short: string;
}

/**
 * Returns the 4 perpendicular directions labeled relative to the incoming pipe axis
 * (looking in the direction the water flows).
 */
export function getRelativeDirOptions(inDir: DirKey): RelativeDirOption[] {
  if (inDir === '+y' || inDir === '-y') {
    return [
      { key: '-x', label: 'Gauche (−X)', short: '← Gauche' },
      { key: '+x', label: 'Droite (+X)', short: '→ Droite' },
      { key: '+z', label: 'Avant (+Z)', short: '↙ Avant' },
      { key: '-z', label: 'Arrière (−Z)', short: '↗ Arrière' },
    ];
  }
  const f = DIR_VEC[inDir];
  // right = forward x up (0,1,0) => (-f.z, 0, f.x)
  const rx = -f.z;
  const rz = f.x;
  const vecToKey = (x: number, y: number, z: number): DirKey => {
    if (x === 1) return '+x';
    if (x === -1) return '-x';
    if (y === 1) return '+y';
    if (y === -1) return '-y';
    if (z === 1) return '+z';
    return '-z';
  };
  const rightKey = vecToKey(rx, 0, rz);
  const leftKey = vecToKey(-rx, 0, -rz);
  return [
    { key: '+y', label: 'Vers le haut', short: '↑ Haut' },
    { key: '-y', label: 'Vers le bas', short: '↓ Bas' },
    { key: leftKey, label: 'À gauche (sens eau)', short: '← Gauche' },
    { key: rightKey, label: 'À droite (sens eau)', short: '→ Droite' },
  ];
}

export function resolveCollectorOutletDir(inDir: DirKey, requested?: DirKey): DirKey {
  const valid = perpendicularDirs(inDir);
  if (requested && valid.includes(requested)) return requested;
  if (inDir === '+y' || inDir === '-y') return '+z';
  return '+y';
}

export function radiusForDiameter(d: BuilderDiameter): number {
  switch (d) {
    case '16': return 0.032;
    case '20': return 0.04;
    case '25': return 0.048;
    case '26': return 0.052;
    case '32': return 0.062;
  }
}

export function dualFixtureSpacing(t?: TerminalFixtureType): number {
  // Standard French entraxe: 150 mm for shower/bath thermostatic mixers, 100 mm for sinks/basins
  if (t === 'douche' || t === 'baignoire') return 0.15;
  return 0.1;
}

export function getDualFixtureOffsetDir(inDir: DirKey): DirKey {
  if (inDir === '+y' || inDir === '-y') return '+x';
  const f = DIR_VEC[inDir];
  // Horizontal right perpendicular to incoming flow
  const rx = -f.z;
  const rz = f.x;
  if (rx === 1) return '+x';
  if (rx === -1) return '-x';
  if (rz === 1) return '+z';
  return '-z';
}

export interface ChauffeEauGeometry {
  tankCenter: Vec3Tuple;
  tankRadius: number;
  tankHeight: number;
  coldBottomPos: Vec3Tuple;
  hotPos: Vec3Tuple;
  hotDir: DirKey;
  sideDir: DirKey;
  isVerticalFeed: boolean;
}

/**
 * Shared 3D geometry definition for a French vertical water heater (cumulus / ballon ECS):
 * BOTH the cold inlet (EF, bleu) AND the hot outlet (EC, rouge) are strictly UNDERNEATH the tank.
 */
export function computeChauffeEauGeometry(start: Vec3Tuple, inDir: DirKey): ChauffeEauGeometry {
  const tankRadius = 0.21;
  const tankHeight = 0.62;
  const spacing = 0.24;
  const isVerticalFeed = inDir === '+y' || inDir === '-y';

  if (isVerticalFeed) {
    const sideDir: DirKey = '+x';
    const coldBottomPos: Vec3Tuple = { ...start };
    const hotPos: Vec3Tuple = {
      x: start.x + spacing,
      y: start.y,
      z: start.z,
    };
    const tankCenter: Vec3Tuple = {
      x: start.x + spacing / 2,
      y: start.y + 0.16 + tankHeight / 2,
      z: start.z,
    };
    return {
      tankCenter,
      tankRadius,
      tankHeight,
      coldBottomPos,
      hotPos,
      hotDir: '-y',
      sideDir,
      isVerticalFeed: true,
    };
  }

  // Horizontal feed: pipe arrives beneath tank bottom, turns up into EF nipple;
  // hot outlet (EC) exits straight DOWN (-Y) right beside it under the same bottom dome!
  const sideDir = getDualFixtureOffsetDir(inDir);
  const vSide = DIR_VEC[sideDir];
  const coldBottomPos = addVec(start, inDir, 0.2);
  const hotPos: Vec3Tuple = {
    x: coldBottomPos.x + vSide.x * spacing,
    y: start.y,
    z: coldBottomPos.z + vSide.z * spacing,
  };
  const tankCenter: Vec3Tuple = {
    x: coldBottomPos.x + vSide.x * (spacing / 2),
    y: start.y + 0.16 + tankHeight / 2,
    z: coldBottomPos.z + vSide.z * (spacing / 2),
  };
  return {
    tankCenter,
    tankRadius,
    tankHeight,
    coldBottomPos,
    hotPos,
    hotDir: '-y',
    sideDir,
    isVerticalFeed: false,
  };
}

export function createStarterNetwork(): BuilderNetwork {
  return {
    name: 'Arrivée compteur → Collecteur 5 voies',
    nodes: [
      {
        id: 'n-start',
        parentId: null,
        parentPort: 0,
        kind: 'compteur',
        label: 'Compteur d’eau (M 3/4" 20×27)',
        water: 'f',
        diameter: '26',
        dir: '+x',
        startType: 'compteur_m_20_27',
      },
      {
        id: 'n-t1',
        parentId: 'n-start',
        parentPort: 0,
        kind: 'tube',
        label: 'Alimentation horizontale',
        water: 'f',
        diameter: '25',
        lengthM: 5,
        dir: '+x',
        finish: 'gaine',
        note: 'Multicouche 25/26 mm',
      },
      {
        id: 'n-c1',
        parentId: 'n-t1',
        parentPort: 0,
        kind: 'coude',
        label: 'Coude 90° vers le haut',
        water: 'f',
        diameter: '25',
        dir: '+y',
      },
      {
        id: 'n-t2',
        parentId: 'n-c1',
        parentPort: 0,
        kind: 'tube',
        label: 'Colonne montante',
        water: 'f',
        diameter: '25',
        lengthM: 3,
        dir: '+y',
        finish: 'nu',
      },
      {
        id: 'n-col1',
        parentId: 'n-t2',
        parentPort: 0,
        kind: 'collecteur',
        label: 'Collecteur principal 5 voies',
        water: 'f',
        diameter: '26',
        dir: '+y',
        outletDir: '+z',
        ways: 5,
        integratedValves: true,
      },
      // Branch 1 (Voie 1): WC (froid uniquement)
      {
        id: 'n-b1-t1',
        parentId: 'n-col1',
        parentPort: 0,
        kind: 'tube',
        label: 'Voie 1 — Départ WC',
        water: 'f',
        diameter: '16',
        lengthM: 2.2,
        dir: '+z',
        finish: 'gaine',
      },
      {
        id: 'n-b1-c1',
        parentId: 'n-b1-t1',
        parentPort: 0,
        kind: 'coude',
        label: 'Coude 90° droite',
        water: 'f',
        diameter: '16',
        dir: '+x',
      },
      {
        id: 'n-b1-t2',
        parentId: 'n-b1-c1',
        parentPort: 0,
        kind: 'tube',
        label: 'Alimentation WC',
        water: 'f',
        diameter: '16',
        lengthM: 1.4,
        dir: '+x',
        finish: 'gaine',
      },
      {
        id: 'n-b1-end',
        parentId: 'n-b1-t2',
        parentPort: 0,
        kind: 'raccord',
        label: 'WC RdC',
        water: 'f',
        diameter: '16',
        dir: '+x',
        terminalType: 'wc',
      },
      // Branch 2 (Voie 2): Lavabo (1 chaud + 1 froid — entrée EC en attente de raccordement)
      {
        id: 'n-b2-t1',
        parentId: 'n-col1',
        parentPort: 1,
        kind: 'tube',
        label: 'Voie 2 — EF Lavabo',
        water: 'f',
        diameter: '16',
        lengthM: 2.8,
        dir: '+z',
        finish: 'gaine',
      },
      {
        id: 'n-b2-c1',
        parentId: 'n-b2-t1',
        parentPort: 0,
        kind: 'coude',
        label: 'Coude 90° droite',
        water: 'f',
        diameter: '16',
        dir: '+x',
      },
      {
        id: 'n-b2-t2',
        parentId: 'n-b2-c1',
        parentPort: 0,
        kind: 'tube',
        label: 'Arrivée EF Lavabo',
        water: 'f',
        diameter: '16',
        lengthM: 0.9,
        dir: '+x',
        finish: 'gaine',
      },
      {
        id: 'n-b2-end',
        parentId: 'n-b2-t2',
        parentPort: 0,
        kind: 'raccord',
        label: 'Lavabo SdB',
        water: 'f',
        diameter: '16',
        dir: '+x',
        terminalType: 'lavabo',
      },
      // Branch 3 (Voie 3): Alimentation EF → Chauffe-eau → Sortie EC → Collecteur EC 3 voies
      {
        id: 'n-b3-t1',
        parentId: 'n-col1',
        parentPort: 2,
        kind: 'tube',
        label: 'Voie 3 — EF Chauffe-eau',
        water: 'f',
        diameter: '20',
        lengthM: 1.0,
        dir: '+z',
        finish: 'nu',
      },
      {
        id: 'n-ce1',
        parentId: 'n-b3-t1',
        parentPort: 0,
        kind: 'raccord',
        label: 'Chauffe-eau 200L',
        water: 'f',
        diameter: '20',
        dir: '+z',
        terminalType: 'chauffe_eau',
      },
      {
        id: 'n-ec-t1',
        parentId: 'n-ce1',
        parentPort: 0,
        kind: 'tube',
        label: 'Descente EC sous ballon',
        water: 'c',
        diameter: '20',
        lengthM: 0.45,
        dir: '-y',
        finish: 'isole',
      },
      {
        id: 'n-ec-c1',
        parentId: 'n-ec-t1',
        parentPort: 0,
        kind: 'coude',
        label: 'Coude 90° droite',
        water: 'c',
        diameter: '20',
        dir: '+x',
        elbowAngleDeg: 90,
      },
      {
        id: 'n-ec-t2',
        parentId: 'n-ec-c1',
        parentPort: 0,
        kind: 'tube',
        label: 'Vers collecteur EC',
        water: 'c',
        diameter: '20',
        lengthM: 0.65,
        dir: '+x',
        finish: 'isole',
      },
      {
        id: 'n-col-ec',
        parentId: 'n-ec-t2',
        parentPort: 0,
        kind: 'collecteur',
        label: 'Collecteur EC 3 voies',
        water: 'c',
        diameter: '20',
        dir: '+x',
        outletDir: '+z',
        collectorInletGender: 'femelle',
        ways: 3,
        integratedValves: true,
      },
    ],
  };
}

export function createEmptyNetwork(name = 'Nouveau réseau 3D'): BuilderNetwork {
  return {
    name,
    nodes: [],
  };
}

export function createBlankNetwork(
  startType: StartFixtureType = 'compteur_m_20_27',
  diameter: BuilderDiameter = '26',
  water: 'f' | 'c' = 'f'
): BuilderNetwork {
  return {
    name: 'Nouveau réseau 3D',
    nodes: [
      {
        id: 'n-start-' + Date.now(),
        parentId: null,
        parentPort: 0,
        kind: 'compteur',
        label: START_FIXTURE_LABELS[startType],
        water,
        diameter,
        dir: '+x',
        startType,
      },
    ],
  };
}

/**
 * Walks upward from a node to inherit the nearest previous tube's finish ('nu' | 'gaine' | 'isole').
 */
export function findUpstreamTubeFinish(
  network: BuilderNetwork,
  nodeId: string
): TubeFinish | null {
  const byId = new Map<string, BuilderNode>();
  network.nodes.forEach((n) => byId.set(n.id, n));
  let cur: BuilderNode | undefined = byId.get(nodeId);
  let guard = 0;
  while (cur && guard < 100) {
    if (cur.kind === 'tube' && cur.finish) return cur.finish;
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
    guard++;
  }
  return null;
}

export function loadBuilderNetwork(): BuilderNetwork {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_BUILDER3D);
    if (!raw) return createStarterNetwork();
    const parsed = JSON.parse(raw) as Partial<BuilderNetwork>;
    if (!parsed || !Array.isArray(parsed.nodes)) {
      return createStarterNetwork();
    }
    if (parsed.nodes.length === 0) {
      return {
        name: typeof parsed.name === 'string' && parsed.name ? parsed.name : 'Nouveau réseau 3D',
        nodes: [],
      };
    }
    let nodes = parsed.nodes as BuilderNode[];

    // Migrate old cached starter chauffe-eau hot outlet that used to exit upward (+y) through the tank top
    const ceNode = nodes.find((n) => n.id === 'n-ce1' && n.terminalType === 'chauffe_eau');
    const oldEcTube = nodes.find(
      (n) => n.id === 'n-ec-t1' && n.parentId === 'n-ce1' && n.dir === '+y'
    );
    if (ceNode && oldEcTube) {
      const hasColEc = nodes.some((n) => n.id === 'n-col-ec');
      const hasElbowEc = nodes.some((n) => n.id === 'n-ec-c1');
      nodes = nodes.map((n) => {
        if (n.id === 'n-ec-t1') {
          return {
            ...n,
            label: 'Descente EC sous ballon',
            dir: '-y',
            lengthM: 0.45,
          };
        }
        if (n.id === 'n-col-ec' && !hasElbowEc) {
          return { ...n, parentId: 'n-ec-t2', dir: '+x' };
        }
        return n;
      });
      if (hasColEc && !hasElbowEc) {
        nodes.push(
          {
            id: 'n-ec-c1',
            parentId: 'n-ec-t1',
            parentPort: 0,
            kind: 'coude',
            label: 'Coude 90° droite',
            water: 'c',
            diameter: '20',
            dir: '+x',
            elbowAngleDeg: 90,
          },
          {
            id: 'n-ec-t2',
            parentId: 'n-ec-c1',
            parentPort: 0,
            kind: 'tube',
            label: 'Vers collecteur EC',
            water: 'c',
            diameter: '20',
            lengthM: 0.65,
            dir: '+x',
            finish: 'isole',
          }
        );
      }
    }

    // Migrate old starter meter from legacy F 3/4" default to Mâle 3/4" (20×27)
    nodes = nodes.map((n) => {
      if (
        n.id === 'n-start' &&
        n.kind === 'compteur' &&
        n.startType === 'compteur_f_20_27' &&
        n.label === 'Compteur d’eau (F 3/4")'
      ) {
        return {
          ...n,
          startType: 'compteur_m_20_27',
          label: 'Compteur d’eau (M 3/4" 20×27)',
        };
      }
      return n;
    });

    return {
      name: typeof parsed.name === 'string' && parsed.name ? parsed.name : 'Réseau 3D',
      nodes,
    };
  } catch {
    return createStarterNetwork();
  }
}

export function saveBuilderNetwork(net: BuilderNetwork): void {
  try {
    localStorage.setItem(STORAGE_KEY_BUILDER3D, JSON.stringify(net));
  } catch {
    // ignore storage errors
  }
}

/**
 * Pure topological + geometric 3D layout solver.
 * Places every piece cleanly end-to-end with zero overlaps, starting slightly above the ground grid.
 */
export function computeBuilderLayout(network: BuilderNetwork): {
  placements: ComputedPlacement[];
  byId: Map<string, ComputedPlacement>;
  openPorts: PortPlacement[];
  fixtureTargets: PortPlacement[];
  bounds: { min: Vec3Tuple; max: Vec3Tuple; center: Vec3Tuple; span: number };
} {
  const childrenByParentPort = new Map<string, BuilderNode>();
  const childrenByParent = new Map<string, BuilderNode[]>();
  const connectedFixturePorts = new Map<string, string>();
  const nodeById = new Map<string, BuilderNode>();

  for (const n of network.nodes) {
    nodeById.set(n.id, n);
    if (n.parentId) {
      childrenByParentPort.set(`${n.parentId}:${n.parentPort}`, n);
      const arr = childrenByParent.get(n.parentId) || [];
      arr.push(n);
      childrenByParent.set(n.parentId, arr);
    }
    if (n.connectsToFixture) {
      connectedFixturePorts.set(
        `${n.connectsToFixture.nodeId}:${n.connectsToFixture.portIndex}`,
        n.id
      );
    }
  }

  const roots = network.nodes.filter((n) => !n.parentId || !nodeById.has(n.parentId));
  const placements: ComputedPlacement[] = [];
  const byId = new Map<string, ComputedPlacement>();
  const openPorts: PortPlacement[] = [];
  const fixtureTargets: PortPlacement[] = [];

  const placeNode = (
    node: BuilderNode,
    start: Vec3Tuple,
    inDir: DirKey,
    depth: number,
    inVecParam?: Vec3Tuple
  ) => {
    const inVec = inVecParam ? normalizeVec(inVecParam) : DIR_VEC[inDir];
    let end: Vec3Tuple = start;
    let outDir: DirKey = node.dir || inDir;
    let outVec: Vec3Tuple = inVec;
    let curveControl: Vec3Tuple | undefined;
    let curveMinRadiusM: number | undefined;
    let curveArcLengthM: number | undefined;
    let curveDtuStatus: 'ok' | 'tool_required' | 'limit' | undefined;
    const ports: PortPlacement[] = [];

    if (node.kind === 'compteur') {
      outDir = node.dir || '+x';
      outVec = DIR_VEC[outDir];
      end = addVec(start, outDir, FITTING_LENGTH.compteur);
      const child = childrenByParentPort.get(`${node.id}:0`) || null;
      ports.push({
        nodeId: node.id,
        portIndex: 0,
        label: 'Sortie',
        pos: end,
        dir: outDir,
        dirVec: outVec,
        water: node.water,
        diameter: node.diameter,
        occupiedById: child?.id ?? null,
      });
    } else if (node.kind === 'tube') {
      const len = Math.max(0.02, Math.min(40, Number(node.lengthM) || 1));
      const hasEndOffset =
        Boolean(node.endOffset) &&
        Math.hypot(node.endOffset!.x, node.endOffset!.y, node.endOffset!.z) > 0.05;
      const hasBendOffset =
        Boolean(node.bendOffset) &&
        Math.hypot(node.bendOffset!.x, node.bendOffset!.y, node.bendOffset!.z) > 0.015;

      if (hasEndOffset) {
        end = {
          x: start.x + node.endOffset!.x,
          y: start.y + node.endOffset!.y,
          z: start.z + node.endOffset!.z,
        };
      } else {
        // Default: pipes always follow the exact axis of their parent accessory unless manually redirected
        const followParentAxis = Boolean(inVecParam) && (!node.dir || node.dir === inDir);
        if (followParentAxis) {
          outVec = inVec;
          outDir = nearestDirKey(outVec);
        } else {
          outDir = node.dir || inDir;
          outVec = DIR_VEC[outDir];
        }
        end = addVecDir(start, outVec, len);
      }

      if (hasEndOffset || hasBendOffset) {
        const mid: Vec3Tuple = {
          x: (start.x + end.x) / 2,
          y: (start.y + end.y) / 2,
          z: (start.z + end.z) / 2,
        };
        const rawCtrl: Vec3Tuple = hasBendOffset
          ? {
              x: mid.x + node.bendOffset!.x,
              y: mid.y + node.bendOffset!.y,
              z: mid.z + node.bendOffset!.z,
            }
          : mid;
        const { control, metrics } = clampControlToDtu(start, end, rawCtrl, node.diameter);
        if (hasBendOffset) {
          curveControl = control;
          curveMinRadiusM = metrics.minRadiusM;
          curveDtuStatus = metrics.dtuStatus;
        }
        curveArcLengthM = metrics.arcLengthM;
        outVec = hasBendOffset
          ? metrics.endTangent
          : normalizeVec({ x: end.x - start.x, y: end.y - start.y, z: end.z - start.z });
        outDir = nearestDirKey(outVec);
      } else {
        curveArcLengthM = len;
        curveDtuStatus = 'ok';
      }

      const child = childrenByParentPort.get(`${node.id}:0`) || null;
      ports.push({
        nodeId: node.id,
        portIndex: 0,
        label: 'Bout du tube',
        pos: end,
        dir: outDir,
        dirVec: outVec,
        water: node.water,
        diameter: node.diameter,
        occupiedById: child?.id ?? null,
      });
    } else if (node.kind === 'coude') {
      const pivot = addVecDir(start, inVec, FITTING_LENGTH.coudeArm);
      const safeOut =
        node.dir && node.dir !== inDir && node.dir !== oppositeDir(inDir)
          ? node.dir
          : perpendicularDirs(inDir)[0];
      const angleDeg =
        typeof node.elbowAngleDeg === 'number' && Number.isFinite(node.elbowAngleDeg)
          ? normalizeAngleDeg(node.elbowAngleDeg)
          : angleFromDirKey(inVec, safeOut);
      outVec = elbowOutVecFromAngle(inVec, angleDeg);
      outDir = nearestDirKey(outVec);
      end = addVecDir(pivot, outVec, FITTING_LENGTH.coudeArm);
      const child = childrenByParentPort.get(`${node.id}:0`) || null;
      ports.push({
        nodeId: node.id,
        portIndex: 0,
        label: `Sortie ${formatElbowAngleShort(angleDeg, inVec)}`,
        pos: end,
        dir: outDir,
        dirVec: outVec,
        water: node.water,
        diameter: node.reducedTo || node.diameter,
        occupiedById: child?.id ?? null,
      });
    } else if (node.kind === 'te') {
      const center = addVecDir(start, inVec, FITTING_LENGTH.teArm);
      outDir = inDir;
      outVec = inVec;
      end = addVecDir(center, inVec, FITTING_LENGTH.teArm);
      const safeBranch =
        node.branchDir &&
        node.branchDir !== inDir &&
        node.branchDir !== oppositeDir(inDir)
          ? node.branchDir
          : perpendicularDirs(inDir)[0];
      const brAngle =
        typeof node.branchAngleDeg === 'number' && Number.isFinite(node.branchAngleDeg)
          ? normalizeAngleDeg(node.branchAngleDeg)
          : angleFromDirKey(inVec, safeBranch);
      const branchVec = elbowOutVecFromAngle(inVec, brAngle);
      const branchDirKey = nearestDirKey(branchVec);
      const branchEnd = addVecDir(center, branchVec, FITTING_LENGTH.teArm);

      const child0 = childrenByParentPort.get(`${node.id}:0`) || null;
      const child1 = childrenByParentPort.get(`${node.id}:1`) || null;
      ports.push({
        nodeId: node.id,
        portIndex: 0,
        label: 'Passage droit',
        pos: end,
        dir: inDir,
        dirVec: inVec,
        water: node.water,
        diameter: node.diameter,
        occupiedById: child0?.id ?? null,
      });
      ports.push({
        nodeId: node.id,
        portIndex: 1,
        label: `Piquage ${formatElbowAngleShort(brAngle, inVec)}`,
        pos: branchEnd,
        dir: branchDirKey,
        dirVec: branchVec,
        water: node.water,
        diameter: node.reducedTo || node.diameter,
        occupiedById: child1?.id ?? null,
      });
    } else if (node.kind === 'vanne') {
      outDir = inDir;
      outVec = inVec;
      end = addVecDir(start, inVec, FITTING_LENGTH.vanne);
      const child = childrenByParentPort.get(`${node.id}:0`) || null;
      ports.push({
        nodeId: node.id,
        portIndex: 0,
        label: 'Sortie vanne',
        pos: end,
        dir: outDir,
        dirVec: outVec,
        water: node.water,
        diameter: node.diameter,
        occupiedById: child?.id ?? null,
      });
    } else if (node.kind === 'collecteur') {
      // End-fed Mâle/Femelle manifold: inlet enters axially along `inVec`, bar extends along `inVec`,
      // outlets exit perpendicularly along continuous `outletAngleDeg` (or `outletDir`), and the far axial end stays open.
      const ways = Math.max(2, Math.min(8, Math.round(node.ways || 4)));
      const fallbackOutletDir = resolveCollectorOutletDir(inDir, node.outletDir);
      const colAngle =
        typeof node.outletAngleDeg === 'number' && Number.isFinite(node.outletAngleDeg)
          ? normalizeAngleDeg(node.outletAngleDeg)
          : angleFromDirKey(inVec, fallbackOutletDir);
      const outletVec = elbowOutVecFromAngle(inVec, colAngle);
      const outletDirKey = nearestDirKey(outletVec);
      const inletGender = node.collectorInletGender || 'femelle';
      const farGenderLabel = inletGender === 'femelle' ? 'Bout Mâle' : 'Bout Femelle';
      const firstStation = FITTING_LENGTH.collecteurInlet;
      const pitch = FITTING_LENGTH.collecteurPortPitch;
      end = addVecDir(start, inVec, firstStation + (ways - 1) * pitch + 0.16);
      outDir = outletDirKey;
      outVec = outletVec;

      for (let w = 0; w < ways; w++) {
        const onBar = addVecDir(start, inVec, firstStation + w * pitch);
        const portPos = addVecDir(onBar, outletVec, FITTING_LENGTH.collecteurPortRise);
        const child = childrenByParentPort.get(`${node.id}:${w}`) || null;
        ports.push({
          nodeId: node.id,
          portIndex: w,
          label: `Voie ${w + 1}`,
          pos: portPos,
          dir: outletDirKey,
          dirVec: outletVec,
          water: node.water,
          diameter: '16',
          occupiedById: child?.id ?? null,
        });
      }

      // Opposite axial entry/continuation port (index = ways)
      const farChild = childrenByParentPort.get(`${node.id}:${ways}`) || null;
      ports.push({
        nodeId: node.id,
        portIndex: ways,
        label: farGenderLabel,
        pos: end,
        dir: inDir,
        dirVec: inVec,
        water: node.water,
        diameter: node.diameter,
        occupiedById: farChild?.id ?? null,
      });
    } else if (node.kind === 'raccord' && node.terminalType === 'chauffe_eau') {
      // Water heater ALWAYS has a cold inlet (EF) and a mandatory hot outlet (EC)
      const geom = computeChauffeEauGeometry(start, inDir);
      end = geom.hotPos;
      outDir = geom.hotDir;
      outVec = DIR_VEC[geom.hotDir];
      const hotChild = childrenByParentPort.get(`${node.id}:0`) || null;
      ports.push({
        nodeId: node.id,
        portIndex: 0,
        label: 'Sortie EC (chaud)',
        pos: geom.hotPos,
        dir: geom.hotDir,
        dirVec: DIR_VEC[geom.hotDir],
        water: 'c',
        diameter: node.diameter,
        occupiedById: hotChild?.id ?? null,
        role: 'outlet',
      });
    } else {
      // 'raccord' terminal fitting / appliance
      outDir = inDir;
      outVec = inVec;
      end = addVecDir(start, inVec, FITTING_LENGTH.raccord);
      if (isDualWaterFixture(node.terminalType)) {
        const sideDir = getDualFixtureOffsetDir(inDir);
        const spacing = dualFixtureSpacing(node.terminalType);
        const neededWater = node.water === 'f' ? 'c' : 'f';
        const targetPos = addVec(start, sideDir, spacing);
        const connectedById = connectedFixturePorts.get(`${node.id}:1`) || null;
        ports.push({
          nodeId: node.id,
          portIndex: 1,
          label: neededWater === 'c' ? 'Entrée EC (chaud)' : 'Entrée EF (froid)',
          pos: targetPos,
          dir: inDir,
          dirVec: inVec,
          water: neededWater,
          diameter: node.diameter,
          occupiedById: null,
          role: 'fixture_target',
          connectedById,
        });
      }
    }

    const placement: ComputedPlacement = {
      node,
      start,
      end,
      inDir,
      outDir,
      inVec,
      outVec,
      ...(curveControl ? { curveControl } : {}),
      ...(curveMinRadiusM !== undefined ? { curveMinRadiusM } : {}),
      ...(curveArcLengthM !== undefined ? { curveArcLengthM } : {}),
      ...(curveDtuStatus ? { curveDtuStatus } : {}),
      ports,
      depth,
    };
    placements.push(placement);
    byId.set(node.id, placement);

    for (const p of ports) {
      if (p.role === 'fixture_target') {
        if (!p.connectedById) {
          fixtureTargets.push(p);
        }
        continue;
      }
      if (!p.occupiedById) {
        // If this node terminates directly into a dual-water fixture inlet, its port is closed
        if (!node.connectsToFixture) {
          openPorts.push(p);
        }
      } else {
        const childNode = nodeById.get(p.occupiedById);
        if (childNode) {
          placeNode(childNode, p.pos, p.dir, depth + 1, p.dirVec);
        }
      }
    }
  };

  roots.forEach((root, idx) => {
    placeNode(root, { x: -2.4, y: 0.45, z: idx * 1.4 }, root.dir || '+x', 0);
  });

  // Bounds calculation
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  const expand = (v: Vec3Tuple) => {
    if (v.x < minX) minX = v.x;
    if (v.y < minY) minY = v.y;
    if (v.z < minZ) minZ = v.z;
    if (v.x > maxX) maxX = v.x;
    if (v.y > maxY) maxY = v.y;
    if (v.z > maxZ) maxZ = v.z;
  };
  if (placements.length === 0) {
    minX = -2; maxX = 2; minY = 0; maxY = 2; minZ = -2; maxZ = 2;
  } else {
    for (const pl of placements) {
      expand(pl.start);
      expand(pl.end);
      for (const p of pl.ports) expand(p.pos);
    }
  }
  const center = {
    x: (minX + maxX) / 2,
    y: (minY + maxY) / 2,
    z: (minZ + maxZ) / 2,
  };
  const span = Math.max(2.5, maxX - minX, maxY - minY, maxZ - minZ);

  return {
    placements,
    byId,
    openPorts,
    fixtureTargets,
    bounds: {
      min: { x: minX, y: minY, z: minZ },
      max: { x: maxX, y: maxY, z: maxZ },
      center,
      span,
    },
  };
}

/**
 * Extracts the companion branch polyline (collector/chauffe-eau → fixture) for a waiting dual-water fixture
 * and offsets it cleanly side-by-side at the fixture's entraxe so hot & cold pipes run parallel without crossing.
 */
function buildOffsetCompanionPolyline(
  targetPort: PortPlacement,
  network?: BuilderNetwork,
  layout?: ReturnType<typeof computeBuilderLayout>
): Vec3Tuple[] | null {
  if (!network || !layout) return null;
  const fixturePl = layout.byId.get(targetPort.nodeId);
  if (!fixturePl || !fixturePl.node.parentId) return null;

  // Walk backward from the fixture along its companion branch up to the nearest collector, chauffe-eau, or root
  const nodeById = new Map<string, BuilderNode>();
  network.nodes.forEach((n) => nodeById.set(n.id, n));

  const chain: ComputedPlacement[] = [];
  let curId: string | null = fixturePl.node.parentId;
  let guard = 0;
  while (curId && guard < 120) {
    const node = nodeById.get(curId);
    const pl = layout.byId.get(curId);
    if (!node || !pl) break;
    if (
      node.kind === 'collecteur' ||
      node.kind === 'compteur' ||
      (node.kind === 'raccord' && node.terminalType === 'chauffe_eau')
    ) {
      break;
    }
    chain.unshift(pl);
    curId = node.parentId;
    guard++;
  }

  if (chain.length === 0) return null;

  // Build exact orthogonal corner polyline [branchStart, ...elbowPivots, fixtureStart]
  const rawPts: Vec3Tuple[] = [{ ...chain[0].start }];
  for (const pl of chain) {
    if (pl.node.kind === 'coude') {
      const pivot = addVecDir(pl.start, pl.inVec || DIR_VEC[pl.inDir], FITTING_LENGTH.coudeArm);
      rawPts.push(pivot);
    }
  }
  rawPts.push({ ...fixturePl.start });

  // Deduplicate near-identical consecutive points
  const pts: Vec3Tuple[] = [];
  for (const p of rawPts) {
    const prev = pts[pts.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z) > 0.04) {
      pts.push(p);
    }
  }
  if (pts.length < 2) return null;

  const unitAxisDir = (a: Vec3Tuple, b: Vec3Tuple): DirKey => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dz = b.z - a.z;
    if (Math.abs(dx) >= Math.abs(dy) && Math.abs(dx) >= Math.abs(dz)) return dx >= 0 ? '+x' : '-x';
    if (Math.abs(dy) >= Math.abs(dx) && Math.abs(dy) >= Math.abs(dz)) return dy >= 0 ? '+y' : '-y';
    return dz >= 0 ? '+z' : '-z';
  };

  // Horizontal right-hand unit vector (cross(d, +Y)) for clean non-crossing L-turn offsets
  const horizRight = (d: DirKey): Vec3Tuple | null => {
    if (d === '+y' || d === '-y') return null;
    const v = DIR_VEC[d];
    return { x: -v.z, y: 0, z: v.x };
  };

  // Exact entraxe vector on the fixture's last incoming segment (guarantees landing on targetPort.pos)
  const finalEntraxe: Vec3Tuple = {
    x: targetPort.pos.x - fixturePl.start.x,
    y: targetPort.pos.y - fixturePl.start.y,
    z: targetPort.pos.z - fixturePl.start.z,
  };
  const offDist = Math.max(0.08, Math.hypot(finalEntraxe.x, finalEntraxe.y, finalEntraxe.z));

  const segDirs: DirKey[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    segDirs.push(unitAxisDir(pts[i], pts[i + 1]));
  }

  // Propagate parallel offset backward from the fixture so every turn stays side-by-side without crossing
  const segOffsets: Vec3Tuple[] = new Array(segDirs.length);
  segOffsets[segDirs.length - 1] = { ...finalEntraxe };

  for (let i = segDirs.length - 2; i >= 0; i--) {
    const dCur = segDirs[i];
    const dNext = segDirs[i + 1];
    const offNext = segOffsets[i + 1];
    const vCur = DIR_VEC[dCur];
    const parallelToNextOff = Math.abs(dotVec(vCur, offNext)) > offDist * 0.5;

    if (!parallelToNextOff) {
      // Next offset is already perpendicular to current segment (e.g. vertical shift across horizontal turn)
      segOffsets[i] = { ...offNext };
    } else {
      const rCur = horizRight(dCur);
      const rNext = horizRight(dNext);
      if (rCur && rNext) {
        const sideSign = dotVec(offNext, rNext) >= 0 ? 1 : -1;
        segOffsets[i] = {
          x: rCur.x * offDist * sideSign,
          y: 0,
          z: rCur.z * offDist * sideSign,
        };
      } else {
        const fallback = perpendicularDirs(dCur)[0];
        const fv = DIR_VEC[fallback];
        segOffsets[i] = { x: fv.x * offDist, y: fv.y * offDist, z: fv.z * offDist };
      }
    }
  }

  // Build mitered offset polyline Q0..Qn (Qn === targetPort.pos)
  const outPts: Vec3Tuple[] = [];
  outPts.push({
    x: pts[0].x + segOffsets[0].x,
    y: pts[0].y + segOffsets[0].y,
    z: pts[0].z + segOffsets[0].z,
  });

  for (let i = 1; i < pts.length - 1; i++) {
    const prevOff = segOffsets[i - 1];
    const nextOff = segOffsets[i];
    const dPrev = DIR_VEC[segDirs[i - 1]];
    const dNext = DIR_VEC[segDirs[i]];
    // For orthogonal corners, keep perpendicular offset component from each incident segment
    const corner: Vec3Tuple = { ...pts[i] };
    (['x', 'y', 'z'] as const).forEach((ax) => {
      if (Math.abs(dPrev[ax]) < 0.5 && Math.abs(prevOff[ax]) > 1e-4) {
        corner[ax] += prevOff[ax];
      } else if (Math.abs(dNext[ax]) < 0.5 && Math.abs(nextOff[ax]) > 1e-4) {
        corner[ax] += nextOff[ax];
      }
    });
    outPts.push(corner);
  }

  outPts.push({ ...targetPort.pos });
  return outPts;
}

/**
 * Generates an orthogonal 3D sequence of real tube + 90° elbow nodes routing from `sourcePort`
 * directly to a dual-water fixture's waiting inlet `targetPort`.
 * By default, follows the fixture's companion cold/hot pipe path in parallel as far as possible
 * before peeling off toward the water heater / collector.
 */
export function buildAutoRouteNodes(
  sourcePort: PortPlacement,
  targetPort: PortPlacement,
  diameter: BuilderDiameter,
  finish: TubeFinish,
  targetLabel: string,
  network?: BuilderNetwork,
  layout?: ReturnType<typeof computeBuilderLayout>
): { nodes: BuilderNode[]; totalMeters: number; elbowCount: number; followedCompanion: boolean } {
  const arm = FITTING_LENGTH.coudeArm;
  const water = targetPort.water;
  const target = targetPort.pos;
  const start = sourcePort.pos;

  const axisKey = (axis: 'x' | 'y' | 'z', delta: number): DirKey => {
    if (axis === 'x') return delta >= 0 ? '+x' : '-x';
    if (axis === 'y') return delta >= 0 ? '+y' : '-y';
    return delta >= 0 ? '+z' : '-z';
  };

  const axisOf = (d: DirKey): 'x' | 'y' | 'z' => {
    if (d === '+x' || d === '-x') return 'x';
    if (d === '+y' || d === '-y') return 'y';
    return 'z';
  };

  const signOf = (d: DirKey): number => (d.startsWith('+') ? 1 : -1);

  interface RawSeg {
    dir: DirKey;
    len: number;
  }

  const rawSegs: RawSeg[] = [];
  const cur: Vec3Tuple = { ...start };
  const pushSeg = (dir: DirKey, len: number) => {
    if (len < 0.06) return;
    const prev = rawSegs[rawSegs.length - 1];
    if (prev && prev.dir === dir) {
      prev.len += len;
    } else {
      rawSegs.push({ dir, len });
    }
    const v = DIR_VEC[dir];
    cur.x += v.x * len;
    cur.y += v.y * len;
    cur.z += v.z * len;
  };

  const routeToPoint = (goal: Vec3Tuple, useExitStub: boolean) => {
    if (useExitStub) {
      const startAxis = axisOf(sourcePort.dir);
      const initialDelta = goal[startAxis] - cur[startAxis];
      if (initialDelta * signOf(sourcePort.dir) > 0.35) {
        pushSeg(sourcePort.dir, Math.abs(initialDelta));
      } else {
        // Short clearance exit stub so the first elbow clears the collector / fitting body
        pushSeg(sourcePort.dir, 0.36);
      }
    }
    // Horizontal axes first, then vertical Y
    const order: Array<'x' | 'z' | 'y'> = ['x', 'z', 'y'];
    for (const ax of order) {
      const d = goal[ax] - cur[ax];
      if (Math.abs(d) > 0.06) {
        pushSeg(axisKey(ax, d), Math.abs(d));
      }
    }
  };

  // Try following the companion (cold ↔ hot) branch in parallel as far as possible
  let followedCompanion = false;
  const companionPts = buildOffsetCompanionPolyline(targetPort, network, layout);
  if (companionPts && companionPts.length >= 2) {
    // Pick the nearest point on the companion polyline to `sourcePort.pos`
    // (slight tie-break favoring earlier segments closer to the collector = longer parallel run)
    let bestSegIdx = -1;
    let bestPoint: Vec3Tuple = companionPts[0];
    let bestScore = Infinity;

    for (let k = 0; k < companionPts.length - 1; k++) {
      const a = companionPts[k];
      const b = companionPts[k + 1];
      const abx = b.x - a.x;
      const aby = b.y - a.y;
      const abz = b.z - a.z;
      const abLenSq = abx * abx + aby * aby + abz * abz;
      if (abLenSq < 1e-5) continue;

      const tRaw =
        ((start.x - a.x) * abx + (start.y - a.y) * aby + (start.z - a.z) * abz) / abLenSq;
      const t = Math.max(0, Math.min(1, tRaw));
      const proj: Vec3Tuple = {
        x: a.x + abx * t,
        y: a.y + aby * t,
        z: a.z + abz * t,
      };
      const dist = Math.hypot(proj.x - start.x, proj.y - start.y, proj.z - start.z);
      // Skip join points right at the very tip of the fixture (< 0.25 m remaining)
      const distToTarget = Math.hypot(target.x - proj.x, target.y - proj.y, target.z - proj.z);
      if (distToTarget < 0.25) continue;

      // Prefer joining earlier along the cold path when distances are comparable
      const score = dist + k * 0.2;
      if (score < bestScore) {
        bestScore = score;
        bestSegIdx = k;
        bestPoint = proj;
      }
    }

    if (bestSegIdx >= 0) {
      // If leaving sourcePort along the same axis/direction as the joined companion segment,
      // advance the join point slightly forward by the exit stub so we never double back
      const joinA = companionPts[bestSegIdx];
      const joinB = companionPts[bestSegIdx + 1];
      const segVec = {
        x: joinB.x - joinA.x,
        y: joinB.y - joinA.y,
        z: joinB.z - joinA.z,
      };
      const segLen = Math.hypot(segVec.x, segVec.y, segVec.z);
      const srcV = DIR_VEC[sourcePort.dir];
      const joinPt = { ...bestPoint };
      if (segLen > 0.45 && dotVec(normalizeVec(segVec), srcV) > 0.9) {
        const srcAx = axisOf(sourcePort.dir);
        const targetAhead = (joinB[srcAx] - joinPt[srcAx]) * signOf(sourcePort.dir);
        const stubAdvance = Math.min(0.36, Math.max(0, targetAhead - 0.1));
        joinPt[srcAx] += signOf(sourcePort.dir) * stubAdvance;
      }

      routeToPoint(joinPt, true);

      // Walk the remaining companion polyline segments in parallel right into targetPort.pos
      for (let k = bestSegIdx + 1; k < companionPts.length; k++) {
        const nextPt = companionPts[k];
        const dx = nextPt.x - cur.x;
        const dy = nextPt.y - cur.y;
        const dz = nextPt.z - cur.z;
        const ax: 'x' | 'y' | 'z' =
          Math.abs(dx) >= Math.abs(dy) && Math.abs(dx) >= Math.abs(dz)
            ? 'x'
            : Math.abs(dy) >= Math.abs(dx) && Math.abs(dy) >= Math.abs(dz)
            ? 'y'
            : 'z';
        const dMain = nextPt[ax] - cur[ax];
        if (Math.abs(dMain) > 0.06) {
          pushSeg(axisKey(ax, dMain), Math.abs(dMain));
        }
        for (const other of ['x', 'z', 'y'] as const) {
          if (other === ax) continue;
          const dOther = nextPt[other] - cur[other];
          if (Math.abs(dOther) > 0.06) {
            pushSeg(axisKey(other, dOther), Math.abs(dOther));
          }
        }
      }
      followedCompanion = true;
    }
  }

  // Fallback: direct orthogonal route if no companion branch exists
  if (!followedCompanion) {
    routeToPoint(target, true);
  }

  // Edge case: source and target almost coincide
  if (rawSegs.length === 0) {
    rawSegs.push({ dir: sourcePort.dir, len: 0.25 });
  }

  // Build cumulative target corner points from rawSegs so every elbow arm is accounted for cleanly
  const segGoals: Vec3Tuple[] = [];
  const acc: Vec3Tuple = { ...start };
  for (const s of rawSegs) {
    const v = DIR_VEC[s.dir];
    acc.x += v.x * s.len;
    acc.y += v.y * s.len;
    acc.z += v.z * s.len;
    segGoals.push({ ...acc });
  }
  segGoals[segGoals.length - 1] = { ...target };

  // Emit real tube + 90° elbow nodes tracking exact geometric cursor matching computeBuilderLayout()
  const nodes: BuilderNode[] = [];
  const baseStamp = Date.now().toString(36);
  let parentId = sourcePort.nodeId;
  let parentPort = sourcePort.portIndex;
  let curDir: DirKey = sourcePort.dir;
  const geomCur: Vec3Tuple = { ...start };
  const advanceGeom = (d: DirKey, dist: number) => {
    const v = DIR_VEC[d];
    geomCur.x += v.x * dist;
    geomCur.y += v.y * dist;
    geomCur.z += v.z * dist;
  };
  let totalMeters = 0;
  let elbowCount = 0;
  let seq = 0;

  for (let i = 0; i < rawSegs.length; i++) {
    const seg = rawSegs[i];
    const isLast = i === rawSegs.length - 1;
    const goal = segGoals[i];

    // Insert 90° elbow(s) when direction changes
    if (seg.dir !== curDir) {
      const turnDirs: DirKey[] =
        seg.dir === oppositeDir(curDir)
          ? [perpendicularDirs(curDir)[0], seg.dir]
          : [seg.dir];

      for (const td of turnDirs) {
        const eid = `b-ar-${baseStamp}-${seq++}`;
        const relOpt = getRelativeDirOptions(curDir).find((o) => o.key === td);
        nodes.push({
          id: eid,
          parentId,
          parentPort,
          kind: 'coude',
          label: `Coude 90° ${relOpt ? relOpt.short : td}`,
          water,
          diameter,
          dir: td,
        });
        advanceGeom(curDir, arm);
        advanceGeom(td, arm);
        parentId = eid;
        parentPort = 0;
        curDir = td;
        elbowCount++;
      }
    }

    // Compute exact remaining distance along seg.dir accounting for any upcoming elbow arm
    const ax = axisOf(seg.dir);
    const remainingAlongSeg = (goal[ax] - geomCur[ax]) * signOf(seg.dir);
    const nextTurns = !isLast && rawSegs[i + 1].dir !== seg.dir;
    const rawLen = remainingAlongSeg - (nextTurns ? arm : 0);

    // Emit tube when needed (always emit final connecting tube so connectsToFixture attaches cleanly)
    const shouldEmit = isLast || rawLen >= 0.03;
    if (shouldEmit) {
      const tubeLen = Math.max(0.02, Math.round(Math.max(0.02, rawLen) * 100) / 100);
      totalMeters = Math.round((totalMeters + tubeLen) * 100) / 100;
      const tid = `b-ar-${baseStamp}-${seq++}`;
      nodes.push({
        id: tid,
        parentId,
        parentPort,
        kind: 'tube',
        label: isLast
          ? `Raccordement ${water === 'c' ? 'EC' : 'EF'} ${targetLabel} (${tubeLen} m)`
          : `Tube ${water === 'c' ? 'EC' : 'EF'} ${tubeLen} m Ø${diameter}`,
        water,
        diameter,
        lengthM: tubeLen,
        dir: seg.dir,
        finish,
        ...(isLast
          ? {
              connectsToFixture: {
                nodeId: targetPort.nodeId,
                portIndex: targetPort.portIndex,
              },
            }
          : {}),
      });
      advanceGeom(seg.dir, tubeLen);
      parentId = tid;
      parentPort = 0;
      curDir = seg.dir;
    }
  }

  return { nodes, totalMeters, elbowCount, followedCompanion };
}

export function getDescendantIds(network: BuilderNetwork, rootId: string): Set<string> {
  const result = new Set<string>([rootId]);
  let added = true;
  while (added) {
    added = false;
    for (const n of network.nodes) {
      if (n.parentId && result.has(n.parentId) && !result.has(n.id)) {
        result.add(n.id);
        added = true;
      }
    }
  }
  return result;
}

export function getBreadcrumbPath(network: BuilderNetwork, nodeId: string): BuilderNode[] {
  const byId = new Map<string, BuilderNode>();
  network.nodes.forEach((n) => byId.set(n.id, n));
  const chain: BuilderNode[] = [];
  let cur: BuilderNode | undefined = byId.get(nodeId);
  let guard = 0;
  while (cur && guard < 200) {
    chain.unshift(cur);
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
    guard++;
  }
  return chain;
}

/**
 * Groups 2 or more selected shutoff valves ('vanne') into a single manifold ('collecteur')
 * with integrated shutoff valves, re-parenting each valve's downstream branch onto its own way.
 */
export function groupValvesIntoCollector(
  network: BuilderNetwork,
  valveIds: string[]
): { nextNetwork: BuilderNetwork; collectorId: string; wayCount: number } | null {
  const idSet = new Set(valveIds);
  const selectedValves = network.nodes.filter((n) => idSet.has(n.id) && n.kind === 'vanne');
  if (selectedValves.length < 2) return null;

  const first = selectedValves[0];
  const wayCount = Math.max(2, Math.min(8, selectedValves.length));
  const colId = `b-col-${Date.now().toString(36)}`;
  const removedIds = new Set(selectedValves.map((v) => v.id));
  const valvePortById = new Map<string, number>();
  selectedValves.forEach((v, idx) => {
    valvePortById.set(v.id, Math.min(idx, wayCount - 1));
  });

  // Use the largest diameter among selected valves (min Ø20 for collector body if smaller)
  const diaRank: Record<BuilderDiameter, number> = { '16': 16, '20': 20, '25': 25, '26': 26, '32': 32 };
  let maxDia: BuilderDiameter = first.diameter;
  for (const v of selectedValves) {
    if (diaRank[v.diameter] > diaRank[maxDia]) maxDia = v.diameter;
  }
  if (diaRank[maxDia] < 20) maxDia = '20';

  const collectorNode: BuilderNode = {
    id: colId,
    parentId: first.parentId,
    parentPort: first.parentPort,
    kind: 'collecteur',
    label: `Collecteur ${wayCount} voies M/F (${first.water === 'c' ? 'chaud' : 'froid'})`,
    water: first.water,
    diameter: maxDia,
    dir: first.dir,
    outletDir: resolveCollectorOutletDir(first.dir),
    collectorInletGender: 'femelle',
    ways: wayCount,
    integratedValves: true,
    fittingMode: 'sertir',
  };

  // Re-parent downstream children of each removed valve onto its collector way
  const remainingNodes = network.nodes
    .filter((n) => !removedIds.has(n.id))
    .map((n) => {
      if (n.parentId && valvePortById.has(n.parentId)) {
        return {
          ...n,
          parentId: colId,
          parentPort: valvePortById.get(n.parentId)!,
        };
      }
      return n;
    });

  // Insert the new collector right where the first valve used to sit
  const insertAt = Math.max(0, network.nodes.findIndex((n) => n.id === first.id));
  const nextNodes = [...remainingNodes];
  nextNodes.splice(Math.min(insertAt, nextNodes.length), 0, collectorNode);

  return {
    nextNetwork: { ...network, nodes: nextNodes },
    collectorId: colId,
    wayCount,
  };
}

/**
 * Connects 2 or more selected pipes ('tube') onto either a newly created collector
 * or an existing collector (automatically expanding its ways up to 8 if needed).
 * Skips pipes that are descendants of another selected pipe or ancestors of the target collector.
 */
export function connectPipesToCollector(
  network: BuilderNetwork,
  pipeIds: string[],
  existingCollectorId?: string
): {
  nextNetwork: BuilderNetwork;
  collectorId: string;
  connectedCount: number;
  wayCount: number;
  createdNew: boolean;
} | null {
  const idSet = new Set(pipeIds);
  const byId = new Map<string, BuilderNode>();
  network.nodes.forEach((n) => byId.set(n.id, n));

  const rawPipes = network.nodes.filter((n) => idSet.has(n.id) && n.kind === 'tube');
  if (rawPipes.length < 2) return null;

  // Keep only topmost selected pipe of each independent branch to avoid cycles
  const branchPipes = rawPipes.filter((p) => {
    let cur = p.parentId ? byId.get(p.parentId) : undefined;
    let guard = 0;
    while (cur && guard < 120) {
      if (idSet.has(cur.id)) return false;
      cur = cur.parentId ? byId.get(cur.parentId) : undefined;
      guard++;
    }
    return true;
  });

  if (branchPipes.length === 0) return null;

  const diaRank: Record<BuilderDiameter, number> = { '16': 16, '20': 20, '25': 25, '26': 26, '32': 32 };

  // Case A: Connect to an existing collector
  if (existingCollectorId) {
    const colNode = byId.get(existingCollectorId);
    if (!colNode || colNode.kind !== 'collecteur') return null;

    // Prevent cycles: skip any pipe whose subtree contains the target collector
    const safePipes = branchPipes.filter((p) => !getDescendantIds(network, p.id).has(colNode.id));
    if (safePipes.length === 0) return null;

    const usedPorts = new Set<number>();
    network.nodes.forEach((n) => {
      if (n.parentId === colNode.id && !safePipes.some((p) => p.id === n.id)) {
        usedPorts.add(n.parentPort);
      }
    });

    // Pick free outlet ports (0..7)
    const freePorts: number[] = [];
    for (let idx = 0; idx < 8 && freePorts.length < safePipes.length; idx++) {
      if (!usedPorts.has(idx)) freePorts.push(idx);
    }
    if (freePorts.length === 0) return null;

    const attachable = safePipes.slice(0, freePorts.length);
    const highestPort = Math.max(...freePorts.slice(0, attachable.length));
    const currentWays = Math.max(2, Math.min(8, Math.round(colNode.ways || 4)));
    const nextWays = Math.max(currentWays, Math.min(8, highestPort + 1));

    const layout = computeBuilderLayout(network);
    const colPl = layout.byId.get(colNode.id);
    const outletDir = resolveCollectorOutletDir(colPl?.inDir || colNode.dir, colNode.outletDir);

    const assignPort = new Map<string, number>();
    attachable.forEach((p, idx) => assignPort.set(p.id, freePorts[idx]));

    const nextNodes = network.nodes.map((n) => {
      if (n.id === colNode.id && nextWays !== currentWays) {
        return {
          ...n,
          ways: nextWays,
          label: `Collecteur ${nextWays} voies M/F (${n.water === 'c' ? 'chaud' : 'froid'})`,
        };
      }
      if (assignPort.has(n.id)) {
        return {
          ...n,
          parentId: colNode.id,
          parentPort: assignPort.get(n.id)!,
          water: colNode.water,
          dir: outletDir,
        };
      }
      return n;
    });

    return {
      nextNetwork: { ...network, nodes: nextNodes },
      collectorId: colNode.id,
      connectedCount: attachable.length,
      wayCount: nextWays,
      createdNew: false,
    };
  }

  // Case B: Create a new collector anchored at the first branch pipe's parent port
  const first = branchPipes[0];
  const wayCount = Math.max(2, Math.min(8, branchPipes.length));
  const colId = `b-col-${Date.now().toString(36)}`;
  const attachable = branchPipes.slice(0, wayCount);

  let maxDia: BuilderDiameter = first.diameter;
  for (const p of attachable) {
    if (diaRank[p.diameter] > diaRank[maxDia]) maxDia = p.diameter;
  }
  if (diaRank[maxDia] < 20) maxDia = '20';

  const outletDir = resolveCollectorOutletDir(first.dir);
  const collectorNode: BuilderNode = {
    id: colId,
    parentId: first.parentId,
    parentPort: first.parentPort,
    kind: 'collecteur',
    label: `Collecteur ${wayCount} voies M/F (${first.water === 'c' ? 'chaud' : 'froid'})`,
    water: first.water,
    diameter: maxDia,
    dir: first.dir,
    outletDir,
    collectorInletGender: 'femelle',
    ways: wayCount,
    integratedValves: true,
    fittingMode: 'sertir',
  };

  const assignPort = new Map<string, number>();
  attachable.forEach((p, idx) => assignPort.set(p.id, idx));

  const nextNodes = network.nodes.map((n) => {
    if (assignPort.has(n.id)) {
      return {
        ...n,
        parentId: colId,
        parentPort: assignPort.get(n.id)!,
        water: first.water,
        dir: outletDir,
      };
    }
    return n;
  });

  const insertAt = Math.max(0, nextNodes.findIndex((n) => n.id === first.id));
  nextNodes.splice(insertAt, 0, collectorNode);

  return {
    nextNetwork: { ...network, nodes: nextNodes },
    collectorId: colId,
    connectedCount: attachable.length,
    wayCount,
    createdNew: true,
  };
}

export function normalizeCatalogDiameter(d: BuilderDiameter): Diameter {
  if (d === '25') return '26';
  return d;
}

export function computeBuilderBom(network: BuilderNetwork): BuilderBomSummary {
  let totalMeters = 0;
  let tubeCount = 0;
  let elbowCount = 0;
  let teeCount = 0;
  let valveCount = 0;
  let collectorCount = 0;
  let terminalCount = 0;

  const map = new Map<string, BuilderBomItem>();
  const add = (item: BuilderBomItem) => {
    const existing = map.get(item.key);
    if (existing) existing.qty = Math.round((existing.qty + item.qty) * 100) / 100;
    else map.set(item.key, { ...item });
  };

  for (const n of network.nodes) {
    if (n.kind === 'tube') {
      const m = Math.max(0, Number(n.lengthM) || 0);
      totalMeters += m;
      tubeCount++;
      const finish = n.finish || 'gaine';
      const finishLbl = finish === 'nu' ? 'nu' : finish === 'isole' ? 'isolé' : 'gainé';
      add({
        key: `tube-${n.diameter}-${finish}`,
        category: 'tube',
        label: `Tube multicouche ${finishLbl} Ø${n.diameter}${n.diameter === '25' ? ' (std Ø26)' : ''}`,
        qty: m,
        unit: 'm',
        diameter: n.diameter,
        water: n.water,
      });
    } else if (n.kind === 'coude') {
      elbowCount++;
      const isRed = Boolean(n.reducedTo && n.reducedTo !== n.diameter);
      const dim = isRed ? `${n.diameter}×${n.reducedTo}` : `${n.diameter}`;
      const modeTxt = n.fittingMode === 'visser' ? 'à visser' : 'à sertir';
      add({
        key: `coude-${dim}-${n.fittingMode || 'sertir'}`,
        category: 'coude',
        label: isRed
          ? `Coude 90° réduit ${modeTxt} Ø${dim}`
          : `Coude 90° égal ${modeTxt} Ø${dim}`,
        qty: 1,
        unit: 'pc',
        diameter: n.diameter,
      });
    } else if (n.kind === 'te') {
      teeCount++;
      const b = n.reducedTo || n.diameter;
      const dim = `${n.diameter}×${b}×${n.diameter}`;
      const modeTxt = n.fittingMode === 'visser' ? 'à visser' : 'à sertir';
      add({
        key: `te-${dim}-${n.fittingMode || 'sertir'}`,
        category: 'te',
        label:
          b !== n.diameter
            ? `Té réduit ${modeTxt} Ø${dim}`
            : `Té égal ${modeTxt} Ø${dim}`,
        qty: 1,
        unit: 'pc',
        diameter: n.diameter,
      });
    } else if (n.kind === 'vanne') {
      valveCount++;
      const modeTxt = n.fittingMode === 'visser' ? 'à visser' : 'à sertir';
      add({
        key: `vanne-${n.diameter}-${n.water}-${n.fittingMode || 'sertir'}`,
        category: 'vanne',
        label: `Vanne d’arrêt 1/4 tour ${modeTxt} Ø${n.diameter}`,
        qty: 1,
        unit: 'pc',
        diameter: n.diameter,
        water: n.water,
      });
    } else if (n.kind === 'collecteur') {
      collectorCount++;
      const ways = n.ways || 4;
      const vTxt = n.integratedValves ? 'avec vannes intégrées' : 'sans vanne';
      const modeTxt = n.fittingMode === 'visser' ? 'à visser' : 'à sertir';
      add({
        key: `col-${ways}-${n.diameter}-${n.water}-${n.integratedValves ? 'v' : 'nv'}-${n.fittingMode || 'sertir'}`,
        category: 'collecteur',
        label: `Collecteur ${ways} voies M/F (${n.water === 'c' ? 'chaud' : 'froid'}) Ø${n.diameter} ${vTxt} — ${modeTxt}`,
        qty: 1,
        unit: 'pc',
        diameter: n.diameter,
        water: n.water,
      });
    } else if (n.kind === 'compteur') {
      const st = n.startType || 'compteur_m_20_27';
      add({
        key: `start-${st}`,
        category: 'raccord',
        label: `Départ : ${START_FIXTURE_LABELS[st]}`,
        qty: 1,
        unit: 'pc',
        diameter: n.diameter,
        water: n.water,
      });
    } else if (n.kind === 'raccord') {
      terminalCount++;
      const tt = n.terminalType || 'raccord_f_15_21';
      const threadLbl =
        tt === 'chauffe_eau'
          ? ' — Mâle 3/4" (20×27)'
          : tt === 'raccord_f_20_27'
          ? ' — 3/4" (20×27)'
          : ' — 1/2" (15×21)';
      add({
        key: `end-${tt}-${n.diameter}`,
        category: 'raccord',
        label: `Sortie : ${TERMINAL_FIXTURE_LABELS[tt]}${threadLbl} (Ø${n.diameter} à sertir)`,
        qty: 1,
        unit: 'pc',
        diameter: n.diameter,
        water: n.water,
      });
    }
  }

  const order: Record<BuilderBomItem['category'], number> = {
    tube: 0,
    collecteur: 1,
    coude: 2,
    te: 3,
    vanne: 4,
    raccord: 5,
  };
  const items = Array.from(map.values()).sort(
    (a, b) => order[a.category] - order[b.category] || a.label.localeCompare(b.label)
  );

  return {
    totalMeters: Math.round(totalMeters * 100) / 100,
    tubeCount,
    elbowCount,
    teeCount,
    valveCount,
    collectorCount,
    terminalCount,
    items,
  };
}

/**
 * Exports the 3D builder BOM cleanly into the active PlombPlan ProjectState (merges into L, C, O).
 * Replaces only previously imported 'b3d-*' items so repeated syncs never duplicate entries!
 */
export function mergeBuilderIntoProjectState(
  state: ProjectState,
  network: BuilderNetwork
): { nextState: ProjectState; addedLines: number; addedCollectors: number; addedOutlets: number } {
  const cleanL = state.S.L.filter((l) => !l.id.startsWith('b3d-'));
  const cleanC = state.S.C.filter((c) => !c.id.startsWith('b3d-'));
  const cleanO = (state.S.O || []).filter((o) => !o.id.startsWith('b3d-'));

  const newLines: WaterLine[] = [];
  const newCollectors: Collector[] = [];
  const newOutlets: OutletPoint[] = [];

  // Group tubes + nearby fittings by diameter & finish into clean WaterLines
  const lineByBucket = new Map<string, WaterLine>();
  const ensureLine = (d: BuilderDiameter, finish: 'nu' | 'gaine' | 'isole', water: 'f' | 'c'): WaterLine => {
    const normD = normalizeCatalogDiameter(d);
    const key = `${normD}-${finish}-${water}`;
    let line = lineByBucket.get(key);
    if (!line) {
      line = {
        id: `b3d-l-${key}`,
        n: `3D — ${water === 'c' ? 'Chaud' : 'Froid'} Ø${normD} (${finish === 'nu' ? 'nu' : finish === 'isole' ? 'isolé' : 'gainé'})`,
        d: normD,
        m: 0,
        ce: 0,
        cr: 0,
        te: 0,
        tr: 0,
        crd: '',
        trd: '',
        finish,
      };
      lineByBucket.set(key, line);
      newLines.push(line);
    }
    return line;
  };

  for (const n of network.nodes) {
    if (n.kind === 'tube') {
      const line = ensureLine(n.diameter, n.finish || 'gaine', n.water);
      line.m = Math.round((line.m + Math.max(0, Number(n.lengthM) || 0)) * 100) / 100;
    } else if (n.kind === 'coude') {
      const line = ensureLine(n.diameter, 'gaine', n.water);
      if (n.reducedTo && n.reducedTo !== n.diameter) {
        line.cr += 1;
        line.crd = `${normalizeCatalogDiameter(n.diameter)}×${normalizeCatalogDiameter(n.reducedTo)}`;
      } else {
        line.ce += 1;
      }
    } else if (n.kind === 'te') {
      const line = ensureLine(n.diameter, 'gaine', n.water);
      if (n.reducedTo && n.reducedTo !== n.diameter) {
        line.tr += 1;
        line.trd = `${normalizeCatalogDiameter(n.diameter)}×${normalizeCatalogDiameter(n.reducedTo)}×${normalizeCatalogDiameter(n.diameter)}`;
      } else {
        line.te += 1;
      }
    } else if (n.kind === 'collecteur') {
      const ways = Math.max(2, Math.min(8, Math.round(n.ways || 4)));
      const normD = normalizeCatalogDiameter(n.diameter);
      const existing = newCollectors.find(
        (c) => c.v === ways && c.d === normD && c.f === (n.water === 'c' ? 'chaud' : 'froid')
      );
      if (existing) existing.q += 1;
      else {
        newCollectors.push({
          id: `b3d-c-${n.id}`,
          n: `3D — ${n.label}`,
          v: ways,
          d: normD,
          f: n.water === 'c' ? 'chaud' : 'froid',
          q: 1,
        });
      }
    } else if (n.kind === 'compteur') {
      const normD = normalizeCatalogDiameter(n.diameter);
      const st = n.startType || 'compteur_m_20_27';
      const isMale34 = st === 'compteur_m_20_27';
      const isFem34 = st === 'compteur_f_20_27';
      const presentType = isMale34 ? 'm_20_27' : isFem34 ? 'f_20_27' : 'f_26_34';
      const adapterLabel = isMale34
        ? `Raccord multicouche à sertir écrou tournant F Ø${normD} — 3/4" (20×27)`
        : isFem34
        ? `Raccord multicouche à sertir mâle Ø${normD} — 3/4" (20×27)`
        : `Raccord multicouche à sertir mâle Ø${normD} — 1" (26×34)`;
      const adapterCatalogId = isMale34
        ? normD === '16'
          ? 'rac-ecrou-16-2027'
          : normD === '20'
          ? 'rac-ecrou-20-2027'
          : 'rac-ecrou-26-2027'
        : isFem34
        ? 'rac-male-26-2027'
        : 'rac-male-26-2634';
      newOutlets.push({
        id: `b3d-o-${n.id}`,
        name: `3D — ${n.label}`,
        kind: 'alimentation',
        water: n.water,
        x: 60,
        y: 60,
        diameter: normD,
        mounting: 'apparent',
        presentType,
        presentStatus: 'existant',
        presentQty: 1,
        adapterStatus: 'a_acheter',
        adapterLabel,
        adapterQty: 1,
        adapterCatalogId,
        configured: true,
      });
    } else if (n.kind === 'raccord') {
      const normD = normalizeCatalogDiameter(n.diameter);
      const isCE = n.terminalType === 'chauffe_eau';
      const is34 = isCE || n.terminalType === 'raccord_f_20_27';
      const adapterCatalogId = isCE
        ? normD === '16'
          ? 'rac-ecrou-16-2027'
          : normD === '26'
          ? 'rac-ecrou-26-2027'
          : 'rac-ecrou-20-2027'
        : n.terminalType === 'applique_cloison'
        ? 'rac-cloison-16-1521'
        : normD === '20'
        ? 'rac-ecrou-20-1521'
        : 'rac-ecrou-16-1521';
      newOutlets.push({
        id: `b3d-o-${n.id}`,
        name: `3D — ${n.label}`,
        kind: 'appareil',
        water: n.water,
        x: 120,
        y: 60,
        diameter: normD,
        mounting: n.terminalType === 'applique_cloison' ? 'cloison_creuse' : 'apparent',
        presentType: is34 ? 'm_20_27' : 'm_15_21',
        presentStatus: 'fourni',
        presentQty: isCE ? 2 : 1,
        adapterStatus: 'a_acheter',
        adapterLabel: isCE
          ? `Raccord multicouche à sertir écrou tournant F Ø${normD} — 3/4" (20×27)`
          : n.terminalType === 'applique_cloison'
          ? `Kit applique cloison creuse multicouche Ø${normD} — 1/2" (15×21)`
          : `Raccord multicouche à sertir écrou tournant F Ø${normD} — 1/2" (15×21)`,
        adapterQty: isCE ? 2 : 1,
        adapterCatalogId,
        configured: true,
      });
    }
  }

  return {
    nextState: {
      D: state.D,
      S: {
        ...state.S,
        L: [...cleanL, ...newLines],
        C: [...cleanC, ...newCollectors],
        O: [...cleanO, ...newOutlets],
      },
    },
    addedLines: newLines.length,
    addedCollectors: newCollectors.length,
    addedOutlets: newOutlets.length,
  };
}

interface SimplifiedRun {
  /** Primary (first) tube node ID in the collapsed chain, used for stable b3d-l-* IDs */
  primaryTubeId: string | null;
  tubeIds: string[];
  elbowIds: string[];
  valveIds: string[];
  water: 'f' | 'c';
  diameter: Diameter;
  finish: TubeFinish;
  totalMeters: number;
  elbowCount: number;
  reducedElbowCount: number;
  crd: string;
  label: string;
  fromNodeId: string;
  fromPortIndex: number;
  toNodeId: string | null;
  /** True if the run's last node is a tube whose `connectsToFixture` links to a dual-water inlet */
  connectsToFixture?: { nodeId: string; portIndex: number };
}

interface SimplifiedGraph {
  nodeById: Map<string, BuilderNode>;
  roots: BuilderNode[];
  runsByFromPort: Map<string, SimplifiedRun>;
  runsByPrimaryTubeId: Map<string, SimplifiedRun>;
  runs: SimplifiedRun[];
}

function isKeySchematicNode(n: BuilderNode): boolean {
  return (
    n.kind === 'compteur' ||
    n.kind === 'collecteur' ||
    n.kind === 'te' ||
    n.kind === 'raccord'
  );
}

/**
 * Collapses arbitrary 3D chains of tubes, elbows, and inline valves between key schematic nodes
 * (sources, collectors, tees, water heaters, terminal fixtures) into single logical principle runs.
 * This ensures the 2D schema stays a clean simplified "schéma de principe" regardless of 3D routing.
 */
function buildSimplifiedGraph(network: BuilderNetwork): SimplifiedGraph {
  const nodeById = new Map<string, BuilderNode>();
  const childrenByParentPort = new Map<string, BuilderNode>();

  for (const n of network.nodes) {
    nodeById.set(n.id, n);
    if (n.parentId) {
      childrenByParentPort.set(`${n.parentId}:${n.parentPort}`, n);
    }
  }

  const roots = network.nodes.filter((n) => !n.parentId || !nodeById.has(n.parentId));
  const runsByFromPort = new Map<string, SimplifiedRun>();
  const runsByPrimaryTubeId = new Map<string, SimplifiedRun>();
  const runs: SimplifiedRun[] = [];
  const visitedKeyIds = new Set<string>();

  const getPortIndices = (n: BuilderNode): number[] => {
    if (n.kind === 'collecteur') {
      const ways = Math.max(2, Math.min(8, Math.round(n.ways || 4)));
      // Ways 0..ways-1 plus optional far continuation port = ways
      const arr: number[] = [];
      for (let i = 0; i <= ways; i++) arr.push(i);
      return arr;
    }
    if (n.kind === 'te') return [0, 1];
    if (n.kind === 'compteur') return [0];
    if (n.kind === 'raccord' && n.terminalType === 'chauffe_eau') return [0];
    return [];
  };

  const walkRun = (fromNode: BuilderNode, fromPortIndex: number, firstChild: BuilderNode) => {
    const tubeIds: string[] = [];
    const elbowIds: string[] = [];
    const valveIds: string[] = [];
    let totalMeters = 0;
    let elbowCount = 0;
    let reducedElbowCount = 0;
    let crd = '';
    let firstTube: BuilderNode | null = null;
    let lastConnectsToFixture: { nodeId: string; portIndex: number } | undefined;
    let cur: BuilderNode | undefined = firstChild;
    let toNode: BuilderNode | null = null;
    let guard = 0;

    while (cur && guard < 200) {
      guard++;
      if (isKeySchematicNode(cur)) {
        toNode = cur;
        break;
      }
      if (cur.kind === 'tube') {
        if (!firstTube) firstTube = cur;
        tubeIds.push(cur.id);
        totalMeters += Math.max(0, Number(cur.lengthM) || 0);
        if (cur.connectsToFixture) {
          lastConnectsToFixture = cur.connectsToFixture;
        }
      } else if (cur.kind === 'coude') {
        elbowIds.push(cur.id);
        if (cur.reducedTo && cur.reducedTo !== cur.diameter) {
          reducedElbowCount += 1;
          crd = `${normalizeCatalogDiameter(cur.diameter)}×${normalizeCatalogDiameter(cur.reducedTo)}`;
        } else {
          elbowCount += 1;
        }
      } else if (cur.kind === 'vanne') {
        valveIds.push(cur.id);
      }
      cur = childrenByParentPort.get(`${cur.id}:0`);
    }

    const diameter: Diameter = firstTube
      ? normalizeCatalogDiameter(firstTube.diameter)
      : normalizeCatalogDiameter(toNode?.diameter || fromNode.diameter);
    const water: 'f' | 'c' =
      firstTube?.water || (fromNode.kind === 'raccord' && fromNode.terminalType === 'chauffe_eau' ? 'c' : firstChild.water);
    const finish: TubeFinish = firstTube?.finish || 'gaine';

    let label = '';
    if (toNode) {
      if (toNode.kind === 'raccord') {
        label = toNode.label || 'Appareil';
      } else if (toNode.kind === 'collecteur') {
        label = firstTube?.label || toNode.label || 'Collecteur';
      } else {
        label = firstTube?.label || toNode.label || `Ø${diameter}`;
      }
    } else if (lastConnectsToFixture) {
      const fx = nodeById.get(lastConnectsToFixture.nodeId);
      label = fx ? `${fx.label} (${water === 'c' ? 'EC' : 'EF'})` : firstTube?.label || `Ø${diameter}`;
    } else {
      label = firstTube?.label || `Branche Ø${diameter}`;
    }

    const run: SimplifiedRun = {
      primaryTubeId: firstTube ? firstTube.id : null,
      tubeIds,
      elbowIds,
      valveIds,
      water,
      diameter,
      finish,
      totalMeters: Math.round(totalMeters * 100) / 100,
      elbowCount,
      reducedElbowCount,
      crd,
      label,
      fromNodeId: fromNode.id,
      fromPortIndex,
      toNodeId: toNode ? toNode.id : null,
      ...(lastConnectsToFixture ? { connectsToFixture: lastConnectsToFixture } : {}),
    };

    runsByFromPort.set(`${fromNode.id}:${fromPortIndex}`, run);
    if (run.primaryTubeId) {
      runsByPrimaryTubeId.set(run.primaryTubeId, run);
    }
    runs.push(run);

    if (toNode && !visitedKeyIds.has(toNode.id)) {
      visitKey(toNode);
    }
  };

  const visitKey = (node: BuilderNode) => {
    if (visitedKeyIds.has(node.id)) return;
    visitedKeyIds.add(node.id);
    for (const pIdx of getPortIndices(node)) {
      const child = childrenByParentPort.get(`${node.id}:${pIdx}`);
      if (child) {
        walkRun(node, pIdx, child);
      }
    }
  };

  for (const r of roots) {
    if (isKeySchematicNode(r)) {
      visitKey(r);
    } else {
      // Non-key root fallback: create a synthetic run starting at this root
      const fakeId = r.id;
      walkRun({ ...r, id: fakeId }, 0, r);
    }
  }

  return { nodeById, roots, runsByFromPort, runsByPrimaryTubeId, runs };
}

function snap5(n: number): number {
  return Math.round(n / 5) * 5;
}

/**
 * Generates a simplified orthogonal "schéma de principe" matching the user's hand-drawn sketch style:
 * - Strictly horizontal & vertical straight lines (zero 3D foreshortening, zero winding paths)
 * - Collapsed tube/elbow chains into clean single logical lines with summed meters & fittings
 * - Main distribution collector as a horizontal bus bar with integrated valves (×)
 * - Paired water heater + hot collector drawn cleanly parallel in red above/beside the cold main
 * - Sub-collectors rendered as clean vertical comb bars ("Coll. N voies") with evenly spaced stubs
 * - Preserves live bidirectional b3d-l-*, b3d-c-*, b3d-o-* linkage and custom outlet choices
 */
export function projectBuilderToSchema(
  state: ProjectState,
  network: BuilderNetwork
): {
  nextState: ProjectState;
  pipeCount: number;
  collectorCount: number;
  outletCount: number;
} {
  // Preserve any manual (non-b3d-*) items in the 2D project
  const manualLines = state.S.L.filter((l) => !l.id.startsWith('b3d-'));
  const manualCollectors = state.S.C.filter((c) => !c.id.startsWith('b3d-'));
  const manualOutlets = (state.S.O || []).filter((o) => !o.id.startsWith('b3d-'));
  const prevOutletById = new Map<string, OutletPoint>();
  (state.S.O || []).forEach((o) => {
    if (o.id.startsWith('b3d-o-')) prevOutletById.set(o.id, o);
  });

  if (network.nodes.length === 0) {
    const had3dHeader = state.D.some(
      (el) => el.t === 't' && el.s.startsWith('Schéma issu de Création 3D')
    );
    const had3dLinked =
      state.S.L.some((l) => l.id.startsWith('b3d-')) ||
      state.S.C.some((c) => c.id.startsWith('b3d-')) ||
      (state.S.O || []).some((o) => o.id.startsWith('b3d-'));
    return {
      nextState: {
        D: had3dHeader || had3dLinked ? [] : state.D,
        S: {
          ...state.S,
          L: manualLines,
          C: manualCollectors,
          X: state.S.X,
          O: manualOutlets,
          ok: state.S.ok,
        },
      },
      pipeCount: 0,
      collectorCount: 0,
      outletCount: 0,
    };
  }

  const graph = buildSimplifiedGraph(network);
  const { nodeById, roots, runsByFromPort, runs } = graph;

  // Build WaterLines (1 per collapsed logical run with at least 1 tube)
  const lines: WaterLine[] = [];
  const lineIdByRun = new Map<SimplifiedRun, string>();
  for (const run of runs) {
    if (!run.primaryTubeId) continue;
    const lid = `b3d-l-${run.primaryTubeId}`;
    lineIdByRun.set(run, lid);
    lines.push({
      id: lid,
      n: run.label,
      d: run.diameter,
      m: run.totalMeters,
      ce: run.elbowCount,
      cr: run.reducedElbowCount,
      te: 0,
      tr: 0,
      crd: run.crd,
      trd: '',
      finish: run.finish,
    });
  }

  // Count tees attached to each upstream run
  for (const n of network.nodes) {
    if (n.kind !== 'te') continue;
    const ownerRun = runs.find((r) => r.toNodeId === n.id && r.primaryTubeId);
    const lid = ownerRun ? lineIdByRun.get(ownerRun) : undefined;
    const wl = lid ? lines.find((l) => l.id === lid) : undefined;
    if (!wl) continue;
    if (n.reducedTo && n.reducedTo !== n.diameter) {
      wl.tr += 1;
      wl.trd = `${normalizeCatalogDiameter(n.diameter)}×${normalizeCatalogDiameter(n.reducedTo)}×${normalizeCatalogDiameter(n.diameter)}`;
    } else {
      wl.te += 1;
    }
  }

  // Build Collector entries (1-to-1 with 3D collecteur nodes)
  const collectors: Collector[] = [];
  for (const n of network.nodes) {
    if (n.kind !== 'collecteur') continue;
    const ways = Math.max(2, Math.min(8, Math.round(n.ways || 4)));
    collectors.push({
      id: `b3d-c-${n.id}`,
      n: n.label || `Collecteur ${ways} voies`,
      v: ways,
      d: normalizeCatalogDiameter(n.diameter),
      f: n.water === 'c' ? 'chaud' : 'froid',
      q: 1,
    });
  }

  const outlets: OutletPoint[] = [];
  const rawEls: SchemaElement[] = [];
  let pipeCount = 0;

  const pushPipe = (c: 'f' | 'c', pts: [number, number][], l?: string) => {
    // Deduplicate consecutive identical points
    const clean: [number, number][] = [];
    for (const pt of pts) {
      const sx = snap5(pt[0]);
      const sy = snap5(pt[1]);
      const prev = clean[clean.length - 1];
      if (!prev || prev[0] !== sx || prev[1] !== sy) {
        clean.push([sx, sy]);
      }
    }
    if (clean.length < 2) return;
    rawEls.push(l ? { t: 'p', c, p: clean, l } : { t: 'p', c, p: clean });
    pipeCount++;
  };

  const pushValve = (x: number, y: number, c?: string) => {
    rawEls.push(c ? { t: 'v', x: snap5(x), y: snap5(y), c } : { t: 'v', x: snap5(x), y: snap5(y) });
  };

  const pushText = (x: number, y: number, s: string, r = 0) => {
    rawEls.push({ t: 't', x: snap5(x), y: snap5(y), s, r });
  };

  const registerCompteurOutlet = (node: BuilderNode, x: number, y: number) => {
    const normD = normalizeCatalogDiameter(node.diameter);
    const st = node.startType || 'compteur_m_20_27';
    const isMale34 = st === 'compteur_m_20_27';
    const isFem34 = st === 'compteur_f_20_27';
    const presentType = isMale34 ? 'm_20_27' : isFem34 ? 'f_20_27' : 'f_26_34';
    const adapterLabel = isMale34
      ? `Raccord multicouche à sertir écrou tournant F Ø${normD} — 3/4" (20×27)`
      : isFem34
      ? `Raccord multicouche à sertir mâle Ø${normD} — 3/4" (20×27)`
      : `Raccord multicouche à sertir mâle Ø${normD} — 1" (26×34)`;
    const adapterCatalogId = isMale34
      ? normD === '16'
        ? 'rac-ecrou-16-2027'
        : normD === '20'
        ? 'rac-ecrou-20-2027'
        : 'rac-ecrou-26-2027'
      : isFem34
      ? 'rac-male-26-2027'
      : 'rac-male-26-2634';
    const oid = `b3d-o-${node.id}`;
    const prevO = prevOutletById.get(oid);
    const keepCustom = prevO && prevO.diameter === normD && prevO.presentType === presentType;
    outlets.push({
      id: oid,
      name: node.label,
      kind: 'alimentation',
      water: node.water,
      x: snap5(x),
      y: snap5(y),
      diameter: normD,
      mounting: keepCustom ? prevO.mounting : 'apparent',
      presentType,
      presentStatus: keepCustom ? prevO.presentStatus : 'existant',
      presentQty: keepCustom ? prevO.presentQty : 1,
      ...(keepCustom && prevO.presentLabel ? { presentLabel: prevO.presentLabel } : {}),
      ...(keepCustom && prevO.presentCatalogId ? { presentCatalogId: prevO.presentCatalogId } : {}),
      adapterStatus: keepCustom ? prevO.adapterStatus : 'a_acheter',
      adapterLabel: keepCustom ? prevO.adapterLabel : adapterLabel,
      adapterQty: keepCustom ? prevO.adapterQty : 1,
      adapterCatalogId: keepCustom ? prevO.adapterCatalogId : adapterCatalogId,
      ...(keepCustom && prevO.notes ? { notes: prevO.notes } : {}),
      configured: true,
    });
  };

  const registerRaccordOutlet = (node: BuilderNode, x: number, y: number) => {
    const normD = normalizeCatalogDiameter(node.diameter);
    const isCE = node.terminalType === 'chauffe_eau';
    const isDual = isDualWaterFixture(node.terminalType);
    const is34 = isCE || node.terminalType === 'raccord_f_20_27';
    const defaultPresentType = is34 ? 'm_20_27' : 'm_15_21';
    const defaultMounting = node.terminalType === 'applique_cloison' ? 'cloison_creuse' : 'apparent';
    const adapterCatalogId = isCE
      ? normD === '16'
        ? 'rac-ecrou-16-2027'
        : normD === '26'
        ? 'rac-ecrou-26-2027'
        : 'rac-ecrou-20-2027'
      : node.terminalType === 'applique_cloison'
      ? 'rac-cloison-16-1521'
      : normD === '20'
      ? 'rac-ecrou-20-1521'
      : 'rac-ecrou-16-1521';
    const oid = `b3d-o-${node.id}`;
    const prevO = prevOutletById.get(oid);
    const keepCustom = prevO && prevO.diameter === normD && prevO.mounting === defaultMounting;
    outlets.push({
      id: oid,
      name: isCE ? `${node.label} (EF → EC)` : node.label,
      kind: 'appareil',
      water: isCE || isDual ? 'fc' : node.water,
      x: snap5(x),
      y: snap5(y),
      diameter: normD,
      mounting: keepCustom ? prevO.mounting : defaultMounting,
      presentType: keepCustom ? prevO.presentType : defaultPresentType,
      presentStatus: keepCustom ? prevO.presentStatus : 'fourni',
      presentQty: keepCustom ? prevO.presentQty : isDual || isCE ? 2 : 1,
      ...(keepCustom && prevO.presentLabel ? { presentLabel: prevO.presentLabel } : {}),
      ...(keepCustom && prevO.presentCatalogId ? { presentCatalogId: prevO.presentCatalogId } : {}),
      adapterStatus: keepCustom ? prevO.adapterStatus : 'a_acheter',
      adapterLabel: keepCustom
        ? prevO.adapterLabel
        : isCE
        ? `Raccord multicouche à sertir écrou tournant F Ø${normD} — 3/4" (20×27)`
        : node.terminalType === 'applique_cloison'
        ? `Kit applique cloison creuse multicouche Ø${normD} — 1/2" (15×21)`
        : `Raccord multicouche à sertir écrou tournant F Ø${normD} — 1/2" (15×21)`,
      adapterQty: keepCustom ? prevO.adapterQty : isDual || isCE ? 2 : 1,
      adapterCatalogId: keepCustom ? prevO.adapterCatalogId : adapterCatalogId,
      ...(keepCustom && prevO.notes ? { notes: prevO.notes } : {}),
      configured: true,
    });
  };

  // Helper: classify whether a collector should be drawn as a compact vertical comb bar
  // (all connected children are simple terminal fixtures / dead-ends, like WC/LM or SDB manifolds in the sketch)
  const isTerminalCombCollector = (colNode: BuilderNode): boolean => {
    const ways = Math.max(2, Math.min(8, Math.round(colNode.ways || 4)));
    let occupied = 0;
    for (let w = 0; w <= ways; w++) {
      const r = runsByFromPort.get(`${colNode.id}:${w}`);
      if (!r) continue;
      occupied++;
      if (!r.toNodeId) continue;
      const target = nodeById.get(r.toNodeId);
      if (
        target &&
        (target.kind === 'collecteur' ||
          target.kind === 'te' ||
          (target.kind === 'raccord' && target.terminalType === 'chauffe_eau'))
      ) {
        return false;
      }
    }
    return occupied >= 0;
  };

  const getChildRuns = (node: BuilderNode): { portIndex: number; run: SimplifiedRun }[] => {
    const res: { portIndex: number; run: SimplifiedRun }[] = [];
    const maxP =
      node.kind === 'collecteur'
        ? Math.max(2, Math.min(8, Math.round(node.ways || 4)))
        : node.kind === 'te'
        ? 1
        : 0;
    for (let i = 0; i <= maxP; i++) {
      const r = runsByFromPort.get(`${node.id}:${i}`);
      if (r) res.push({ portIndex: i, run: r });
    }
    return res;
  };

  const shortFixtureLabel = (node: BuilderNode): string => {
    const cleaned = (node.label || 'Appareil')
      .replace(/^Voie \d+\s*[—-]\s*/i, '')
      .replace(/^Sortie\s*:\s*/i, '')
      .trim();
    return cleaned.length > 22 ? `${cleaned.slice(0, 20)}…` : cleaned;
  };

  const shortLineToken = (run: SimplifiedRun): string => {
    const lid = lineIdByRun.get(run);
    return lid ? `{${lid}}` : `Ø${run.diameter}`;
  };

  // Detect chauffe-eau feeding a hot collector directly on a branch of a main cold collector
  // so we can render the hot collector as a parallel red horizontal bus bar just above the cold bar (matching the croquis!)
  interface PairedHotBus {
    ceNode: BuilderNode;
    ceInRun: SimplifiedRun;
    hotRun: SimplifiedRun;
    hotColNode: BuilderNode;
  }
  const pairedHotByColdColId = new Map<string, PairedHotBus>();
  const skipRunKeys = new Set<string>();

  for (const n of network.nodes) {
    if (n.kind !== 'collecteur' || n.water === 'c') continue;
    const ways = Math.max(2, Math.min(8, Math.round(n.ways || 4)));
    for (let w = 0; w <= ways; w++) {
      const r = runsByFromPort.get(`${n.id}:${w}`);
      if (!r || !r.toNodeId) continue;
      const target = nodeById.get(r.toNodeId);
      if (target && target.kind === 'raccord' && target.terminalType === 'chauffe_eau') {
        const hotRun = runsByFromPort.get(`${target.id}:0`);
        const hotTarget = hotRun?.toNodeId ? nodeById.get(hotRun.toNodeId) : undefined;
        if (hotRun && hotTarget && hotTarget.kind === 'collecteur' && hotTarget.water === 'c') {
          pairedHotByColdColId.set(n.id, {
            ceNode: target,
            ceInRun: r,
            hotRun,
            hotColNode: hotTarget,
          });
          skipRunKeys.add(`${n.id}:${w}`);
          break;
        }
      }
    }
  }

  // Recursive horizontal span estimation for clean non-overlapping bottom-up orthogonal trees
  const LEAF_W = 165;
  const COMB_W = 240;
  const WAY_PITCH_X = 95;
  const COMB_PITCH_Y = 50;
  const LEVEL_RISE_Y = 175;
  const HOT_BUS_GAP_Y = 55;

  const estimateSubtreeWidth = (nodeId: string, seen = new Set<string>()): number => {
    if (seen.has(nodeId)) return LEAF_W;
    seen.add(nodeId);
    const node = nodeById.get(nodeId);
    if (!node) return LEAF_W;

    if (node.kind === 'raccord') {
      if (node.terminalType === 'chauffe_eau') {
        const hr = runsByFromPort.get(`${node.id}:0`);
        return hr?.toNodeId ? Math.max(LEAF_W + 40, estimateSubtreeWidth(hr.toNodeId, seen)) : LEAF_W;
      }
      return LEAF_W;
    }

    if (node.kind === 'collecteur') {
      if (isTerminalCombCollector(node)) return COMB_W;
      const ways = Math.max(2, Math.min(8, Math.round(node.ways || 4)));
      const childRuns = getChildRuns(node).filter(
        (cr) => !skipRunKeys.has(`${node.id}:${cr.portIndex}`)
      );
      if (childRuns.length === 0) return Math.max(COMB_W, (ways + 1) * WAY_PITCH_X);
      const sumW = childRuns.reduce((acc, cr) => {
        if (!cr.run.toNodeId) return acc + 70;
        return acc + estimateSubtreeWidth(cr.run.toNodeId, seen) + 30;
      }, 0);
      return Math.max((ways + 1) * WAY_PITCH_X, sumW);
    }

    if (node.kind === 'te') {
      const cr = getChildRuns(node);
      if (cr.length === 0) return LEAF_W;
      const sumW = cr.reduce(
        (acc, c) => acc + (c.run.toNodeId ? estimateSubtreeWidth(c.run.toNodeId, seen) : LEAF_W) + 25,
        0
      );
      return Math.max(LEAF_W, sumW);
    }

    const r0 = runsByFromPort.get(`${node.id}:0`);
    return r0?.toNodeId ? estimateSubtreeWidth(r0.toNodeId, seen) : LEAF_W;
  };

  // Draw a terminal fixture stub + optional parallel indicator for dual-water fixtures
  const drawFixtureLeaf = (
    node: BuilderNode,
    run: SimplifiedRun,
    fromX: number,
    fromY: number,
    endX: number,
    endY: number,
    side: 'right' | 'left' | 'up',
    isDualCompanion = false
  ) => {
    const lid = lineIdByRun.get(run);
    const midY = side === 'up' ? endY + 25 : endY;
    const pts: [number, number][] =
      side === 'up'
        ? [
            [fromX, fromY],
            [endX, fromY],
            [endX, endY],
          ]
        : [
            [fromX, fromY],
            [fromX, midY],
            [endX, midY],
          ];
    pushPipe(run.water, pts, lid);

    // Inline valves on the collapsed run
    if (run.valveIds.length > 0) {
      pushValve((fromX + endX) / 2, side === 'up' ? fromY : midY);
    }

    if (isDualCompanion) {
      return;
    }

    const isDual = isDualWaterFixture(node.terminalType);
    if (isDual) {
      const otherColor: 'f' | 'c' = node.water === 'f' ? 'c' : 'f';
      const stubOff = side === 'up' ? 14 : -12;
      if (side === 'up') {
        pushPipe(otherColor, [
          [endX + stubOff, endY + 42],
          [endX + stubOff, endY],
        ]);
      } else {
        const startStubX = side === 'right' ? endX - 42 : endX + 42;
        pushPipe(otherColor, [
          [startStubX, endY + stubOff],
          [endX, endY + stubOff],
        ]);
      }
    }

    registerRaccordOutlet(node, endX, endY);
    const lbl = `${shortFixtureLabel(node)} ${shortLineToken(run)}`;
    if (side === 'left') {
      const approxW = Math.min(200, Math.max(75, lbl.length * 7.2));
      pushText(endX - approxW - 8, endY + 5, lbl, 0);
    } else if (side === 'up') {
      pushText(endX - 40, endY - 12, lbl, 0);
    } else {
      pushText(endX + 14, endY + 5, lbl, 0);
    }
  };

  // Draw a compact vertical comb collector (like WC/LM, Éviers/L-V, SDB Bain, SDB Douche in the croquis)
  const drawVerticalCombCollector = (
    colNode: BuilderNode,
    anchorX: number,
    bottomY: number,
    incomingRun: SimplifiedRun | null,
    side: 'right' | 'left' = 'right'
  ): { topY: number; barX: number } => {
    const colId = `b3d-c-${colNode.id}`;
    const ways = Math.max(2, Math.min(8, Math.round(colNode.ways || 4)));
    const barHeight = Math.max(1, ways - 1) * COMB_PITCH_Y;
    const topY = bottomY - barHeight;
    const barX = anchorX;
    const stubDir = side === 'right' ? 1 : -1;
    const stubLen = 62;

    // Vertical manifold spine
    pushPipe(colNode.water, [
      [barX, bottomY + 12],
      [barX, topY - 10],
    ]);

    // Ways 0..ways-1 evenly spaced from top to bottom
    for (let w = 0; w < ways; w++) {
      const wy = topY + w * COMB_PITCH_Y;
      if (colNode.integratedValves !== false) {
        pushValve(barX, wy, colId);
      }
      const run = runsByFromPort.get(`${colNode.id}:${w}`);
      if (!run) continue;

      const endX = barX + stubDir * stubLen;
      const lid = lineIdByRun.get(run);
      if (run.toNodeId) {
        const target = nodeById.get(run.toNodeId);
        if (target && target.kind === 'raccord') {
          drawFixtureLeaf(target, run, barX, wy, endX, wy, side);
          continue;
        }
      }
      // Open stub / auto-routed dual-water tube
      pushPipe(run.water, [
        [barX, wy],
        [endX, wy],
      ], lid);
      if (run.connectsToFixture) {
        const fx = nodeById.get(run.connectsToFixture.nodeId);
        pushText(
          side === 'right' ? endX + 12 : endX - 110,
          wy + 5,
          `${fx ? shortFixtureLabel(fx) : 'Racc.'} ${shortLineToken(run)}`,
          0
        );
      } else {
        pushText(
          side === 'right' ? endX + 12 : endX - 100,
          wy + 5,
          shortLineToken(run),
          0
        );
      }
    }

    // Optional far-end axial continuation (port === ways)
    const farRun = runsByFromPort.get(`${colNode.id}:${ways}`);
    if (farRun) {
      const lid = lineIdByRun.get(farRun);
      const endY = topY - 50;
      pushPipe(farRun.water, [
        [barX, topY - 10],
        [barX, endY],
      ], lid);
      if (farRun.toNodeId) {
        const farTarget = nodeById.get(farRun.toNodeId);
        if (farTarget && farTarget.kind === 'raccord') {
          registerRaccordOutlet(farTarget, barX, endY);
          pushText(barX + 12, endY + 4, `${shortFixtureLabel(farTarget)} ${shortLineToken(farRun)}`, 0);
        }
      } else {
        pushText(barX + 12, endY + 4, shortLineToken(farRun), 0);
      }
    }

    // Vertical manifold label beside bar (just like "Coll. 3 voies" in the croquis)
    const lblX = side === 'right' ? barX - 20 : barX + 26;
    pushText(lblX, bottomY - 4, `Coll. {#${colId}} voies`, -90);

    // Label incoming line if any
    if (incomingRun) {
      const inMid = incomingRun.label.length > 0 ? shortLineToken(incomingRun) : '';
      if (inMid && incomingRun.totalMeters > 0) {
        pushText(barX + (side === 'right' ? 10 : -16), bottomY + 60, inMid, -90);
      }
    }

    return { topY, barX };
  };

  // Recursive orthogonal upward tree drawer
  const drawnNodeIds = new Set<string>();

  const drawSubtree = (
    node: BuilderNode,
    anchorX: number,
    baseY: number,
    incomingRun: SimplifiedRun | null,
    isRootLevel = false,
    preferredCombSide: 'right' | 'left' = 'right'
  ): void => {
    if (drawnNodeIds.has(node.id)) return;
    drawnNodeIds.add(node.id);

    if (node.kind === 'compteur') {
      // Entry source laid horizontally on the right feeding into the first downstream node (matching croquis)
      const r0 = runsByFromPort.get(`${node.id}:0`);
      const nextNode = r0?.toNodeId ? nodeById.get(r0.toNodeId) : undefined;
      if (nextNode && nextNode.kind === 'collecteur') {
        const ways = Math.max(2, Math.min(8, Math.round(nextNode.ways || 4)));
        const barW = Math.max(2, ways - 1) * WAY_PITCH_X + 70;
        const barLeft = anchorX - barW / 2;
        const barRight = barLeft + barW;
        const meterX = barRight + 135;
        const meterY = baseY;
        const lid = r0 ? lineIdByRun.get(r0) : undefined;

        // Horizontal entry stub from Compteur on the right to the main collector right end
        pushPipe(node.water, [
          [meterX, meterY],
          [barRight, meterY],
        ], lid);
        pushValve(barRight + 30, meterY);
        registerCompteurOutlet(node, meterX, meterY);
        pushText(meterX + 14, meterY + 5, node.label || 'Compteur', 0);
        if (r0 && r0.totalMeters > 0) {
          pushText(barRight + 44, meterY - 12, shortLineToken(r0), 0);
        }
        drawSubtree(nextNode, anchorX, baseY, r0 || null, true);
        return;
      }

      // General root meter (no immediate collector)
      const meterX = anchorX;
      const meterY = baseY;
      registerCompteurOutlet(node, meterX, meterY);
      pushText(meterX - 20, meterY + 30, node.label || 'Compteur', 0);
      if (r0) {
        const lid = lineIdByRun.get(r0);
        const targetX = nextNode ? meterX + 190 : meterX + 160;
        pushPipe(node.water, [
          [meterX, meterY],
          [targetX, meterY],
        ], lid);
        pushValve(meterX + 55, meterY);
        if (r0.totalMeters > 0) {
          pushText(meterX + 75, meterY - 12, shortLineToken(r0), 0);
        }
        if (nextNode) {
          drawSubtree(nextNode, targetX, meterY, r0, true);
        }
      }
      return;
    }

    if (node.kind === 'raccord') {
      if (node.terminalType === 'chauffe_eau') {
        const ceX = anchorX;
        const ceY = baseY - 10;
        registerRaccordOutlet(node, ceX, ceY);
        pushText(ceX - 15, ceY - 14, node.label || 'Ch. E', 0);
        const hotRun = runsByFromPort.get(`${node.id}:0`);
        if (hotRun) {
          const lid = lineIdByRun.get(hotRun);
          const hotTarget = hotRun.toNodeId ? nodeById.get(hotRun.toNodeId) : undefined;
          const nextY = baseY - LEVEL_RISE_Y;
          pushPipe('c', [
            [ceX + 15, ceY],
            [ceX + 15, nextY],
          ], lid);
          if (hotRun.totalMeters > 0) {
            pushText(ceX + 28, (ceY + nextY) / 2, shortLineToken(hotRun), -90);
          }
          if (hotTarget) {
            drawSubtree(hotTarget, ceX + 15, nextY, hotRun, false);
          }
        }
        return;
      }

      // Simple terminal leaf drawn directly above
      if (incomingRun) {
        registerRaccordOutlet(node, anchorX, baseY);
        const lbl = `${shortFixtureLabel(node)} ${shortLineToken(incomingRun)}`;
        pushText(anchorX + 14, baseY + 5, lbl, 0);
      } else {
        registerRaccordOutlet(node, anchorX, baseY);
        pushText(anchorX + 14, baseY + 5, shortFixtureLabel(node), 0);
      }
      return;
    }

    if (node.kind === 'te') {
      const r0 = runsByFromPort.get(`${node.id}:0`);
      const r1 = runsByFromPort.get(`${node.id}:1`);
      const jx = anchorX;
      const jy = baseY;
      // Straight continuation goes UP
      if (r0) {
        const lid0 = lineIdByRun.get(r0);
        const upY = jy - LEVEL_RISE_Y;
        pushPipe(r0.water, [
          [jx, jy],
          [jx, upY],
        ], lid0);
        if (r0.valveIds.length > 0) pushValve(jx, jy - 35);
        if (r0.totalMeters > 0) pushText(jx - 12, jy - 65, shortLineToken(r0), -90);
        const t0 = r0.toNodeId ? nodeById.get(r0.toNodeId) : undefined;
        if (t0) drawSubtree(t0, jx, upY, r0, false, 'right');
      }
      // Side branch goes RIGHT cleanly at 90°
      if (r1) {
        const lid1 = lineIdByRun.get(r1);
        const rightX = jx + 190;
        pushPipe(r1.water, [
          [jx, jy],
          [rightX, jy],
        ], lid1);
        if (r1.valveIds.length > 0) pushValve(jx + 35, jy);
        if (r1.totalMeters > 0) pushText(jx + 60, jy - 10, shortLineToken(r1), 0);
        const t1 = r1.toNodeId ? nodeById.get(r1.toNodeId) : undefined;
        if (t1) {
          if (t1.kind === 'raccord' && t1.terminalType !== 'chauffe_eau') {
            drawFixtureLeaf(t1, r1, jx, jy, rightX, jy, 'right');
          } else {
            drawSubtree(t1, rightX, jy, r1, false, 'right');
          }
        }
      }
      return;
    }

    if (node.kind === 'collecteur') {
      const colId = `b3d-c-${node.id}`;
      const ways = Math.max(2, Math.min(8, Math.round(node.ways || 4)));
      const useComb = !isRootLevel && !pairedHotByColdColId.has(node.id) && isTerminalCombCollector(node);

      if (useComb) {
        drawVerticalCombCollector(node, anchorX, baseY, incomingRun, preferredCombSide);
        return;
      }

      // Horizontal distribution bus bar (just like the main bottom collector and top étage bar in the croquis!)
      const pairedHot = pairedHotByColdColId.get(node.id);
      const activeChildren = getChildRuns(node).filter(
        (cr) => !skipRunKeys.has(`${node.id}:${cr.portIndex}`)
      );

      // Compute clean horizontal positions for each way 0..ways-1
      const wayWidth = activeChildren.reduce((acc, cr) => {
        if (!cr.run.toNodeId) return acc + 85;
        return acc + Math.max(150, estimateSubtreeWidth(cr.run.toNodeId));
      }, 0);
      const barSpan = Math.max((ways - 1) * WAY_PITCH_X, Math.min(880, wayWidth > 0 ? wayWidth : (ways - 1) * WAY_PITCH_X));
      const barLeft = anchorX - barSpan / 2;
      const barRight = barLeft + barSpan;
      const barY = baseY;

      pushPipe(node.water, [
        [barLeft - 30, barY],
        [barRight + 30, barY],
      ]);

      // Integrated valve positions evenly spaced along the bar
      const valveXs: number[] = [];
      for (let w = 0; w < ways; w++) {
        const vx = ways === 1 ? anchorX : barLeft + (w * barSpan) / (ways - 1);
        valveXs.push(vx);
        if (node.integratedValves !== false) {
          pushValve(vx, barY, colId);
        }
      }

      // Manifold title cleanly below bar (matches "Collecteur 5 voies" in the croquis)
      const colRawLbl = (node.label || 'Collecteur').trim();
      const colTitle = /\bvoies?\b/i.test(colRawLbl)
        ? colRawLbl.replace(/\b\d+\s*voies?\b/i, `{#${colId}} voies`)
        : `${colRawLbl} ({#${colId}} voies)`;
      pushText(barLeft + 10, barY + 34, colTitle, 0);

      // If this main cold collector has a paired chauffe-eau + hot collector bar:
      // draw the RED hot bus bar parallel slightly ABOVE the cold bar, and put Ch. E on the LEFT (exact croquis pattern!)
      let riserBaseY = barY - LEVEL_RISE_Y;
      if (pairedHot) {
        const { ceNode, ceInRun, hotRun, hotColNode } = pairedHot;
        const hotColId = `b3d-c-${hotColNode.id}`;
        const hotWays = Math.max(2, Math.min(8, Math.round(hotColNode.ways || 3)));
        const hotBarY = barY - HOT_BUS_GAP_Y;
        const hotBarLeft = barLeft + 35;
        const hotBarRight = Math.min(barRight - 20, hotBarLeft + Math.max(180, (hotWays - 1) * WAY_PITCH_X + 30));
        const hotBarSpan = Math.max(80, hotBarRight - hotBarLeft);
        const ceX = barLeft - 185;
        const ceColdY = barY - 110;
        const ceHotY = ceColdY - 22;

        // Cold feed from main collector left end → left & up to Ch. E
        const ceWayIdx = getChildRuns(node).find((c) => c.run === ceInRun)?.portIndex ?? 0;
        const ceValveX = valveXs[Math.min(ceWayIdx, valveXs.length - 1)] ?? barLeft;
        const ceInLid = lineIdByRun.get(ceInRun);
        pushPipe('f', [
          [ceValveX, barY],
          [ceValveX, ceColdY],
          [ceX, ceColdY],
        ], ceInLid);
        if (ceInRun.totalMeters > 0) {
          pushText((ceValveX + ceX) / 2 - 20, ceColdY + 18, shortLineToken(ceInRun), 0);
        }

        // Chauffe-eau marker + label (exact left-side placement like "Ch. E" in the croquis!)
        registerRaccordOutlet(ceNode, ceX, ceColdY);
        pushText(ceX - 115, ceColdY + 5, ceNode.label || 'Ch. E', 0);

        // Hot departure: red line leaves Ch. E horizontally RIGHT then drops straight into red hot bus bar!
        const hotLid = lineIdByRun.get(hotRun);
        pushPipe('c', [
          [ceX, ceHotY],
          [hotBarLeft - 45, ceHotY],
          [hotBarLeft - 45, hotBarY],
          [hotBarRight + 20, hotBarY],
        ], hotLid);
        pushValve(hotBarLeft - 45, hotBarY);
        if (hotRun.totalMeters > 0) {
          pushText((ceX + hotBarLeft - 45) / 2 - 16, ceHotY - 10, shortLineToken(hotRun), 0);
        }

        // Hot collector valves + label
        drawnNodeIds.add(ceNode.id);
        drawnNodeIds.add(hotColNode.id);
        for (let hw = 0; hw < hotWays; hw++) {
          const hx = hotWays === 1 ? (hotBarLeft + hotBarRight) / 2 : hotBarLeft + (hw * hotBarSpan) / (hotWays - 1);
          if (hotColNode.integratedValves !== false) {
            pushValve(hx, hotBarY, hotColId);
          }
          const hRun = runsByFromPort.get(`${hotColNode.id}:${hw}`);
          if (hRun) {
            const hLid = lineIdByRun.get(hRun);
            const hTarget = hRun.toNodeId ? nodeById.get(hRun.toNodeId) : undefined;
            const hTopY = hotBarY - 140;
            if (hTarget && hTarget.kind === 'raccord') {
              drawFixtureLeaf(hTarget, hRun, hx, hotBarY, hx + 45, hTopY, 'up');
            } else if (hTarget) {
              pushPipe('c', [
                [hx, hotBarY],
                [hx, hTopY - 40],
              ], hLid);
              drawSubtree(hTarget, hx, hTopY - 40, hRun, false, 'right');
            } else {
              pushPipe('c', [
                [hx, hotBarY],
                [hx, hotBarY - 65],
              ], hLid);
              if (hRun.totalMeters > 0) {
                pushText(hx + 12, hotBarY - 26, shortLineToken(hRun), -90);
              }
            }
          }
        }
        pushText(hotBarRight + 28, hotBarY + 5, `EC {#${hotColId}} voies`, 0);
        riserBaseY = barY - LEVEL_RISE_Y - 50;
      }

      // Distribute child risers cleanly straight UP from their respective valves
      const riserStep = activeChildren.length > 1 ? Math.max(130, Math.min(240, barSpan / Math.max(1, activeChildren.length - 1))) : 0;
      const clusterLeft = anchorX - ((activeChildren.length - 1) * riserStep) / 2;

      activeChildren.forEach((cr, idx) => {
        const vx = cr.portIndex < ways ? valveXs[cr.portIndex] : barRight + 30;
        const target = cr.run.toNodeId ? nodeById.get(cr.run.toNodeId) : undefined;
        const lid = lineIdByRun.get(cr.run);
        const destX = activeChildren.length === 1 ? vx : clusterLeft + idx * riserStep;
        const branchSide: 'left' | 'right' = idx === 0 && activeChildren.length >= 2 ? 'left' : 'right';

        if (!target) {
          // Open tube stub / auto-routed dual-water run
          const stubTopY = barY - 120;
          pushPipe(cr.run.water, [
            [vx, barY],
            [vx, stubTopY],
          ], lid);
          if (cr.run.connectsToFixture) {
            const fx = nodeById.get(cr.run.connectsToFixture.nodeId);
            pushText(vx + 10, stubTopY - 8, `${fx ? shortFixtureLabel(fx) : 'Racc.'} ${shortLineToken(cr.run)}`, 0);
          } else {
            pushText(vx - 10, stubTopY + 55, shortLineToken(cr.run), -90);
          }
          return;
        }

        // Stagger vertical height slightly for simple leaf branches so labels never collide
        const isLeaf = target.kind === 'raccord' && target.terminalType !== 'chauffe_eau';
        const destY = isLeaf
          ? riserBaseY - (idx % 3) * 52
          : riserBaseY - 40;

        if (isLeaf) {
          // Clean orthogonal L-riser straight up to horizontal stub pointing cleanly toward its label (croquis style!)
          const stubX = vx + (branchSide === 'left' ? -68 : 68);
          pushPipe(cr.run.water, [
            [vx, barY],
            [vx, destY],
            [stubX, destY],
          ], lid);
          if (cr.run.valveIds.length > 0) pushValve(vx, (barY + destY) / 2);
          if (cr.run.totalMeters > 0) {
            const labelY = Math.min(barY - (barY - destY) * 0.62, destY + 75);
            pushText(vx - 10, labelY, shortLineToken(cr.run), -90);
          }
          registerRaccordOutlet(target, stubX, destY);
          const lbl = `${shortFixtureLabel(target)}${isDualWaterFixture(target.terminalType) ? ' (1C+1F)' : ''}`;
          if (isDualWaterFixture(target.terminalType)) {
            const otherCol: 'f' | 'c' = target.water === 'f' ? 'c' : 'f';
            pushPipe(otherCol, [
              [stubX, destY - 12],
              [stubX + (branchSide === 'left' ? 40 : -40), destY - 12],
            ]);
          }
          if (branchSide === 'left') {
            const approxW = Math.min(180, Math.max(70, lbl.length * 7.2));
            pushText(stubX - approxW - 8, destY + 5, lbl, 0);
          } else {
            pushText(stubX + 12, destY + 5, lbl, 0);
          }
        } else {
          // Clean riser up to sub-collector or tee
          pushPipe(cr.run.water, [
            [vx, barY],
            [vx, barY - 45],
            [destX, barY - 45],
            [destX, destY],
          ], lid);
          if (cr.run.valveIds.length > 0) pushValve(destX, (barY - 45 + destY) / 2);
          if (cr.run.totalMeters > 0) {
            pushText(destX - 10, (barY - 45 + destY) / 2 + 14, shortLineToken(cr.run), -90);
          }
          drawSubtree(target, destX, destY, cr.run, false, branchSide);
        }
      });
    }
  };

  // Layout each independent root side by side cleanly
  let cursorX = 580;
  roots.forEach((root, idx) => {
    const startX = idx === 0 ? cursorX : cursorX + 360;
    drawSubtree(root, startX, 740, null, true, 'right');
    cursorX = startX + estimateSubtreeWidth(root.id) * 0.65;
  });

  // Normalize & fit drawn schematic elements cleanly into the 1400x980 sheet (leaving space for the top-left legend)
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const expandBox = (x: number, y: number) => {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };
  for (const el of rawEls) {
    if (el.t === 'p') {
      el.p.forEach(([x, y]) => expandBox(x, y));
    } else if (el.t === 'v') {
      expandBox(el.x, el.y);
    } else if (el.t === 't') {
      expandBox(el.x, el.y);
      // Account roughly for horizontal/vertical text extent
      if (el.r === -90) {
        expandBox(el.x, el.y - Math.min(180, el.s.length * 6));
      } else {
        expandBox(el.x + Math.min(200, el.s.length * 6.8), el.y);
      }
    }
  }
  if (!Number.isFinite(minX)) {
    minX = 0; maxX = 1000; minY = 0; maxY = 700;
  }

  const contentW = Math.max(200, maxX - minX);
  const contentH = Math.max(200, maxY - minY);
  const targetLeft = 100;
  const targetTop = 145;
  const usableW = 1200;
  const usableH = 740;
  const scale = Math.min(1.08, usableW / contentW, usableH / contentH);
  const offX = targetLeft + (usableW - contentW * scale) / 2;
  const offY = targetTop + (usableH - contentH * scale) / 2;

  const tx = (x: number) => snap5(offX + (x - minX) * scale);
  const ty = (y: number) => snap5(offY + (y - minY) * scale);

  const elements: SchemaElement[] = [
    // Exact same clean top-left legend as the original croquis
    { t: 'p', c: 'f', p: [[60, 40], [110, 40]] },
    { t: 't', x: 120, y: 45, s: 'Eau froide', r: 0 },
    { t: 'p', c: 'c', p: [[60, 70], [110, 70]] },
    { t: 't', x: 120, y: 75, s: 'Eau chaude', r: 0 },
    { t: 'v', x: 85, y: 100 },
    { t: 't', x: 120, y: 105, s: 'Vanne', r: 0 },
    {
      t: 't',
      x: 300,
      y: 52,
      s: `Schéma issu de Création 3D — ${network.name} (schéma de principe simplifié)`,
      r: 0,
    },
  ];

  for (const el of rawEls) {
    if (el.t === 'p') {
      elements.push({
        ...el,
        p: el.p.map(([x, y]) => [tx(x), ty(y)] as [number, number]),
      });
    } else if (el.t === 'v') {
      elements.push({
        ...el,
        x: tx(el.x),
        y: ty(el.y),
      });
    } else {
      elements.push({
        ...el,
        x: tx(el.x),
        y: ty(el.y),
      });
    }
  }

  const transformedOutlets = outlets.map((o) => ({
    ...o,
    x: tx(o.x),
    y: ty(o.y),
  }));

  return {
    nextState: {
      D: elements,
      S: {
        ...state.S,
        L: [...manualLines, ...lines],
        C: [...manualCollectors, ...collectors],
        X: state.S.X,
        O: [...manualOutlets, ...transformedOutlets],
        ok: state.S.ok,
      },
    },
    pipeCount,
    collectorCount: collectors.length,
    outletCount: transformedOutlets.length,
  };
}

/**
 * Propagates edits made in the 2D schema / lines / collectors / outlets back into
 * the linked 3D BuilderNetwork (matched deterministically via b3d-l-*, b3d-c-*, b3d-o-* IDs).
 * Collapsed schematic runs distribute edited meters proportionally across all 3D tubes in the run.
 * Returns null if no 3D node changed so callers avoid unnecessary re-renders or loops.
 */
export function syncSchemaChangesToBuilder(
  prevBuilder: BuilderNetwork,
  prevState: ProjectState,
  nextState: ProjectState
): BuilderNetwork | null {
  if (prevBuilder.nodes.length === 0) return null;

  let changed = false;
  const graph = buildSimplifiedGraph(prevBuilder);

  // Map latest 2D records by linked 3D ID
  const lineByPrimaryTubeId = new Map<string, WaterLine>();
  const prevLineIds = new Set<string>();
  prevState.S.L.forEach((l) => {
    if (l.id.startsWith('b3d-l-')) prevLineIds.add(l.id.slice('b3d-l-'.length));
  });
  nextState.S.L.forEach((l) => {
    if (l.id.startsWith('b3d-l-')) lineByPrimaryTubeId.set(l.id.slice('b3d-l-'.length), l);
  });

  const colByNodeId = new Map<string, Collector>();
  const prevColIds = new Set<string>();
  prevState.S.C.forEach((c) => {
    if (c.id.startsWith('b3d-c-')) prevColIds.add(c.id.slice('b3d-c-'.length));
  });
  nextState.S.C.forEach((c) => {
    if (c.id.startsWith('b3d-c-')) colByNodeId.set(c.id.slice('b3d-c-'.length), c);
  });

  const outletByNodeId = new Map<string, OutletPoint>();
  (nextState.S.O || []).forEach((o) => {
    if (o.id.startsWith('b3d-o-')) outletByNodeId.set(o.id.slice('b3d-o-'.length), o);
  });

  const pipeWaterByPrimaryTubeId = new Map<string, 'f' | 'c'>();
  nextState.D.forEach((el) => {
    if (el.t === 'p' && el.l && el.l.startsWith('b3d-l-')) {
      pipeWaterByPrimaryTubeId.set(el.l.slice('b3d-l-'.length), el.c);
    }
  });

  // Detect deletions of 3D-linked runs or collectors in 2D
  const toDelete = new Set<string>();
  prevBuilder.nodes.forEach((n) => {
    if (!n.parentId) return;
    if (n.kind === 'tube' && prevLineIds.has(n.id) && !lineByPrimaryTubeId.has(n.id)) {
      getDescendantIds(prevBuilder, n.id).forEach((id) => toDelete.add(id));
    }
    if (n.kind === 'collecteur' && prevColIds.has(n.id) && !colByNodeId.has(n.id)) {
      getDescendantIds(prevBuilder, n.id).forEach((id) => toDelete.add(id));
    }
  });

  // Precompute per-node tube updates from simplified runs (supports proportional length scaling)
  const tubePatchById = new Map<
    string,
    {
      lengthM?: number;
      diameter?: BuilderDiameter;
      finish?: TubeFinish;
      water?: 'f' | 'c';
      label?: string;
    }
  >();
  const waterPatchById = new Map<string, 'f' | 'c'>();

  for (const run of graph.runs) {
    if (!run.primaryTubeId || toDelete.has(run.primaryTubeId)) continue;
    const line = lineByPrimaryTubeId.get(run.primaryTubeId);
    if (!line) continue;

    const targetMeters = Math.max(0.02, Math.min(40, Math.round((Number(line.m) || 0) * 100) / 100));
    const targetWater = pipeWaterByPrimaryTubeId.get(run.primaryTubeId) || run.water;
    const targetFinish: TubeFinish = line.finish || run.finish || 'gaine';
    const targetDia: BuilderDiameter = line.d;
    const diaChanged = run.diameter !== targetDia;
    const metersChanged = Math.abs(run.totalMeters - targetMeters) > 0.005;

    const tubeNodes = run.tubeIds
      .map((id) => graph.nodeById.get(id))
      .filter((x): x is BuilderNode => Boolean(x));

    if (metersChanged && tubeNodes.length > 0) {
      const prevSum = tubeNodes.reduce((s, t) => s + Math.max(0.02, Number(t.lengthM) || 0), 0);
      let remaining = targetMeters;
      tubeNodes.forEach((t, idx) => {
        const isLast = idx === tubeNodes.length - 1;
        const share = isLast
          ? Math.max(0.02, Math.round(remaining * 100) / 100)
          : Math.max(
              0.02,
              Math.round(targetMeters * ((Math.max(0.02, Number(t.lengthM) || 0)) / Math.max(0.02, prevSum)) * 100) / 100
            );
        remaining = Math.max(0.02, remaining - share);
        tubePatchById.set(t.id, { ...(tubePatchById.get(t.id) || {}), lengthM: share });
      });
    }

    for (const t of tubeNodes) {
      const patch = tubePatchById.get(t.id) || {};
      if (diaChanged) patch.diameter = targetDia;
      if ((t.finish || 'gaine') !== targetFinish) patch.finish = targetFinish;
      if (t.water !== targetWater) patch.water = targetWater;
      if (tubeNodes.length === 1 && line.n && t.label !== line.n) patch.label = line.n;
      if (Object.keys(patch).length > 0) {
        tubePatchById.set(t.id, patch);
      }
    }

    if (targetWater !== run.water) {
      for (const eid of run.elbowIds) waterPatchById.set(eid, targetWater);
      for (const vid of run.valveIds) waterPatchById.set(vid, targetWater);
    }
  }

  const remainingNodes =
    toDelete.size > 0
      ? prevBuilder.nodes.filter((n) => !toDelete.has(n.id))
      : prevBuilder.nodes;
  if (toDelete.size > 0) changed = true;

  const nextNodes = remainingNodes.map((n) => {
    if (n.kind === 'tube') {
      const patch = tubePatchById.get(n.id);
      if (!patch) return n;
      changed = true;
      return {
        ...n,
        ...(patch.lengthM !== undefined ? { lengthM: patch.lengthM } : {}),
        ...(patch.diameter !== undefined ? { diameter: patch.diameter } : {}),
        ...(patch.finish !== undefined ? { finish: patch.finish } : {}),
        ...(patch.water !== undefined ? { water: patch.water } : {}),
        ...(patch.label !== undefined ? { label: patch.label } : {}),
      };
    }

    if ((n.kind === 'coude' || n.kind === 'vanne') && waterPatchById.has(n.id)) {
      const nw = waterPatchById.get(n.id)!;
      if (n.water !== nw) {
        changed = true;
        return { ...n, water: nw };
      }
      return n;
    }

    if (n.kind === 'collecteur') {
      const col = colByNodeId.get(n.id);
      if (!col) return n;
      const nextWays = Math.max(2, Math.min(8, Math.round(col.v || 4)));
      const nextDia: BuilderDiameter = col.d;
      const nextWater: 'f' | 'c' = col.f === 'chaud' ? 'c' : 'f';
      const nextLabel = col.n || n.label;
      const curDiaNorm = normalizeCatalogDiameter(n.diameter);
      const diaChanged = curDiaNorm !== nextDia;
      if (
        (n.ways || 4) !== nextWays ||
        diaChanged ||
        n.water !== nextWater ||
        n.label !== nextLabel
      ) {
        changed = true;
        return {
          ...n,
          ways: nextWays,
          diameter: diaChanged ? nextDia : n.diameter,
          water: nextWater,
          label: nextLabel,
        };
      }
      return n;
    }

    if (n.kind === 'compteur') {
      const o = outletByNodeId.get(n.id);
      if (!o) return n;
      const curDiaNorm = normalizeCatalogDiameter(n.diameter);
      const diaChanged = curDiaNorm !== o.diameter;
      const nextWater: 'f' | 'c' = o.water === 'c' ? 'c' : 'f';
      const nextStartType: StartFixtureType =
        o.presentType === 'm_20_27'
          ? 'compteur_m_20_27'
          : o.presentType === 'f_20_27'
          ? 'compteur_f_20_27'
          : o.presentType === 'f_26_34'
          ? 'compteur_f_26_34'
          : n.startType || 'compteur_m_20_27';
      const nextLabel = o.name || n.label;
      if (
        diaChanged ||
        n.water !== nextWater ||
        (n.startType || 'compteur_m_20_27') !== nextStartType ||
        n.label !== nextLabel
      ) {
        changed = true;
        return {
          ...n,
          diameter: diaChanged ? o.diameter : n.diameter,
          water: nextWater,
          startType: nextStartType,
          label: nextLabel,
        };
      }
      return n;
    }

    if (n.kind === 'raccord') {
      const o = outletByNodeId.get(n.id);
      if (!o) return n;
      const isCE = n.terminalType === 'chauffe_eau';
      const cleanedName = isCE ? o.name.replace(/\s*\(EF\s*→\s*EC\)\s*$/i, '') : o.name;
      const nextLabel = cleanedName || n.label;
      const curDiaNorm = normalizeCatalogDiameter(n.diameter);
      const diaChanged = curDiaNorm !== o.diameter;
      const nextWater = o.water === 'fc' ? n.water : o.water;
      if (diaChanged || n.label !== nextLabel || n.water !== nextWater) {
        changed = true;
        return {
          ...n,
          diameter: diaChanged ? o.diameter : n.diameter,
          label: nextLabel,
          water: nextWater,
        };
      }
      return n;
    }

    return n;
  });

  const nextProjectName = nextState.S.prefs?.projectName;
  const nameChanged =
    typeof nextProjectName === 'string' &&
    nextProjectName.trim() !== '' &&
    nextProjectName !== prevBuilder.name;
  if (nameChanged) changed = true;

  if (!changed) return null;
  return {
    name: nameChanged ? nextProjectName! : prevBuilder.name,
    nodes: nextNodes,
  };
}

export { BUILDER_DIAMETERS };
