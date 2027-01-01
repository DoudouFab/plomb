import {
  DEFAULT_PREFS,
  Diameter,
  HAND_DRAWN_TALLY,
  OutletKind,
  OutletMounting,
  OutletPoint,
  PipeEl,
  PresentFittingStatus,
  PresentFittingType,
  ProjectData,
  ProjectState,
  SchemaElement,
  TextEl,
  ValveEl,
  WaterLine,
  WaterType,
} from '../types/plumbing';

const P = (c: WaterType, ...n: number[]): PipeEl => {
  const p: [number, number][] = [];
  for (let i = 0; i < n.length; i += 2) p.push([n[i], n[i + 1]]);
  return { t: 'p', c, p };
};

const V = (x: number, y: number, c?: string): ValveEl =>
  c ? { t: 'v', x, y, c } : { t: 'v', x, y };
const T = (x: number, y: number, s: string, r = 0): TextEl => ({ t: 't', x, y, s, r });

const LG_RAW: [string, string, Diameter, string][] = [
  ['pom', 'Arrivée pompes', '26', 'f580,820,580,940'],
  ['cpt', 'Arrivée compteur', '26', 'f970,520,1070,520'],
  ['cav', 'Caves / ext. (froid)', '26', 'f970,740,520,740 f250,740,520,820'],
  ['ecs', 'Caves (chaud)', '26', 'c180,685,560,780'],
  ['che', 'Chauffe-eau', '26', 'f180,710,250,710'],
  ['she', 'Shell caves', '16', 'f180,660,250,660'],
  ['ear', 'Extérieur AR', '16', 'f180,800,250,800'],
  ['eav', 'Extérieur AV', '16', 'f180,880,250,880'],
  ['cuiF', 'Cuisine (froid)', '20', 'f970,680,620,680 f620,820,420,450'],
  ['cuiC', 'Cuisine (chaud)', '20', 'c605,780,420,435'],
  ['evi', 'Éviers', '16', 'f420,420,370,420'],
  ['lv', 'Lave-vaisselle', '16', 'f420,520,370,520'],
  ['att', 'Attente eau froide', '16', 'f420,470,370,470'],
  ['rezF', 'Rez n°1 (froid)', '20', 'f970,620,690,620 f690,820,400,320'],
  ['rezC', 'Rez n°1 (chaud)', '20', 'c675,780,350,335'],
  ['wc', 'Rez WC', '16', 'f400,260,330,260'],
  ['lm', 'Rez LM', '16', 'f400,350,330,350'],
  ['etF', 'Étage (froid)', '20', 'f970,560,760,560 f760,820,760,200 f600,200,1280,200'],
  ['etC', 'Étage (chaud)', '20', 'c745,780,745,215 c615,215,1295,215'],
  ['e1w', '2° WC', '16', 'f600,80,660,80'],
  ['e1l', '2° LM (+ chaud)', '16', 'f600,140,660,140 c615,215,615,150'],
  ['bai', 'SDB bain', '20', 'f900,80,950,80 c915,215,950,90'],
  ['bal', 'SDB bain LM', '16', 'f900,125,950,125 c915,135,950,135'],
  ['baw', 'SDB bain WC', '16', 'f900,170,950,170'],
  ['dou', 'Douche', '16', 'f1150,80,1200,80 c1180,215,1200,90'],
  ['mal', 'SDB douche MAL', '16', 'f1150,125,1200,125'],
  ['dol', 'SDB douche LM', '16', 'f1150,170,1200,170 c1170,160,1200,160'],
];

const COL_RAW: [string, string, number, Diameter, 'froid' | 'chaud'][] = [
  ['pom', 'Pompes', 5, '26', 'froid'],
  ['cpt', 'Compteur', 5, '26', 'froid'],
  ['chd', 'Chaud (bas)', 3, '26', 'chaud'],
  ['cav', 'Caves / ext.', 4, '26', 'froid'],
  ['cui', 'Cuisine', 3, '20', 'froid'],
  ['rez', 'Rez n°1', 2, '20', 'froid'],
  ['evF', 'Vannes étage froid', 4, '20', 'froid'],
  ['evC', 'Vannes étage chaud', 4, '20', 'chaud'],
  ['e1', '2° étage', 3, '20', 'froid'],
  ['ba', 'SDB bain froid', 3, '20', 'froid'],
  ['baC', 'SDB bain chaud', 2, '20', 'chaud'],
  ['do', 'SDB douche froid', 3, '20', 'froid'],
  ['doC', 'SDB douche chaud', 2, '20', 'chaud'],
];

