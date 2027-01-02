import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  ClipboardList,
  Copy,
  Grid3X3,
  ImageDown,
  Layers,
  Link2,
  Minus,
  MousePointer2,
  MoveHorizontal,
  MoveVertical,
  PanelRightClose,
  PanelRightOpen,
  Plug,
  Plus,
  Printer,
  Redo2,
  RotateCcw,
  RotateCw,
  Ruler,
  Trash2,
  Type,
  Undo2,
  Unlink,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  AuditSummary,
  getLineZone,
  isLegendValve,
  makeLine,
  resolveLabelText,
} from '../data/defaultSchema';
import {
  CatalogItem,
  Collector,
  DIAMETERS,
  Diameter,
  MOUNTING_LABELS,
  OutletPoint,
  PRESENT_FITTING_LABELS,
  PRESENT_STATUS_LABELS,
  ProjectState,
  SchemaElement,
  SelectionRef,
  ToolMode,
  ValveEl,
  WaterLine,
  WaterType,
} from '../types/plumbing';
import { exportSvgToPng } from '../utils/export';
import { DetectedSegment, detectPipeSegment } from '../utils/pipeSegment';
import { OutletModal } from './OutletModal';
import { SegmentModal } from './SegmentModal';

interface SchemaEditorProps {
  state: ProjectState;
  audit: AuditSummary;
  catalog: CatalogItem[];
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onCommit: (next: ProjectState, pushHistory?: boolean) => void;
  onJumpToLine: (lineId: string) => void;
  onOpenReference: () => void;
  onRestoreDefault: () => void;
  focusLineId: string | null;
  onClearFocusLine: () => void;
  schemaSpacingX?: number;
  schemaSpacingY?: number;
  schemaSpacingLinked?: boolean;
  onChangeSchemaSpacing?: (nextX: number, nextY: number, linked?: boolean) => void;
}

const COLD_COLOR = '#174A86';
const HOT_COLOR = '#C83228';
const SELECT_COLOR = '#D97706';

