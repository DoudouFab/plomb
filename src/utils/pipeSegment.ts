import { isLegendValve } from '../data/defaultSchema';
import {
  Collector,
  SchemaElement,
  ValveEl,
  WaterType,
} from '../types/plumbing';

interface Pt {
  x: number;
  y: number;
}

interface SubSeg {
  a: Pt;
  b: Pt;
  aKey: string;
  bKey: string;
  pipeIdx: number;
  lineId?: string;
  water: WaterType;
}

export interface DetectedSegment {
  water: WaterType;
  segments: { a: Pt; b: Pt }[];
  endpoints: {
    pt: Pt;
    kind: 'valve' | 'end';
    label: string;
    collectorId?: string;
  }[];
  /** Primary linked lineId from the clicked pipe or dominant segment */
  lineId?: string;
  /** All pipe indices participating in this tronçon */
  pipeIndices: number[];
  /** Unique signature for fallback creation if pipe has no lineId */
  signature: string;
  /** Visual length in SVG units (useful for display ordering) */
  svgLength: number;
}

const TOL = 8;

function distPtToPt(p: Pt, q: Pt): number {
  return Math.hypot(p.x - q.x, p.y - q.y);
}

function projectPtToSeg(
  p: Pt,
  a: Pt,
  b: Pt
): { proj: Pt; dist: number; t: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) {
    return { proj: { x: a.x, y: a.y }, dist: distPtToPt(p, a), t: 0 };
  }
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const proj = { x: a.x + t * dx, y: a.y + t * dy };
  return { proj, dist: distPtToPt(p, proj), t };
}

function makeNodeKey(p: Pt): string {
  // Snap to 5px grid so nearly-touching orthogonal endpoints share the exact node
  return `${Math.round(p.x / 5) * 5},${Math.round(p.y / 5) * 5}`;
}

function isLegendPipe(el: Extract<SchemaElement, { t: 'p' }>): boolean {
  return el.p.length > 0 && el.p.every(([x, y]) => x < 160 && y < 110);
}

/**
 * Splits every pipe of a given water type at any valve sitting on it,
 * then finds the complete connected tronçon containing (clickX, clickY),
 * stopping at valves or line start/end points.
 */