export const makeLine = (id: string, n: string, d: Diameter): WaterLine => ({
  id,
  n,
  d,
  m: 0,
  ce: 0,
  cr: 0,
  te: 0,
  tr: 0,
  crd: '',
  trd: '',
});

export const getReducedDim = (line: WaterLine, field: 'cr' | 'tr'): string => {
  if (field === 'cr') return line.crd || `${line.d}×16`;
  return line.trd || `${line.d}×16×${line.d}`;
};

const mkOutlet = (
  id: string,
  name: string,
  kind: OutletKind,
  water: 'f' | 'c' | 'fc',
  x: number,
  y: number,
  diameter: Diameter,
  mounting: OutletMounting,
  presentType: PresentFittingType,
  presentStatus: PresentFittingStatus,
  adapterLabel: string,
  adapterCatalogId?: string,
  lineId?: string,
  presentLabel?: string,
  presentCatalogId?: string
): OutletPoint => ({
  id,
  name,
  kind,
  water,
  x,
  y,
  lineId,
  diameter,
  mounting,
  presentType,
  presentStatus,
  presentQty: 1,
  presentLabel,
  presentCatalogId,
  adapterStatus: 'a_acheter',
  adapterLabel,
  adapterQty: 1,
  adapterCatalogId,
  configured: false,
});

