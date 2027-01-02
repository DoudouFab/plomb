import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Cloud,
  Copy,
  Download,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  List,
  RotateCcw,
  Save,
  ShoppingCart,
  Store,
} from 'lucide-react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import { Builder3DView } from './components/Builder3DView';
import { CatalogView } from './components/CatalogView';
import { LinesView } from './components/LinesView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ProjectsModal } from './components/ProjectsModal';
import { ReferencePhotoModal } from './components/ReferencePhotoModal';
import { SchemaEditor } from './components/SchemaEditor';
import { ShoppingListView } from './components/ShoppingListView';
import { loadCatalog, saveCatalog } from './data/catalog';
import {
  STORAGE_KEY_CATALOG,
  computeAuditSummary,
  createDefaultProject,
  loadProject,
  saveProject,
} from './data/defaultSchema';
import { auth, googleProvider } from './firebase';
import {
  SavedCloudProject,
  deleteCloudProject,
  fetchUserProjectsAndResume,
  loadLocalActiveProjectId,
  saveLocalActiveProjectId,
  saveProjectToCloud,
  updateLastProjectPointer,
} from './services/cloudProjects';
import { BuilderNetwork } from './types/builder3d';
import { AppTab, CatalogItem, DEFAULT_PREFS, ProjectState } from './types/plumbing';
import {
  createEmptyNetwork,
  createStarterNetwork,
  loadBuilderNetwork,
  mergeBuilderIntoProjectState,
  projectBuilderToSchema,
  saveBuilderNetwork,
  syncSchemaChangesToBuilder,
} from './utils/builder3dLayout';
import {
  exportProjectJson,
  parseImportedProjectJson,
  serializeProjectJson,
} from './utils/export';

