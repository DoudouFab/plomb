import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../firebase';
import {
  DEFAULT_PREFS,
  ProjectData,
  ProjectState,
  SchemaElement,
  WaterType,
} from '../types/plumbing';
import { createBaseData, createDefaultOutlets } from '../data/defaultSchema';

/** Firestore-safe element representation (avoids nested arrays for PipeEl.p) */
type CloudPipeEl = {
  t: 'p';
  c: WaterType;
  pts: { x: number; y: number }[];
  l?: string;
};
type CloudElement =
  | CloudPipeEl
  | { t: 'v'; x: number; y: number; c?: string }
  | { t: 't'; x: number; y: number; s: string; r: number };

export interface SavedCloudProject {
  id: string;
  name: string;
  state: ProjectState;
  updatedAtMs: number;
  createdAtMs: number;
}

const STORAGE_ACTIVE_PROJECT_ID = 'plombplan_active_project_id_v1';

export function loadLocalActiveProjectId(): string | null {
  try {
    return localStorage.getItem(STORAGE_ACTIVE_PROJECT_ID);
  } catch {
    return null;
  }
}

export function saveLocalActiveProjectId(id: string | null): void {
  try {
    if (id) localStorage.setItem(STORAGE_ACTIVE_PROJECT_ID, id);
    else localStorage.removeItem(STORAGE_ACTIVE_PROJECT_ID);
  } catch {
    // ignore
  }
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
  return cleaned || `proj_${Date.now()}`;
}

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

function encodeSchemaElements(elements: SchemaElement[]): CloudElement[] {
  return elements.map((el) => {
    if (el.t === 'p') {
      const encoded: CloudPipeEl = {
        t: 'p',
        c: el.c,
        pts: el.p.map(([x, y]) => ({ x: Number(x) || 0, y: Number(y) || 0 })),
      };
      if (el.l) encoded.l = el.l;
      return encoded;
    }
    if (el.t === 'v') {
      const encoded: { t: 'v'; x: number; y: number; c?: string } = {
        t: 'v',
        x: Number(el.x) || 0,
        y: Number(el.y) || 0,
      };
      if (el.c) encoded.c = el.c;
      return encoded;
    }
    return {
      t: 't',
      x: Number(el.x) || 0,
      y: Number(el.y) || 0,
      s: String(el.s || ''),
      r: Number(el.r) || 0,
    };
  });
}

function decodeSchemaElements(raw: unknown): SchemaElement[] {
  if (!Array.isArray(raw)) return [];
  const out: SchemaElement[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (obj.t === 'p') {
      const ptsRaw = Array.isArray(obj.pts) ? obj.pts : [];
      const p: [number, number][] = ptsRaw.map((pt) => {
        const po = pt as { x?: number; y?: number };
        return [Number(po.x) || 0, Number(po.y) || 0];
      });
      if (p.length > 0) {
        out.push({
          t: 'p',
          c: obj.c === 'c' ? 'c' : 'f',
          p,
          ...(typeof obj.l === 'string' && obj.l ? { l: obj.l } : {}),
        });
      }
    } else if (obj.t === 'v') {
      out.push({
        t: 'v',
        x: Number(obj.x) || 0,
        y: Number(obj.y) || 0,
        ...(typeof obj.c === 'string' && obj.c ? { c: obj.c } : {}),
      });
    } else if (obj.t === 't') {
      out.push({
        t: 't',
        x: Number(obj.x) || 0,
        y: Number(obj.y) || 0,
        s: typeof obj.s === 'string' ? obj.s : '',
        r: Number(obj.r) || 0,
      });
    }
  }
  return out;
}

function decodeProjectData(raw: unknown): ProjectData {
  if (!raw || typeof raw !== 'object') return createBaseData();
  const s = raw as Partial<ProjectData>;
  return {
    L: Array.isArray(s.L) ? s.L : [],
    C: Array.isArray(s.C) ? s.C : createBaseData().C,
    X: Array.isArray(s.X) ? s.X : [],
    O: Array.isArray(s.O) && s.O.length > 0 ? s.O : createDefaultOutlets(),
    ok: s.ok && typeof s.ok === 'object' ? s.ok : {},
    prefs: { ...DEFAULT_PREFS, ...(s.prefs || {}) },
  };
}

function toMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (val && typeof val === 'object' && 'seconds' in (val as Record<string, unknown>)) {
    return Number((val as { seconds: number }).seconds) * 1000;
  }
  return Date.now();
}

/**
 * One-time ultra-light read: fetches user pointer (lastProjectId) + up to 20 saved projects.
 * Zero real-time listeners, zero polling.
 */
export async function fetchUserProjectsAndResume(uid: string): Promise<{
  projects: SavedCloudProject[];
  lastProjectId: string | null;
}> {
  const userMetaPath = `users/${uid}`;
  const projectsPath = `users/${uid}/projects`;

  let lastProjectId: string | null = null;
  try {
    const metaSnap = await getDoc(doc(db, 'users', uid));
    if (metaSnap.exists()) {
      const data = metaSnap.data() as { lastProjectId?: string };
      if (typeof data.lastProjectId === 'string' && data.lastProjectId) {
        lastProjectId = data.lastProjectId;
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, userMetaPath);
  }

  try {
    const q = query(
      collection(db, 'users', uid, 'projects'),
      where('ownerId', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    const projects: SavedCloudProject[] = snap.docs
      .map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          id: d.id,
          name: typeof data.name === 'string' ? data.name : 'Projet sans nom',
          state: {
            D: decodeSchemaElements(data.schemaElements),
            S: decodeProjectData(data.projectData),
          },
          updatedAtMs: toMs(data.updatedAt),
          createdAtMs: toMs(data.createdAt),
        };
      })
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    return { projects, lastProjectId };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, projectsPath);
  }
}

/**
 * Saves a project + atomically updates users/{uid}.lastProjectId in a single batch write.
 * Minimal writes: strictly triggered on user action or explicit tab-hide flush when dirty.
 */
export async function saveProjectToCloud(
  uid: string,
  projectId: string,
  name: string,
  state: ProjectState,
  isNew: boolean
): Promise<string> {
  const safeId = sanitizeId(projectId);
  const safeName = (name.trim() || 'Projet sans nom').slice(0, 120);
  const projPath = `users/${uid}/projects/${safeId}`;

  const projectRef = doc(db, 'users', uid, 'projects', safeId);
  const metaRef = doc(db, 'users', uid);

  const sanitizedData = stripUndefined({
    L: Array.isArray(state.S.L) ? state.S.L : [],
    C: Array.isArray(state.S.C) ? state.S.C : [],
    X: Array.isArray(state.S.X) ? state.S.X : [],
    O: Array.isArray(state.S.O) ? state.S.O : [],
    ok: state.S.ok && typeof state.S.ok === 'object' ? state.S.ok : {},
    prefs: {
      ...DEFAULT_PREFS,
      ...(state.S.prefs || {}),
      projectName: safeName,
    },
  });

  const payload = {
    ownerId: uid,
    name: safeName,
    schemaElements: stripUndefined(encodeSchemaElements(state.D)),
    projectData: sanitizedData,
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    if (isNew) {
      batch.set(projectRef, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    } else {
      batch.update(projectRef, payload);
    }
    batch.set(
      metaRef,
      {
        ownerId: uid,
        lastProjectId: safeId,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    await batch.commit();
    return safeId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, projPath);
  }
}

/**
 * Lightweight single-doc pointer update when switching active project on any device.
 */
export async function updateLastProjectPointer(
  uid: string,
  projectId: string
): Promise<void> {
  const safeId = sanitizeId(projectId);
  const path = `users/${uid}`;
  try {
    const batch = writeBatch(db);
    batch.set(
      doc(db, 'users', uid),
      {
        ownerId: uid,
        lastProjectId: safeId,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCloudProject(
  uid: string,
  projectId: string,
  fallbackLastProjectId?: string | null
): Promise<void> {
  const safeId = sanitizeId(projectId);
  const path = `users/${uid}/projects/${safeId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'users', uid, 'projects', safeId));
    if (fallbackLastProjectId) {
      batch.set(
        doc(db, 'users', uid),
        {
          ownerId: uid,
          lastProjectId: sanitizeId(fallbackLastProjectId),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
    await batch.commit();
    if (!fallbackLastProjectId) {
      await deleteDoc(doc(db, 'users', uid)).catch(() => {
        // optional cleanup; ignore if absent
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