export function createDefaultOutlets(): OutletPoint[] {
  return [
    // Entrées d'alimentation / sources
    mkOutlet('out-compteur', 'Compteur d’eau', 'alimentation', 'f', 1070, 520, '26', 'apparent', 'm_26_34', 'existant', 'Raccord multicouche à sertir écrou tournant Ø26 — 1" (26×34)', 'rac-ecrou-26-2634', 'cpt'),
    mkOutlet('out-pompe', 'Pompe', 'alimentation', 'f', 580, 940, '26', 'apparent', 'm_26_34', 'existant', 'Raccord multicouche à sertir écrou tournant Ø26 — 1" (26×34)', 'rac-ecrou-26-2634', 'pom'),
    mkOutlet('out-che', 'Chauffe-eau (entrée EF)', 'alimentation', 'f', 180, 710, '26', 'apparent', 'm_20_27', 'existant', 'Raccord multicouche à sertir écrou tournant F Ø26 — 3/4" (20×27)', 'rac-ecrou-26-2027', 'che'),
    mkOutlet('out-ecs', 'Chauffe-eau (sortie EC)', 'alimentation', 'c', 180, 685, '20', 'apparent', 'm_20_27', 'existant', 'Raccord multicouche à sertir écrou tournant Ø20 — 3/4" (20×27)', 'rac-ecrou-20-2027', 'ecs'),

    // Cuisine
    mkOutlet('out-evi-f', 'Évier (EF)', 'appareil', 'f', 370, 420, '16', 'cloison_creuse', 'flexible_38', 'fourni', 'Sortie de cloison creuse (Placo) à sertir Ø16 — M 3/8" (12×17)', 'sortie-cloison-16-m1217', 'evi'),
    mkOutlet('out-evi-c', 'Évier (EC)', 'appareil', 'c', 420, 435, '16', 'cloison_creuse', 'flexible_38', 'fourni', 'Sortie de cloison creuse (Placo) à sertir Ø16 — M 3/8" (12×17)', 'sortie-cloison-16-m1217', 'cuiC'),
    mkOutlet('out-att', 'Attente EF cuisine', 'appareil', 'f', 370, 470, '16', 'apparent', 'f_15_21', 'existant', 'Bouchon laiton / raccord d’attente Ø16', 'bouchon-34', 'att'),
    mkOutlet('out-lv', 'Lave-vaisselle (L-V)', 'appareil', 'f', 370, 520, '16', 'apparent', 'f_20_27', 'fourni', 'Robinet machine à laver / L-V mâle 3/4" (20×27)', 'rob-mal-2027', 'lv'),

    // Rez n°1
    mkOutlet('out-wc', 'WC (rez)', 'appareil', 'f', 330, 260, '16', 'apparent', 'm_12_17', 'fourni', 'Raccord multicouche à sertir écrou tournant F Ø16 — 3/8" (12×17)', 'rac-ecrou-16-1217', 'wc'),
    mkOutlet('out-lm', 'Lave-mains (rez EF)', 'appareil', 'f', 330, 350, '16', 'cloison_creuse', 'flexible_38', 'fourni', 'Sortie de cloison creuse (Placo) à sertir Ø16 — M 3/8" (12×17)', 'sortie-cloison-16-m1217', 'lm'),
    mkOutlet('out-rez-c', 'Lave-mains (rez EC)', 'appareil', 'c', 350, 335, '16', 'cloison_creuse', 'flexible_38', 'fourni', 'Sortie de cloison creuse (Placo) à sertir Ø16 — M 3/8" (12×17)', 'sortie-cloison-16-m1217', 'rezC'),

    // 2° étage
    mkOutlet('out-e1w', 'WC (2° étage)', 'appareil', 'f', 660, 80, '16', 'apparent', 'm_12_17', 'fourni', 'Raccord multicouche à sertir écrou tournant F Ø16 — 3/8" (12×17)', 'rac-ecrou-16-1217', 'e1w'),
    mkOutlet('out-e1l-f', 'Lave-mains (2° EF)', 'appareil', 'f', 660, 140, '16', 'cloison_creuse', 'flexible_38', 'fourni', 'Sortie de cloison creuse (Placo) à sertir Ø16 — M 3/8" (12×17)', 'sortie-cloison-16-m1217', 'e1l'),
    mkOutlet('out-e1l-c', 'Lave-mains (2° EC)', 'appareil', 'c', 615, 150, '16', 'cloison_creuse', 'flexible_38', 'fourni', 'Sortie de cloison creuse (Placo) à sertir Ø16 — M 3/8" (12×17)', 'sortie-cloison-16-m1217', 'e1l'),

    // SDB bain
    mkOutlet('out-bai-f', 'Baignoire (EF)', 'appareil', 'f', 950, 80, '16', 'encastre', 'm_15_21', 'fourni', 'Coude applique mural à sertir F Ø16 — 1/2" (15×21) (encastré)', 'applique-16-f1521', 'bai'),
    mkOutlet('out-bai-c', 'Baignoire (EC)', 'appareil', 'c', 950, 90, '16', 'encastre', 'm_15_21', 'fourni', 'Coude applique mural à sertir F Ø16 — 1/2" (15×21) (encastré)', 'applique-16-f1521', 'bai'),
    mkOutlet('out-bal-f', 'Lavabo bain (EF)', 'appareil', 'f', 950, 125, '16', 'cloison_creuse', 'flexible_38', 'fourni', 'Sortie de cloison creuse (Placo) à sertir Ø16 — M 3/8" (12×17)', 'sortie-cloison-16-m1217', 'bal'),
    mkOutlet('out-bal-c', 'Lavabo bain (EC)', 'appareil', 'c', 950, 135, '16', 'cloison_creuse', 'flexible_38', 'fourni', 'Sortie de cloison creuse (Placo) à sertir Ø16 — M 3/8" (12×17)', 'sortie-cloison-16-m1217', 'bal'),
    mkOutlet('out-baw', 'WC (SDB bain)', 'appareil', 'f', 950, 170, '16', 'apparent', 'm_12_17', 'fourni', 'Raccord multicouche à sertir écrou tournant F Ø16 — 3/8" (12×17)', 'rac-ecrou-16-1217', 'baw'),

    // SDB douche
    mkOutlet('out-dou-f', 'Douche (EF)', 'appareil', 'f', 1200, 80, '16', 'encastre', 'm_15_21', 'fourni', 'Coude applique mural à sertir F Ø16 — 1/2" (15×21) (encastré)', 'applique-16-f1521', 'dou'),
    mkOutlet('out-dou-c', 'Douche (EC)', 'appareil', 'c', 1200, 90, '16', 'encastre', 'm_15_21', 'fourni', 'Coude applique mural à sertir F Ø16 — 1/2" (15×21) (encastré)', 'applique-16-f1521', 'dou'),
    mkOutlet('out-mal', 'Machine à laver (MAL)', 'appareil', 'f', 1200, 125, '16', 'apparent', 'f_20_27', 'fourni', 'Robinet machine à laver / L-V mâle 3/4" (20×27)', 'rob-mal-2027', 'mal'),
    mkOutlet('out-dol-c', 'Lavabo douche (EC)', 'appareil', 'c', 1200, 160, '16', 'cloison_creuse', 'flexible_38', 'fourni', 'Sortie de cloison creuse (Placo) à sertir Ø16 — M 3/8" (12×17)', 'sortie-cloison-16-m1217', 'dol'),
    mkOutlet('out-dol-f', 'Lavabo douche (EF)', 'appareil', 'f', 1200, 170, '16', 'cloison_creuse', 'flexible_38', 'fourni', 'Sortie de cloison creuse (Placo) à sertir Ø16 — M 3/8" (12×17)', 'sortie-cloison-16-m1217', 'dol'),

    // Caves & extérieur
    mkOutlet('out-she', 'Shell caves', 'appareil', 'f', 180, 660, '16', 'apparent', 'f_15_21', 'existant', 'Raccord multicouche à sertir mâle Ø16 — 1/2" (15×21)', 'rac-male-16-1521', 'she'),
    mkOutlet('out-ear', 'Robinet ext. AR', 'appareil', 'f', 180, 800, '16', 'exterieur', 'm_15_21', 'a_acheter', 'Coude applique mural à sertir F Ø16 — 1/2" (15×21) (encastré)', 'applique-16-f1521', 'ear', 'Robinet de puisage extérieur 1/2" (15×21) + nez 3/4"', 'rob-ext-1521'),
    mkOutlet('out-eav', 'Robinet ext. AV', 'appareil', 'f', 180, 880, '16', 'exterieur', 'm_15_21', 'a_acheter', 'Coude applique mural à sertir F Ø16 — 1/2" (15×21) (encastré)', 'applique-16-f1521', 'eav', 'Robinet de puisage extérieur 1/2" (15×21) + nez 3/4"', 'rob-ext-1521'),
  ];
}