export default function App() {
  const [state, setState] = useState<ProjectState>(() => loadProject());
  const [builderNetwork, setBuilderNetwork] = useState<BuilderNetwork>(() =>
    loadBuilderNetwork()
  );
  const [catalog, setCatalog] = useState<CatalogItem[]>(() =>
    loadCatalog(STORAGE_KEY_CATALOG)
  );
  const [history, setHistory] = useState<ProjectState[]>([]);
  const [future, setFuture] = useState<ProjectState[]>([]);
  const [builderHistory, setBuilderHistory] = useState<BuilderNetwork[]>([]);
  const [activeTab, setActiveTab] = useState<AppTab>('plan');
  const [highlightedLineId, setHighlightedLineId] = useState<string | null>(null);
  const [focusLineId, setFocusLineId] = useState<string | null>(null);
  const [showReference, setShowReference] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmBlank, setConfirmBlank] = useState(false);
  const [notice, setNotice] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null);
  const [showProjects, setShowProjects] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [cloudProjects, setCloudProjects] = useState<SavedCloudProject[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(() =>
    loadLocalActiveProjectId()
  );
  const [isDirty, setIsDirty] = useState(false);
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const resumedUidRef = useRef<string | null>(null);
  const stateRef = useRef(state);
  const builderRef = useRef(builderNetwork);
  const dirtyRef = useRef(isDirty);
  const activeIdRef = useRef(activeProjectId);
  const userRef = useRef<User | null>(user);

  stateRef.current = state;
  builderRef.current = builderNetwork;
  dirtyRef.current = isDirty;
  activeIdRef.current = activeProjectId;
  userRef.current = user;

  useEffect(() => {
    saveProject(state);
  }, [state]);

  useEffect(() => {
    saveBuilderNetwork(builderNetwork);
  }, [builderNetwork]);

  useEffect(() => {
    saveLocalActiveProjectId(activeProjectId);
  }, [activeProjectId]);

  useEffect(() => {
    saveCatalog(STORAGE_KEY_CATALOG, catalog);
  }, [catalog]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 3500);
    return () => clearTimeout(t);
  }, [notice]);

  const loadCloudAndResume = useCallback(async (uid: string, applyResume: boolean) => {
    setCloudBusy(true);
    setCloudError(null);
    try {
      const { projects, lastProjectId } = await fetchUserProjectsAndResume(uid);
      setCloudProjects(projects);
      if (applyResume && projects.length > 0) {
        const target =
          (lastProjectId ? projects.find((p) => p.id === lastProjectId) : undefined) ||
          projects[0];
        if (target) {
          setState(target.state);
          setActiveProjectId(target.id);
          setHistory([]);
          setFuture([]);
          setIsDirty(false);
          setNotice({
            text: `Projet repris : « ${target.name} ».`,
            tone: 'ok',
          });
        }
      }
    } catch (err) {
      setCloudError(
        err instanceof Error
          ? err.message
          : 'Impossible de charger les projets cloud.'
      );
    } finally {
      setCloudBusy(false);
    }
  }, []);

  // Auth listener: single one-time cloud resume read on sign-in (ZERO onSnapshot listeners)
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser && resumedUidRef.current !== nextUser.uid) {
        resumedUidRef.current = nextUser.uid;
        void loadCloudAndResume(nextUser.uid, true);
      } else if (!nextUser) {
        resumedUidRef.current = null;
        setCloudProjects([]);
        setIsDirty(false);
      }
    });
    return unsub;
  }, [loadCloudAndResume]);

  // Single minimal flush when leaving/hiding tab ONLY if user is signed in & dirty
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState !== 'hidden') return;
      const u = userRef.current;
      const pid = activeIdRef.current;
      if (!u || !pid || !dirtyRef.current) return;
      const s = stateRef.current;
      const pName = s.S.prefs?.projectName ?? DEFAULT_PREFS.projectName ?? 'Mon projet';
      dirtyRef.current = false;
      setIsDirty(false);
      void saveProjectToCloud(u.uid, pid, pName, s, false).catch(() => {
        dirtyRef.current = true;
      });
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  const audit = useMemo(() => computeAuditSummary(state), [state]);
  const projectName = state.S.prefs?.projectName ?? DEFAULT_PREFS.projectName ?? '';

  const handleCommit = useCallback(
    (next: ProjectState, pushHistory = false) => {
      const prev = stateRef.current;
      if (pushHistory) {
        setHistory((h) => [...h.slice(-79), prev]);
        setFuture([]);
      }
      setState(next);
      // Sync 2D schema / lines / collectors / outlets edits back into the linked 3D network
      const synced3d = syncSchemaChangesToBuilder(builderRef.current, prev, next);
      if (synced3d) {
        setBuilderNetwork(synced3d);
      }
      if (userRef.current) setIsDirty(true);
    },
    []
  );

  const handleBuilderNetworkChange = useCallback((nextNet: BuilderNetwork) => {
    setBuilderNetwork(nextNet);
    const { nextState } = projectBuilderToSchema(stateRef.current, nextNet);
    setState(nextState);
    if (userRef.current) setIsDirty(true);
  }, []);

  const handleChangeSchemaSpacing = useCallback((rawX: number, rawY: number, linked?: boolean) => {
    const clamp = (v: number) => Math.max(0.65, Math.min(3.5, Math.round(v * 100) / 100));
    const nextX = clamp(rawX);
    const nextY = clamp(rawY);
    const cur = stateRef.current;
    const legacyPrev = clamp(Number(cur.S.prefs?.schemaSpacing) || 1);
    const prevX = clamp(Number(cur.S.prefs?.schemaSpacingX) || legacyPrev);
    const prevY = clamp(Number(cur.S.prefs?.schemaSpacingY) || legacyPrev);
    const nextLinked = linked ?? (cur.S.prefs?.schemaSpacingLinked ?? true);
    const withPref: ProjectState = {
      ...cur,
      S: {
        ...cur.S,
        prefs: {
          ...DEFAULT_PREFS,
          ...(cur.S.prefs || {}),
          schemaSpacing: Math.round(((nextX + nextY) / 2) * 100) / 100,
          schemaSpacingX: nextX,
          schemaSpacingY: nextY,
          schemaSpacingLinked: nextLinked,
        },
      },
    };
    if (builderRef.current.nodes.length > 0) {
      const { nextState } = projectBuilderToSchema(withPref, builderRef.current);
      setState(nextState);
    } else if (Math.abs(nextX - prevX) > 0.001 || Math.abs(nextY - prevY) > 0.001) {
      // Scale standalone 2D schema coordinates independently along X and Y past the legend
      const ratioX = nextX / prevX;
      const ratioY = nextY / prevY;
      const originX = 90;
      const originY = 145;
      const snap = (v: number) => Math.round(v / 5) * 5;
      const isLegendEl = (x: number, y: number) => x <= 295 && y <= 120;
      const scaledD = withPref.D.map((el) => {
        if (el.t === 'p') {
          if (el.p.every(([px, py]) => isLegendEl(px, py))) return el;
          return {
            ...el,
            p: el.p.map(([px, py]): [number, number] => [
              snap(originX + (px - originX) * ratioX),
              snap(originY + (py - originY) * ratioY),
            ]),
          };
        }
        if (isLegendEl(el.x, el.y)) return el;
        return {
          ...el,
          x: snap(originX + (el.x - originX) * ratioX),
          y: snap(originY + (el.y - originY) * ratioY),
        };
      });
      const scaledO = (withPref.S.O || []).map((o) => ({
        ...o,
        x: snap(originX + (o.x - originX) * ratioX),
        y: snap(originY + (o.y - originY) * ratioY),
      }));
      setState({
        ...withPref,
        D: scaledD,
        S: { ...withPref.S, O: scaledO },
      });
    } else {
      setState(withPref);
    }
    if (userRef.current) setIsDirty(true);
  }, []);

  const handleUndo = useCallback(() => {
    setHistory((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      const cur = stateRef.current;
      setFuture((f) => [...f.slice(-79), cur]);
      setState(last);
      const synced3d = syncSchemaChangesToBuilder(builderRef.current, cur, last);
      if (synced3d) setBuilderNetwork(synced3d);
      return prev.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setFuture((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[prev.length - 1];
      const cur = stateRef.current;
      setHistory((h) => [...h.slice(-79), cur]);
      setState(next);
      const synced3d = syncSchemaChangesToBuilder(builderRef.current, cur, next);
      if (synced3d) setBuilderNetwork(synced3d);
      return prev.slice(0, -1);
    });
  }, []);

  // Global Ctrl+Z / Cmd+Z undo (and Ctrl+Y / Shift+Ctrl+Z redo) outside 3D mode (3D handles its own stack)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (activeTab === 'builder3d') return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if ((k === 'z' && e.shiftKey) || k === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab, handleUndo, handleRedo]);

  const handleJumpToLine = useCallback((lineId: string) => {
    setHighlightedLineId(lineId);
    setActiveTab('lignes');
  }, []);

  const handleLocateOnSchema = useCallback((lineId: string) => {
    setFocusLineId(lineId);
    setActiveTab('plan');
  }, []);

  const handleProjectNameChange = (name: string) => {
    setState((prev) => ({
      ...prev,
      S: {
        ...prev.S,
        prefs: {
          ...DEFAULT_PREFS,
          ...(prev.S.prefs || {}),
          projectName: name,
        },
      },
    }));
    setBuilderNetwork((prev) => ({ ...prev, name }));
    if (userRef.current) setIsDirty(true);
  };

  const handleSignIn = async () => {
    setCloudError(null);
    setCloudBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setCloudError(
        err instanceof Error ? err.message : 'Connexion Google annulée ou refusée.'
      );
    } finally {
      setCloudBusy(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setNotice({ text: 'Déconnecté du cloud.', tone: 'ok' });
  };

  const handleSaveCurrentToCloud = async () => {
    if (!user) {
      setShowProjects(true);
      return;
    }
    setCloudBusy(true);
    setCloudError(null);
    try {
      const existsInCloud = Boolean(
        activeProjectId && cloudProjects.some((p) => p.id === activeProjectId)
      );
      const targetId = existsInCloud && activeProjectId ? activeProjectId : `proj_${Date.now()}`;
      const savedId = await saveProjectToCloud(
        user.uid,
        targetId,
        projectName,
        state,
        !existsInCloud
      );
      setActiveProjectId(savedId);
      setIsDirty(false);
      const now = Date.now();
      setCloudProjects((prev) => {
        const entry: SavedCloudProject = {
          id: savedId,
          name: projectName,
          state,
          updatedAtMs: now,
          createdAtMs: prev.find((p) => p.id === savedId)?.createdAtMs ?? now,
        };
        const rest = prev.filter((p) => p.id !== savedId);
        return [entry, ...rest];
      });
      setNotice({ text: 'Projet enregistré dans le cloud.', tone: 'ok' });
    } catch (err) {
      setCloudError(
        err instanceof Error ? err.message : 'Erreur lors de la sauvegarde cloud.'
      );
    } finally {
      setCloudBusy(false);
    }
  };

  const handleSaveAsNewCloud = async (name: string) => {
    if (!user) return;
    setCloudBusy(true);
    setCloudError(null);
    try {
      const newId = `proj_${Date.now()}`;
      const nextState: ProjectState = {
        ...state,
        S: {
          ...state.S,
          prefs: {
            ...DEFAULT_PREFS,
            ...(state.S.prefs || {}),
            projectName: name,
          },
        },
      };
      await saveProjectToCloud(user.uid, newId, name, nextState, true);
      setState(nextState);
      setActiveProjectId(newId);
      setIsDirty(false);
      const now = Date.now();
      setCloudProjects((prev) => [
        { id: newId, name, state: nextState, updatedAtMs: now, createdAtMs: now },
        ...prev,
      ]);
      setNotice({ text: `Enregistré sous « ${name} ».`, tone: 'ok' });
    } catch (err) {
      setCloudError(err instanceof Error ? err.message : 'Erreur de création.');
    } finally {
      setCloudBusy(false);
    }
  };

  const handleCreateFreshCloud = async (name: string) => {
    if (!user) return;
    setCloudBusy(true);
    setCloudError(null);
    try {
      const newId = `proj_${Date.now()}`;
      const fresh = createDefaultProject();
      fresh.S.prefs = { ...DEFAULT_PREFS, projectName: name };
      await saveProjectToCloud(user.uid, newId, name, fresh, true);
      setState(fresh);
      setActiveProjectId(newId);
      setHistory([]);
      setFuture([]);
      setIsDirty(false);
      const now = Date.now();
      setCloudProjects((prev) => [
        { id: newId, name, state: fresh, updatedAtMs: now, createdAtMs: now },
        ...prev,
      ]);
      setShowProjects(false);
      setNotice({ text: `Nouveau projet « ${name} » créé.`, tone: 'ok' });
    } catch (err) {
      setCloudError(err instanceof Error ? err.message : 'Erreur de création.');
    } finally {
      setCloudBusy(false);
    }
  };

  const handleOpenCloudProject = async (project: SavedCloudProject) => {
    if (!user) return;
    setCloudBusy(true);
    setCloudError(null);
    try {
      // Save unsaved edits on previous project before switching
      if (activeProjectId && activeProjectId !== project.id && isDirty) {
        await saveProjectToCloud(user.uid, activeProjectId, projectName, state, false);
      }
      await updateLastProjectPointer(user.uid, project.id);
      setState(project.state);
      setActiveProjectId(project.id);
      setHistory([]);
      setFuture([]);
      setIsDirty(false);
      setShowProjects(false);
      setNotice({ text: `Ouvert : « ${project.name} ».`, tone: 'ok' });
    } catch (err) {
      setCloudError(err instanceof Error ? err.message : 'Erreur à l’ouverture.');
    } finally {
      setCloudBusy(false);
    }
  };

  const handleDuplicateCloudProject = async (project: SavedCloudProject) => {
    if (!user) return;
    setCloudBusy(true);
    setCloudError(null);
    try {
      const copyId = `proj_${Date.now()}`;
      const copyName = `${project.name} (copie)`;
      const copyState: ProjectState = {
        ...project.state,
        S: {
          ...project.state.S,
          prefs: {
            ...DEFAULT_PREFS,
            ...(project.state.S.prefs || {}),
            projectName: copyName,
          },
        },
      };
      await saveProjectToCloud(user.uid, copyId, copyName, copyState, true);
      const now = Date.now();
      setCloudProjects((prev) => [
        { id: copyId, name: copyName, state: copyState, updatedAtMs: now, createdAtMs: now },
        ...prev,
      ]);
      setNotice({ text: `Dupliqué : « ${copyName} ».`, tone: 'ok' });
    } catch (err) {
      setCloudError(err instanceof Error ? err.message : 'Erreur de duplication.');
    } finally {
      setCloudBusy(false);
    }
  };

  const handleDeleteCloudProject = async (projectId: string) => {
    if (!user) return;
    setCloudBusy(true);
    setCloudError(null);
    try {
      const remaining = cloudProjects.filter((p) => p.id !== projectId);
      const fallback = remaining[0]?.id || null;
      await deleteCloudProject(user.uid, projectId, fallback);
      setCloudProjects(remaining);
      if (activeProjectId === projectId) {
        if (remaining[0]) {
          setState(remaining[0].state);
          setActiveProjectId(remaining[0].id);
        } else {
          setActiveProjectId(null);
        }
        setIsDirty(false);
      }
      setNotice({ text: 'Projet supprimé du cloud.', tone: 'ok' });
    } catch (err) {
      setCloudError(err instanceof Error ? err.message : 'Erreur de suppression.');
    } finally {
      setCloudBusy(false);
    }
  };

  const handleSaveJson = useCallback(() => {
    const filename = exportProjectJson(stateRef.current, builderRef.current);
    setNotice({ text: `Fichier « ${filename} » exporté (2D + 3D).`, tone: 'ok' });
  }, []);

  const handleCopyJson = useCallback(async () => {
    const raw = serializeProjectJson(stateRef.current, builderRef.current);
    try {
      await navigator.clipboard.writeText(raw);
      setNotice({ text: 'JSON complet (2D + 3D) copié dans le presse-papiers.', tone: 'ok' });
    } catch {
      const filename = exportProjectJson(stateRef.current, builderRef.current);
      setNotice({
        text: `Copie impossible — fichier « ${filename} » téléchargé.`,
        tone: 'ok',
      });
    }
  }, []);

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const imported = parseImportedProjectJson(text);
      setHistory((prev) => [...prev.slice(-79), state]);
      setFuture([]);
      setState(imported.state);
      if (imported.builderNetwork) {
        setBuilderNetwork(imported.builderNetwork);
      }
      setNotice({
        text: imported.builderNetwork
          ? `Fichier « ${file.name} » chargé (2D + 3D).`
          : `Fichier « ${file.name} » chargé.`,
        tone: 'ok',
      });
    } catch (err) {
      setNotice({
        text:
          err instanceof Error
            ? err.message
            : 'Fichier illisible : choisissez un .json enregistré avec cet outil.',
        tone: 'err',
      });
    }
  };

  const handleResetProject = () => {
    setHistory((prev) => [...prev.slice(-79), state]);
    setFuture([]);
    setBuilderHistory([]);
    setState(createDefaultProject());
    setBuilderNetwork(createStarterNetwork());
    setConfirmReset(false);
    setNotice({ text: 'Schéma et exemple 3D d’origine restaurés.', tone: 'ok' });
  };

  const handleStartBlankProject = useCallback(() => {
    const empty3d = createEmptyNetwork('Nouveau projet');
    setHistory((prev) => [...prev.slice(-79), stateRef.current]);
    setFuture([]);
    setBuilderHistory([]);
    setState({
      D: [],
      S: {
        L: [],
        C: [],
        X: [],
        O: [],
        ok: {},
        prefs: { ...DEFAULT_PREFS, projectName: 'Nouveau projet' },
      },
    });
    setBuilderNetwork(empty3d);
    saveBuilderNetwork(empty3d);
    setActiveProjectId(null);
    setConfirmBlank(false);
    setNotice({ text: 'Nouveau projet vierge créé (2D et 3D remis à 0).', tone: 'ok' });
  }, []);

  const handleExportBuilderToProject = useCallback(
    (network: BuilderNetwork) => {
      const { nextState, addedLines, addedCollectors, addedOutlets } =
        mergeBuilderIntoProjectState(stateRef.current, network);
      setHistory((prev) => [...prev.slice(-79), stateRef.current]);
      setFuture([]);
      setState(nextState);
      if (userRef.current) setIsDirty(true);
      setActiveTab('courses');
      setNotice({
        text: `3D importé : ${addedLines} ligne(s), ${addedCollectors} collecteur(s), ${addedOutlets} point(s).`,
        tone: 'ok',
      });
    },
    []
  );

  const handleProjectBuilderToSchema = useCallback(
    (network: BuilderNetwork) => {
      const { nextState, pipeCount, collectorCount, outletCount } =
        projectBuilderToSchema(stateRef.current, network);
      setHistory((prev) => [...prev.slice(-79), stateRef.current]);
      setFuture([]);
      setState(nextState);
      if (userRef.current) setIsDirty(true);
      setActiveTab('plan');
      setNotice({
        text: `3D transcrit en schéma 2D : ${pipeCount} tronçon(s), ${collectorCount} collecteur(s), ${outletCount} point(s) (Annuler possible).`,
        tone: 'ok',
      });
    },
    []
  );

  const navItems: { id: AppTab; label: string; shortLabel: string; icon: React.ReactNode }[] = [
    { id: 'plan', label: 'Schéma', shortLabel: 'Schéma', icon: <Layers className="w-4 h-4" /> },
    { id: 'builder3d', label: 'Création 3D', shortLabel: '3D', icon: <Box className="w-4 h-4" /> },
    { id: 'lignes', label: 'Lignes', shortLabel: 'Lignes', icon: <List className="w-4 h-4" /> },
    { id: 'courses', label: 'Liste d’achat', shortLabel: 'Achats', icon: <ShoppingCart className="w-4 h-4" /> },
    { id: 'catalogue', label: 'Catalogue', shortLabel: 'Catal.', icon: <Store className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-[#F8FAFC] text-[#0F172A] lg:overflow-hidden print-full">
      {/* Top Bar Contract: 3 zones separated cleanly, mobile-compact */}
      <header className="no-print flex items-center justify-between gap-3 lg:gap-8 px-3 sm:px-6 h-14 bg-white border-b border-slate-200 shrink-0">
        <button
          type="button"
          onClick={() => setActiveTab('plan')}
          className="text-base sm:text-lg font-bold tracking-tight text-[#0F2F57] whitespace-nowrap shrink-0 cursor-pointer"
        >
          PlombPlan
        </button>

        <nav className="hidden lg:flex items-center gap-7 h-full">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`relative h-full inline-flex items-center text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active ? 'text-[#174A86]' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
                {active && (
                  <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#174A86]" />
                )}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setShowReference(true)}
            className="h-full inline-flex items-center text-sm font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            Croquis
          </button>
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <PWAInstallButton />
          <button
            type="button"
            onClick={() => setShowProjects(true)}
            className="relative inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Projets synchronisés (cloud)"
          >
            <Cloud className={`w-3.5 h-3.5 ${user ? 'text-emerald-600' : 'text-slate-500'}`} />
            <span className="hidden sm:inline">Projets</span>
            {user && isDirty && (
              <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-amber-500" />
            )}
          </button>
          <button
            type="button"
            onClick={user ? handleSaveCurrentToCloud : handleSaveJson}
            disabled={cloudBusy}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 text-xs font-medium text-white bg-[#174A86] rounded-md hover:bg-[#123c6e] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title={user ? 'Sauver dans le cloud' : 'Enregistrer en .json'}
          >
            <Save className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{user ? 'Sauver' : 'Enregistrer'}</span>
          </button>
        </div>
      </header>

      {/* Compact secondary file utility strip */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 py-1.5 bg-slate-50 border-b border-slate-200 text-xs shrink-0">
        <div className="flex flex-wrap items-center gap-3 text-slate-600">
          <input
            type="text"
            value={projectName}
            onChange={(e) => handleProjectNameChange(e.target.value)}
            aria-label="Nom du projet"
            className="w-44 sm:w-52 px-1.5 py-0.5 text-xs font-medium text-slate-800 bg-transparent border border-transparent hover:border-slate-200 focus:bg-white focus:border-[#174A86] rounded focus:outline-none"
          />
          <span className="text-slate-300">|</span>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 hover:text-slate-900 font-medium whitespace-nowrap cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            Ouvrir un .json
          </button>
          <span className="text-slate-300">|</span>
          <button
            type="button"
            onClick={handleSaveJson}
            className="inline-flex items-center gap-1.5 text-[#174A86] hover:text-[#123c6e] font-medium whitespace-nowrap cursor-pointer"
            title="Télécharger le projet complet (schéma 2D + réseau 3D) en .json"
          >
            <Download className="w-3.5 h-3.5" />
            Exporter .json
          </button>
          <button
            type="button"
            onClick={handleCopyJson}
            className="inline-flex items-center gap-1.5 hover:text-slate-900 font-medium whitespace-nowrap cursor-pointer"
            title="Copier le JSON complet (2D + 3D) dans le presse-papiers"
          >
            <Copy className="w-3.5 h-3.5" />
            Copier JSON
          </button>
          <span className="text-slate-300">|</span>
          {!confirmReset && !confirmBlank ? (
            <>
              <button
                type="button"
                onClick={() => setConfirmBlank(true)}
                className="inline-flex items-center gap-1.5 text-slate-700 hover:text-[#174A86] font-medium whitespace-nowrap cursor-pointer"
                title="Créer un projet totalement vierge"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Repartir de 0
              </button>
              <span className="text-slate-300">|</span>
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 hover:text-slate-900 whitespace-nowrap cursor-pointer"
              >
                Schéma d’origine
              </button>
            </>
          ) : confirmBlank ? (
            <span className="inline-flex items-center gap-2">
              <span className="text-amber-800 font-medium">Repartir de 0 ?</span>
              <button
                type="button"
                onClick={handleStartBlankProject}
                className="text-red-700 font-semibold hover:underline cursor-pointer"
              >
                Confirmer
              </button>
              <button
                type="button"
                onClick={() => setConfirmBlank(false)}
                className="text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                Annuler
              </button>
            </span>
          ) : (
            <span className="inline-flex items-center gap-2">
              <span className="text-amber-800 font-medium">Réinitialiser le projet ?</span>
              <button
                type="button"
                onClick={handleResetProject}
                className="text-red-700 font-semibold hover:underline cursor-pointer"
              >
                Confirmer
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                Annuler
              </button>
            </span>
          )}
        </div>

        <div className="flex items-center gap-3">
          {notice ? (
            <span
              className={
                notice.tone === 'err'
                  ? 'text-red-700 font-medium'
                  : 'text-emerald-700 font-medium'
              }
            >
              {notice.text}
            </span>
          ) : (
            <span className="text-slate-500 font-mono tabular-nums whitespace-nowrap">
              {audit.totalMeters} m · {audit.collectorsCount} collecteurs · {audit.valvesStandalone}{' '}
              vanne{audit.valvesStandalone > 1 ? 's' : ''} séparée{audit.valvesStandalone > 1 ? 's' : ''} ·{' '}
              {audit.outletsConfigured}/{audit.outletsTotal} points
            </span>
          )}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={handleImportFile}
        />
      </div>

      {/* Active workspace */}
      <main className="flex-1 flex flex-col lg:min-h-0 lg:overflow-hidden pb-16 lg:pb-0 print-full">
        {activeTab === 'plan' && (
          <SchemaEditor
            state={state}
            audit={audit}
            catalog={catalog}
            canUndo={history.length > 0}
            canRedo={future.length > 0}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onCommit={handleCommit}
            onJumpToLine={handleJumpToLine}
            onOpenReference={() => setShowReference(true)}
            onRestoreDefault={handleResetProject}
            focusLineId={focusLineId}
            onClearFocusLine={() => setFocusLineId(null)}
            schemaSpacingX={state.S.prefs?.schemaSpacingX ?? state.S.prefs?.schemaSpacing ?? 1}
            schemaSpacingY={state.S.prefs?.schemaSpacingY ?? state.S.prefs?.schemaSpacing ?? 1}
            schemaSpacingLinked={state.S.prefs?.schemaSpacingLinked ?? true}
            onChangeSchemaSpacing={handleChangeSchemaSpacing}
          />
        )}

        {activeTab === 'builder3d' && (
          <Builder3DView
            network={builderNetwork}
            onChangeNetwork={handleBuilderNetworkChange}
            history={builderHistory}
            onChangeHistory={setBuilderHistory}
            onResetToEmpty={handleStartBlankProject}
            onExportToProject={handleExportBuilderToProject}
            onProjectToSchema={handleProjectBuilderToSchema}
            onExportJson={handleSaveJson}
          />
        )}

        {activeTab === 'lignes' && (
          <LinesView
            state={state}
            audit={audit}
            highlightedLineId={highlightedLineId}
            onClearHighlight={() => setHighlightedLineId(null)}
            onCommit={handleCommit}
            onLocateOnSchema={handleLocateOnSchema}
          />
        )}

        {activeTab === 'courses' && (
          <ShoppingListView
            state={state}
            audit={audit}
            catalog={catalog}
            onCommit={handleCommit}
            onOpenCatalog={() => setActiveTab('catalogue')}
          />
        )}

        {activeTab === 'catalogue' && (
          <CatalogView catalog={catalog} onChangeCatalog={setCatalog} />
        )}
      </main>

      {/* Smartphone bottom tab bar */}
      <nav
        className="no-print lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-slate-200 grid grid-cols-6 pt-1.5 pb-[max(0.45rem,env(safe-area-inset-bottom))]"
        aria-label="Navigation principale"
      >
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-medium transition-colors ${
                active ? 'text-[#174A86]' : 'text-slate-500'
              }`}
            >
              {item.icon}
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setShowReference(true)}
          className="flex flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-medium text-slate-500"
        >
          <ImageIcon className="w-4 h-4" />
          <span>Croquis</span>
        </button>
      </nav>

      <OfflineIndicator />

      <ReferencePhotoModal
        open={showReference}
        onClose={() => setShowReference(false)}
        audit={audit}
      />

      <ProjectsModal
        open={showProjects}
        user={user}
        authReady={authReady}
        activeProjectId={activeProjectId}
        activeProjectName={projectName}
        isDirty={isDirty}
        busy={cloudBusy}
        projects={cloudProjects}
        errorMsg={cloudError}
        onClose={() => setShowProjects(false)}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        onRefresh={() => {
          if (user) void loadCloudAndResume(user.uid, false);
        }}
        onSaveCurrent={handleSaveCurrentToCloud}
        onSaveAsNew={handleSaveAsNewCloud}
        onOpenProject={handleOpenCloudProject}
        onCreateNewProject={handleCreateFreshCloud}
        onDuplicateProject={handleDuplicateCloudProject}
        onDeleteProject={handleDeleteCloudProject}
      />
    </div>
  );
}