export function detectPipeSegment(
  elements: SchemaElement[],
  collectors: Collector[],
  clickPt: Pt,
  preferredPipeIdx?: number,
  waterFilter: 'all' | WaterType = 'all'
): DetectedSegment | null {
  const collectorById = new Map<string, Collector>();
  collectors.forEach((c) => collectorById.set(c.id, c));

  // Collect all real (non-legend) valves
  const valves: ValveEl[] = [];
  for (const el of elements) {
    if (el.t === 'v' && !isLegendValve(el)) valves.push(el);
  }

  // First find which water color the user clicked on
  let targetWater: WaterType | null = null;
  if (preferredPipeIdx !== undefined) {
    const pEl = elements[preferredPipeIdx];
    if (
      pEl &&
      pEl.t === 'p' &&
      !isLegendPipe(pEl) &&
      (waterFilter === 'all' || pEl.c === waterFilter)
    ) {
      targetWater = pEl.c;
    }
  }
  if (!targetWater) {
    let bestDist = Infinity;
    for (const el of elements) {
      if (el.t !== 'p' || isLegendPipe(el)) continue;
      if (waterFilter !== 'all' && el.c !== waterFilter) continue;
      for (let k = 0; k < el.p.length - 1; k++) {
        const a = { x: el.p[k][0], y: el.p[k][1] };
        const b = { x: el.p[k + 1][0], y: el.p[k + 1][1] };
        const { dist } = projectPtToSeg(clickPt, a, b);
        if (dist < bestDist) {
          bestDist = dist;
          targetWater = el.c;
        }
      }
    }
    if (bestDist > 22) return null;
  }
  if (!targetWater) return null;

  // Build map of valve nodes
  const valveAtNode = new Map<string, ValveEl>();
  for (const v of valves) {
    valveAtNode.set(makeNodeKey(v), v);
  }

  // Build split sub-segments for all pipes of targetWater
  const subSegs: SubSeg[] = [];
  elements.forEach((el, pipeIdx) => {
    if (el.t !== 'p' || el.c !== targetWater || isLegendPipe(el)) return;
    for (let k = 0; k < el.p.length - 1; k++) {
      const a = { x: el.p[k][0], y: el.p[k][1] };
      const b = { x: el.p[k + 1][0], y: el.p[k + 1][1] };
      if (distPtToPt(a, b) < 1) continue;

      // Find all valves strictly along or near this segment
      const splits: { t: number; pt: Pt; v: ValveEl }[] = [];
      for (const v of valves) {
        const res = projectPtToSeg({ x: v.x, y: v.y }, a, b);
        if (res.dist <= TOL) {
          splits.push({ t: res.t, pt: { x: Math.round(res.proj.x / 5) * 5, y: Math.round(res.proj.y / 5) * 5 }, v });
        }
      }
      splits.sort((s1, s2) => s1.t - s2.t);

      // Deduplicate split points very close to each other
      const orderedPts: Pt[] = [a];
      for (const sp of splits) {
        const last = orderedPts[orderedPts.length - 1];
        if (distPtToPt(last, sp.pt) > 2) {
          orderedPts.push(sp.pt);
        }
        valveAtNode.set(makeNodeKey(sp.pt), sp.v);
      }
      if (distPtToPt(orderedPts[orderedPts.length - 1], b) > 2) {
        orderedPts.push(b);
      } else {
        // Ensure exact endpoint retains valve tag if close to b
        const lastKey = makeNodeKey(orderedPts[orderedPts.length - 1]);
        const bKey = makeNodeKey(b);
        if (valveAtNode.has(lastKey) && !valveAtNode.has(bKey)) {
          valveAtNode.set(bKey, valveAtNode.get(lastKey)!);
        }
      }

      for (let m = 0; m < orderedPts.length - 1; m++) {
        const sa = orderedPts[m];
        const sb = orderedPts[m + 1];
        if (distPtToPt(sa, sb) < 1) continue;
        subSegs.push({
          a: sa,
          b: sb,
          aKey: makeNodeKey(sa),
          bKey: makeNodeKey(sb),
          pipeIdx,
          lineId: el.l,
          water: el.c,
        });
      }
    }
  });

  if (subSegs.length === 0) return null;

  // Locate closest sub-segment to the user's click
  let startIdx = -1;
  let bestClickDist = Infinity;
  subSegs.forEach((seg, idx) => {
    // Give slight preference to the explicitly clicked pipe element
    const bonus = preferredPipeIdx !== undefined && seg.pipeIdx === preferredPipeIdx ? -4 : 0;
    const { dist } = projectPtToSeg(clickPt, seg.a, seg.b);
    if (dist + bonus < bestClickDist) {
      bestClickDist = dist + bonus;
      startIdx = idx;
    }
  });

  if (startIdx < 0) return null;

  // Build adjacency map from nodeKey -> subSeg indices
  const adj = new Map<string, number[]>();
  const addAdj = (key: string, idx: number) => {
    const arr = adj.get(key);
    if (arr) arr.push(idx);
    else adj.set(key, [idx]);
  };
  subSegs.forEach((seg, idx) => {
    addAdj(seg.aKey, idx);
    addAdj(seg.bKey, idx);
  });

  // Check if a node sits near any valve
  const findValveNearNode = (key: string): ValveEl | undefined => {
    if (valveAtNode.has(key)) return valveAtNode.get(key);
    const [nx, ny] = key.split(',').map(Number);
    for (const v of valves) {
      if (Math.hypot(v.x - nx, v.y - ny) <= TOL) return v;
    }
    return undefined;
  };

  // BFS starting from startIdx, never crossing a valve node
  const visited = new Set<number>([startIdx]);
  const queue: number[] = [startIdx];

  while (queue.length > 0) {
    const curIdx = queue.shift()!;
    const cur = subSegs[curIdx];
    const nodeKeys = [cur.aKey, cur.bKey];
    for (const key of nodeKeys) {
      // Stop expansion at any valve barrier!
      if (findValveNearNode(key)) continue;
      const neighbors = adj.get(key) || [];
      for (const nIdx of neighbors) {
        if (!visited.has(nIdx)) {
          visited.add(nIdx);
          queue.push(nIdx);
        }
      }
    }
  }

  const collected = Array.from(visited).map((i) => subSegs[i]);

  // Determine boundary endpoints (nodes touched by a valve OR degree === 1 within the collected run)
  const localCount = new Map<string, { count: number; pt: Pt }>();
  for (const s of collected) {
    const ea = localCount.get(s.aKey);
    if (ea) ea.count += 1;
    else localCount.set(s.aKey, { count: 1, pt: s.a });
    const eb = localCount.get(s.bKey);
    if (eb) eb.count += 1;
    else localCount.set(s.bKey, { count: 1, pt: s.b });
  }

  const endpoints: DetectedSegment['endpoints'] = [];
  localCount.forEach(({ count, pt }, key) => {
    const v = findValveNearNode(key);
    if (v) {
      const col = v.c ? collectorById.get(v.c) : undefined;
      endpoints.push({
        pt,
        kind: 'valve',
        label: col ? `Collecteur ${col.n}` : 'Vanne d’arrêt',
        collectorId: col?.id,
      });
    } else if (count === 1) {
      endpoints.push({
        pt,
        kind: 'end',
        label: 'Début / fin de ligne',
      });
    }
  });

  // Deduplicate endpoint list by keeping the two farthest if more than 2
  let displayEndpoints = endpoints;
  if (displayEndpoints.length > 2) {
    displayEndpoints.sort((e1, e2) => {
      if (e1.kind !== e2.kind) return e1.kind === 'valve' ? -1 : 1;
      return e1.pt.x - e2.pt.x;
    });
  }

  // Pick the most appropriate linked lineId (prefer the clicked segment's lineId)
  const startLineId = subSegs[startIdx].lineId;
  let lineId = startLineId;
  if (!lineId) {
    const fallback = collected.find((s) => s.lineId);
    lineId = fallback?.lineId;
  }

  const pipeIndices = Array.from(new Set(collected.map((s) => s.pipeIdx)));
  const svgLength = Math.round(
    collected.reduce((sum, s) => sum + distPtToPt(s.a, s.b), 0)
  );
  const sigPts = collected
    .map((s) => `${s.aKey}-${s.bKey}`)
    .sort()
    .join('|');

  return {
    water: targetWater,
    segments: collected.map((s) => ({ a: s.a, b: s.b })),
    endpoints: displayEndpoints,
    lineId,
    pipeIndices,
    signature: `${targetWater}:${sigPts}`,
    svgLength,
  };
}