export function createBaseData(): ProjectData {
  return {
    L: LG_RAW.map(([id, n, d]) => makeLine(id, n, d)),
    C: COL_RAW.map(([id, n, v, d, f]) => ({ id, n, v, d, f, q: 1 })),
    X: [],
    O: createDefaultOutlets(),
    ok: {},
    prefs: { ...DEFAULT_PREFS },
  };
}

export function createDefaultSchema(): SchemaElement[] {
  const els: SchemaElement[] = [
    P('f', 500, 820, 900, 820),
    P('f', 580, 820, 580, 940),
    T(570, 915, '{pom}', -90),
    T(590, 955, 'Pompes'),
    T(700, 865, 'Collecteur {#pom} voies'),
    P('c', 560, 780, 860, 780),
    P('f', 970, 520, 970, 750),
    P('f', 970, 520, 1070, 520),
    T(985, 510, '{cpt}'),
    T(1080, 525, 'Compteur'),
    T(1005, 720, 'Collecteur {#cpt} voies', -90),
    P('f', 970, 560, 760, 560),
    P('f', 970, 620, 690, 620),
    P('f', 970, 680, 620, 680),
    P('f', 970, 740, 520, 740),
    ...[520, 560, 620, 680, 740].map((y) => V(970, y, 'cpt')),
    ...[520, 620, 690, 760, 880].map((x) => V(x, 820, 'pom')),
    ...[605, 675, 745].map((x) => V(x, 780, 'chd')),
    V(470, 780),
    P('f', 620, 820, 620, 450, 420, 450),
    P('c', 605, 780, 605, 435, 420, 435),
    P('f', 420, 420, 420, 520),
    P('f', 420, 420, 370, 420),
    P('f', 420, 520, 370, 520),
    P('f', 420, 470, 370, 470),
    V(390, 470, 'cui'),
    T(230, 475, 'Attente EF {att}'),
    T(250, 405, 'Coll. cuisine {#cui} voies'),
    T(250, 425, 'Éviers {evi}'),
    T(285, 525, 'L-V {lv}'),
    T(595, 650, 'Rez cuisine {cuiF}', -90),
    P('f', 690, 820, 690, 320, 400, 320),
    P('c', 675, 780, 675, 335, 350, 335),
    P('f', 400, 260, 400, 350),
    P('f', 400, 260, 330, 260),
    P('f', 400, 350, 330, 350),
    V(380, 260),
    V(400, 260, 'rez'),
    V(380, 350),
    V(400, 350, 'rez'),
    T(285, 265, 'WC {wc}'),
    T(285, 355, 'LM {lm}'),
    T(390, 345, 'Coll. {#rez} voies', -90),
    T(668, 560, 'Rez n°1 {rezF}', -90),
    P('f', 760, 820, 760, 200),
    P('c', 745, 780, 745, 215),
    T(735, 500, '{etC}', -90),
    T(775, 500, '{etF}', -90),
    P('f', 600, 200, 1280, 200),
    P('c', 615, 215, 1295, 215),
    T(690, 190, '{etF}'),
    T(640, 240, '{etC}'),
    T(800, 245, 'Collecteur vannes {#evF} voies'),
    P('f', 600, 200, 600, 80),
    P('c', 615, 215, 615, 150),
    P('f', 600, 80, 660, 80),
    P('f', 600, 140, 660, 140),
    V(600, 200, 'evF'),
    V(600, 80, 'e1'),
    V(600, 140, 'e1'),
    V(670, 215, 'evC'),
    T(670, 85, 'WC {e1w}'),
    T(670, 145, 'LM {e1l}'),
    T(580, 190, '2° – Coll. {#e1} voies', -90),
    P('f', 900, 200, 900, 80),
    P('c', 915, 215, 915, 90, 950, 90),
    P('c', 915, 135, 950, 135),
    P('f', 900, 80, 950, 80),
    P('f', 900, 125, 950, 125),
    P('f', 900, 170, 950, 170),
    V(900, 200, 'evF'),
    V(900, 80, 'ba'),
    V(900, 125, 'ba'),
    V(900, 170, 'ba'),
    V(915, 215, 'evC'),
    T(880, 45, 'SDB'),
    T(960, 85, 'Bain {bai}'),
    T(960, 130, 'LM {bal}'),
    T(960, 175, 'WC {baw}'),
    T(885, 195, 'Coll. {#ba} voies', -90),
    P('f', 1150, 200, 1150, 80),
    P('c', 1180, 215, 1165, 90, 1200, 90),
    P('c', 1170, 160, 1200, 160),
    P('f', 1150, 80, 1200, 80),
    P('f', 1150, 125, 1200, 125),
    P('f', 1150, 170, 1200, 170),
    V(1150, 200, 'evF'),
    V(1150, 80, 'do'),
    V(1150, 125, 'do'),
    V(1150, 170, 'do'),
    V(1175, 215, 'evC'),
    T(1140, 45, 'SDB'),
    T(1210, 85, 'Douche {dou}'),
    T(1210, 130, 'MAL {mal}'),
    T(1210, 175, 'LM {dol}'),
    T(1135, 190, 'Coll. {#do} voies', -90),
    P('f', 250, 650, 250, 880),
    P('f', 180, 660, 250, 660),
    P('f', 180, 710, 250, 710),
    P('f', 180, 800, 250, 800),
    P('f', 180, 880, 250, 880),
    ...[660, 710, 800, 880].map((y) => V(250, y, 'cav')),
    P('f', 250, 740, 520, 740, 520, 820),
    P('c', 180, 685, 470, 685, 470, 780, 560, 780),
    T(80, 665, 'Shell caves {she}'),
    T(80, 715, 'Ch. E {che}'),
    T(80, 805, 'Ext. AR {ear}'),
    T(80, 885, 'Ext. AV {eav}'),
    T(360, 677, '{ecs}'),
    T(330, 730, 'Caves / ext. {cav}'),
    P('f', 60, 40, 110, 40),
    T(120, 45, 'Eau froide'),
    P('c', 60, 70, 110, 70),
    T(120, 75, 'Eau chaude'),
    V(85, 100),
    T(120, 105, 'Vanne'),
  ];

  return els.map((o) => {
    if (o.t === 'p') {
      const k = `${o.c}${o.p[0][0]},${o.p[0][1]},${o.p[o.p.length - 1][0]},${o.p[o.p.length - 1][1]}`;
      for (const r of LG_RAW) {
        if (r[3].split(' ').includes(k)) {
          return { ...o, l: r[0] };
        }
      }
    }
    return o;
  });
}