export const SchemaEditor: React.FC<SchemaEditorProps> = ({
  state,
  audit,
  catalog,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onCommit,
  onJumpToLine,
  onOpenReference,
  onRestoreDefault,
  focusLineId,
  onClearFocusLine,
  schemaSpacingX = 1,
  schemaSpacingY = 1,
  schemaSpacingLinked = true,
  onChangeSchemaSpacing,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [mode, setMode] = useState<ToolMode>('seg');
  const [sel, setSel] = useState<SelectionRef[]>([]);
  const [showGrid, setShowGrid] = useState(true);
  const [showGroups, setShowGroups] = useState(true);
  const [showInspector, setShowInspector] = useState(
    () => (typeof window !== 'undefined' ? window.innerWidth >= 1024 : true)
  );
  const [targetColId, setTargetColId] = useState<string>('');
  const [circuitFilter, setCircuitFilter] = useState<'all' | 'f' | 'c'>('all');
  const [highlightUnmeasured, setHighlightUnmeasured] = useState(false);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [hoverOutletId, setHoverOutletId] = useState<string | null>(null);
  const [activeOutlet, setActiveOutlet] = useState<OutletPoint | null>(null);
  const [hoverSegment, setHoverSegment] = useState<DetectedSegment | null>(null);
  const [activeSegment, setActiveSegment] = useState<DetectedSegment | null>(null);
  const [overrideLineId, setOverrideLineId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [drawPipe, setDrawPipe] = useState<{
    c: 'f' | 'c';
    p: [number, number][];
  } | null>(null);
  const [box, setBox] = useState<[number, number, number, number] | null>(null);
  const [draftD, setDraftD] = useState<SchemaElement[] | null>(null);
  const dragRef = useRef<{
    at: [number, number];
    base: ProjectState;
    sel: SelectionRef[];
    moved: boolean;
  } | null>(null);

  // Jump from LinesView -> highlight corresponding pipe(s)
  useEffect(() => {
    if (!focusLineId) return;
    const matches: SelectionRef[] = [];
    state.D.forEach((el, i) => {
      if (el.t === 'p' && el.l === focusLineId) {
        matches.push({ i });
      }
    });
    if (matches.length > 0) {
      setMode('sel');
      setSel(matches);
      setShowInspector(true);
    }
    onClearFocusLine();
  }, [focusLineId, state.D, onClearFocusLine]);

  const activeElements = draftD ?? state.D;
  const lineById = useMemo(() => {
    const map = new Map<string, WaterLine>();
    state.S.L.forEach((l) => map.set(l.id, l));
    return map;
  }, [state.S.L]);

  const isSelected = (i: number) => sel.some((s) => s.i === i);

  const toSvgCoords = (e: React.PointerEvent<SVGSVGElement>): [number, number] => {
    const svg = svgRef.current;
    if (!svg) return [0, 0];
    const ctm = svg.getScreenCTM();
    if (!ctm) return [0, 0];
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    return [Math.round(pt.x / 5) * 5, Math.round(pt.y / 5) * 5];
  };

  const finishDraw = () => {
    if (!drawPipe) return;
    const pts = drawPipe.p.filter(
      (q, i, arr) => i === 0 || q[0] !== arr[i - 1][0] || q[1] !== arr[i - 1][1]
    );
    if (pts.length > 1) {
      const id = 'n' + Date.now();
      const newLine = makeLine(
        id,
        `Nouvelle ligne (${drawPipe.c === 'c' ? 'chaud' : 'froid'})`,
        '16'
      );
      const next: ProjectState = {
        D: [...state.D, { t: 'p', c: drawPipe.c, p: pts, l: id }],
        S: {
          ...state.S,
          L: [...state.S.L, newLine],
        },
      };
      onCommit(next, true);
      setSel([{ i: next.D.length - 1 }]);
      setShowInspector(true);
    }
    setDrawPipe(null);
  };

  const openSegmentModal = (seg: DetectedSegment) => {
    setHoverSegment(null);
    setActiveSegment(seg);
    setOverrideLineId(seg.lineId || null);
  };

  const outlets = useMemo(() => state.S.O || [], [state.S.O]);

  const handleModeChange = (m: ToolMode) => {
    if (drawPipe) finishDraw();
    setMode(m);
    setHoverSegment(null);
    setHoverOutletId(null);
    if (m !== 'sel') setSel([]);
  };

  const handleSaveOutlet = (next: OutletPoint) => {
    const existing = outlets.some((o) => o.id === next.id);
    const nextOutlets = existing
      ? outlets.map((o) => (o.id === next.id ? next : o))
      : [...outlets, next];
    onCommit({ ...state, S: { ...state.S, O: nextOutlets } }, true);
    setActiveOutlet(null);
  };

  const handleDeleteOutlet = (id: string) => {
    const nextOutlets = outlets.filter((o) => o.id !== id);
    onCommit({ ...state, S: { ...state.S, O: nextOutlets } }, true);
    setActiveOutlet(null);
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const [x, y] = toSvgCoords(e);
    const target = e.target as Element | null;
    const outletNode = target?.closest('[data-outlet]') as Element | null;

    if (mode === 'o') {
      const fresh: OutletPoint = {
        id: 'out-' + Date.now(),
        name: 'Nouvel appareil',
        kind: 'appareil',
        water: circuitFilter === 'c' ? 'c' : 'f',
        x,
        y,
        diameter: '16',
        mounting: 'apparent',
        presentType: 'm_15_21',
        presentStatus: 'fourni',
        presentQty: 1,
        adapterStatus: 'a_acheter',
        adapterLabel: 'Raccord multicouche à sertir écrou tournant Ø16 — 1/2" (15×21)',
        adapterQty: 1,
        adapterCatalogId: 'rac-ecrou-16-1521',
        configured: false,
      };
      setActiveOutlet(fresh);
      return;
    }

    if (mode === 'seg') {
      if (outletNode) {
        const id = outletNode.getAttribute('data-outlet');
        const found = outlets.find((o) => o.id === id);
        if (found) {
          setHoverSegment(null);
          setActiveOutlet(found);
          return;
        }
      }
      const node = target?.closest('[data-i]') as Element | null;
      const clickedIdx = node ? Number(node.getAttribute('data-i')) : undefined;
      const preferredPipeIdx =
        clickedIdx !== undefined && state.D[clickedIdx]?.t === 'p' ? clickedIdx : undefined;
      const seg = detectPipeSegment(
        state.D,
        state.S.C,
        { x, y },
        preferredPipeIdx,
        circuitFilter
      );
      if (seg) {
        openSegmentModal(seg);
      }
      return;
    }

    if (mode === 'v') {
      onCommit({ ...state, D: [...state.D, { t: 'v', x, y }] }, true);
      return;
    }

    if (mode === 't') {
      const nextD = [...state.D, { t: 't' as const, x, y, s: 'Nouveau texte', r: 0 }];
      onCommit({ ...state, D: nextD }, true);
      setSel([{ i: nextD.length - 1 }]);
      setMode('sel');
      setShowInspector(true);
      return;
    }

    if (mode === 'f' || mode === 'c') {
      if (!drawPipe) {
        setDrawPipe({ c: mode, p: [[x, y]] });
      } else {
        const last = drawPipe.p[drawPipe.p.length - 1];
        const nextPt: [number, number] =
          Math.abs(x - last[0]) > Math.abs(y - last[1]) ? [x, last[1]] : [last[0], y];
        setDrawPipe({ c: drawPipe.c, p: [...drawPipe.p, nextPt] });
      }
      return;
    }

    // Select / Drag mode
    const node = target?.closest('[data-i]') as Element | null;
    if (node) {
      const i = Number(node.getAttribute('data-i'));
      const jAttr = node.getAttribute('data-j');
      let nextSel = sel;
      if (jAttr !== null) {
        nextSel = [{ i, j: Number(jAttr) }];
        setSel(nextSel);
      } else if (e.shiftKey) {
        if (isSelected(i)) {
          nextSel = sel.filter((s) => s.i !== i);
        } else {
          nextSel = [...sel, { i }];
        }
        setSel(nextSel);
      } else if (!isSelected(i)) {
        nextSel = [{ i }];
        setSel(nextSel);
      }
      dragRef.current = {
        at: [x, y],
        base: state,
        sel: nextSel,
        moved: false,
      };
      (e.currentTarget as SVGSVGElement).setPointerCapture(e.pointerId);
      setDraftD(state.D);
    } else {
      setSel([]);
      setBox([x, y, x, y]);
      (e.currentTarget as SVGSVGElement).setPointerCapture(e.pointerId);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const [x, y] = toSvgCoords(e);
    if (box) {
      setBox([box[0], box[1], x, y]);
      return;
    }
    if (mode === 'seg') {
      if (activeSegment || activeOutlet) return;
      const target = e.target as Element | null;
      const outletNode = target?.closest('[data-outlet]') as Element | null;
      if (outletNode) {
        const id = outletNode.getAttribute('data-outlet');
        if (id !== hoverOutletId) setHoverOutletId(id);
        if (hoverSegment) setHoverSegment(null);
        if (hoverIdx !== null) setHoverIdx(null);
        return;
      }
      if (hoverOutletId !== null) setHoverOutletId(null);
      const node = target?.closest('[data-i]') as Element | null;
      const hoveredElIdx = node ? Number(node.getAttribute('data-i')) : undefined;
      const preferredPipeIdx =
        hoveredElIdx !== undefined && state.D[hoveredElIdx]?.t === 'p'
          ? hoveredElIdx
          : undefined;
      const nextSeg = detectPipeSegment(
        state.D,
        state.S.C,
        { x, y },
        preferredPipeIdx,
        circuitFilter
      );
      if (nextSeg?.signature !== hoverSegment?.signature) {
        setHoverSegment(nextSeg);
      }
      if (hoverIdx !== null) setHoverIdx(null);
      return;
    }
    const drag = dragRef.current;
    if (!drag) {
      const target = e.target as Element | null;
      const node = target?.closest('[data-i]') as Element | null;
      const nextHover = node ? Number(node.getAttribute('data-i')) : null;
      if (nextHover !== hoverIdx) setHoverIdx(nextHover);
      return;
    }
    const dx = x - drag.at[0];
    const dy = y - drag.at[1];
    if (dx === 0 && dy === 0 && !drag.moved) return;
    drag.moved = true;

    const nextD = drag.base.D.map((el) => {
      if (el.t === 'p') return { ...el, p: el.p.map((pt) => [pt[0], pt[1]] as [number, number]) };
      return { ...el };
    });

    drag.sel.forEach((ref) => {
      const o = nextD[ref.i];
      if (!o) return;
      if (o.t === 'p') {
        o.p.forEach((pt, k) => {
          if (ref.j === undefined || ref.j === k) {
            pt[0] += dx;
            pt[1] += dy;
          }
        });
      } else {
        o.x += dx;
        o.y += dy;
      }
    });
    setDraftD(nextD);
  };

  const handlePointerUp = () => {
    if (box) {
      const [a, b, c, d] = box;
      const minX = Math.min(a, c);
      const maxX = Math.max(a, c);
      const minY = Math.min(b, d);
      const maxY = Math.max(b, d);
      const inside = (px: number, py: number) =>
        px >= minX && px <= maxX && py >= minY && py <= maxY;
      const nextSel: SelectionRef[] = [];
      state.D.forEach((o, i) => {
        if (o.t === 'p') {
          o.p.forEach((pt, j) => {
            if (inside(pt[0], pt[1])) nextSel.push({ i, j });
          });
        } else if (inside(o.x, o.y)) {
          nextSel.push({ i });
        }
      });
      setSel(nextSel);
      setBox(null);
      return;
    }

    const drag = dragRef.current;
    if (drag) {
      if (drag.moved && draftD) {
        onCommit({ ...state, D: draftD }, true);
      }
      setDraftD(null);
      dragRef.current = null;
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (drawPipe) {
      finishDraw();
      return;
    }
    const target = e.target as Element | null;
    const node = target?.closest('[data-i]') as Element | null;
    if (!node) return;
    const i = Number(node.getAttribute('data-i'));
    const el = state.D[i];
    if (mode === 'sel' && el && el.t === 'p') {
      const svg = svgRef.current;
      const ctm = svg?.getScreenCTM();
      const pt = ctm
        ? new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse())
        : { x: el.p[0][0], y: el.p[0][1] };
      const seg = detectPipeSegment(
        state.D,
        state.S.C,
        { x: pt.x, y: pt.y },
        i,
        circuitFilter
      );
      if (seg) {
        openSegmentModal(seg);
      } else if (el.l) {
        onJumpToLine(el.l);
      }
    }
  };

  const handleRotateSelected = () => {
    if (sel.length === 0) return;
    const ids = new Set(sel.map((s) => s.i));
    const nextD = state.D.map((o, i) => {
      if (ids.has(i) && o.t === 't') {
        const nextR = o.r === 0 ? -90 : o.r === -90 ? 90 : 0;
        return { ...o, r: nextR };
      }
      return o;
    });
    onCommit({ ...state, D: nextD }, true);
  };

  const handleDuplicateSelected = () => {
    if (sel.length === 0) return;
    const ids = Array.from(new Set(sel.map((s) => s.i)));
    const copies: SchemaElement[] = ids
      .map((i) => state.D[i])
      .filter(Boolean)
      .map((el) => {
        if (el.t === 'p') {
          return {
            ...el,
            p: el.p.map(([x, y]) => [x + 20, y + 20] as [number, number]),
          };
        }
        return { ...el, x: el.x + 20, y: el.y + 20 };
      });
    const startIdx = state.D.length;
    const nextD = [...state.D, ...copies];
    onCommit({ ...state, D: nextD }, true);
    setSel(copies.map((_, idx) => ({ i: startIdx + idx })));
  };

  const handleDeleteSelected = () => {
    if (sel.length === 0) return;
    const ids = new Set(sel.map((s) => s.i));
    const nextD = state.D.filter((_, i) => !ids.has(i));
    setSel([]);
    onCommit({ ...state, D: nextD }, true);
  };

  const nudgeSelected = (dx: number, dy: number) => {
    if (sel.length === 0) return;
    const nextD = state.D.map((el) =>
      el.t === 'p' ? { ...el, p: el.p.map(([x, y]) => [x, y] as [number, number]) } : { ...el }
    );
    sel.forEach((ref) => {
      const o = nextD[ref.i];
      if (!o) return;
      if (o.t === 'p') {
        o.p.forEach((pt, k) => {
          if (ref.j === undefined || ref.j === k) {
            pt[0] += dx;
            pt[1] += dy;
          }
        });
      } else {
        o.x += dx;
        o.y += dy;
      }
    });
    onCommit({ ...state, D: nextD }, true);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (activeSegment || activeOutlet) return;
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.key === 'Enter' && drawPipe) {
      finishDraw();
    } else if (e.key === 'Escape') {
      setDrawPipe(null);
      setHoverSegment(null);
      setHoverOutletId(null);
      setSel([]);
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      if (sel.length > 0) {
        e.preventDefault();
        handleDeleteSelected();
      }
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) onRedo();
      else onUndo();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      onRedo();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
      if (sel.length > 0) {
        e.preventDefault();
        handleDuplicateSelected();
      }
    } else if (sel.length > 0) {
      const step = e.shiftKey ? 20 : 5;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        nudgeSelected(-step, 0);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        nudgeSelected(step, 0);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        nudgeSelected(0, -step);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        nudgeSelected(0, step);
      }
    }
  };

  const sortedElements = useMemo(() => {
    const order = { p: 0, v: 1, t: 2 };
    return activeElements
      .map((o, i) => ({ o, i }))
      .sort((a, b) => order[a.o.t] - order[b.o.t]);
  }, [activeElements]);

  const singleSelectedIdx = sel.length >= 1 ? sel[0].i : null;
  const singleEl = singleSelectedIdx !== null ? state.D[singleSelectedIdx] : null;
  const linkedLine =
    singleEl && singleEl.t === 'p' && singleEl.l
      ? lineById.get(singleEl.l)
      : undefined;

  const collectorById = useMemo(() => {
    const map = new Map<string, Collector>();
    state.S.C.forEach((c) => map.set(c.id, c));
    return map;
  }, [state.S.C]);

  const selectedValveIndices = useMemo(() => {
    const uniq = Array.from(new Set(sel.map((s) => s.i)));
    return uniq.filter((idx) => {
      const el = state.D[idx];
      return el && el.t === 'v' && !isLegendValve(el);
    });
  }, [sel, state.D]);

  const assignSelectedValvesToCollector = (collectorId: string | undefined) => {
    if (selectedValveIndices.length === 0) return;
    const idSet = new Set(selectedValveIndices);
    const nextD = state.D.map((el, i) => {
      if (!idSet.has(i) || el.t !== 'v') return el;
      if (!collectorId) {
        const copy: ValveEl = { t: 'v', x: el.x, y: el.y };
        return copy;
      }
      return { ...el, c: collectorId };
    });
    onCommit({ ...state, D: nextD }, true);
  };

  const createCollectorFromSelectedValves = () => {
    if (selectedValveIndices.length === 0) return;
    const newId = 'col' + Date.now();
    const ways = Math.max(2, selectedValveIndices.length);
    const newCollector: Collector = {
      id: newId,
      n: `Collecteur ${ways} voies`,
      v: ways,
      d: ways >= 4 ? '26' : '20',
      f: 'froid',
      q: 1,
    };
    const idSet = new Set(selectedValveIndices);
    const nextD = state.D.map((el, i) =>
      idSet.has(i) && el.t === 'v' ? { ...el, c: newId } : el
    );
    onCommit(
      {
        D: nextD,
        S: { ...state.S, C: [...state.S.C, newCollector] },
      },
      true
    );
    setTargetColId(newId);
  };

  const selectCollectorValves = (collectorId: string) => {
    const matches: SelectionRef[] = [];
    state.D.forEach((el, i) => {
      if (el.t === 'v' && el.c === collectorId && !isLegendValve(el)) {
        matches.push({ i });
      }
    });
    if (matches.length > 0) {
      setMode('sel');
      setSel(matches);
      setShowInspector(true);
    }
  };

  const collectorGroupBoxes = useMemo(() => {
    const groups = new Map<
      string,
      { collector: Collector; xs: number[]; ys: number[]; count: number }
    >();
    activeElements.forEach((el) => {
      if (el.t !== 'v' || !el.c || isLegendValve(el)) return;
      const col = collectorById.get(el.c);
      if (!col) return;
      const existing = groups.get(el.c);
      if (existing) {
        existing.xs.push(el.x);
        existing.ys.push(el.y);
        existing.count += 1;
      } else {
        groups.set(el.c, { collector: col, xs: [el.x], ys: [el.y], count: 1 });
      }
    });
    return Array.from(groups.values()).map((g) => {
      const minX = Math.min(...g.xs) - 18;
      const maxX = Math.max(...g.xs) + 18;
      const minY = Math.min(...g.ys) - 18;
      const maxY = Math.max(...g.ys) + 18;
      const overflow = g.count > g.collector.v;
      return {
        ...g,
        x: minX,
        y: minY,
        width: maxX - minX,
        height: maxY - minY,
        overflow,
      };
    });
  }, [activeElements, collectorById]);

  const hoverOutlet = hoverOutletId ? outlets.find((o) => o.id === hoverOutletId) || null : null;
  const hoverEl = hoverIdx !== null ? activeElements[hoverIdx] : null;
  const hoverText = useMemo(() => {
    if (hoverOutlet) {
      const kindLbl = hoverOutlet.kind === 'alimentation' ? 'Entrée' : 'Appareil';
      const status = PRESENT_STATUS_LABELS[hoverOutlet.presentStatus].toLowerCase();
      return `${kindLbl} : ${hoverOutlet.name} · ${MOUNTING_LABELS[hoverOutlet.mounting]} · ${PRESENT_FITTING_LABELS[hoverOutlet.presentType]} (${status}) → ${hoverOutlet.adapterStatus === 'a_acheter' ? hoverOutlet.adapterLabel : hoverOutlet.adapterStatus === 'fourni' ? 'raccord fourni' : 'aucun raccord'}`;
    }
    if (mode === 'seg' && hoverSegment) {
      const ep0 = hoverSegment.endpoints[0]?.label || 'Départ';
      const ep1 = hoverSegment.endpoints[1]?.label || 'Fin de ligne';
      const line = hoverSegment.lineId ? lineById.get(hoverSegment.lineId) : undefined;
      return line
        ? `Tronçon (${ep0} ↔ ${ep1}) · ${line.n} · Ø${line.d} · ${line.m} m — cliquez pour saisir les pièces`
        : `Tronçon (${ep0} ↔ ${ep1}) — cliquez pour créer la ligne et saisir les pièces`;
    }
    if (!hoverEl) return null;
    if (hoverEl.t === 'p') {
      const line = hoverEl.l ? lineById.get(hoverEl.l) : undefined;
      if (line) {
        return `${getLineZone(line)} · ${line.n} · Ø${line.d} · ${line.m} m (double-clic pour saisir les pièces)`;
      }
      return hoverEl.c === 'c' ? 'Tuyau eau chaude' : 'Tuyau eau froide';
    }
    if (hoverEl.t === 'v') {
      if (hoverEl.c) {
        const col = collectorById.get(hoverEl.c);
        if (col) {
          return `Vanne intégrée au collecteur « ${col.n} » (${audit.valveCountByCollector[col.id] || 0}/${col.v} voies)`;
        }
      }
      return 'Vanne d’arrêt individuelle (Shift+clic ou cadre pour regrouper sur un collecteur)';
    }
    return `Texte : ${resolveLabelText(hoverEl.s, state.S)}`;
  }, [hoverOutlet, mode, hoverSegment, hoverEl, lineById, collectorById, audit.valveCountByCollector, state.S]);

  const handleSaveSegmentLine = (draft: WaterLine, isNew: boolean, water: WaterType) => {
    if (!activeSegment) return;
    let nextL: WaterLine[];
    const idxSet = new Set(activeSegment.pipeIndices);
    const linkedId = isNew ? draft.id : activeSegment.lineId || draft.id;
    if (isNew) {
      nextL = [...state.S.L, draft];
    } else {
      nextL = state.S.L.map((l) => (l.id === draft.id ? draft : l));
    }
    const nextD = state.D.map((el, i) => {
      if (el.t !== 'p') return el;
      const inSeg = idxSet.has(i) || (Boolean(linkedId) && el.l === linkedId && activeSegment.water !== water);
      if (!inSeg) return el;
      const updated = el.c !== water ? { ...el, c: water } : el;
      if (isNew && idxSet.has(i) && !updated.l) {
        return { ...updated, l: draft.id };
      }
      return updated;
    });
    onCommit({ D: nextD, S: { ...state.S, L: nextL } }, true);
    setActiveSegment(null);
    setOverrideLineId(null);
  };

  const switchSelectedPipeWater = (water: WaterType) => {
    if (singleSelectedIdx === null || !singleEl || singleEl.t !== 'p') return;
    const midIdx = Math.floor(singleEl.p.length / 2);
    const a = singleEl.p[Math.max(0, midIdx - 1)];
    const b = singleEl.p[Math.min(singleEl.p.length - 1, midIdx)];
    const pt = { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 };
    const seg = detectPipeSegment(state.D, state.S.C, pt, singleSelectedIdx, 'all');
    const idxSet = new Set(seg ? seg.pipeIndices : [singleSelectedIdx]);
    const nextD = state.D.map((el, i) =>
      el.t === 'p' && (idxSet.has(i) || (Boolean(singleEl.l) && el.l === singleEl.l))
        ? { ...el, c: water }
        : el
    );
    onCommit({ ...state, D: nextD }, true);
  };

  const openSelectedPipeSegment = () => {
    if (singleSelectedIdx === null || !singleEl || singleEl.t !== 'p') return;
    const midIdx = Math.floor(singleEl.p.length / 2);
    const a = singleEl.p[Math.max(0, midIdx - 1)];
    const b = singleEl.p[Math.min(singleEl.p.length - 1, midIdx)];
    const pt = { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 };
    const seg = detectPipeSegment(state.D, state.S.C, pt, singleSelectedIdx, 'all');
    if (seg) openSegmentModal(seg);
  };

  const updateSelectedElement = (updater: (el: SchemaElement) => SchemaElement) => {
    if (singleSelectedIdx === null) return;
    const nextD = state.D.map((el, idx) => (idx === singleSelectedIdx ? updater(el) : el));
    onCommit({ ...state, D: nextD }, false);
  };

  const updateLinkedLine = (patch: Partial<WaterLine>, pushHistory = false) => {
    if (!linkedLine) return;
    onCommit(
      {
        ...state,
        S: {
          ...state.S,
          L: state.S.L.map((l) => (l.id === linkedLine.id ? { ...l, ...patch } : l)),
        },
      },
      pushHistory
    );
  };

  const handleExportPng = () => {
    setSel([]);
    setHoverIdx(null);
    setTimeout(() => {
      if (svgRef.current) exportSvgToPng(svgRef.current, 'schema_eau.png');
    }, 30);
  };

  const handlePrint = () => {
    setSel([]);
    setHoverIdx(null);
    setTimeout(() => window.print(), 50);
  };

  const modeHint: Record<ToolMode, string> = {
    seg: 'Cliquez sur un tuyau (tronçon entre 2 vannes) ou sur un point rond/carré (appareil / entrée d’eau) pour saisir pièces et raccords.',
    sel: 'Glissez un élément (flèches = déplacement fin). Cadre vide = sélection multiple. Double-clic sur un tuyau pour saisir ses pièces.',
    f: 'Cliquez chaque coude pour tracer un tuyau d’eau froide. Entrée ou double-clic pour terminer.',
    c: 'Cliquez chaque coude pour tracer un tuyau d’eau chaude. Entrée ou double-clic pour terminer.',
    v: 'Cliquez sur le schéma pour placer une vanne d’arrêt.',
    o: 'Cliquez sur le schéma pour placer un nouvel appareil ou une entrée d’alimentation.',
    t: 'Cliquez sur le schéma pour placer une étiquette texte.',
  };

  const tallyDiscrepancies = audit.collectorComparison.filter((c) => c.diff !== 0);
  const progressPct =
    audit.linesTotal > 0 ? Math.round((audit.linesWithMeters / audit.linesTotal) * 100) : 0;

  return (
    <div
      className="flex flex-col flex-1 lg:min-h-0 focus:outline-none"
      tabIndex={0}
      onKeyDown={handleKeyDown}
    >
      {/* Drafting toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2.5 px-4 py-2 bg-white border-b border-slate-200">
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200">
            <ToolButton
              active={mode === 'seg'}
              onClick={() => handleModeChange('seg')}
              icon={<ClipboardList className="w-3.5 h-3.5" />}
              label="Saisie"
            />
            <ToolButton
              active={mode === 'sel'}
              onClick={() => handleModeChange('sel')}
              icon={<MousePointer2 className="w-3.5 h-3.5" />}
              label="Sélection"
            />
            <ToolButton
              active={mode === 'f'}
              onClick={() => handleModeChange('f')}
              icon={<span className="w-3 h-0.5 rounded-full bg-[#174A86] inline-block" />}
              label="Froid"
            />
            <ToolButton
              active={mode === 'c'}
              onClick={() => handleModeChange('c')}
              icon={<span className="w-3 h-0.5 rounded-full bg-[#C83228] inline-block" />}
              label="Chaud"
            />
            <ToolButton
              active={mode === 'v'}
              onClick={() => handleModeChange('v')}
              icon={<X className="w-3.5 h-3.5" />}
              label="Vanne"
            />
            <ToolButton
              active={mode === 'o'}
              onClick={() => handleModeChange('o')}
              icon={<Plug className="w-3.5 h-3.5" />}
              label="Point"
            />
            <ToolButton
              active={mode === 't'}
              onClick={() => handleModeChange('t')}
              icon={<Type className="w-3.5 h-3.5" />}
              label="Texte"
            />
          </div>

          <div className="h-5 w-px bg-slate-200 mx-0.5 hidden sm:block" />

          <button
            type="button"
            onClick={handleRotateSelected}
            disabled={sel.length === 0}
            className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
            title="Pivoter le texte sélectionné"
          >
            <RotateCw className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Pivoter</span>
          </button>
          <button
            type="button"
            onClick={handleDuplicateSelected}
            disabled={sel.length === 0}
            className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
            title="Dupliquer la sélection (Ctrl+D)"
          >
            <Copy className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Dupliquer</span>
          </button>
          <button
            type="button"
            onClick={handleDeleteSelected}
            disabled={sel.length === 0}
            className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-red-700 bg-white border border-slate-200 rounded-md hover:bg-red-50 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
            title="Supprimer (Suppr)"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Supprimer</span>
          </button>

          <div className="inline-flex items-center border border-slate-200 rounded-md bg-white overflow-hidden">
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              className="p-1.5 text-slate-700 hover:bg-slate-50 disabled:opacity-35 disabled:cursor-not-allowed"
              title="Annuler (Ctrl+Z)"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              className="p-1.5 text-slate-700 border-l border-slate-200 hover:bg-slate-50 disabled:opacity-35 disabled:cursor-not-allowed"
              title="Rétablir (Ctrl+Y)"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {drawPipe && (
            <button
              type="button"
              onClick={finishDraw}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#174A86] rounded-md hover:bg-[#123c6e] whitespace-nowrap"
            >
              Terminer le tracé
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Circuit visibility filter */}
          <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-md border border-slate-200">
            {(
              [
                ['all', 'Tout'],
                ['f', 'EF'],
                ['c', 'EC'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setCircuitFilter(val)}
                className={`px-2 py-1 text-xs font-medium rounded whitespace-nowrap transition-colors ${
                  circuitFilter === val
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                title="Filtrer le réseau affiché"
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setHighlightUnmeasured((v) => !v)}
            className={`inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium border rounded-md whitespace-nowrap transition-colors ${
              highlightUnmeasured
                ? 'bg-amber-50 border-amber-300 text-amber-900'
                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
            title="Mettre en pointillés les tuyaux sans métré (0 m)"
          >
            <Ruler className="w-3.5 h-3.5" />
            À mesurer
          </button>

          <button
            type="button"
            onClick={() => setShowGroups((v) => !v)}
            className={`inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium border rounded-md whitespace-nowrap transition-colors ${
              showGroups
                ? 'bg-slate-100 border-slate-300 text-[#174A86]'
                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
            title="Afficher / masquer les groupes de vannes par collecteur"
          >
            <Layers className="w-3.5 h-3.5" />
            Groupes
          </button>

          <div className="inline-flex items-center border border-slate-200 rounded-md bg-white overflow-hidden">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.3, Math.round((z - (z > 1.6 ? 0.3 : 0.15)) * 100) / 100))}
              className="p-1.5 text-slate-600 hover:bg-slate-50"
              title="Dézoomer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              className="px-2 py-1 text-xs font-mono tabular-nums text-slate-700 border-x border-slate-200 hover:bg-slate-50 whitespace-nowrap"
              title="Ajuster à 100%"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(5, Math.round((z + (z >= 1.5 ? 0.3 : 0.15)) * 100) / 100))}
              className="p-1.5 text-slate-600 hover:bg-slate-50"
              title="Zoomer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          {onChangeSchemaSpacing && (() => {
            const step = (v: number, delta: number) =>
              Math.max(0.65, Math.min(3.5, Math.round((v + delta) * 100) / 100));
            return (
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    onChangeSchemaSpacing(schemaSpacingX, schemaSpacingY, !schemaSpacingLinked)
                  }
                  className={`p-1.5 border rounded-md cursor-pointer transition-colors ${
                    schemaSpacingLinked
                      ? 'bg-slate-100 border-slate-300 text-slate-900'
                      : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50'
                  }`}
                  title={
                    schemaSpacingLinked
                      ? 'Espacement largeur / hauteur lié (cliquer pour dissocier)'
                      : 'Espacement largeur / hauteur indépendant (cliquer pour lier)'
                  }
                  aria-label="Lier ou dissocier l’espacement largeur et hauteur"
                >
                  {schemaSpacingLinked ? (
                    <Link2 className="w-3.5 h-3.5" />
                  ) : (
                    <Unlink className="w-3.5 h-3.5" />
                  )}
                </button>

                {schemaSpacingLinked ? (
                  <div
                    className="inline-flex items-center border border-slate-200 rounded-md bg-white overflow-hidden"
                    title="Espacement global largeur et hauteur du schéma 2D (65% à 350%)"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        const nx = step(schemaSpacingX, -0.2);
                        const ny = step(schemaSpacingY, -0.2);
                        onChangeSchemaSpacing(nx, ny, true);
                      }}
                      className="p-1.5 text-slate-600 hover:bg-slate-50 cursor-pointer"
                      title="Rapprocher les éléments"
                      aria-label="Rapprocher les éléments"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeSchemaSpacing(1, 1, true)}
                      className="inline-flex items-center gap-1 px-2 py-1 text-xs font-mono tabular-nums text-slate-700 border-x border-slate-200 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                      title="Réinitialiser largeur et hauteur à 100%"
                    >
                      <MoveHorizontal className="w-3 h-3 text-slate-400" />
                      {schemaSpacingX === schemaSpacingY
                        ? `${Math.round(schemaSpacingX * 100)}%`
                        : `${Math.round(schemaSpacingX * 100)}/${Math.round(schemaSpacingY * 100)}%`}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const nx = step(schemaSpacingX, 0.2);
                        const ny = step(schemaSpacingY, 0.2);
                        onChangeSchemaSpacing(nx, ny, true);
                      }}
                      className="p-1.5 text-slate-600 hover:bg-slate-50 cursor-pointer"
                      title="Espacer davantage les éléments"
                      aria-label="Espacer davantage les éléments"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <>
                    <div
                      className="inline-flex items-center border border-slate-200 rounded-md bg-white overflow-hidden"
                      title="Espacement en largeur (L) du schéma 2D (65% à 350%)"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          onChangeSchemaSpacing(step(schemaSpacingX, -0.2), schemaSpacingY, false)
                        }
                        className="p-1.5 text-slate-600 hover:bg-slate-50 cursor-pointer"
                        title="Réduire l’espacement en largeur"
                        aria-label="Réduire l’espacement en largeur"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeSchemaSpacing(1, schemaSpacingY, false)}
                        className="inline-flex items-center gap-1 px-1.5 py-1 text-xs font-mono tabular-nums text-slate-700 border-x border-slate-200 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                        title="Réinitialiser la largeur à 100%"
                      >
                        <MoveHorizontal className="w-3 h-3 text-slate-400" />
                        {Math.round(schemaSpacingX * 100)}%
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onChangeSchemaSpacing(step(schemaSpacingX, 0.2), schemaSpacingY, false)
                        }
                        className="p-1.5 text-slate-600 hover:bg-slate-50 cursor-pointer"
                        title="Augmenter l’espacement en largeur"
                        aria-label="Augmenter l’espacement en largeur"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div
                      className="inline-flex items-center border border-slate-200 rounded-md bg-white overflow-hidden"
                      title="Espacement en hauteur (H) du schéma 2D (65% à 350%)"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          onChangeSchemaSpacing(schemaSpacingX, step(schemaSpacingY, -0.2), false)
                        }
                        className="p-1.5 text-slate-600 hover:bg-slate-50 cursor-pointer"
                        title="Réduire l’espacement en hauteur"
                        aria-label="Réduire l’espacement en hauteur"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeSchemaSpacing(schemaSpacingX, 1, false)}
                        className="inline-flex items-center gap-1 px-1.5 py-1 text-xs font-mono tabular-nums text-slate-700 border-x border-slate-200 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                        title="Réinitialiser la hauteur à 100%"
                      >
                        <MoveVertical className="w-3 h-3 text-slate-400" />
                        {Math.round(schemaSpacingY * 100)}%
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onChangeSchemaSpacing(schemaSpacingX, step(schemaSpacingY, 0.2), false)
                        }
                        className="p-1.5 text-slate-600 hover:bg-slate-50 cursor-pointer"
                        title="Augmenter l’espacement en hauteur"
                        aria-label="Augmenter l’espacement en hauteur"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })()}

          <button
            type="button"
            onClick={() => setShowGrid((g) => !g)}
            className={`p-1.5 border rounded-md transition-colors ${
              showGrid
                ? 'bg-slate-100 border-slate-300 text-slate-900'
                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
            title="Afficher / masquer la grille"
          >
            <Grid3X3 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleExportPng}
            className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
            title="Exporter en image PNG"
          >
            <ImageDown className="w-3.5 h-3.5" />
            PNG
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
            title="Imprimer A4 paysage"
          >
            <Printer className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setShowInspector((v) => !v)}
            className="p-1.5 border border-slate-200 rounded-md bg-white text-slate-600 hover:bg-slate-50"
            title={showInspector ? 'Masquer le panneau' : 'Afficher le panneau'}
          >
            {showInspector ? (
              <PanelRightClose className="w-3.5 h-3.5" />
            ) : (
              <PanelRightOpen className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Contextual hint & hover inspection line */}
      <div className="no-print px-4 py-1.5 text-xs bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-4">
        <span className={`truncate ${hoverText ? 'text-[#174A86] font-medium' : 'text-slate-500'}`}>
          {hoverText || modeHint[mode]}
        </span>
        <span className="font-mono tabular-nums shrink-0 text-slate-400">
          {sel.length > 0 ? `${sel.length} sélectionné(s)` : `${state.D.length} éléments`}
        </span>
      </div>

      {/* Main split workspace: SVG Canvas + Inspector */}
      <div className="flex flex-1 lg:min-h-0 flex-col lg:flex-row">
        <div
          className="print-full flex-1 min-h-[440px] lg:min-h-0 overflow-auto bg-[#F1F5F9] p-3 sm:p-4"
          onPointerLeave={() => {
            setHoverIdx(null);
            setHoverSegment(null);
          }}
        >
          {activeElements.length === 0 ? (
            <div className="h-full min-h-[360px] flex flex-col items-center justify-center bg-white border border-dashed border-slate-300 rounded-lg p-8 text-center">
              <p className="text-sm font-medium text-slate-700 mb-1">
                Le schéma est vide
              </p>
              <p className="text-xs text-slate-500 mb-4">
                Tracez de nouveaux tuyaux ou restaurez le schéma d’origine.
              </p>
              <button
                type="button"
                onClick={onRestoreDefault}
                className="px-3.5 py-2 text-xs font-medium text-white bg-[#174A86] rounded-md hover:bg-[#123c6e]"
              >
                Restaurer le schéma d’origine
              </button>
            </div>
          ) : (() => {
            let maxX = 1400;
            let maxY = 980;
            for (const el of state.D) {
              if (el.t === 'p') {
                for (const [px, py] of el.p) {
                  if (px + 140 > maxX) maxX = px + 140;
                  if (py + 120 > maxY) maxY = py + 120;
                }
              } else if (el.t === 't') {
                const estW = Math.min(220, el.s.length * 7.5);
                if (el.x + estW + 80 > maxX) maxX = el.x + estW + 80;
                if (el.y + 90 > maxY) maxY = el.y + 90;
              } else {
                if (el.x + 120 > maxX) maxX = el.x + 120;
                if (el.y + 120 > maxY) maxY = el.y + 120;
              }
            }
            for (const o of state.S.O || []) {
              if (o.x + 120 > maxX) maxX = o.x + 120;
              if (o.y + 120 > maxY) maxY = o.y + 120;
            }
            const sheetW = Math.ceil(maxX / 20) * 20;
            const sheetH = Math.ceil(maxY / 20) * 20;
            return (
            <div
              className="print-full mx-auto shrink-0 bg-white border border-slate-200 shadow-xs rounded-sm overflow-hidden"
              style={{
                width: zoom <= 1 ? '100%' : `${Math.round(zoom * 100)}%`,
                maxWidth: zoom <= 1 ? `${Math.max(1280, Math.round(sheetW * 0.92))}px` : 'none',
                aspectRatio: `${sheetW} / ${sheetH}`,
              }}
            >
              <svg
                ref={svgRef}
                viewBox={`0 0 ${sheetW} ${sheetH}`}
                width={sheetW}
                height={sheetH}
                preserveAspectRatio="xMidYMid meet"
                xmlns="http://www.w3.org/2000/svg"
                className={`print-svg block w-full h-full select-none ${
                  mode === 'seg' || mode === 'o' ? 'touch-auto' : 'touch-none'
                }`}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onDoubleClick={handleDoubleClick}
              >
                <defs>
                  <pattern id="grid-minor" width="20" height="20" patternUnits="userSpaceOnUse">
                    <path
                      d="M 20 0 L 0 0 0 20"
                      fill="none"
                      stroke="#E2E8F0"
                      strokeWidth="0.6"
                    />
                  </pattern>
                  <pattern id="grid-major" width="100" height="100" patternUnits="userSpaceOnUse">
                    <rect width="100" height="100" fill="url(#grid-minor)" />
                    <path
                      d="M 100 0 L 0 0 0 100"
                      fill="none"
                      stroke="#CBD5E1"
                      strokeWidth="1"
                    />
                  </pattern>
                </defs>

                <rect width={sheetW} height={sheetH} fill="#FFFFFF" />
                {showGrid && (
                  <rect
                    className="no-print"
                    width={sheetW}
                    height={sheetH}
                    fill="url(#grid-major)"
                    opacity="0.55"
                  />
                )}

                {showGroups &&
                  collectorGroupBoxes.map((g) => {
                    const color = g.overflow
                      ? '#D97706'
                      : g.collector.f === 'chaud'
                      ? HOT_COLOR
                      : COLD_COLOR;
                    return (
                      <g key={g.collector.id} className="pointer-events-none no-print">
                        <rect
                          x={g.x}
                          y={g.y}
                          width={g.width}
                          height={g.height}
                          rx={6}
                          fill={color}
                          fillOpacity={0.05}
                          stroke={color}
                          strokeOpacity={0.45}
                          strokeWidth={1.3}
                          strokeDasharray="4 3"
                        />
                        <text
                          x={g.x + 4}
                          y={Math.max(12, g.y - 4)}
                          fontFamily="IBM Plex Mono, monospace"
                          fontSize={10}
                          fontWeight={600}
                          fill={color}
                          stroke="#FFFFFF"
                          strokeWidth={3}
                          strokeLinejoin="round"
                          style={{ paintOrder: 'stroke' }}
                        >
                          {g.collector.n} ({g.count}/{g.collector.v}V)
                        </text>
                      </g>
                    );
                  })}

                {sortedElements.map(({ o, i }) => {
                  const selected = isSelected(i);
                  const hovered = hoverIdx === i && !selected && mode === 'sel';
                  const strokeColor = selected
                    ? SELECT_COLOR
                    : o.t === 'p'
                    ? o.c === 'c'
                      ? HOT_COLOR
                      : COLD_COLOR
                    : '#0F2F57';

                  if (o.t === 'p') {
                    const dimmed = circuitFilter !== 'all' && o.c !== circuitFilter;
                    const linked = o.l ? lineById.get(o.l) : undefined;
                    const isUnmeasured =
                      highlightUnmeasured && linked !== undefined && (Number(linked.m) || 0) <= 0;
                    const pts = o.p.map((p) => `${p[0]},${p[1]}`).join(' ');
                    return (
                      <g
                        key={i}
                        data-i={i}
                        className="cursor-pointer"
                        opacity={dimmed && !selected ? 0.14 : 1}
                      >
                        <polyline
                          points={pts}
                          fill="none"
                          stroke="transparent"
                          strokeWidth={14}
                        />
                        {hovered && (
                          <polyline
                            points={pts}
                            fill="none"
                            stroke={strokeColor}
                            strokeWidth={8}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            opacity={0.18}
                          />
                        )}
                        <polyline
                          points={pts}
                          fill="none"
                          stroke={isUnmeasured && !selected ? '#D97706' : strokeColor}
                          strokeWidth={selected ? 4 : hovered ? 3.6 : 3}
                          strokeDasharray={isUnmeasured ? '8 5' : undefined}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                        {selected &&
                          o.p.map((q, j) => (
                            <circle
                              key={j}
                              data-i={i}
                              data-j={j}
                              cx={q[0]}
                              cy={q[1]}
                              r={6}
                              fill="#FFFFFF"
                              stroke={SELECT_COLOR}
                              strokeWidth={2.2}
                              className="cursor-grab"
                            />
                          ))}
                      </g>
                    );
                  }

                  if (o.t === 'v') {
                    const linkedCol =
                      o.c && !isLegendValve(o) ? collectorById.get(o.c) : undefined;
                    const groupColor = linkedCol
                      ? linkedCol.f === 'chaud'
                        ? HOT_COLOR
                        : COLD_COLOR
                      : null;
                    return (
                      <g key={i} data-i={i} className="cursor-pointer">
                        <circle
                          cx={o.x}
                          cy={o.y}
                          r={11}
                          fill={
                            selected
                              ? '#D9770620'
                              : hovered
                              ? '#174A8614'
                              : groupColor
                              ? `${groupColor}12`
                              : 'transparent'
                          }
                          stroke={selected ? SELECT_COLOR : groupColor || 'none'}
                          strokeWidth={selected ? 1.8 : groupColor ? 1.2 : 0}
                        />
                        <path
                          d={`M${o.x - 6.5} ${o.y - 6.5}l13 13m0-13l-13 13`}
                          stroke={selected ? SELECT_COLOR : groupColor || '#0F2F57'}
                          strokeWidth={selected ? 3 : 2.3}
                          strokeLinecap="round"
                        />
                      </g>
                    );
                  }

                  return (
                    <text
                      key={i}
                      data-i={i}
                      x={o.x}
                      y={o.y}
                      transform={`rotate(${o.r} ${o.x} ${o.y})`}
                      fontFamily="Plus Jakarta Sans, Segoe UI, sans-serif"
                      fontSize={15}
                      fontWeight={selected ? 600 : 500}
                      fill={selected ? SELECT_COLOR : hovered ? '#174A86' : '#0F2F57'}
                      stroke="#FFFFFF"
                      strokeWidth={4}
                      strokeLinejoin="round"
                      style={{ paintOrder: 'stroke' }}
                      className="cursor-pointer"
                    >
                      {resolveLabelText(o.s, state.S)}
                    </text>
                  );
                })}

                {(hoverSegment || activeSegment) && (
                  <g className="pointer-events-none no-print">
                    {(() => {
                      const seg = activeSegment || hoverSegment;
                      if (!seg) return null;
                      const isActive = Boolean(activeSegment);
                      const accent = seg.water === 'c' ? HOT_COLOR : COLD_COLOR;
                      return (
                        <>
                          {seg.segments.map((s, idx) => (
                            <g key={idx}>
                              <line
                                x1={s.a.x}
                                y1={s.a.y}
                                x2={s.b.x}
                                y2={s.b.y}
                                stroke={SELECT_COLOR}
                                strokeWidth={isActive ? 12 : 11}
                                strokeOpacity={isActive ? 0.3 : 0.22}
                                strokeLinecap="round"
                              />
                              <line
                                x1={s.a.x}
                                y1={s.a.y}
                                x2={s.b.x}
                                y2={s.b.y}
                                stroke={SELECT_COLOR}
                                strokeWidth={isActive ? 5 : 4}
                                strokeDasharray={isActive ? undefined : '8 5'}
                                strokeLinecap="round"
                              />
                            </g>
                          ))}
                          {seg.endpoints.map((ep, idx) => (
                            <g key={idx}>
                              <circle
                                cx={ep.pt.x}
                                cy={ep.pt.y}
                                r={ep.kind === 'valve' ? 9 : 7}
                                fill="#FFFFFF"
                                stroke={ep.kind === 'valve' ? accent : SELECT_COLOR}
                                strokeWidth={2.5}
                                strokeDasharray={ep.kind === 'end' ? '3 2' : undefined}
                              />
                              {ep.kind === 'valve' && (
                                <path
                                  d={`M${ep.pt.x - 4} ${ep.pt.y - 4}l8 8m0-8l-8 8`}
                                  stroke={accent}
                                  strokeWidth={2}
                                  strokeLinecap="round"
                                />
                              )}
                            </g>
                          ))}
                        </>
                      );
                    })()}
                  </g>
                )}

                {/* Clickable appliance & supply inlet markers */}
                <g className="no-print">
                  {outlets.map((out) => {
                    const dimmed =
                      circuitFilter !== 'all' &&
                      out.water !== 'fc' &&
                      out.water !== circuitFilter;
                    const isHover = hoverOutletId === out.id;
                    const isOpen = activeOutlet?.id === out.id;
                    const isInlet = out.kind === 'alimentation';
                    const accent =
                      out.water === 'c'
                        ? HOT_COLOR
                        : out.water === 'fc'
                        ? '#334155'
                        : COLD_COLOR;
                    const stroke = isHover || isOpen ? SELECT_COLOR : out.configured ? '#059669' : accent;
                    const fill = out.configured ? '#059669' : '#FFFFFF';
                    return (
                      <g
                        key={out.id}
                        data-outlet={out.id}
                        opacity={dimmed && !isOpen ? 0.2 : 1}
                        className="cursor-pointer"
                        onClick={(e) => {
                          if (mode === 'sel') {
                            e.stopPropagation();
                            setActiveOutlet(out);
                          }
                        }}
                      >
                        {(isHover || isOpen) && (
                          <circle
                            cx={out.x}
                            cy={out.y}
                            r={13}
                            fill={SELECT_COLOR}
                            fillOpacity={0.22}
                          />
                        )}
                        <circle
                          cx={out.x}
                          cy={out.y}
                          r={11}
                          fill="transparent"
                        />
                        {isInlet ? (
                          <rect
                            x={out.x - 6}
                            y={out.y - 6}
                            width={12}
                            height={12}
                            rx={1.5}
                            transform={`rotate(45 ${out.x} ${out.y})`}
                            fill={fill}
                            stroke={stroke}
                            strokeWidth={isHover || isOpen ? 2.6 : 2.2}
                          />
                        ) : (
                          <circle
                            cx={out.x}
                            cy={out.y}
                            r={6.2}
                            fill={fill}
                            stroke={stroke}
                            strokeWidth={isHover || isOpen ? 2.6 : 2.2}
                          />
                        )}
                        {out.configured ? (
                          <circle cx={out.x} cy={out.y} r={2.2} fill="#FFFFFF" />
                        ) : (
                          <circle cx={out.x} cy={out.y} r={2} fill={stroke} />
                        )}
                      </g>
                    );
                  })}
                </g>

                {drawPipe && (
                  <polyline
                    points={drawPipe.p.map((p) => `${p[0]},${p[1]}`).join(' ')}
                    fill="none"
                    stroke={drawPipe.c === 'c' ? HOT_COLOR : COLD_COLOR}
                    strokeWidth={3}
                    strokeDasharray="6 4"
                  />
                )}

                {box && (
                  <rect
                    x={Math.min(box[0], box[2])}
                    y={Math.min(box[1], box[3])}
                    width={Math.abs(box[2] - box[0])}
                    height={Math.abs(box[3] - box[1])}
                    fill="#174A8618"
                    stroke="#174A86"
                    strokeWidth={1.2}
                  />
                )}
              </svg>
            </div>
            );
          })()}
        </div>

        {/* Right Inspector / Progress Panel */}
        {showInspector && (
          <aside className="no-print w-full lg:w-[300px] shrink-0 bg-white border-t lg:border-t-0 lg:border-l border-slate-200 overflow-y-auto p-4 space-y-5">
            {selectedValveIndices.length > 1 || (selectedValveIndices.length === 1 && sel.length > 1) ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
                  <h3 className="text-sm font-semibold text-slate-900">
                    {selectedValveIndices.length} vanne{selectedValveIndices.length > 1 ? 's' : ''} sélectionnée{selectedValveIndices.length > 1 ? 's' : ''}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setSel([])}
                    className="text-xs text-slate-500 hover:text-slate-900"
                  >
                    Fermer
                  </button>
                </div>

                <p className="text-xs text-slate-500 leading-relaxed">
                  Regroupez ces vannes sur un même collecteur à vannes pour éviter de les compter
                  comme vannes d’arrêt individuelles dans la liste d’achat.
                </p>

                <div className="space-y-2">
                  <label className="block text-xs font-medium text-slate-700">
                    Rattacher à un collecteur existant
                  </label>
                  <select
                    value={targetColId || state.S.C[0]?.id || ''}
                    onChange={(e) => setTargetColId(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#174A86]"
                  >
                    {state.S.C.map((col) => (
                      <option key={col.id} value={col.id}>
                        {col.n} — {col.v}V ({audit.valveCountByCollector[col.id] || 0}/{col.v} liées)
                      </option>
                    ))}
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        assignSelectedValvesToCollector(targetColId || state.S.C[0]?.id)
                      }
                      className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-[#174A86] rounded-md hover:bg-[#123c6e]"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      Rattacher
                    </button>
                    <button
                      type="button"
                      onClick={() => assignSelectedValvesToCollector(undefined)}
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
                    >
                      Détacher
                    </button>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={createCollectorFromSelectedValves}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#174A86] bg-slate-50 border border-[#174A86]/30 rounded-md hover:bg-slate-100"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    Créer un collecteur {Math.max(2, selectedValveIndices.length)} voies
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={handleDuplicateSelected}
                    className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 bg-white rounded-md hover:bg-slate-50"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Dupliquer
                  </button>
                  <button
                    type="button"
                    onClick={handleDeleteSelected}
                    className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-red-700 border border-red-200 bg-red-50/50 rounded-md hover:bg-red-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Supprimer
                  </button>
                </div>
              </div>
            ) : singleEl ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
                  <h3 className="text-sm font-semibold text-slate-900">
                    {singleEl.t === 'p'
                      ? 'Tuyau sélectionné'
                      : singleEl.t === 'v'
                      ? 'Vanne sélectionnée'
                      : 'Texte sélectionné'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setSel([])}
                    className="text-xs text-slate-500 hover:text-slate-900"
                  >
                    Fermer
                  </button>
                </div>

                {singleEl.t === 't' && (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Contenu (accepte {'{id}'} et {'{#col}'})
                      </label>
                      <input
                        type="text"
                        value={singleEl.s}
                        onChange={(e) =>
                          updateSelectedElement((el) =>
                            el.t === 't' ? { ...el, s: e.target.value } : el
                          )
                        }
                        className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#174A86]/25 focus:border-[#174A86]"
                      />
                      <p className="mt-1 text-xs text-slate-500">
                        Aperçu :{' '}
                        <span className="font-medium text-slate-800">
                          {resolveLabelText(singleEl.s, state.S)}
                        </span>
                      </p>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Orientation
                      </label>
                      <div className="grid grid-cols-3 gap-1.5">
                        {[0, -90, 90].map((angle) => (
                          <button
                            key={angle}
                            type="button"
                            onClick={() =>
                              updateSelectedElement((el) =>
                                el.t === 't' ? { ...el, r: angle } : el
                              )
                            }
                            className={`py-1.5 text-xs font-mono border rounded-md transition-colors ${
                              singleEl.r === angle
                                ? 'bg-[#174A86] text-white border-[#174A86]'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            {angle}°
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {singleEl.t === 'p' && (
                  <div className="space-y-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Réseau
                      </label>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => switchSelectedPipeWater('f')}
                          className={`py-1.5 text-xs font-medium border rounded-md cursor-pointer ${
                            singleEl.c === 'f'
                              ? 'bg-[#174A86] text-white border-[#174A86]'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          Eau froide (EF)
                        </button>
                        <button
                          type="button"
                          onClick={() => switchSelectedPipeWater('c')}
                          className={`py-1.5 text-xs font-medium border rounded-md cursor-pointer ${
                            singleEl.c === 'c'
                              ? 'bg-[#C83228] text-white border-[#C83228]'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          Eau chaude (EC)
                        </button>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={openSelectedPipeSegment}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#174A86] rounded-md hover:bg-[#123c6e]"
                    >
                      <ClipboardList className="w-3.5 h-3.5" />
                      Saisir les pièces du tronçon
                    </button>

                    {linkedLine ? (
                      <div className="space-y-3 pt-2 border-t border-slate-200">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-slate-900">
                            Ligne associée
                          </span>
                          <button
                            type="button"
                            onClick={() => onJumpToLine(linkedLine.id)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#174A86] hover:underline"
                          >
                            Ouvrir dans Lignes
                            <ArrowUpRight className="w-3 h-3" />
                          </button>
                        </div>

                        <div>
                          <label className="block text-xs text-slate-500 mb-1">Nom</label>
                          <input
                            type="text"
                            value={linkedLine.n}
                            onChange={(e) => updateLinkedLine({ n: e.target.value })}
                            className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#174A86]/25"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-xs text-slate-500 mb-1">Diamètre</label>
                            <select
                              value={linkedLine.d}
                              onChange={(e) =>
                                updateLinkedLine({ d: e.target.value as Diameter }, true)
                              }
                              className="w-full px-2 py-1.5 text-sm font-mono border border-slate-300 rounded-md bg-white"
                            >
                              {DIAMETERS.map((d) => (
                                <option key={d} value={d}>
                                  Ø{d}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs text-slate-500 mb-1">Mètres (m)</label>
                            <input
                              type="number"
                              min={0}
                              step="any"
                              value={linkedLine.m}
                              onChange={(e) =>
                                updateLinkedLine({ m: Math.max(0, Number(e.target.value) || 0) })
                              }
                              className="w-full px-2 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded-md"
                            />
                          </div>
                        </div>

                        <div>
                          <span className="block text-xs text-slate-500 mb-1">
                            Ajout rapide de longueur
                          </span>
                          <div className="grid grid-cols-4 gap-1">
                            {[1, 2, 5, 10].map((inc) => (
                              <button
                                key={inc}
                                type="button"
                                onClick={() =>
                                  updateLinkedLine(
                                    { m: Math.round((Number(linkedLine.m) + inc) * 100) / 100 },
                                    true
                                  )
                                }
                                className="py-1 text-xs font-mono font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
                              >
                                +{inc}m
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-xs text-slate-500 mb-1">Coudes égaux</label>
                            <input
                              type="number"
                              min={0}
                              value={linkedLine.ce}
                              onChange={(e) =>
                                updateLinkedLine({ ce: Math.max(0, Number(e.target.value) || 0) })
                              }
                              className="w-full px-2 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded-md"
                            />
                          </div>
                          <div>
                            <label className="block text-xs text-slate-500 mb-1">Tés égaux</label>
                            <input
                              type="number"
                              min={0}
                              value={linkedLine.te}
                              onChange={(e) =>
                                updateLinkedLine({ te: Math.max(0, Number(e.target.value) || 0) })
                              }
                              className="w-full px-2 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded-md"
                            />
                          </div>
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500">
                        Ce segment de tuyau n’est lié à aucune ligne de métré.
                      </p>
                    )}
                  </div>
                )}

                {singleEl.t === 'v' && (
                  <div className="space-y-3 text-xs">
                    <p className="text-slate-600">
                      Position :{' '}
                      <span className="font-mono tabular-nums text-slate-900">
                        X {singleEl.x} · Y {singleEl.y}
                      </span>
                    </p>
                    {isLegendValve(singleEl) ? (
                      <p className="text-slate-500">
                        Vanne de légende (non comptée dans les achats).
                      </p>
                    ) : (
                      <>
                        <div className="space-y-1.5">
                          <label className="block font-medium text-slate-700">
                            Collecteur à vannes associé
                          </label>
                          <select
                            value={singleEl.c || ''}
                            onChange={(e) =>
                              assignSelectedValvesToCollector(e.target.value || undefined)
                            }
                            className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-[#174A86]"
                          >
                            <option value="">Aucune (vanne individuelle à acheter)</option>
                            {state.S.C.map((col) => (
                              <option key={col.id} value={col.id}>
                                {col.n} — {col.v}V ({audit.valveCountByCollector[col.id] || 0}/{col.v})
                              </option>
                            ))}
                          </select>
                        </div>
                        <p className="text-slate-500 leading-relaxed">
                          {singleEl.c
                            ? 'Vanne intégrée à la nourrice : elle n’est pas comptée en double dans la liste d’achat.'
                            : 'Astuce : faites Shift+clic (ou tracez un cadre) pour regrouper plusieurs vannes sur un même collecteur.'}
                        </p>
                        <button
                          type="button"
                          onClick={createCollectorFromSelectedValves}
                          className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#174A86] bg-slate-50 border border-[#174A86]/30 rounded-md hover:bg-slate-100"
                        >
                          <Layers className="w-3.5 h-3.5" />
                          Nouveau collecteur à partir d’ici
                        </button>
                      </>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleDuplicateSelected}
                    className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 bg-white rounded-md hover:bg-slate-50"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Dupliquer
                  </button>
                  <button
                    type="button"
                    onClick={handleDeleteSelected}
                    className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-red-700 border border-red-200 bg-red-50/50 rounded-md hover:bg-red-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Supprimer
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-5">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <h3 className="text-sm font-semibold text-slate-900">
                      Avancement du métré
                    </h3>
                    <span className="text-xs font-mono tabular-nums text-slate-600">
                      {progressPct}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden mb-3">
                    <div
                      className="h-full bg-[#174A86] transition-all duration-200"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                  <dl className="space-y-2 text-sm">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
                      <dt className="text-slate-500">Lignes renseignées</dt>
                      <dd className="font-mono tabular-nums font-medium text-slate-900">
                        {audit.linesWithMeters} / {audit.linesTotal}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
                      <dt className="text-slate-500">Longueur totale</dt>
                      <dd className="font-mono tabular-nums font-medium text-slate-900">
                        {audit.totalMeters} m
                      </dd>
                    </div>
                    <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
                      <dt className="text-slate-500">Raccords comptés</dt>
                      <dd className="font-mono tabular-nums font-medium text-slate-900">
                        {audit.totalFittings} pc
                      </dd>
                    </div>
                    <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
                      <dt className="text-slate-500">Collecteurs</dt>
                      <dd className="font-mono tabular-nums font-medium text-slate-900">
                        {audit.collectorsCount} pc
                      </dd>
                    </div>
                    <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
                      <dt className="text-slate-500">Vannes intégrées</dt>
                      <dd className="font-mono tabular-nums font-medium text-[#174A86]">
                        {audit.valvesGrouped} pc
                      </dd>
                    </div>
                    <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
                      <dt className="text-slate-500">Vannes séparées</dt>
                      <dd className="font-mono tabular-nums font-medium text-slate-900">
                        {audit.valvesStandalone} pc
                      </dd>
                    </div>
                    <div className="flex items-center justify-between">
                      <dt className="text-slate-500">Appareils & entrées</dt>
                      <dd className="font-mono tabular-nums font-medium text-emerald-700">
                        {audit.outletsConfigured} / {audit.outletsTotal}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="pt-4 border-t border-slate-200">
                  <h3 className="text-sm font-semibold text-slate-900 mb-2">
                    Regroupements de vannes
                  </h3>
                  <div className="space-y-1 max-h-48 overflow-y-auto pr-1">
                    {state.S.C.map((col) => {
                      const linked = audit.valveCountByCollector[col.id] || 0;
                      const overflow = linked > col.v;
                      return (
                        <button
                          key={col.id}
                          type="button"
                          onClick={() => selectCollectorValves(col.id)}
                          disabled={linked === 0}
                          className="w-full flex items-center justify-between px-2 py-1 text-xs rounded hover:bg-slate-50 disabled:opacity-50 text-left transition-colors"
                          title={
                            linked > 0
                              ? 'Sélectionner les vannes de ce collecteur'
                              : 'Aucune vanne rattachée'
                          }
                        >
                          <span className="truncate text-slate-700 pr-2">{col.n}</span>
                          <span
                            className={`font-mono tabular-nums shrink-0 ${
                              overflow
                                ? 'text-amber-700 font-semibold'
                                : linked > 0
                                ? col.f === 'chaud'
                                  ? 'text-[#C83228]'
                                  : 'text-[#174A86]'
                                : 'text-slate-400'
                            }`}
                          >
                            {linked}/{col.v}V
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-200">
                  <div className="flex items-center justify-between mb-2.5">
                    <h3 className="text-sm font-semibold text-slate-900">
                      Collecteurs vs croquis
                    </h3>
                    <button
                      type="button"
                      onClick={onOpenReference}
                      className="text-xs font-medium text-[#174A86] hover:underline"
                    >
                      Voir la photo
                    </button>
                  </div>
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-slate-500 border-b border-slate-200">
                        <th className="py-1 text-left font-medium">Voies</th>
                        <th className="py-1 text-right font-medium">Papier</th>
                        <th className="py-1 text-right font-medium">Actuel</th>
                        <th className="py-1 text-right font-medium">Écart</th>
                      </tr>
                    </thead>
                    <tbody className="font-mono tabular-nums divide-y divide-slate-100">
                      {audit.collectorComparison.map((row) => (
                        <tr key={row.ways}>
                          <td className="py-1.5 text-slate-800">{row.ways}V</td>
                          <td className="py-1.5 text-right text-slate-500">{row.handDrawn}</td>
                          <td className="py-1.5 text-right text-slate-900 font-medium">
                            {row.current}
                          </td>
                          <td
                            className={`py-1.5 text-right font-medium ${
                              row.diff === 0
                                ? 'text-emerald-700'
                                : row.diff > 0
                                ? 'text-[#174A86]'
                                : 'text-amber-700'
                            }`}
                          >
                            {row.diff === 0 ? 'OK' : row.diff > 0 ? `+${row.diff}` : row.diff}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {tallyDiscrepancies.length > 0 && (
                    <p className="mt-2.5 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md p-2 leading-relaxed">
                      Écart par rapport au relevé en haut à gauche du croquis papier.
                    </p>
                  )}
                </div>

                <div className="pt-4 border-t border-slate-200 text-xs text-slate-500 space-y-1.5">
                  <div className="font-medium text-slate-700">Légende & raccourcis</div>
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-0.5 bg-[#174A86] inline-block" />
                    <span>Eau froide (EF)</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-0.5 bg-[#C83228] inline-block" />
                    <span>Eau chaude (EC)</span>
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <RotateCcw className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>Flèches : déplacer · Ctrl+D : dupliquer · Ctrl+Z/Y : annuler/rétablir</span>
                  </div>
                </div>
              </div>
            )}
          </aside>
        )}
      </div>

      <SegmentModal
        open={Boolean(activeSegment)}
        segment={activeSegment}
        allLines={state.S.L}
        linkedLine={overrideLineId ? lineById.get(overrideLineId) || null : null}
        onClose={() => {
          setActiveSegment(null);
          setOverrideLineId(null);
        }}
        onSaveLine={handleSaveSegmentLine}
        onSwitchLinkedLine={(lineId) => setOverrideLineId(lineId)}
        onOpenInLinesView={(lineId) => {
          setActiveSegment(null);
          setOverrideLineId(null);
          onJumpToLine(lineId);
        }}
      />

      <OutletModal
        open={Boolean(activeOutlet)}
        outlet={activeOutlet}
        catalog={catalog}
        onClose={() => setActiveOutlet(null)}
        onSave={handleSaveOutlet}
        onDelete={
          activeOutlet && outlets.some((o) => o.id === activeOutlet.id)
            ? handleDeleteOutlet
            : undefined
        }
      />
    </div>
  );
};

interface ToolButtonProps {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}

const ToolButton: React.FC<ToolButtonProps> = ({ active, onClick, icon, label }) => (
  <button
    type="button"
    onClick={onClick}
    className={`inline-flex items-center gap-1.5 px-2 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
      active
        ? 'bg-white text-[#174A86] shadow-xs'
        : 'text-slate-600 hover:text-slate-900'
    }`}
  >
    {icon}
    {label}
  </button>
);