export function createDefaultProject(): ProjectState {
  return {
    D: createDefaultSchema(),
    S: createBaseData(),
  };
}

export function resolveLabelText(raw: string, data: ProjectData): string {
  return raw.replace(/\{([#@]?)([-\w]+)\}/g, (match, prefix: string, id: string) => {
    if (prefix === '#') {
      const c = data.C.find((x) => x.id === id);
      return c ? String(c.v) : match;
    }
    const l = data.L.find((x) => x.id === id);
    if (!l) return match;
    if (prefix === '@') return `Ø${l.d}`;
    return `Ø${l.d}${l.m ? ` (${l.m} m)` : ''}`;
  });
}

export function getLineWaterHint(line: WaterLine): 'froid' | 'chaud' | 'mixte' {
  const n = line.n.toLowerCase();
  if (n.includes('(+ chaud)')) return 'mixte';
  if (n.includes('chaud') || line.id === 'ecs' || line.id.endsWith('C')) return 'chaud';
  if (['bai', 'bal', 'dou', 'dol'].includes(line.id)) return 'mixte';
  return 'froid';
}

export function getLineZone(line: WaterLine): string {
  const id = line.id;
  if (['pom', 'cpt'].includes(id)) return 'Arrivées';
  if (['cav', 'ecs', 'che', 'she', 'ear', 'eav'].includes(id)) return 'Caves / Ext.';
  if (['cuiF', 'cuiC', 'evi', 'lv', 'att'].includes(id)) return 'Cuisine';
  if (['rezF', 'rezC', 'wc', 'lm'].includes(id)) return 'Rez n°1';
  if (['etF', 'etC'].includes(id)) return 'Colonne étage';
  if (['e1w', 'e1l'].includes(id)) return '2° étage';
  if (['bai', 'bal', 'baw'].includes(id)) return 'SDB Bain';
  if (['dou', 'mal', 'dol'].includes(id)) return 'SDB Douche';
  return 'Autre';
}

export interface CollectorComparison {
  ways: number;
  handDrawn: number;
  current: number;
  diff: number;
}

export function isLegendValve(v: ValveEl): boolean {
  return v.x >= 50 && v.x <= 120 && v.y >= 80 && v.y <= 125;
}

export interface AuditSummary {
  totalMeters: number;
  metersByDiameter: Record<Diameter, number>;
  linesTotal: number;
  linesWithMeters: number;
  totalFittings: number;
  collectorsCount: number;
  valvesOnSchema: number;
  valvesGrouped: number;
  valvesStandalone: number;
  outletsTotal: number;
  outletsConfigured: number;
  valveCountByCollector: Record<string, number>;
  collectorComparison: CollectorComparison[];
}

export function computeAuditSummary(state: ProjectState): AuditSummary {
  const metersByDiameter: Record<Diameter, number> = {
    '16': 0,
    '20': 0,
    '26': 0,
    '32': 0,
  };
  let totalMeters = 0;
  let linesWithMeters = 0;
  let totalFittings = 0;

  for (const l of state.S.L) {
    const m = Number(l.m) || 0;
    totalMeters += m;
    metersByDiameter[l.d] = (metersByDiameter[l.d] || 0) + m;
    if (m > 0) linesWithMeters += 1;
    totalFittings += (Number(l.ce) || 0) + (Number(l.cr) || 0) + (Number(l.te) || 0) + (Number(l.tr) || 0);
  }

  const currentByWays: Record<number, number> = {};
  const validCollectorIds = new Set<string>();
  let collectorsCount = 0;
  for (const c of state.S.C) {
    validCollectorIds.add(c.id);
    const q = Math.max(0, Number(c.q) || 0);
    collectorsCount += q;
    currentByWays[c.v] = (currentByWays[c.v] || 0) + q;
  }

  const allWays = Array.from(
    new Set([
      ...Object.keys(HAND_DRAWN_TALLY).map(Number),
      ...Object.keys(currentByWays).map(Number),
    ])
  ).sort((a, b) => a - b);

  const collectorComparison: CollectorComparison[] = allWays.map((ways) => {
    const handDrawn = HAND_DRAWN_TALLY[ways] || 0;
    const current = currentByWays[ways] || 0;
    return {
      ways,
      handDrawn,
      current,
      diff: current - handDrawn,
    };
  });

  // Classify valves excluding the legend sample valve
  const valveCountByCollector: Record<string, number> = {};
  let valvesOnSchema = 0;
  let valvesGrouped = 0;
  let valvesStandalone = 0;

  for (const o of state.D) {
    if (o.t !== 'v' || isLegendValve(o)) continue;
    valvesOnSchema += 1;
    if (o.c && validCollectorIds.has(o.c)) {
      valvesGrouped += 1;
      valveCountByCollector[o.c] = (valveCountByCollector[o.c] || 0) + 1;
    } else {
      valvesStandalone += 1;
    }
  }

  const outlets = state.S.O || [];
  const outletsTotal = outlets.length;
  const outletsConfigured = outlets.filter((o) => Boolean(o.configured)).length;

  return {
    totalMeters: Math.round(totalMeters * 100) / 100,
    metersByDiameter,
    linesTotal: state.S.L.length,
    linesWithMeters,
    totalFittings,
    collectorsCount,
    valvesOnSchema,
    valvesGrouped,
    valvesStandalone,
    outletsTotal,
    outletsConfigured,
    valveCountByCollector,
    collectorComparison,
  };
}

export const STORAGE_KEY_PROJECT = 'plombplan_project_v3';
export const STORAGE_KEY_LEGACY_V2 = 'schemaEau2';
export const STORAGE_KEY_CATALOG = 'plombplan_catalog_v1';

function attachDefaultValvesIfUnlinked(state: ProjectState): ProjectState {
  const hasAnyGrouped = state.D.some((o) => o.t === 'v' && Boolean(o.c));
  if (hasAnyGrouped) return state;

  const defaultsByPos = new Map<string, string>();
  createDefaultSchema().forEach((el) => {
    if (el.t === 'v' && el.c) {
      defaultsByPos.set(`${el.x},${el.y}`, el.c);
    }
  });
  const validColIds = new Set(state.S.C.map((c) => c.id));
  let changed = false;
  const nextD = state.D.map((el) => {
    if (el.t === 'v' && !isLegendValve(el)) {
      const colId = defaultsByPos.get(`${el.x},${el.y}`);
      if (colId && validColIds.has(colId)) {
        changed = true;
        return { ...el, c: colId };
      }
    }
    return el;
  });
  return changed ? { ...state, D: nextD } : state;
}

export function loadProject(): ProjectState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PROJECT);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ProjectState>;
      if (Array.isArray(parsed.D) && parsed.S && Array.isArray(parsed.S.L)) {
        return attachDefaultValvesIfUnlinked({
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
        });
      }
    }
    // Seamlessly migrate v2 localStorage if present
    const legacyRaw = localStorage.getItem(STORAGE_KEY_LEGACY_V2);
    if (legacyRaw) {
      const parsed = JSON.parse(legacyRaw) as Partial<ProjectState>;
      if (Array.isArray(parsed.D) && parsed.S && Array.isArray(parsed.S.L)) {
        return attachDefaultValvesIfUnlinked({
          D: parsed.D,
          S: {
            L: parsed.S.L,
            C: Array.isArray(parsed.S.C) ? parsed.S.C : createBaseData().C,
            X: Array.isArray(parsed.S.X) ? parsed.S.X : [],
            O: createDefaultOutlets(),
            ok: parsed.S.ok || {},
            prefs: { ...DEFAULT_PREFS },
          },
        });
      }
    }
  } catch {
    // ignore storage errors
  }
  return createDefaultProject();
}

export function saveProject(state: ProjectState): void {
  try {
    localStorage.setItem(STORAGE_KEY_PROJECT, JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
}
