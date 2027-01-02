import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  ChevronDown,
  ChevronUp,
  ClipboardList,
  CornerDownRight,
  Download,
  Flame,
  GitBranch,
  Layers,
  Link2,
  MoreHorizontal,
  Plus,
  RotateCcw,
  Scissors,
  ShoppingCart,
  ToggleRight,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {
  BUILDER_DIAMETERS,
  BuilderDiameter,
  BuilderNetwork,
  BuilderNode,
  BuilderNodeKind,
  DIR_KEYS,
  DIR_SHORT,
  DirKey,
  FittingConnectionMode,
  PortPlacement,
  START_FIXTURE_LABELS,
  StartFixtureType,
  TERMINAL_DEFAULT_DIAMETER,
  TERMINAL_FIXTURE_LABELS,
  TERMINAL_FIXTURE_SPEC,
  TerminalFixtureType,
  Vec3Tuple,
  isDualWaterFixture,
} from '../types/builder3d';
import { MOUNTING_LABELS, OutletMounting, TubeFinish, WaterType } from '../types/plumbing';
import {
  angleFromDirKey,
  angleFromOutVec,
  buildAutoRouteNodes,
  clampControlToDtu,
  computeBuilderBom,
  computeBuilderLayout,
  createBlankNetwork,
  createStarterNetwork,
  elbowOutVecFromAngle,
  findUpstreamTubeFinish,
  formatElbowAngleShort,
  getBreadcrumbPath,
  getDescendantIds,
  getDtuBendLimits,
  getRelativeDirOptions,
  hasFreeRot,
  connectPipesToCollector,
  connectTwoPorts,
  groupValvesIntoCollector,
  InsertOnTubeKind,
  insertNodeOnTube,
  nearestDirKey,
  normalizeAngleDeg,
  oppositeDir,
  perpendicularDirs,
  resolveCollectorOutletDir,
} from '../utils/builder3dLayout';
import {
  PlumbingMaterialLib,
  buildGizmoHandlesMesh,
  buildPlacementMesh,
  buildPortMarkerMesh,
  createPlumbingMaterials,
  disposeObjectTree,
} from './builder3d/plumbingModels3d';

interface Builder3DViewProps {
  network: BuilderNetwork;
  onChangeNetwork: (next: BuilderNetwork) => void;
  history: BuilderNetwork[];
  onChangeHistory: React.Dispatch<React.SetStateAction<BuilderNetwork[]>>;
  onResetToEmpty?: () => void;
  onExportToProject: (network: BuilderNetwork) => void;
  onProjectToSchema: (network: BuilderNetwork) => void;
  onExportJson?: () => void;
}

type AddKind = Exclude<BuilderNodeKind, 'compteur'>;
type CamPreset = 'iso' | 'front' | 'top';

const _targetVec = new THREE.Vector3();
const _camGoal = new THREE.Vector3();

export const Builder3DView: React.FC<Builder3DViewProps> = ({
  network,
  onChangeNetwork,
  history,
  onChangeHistory,
  onResetToEmpty,
  onExportToProject,
  onProjectToSchema,
  onExportJson,
}) => {
  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([]);
  const [activePortKey, setActivePortKey] = useState<string | null>(null);
  const [freeInsertMode, setFreeInsertMode] = useState(false);
  const [freeRot, setFreeRot] = useState<Vec3Tuple>({ x: 0, y: 0, z: 0 });
  const [linkMode, setLinkMode] = useState(false);
  const [linkPortKeys, setLinkPortKeys] = useState<string[]>([]);
  const [dockOpen, setDockOpen] = useState(true);
  const [editingNode, setEditingNode] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showBomModal, setShowBomModal] = useState(false);
  const [showBlankModal, setShowBlankModal] = useState(false);
  const [addKind, setAddKind] = useState<AddKind>('tube');

  // Form drafts for adding next piece
  const [tubeLen, setTubeLen] = useState<number>(2);
  const [tubeDia, setTubeDia] = useState<BuilderDiameter>('16');
  const [tubeFinish, setTubeFinish] = useState<TubeFinish>('gaine');
  const [waterType, setWaterType] = useState<WaterType>('f');
  const [nextDir, setNextDir] = useState<DirKey>('+z');
  const [elbowAngleDeg, setElbowAngleDeg] = useState<number>(0);
  const [reducedDia, setReducedDia] = useState<BuilderDiameter | ''>('');
  const [colWays, setColWays] = useState<number>(5);
  const [colOutletDir, setColOutletDir] = useState<DirKey>('+z');
  const [colInletGender, setColInletGender] = useState<'male' | 'femelle'>('femelle');
  const [colIntegrated, setColIntegrated] = useState<boolean>(true);
  const [termType, setTermType] = useState<TerminalFixtureType>('wc');
  const [termLabel, setTermLabel] = useState<string>('');
  const [termMounting, setTermMounting] = useState<OutletMounting>('apparent');
  const [termSchell, setTermSchell] = useState<boolean>(true);
  const [routeTargetKey, setRouteTargetKey] = useState<string>('');
  const [targetCollectorId, setTargetCollectorId] = useState<string>('');
  const [routeNotice, setRouteNotice] = useState<string | null>(null);
  const [dragHud, setDragHud] = useState<{ text: string; tone: 'ok' | 'warn' | 'limit' } | null>(null);
  const [pendingSnap, setPendingSnap] = useState<{
    tubeId: string;
    targetNodeId: string;
    targetPortIndex: number;
    targetLabel: string;
    targetPos: Vec3Tuple;
    distanceM: number;
  } | null>(null);
  const [blankStart, setBlankStart] = useState<StartFixtureType>('compteur_m_20_27');
  const [blankDia, setBlankDia] = useState<BuilderDiameter>('26');
  const [blankWater, setBlankWater] = useState<WaterType>('f');
  const [tubeMenu, setTubeMenu] = useState<{
    x: number;
    y: number;
    tubeId: string;
    t: number;
    distanceM: number;
    totalLen: number;
    diameter: BuilderDiameter;
  } | null>(null);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneGroupRef = useRef<THREE.Group | null>(null);
  const gizmoGroupRef = useRef<THREE.Group | null>(null);
  const matsRef = useRef<PlumbingMaterialLib | null>(null);
  const requestRenderRef = useRef<(() => void) | null>(null);
  const setCamGoalRef = useRef<((pos: THREE.Vector3, target: THREE.Vector3) => void) | null>(null);
  const focusSelectedRef = useRef<(() => void)>(() => {});
  const onPickRef = useRef<(nodeId: string | null, portKey: string | null, additive?: boolean) => void>(() => {});
  const onTubeContextMenuRef = useRef<
    (clientX: number, clientY: number, node: BuilderNode, t: number) => void
  >(() => {});
  const onCloseTubeMenuRef = useRef<() => void>(() => {});
  const camTargetRef = useRef<THREE.Vector3>(new THREE.Vector3(0, 0.5, 0));
  const networkRef = useRef(network);
  const layoutRef = useRef<ReturnType<typeof computeBuilderLayout> | null>(null);
  const onChangeNetworkRef = useRef(onChangeNetwork);
  const pushHistoryRef = useRef<(snapshot: BuilderNetwork) => void>(() => {});
  const undoRef = useRef<() => void>(() => {});
  const setPendingSnapRef = useRef(setPendingSnap);
  const setRouteNoticeRef = useRef(setRouteNotice);

  networkRef.current = network;
  onChangeNetworkRef.current = onChangeNetwork;
  setPendingSnapRef.current = setPendingSnap;
  setRouteNoticeRef.current = setRouteNotice;
  pushHistoryRef.current = (snapshot: BuilderNetwork) => {
    onChangeHistory((prev) => [...prev.slice(-39), snapshot]);
  };
  onCloseTubeMenuRef.current = () => {
    setTubeMenu(null);
  };
  onTubeContextMenuRef.current = (clientX, clientY, node, t) => {
    const mount = mountRef.current;
    if (!mount) return;
    const rect = mount.getBoundingClientRect();
    const menuW = 224;
    const menuH = 316;
    const localX = Math.max(8, Math.min(rect.width - menuW - 8, clientX - rect.left));
    const localY = Math.max(8, Math.min(rect.height - menuH - 8, clientY - rect.top));
    const totalLen = Math.max(0.16, Number(node.lengthM) || 1);
    const minSeg = Math.min(0.12, totalLen * 0.25);
    const distanceM = Math.max(
      minSeg,
      Math.min(totalLen - minSeg, Math.round(totalLen * t * 100) / 100)
    );
    setShowMoreMenu(false);
    setTubeMenu({
      x: localX,
      y: localY,
      tubeId: node.id,
      t,
      distanceM,
      totalLen,
      diameter: node.diameter,
    });
  };

  const resetTransientState = useCallback(() => {
    onChangeHistory([]);
    setSelectedNodeIds([]);
    setEditingNode(false);
    setActivePortKey(null);
    setRouteTargetKey('');
    setTargetCollectorId('');
    setRouteNotice(null);
    setTubeMenu(null);
    setLinkMode(false);
    setLinkPortKeys([]);
    setFreeInsertMode(false);
  }, [onChangeHistory]);

  // When parent resets network to empty (e.g., global "Repartir de 0"), clear 3D local UI state cleanly
  const prevNodesLenRef = useRef(network.nodes.length);
  useEffect(() => {
    if (network.nodes.length === 0 && prevNodesLenRef.current > 0) {
      setSelectedNodeIds([]);
      setEditingNode(false);
      setActivePortKey(null);
      setRouteTargetKey('');
      setTargetCollectorId('');
      setTubeMenu(null);
      setLinkMode(false);
      setLinkPortKeys([]);
      lastSyncedPortRef.current = '';
    }
    prevNodesLenRef.current = network.nodes.length;
  }, [network.nodes.length]);

  const layout = useMemo(() => computeBuilderLayout(network), [network]);
  layoutRef.current = layout;
  const bom = useMemo(() => computeBuilderBom(network), [network]);

  // Keep an active open port selected whenever the tree changes
  const activePort = useMemo(() => {
    if (activePortKey) {
      const found = layout.openPorts.find((p) => `${p.nodeId}:${p.portIndex}` === activePortKey);
      if (found) return found;
    }
    return layout.openPorts[0] || null;
  }, [layout.openPorts, activePortKey]);

  const selectedNodeIdSet = useMemo(() => new Set(selectedNodeIds), [selectedNodeIds]);
  const selectedNodes = useMemo(
    () => network.nodes.filter((n) => selectedNodeIdSet.has(n.id)),
    [network.nodes, selectedNodeIdSet]
  );
  const selectedNode = selectedNodes.length === 1 ? selectedNodes[0] : null;
  const selectedValves = useMemo(
    () => selectedNodes.filter((n) => n.kind === 'vanne'),
    [selectedNodes]
  );
  const selectedPipes = useMemo(
    () => selectedNodes.filter((n) => n.kind === 'tube'),
    [selectedNodes]
  );
  const collectorNodes = useMemo(
    () => network.nodes.filter((n) => n.kind === 'collecteur'),
    [network.nodes]
  );

  // Sync smart defaults when switching active port — keep the exact same tube (EF/EC, Ø, finish, direction) as upstream
  const activePortIdentity = activePort ? `${activePort.nodeId}:${activePort.portIndex}` : '';
  const lastSyncedPortRef = useRef<string>('');
  useEffect(() => {
    if (!activePort) return;
    const portChanged = lastSyncedPortRef.current !== activePortIdentity;
    if (portChanged) {
      lastSyncedPortRef.current = activePortIdentity;
      setWaterType(activePort.water);
      setTubeDia(activePort.diameter);
      const prevFinish = findUpstreamTubeFinish(network, activePort.nodeId);
      if (prevFinish) setTubeFinish(prevFinish);
      setNextDir(activePort.dir);
    }
    const validPerp = perpendicularDirs(activePort.dir);
    if (addKind === 'tube') {
      setNextDir(activePort.dir);
    } else if ((addKind === 'coude' || addKind === 'te') && !validPerp.includes(nextDir)) {
      setNextDir(validPerp[0]);
    }
    if (!validPerp.includes(colOutletDir)) {
      setColOutletDir(resolveCollectorOutletDir(activePort.dir));
    }
  }, [activePortIdentity, activePort?.dir, addKind]);

  const findPortByKey = useCallback(
    (key: string) => {
      const sep = key.lastIndexOf(':');
      if (sep < 0) return null;
      const nid = key.slice(0, sep);
      const idx = Number(key.slice(sep + 1));
      const pl = layout.byId.get(nid);
      return pl?.ports.find((p) => p.portIndex === idx) || null;
    },
    [layout.byId]
  );

  // Pick handler invoked from 3D raycast (Ctrl/Cmd + click enables multi-selection; Relier mode picks 2 ports)
  onPickRef.current = (nodeId, portKey, additive = false) => {
    setShowMoreMenu(false);
    if (linkMode) {
      if (portKey) {
        const picked = findPortByKey(portKey);
        if (!picked) return;
        if (picked.occupiedById || picked.connectedById) {
          setRouteNotice('Cette sortie est déjà raccordée — choisissez une sortie libre.');
          return;
        }
        setLinkPortKeys((prev) => {
          if (prev.includes(portKey)) return prev.filter((k) => k !== portKey);
          if (prev.length >= 2) return [prev[1], portKey];
          return [...prev, portKey];
        });
        return;
      }
      if (nodeId) {
        // Convenience: clicking the body of a piece in Relier mode grabs its first available port
        const pl = layout.byId.get(nodeId);
        const free =
          pl?.ports.find((p) => p.role === 'fixture_target' && !p.connectedById) ||
          pl?.ports.find((p) => !p.occupiedById && !p.connectedById);
        if (free) {
          const fk = `${free.nodeId}:${free.portIndex}`;
          setLinkPortKeys((prev) => {
            if (prev.includes(fk)) return prev.filter((k) => k !== fk);
            if (prev.length >= 2) return [prev[1], fk];
            return [...prev, fk];
          });
        }
      }
      return;
    }

    if (portKey && !additive) {
      const target = layout.fixtureTargets.find((p) => `${p.nodeId}:${p.portIndex}` === portKey);
      if (target) {
        setRouteTargetKey(portKey);
        setSelectedNodeIds([target.nodeId]);
        setEditingNode(false);
        setWaterType(target.water);
        const matchOpen = layout.openPorts.find((p) => p.water === target.water);
        if (matchOpen) setActivePortKey(`${matchOpen.nodeId}:${matchOpen.portIndex}`);
        setFreeInsertMode(false);
        setDockOpen(true);
        return;
      }
      const open = layout.openPorts.find((p) => `${p.nodeId}:${p.portIndex}` === portKey);
      if (open) {
        setActivePortKey(portKey);
        setSelectedNodeIds([]);
        setEditingNode(false);
        setFreeInsertMode(false);
        setDockOpen(true);
        return;
      }
    }
    if (nodeId) {
      if (additive) {
        setSelectedNodeIds((prev) => {
          const exists = prev.includes(nodeId);
          const next = exists ? prev.filter((id) => id !== nodeId) : [...prev, nodeId];
          setEditingNode(next.length > 0);
          return next;
        });
        setDockOpen(true);
        return;
      }
      setSelectedNodeIds([nodeId]);
      setEditingNode(true);
      const pl = layout.byId.get(nodeId);
      const freePort = pl?.ports.find(
        (p) => p.role !== 'fixture_target' && !p.occupiedById && !p.connectedById
      );
      if (freePort) {
        setActivePortKey(`${freePort.nodeId}:${freePort.portIndex}`);
      }
      setDockOpen(true);
    } else if (!additive) {
      setSelectedNodeIds([]);
      setEditingNode(false);
    }
  };

  // Keyboard shortcuts: Ctrl+Z undo, H toggle dock, F focus selected piece, Escape clear menu/selection/link
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowMoreMenu(false);
        setTubeMenu(null);
        setLinkMode(false);
        setLinkPortKeys([]);
        setSelectedNodeIds([]);
        setEditingNode(false);
        return;
      }
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === 'z' && !e.shiftKey) {
        e.preventDefault();
        undoRef.current();
        return;
      }
      if (k === 'h') {
        setDockOpen((v) => !v);
      } else if (k === 'f') {
        focusSelectedRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Initialize Three.js scene ONCE
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.setSize(mount.clientWidth || 800, mount.clientHeight || 520);
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xeef2f6);
    scene.fog = new THREE.Fog(0xeef2f6, 70, 220);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      42,
      (mount.clientWidth || 800) / Math.max(1, mount.clientHeight || 520),
      0.015,
      400
    );
    camera.position.set(5.5, 4.8, 7.6);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.enableRotate = true;
    controls.enableZoom = true;
    controls.zoomSpeed = 1.35;
    controls.enablePan = true;
    controls.screenSpacePanning = true;
    controls.panSpeed = 1.15;
    controls.minDistance = 0.06;
    controls.maxDistance = 180;
    // Allow orbiting freely above AND underneath pipes, water heaters & sinks
    controls.maxPolarAngle = Math.PI * 0.98;
    controls.minPolarAngle = 0.02;
    controls.target.set(0.6, 1.4, 0.4);
    controls.update();

    // Warm/cool studio 3-point lighting rig
    const hemi = new THREE.HemisphereLight(0xf1f5f9, 0x94a3b8, 0.9);
    scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff7ed, 2.0);
    key.position.set(9, 14, 8);
    key.castShadow = !isSoftwareGl;
    key.shadow.mapSize.width = 2048;
    key.shadow.mapSize.height = 2048;
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 48;
    const d = 16;
    key.shadow.camera.left = -d;
    key.shadow.camera.right = d;
    key.shadow.camera.top = d;
    key.shadow.camera.bottom = -d;
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.025;
    scene.add(key);

    const rim = new THREE.DirectionalLight(0xdbeafe, 0.75);
    rim.position.set(-10, 6, -9);
    scene.add(rim);

    // Materials & wide drafting floor (FrontSide so looking up from underneath stays unobstructed)
    const mats = createPlumbingMaterials(renderer.capabilities.getMaxAnisotropy());
    matsRef.current = mats;

    const floorGeo = new THREE.PlaneGeometry(100, 100);
    const floor = new THREE.Mesh(floorGeo, mats.floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.005;
    floor.receiveShadow = true;
    scene.add(floor);

    const gridHelper = new THREE.GridHelper(100, 100, 0x94a3b8, 0xd4dde8);
    gridHelper.position.y = 0;
    const gMat = gridHelper.material as THREE.Material;
    gMat.transparent = true;
    gMat.opacity = 0.55;
    scene.add(gridHelper);

    const modelGroup = new THREE.Group();
    scene.add(modelGroup);
    sceneGroupRef.current = modelGroup;

    const gizmoGroup = new THREE.Group();
    scene.add(gizmoGroup);
    gizmoGroupRef.current = gizmoGroup;

    // Dedicated lightweight highlight ring shown while dragging a tube endpoint near an open fitting
    const snapRingGroup = new THREE.Group();
    snapRingGroup.visible = false;
    const snapTorusGeo = new THREE.TorusGeometry(0.115, 0.016, 12, 32);
    const snapTorusMat = new THREE.MeshBasicMaterial({
      color: 0x059669,
      transparent: true,
      opacity: 0.92,
      depthTest: false,
    });
    const snapTorus = new THREE.Mesh(snapTorusGeo, snapTorusMat);
    snapTorus.renderOrder = 20;
    const snapCoreGeo = new THREE.SphereGeometry(0.055, 16, 12);
    const snapCoreMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.35,
      depthTest: false,
    });
    const snapCore = new THREE.Mesh(snapCoreGeo, snapCoreMat);
    snapCore.renderOrder = 19;
    snapRingGroup.add(snapTorus, snapCore);
    scene.add(snapRingGroup);

    // On-demand coalesced rendering + smooth camera damping
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let camAnimActive = false;
    const goalPos = new THREE.Vector3();
    const goalTarget = new THREE.Vector3();
    let lastTime = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function requestRender() {
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        renderDirty = false;
        const now = performance.now();
        const dt = Math.min(0.08, (now - lastTime) / 1000);
        lastTime = now;

        if (camAnimActive) {
          camera.position.x = THREE.MathUtils.damp(camera.position.x, goalPos.x, 7, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, goalPos.y, 7, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, goalPos.z, 7, dt);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, goalTarget.x, 7, dt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, goalTarget.y, 7, dt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, goalTarget.z, 7, dt);
          if (
            camera.position.distanceTo(goalPos) < 0.03 &&
            controls.target.distanceTo(goalTarget) < 0.02
          ) {
            camera.position.copy(goalPos);
            controls.target.copy(goalTarget);
            camAnimActive = false;
          }
        }

        controls.update();
        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (renderDirty || camAnimActive) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    requestRenderRef.current = requestRender;
    setCamGoalRef.current = (pos, target) => {
      goalPos.copy(pos);
      goalTarget.copy(target);
      if (isSoftwareGl) {
        camera.position.copy(pos);
        controls.target.copy(target);
        camAnimActive = false;
      } else {
        camAnimActive = true;
      }
      requestRender();
    };

    controls.addEventListener('change', requestRender);
    controls.addEventListener('start', () => {
      camAnimActive = false;
    });
    controls.addEventListener('change', () => {
      camTargetRef.current.copy(controls.target);
    });

    // Pointer picking + direct 3D gizmo dragging (rotate accessories, bend tubes, drag tube endpoints, move free pieces)
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const dragPlane = new THREE.Plane();
    const hitPoint = new THREE.Vector3();
    const camDir = new THREE.Vector3();
    let downX = 0;
    let downY = 0;
    let rightDownX = 0;
    let rightDownY = 0;
    let activeDrag:
      | null
      | {
          type: 'rotate' | 'bend' | 'endpoint' | 'move';
          nodeId: string;
          center: THREE.Vector3;
          inVec: { x: number; y: number; z: number };
          startSnapshot: BuilderNetwork;
          startPt: { x: number; y: number; z: number };
          endPt: { x: number; y: number; z: number };
          lastNetwork: BuilderNetwork;
          pointerId: number;
          rafPending: boolean;
          excludedIds?: Set<string>;
          snapCandidate?: {
            port: PortPlacement;
            label: string;
            distanceM: number;
            autoSnap: boolean;
          } | null;
        } = null;

    const updatePointer = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const snapAngle = (deg: number): number => {
      const snaps = [0, 45, 90, 135, 180, 225, 270, 315, 360];
      for (const s of snaps) {
        if (Math.abs(deg - s) <= 4) return s % 360;
      }
      return normalizeAngleDeg(deg);
    };

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
      if (e.button === 2) {
        rightDownX = e.clientX;
        rightDownY = e.clientY;
        return;
      }
      onCloseTubeMenuRef.current();
      if (e.button !== 0 || e.ctrlKey || e.metaKey) return;

      updatePointer(e);
      raycaster.setFromCamera(pointer, camera);

      const gHits = raycaster.intersectObjects(gizmoGroup.children, true);
      const gizmoHit = gHits.find((h) => typeof h.object.userData?.gizmoType === 'string');
      if (gizmoHit && layoutRef.current) {
        const gType = gizmoHit.object.userData.gizmoType as 'rotate' | 'bend' | 'endpoint' | 'move';
        const nodeId = String(gizmoHit.object.userData.nodeId || '');
        const pl = layoutRef.current.byId.get(nodeId);
        if (pl) {
          const inVec = pl.inVec || {
            x: pl.inDir === '+x' ? 1 : pl.inDir === '-x' ? -1 : 0,
            y: pl.inDir === '+y' ? 1 : pl.inDir === '-y' ? -1 : 0,
            z: pl.inDir === '+z' ? 1 : pl.inDir === '-z' ? -1 : 0,
          };
          const centerDist =
            pl.node.kind === 'coude'
              ? 0.16
              : pl.node.kind === 'te'
              ? 0.18
              : pl.node.kind === 'vanne'
              ? 0.12
              : 0.32;
          const center = new THREE.Vector3(
            pl.start.x + inVec.x * centerDist,
            pl.start.y + inVec.y * centerDist,
            pl.start.z + inVec.z * centerDist
          );

          if (gType === 'rotate') {
            dragPlane.setFromNormalAndCoplanarPoint(
              new THREE.Vector3(inVec.x, inVec.y, inVec.z).normalize(),
              center
            );
          } else if (gType === 'move') {
            const anchor = new THREE.Vector3(pl.start.x, pl.start.y + 0.38, pl.start.z);
            if (e.shiftKey) {
              camera.getWorldDirection(camDir);
              camDir.y = 0;
              if (camDir.lengthSq() < 1e-6) camDir.set(0, 0, -1);
              dragPlane.setFromNormalAndCoplanarPoint(camDir.normalize().negate(), anchor);
            } else {
              dragPlane.setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0), anchor);
            }
          } else {
            camera.getWorldDirection(camDir);
            const anchor =
              gType === 'endpoint'
                ? new THREE.Vector3(pl.end.x, pl.end.y, pl.end.z)
                : new THREE.Vector3(
                    pl.curveControl
                      ? 0.25 * pl.start.x + 0.5 * pl.curveControl.x + 0.25 * pl.end.x
                      : (pl.start.x + pl.end.x) / 2,
                    pl.curveControl
                      ? 0.25 * pl.start.y + 0.5 * pl.curveControl.y + 0.25 * pl.end.y
                      : (pl.start.y + pl.end.y) / 2,
                    pl.curveControl
                      ? 0.25 * pl.start.z + 0.5 * pl.curveControl.z + 0.25 * pl.end.z
                      : (pl.start.z + pl.end.z) / 2
                  );
            dragPlane.setFromNormalAndCoplanarPoint(camDir.clone().negate(), anchor);
          }

          activeDrag = {
            type: gType,
            nodeId,
            center,
            inVec,
            startSnapshot: networkRef.current,
            startPt: { ...pl.start },
            endPt: { ...pl.end },
            lastNetwork: networkRef.current,
            pointerId: e.pointerId,
            rafPending: false,
            excludedIds:
              gType === 'endpoint' ? getDescendantIds(networkRef.current, nodeId) : undefined,
            snapCandidate: null,
          };
          setPendingSnapRef.current(null);
          controls.enabled = false;
          renderer.domElement.style.cursor = 'grabbing';
          try {
            renderer.domElement.setPointerCapture(e.pointerId);
          } catch {
            // ignore
          }
          e.stopPropagation();
        }
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!activeDrag) {
        // Lightweight hover cursor feedback on gizmo handles
        if (gizmoGroup.children.length > 0 && e.buttons === 0) {
          updatePointer(e);
          raycaster.setFromCamera(pointer, camera);
          const gHits = raycaster.intersectObjects(gizmoGroup.children, true);
          const over = gHits.some((h) => typeof h.object.userData?.gizmoType === 'string');
          renderer.domElement.style.cursor = over ? 'grab' : '';
        }
        return;
      }

      updatePointer(e);
      raycaster.setFromCamera(pointer, camera);
      if (!raycaster.ray.intersectPlane(dragPlane, hitPoint)) return;

      const drag = activeDrag;
      const curNet = drag.lastNetwork;
      const targetNode = curNet.nodes.find((n) => n.id === drag.nodeId);
      if (!targetNode) return;

      if (drag.type === 'rotate') {
        const rawDeg = angleFromOutVec(drag.inVec, {
          x: hitPoint.x - drag.center.x,
          y: hitPoint.y - drag.center.y,
          z: hitPoint.z - drag.center.z,
        });
        const deg = e.shiftKey ? normalizeAngleDeg(rawDeg) : snapAngle(rawDeg);
        const dirVec = elbowOutVecFromAngle(drag.inVec, deg);
        const dirKey = nearestDirKey(dirVec);
        const angleTxt = formatElbowAngleShort(deg, drag.inVec);

        const nextNodes = curNet.nodes.map((n) => {
          if (n.id !== drag.nodeId) return n;
          if (n.kind === 'coude') {
            return {
              ...n,
              elbowAngleDeg: deg,
              dir: dirKey,
              label: `Coude 90° ${angleTxt}`,
            };
          }
          if (n.kind === 'te') {
            return {
              ...n,
              branchAngleDeg: deg,
              branchDir: dirKey,
            };
          }
          if (n.kind === 'collecteur') {
            return {
              ...n,
              outletAngleDeg: deg,
              outletDir: dirKey,
            };
          }
          return {
            ...n,
            rollAngleDeg: deg,
          };
        });
        const nextNet = { ...curNet, nodes: nextNodes };
        drag.lastNetwork = nextNet;
        const kindLabel =
          targetNode.kind === 'coude'
            ? 'Coude'
            : targetNode.kind === 'te'
            ? 'Té'
            : targetNode.kind === 'collecteur'
            ? 'Collecteur'
            : 'Vanne';
        setDragHud({ text: `${kindLabel} : ${angleTxt}`, tone: 'ok' });
        if (!drag.rafPending) {
          drag.rafPending = true;
          requestAnimationFrame(() => {
            if (!activeDrag) return;
            drag.rafPending = false;
            onChangeNetworkRef.current(activeDrag.lastNetwork);
          });
        }
      } else if (drag.type === 'bend') {
        const mid = {
          x: (drag.startPt.x + drag.endPt.x) / 2,
          y: (drag.startPt.y + drag.endPt.y) / 2,
          z: (drag.startPt.z + drag.endPt.z) / 2,
        };
        // Make the curve apex pass straight through the mouse cursor: P1 = 2*M_target - 0.5*(P0 + P2)
        const desiredMid = {
          x: hitPoint.x,
          y: Math.max(0.08, hitPoint.y),
          z: hitPoint.z,
        };
        const rawCtrl = {
          x: 2 * desiredMid.x - mid.x,
          y: 2 * desiredMid.y - mid.y,
          z: 2 * desiredMid.z - mid.z,
        };
        const limits = getDtuBendLimits(targetNode.diameter);
        const { control, clamped, metrics } = clampControlToDtu(
          drag.startPt,
          drag.endPt,
          rawCtrl,
          targetNode.diameter
        );
        const bendOff = {
          x: Math.round((control.x - mid.x) * 1000) / 1000,
          y: Math.round((control.y - mid.y) * 1000) / 1000,
          z: Math.round((control.z - mid.z) * 1000) / 1000,
        };
        const isNearlyStraight = Math.hypot(bendOff.x, bendOff.y, bendOff.z) < 0.02;
        const nextLen = metrics.arcLengthM;
        const nextNodes = curNet.nodes.map((n) =>
          n.id === drag.nodeId
            ? {
                ...n,
                bendOffset: isNearlyStraight ? undefined : bendOff,
                lengthM: nextLen,
                label: `Tube ${nextLen} m Ø${n.diameter}`,
              }
            : n
        );
        const nextNet = { ...curNet, nodes: nextNodes };
        drag.lastNetwork = nextNet;
        const rMm = Number.isFinite(metrics.minRadiusM)
          ? Math.round(metrics.minRadiusM * 1000)
          : 999;
        if (isNearlyStraight) {
          setDragHud({ text: `Tube droit · ${nextLen} m`, tone: 'ok' });
        } else if (clamped || metrics.dtuStatus === 'limit') {
          setDragHud({
            text: `Rayon min DTU atteint : R = ${limits.toolMinMm} mm (Ø${targetNode.diameter}) · ${nextLen} m`,
            tone: 'limit',
          });
        } else if (metrics.dtuStatus === 'tool_required') {
          setDragHud({
            text: `R = ${rMm} mm · Ressort/cintreuse requis (DTU 5×D = ${limits.handMinMm} mm) · ${nextLen} m`,
            tone: 'warn',
          });
        } else {
          setDragHud({
            text: `R = ${rMm} mm · OK DTU (min ${limits.handMinMm} mm) · ${nextLen} m`,
            tone: 'ok',
          });
        }
        if (!drag.rafPending) {
          drag.rafPending = true;
          requestAnimationFrame(() => {
            if (!activeDrag) return;
            drag.rafPending = false;
            onChangeNetworkRef.current(activeDrag.lastNetwork);
          });
        }
      } else if (drag.type === 'endpoint') {
        const clampedY = Math.max(0.1, hitPoint.y);
        let dx = hitPoint.x - drag.startPt.x;
        let dy = clampedY - drag.startPt.y;
        let dz = hitPoint.z - drag.startPt.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist < 0.15) {
          const s = 0.15 / Math.max(1e-4, dist);
          dx *= s;
          dy *= s;
          dz *= s;
        }
        // Subtle 5 cm grid snap unless Shift held
        if (!e.shiftKey) {
          dx = Math.round(dx * 20) / 20;
          dy = Math.round(dy * 20) / 20;
          dz = Math.round(dz * 20) / 20;
        }
        const rawEnd = {
          x: drag.startPt.x + dx,
          y: drag.startPt.y + dy,
          z: drag.startPt.z + dz,
        };

        // Detect nearest open fitting or waiting appliance inlet for magnetic snap / attach proposal
        const SNAP_DIST = 0.45;
        const SUGGEST_DIST = 0.95;
        let bestSnap: {
          port: PortPlacement;
          label: string;
          distanceM: number;
          autoSnap: boolean;
        } | null = null;
        if (layoutRef.current && !e.altKey) {
          const curLay = layoutRef.current;
          const candidates = [...curLay.fixtureTargets, ...curLay.openPorts];
          const seenKeys = new Set<string>();
          let bestScore = Infinity;
          for (const p of candidates) {
            const pk = `${p.nodeId}:${p.portIndex}`;
            if (seenKeys.has(pk)) continue;
            seenKeys.add(pk);
            if (p.occupiedById || p.connectedById) continue;
            if (p.nodeId === drag.nodeId) continue;
            if (p.nodeId === targetNode.parentId) continue;
            if (drag.excludedIds?.has(p.nodeId)) continue;
            const d = Math.hypot(
              p.pos.x - rawEnd.x,
              p.pos.y - rawEnd.y,
              p.pos.z - rawEnd.z
            );
            if (d > SUGGEST_DIST) continue;
            const sameWaterBonus = p.water === targetNode.water ? -0.08 : 0;
            const targetBonus = p.role === 'fixture_target' ? -0.05 : 0;
            const score = d + sameWaterBonus + targetBonus;
            if (score < bestScore) {
              bestScore = score;
              const owner = curLay.byId.get(p.nodeId)?.node;
              const ownerLabel = owner?.label || 'Raccord';
              const shortLabel =
                p.label && p.label !== 'Entrée' && p.label !== 'Sortie'
                  ? `${ownerLabel} (${p.label})`
                  : ownerLabel;
              bestSnap = {
                port: p,
                label: shortLabel,
                distanceM: Math.round(d * 100) / 100,
                autoSnap: d <= SNAP_DIST,
              };
            }
          }
        }
        drag.snapCandidate = bestSnap;

        if (bestSnap) {
          snapRingGroup.visible = true;
          snapRingGroup.position.set(bestSnap.port.pos.x, bestSnap.port.pos.y, bestSnap.port.pos.z);
          snapTorus.lookAt(camera.position);
          const hex = bestSnap.autoSnap ? 0x059669 : 0x4f46e5;
          snapTorusMat.color.setHex(hex);
          snapCoreMat.color.setHex(bestSnap.autoSnap ? 0x10b981 : 0x6366f1);
          const s = bestSnap.autoSnap ? 1.15 : 0.92;
          snapRingGroup.scale.set(s, s, s);
        } else {
          snapRingGroup.visible = false;
        }

        // If inside auto-snap radius, lock visual endpoint right onto the target fitting
        if (bestSnap?.autoSnap) {
          dx = bestSnap.port.pos.x - drag.startPt.x;
          dy = bestSnap.port.pos.y - drag.startPt.y;
          dz = bestSnap.port.pos.z - drag.startPt.z;
        }

        const endOff = {
          x: Math.round(dx * 1000) / 1000,
          y: Math.round(dy * 1000) / 1000,
          z: Math.round(dz * 1000) / 1000,
        };
        const newEnd = {
          x: drag.startPt.x + endOff.x,
          y: drag.startPt.y + endOff.y,
          z: drag.startPt.z + endOff.z,
        };
        const newMid = {
          x: (drag.startPt.x + newEnd.x) / 2,
          y: (drag.startPt.y + newEnd.y) / 2,
          z: (drag.startPt.z + newEnd.z) / 2,
        };
        let nextLen = Math.max(0.15, Math.round(Math.hypot(endOff.x, endOff.y, endOff.z) * 100) / 100);
        let nextBend = targetNode.bendOffset;
        let statusTone: 'ok' | 'warn' | 'limit' = 'ok';
        let hudExtra = '';
        if (nextBend) {
          const rawCtrl = {
            x: newMid.x + nextBend.x,
            y: newMid.y + nextBend.y,
            z: newMid.z + nextBend.z,
          };
          const { control, metrics, clamped } = clampControlToDtu(
            drag.startPt,
            newEnd,
            rawCtrl,
            targetNode.diameter
          );
          nextBend = {
            x: Math.round((control.x - newMid.x) * 1000) / 1000,
            y: Math.round((control.y - newMid.y) * 1000) / 1000,
            z: Math.round((control.z - newMid.z) * 1000) / 1000,
          };
          nextLen = metrics.arcLengthM;
          if (clamped) {
            statusTone = 'limit';
            hudExtra = ` · DTU R min`;
          } else if (metrics.dtuStatus === 'tool_required') {
            statusTone = 'warn';
            hudExtra = ` · Ressort requis`;
          }
        }
        const attachedRef = bestSnap?.autoSnap
          ? { nodeId: bestSnap.port.nodeId, portIndex: bestSnap.port.portIndex }
          : undefined;
        const nextNodes = curNet.nodes.map((n) =>
          n.id === drag.nodeId
            ? {
                ...n,
                endOffset: endOff,
                bendOffset: nextBend,
                dir: nearestDirKey(endOff),
                lengthM: nextLen,
                label: `Tube ${nextLen} m Ø${n.diameter}`,
                connectsToFixture: attachedRef,
              }
            : n
        );
        const nextNet = { ...curNet, nodes: nextNodes };
        drag.lastNetwork = nextNet;
        if (bestSnap?.autoSnap) {
          setDragHud({
            text: `Accrocher → ${bestSnap.label} · ${nextLen} m (relâcher pour raccorder${hudExtra})`,
            tone: statusTone === 'limit' ? 'limit' : 'ok',
          });
        } else if (bestSnap) {
          setDragHud({
            text: `Proche de ${bestSnap.label} (${Math.round(bestSnap.distanceM * 100)} cm) · Relâcher pour proposer`,
            tone: 'warn',
          });
        } else {
          setDragHud({
            text: `Long. ${nextLen} m · Extrémité placée${hudExtra}`,
            tone: statusTone,
          });
        }
        if (!drag.rafPending) {
          drag.rafPending = true;
          requestAnimationFrame(() => {
            if (!activeDrag) return;
            drag.rafPending = false;
            onChangeNetworkRef.current(activeDrag.lastNetwork);
          });
        }
      } else if (drag.type === 'move') {
        const snap = (v: number) => Math.round(v * 20) / 20;
        const nextPos = e.shiftKey
          ? {
              x: drag.startPt.x,
              y: Math.max(0.1, snap(hitPoint.y - 0.38)),
              z: drag.startPt.z,
            }
          : {
              x: snap(hitPoint.x),
              y: drag.startPt.y,
              z: snap(hitPoint.z),
            };
        const nextNodes = curNet.nodes.map((n) =>
          n.id === drag.nodeId ? { ...n, freePos: nextPos } : n
        );
        drag.lastNetwork = { ...curNet, nodes: nextNodes };
        setDragHud({
          text: `Position X ${nextPos.x.toFixed(2)} · Y ${nextPos.y.toFixed(2)} · Z ${nextPos.z.toFixed(2)} m (Maj : hauteur)`,
          tone: 'ok',
        });
        if (!drag.rafPending) {
          drag.rafPending = true;
          requestAnimationFrame(() => {
            if (!activeDrag) return;
            drag.rafPending = false;
            onChangeNetworkRef.current(activeDrag.lastNetwork);
          });
        }
      }
    };

    const endGizmoDrag = () => {
      if (!activeDrag) return;
      const finished = activeDrag;
      activeDrag = null;
      snapRingGroup.visible = false;
      controls.enabled = true;
      renderer.domElement.style.cursor = '';
      try {
        renderer.domElement.releasePointerCapture(finished.pointerId);
      } catch {
        // ignore
      }
      if (finished.lastNetwork !== finished.startSnapshot) {
        pushHistoryRef.current(finished.startSnapshot);
        onChangeNetworkRef.current(finished.lastNetwork);
      }
      if (finished.type === 'endpoint' && finished.snapCandidate) {
        if (finished.snapCandidate.autoSnap) {
          setPendingSnapRef.current(null);
          setRouteNoticeRef.current(`Accroché à ${finished.snapCandidate.label}`);
        } else {
          setPendingSnapRef.current({
            tubeId: finished.nodeId,
            targetNodeId: finished.snapCandidate.port.nodeId,
            targetPortIndex: finished.snapCandidate.port.portIndex,
            targetLabel: finished.snapCandidate.label,
            targetPos: { ...finished.snapCandidate.port.pos },
            distanceM: finished.snapCandidate.distanceM,
          });
        }
      }
      setDragHud(null);
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    const onWheel = () => {
      onCloseTubeMenuRef.current();
    };

    const onPointerUp = (e: PointerEvent) => {
      if (activeDrag) {
        endGizmoDrag();
        return;
      }
      if (e.button === 2) {
        if (Math.hypot(e.clientX - rightDownX, e.clientY - rightDownY) <= 6) {
          updatePointer(e);
          raycaster.setFromCamera(pointer, camera);
          const hits = raycaster.intersectObjects(modelGroup.children, true);
          const pieceHit = hits.find(
            (h) =>
              typeof h.object.userData?.nodeId === 'string' &&
              typeof h.object.userData?.portKey !== 'string'
          );
          const nodeId =
            typeof pieceHit?.object.userData?.nodeId === 'string'
              ? pieceHit.object.userData.nodeId
              : null;
          if (pieceHit && nodeId && layoutRef.current) {
            const pl = layoutRef.current.byId.get(nodeId);
            if (pl && pl.node.kind === 'tube') {
              const pt = pieceHit.point;
              let t = 0.5;
              if (pl.curveControl) {
                const p0 = pl.start;
                const p1 = pl.curveControl;
                const p2 = pl.end;
                let bestDistSq = Infinity;
                let bestS = 0.5;
                const samples = 24;
                for (let i = 0; i <= samples; i++) {
                  const s = i / samples;
                  const oms = 1 - s;
                  const bx = oms * oms * p0.x + 2 * oms * s * p1.x + s * s * p2.x;
                  const by = oms * oms * p0.y + 2 * oms * s * p1.y + s * s * p2.y;
                  const bz = oms * oms * p0.z + 2 * oms * s * p1.z + s * s * p2.z;
                  const dSq = (pt.x - bx) ** 2 + (pt.y - by) ** 2 + (pt.z - bz) ** 2;
                  if (dSq < bestDistSq) {
                    bestDistSq = dSq;
                    bestS = s;
                  }
                }
                t = bestS;
              } else {
                const dx = pl.end.x - pl.start.x;
                const dy = pl.end.y - pl.start.y;
                const dz = pl.end.z - pl.start.z;
                const lenSq = dx * dx + dy * dy + dz * dz;
                if (lenSq > 1e-8) {
                  t =
                    ((pt.x - pl.start.x) * dx +
                      (pt.y - pl.start.y) * dy +
                      (pt.z - pl.start.z) * dz) /
                    lenSq;
                }
              }
              t = Math.max(0.1, Math.min(0.9, t));
              onTubeContextMenuRef.current(e.clientX, e.clientY, pl.node, t);
              return;
            }
          }
        }
        onCloseTubeMenuRef.current();
        return;
      }
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      updatePointer(e);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(modelGroup.children, true);
      const additive = e.ctrlKey || e.metaKey;
      if (hits.length > 0) {
        // Prioritize port markers only when not Ctrl-selecting pieces
        if (!additive) {
          const portHit = hits.find((h) => typeof h.object.userData?.portKey === 'string');
          if (portHit) {
            onPickRef.current(
              String(portHit.object.userData.nodeId || ''),
              String(portHit.object.userData.portKey),
              false
            );
            return;
          }
        }
        const pieceHit = hits.find((h) => typeof h.object.userData?.nodeId === 'string');
        const nodeId = pieceHit?.object.userData?.nodeId;
        onPickRef.current(typeof nodeId === 'string' ? nodeId : null, null, additive);
      } else {
        onPickRef.current(null, null, additive);
      }
    };

    // Free-flight keyboard movement (ZQSD / WASD / Arrows + E/Space up, C down) moving camera & target together
    const flyKeys = new Set<string>();
    const flyForward = new THREE.Vector3();
    const flyRight = new THREE.Vector3();
    const flyDelta = new THREE.Vector3();
    const worldUpVec = new THREE.Vector3(0, 1, 0);
    let flyRaf = 0;

    const runFlyStep = () => {
      flyRaf = 0;
      if (flyKeys.size === 0) return;
      camAnimActive = false;

      const distScale = Math.max(0.08, Math.min(0.45, camera.position.distanceTo(controls.target) * 0.035));
      camera.getWorldDirection(flyForward);
      flyForward.y = 0;
      if (flyForward.lengthSq() < 1e-6) flyForward.set(0, 0, -1);
      flyForward.normalize();
      flyRight.crossVectors(flyForward, worldUpVec).normalize();

      flyDelta.set(0, 0, 0);
      if (flyKeys.has('arrowup') || flyKeys.has('z') || flyKeys.has('w')) flyDelta.add(flyForward);
      if (flyKeys.has('arrowdown') || flyKeys.has('s')) flyDelta.sub(flyForward);
      if (flyKeys.has('arrowright') || flyKeys.has('d')) flyDelta.add(flyRight);
      if (flyKeys.has('arrowleft') || flyKeys.has('q') || flyKeys.has('a')) flyDelta.sub(flyRight);
      if (flyKeys.has('e') || flyKeys.has(' ')) flyDelta.y += 1;
      if (flyKeys.has('c')) flyDelta.y -= 1;

      if (flyDelta.lengthSq() > 0) {
        flyDelta.normalize().multiplyScalar(distScale);
        camera.position.add(flyDelta);
        controls.target.add(flyDelta);
        requestRender();
      }
      if (!isSoftwareGl) {
        flyRaf = requestAnimationFrame(runFlyStep);
      } else {
        flyRaf = window.setTimeout(runFlyStep, 80);
      }
    };

    const onFlyKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      const k = e.key.toLowerCase();
      if (
        k === 'arrowup' ||
        k === 'arrowdown' ||
        k === 'arrowleft' ||
        k === 'arrowright' ||
        k === 'z' ||
        k === 'q' ||
        k === 's' ||
        k === 'd' ||
        k === 'w' ||
        k === 'a' ||
        k === 'e' ||
        k === 'c' ||
        k === ' '
      ) {
        if (k === ' ') e.preventDefault();
        if (!flyKeys.has(k)) {
          flyKeys.add(k);
          if (!flyRaf) runFlyStep();
        }
      }
    };
    const onFlyKeyUp = (e: KeyboardEvent) => {
      flyKeys.delete(e.key.toLowerCase());
    };
    const onWindowBlur = () => {
      flyKeys.clear();
    };

    // Double-click any piece in 3D to re-center camera orbit right on that piece
    const onDblClick = (e: MouseEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(modelGroup.children, true);
      const pieceHit = hits.find((h) => typeof h.object.userData?.nodeId === 'string');
      if (pieceHit) {
        const pt = pieceHit.point;
        const offset = camera.position.clone().sub(controls.target);
        const targetDist = Math.min(offset.length(), 2.8);
        const newPos = pt.clone().add(offset.normalize().multiplyScalar(Math.max(0.35, targetDist)));
        setCamGoalRef.current?.(newPos, pt.clone());
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', endGizmoDrag);
    renderer.domElement.addEventListener('contextmenu', onContextMenu);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: true });
    renderer.domElement.addEventListener('dblclick', onDblClick);
    window.addEventListener('keydown', onFlyKeyDown);
    window.addEventListener('keyup', onFlyKeyUp);
    window.addEventListener('blur', onWindowBlur);

    const resizeObserver = new ResizeObserver(() => {
      const w = mount.clientWidth || 800;
      const h = Math.max(1, mount.clientHeight || 520);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    resizeObserver.observe(mount);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    requestRender();

    return () => {
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      cancelAnimationFrame(flyRaf);
      clearTimeout(flyRaf);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', endGizmoDrag);
      renderer.domElement.removeEventListener('contextmenu', onContextMenu);
      renderer.domElement.removeEventListener('wheel', onWheel);
      renderer.domElement.removeEventListener('dblclick', onDblClick);
      window.removeEventListener('keydown', onFlyKeyDown);
      window.removeEventListener('keyup', onFlyKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      controls.dispose();
      disposeObjectTree(modelGroup);
      disposeObjectTree(gizmoGroup);
      snapTorusGeo.dispose();
      snapTorusMat.dispose();
      snapCoreGeo.dispose();
      snapCoreMat.dispose();
      floorGeo.dispose();
      gridHelper.geometry.dispose();
      gMat.dispose();
      mats.dispose();
      envRT.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Rebuild 3D meshes + active selection drag gizmos whenever layout / selection / active port changes
  useEffect(() => {
    const group = sceneGroupRef.current;
    const gizmoGroup = gizmoGroupRef.current;
    const mats = matsRef.current;
    if (!group || !gizmoGroup || !mats) return;

    disposeObjectTree(group);
    group.clear();
    disposeObjectTree(gizmoGroup);
    gizmoGroup.clear();

    const activeKey = activePort ? `${activePort.nodeId}:${activePort.portIndex}` : null;
    const linkSet = new Set(linkPortKeys);

    for (const pl of layout.placements) {
      const mesh = buildPlacementMesh(pl, mats, selectedNodeIdSet.has(pl.node.id));
      group.add(mesh);

      // Show clickable port rings on open ports, collector outlets, chauffe-eau hot outlet, detached inlets & waiting fixture inlets
      for (const p of pl.ports) {
        const pk = `${p.nodeId}:${p.portIndex}`;
        if (
          p.role === 'fixture_target' ||
          !p.occupiedById ||
          pl.node.kind === 'collecteur' ||
          pl.node.kind === 'te' ||
          linkSet.has(pk)
        ) {
          const isAct = !linkMode && pk === activeKey;
          group.add(buildPortMarkerMesh(p, mats, isAct, linkSet.has(pk)));
        }
      }
    }

    // Show interactive mouse drag gizmos on the single selected piece (hidden while picking ports in Relier mode)
    if (!linkMode && selectedNodeIds.length === 1) {
      const selPl = layout.byId.get(selectedNodeIds[0]);
      if (selPl) {
        const gMesh = buildGizmoHandlesMesh(selPl, mats);
        if (gMesh) gizmoGroup.add(gMesh);
      }
    }

    requestRenderRef.current?.();
  }, [layout, selectedNodeIdSet, selectedNodeIds, activePort, linkMode, linkPortKeys]);

  // Smooth camera preset framing + focus on any selected piece or active port
  const frameCamera = useCallback(
    (preset: CamPreset) => {
      const { center, span } = layout.bounds;
      _targetVec.set(center.x, Math.max(0.45, center.y), center.z);
      const dist = Math.max(4.8, span * 1.45);
      if (preset === 'iso') {
        _camGoal.set(
          _targetVec.x + dist * 0.68,
          _targetVec.y + dist * 0.52,
          _targetVec.z + dist * 0.78
        );
      } else if (preset === 'front') {
        _camGoal.set(_targetVec.x, _targetVec.y + dist * 0.12, _targetVec.z + dist * 1.08);
      } else {
        _camGoal.set(_targetVec.x, _targetVec.y + dist * 1.25, _targetVec.z + dist * 0.08);
      }
      setCamGoalRef.current?.(_camGoal.clone(), _targetVec.clone());
    },
    [layout.bounds]
  );

  const focusSelected = useCallback(() => {
    const focusNodeId = selectedNodeIds[0] || activePort?.nodeId;
    const pl = focusNodeId ? layout.byId.get(focusNodeId) : null;
    if (!pl) {
      frameCamera('iso');
      return;
    }
    const cx = (pl.start.x + pl.end.x) / 2;
    const cy = (pl.start.y + pl.end.y) / 2;
    const cz = (pl.start.z + pl.end.z) / 2;
    const span = Math.max(0.8, Math.hypot(pl.end.x - pl.start.x, pl.end.y - pl.start.y, pl.end.z - pl.start.z));
    const dist = Math.max(0.9, span * 1.9);
    _targetVec.set(cx, cy, cz);
    _camGoal.set(cx + dist * 0.62, cy + dist * 0.45, cz + dist * 0.72);
    setCamGoalRef.current?.(_camGoal.clone(), _targetVec.clone());
  }, [selectedNodeIds, activePort, layout.byId, frameCamera]);

  focusSelectedRef.current = focusSelected;

  // Frame initial view once on mount
  const framedOnceRef = useRef(false);
  useEffect(() => {
    if (framedOnceRef.current) return;
    framedOnceRef.current = true;
    frameCamera('iso');
  }, [frameCamera]);

  const commitNetwork = (next: BuilderNetwork) => {
    onChangeHistory((prev) => [...prev.slice(-39), network]);
    onChangeNetwork(next);
  };

  const handleUndo = () => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    onChangeHistory((h) => h.slice(0, -1));
    onChangeNetwork(prev);
    setSelectedNodeIds([]);
    setEditingNode(false);
    setLinkPortKeys([]);
    setRouteNotice(`Annulé (${Math.max(0, history.length - 1)} retour(s) restant(s))`);
  };
  undoRef.current = handleUndo;

  const computeNextFreePos = (): { x: number; y: number; z: number } => {
    const t = camTargetRef.current;
    const base = {
      x: Math.round(t.x * 2) / 2,
      y: 0.45,
      z: Math.round(t.z * 2) / 2,
    };
    const occupied = layout.placements.map((p) => p.start);
    let candidate = { ...base };
    let attempts = 0;
    while (
      attempts < 16 &&
      occupied.some((p) => Math.hypot(p.x - candidate.x, p.z - candidate.z) < 0.75)
    ) {
      attempts++;
      const col = attempts % 4;
      const row = Math.floor(attempts / 4);
      candidate = {
        x: Math.round((base.x + col * 1.1) * 2) / 2,
        y: 0.45,
        z: Math.round((base.z + row * 1.1) * 2) / 2,
      };
    }
    return candidate;
  };

  const handleAddPiece = () => {
    const isFree = freeInsertMode || !activePort;
    if (!isFree && !activePort) return;
    const baseDir: DirKey = isFree ? (addKind === 'tube' ? nextDir : '+x') : activePort!.dir;
    const parentId = isFree ? null : activePort!.nodeId;
    const parentPort = isFree ? 0 : activePort!.portIndex;
    const freePos = isFree ? computeNextFreePos() : undefined;
    const freeRotOpt = isFree && hasFreeRot(freeRot) ? { freeRot: { ...freeRot } } : {};

    const id = 'b-' + Date.now();
    let node: BuilderNode;

    if (addKind === 'tube') {
      const len = Math.max(0.15, Math.min(40, Number(tubeLen) || 1));
      node = {
        id,
        parentId,
        parentPort,
        ...(freePos ? { freePos } : {}),
        ...freeRotOpt,
        kind: 'tube',
        label: `Tube ${len} m Ø${tubeDia}`,
        water: waterType,
        diameter: tubeDia,
        lengthM: len,
        dir: isFree ? nextDir : nextDir,
        finish: tubeFinish,
      };
    } else if (addKind === 'coude') {
      const inVec =
        !isFree && activePort?.dirVec
          ? activePort.dirVec
          : {
              x: baseDir === '+x' ? 1 : baseDir === '-x' ? -1 : 0,
              y: baseDir === '+y' ? 1 : baseDir === '-y' ? -1 : 0,
              z: baseDir === '+z' ? 1 : baseDir === '-z' ? -1 : 0,
            };
      const deg = normalizeAngleDeg(elbowAngleDeg);
      const outVec = elbowOutVecFromAngle(inVec, deg);
      const dirKey = nearestDirKey(outVec);
      node = {
        id,
        parentId,
        parentPort,
        ...(freePos ? { freePos } : {}),
        ...freeRotOpt,
        kind: 'coude',
        label: `Coude 90° ${formatElbowAngleShort(deg, inVec)}`,
        water: waterType,
        diameter: tubeDia,
        dir: dirKey,
        elbowAngleDeg: deg,
        ...(reducedDia && reducedDia !== tubeDia ? { reducedTo: reducedDia } : {}),
      };
    } else if (addKind === 'te') {
      const relOpts = getRelativeDirOptions(baseDir);
      const picked = relOpts.find((o) => o.key === nextDir) || relOpts[0];
      const brDia = reducedDia || tubeDia;
      node = {
        id,
        parentId,
        parentPort,
        ...(freePos ? { freePos } : {}),
        ...freeRotOpt,
        kind: 'te',
        label: `Té ${tubeDia}×${brDia}×${tubeDia}`,
        water: waterType,
        diameter: tubeDia,
        dir: baseDir,
        branchDir: picked.key,
        ...(reducedDia && reducedDia !== tubeDia ? { reducedTo: reducedDia } : {}),
      };
    } else if (addKind === 'vanne') {
      node = {
        id,
        parentId,
        parentPort,
        ...(freePos ? { freePos } : {}),
        ...freeRotOpt,
        kind: 'vanne',
        label: `Vanne d’arrêt Ø${tubeDia}`,
        water: waterType,
        diameter: tubeDia,
        dir: baseDir,
      };
    } else if (addKind === 'collecteur') {
      const ways = Math.max(2, Math.min(8, colWays));
      const outletDir = resolveCollectorOutletDir(baseDir, colOutletDir);
      node = {
        id,
        parentId,
        parentPort,
        ...(freePos ? { freePos } : {}),
        ...freeRotOpt,
        kind: 'collecteur',
        label: `Collecteur ${ways} voies M/F`,
        water: waterType,
        diameter: tubeDia,
        dir: baseDir,
        outletDir,
        collectorInletGender: colInletGender,
        ways,
        integratedValves: colIntegrated,
      };
    } else {
    const customName = termLabel.trim();
      const isCE = termType === 'chauffe_eau';
      const isHydro = termType === 'groupe_hydro';
      node = {
        id,
        parentId,
        parentPort,
        ...(freePos ? { freePos } : {}),
        ...freeRotOpt,
        kind: 'raccord',
        label: customName || TERMINAL_FIXTURE_LABELS[termType],
        // Water heater inlet and groupe hydrophore outlet are always cold water (EF)
        water: isCE || isHydro ? 'f' : waterType,
        diameter: isHydro ? '26' : tubeDia,
        dir: baseDir,
        terminalType: termType,
        mounting: termMounting,
        wallSchell: termSchell,
      };
      setTermLabel('');
    }

    const extraNodes: BuilderNode[] = [];
    if (node.kind === 'raccord' && node.terminalType === 'groupe_hydro') {
      extraNodes.push({
        id: 'b-vanne-hydro-' + Date.now(),
        parentId: id,
        parentPort: 0,
        kind: 'vanne',
        label: 'Vanne d’arrêt sortie groupe hydro F 1" (26×34)',
        water: 'f',
        diameter: '26',
        dir: baseDir,
        fittingMode: 'visser',
      });
    }

    const nextNet = { ...network, nodes: [...network.nodes, node, ...extraNodes] };
    commitNetwork(nextNet);
    setSelectedNodeIds([id]);
    setEditingNode(isFree);

    if (node.kind === 'raccord' && node.terminalType === 'groupe_hydro') {
      const valveId = extraNodes[0]?.id;
      if (valveId) setActivePortKey(`${valveId}:0`);
      setWaterType('f');
      setRouteNotice(
        isFree
          ? 'Groupe hydrophore (F 1") posé avec sa vanne de sortie — glissez le losange indigo pour déplacer'
          : 'Groupe hydrophore (F 1") ajouté avec sa vanne d’arrêt de sortie'
      );
    } else if (isFree) {
      setRouteNotice(`${node.label} placé librement — glissez le losange indigo pour le déplacer`);
    } else if (node.kind === 'raccord' && node.terminalType === 'chauffe_eau') {
      // Automatically jump onto the mandatory hot-water outlet (Sortie EC)
      setActivePortKey(`${id}:0`);
      setWaterType('c');
      setRouteNotice('Chauffe-eau ajouté — sortie EC sous le ballon active');
    } else if (node.kind === 'raccord') {
      setActivePortKey(null);
      if (isDualWaterFixture(node.terminalType)) {
        const needed = node.water === 'f' ? 'EC (chaud)' : 'EF (froid)';
        setRouteNotice(`${node.label} ajouté avec entrée ${needed} prête à raccorder`);
      }
    } else {
      // Automatically jump to the new piece's first outlet port so user can chain seamlessly!
      setActivePortKey(`${id}:0`);
    }
  };

  // Splice a fitting or split inline on a tube at the right-clicked position
  const handleInsertOnTube = (kind: InsertOnTubeKind) => {
    if (!tubeMenu) return;
    const res = insertNodeOnTube(network, tubeMenu.tubeId, tubeMenu.t, kind);
    setTubeMenu(null);
    if (!res) return;
    commitNetwork(res.nextNetwork);
    setSelectedNodeIds([res.insertedId]);
    setEditingNode(true);
    setDockOpen(true);
    if (res.activePortKey) {
      setActivePortKey(res.activePortKey);
    }
    if (kind === 'chauffe_eau') {
      setWaterType('c');
    }
    setRouteNotice(`${res.label} inséré à ${res.distanceM.toFixed(2).replace('.', ',')} m`);
  };

  // Waiting dual-water fixture inlets matching the currently active port's water circuit, sorted closest-first
  const matchingFixtureTargets = useMemo(() => {
    if (!activePort) return [];
    const targetWater = waterType === 'c' ? 'c' : 'f';
    return layout.fixtureTargets
      .filter((t) => t.water === targetWater)
      .map((t) => {
        const dx = t.pos.x - activePort.pos.x;
        const dy = t.pos.y - activePort.pos.y;
        const dz = t.pos.z - activePort.pos.z;
        const dist = Math.round(Math.hypot(dx, dy, dz) * 100) / 100;
        const manhattan = Math.round((Math.abs(dx) + Math.abs(dy) + Math.abs(dz)) * 100) / 100;
        const fixtureNode = layout.byId.get(t.nodeId)?.node;
        return {
          key: `${t.nodeId}:${t.portIndex}`,
          port: t,
          label: fixtureNode?.label || 'Appareil',
          dist,
          manhattan,
        };
      })
      .sort((a, b) => a.dist - b.dist);
  }, [activePort, layout.fixtureTargets, layout.byId, waterType]);

  // Clear notice automatically after a few seconds
  useEffect(() => {
    if (!routeNotice) return;
    const t = window.setTimeout(() => setRouteNotice(null), 4500);
    return () => window.clearTimeout(t);
  }, [routeNotice]);

  useEffect(() => {
    if (!pendingSnap) return;
    const t = window.setTimeout(() => setPendingSnap(null), 10000);
    return () => window.clearTimeout(t);
  }, [pendingSnap]);

  const handleConfirmPendingSnap = () => {
    if (!pendingSnap) return;
    const pl = layout.byId.get(pendingSnap.tubeId);
    const tube = network.nodes.find((n) => n.id === pendingSnap.tubeId);
    if (!pl || !tube) {
      setPendingSnap(null);
      return;
    }
    const endOff = {
      x: Math.round((pendingSnap.targetPos.x - pl.start.x) * 1000) / 1000,
      y: Math.round((pendingSnap.targetPos.y - pl.start.y) * 1000) / 1000,
      z: Math.round((pendingSnap.targetPos.z - pl.start.z) * 1000) / 1000,
    };
    const newEnd = {
      x: pl.start.x + endOff.x,
      y: pl.start.y + endOff.y,
      z: pl.start.z + endOff.z,
    };
    let nextLen = Math.max(0.15, Math.round(Math.hypot(endOff.x, endOff.y, endOff.z) * 100) / 100);
    let nextBend = tube.bendOffset;
    if (nextBend) {
      const newMid = {
        x: (pl.start.x + newEnd.x) / 2,
        y: (pl.start.y + newEnd.y) / 2,
        z: (pl.start.z + newEnd.z) / 2,
      };
      const rawCtrl = {
        x: newMid.x + nextBend.x,
        y: newMid.y + nextBend.y,
        z: newMid.z + nextBend.z,
      };
      const { control, metrics } = clampControlToDtu(pl.start, newEnd, rawCtrl, tube.diameter);
      nextBend = {
        x: Math.round((control.x - newMid.x) * 1000) / 1000,
        y: Math.round((control.y - newMid.y) * 1000) / 1000,
        z: Math.round((control.z - newMid.z) * 1000) / 1000,
      };
      nextLen = metrics.arcLengthM;
    }
    const nextNodes = network.nodes.map((n) =>
      n.id === tube.id
        ? {
            ...n,
            endOffset: endOff,
            bendOffset: nextBend,
            dir: nearestDirKey(endOff),
            lengthM: nextLen,
            label: `Tube ${nextLen} m Ø${n.diameter}`,
            connectsToFixture: {
              nodeId: pendingSnap.targetNodeId,
              portIndex: pendingSnap.targetPortIndex,
            },
          }
        : n
    );
    commitNetwork({ ...network, nodes: nextNodes });
    setRouteNotice(`Accroché à ${pendingSnap.targetLabel}`);
    setPendingSnap(null);
  };

  // Auto-route orthogonal tubes + 90° elbows from activePort to selected waiting fixture
  const handleAutoRoute = () => {
    if (!activePort || matchingFixtureTargets.length === 0) return;
    const chosen =
      matchingFixtureTargets.find((m) => m.key === routeTargetKey) || matchingFixtureTargets[0];
    const { nodes: routedNodes, totalMeters, elbowCount, followedCompanion } = buildAutoRouteNodes(
      activePort,
      chosen.port,
      tubeDia,
      tubeFinish,
      chosen.label,
      network,
      layout
    );
    const nextNet = { ...network, nodes: [...network.nodes, ...routedNodes] };
    commitNetwork(nextNet);
    const lastId = routedNodes[routedNodes.length - 1]?.id || null;
    setSelectedNodeIds(lastId ? [lastId] : []);

    // Move smoothly to the next available open port of the same water type (e.g., next collector way)
    const nextLayout = computeBuilderLayout(nextNet);
    const nextSameWater = nextLayout.openPorts.find((p) => p.water === chosen.port.water);
    setActivePortKey(nextSameWater ? `${nextSameWater.nodeId}:${nextSameWater.portIndex}` : null);
    setRouteTargetKey('');
    const companionLabel = followedCompanion
      ? chosen.port.water === 'c'
        ? ' (suit le tracé froid)'
        : ' (suit le tracé chaud)'
      : '';
    const elbowSummary =
      elbowCount === 0
        ? 'courbe douce DTU · 0 coude'
        : `${elbowCount} coude${elbowCount > 1 ? 's' : ''}`;
    setRouteNotice(
      `Raccordé à ${chosen.label}${companionLabel} : ${totalMeters} m (${elbowSummary})`
    );
  };

  const handleUpdateSelected = (patch: Partial<BuilderNode>) => {
    if (!selectedNode) return;
    const nextNodes = network.nodes.map((n) =>
      n.id === selectedNode.id ? { ...n, ...patch } : n
    );
    commitNetwork({ ...network, nodes: nextNodes });
  };

  const handleBatchUpdate = (
    updater: (node: BuilderNode) => Partial<BuilderNode> | null
  ) => {
    if (selectedNodeIds.length === 0) return;
    const nextNodes = network.nodes.map((n) => {
      if (!selectedNodeIdSet.has(n.id)) return n;
      const patch = updater(n);
      return patch ? { ...n, ...patch } : n;
    });
    commitNetwork({ ...network, nodes: nextNodes });
  };

  const handleBatchElbowAngle = (rawDeg: number) => {
    const deg = normalizeAngleDeg(rawDeg);
    const nextNodes = network.nodes.map((n) => {
      if (!selectedNodeIdSet.has(n.id) || n.kind !== 'coude') return n;
      const pl = layout.byId.get(n.id);
      const inVec = pl?.inVec || {
        x: pl?.inDir === '+x' ? 1 : pl?.inDir === '-x' ? -1 : 0,
        y: pl?.inDir === '+y' ? 1 : pl?.inDir === '-y' ? -1 : 0,
        z: pl?.inDir === '+z' ? 1 : pl?.inDir === '-z' ? -1 : 0,
      };
      const outVec = elbowOutVecFromAngle(inVec, deg);
      return {
        ...n,
        elbowAngleDeg: deg,
        dir: nearestDirKey(outVec),
        label: `Coude 90° ${formatElbowAngleShort(deg, inVec)}`,
      };
    });
    commitNetwork({ ...network, nodes: nextNodes });
  };

  const handleConnectTwoPorts = () => {
    if (linkPortKeys.length !== 2) return;
    const portA = findPortByKey(linkPortKeys[0]);
    const portB = findPortByKey(linkPortKeys[1]);
    if (!portA || !portB) {
      setLinkPortKeys([]);
      return;
    }
    const res = connectTwoPorts(network, layout, portA, portB, tubeDia, tubeFinish);
    if (!res) {
      setRouteNotice('Impossible de relier ces deux sorties (déjà occupées ou identiques).');
      return;
    }
    commitNetwork(res.nextNetwork);
    setLinkPortKeys([]);
    setLinkMode(false);
    if (res.lastId) setSelectedNodeIds([res.lastId]);
    const elbowSummary =
      res.elbowCount === 0
        ? 'courbe douce DTU · 0 coude'
        : `${res.elbowCount} coude${res.elbowCount > 1 ? 's' : ''}`;
    setRouteNotice(`Sorties reliées : ${res.totalMeters} m (${elbowSummary})`);
  };

  const handleDeleteSelected = () => {
    if (!selectedNode || (!selectedNode.parentId && selectedNode.kind === 'compteur')) return;
    const toRemove = getDescendantIds(network, selectedNode.id);
    const parentPortKey = selectedNode.parentId
      ? `${selectedNode.parentId}:${selectedNode.parentPort}`
      : null;
    commitNetwork({
      ...network,
      nodes: network.nodes.filter((n) => !toRemove.has(n.id)),
    });
    setSelectedNodeIds([]);
    setEditingNode(false);
    if (parentPortKey) setActivePortKey(parentPortKey);
  };

  const handleBatchDelete = () => {
    const removable = selectedNodes.filter((n) => Boolean(n.parentId) || n.kind !== 'compteur');
    if (removable.length === 0) return;
    const toRemove = new Set<string>();
    for (const n of removable) {
      getDescendantIds(network, n.id).forEach((id) => toRemove.add(id));
    }
    commitNetwork({
      ...network,
      nodes: network.nodes.filter((n) => !toRemove.has(n.id)),
    });
    setSelectedNodeIds([]);
    setEditingNode(false);
  };

  const handleGroupSelectedValves = () => {
    if (selectedValves.length < 2) return;
    const res = groupValvesIntoCollector(
      network,
      selectedValves.map((v) => v.id)
    );
    if (!res) return;
    commitNetwork(res.nextNetwork);
    setSelectedNodeIds([res.collectorId]);
    setEditingNode(true);
    setRouteNotice(`${selectedValves.length} vannes regroupées en collecteur ${res.wayCount} voies`);
  };

  const handleConnectPipesToCollector = () => {
    if (selectedPipes.length < 2) return;
    const res = connectPipesToCollector(
      network,
      selectedPipes.map((p) => p.id),
      targetCollectorId || undefined
    );
    if (!res) {
      setRouteNotice('Impossible de brancher ces conduites sur ce collecteur (cycle ou voies pleines)');
      return;
    }
    commitNetwork(res.nextNetwork);
    setSelectedNodeIds([res.collectorId]);
    setEditingNode(true);
    setTargetCollectorId('');
    setRouteNotice(
      res.createdNew
        ? `${res.connectedCount} conduites branchées sur le nouveau collecteur ${res.wayCount} voies`
        : `${res.connectedCount} conduites branchées sur le collecteur existant (${res.wayCount} voies)`
    );
  };

  const breadcrumb = useMemo(() => {
    if (activePort) return getBreadcrumbPath(network, activePort.nodeId);
    if (selectedNode) return getBreadcrumbPath(network, selectedNode.id);
    return [];
  }, [network, activePort, selectedNode]);

  const relativeDirOptions = useMemo(
    () =>
      activePort
        ? getRelativeDirOptions(activePort.dir)
        : getRelativeDirOptions('+x'),
    [activePort]
  );

  return (
    <div className="relative flex-1 min-h-[540px] lg:min-h-0 overflow-hidden bg-[#EEF2F6]">
      {/* Isolated WebGL canvas container */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing" />

      {/* Clean single-row top bar (solid surface, zero backdrop-filter over WebGL) */}
      <div className="pointer-events-none absolute top-3 left-3 right-3 z-20 flex items-center justify-between gap-2">
        {/* Top-left: title + compact summary + undo */}
        <div className="pointer-events-auto inline-flex items-center gap-2 bg-white border border-slate-200 rounded-lg shadow-sm pl-3 pr-1.5 py-1.5 max-w-[60vw]">
          <span className="text-xs font-semibold text-[#0F2F57] whitespace-nowrap">
            Création 3D
          </span>
          <span className="hidden sm:inline text-xs text-slate-300" aria-hidden="true">·</span>
          <span className="hidden sm:inline text-[11px] font-mono tabular-nums text-slate-500 whitespace-nowrap truncate">
            {bom.totalMeters} m · {bom.collectorCount} coll. · {bom.elbowCount} coudes
          </span>
          <button
            type="button"
            onClick={handleUndo}
            disabled={history.length === 0}
            className="ml-0.5 inline-flex items-center gap-1 px-1.5 h-6 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md disabled:opacity-30 cursor-pointer transition-colors"
            title={`Annuler (Ctrl+Z) · ${history.length}/40 mouvements disponibles`}
            aria-label="Annuler"
          >
            <Undo2 className="w-3.5 h-3.5" />
            {history.length > 0 && (
              <span className="text-[10px] font-mono tabular-nums font-semibold text-slate-500">
                {history.length}
              </span>
            )}
          </button>
        </div>

        {/* Top-right: Relier toggle + primary action + Liste + overflow menu */}
        <div className="pointer-events-auto relative inline-flex items-center gap-1 bg-white border border-slate-200 rounded-lg shadow-sm p-1">
          <button
            type="button"
            onClick={() => {
              setShowMoreMenu(false);
              setLinkMode((v) => {
                const next = !v;
                if (!next) setLinkPortKeys([]);
                else {
                  setSelectedNodeIds([]);
                  setEditingNode(false);
                }
                return next;
              });
            }}
            className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md cursor-pointer whitespace-nowrap transition-colors ${
              linkMode
                ? 'bg-violet-600 text-white hover:bg-violet-700'
                : 'text-violet-700 bg-violet-50 hover:bg-violet-100'
            }`}
            title="Cliquer sur 2 sorties libres en 3D puis sur « Relier » pour les raccorder"
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>Relier</span>
          </button>
          <button
            type="button"
            onClick={() => onProjectToSchema(network)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold text-white bg-[#174A86] hover:bg-[#123c6e] rounded-md cursor-pointer whitespace-nowrap transition-colors"
            title="Lié en direct au schéma 2D — cliquer pour l’ouvrir"
          >
            <Layers className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Schéma 2D</span>
            <span className="sm:hidden">2D</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setShowMoreMenu(false);
              setShowBomModal(true);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 rounded-md cursor-pointer whitespace-nowrap transition-colors"
            title="Voir la liste de matériel 3D"
          >
            <ClipboardList className="w-3.5 h-3.5 text-[#174A86]" />
            <span>Liste</span>
            <span className="font-mono tabular-nums text-slate-400">{bom.items.length}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setShowMoreMenu(false);
              setShowBlankModal(true);
            }}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer whitespace-nowrap transition-colors"
            title="Repartir de 0 (nouveau projet vierge)"
            aria-label="Repartir de 0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Repartir de 0</span>
          </button>
          <button
            type="button"
            onClick={() => setShowMoreMenu((v) => !v)}
            className={`inline-flex items-center justify-center w-7 h-7 rounded-md cursor-pointer transition-colors ${
              showMoreMenu ? 'bg-slate-100 text-slate-900' : 'text-slate-600 hover:bg-slate-100'
            }`}
            aria-label="Plus d’options"
            aria-expanded={showMoreMenu}
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>

          {showMoreMenu && (
            <div className="absolute right-0 top-full mt-1.5 w-48 bg-white border border-slate-200 rounded-lg shadow-lg py-1 z-30">
              <button
                type="button"
                onClick={() => {
                  const starter = createStarterNetwork();
                  resetTransientState();
                  onChangeNetwork(starter);
                  setActivePortKey('n-col-ec:0');
                  setWaterType('c');
                  setShowMoreMenu(false);
                  setTimeout(() => frameCamera('iso'), 40);
                }}
                className="w-full text-left px-3 py-2 text-xs text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Charger l’exemple
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowMoreMenu(false);
                  setShowBlankModal(true);
                }}
                className="w-full text-left px-3 py-2 text-xs text-slate-700 hover:bg-slate-50 inline-flex items-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
                Nouveau réseau vierge
              </button>
              {onExportJson && (
                <button
                  type="button"
                  onClick={() => {
                    setShowMoreMenu(false);
                    onExportJson();
                  }}
                  className="w-full text-left px-3 py-2 text-xs text-[#174A86] hover:bg-slate-50 inline-flex items-center gap-2 cursor-pointer font-medium"
                >
                  <Download className="w-3.5 h-3.5 text-[#174A86]" />
                  Exporter JSON (2D + 3D)
                </button>
              )}
              <div className="my-1 border-t border-slate-100 sm:hidden" />
              <div className="flex items-center justify-around px-2 py-1 sm:hidden">
                {(
                  [
                    ['iso', 'Iso'],
                    ['front', 'Face'],
                    ['top', 'Dessus'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      frameCamera(id);
                      setShowMoreMenu(false);
                    }}
                    className="px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 rounded cursor-pointer"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Subtle centered floating notice */}
      {routeNotice && !dragHud && !pendingSnap && (
        <div className="pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 z-20 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-lg shadow-sm px-3 py-1.5 text-xs font-medium whitespace-nowrap">
          {routeNotice}
        </div>
      )}

      {/* Clickable proposal to attach a tube released close to an open fitting / waiting inlet */}
      {pendingSnap && !dragHud && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 bg-white border border-indigo-200 text-slate-900 rounded-lg shadow-md pl-3 pr-2 py-1.5 text-xs whitespace-nowrap">
          <Link2 className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
          <span>
            Accrocher à <strong className="font-semibold">{pendingSnap.targetLabel}</strong>{' '}
            <span className="text-slate-500 font-mono">
              ({Math.round(pendingSnap.distanceM * 100)} cm)
            </span>{' '}
            ?
          </span>
          <button
            type="button"
            onClick={handleConfirmPendingSnap}
            className="px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-md cursor-pointer transition-colors"
          >
            Accrocher
          </button>
          <button
            type="button"
            onClick={() => setPendingSnap(null)}
            className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded cursor-pointer"
            title="Ignorer"
            aria-label="Ignorer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Live drag feedback badge (orientation degrees / DTU bend radius) */}
      {dragHud && (
        <div
          className={`pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 z-20 rounded-lg shadow-md px-3 py-1.5 text-xs font-semibold font-mono whitespace-nowrap border ${
            dragHud.tone === 'limit'
              ? 'bg-red-50 border-red-300 text-red-900'
              : dragHud.tone === 'warn'
              ? 'bg-amber-50 border-amber-300 text-amber-900'
              : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          {dragHud.text}
        </div>
      )}

      {/* Compact camera viewpoint strip on right edge (desktop / tablet) */}
      <div className="hidden sm:flex flex-col absolute top-14 right-3 z-10 bg-white border border-slate-200 rounded-lg shadow-sm p-0.5 gap-0.5">
        {(
          [
            ['iso', 'Iso'],
            ['front', 'Face'],
            ['top', 'Dessus'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => frameCamera(id)}
            className="px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer transition-colors"
            title={`Vue ${label.toLowerCase()}`}
          >
            {label}
          </button>
        ))}
        <div className="my-0.5 border-t border-slate-100" />
        <button
          type="button"
          onClick={focusSelected}
          className="px-2 py-1 text-[11px] font-medium text-[#174A86] hover:bg-sky-50 rounded-md cursor-pointer transition-colors"
          title="Centrer la caméra sur la pièce sélectionnée (F) · Clic droit sur tube : insérer une pièce · Clic droit glissé : déplacer · Double-clic : viser · Flèches/ZQSD : voler librement (E/C hauteur)"
        >
          Viser
        </button>
      </div>

      {/* Right-click context menu on a 3D pipe to splice fittings inline */}
      {tubeMenu && (
        <div
          className="absolute z-30 w-56 bg-white border border-slate-200 rounded-lg shadow-lg overflow-hidden"
          style={{ left: tubeMenu.x, top: tubeMenu.y }}
          onContextMenu={(e) => e.preventDefault()}
        >
          <div className="flex items-center justify-between gap-2 px-3 py-2 bg-slate-50 border-b border-slate-100">
            <span className="text-[11px] font-semibold text-[#0F2F57] font-mono tabular-nums truncate">
              À {tubeMenu.distanceM.toFixed(2).replace('.', ',')} m · Ø{tubeMenu.diameter}
            </span>
            <span className="text-[10px] text-slate-400 font-mono tabular-nums whitespace-nowrap">
              /{tubeMenu.totalLen.toFixed(2).replace('.', ',')} m
            </span>
          </div>
          <div className="py-1">
            {(
              [
                { kind: 'vanne', label: 'Vanne d’arrêt', icon: ToggleRight, cls: 'text-emerald-600' },
                { kind: 'te', label: 'Té (piquage)', icon: GitBranch, cls: 'text-[#174A86]' },
                { kind: 'collecteur_3', label: 'Collecteur 3 voies', icon: Layers, cls: 'text-[#174A86]' },
                { kind: 'collecteur_4', label: 'Collecteur 4 voies', icon: Layers, cls: 'text-[#174A86]' },
                { kind: 'coude', label: 'Coude 90°', icon: CornerDownRight, cls: 'text-amber-600' },
                { kind: 'chauffe_eau', label: 'Chauffe-eau (EF → EC)', icon: Flame, cls: 'text-red-500' },
              ] as const
            ).map(({ kind, label, icon: Icon, cls }) => (
              <button
                key={kind}
                type="button"
                onClick={() => handleInsertOnTube(kind)}
                className="w-full flex items-center gap-2.5 px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-50 hover:text-slate-900 cursor-pointer transition-colors"
              >
                <Icon className={`w-3.5 h-3.5 shrink-0 ${cls}`} />
                <span>{label}</span>
              </button>
            ))}
            <div className="my-1 border-t border-slate-100" />
            <button
              type="button"
              onClick={() => handleInsertOnTube('split')}
              className="w-full flex items-center gap-2.5 px-3 py-1.5 text-left text-xs text-slate-600 hover:bg-slate-50 hover:text-slate-900 cursor-pointer transition-colors"
            >
              <Scissors className="w-3.5 h-3.5 shrink-0 text-slate-400" />
              <span>Couper le tube en 2</span>
            </button>
          </div>
        </div>
      )}

      {/* Floating Relier bar when picking 2 ports to connect */}
      {linkMode && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center justify-center gap-2 bg-white border border-violet-300 rounded-lg shadow-lg px-3 py-2 max-w-[94vw]">
          <span className="text-xs font-semibold text-violet-800 whitespace-nowrap">
            {linkPortKeys.length === 0
              ? '1. Cliquez sur la 1ʳᵉ sortie'
              : linkPortKeys.length === 1
              ? '2. Cliquez sur la 2ᵉ sortie'
              : (() => {
                  const p1 = findPortByKey(linkPortKeys[0]);
                  const p2 = findPortByKey(linkPortKeys[1]);
                  const l1 = p1 ? layout.byId.get(p1.nodeId)?.node.label || 'Sortie 1' : 'Sortie 1';
                  const l2 = p2 ? layout.byId.get(p2.nodeId)?.node.label || 'Sortie 2' : 'Sortie 2';
                  return `${l1} (${p1?.label || ''}) → ${l2} (${p2?.label || ''})`;
                })()}
          </span>
          {linkPortKeys.length === 2 && (
            <>
              <select
                value={tubeDia}
                onChange={(e) => setTubeDia(e.target.value as BuilderDiameter)}
                className="px-1.5 py-1 text-[11px] font-mono bg-white border border-slate-300 rounded-md"
              >
                {BUILDER_DIAMETERS.map((d) => (
                  <option key={d} value={d}>Ø{d}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleConnectTwoPorts}
                className="inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold text-white bg-violet-600 hover:bg-violet-700 rounded-md cursor-pointer whitespace-nowrap"
              >
                <Link2 className="w-3.5 h-3.5" />
                Relier
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => {
              setLinkMode(false);
              setLinkPortKeys([]);
            }}
            className="px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 rounded-md cursor-pointer"
          >
            Annuler
          </button>
        </div>
      )}

      {/* Empty state overlay when the 3D network has been reset to 0 pieces */}
      {network.nodes.length === 0 && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-4">
          <div className="pointer-events-auto bg-white border border-slate-200 rounded-xl shadow-lg p-5 max-w-sm w-full text-center space-y-3">
            <h2 className="text-sm font-semibold text-[#0F2F57]">Réseau 3D vierge</h2>
            <p className="text-xs text-slate-600">
              Choisissez un point de départ, ou placez des pièces libres à relier ensuite.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowBlankModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#174A86] hover:bg-[#123c6e] rounded-md cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Choisir un départ
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = 'b-' + Date.now();
                  commitNetwork({
                    ...network,
                    nodes: [
                      {
                        id,
                        parentId: null,
                        parentPort: 0,
                        freePos: { x: 0, y: 0.45, z: 0 },
                        kind: 'collecteur',
                        label: 'Collecteur 4 voies M/F',
                        water: 'f',
                        diameter: '20',
                        dir: '+x',
                        outletDir: '+z',
                        collectorInletGender: 'femelle',
                        ways: 4,
                        integratedValves: true,
                      },
                    ],
                  });
                  setFreeInsertMode(true);
                  setSelectedNodeIds([id]);
                  setEditingNode(false);
                  setDockOpen(true);
                  setTimeout(() => frameCamera('iso'), 40);
                }}
                className="px-3 py-2 text-xs font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-md cursor-pointer"
              >
                Pièce libre
              </button>
              <button
                type="button"
                onClick={() => {
                  const starter = createStarterNetwork();
                  resetTransientState();
                  onChangeNetwork(starter);
                  setActivePortKey('n-col-ec:0');
                  setWaterType('c');
                  setTimeout(() => frameCamera('iso'), 40);
                }}
                className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer"
              >
                Charger l’exemple
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Calm, single-mode collapsible Bottom Dock */}
      {network.nodes.length > 0 && (
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 w-[min(900px,95vw)] flex flex-col items-center">
        {!dockOpen ? (
          <button
            type="button"
            onClick={() => setDockOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-[#0F2F57] hover:bg-slate-50 shadow-md cursor-pointer"
          >
            <ChevronUp className="w-4 h-4 text-[#174A86]" />
            {editingNode && selectedNode ? `Modifier : ${selectedNode.label}` : 'Construire'}
          </button>
        ) : (
          <div className="w-full bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
            {/* Slim Dock Header: single port dropdown + waiting alert + hide toggle */}
            <div className="flex items-center justify-between gap-2 px-3 py-2 bg-slate-50 border-b border-slate-200">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                {selectedNodes.length > 1 ? (
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xs font-semibold text-[#174A86] shrink-0">
                      {selectedNodes.length} pièces sélectionnées
                    </span>
                    <span className="hidden sm:inline text-[11px] text-slate-400 truncate">
                      Ctrl+clic pour ajouter/retirer
                    </span>
                  </div>
                ) : editingNode && selectedNode ? (
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[11px] font-medium text-slate-500 shrink-0">
                      Modification
                    </span>
                    <span className="text-xs font-semibold text-slate-900 truncate">
                      {selectedNode.label}
                    </span>
                    <span className="hidden sm:inline text-[11px] text-slate-400 shrink-0">
                      · Ctrl+clic multi-sélection
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <div className="inline-flex items-center p-0.5 bg-slate-200/70 rounded-md shrink-0">
                      <button
                        type="button"
                        onClick={() => setFreeInsertMode(false)}
                        className={`px-2 py-0.5 text-[11px] font-medium rounded cursor-pointer transition-colors ${
                          !freeInsertMode
                            ? 'bg-white text-[#174A86] shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Raccorder
                      </button>
                      <button
                        type="button"
                        onClick={() => setFreeInsertMode(true)}
                        className={`px-2 py-0.5 text-[11px] font-medium rounded cursor-pointer transition-colors ${
                          freeInsertMode
                            ? 'bg-indigo-600 text-white shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                        title="Placer une pièce indépendante dans l’espace 3D puis la relier ensuite"
                      >
                        Pièce libre
                      </button>
                    </div>
                    {freeInsertMode ? (
                      <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                        <span className="hidden lg:inline text-[11px] text-indigo-700 font-medium truncate">
                          Orientation (°)
                        </span>
                        {(['x', 'y', 'z'] as const).map((ax) => (
                          <label
                            key={ax}
                            className="inline-flex items-center gap-0.5 text-[11px] text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded uppercase font-mono"
                            title={`Rotation initiale autour de l’axe ${ax.toUpperCase()} en degrés`}
                          >
                            R{ax}
                            <input
                              type="number"
                              step={15}
                              value={freeRot[ax]}
                              onChange={(e) => {
                                const v = Number(e.target.value);
                                if (!Number.isFinite(v)) return;
                                setFreeRot((prev) => ({
                                  ...prev,
                                  [ax]: ((Math.round(v) + 180) % 360 + 360) % 360 - 180,
                                }));
                              }}
                              className="w-11 px-1 py-0 text-[11px] bg-white border border-indigo-200 rounded text-slate-900 text-right"
                            />
                          </label>
                        ))}
                        {hasFreeRot(freeRot) && (
                          <button
                            type="button"
                            onClick={() => setFreeRot({ x: 0, y: 0, z: 0 })}
                            className="text-[11px] text-indigo-600 hover:text-indigo-900 px-1 py-0.5 rounded hover:bg-indigo-100 cursor-pointer"
                            title="Remettre la rotation initiale à 0°"
                          >
                            0°
                          </button>
                        )}
                      </div>
                    ) : layout.openPorts.length === 0 ? (
                      <span className="text-xs text-amber-700 font-medium truncate">
                        Aucune sortie libre
                      </span>
                    ) : (
                      <select
                        value={activePortIdentity}
                        onChange={(e) => {
                          setActivePortKey(e.target.value);
                          setSelectedNodeIds([]);
                          setEditingNode(false);
                        }}
                        title={
                          breadcrumb.length > 0
                            ? `${breadcrumb.map((b) => b.label).join(' → ')}${activePort ? ` → ${activePort.label}` : ''}`
                            : undefined
                        }
                        className="min-w-0 flex-1 max-w-xs px-2 py-1 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-md truncate cursor-pointer"
                      >
                        {layout.openPorts.map((p) => {
                          const key = `${p.nodeId}:${p.portIndex}`;
                          const parentNode = layout.byId.get(p.nodeId)?.node;
                          const shortParent =
                            parentNode?.kind === 'collecteur'
                              ? `Coll. ${parentNode.ways}V`
                              : parentNode?.kind === 'te'
                              ? 'Té'
                              : parentNode?.kind === 'compteur'
                              ? 'Compteur'
                              : parentNode?.kind === 'tube'
                              ? `Tube Ø${parentNode.diameter}`
                              : parentNode?.label || 'Pièce';
                          return (
                            <option key={key} value={key}>
                              {shortParent} · {p.label} ({p.water === 'c' ? 'EC' : 'EF'})
                            </option>
                          );
                        })}
                      </select>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {!editingNode && layout.fixtureTargets.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const first = layout.fixtureTargets[0];
                      setWaterType(first.water);
                      const matchOpen = layout.openPorts.find((p) => p.water === first.water);
                      if (matchOpen) setActivePortKey(`${matchOpen.nodeId}:${matchOpen.portIndex}`);
                      setRouteTargetKey(`${first.nodeId}:${first.portIndex}`);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-md cursor-pointer whitespace-nowrap transition-colors"
                    title="Sélectionner la prochaine entrée en attente"
                  >
                    <Link2 className="w-3 h-3" />
                    {layout.fixtureTargets.length} à raccorder
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDockOpen(false)}
                  className="inline-flex items-center justify-center w-7 h-7 text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 rounded-md cursor-pointer"
                  title="Masquer le panneau (H)"
                  aria-label="Masquer le panneau"
                >
                  <ChevronDown className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Dock Body: Batch Edit (multi-select) OR focused Single Edit OR Add mode */}
            {selectedNodes.length > 1 ? (() => {
              const hasTube = selectedNodes.some((n) => n.kind === 'tube');
              const hasElbow = selectedNodes.some((n) => n.kind === 'coude');
              const hasFitting = selectedNodes.some(
                (n) =>
                  n.kind === 'coude' ||
                  n.kind === 'te' ||
                  n.kind === 'vanne' ||
                  n.kind === 'collecteur'
              );
              const canDeleteAny = selectedNodes.some((n) => Boolean(n.parentId) || n.kind !== 'compteur');
              const commonDia = selectedNodes.every((n) => n.diameter === selectedNodes[0].diameter)
                ? selectedNodes[0].diameter
                : '';
              const commonWater = selectedNodes.every((n) => n.water === selectedNodes[0].water)
                ? selectedNodes[0].water
                : '';
              const tubeNodes = selectedNodes.filter((n) => n.kind === 'tube');
              const commonFinish =
                tubeNodes.length > 0 &&
                tubeNodes.every((n) => (n.finish || 'gaine') === (tubeNodes[0].finish || 'gaine'))
                  ? tubeNodes[0].finish || 'gaine'
                  : '';
              const fittingNodes = selectedNodes.filter(
                (n) =>
                  n.kind === 'coude' ||
                  n.kind === 'te' ||
                  n.kind === 'vanne' ||
                  n.kind === 'collecteur'
              );
              const commonMode =
                fittingNodes.length > 0 &&
                fittingNodes.every(
                  (n) => (n.fittingMode || 'sertir') === (fittingNodes[0].fittingMode || 'sertir')
                )
                  ? fittingNodes[0].fittingMode || 'sertir'
                  : '';

              return (
                <div className="p-3 flex flex-wrap items-center gap-2">
                  <select
                    value={commonDia}
                    onChange={(e) => {
                      const d = e.target.value as BuilderDiameter;
                      if (!d) return;
                      handleBatchUpdate((n) => ({
                        diameter: d,
                        ...(n.kind === 'tube' ? { label: `Tube ${n.lengthM ?? 1} m Ø${d}` } : {}),
                      }));
                    }}
                    className="px-2 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md text-slate-900"
                    title="Appliquer le diamètre à toute la sélection"
                  >
                    <option value="">Ø (mixte)</option>
                    {BUILDER_DIAMETERS.map((d) => (
                      <option key={d} value={d}>Ø{d} mm</option>
                    ))}
                  </select>

                  <select
                    value={commonWater}
                    onChange={(e) => {
                      const w = e.target.value as WaterType;
                      if (!w) return;
                      handleBatchUpdate(() => ({ water: w }));
                    }}
                    className="px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900"
                    title="Changer le circuit EF/EC sur toute la sélection"
                  >
                    <option value="">Circuit (mixte)</option>
                    <option value="f">Eau froide (EF)</option>
                    <option value="c">Eau chaude (EC)</option>
                  </select>

                  {hasTube && (
                    <>
                      <select
                        value={commonFinish}
                        onChange={(e) => {
                          const f = e.target.value as TubeFinish;
                          if (!f) return;
                          handleBatchUpdate((n) => (n.kind === 'tube' ? { finish: f } : null));
                        }}
                        className="px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900"
                        title="Appliquer la finition à tous les tubes sélectionnés"
                      >
                        <option value="">Finition (mixte)</option>
                        <option value="nu">Nu</option>
                        <option value="gaine">Gainé</option>
                        <option value="isole">Isolé</option>
                      </select>
                      <label className="inline-flex items-center gap-1 text-xs text-slate-600">
                        Long.
                        <input
                          type="number"
                          min={0.2}
                          max={40}
                          step={0.1}
                          placeholder="—"
                          onChange={(e) => {
                            const v = parseFloat(e.target.value);
                            if (!Number.isFinite(v) || v < 0.15) return;
                            handleBatchUpdate((n) =>
                              n.kind === 'tube'
                                ? { lengthM: v, label: `Tube ${v} m Ø${n.diameter}` }
                                : null
                            );
                          }}
                          className="w-16 px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md text-right"
                          title="Appliquer la même longueur à tous les tubes sélectionnés"
                        />
                        <span className="text-slate-400">m</span>
                      </label>
                    </>
                  )}

                  {hasFitting && (
                    <select
                      value={commonMode}
                      onChange={(e) => {
                        const mode = e.target.value as FittingConnectionMode;
                        if (!mode) return;
                        handleBatchUpdate((n) =>
                          n.kind === 'coude' ||
                          n.kind === 'te' ||
                          n.kind === 'vanne' ||
                          n.kind === 'collecteur'
                            ? { fittingMode: mode }
                            : null
                        );
                      }}
                      className="px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900"
                      title="Type de raccordement (à sertir par défaut)"
                    >
                      <option value="">Raccord (mixte)</option>
                      <option value="sertir">À sertir</option>
                      <option value="visser">À visser</option>
                    </select>
                  )}

                  {hasElbow && (
                    <div className="inline-flex items-center gap-1">
                      <span className="text-[11px] text-slate-500">Angle</span>
                      {[0, 90, 180, 270].map((a) => (
                        <button
                          key={a}
                          type="button"
                          onClick={() => handleBatchElbowAngle(a)}
                          className="px-1.5 py-1 text-[11px] font-mono bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md cursor-pointer"
                        >
                          {a}°
                        </button>
                      ))}
                    </div>
                  )}

                  {selectedValves.length >= 2 && (
                    <button
                      type="button"
                      onClick={handleGroupSelectedValves}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-md cursor-pointer whitespace-nowrap transition-colors"
                      title="Remplacer les vannes sélectionnées par un collecteur unique à vannes intégrées"
                    >
                      <Layers className="w-3.5 h-3.5" />
                      Regrouper en collecteur ({selectedValves.length} voies)
                    </button>
                  )}

                  {selectedPipes.length >= 2 && (
                    <div className="inline-flex items-center gap-1.5">
                      {collectorNodes.length > 0 && (
                        <select
                          value={
                            collectorNodes.some((c) => c.id === targetCollectorId)
                              ? targetCollectorId
                              : ''
                          }
                          onChange={(e) => setTargetCollectorId(e.target.value)}
                          className="px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-800 max-w-[190px]"
                          title="Choisir un collecteur existant ou en créer un nouveau"
                        >
                          <option value="">Nouveau collecteur</option>
                          {collectorNodes.map((c) => {
                            const ways = c.ways || 4;
                            const usedCount = network.nodes.filter(
                              (n) => n.parentId === c.id && n.parentPort < ways
                            ).length;
                            const freeCount = Math.max(0, ways - usedCount);
                            return (
                              <option key={c.id} value={c.id}>
                                {c.label} ({freeCount} libre{freeCount > 1 ? 's' : ''})
                              </option>
                            );
                          })}
                        </select>
                      )}
                      <button
                        type="button"
                        onClick={handleConnectPipesToCollector}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#174A86] hover:bg-[#123c6e] rounded-md cursor-pointer whitespace-nowrap transition-colors"
                        title="Brancher les conduites sélectionnées sur les voies d’un collecteur"
                      >
                        <Link2 className="w-3.5 h-3.5" />
                        Brancher sur un collecteur
                      </button>
                    </div>
                  )}

                  <div className="ml-auto flex items-center gap-1.5">
                    {canDeleteAny && (
                      <button
                        type="button"
                        onClick={handleBatchDelete}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Suppr.
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedNodeIds([]);
                        setEditingNode(false);
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer whitespace-nowrap"
                    >
                      Terminer
                    </button>
                  </div>
                </div>
              );
            })() : editingNode && selectedNode ? (
              <div className="p-3 flex flex-wrap items-center gap-2.5">
                {selectedNode.kind === 'tube' && (() => {
                  const selPl = layout.byId.get(selectedNode.id);
                  const limits = getDtuBendLimits(selectedNode.diameter);
                  const isBent = Boolean(selectedNode.bendOffset || selectedNode.endOffset);
                  const rMm =
                    selPl?.curveMinRadiusM !== undefined && Number.isFinite(selPl.curveMinRadiusM)
                      ? Math.round(selPl.curveMinRadiusM * 1000)
                      : null;
                  return (
                    <>
                      <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                        Longueur
                        <input
                          type="number"
                          min={0.2}
                          max={40}
                          step={0.1}
                          value={selectedNode.lengthM ?? 1}
                          onChange={(e) => {
                            const v = Math.max(0.15, Math.min(40, Number(e.target.value) || 0.5));
                            handleUpdateSelected({
                              lengthM: v,
                              endOffset: undefined,
                              bendOffset: undefined,
                              label: `Tube ${v} m Ø${selectedNode.diameter}`,
                            });
                          }}
                          className="w-16 px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md text-right text-slate-900"
                        />
                        <span className="text-slate-400">m</span>
                      </label>
                      <select
                        value={selectedNode.diameter}
                        onChange={(e) =>
                          handleUpdateSelected({ diameter: e.target.value as BuilderDiameter })
                        }
                        className="px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md text-slate-900"
                      >
                        {BUILDER_DIAMETERS.map((d) => (
                          <option key={d} value={d}>Ø{d} mm</option>
                        ))}
                      </select>
                      <select
                        value={selectedNode.finish || 'gaine'}
                        onChange={(e) =>
                          handleUpdateSelected({ finish: e.target.value as TubeFinish })
                        }
                        className="px-2 py-1 text-xs bg-white border border-slate-300 rounded-md text-slate-900"
                      >
                        <option value="nu">Nu</option>
                        <option value="gaine">Gainé</option>
                        <option value="isole">Isolé</option>
                      </select>
                      {isBent && (
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateSelected({
                              bendOffset: undefined,
                              endOffset: undefined,
                            })
                          }
                          className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer whitespace-nowrap"
                          title="Supprimer la courbure et réaligner le tube sur l’axe de son accessoire"
                        >
                          Remettre droit
                        </button>
                      )}
                      <span
                        className={`text-[11px] whitespace-nowrap ${
                          selPl?.curveDtuStatus === 'limit'
                            ? 'text-red-700 font-semibold'
                            : selPl?.curveDtuStatus === 'tool_required'
                            ? 'text-amber-700 font-medium'
                            : 'text-slate-500'
                        }`}
                      >
                        {rMm !== null
                          ? `R ${rMm} mm (DTU min ${limits.handMinMm} mm main / ${limits.toolMinMm} mm ressort)`
                          : `Glissez ● bleu pour courber · ◆ vert pour placer (DTU ≥ ${limits.handMinMm} mm)`}
                      </span>
                    </>
                  );
                })()}

                {selectedNode.kind === 'coude' && (() => {
                  const selPl = layout.byId.get(selectedNode.id);
                  const inVec = selPl?.inVec || {
                    x: selPl?.inDir === '+x' ? 1 : selPl?.inDir === '-x' ? -1 : 0,
                    y: selPl?.inDir === '+y' ? 1 : selPl?.inDir === '-y' ? -1 : 0,
                    z: selPl?.inDir === '+z' ? 1 : selPl?.inDir === '-z' ? -1 : 0,
                  };
                  const currentDeg =
                    typeof selectedNode.elbowAngleDeg === 'number'
                      ? normalizeAngleDeg(selectedNode.elbowAngleDeg)
                      : angleFromDirKey(inVec, selPl?.outDir || selectedNode.dir);
                  const applyAngle = (rawDeg: number) => {
                    const deg = normalizeAngleDeg(rawDeg);
                    const outVec = elbowOutVecFromAngle(inVec, deg);
                    handleUpdateSelected({
                      elbowAngleDeg: deg,
                      dir: nearestDirKey(outVec),
                      label: `Coude 90° ${formatElbowAngleShort(deg, inVec)}`,
                    });
                  };
                  return (
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-700">
                      <span className="font-medium text-slate-500">Orientation</span>
                      <input
                        type="range"
                        min={0}
                        max={355}
                        step={5}
                        value={currentDeg}
                        onChange={(e) => applyAngle(Number(e.target.value))}
                        className="w-28 sm:w-36 accent-[#174A86] cursor-pointer"
                        title="Rotation en degrés autour du tuyau d’entrée"
                      />
                      <div className="inline-flex items-center gap-1">
                        <input
                          type="number"
                          min={0}
                          max={359}
                          step={1}
                          value={currentDeg}
                          onChange={(e) => applyAngle(Number(e.target.value) || 0)}
                          className="w-14 px-1.5 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md text-right"
                        />
                        <span className="font-mono text-slate-500">°</span>
                      </div>
                      <div className="inline-flex items-center gap-1">
                        {[0, 90, 180, 270].map((a) => (
                          <button
                            key={a}
                            type="button"
                            onClick={() => applyAngle(a)}
                            className={`px-2 py-1 text-[11px] font-mono rounded-md cursor-pointer transition-colors ${
                              currentDeg === a
                                ? 'bg-[#174A86] text-white'
                                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                            }`}
                          >
                            {a}°
                          </button>
                        ))}
                      </div>
                      <span className="hidden md:inline text-[11px] text-slate-400">
                        · Glissez la poignée jaune
                      </span>
                    </div>
                  );
                })()}

                {selectedNode.kind === 'te' && (() => {
                  const selPl = layout.byId.get(selectedNode.id);
                  const inVec = selPl?.inVec || {
                    x: selPl?.inDir === '+x' ? 1 : selPl?.inDir === '-x' ? -1 : 0,
                    y: selPl?.inDir === '+y' ? 1 : selPl?.inDir === '-y' ? -1 : 0,
                    z: selPl?.inDir === '+z' ? 1 : selPl?.inDir === '-z' ? -1 : 0,
                  };
                  const currentDeg =
                    typeof selectedNode.branchAngleDeg === 'number'
                      ? normalizeAngleDeg(selectedNode.branchAngleDeg)
                      : angleFromDirKey(inVec, selectedNode.branchDir || selPl?.ports[1]?.dir || '+y');
                  const applyBrAngle = (rawDeg: number) => {
                    const deg = normalizeAngleDeg(rawDeg);
                    const bv = elbowOutVecFromAngle(inVec, deg);
                    handleUpdateSelected({
                      branchAngleDeg: deg,
                      branchDir: nearestDirKey(bv),
                    });
                  };
                  return (
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-700">
                      <span className="font-medium text-slate-500">Piquage</span>
                      <input
                        type="range"
                        min={0}
                        max={355}
                        step={5}
                        value={currentDeg}
                        onChange={(e) => applyBrAngle(Number(e.target.value))}
                        className="w-28 sm:w-32 accent-[#174A86] cursor-pointer"
                      />
                      <span className="font-mono text-xs text-slate-700 w-9 text-right">
                        {currentDeg}°
                      </span>
                      <span className="hidden md:inline text-[11px] text-slate-400">
                        · Glissez la poignée jaune
                      </span>
                    </div>
                  );
                })()}

                {selectedNode.kind === 'collecteur' && (() => {
                  const selPl = layout.byId.get(selectedNode.id);
                  const inVec = selPl?.inVec || {
                    x: selPl?.inDir === '+x' ? 1 : selPl?.inDir === '-x' ? -1 : 0,
                    y: selPl?.inDir === '+y' ? 1 : selPl?.inDir === '-y' ? -1 : 0,
                    z: selPl?.inDir === '+z' ? 1 : selPl?.inDir === '-z' ? -1 : 0,
                  };
                  const fbOut = selPl
                    ? resolveCollectorOutletDir(selPl.inDir, selectedNode.outletDir)
                    : selectedNode.outletDir || '+z';
                  const currentDeg =
                    typeof selectedNode.outletAngleDeg === 'number'
                      ? normalizeAngleDeg(selectedNode.outletAngleDeg)
                      : angleFromDirKey(inVec, fbOut);
                  const applyColAngle = (rawDeg: number) => {
                    const deg = normalizeAngleDeg(rawDeg);
                    const ov = elbowOutVecFromAngle(inVec, deg);
                    handleUpdateSelected({
                      outletAngleDeg: deg,
                      outletDir: nearestDirKey(ov),
                    });
                  };
                  return (
                    <>
                      <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                        Voies
                        <select
                          value={selectedNode.ways || 5}
                          onChange={(e) => {
                            const ways = Number(e.target.value);
                            handleUpdateSelected({ ways, label: `Collecteur ${ways} voies` });
                          }}
                          className="px-2 py-1 text-xs bg-white border border-slate-300 rounded-md text-slate-900"
                        >
                          {[2, 3, 4, 5, 6, 7, 8].map((w) => (
                            <option key={w} value={w}>{w} voies</option>
                          ))}
                        </select>
                      </label>
                      <div className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                        <span>Départs</span>
                        <input
                          type="range"
                          min={0}
                          max={355}
                          step={5}
                          value={currentDeg}
                          onChange={(e) => applyColAngle(Number(e.target.value))}
                          className="w-24 accent-[#174A86] cursor-pointer"
                        />
                        <span className="font-mono text-slate-800 w-9 text-right">{currentDeg}°</span>
                      </div>
                      <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                        Entrée
                        <select
                          value={selectedNode.collectorInletGender || 'femelle'}
                          onChange={(e) =>
                            handleUpdateSelected({
                              collectorInletGender: e.target.value as 'male' | 'femelle',
                            })
                          }
                          className="px-2 py-1 text-xs bg-white border border-slate-300 rounded-md text-slate-900"
                        >
                          <option value="femelle">Femelle → sortie Mâle</option>
                          <option value="male">Mâle → sortie Femelle</option>
                        </select>
                      </label>
                    </>
                  );
                })()}

                {selectedNode.kind === 'vanne' && (
                  <div className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                    <span>Orientation</span>
                    <input
                      type="range"
                      min={0}
                      max={355}
                      step={5}
                      value={normalizeAngleDeg(selectedNode.rollAngleDeg || 0)}
                      onChange={(e) =>
                        handleUpdateSelected({ rollAngleDeg: normalizeAngleDeg(Number(e.target.value)) })
                      }
                      className="w-24 accent-[#174A86] cursor-pointer"
                    />
                    <span className="font-mono text-slate-800 w-9 text-right">
                      {normalizeAngleDeg(selectedNode.rollAngleDeg || 0)}°
                    </span>
                  </div>
                )}

                {(selectedNode.kind === 'coude' ||
                  selectedNode.kind === 'te' ||
                  selectedNode.kind === 'vanne' ||
                  selectedNode.kind === 'collecteur') && (
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                    Raccord
                    <select
                      value={selectedNode.fittingMode || 'sertir'}
                      onChange={(e) =>
                        handleUpdateSelected({ fittingMode: e.target.value as FittingConnectionMode })
                      }
                      className="px-2 py-1 text-xs bg-white border border-slate-300 rounded-md text-slate-900"
                    >
                      <option value="sertir">À sertir</option>
                      <option value="visser">À visser</option>
                    </select>
                  </label>
                )}

                {selectedNode.kind === 'raccord' && (() => {
                  const tt = selectedNode.terminalType || 'raccord_f_15_21';
                  const spec = TERMINAL_FIXTURE_SPEC[tt];
                  const curMount = selectedNode.mounting ?? spec.defaultMounting;
                  const curSchell = selectedNode.wallSchell ?? spec.defaultSchell;
                  return (
                    <>
                      <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                        Pose
                        <select
                          value={curMount}
                          onChange={(e) =>
                            handleUpdateSelected({ mounting: e.target.value as OutletMounting })
                          }
                          className="px-2 py-1 text-xs bg-white border border-slate-300 rounded-md text-slate-900"
                        >
                          {(Object.keys(MOUNTING_LABELS) as OutletMounting[]).map((k) => (
                            <option key={k} value={k}>
                              {MOUNTING_LABELS[k]}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label
                        className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer select-none"
                        title={spec.schellLabel}
                      >
                        <input
                          type="checkbox"
                          checked={curSchell}
                          onChange={(e) => handleUpdateSelected({ wallSchell: e.target.checked })}
                          className="w-3.5 h-3.5 rounded border-slate-300 text-[#174A86]"
                        />
                        {spec.schellShortLabel}
                      </label>
                    </>
                  );
                })()}

                {(selectedNode.kind === 'vanne' || selectedNode.kind === 'raccord' || selectedNode.kind === 'compteur') && (
                  <span className="text-xs text-slate-500">
                    {selectedNode.kind === 'raccord' && selectedNode.terminalType === 'chauffe_eau'
                      ? 'EF + EC sous le ballon · Mâle 3/4" (20×27)'
                      : selectedNode.kind === 'compteur'
                      ? `Départ ${selectedNode.startType === 'compteur_f_20_27' ? 'Femelle' : 'Mâle'} 3/4" (20×27)`
                      : selectedNode.kind === 'raccord' && isDualWaterFixture(selectedNode.terminalType)
                      ? `1C + 1F · ${TERMINAL_FIXTURE_SPEC[selectedNode.terminalType!].threadLabel} même plan`
                      : selectedNode.kind === 'raccord' && selectedNode.terminalType
                      ? `Ø${selectedNode.diameter} · ${TERMINAL_FIXTURE_SPEC[selectedNode.terminalType].threadLabel}`
                      : `Ø${selectedNode.diameter} mm · ${selectedNode.water === 'c' ? 'Eau chaude' : 'Eau froide'}`}
                  </span>
                )}

                {!selectedNode.parentId && selectedNode.kind !== 'compteur' && (() => {
                  const pos = selectedNode.freePos || layout.byId.get(selectedNode.id)?.start || { x: 0, y: 0.45, z: 0 };
                  const rot = selectedNode.freeRot || { x: 0, y: 0, z: 0 };
                  const wrapDeg = (val: number) =>
                    ((Math.round(val) + 180) % 360 + 360) % 360 - 180;
                  return (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <div className="inline-flex items-center gap-1.5 text-[11px] text-indigo-700 bg-indigo-50 px-2 py-1 rounded-md">
                        <span className="font-semibold">Libre</span>
                        {(['x', 'y', 'z'] as const).map((ax) => (
                          <label key={ax} className="inline-flex items-center gap-0.5 uppercase font-mono">
                            {ax}
                            <input
                              type="number"
                              step={0.1}
                              value={Math.round(pos[ax] * 100) / 100}
                              onChange={(e) => {
                                const v = Number(e.target.value);
                                if (!Number.isFinite(v)) return;
                                handleUpdateSelected({
                                  freePos: {
                                    ...pos,
                                    [ax]: ax === 'y' ? Math.max(0.1, v) : v,
                                  },
                                });
                              }}
                              className="w-12 px-1 py-0.5 text-[11px] bg-white border border-indigo-200 rounded text-slate-900 text-right"
                            />
                          </label>
                        ))}
                      </div>
                      <div className="inline-flex items-center gap-1.5 text-[11px] text-indigo-700 bg-indigo-50 px-2 py-1 rounded-md">
                        <span className="font-semibold">Rot (°)</span>
                        {(['x', 'y', 'z'] as const).map((ax) => (
                          <span key={ax} className="inline-flex items-center gap-0.5">
                            <label className="inline-flex items-center gap-0.5 uppercase font-mono">
                              {ax}
                              <input
                                type="number"
                                step={15}
                                value={Math.round(rot[ax])}
                                onChange={(e) => {
                                  const v = Number(e.target.value);
                                  if (!Number.isFinite(v)) return;
                                  handleUpdateSelected({
                                    freeRot: {
                                      ...rot,
                                      [ax]: wrapDeg(v),
                                    },
                                  });
                                }}
                                className="w-11 px-1 py-0.5 text-[11px] bg-white border border-indigo-200 rounded text-slate-900 text-right"
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateSelected({
                                  freeRot: {
                                    ...rot,
                                    [ax]: wrapDeg(rot[ax] + 90),
                                  },
                                })
                              }
                              className="px-1 py-0.5 text-[10px] font-medium bg-white border border-indigo-200 rounded hover:bg-indigo-100 text-indigo-700 cursor-pointer"
                              title={`Pivoter de +90° autour de l’axe ${ax.toUpperCase()}`}
                            >
                              +90
                            </button>
                          </span>
                        ))}
                        {hasFreeRot(rot) && (
                          <button
                            type="button"
                            onClick={() => handleUpdateSelected({ freeRot: { x: 0, y: 0, z: 0 } })}
                            className="px-1.5 py-0.5 text-[10px] font-medium text-indigo-700 hover:bg-indigo-100 rounded cursor-pointer"
                            title="Réinitialiser la rotation à 0°"
                          >
                            0°
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })()}

                <div className="ml-auto flex items-center gap-1.5">
                  {(selectedNode.parentId || selectedNode.kind !== 'compteur') && (
                    <button
                      type="button"
                      onClick={handleDeleteSelected}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 rounded-md cursor-pointer transition-colors"
                      title="Supprimer cette pièce et sa suite"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Supprimer
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setEditingNode(false)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#174A86] hover:bg-[#123c6e] rounded-md cursor-pointer transition-colors whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Ajouter la suite
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-3 space-y-2.5">
                {/* Contextual 1-line auto-route suggestion when matching waiting appliance exists */}
                {activePort && matchingFixtureTargets.length > 0 && (
                  <div
                    className={`flex flex-wrap items-center gap-2 px-3 py-2 rounded-lg text-xs ${
                      waterType === 'c'
                        ? 'bg-red-50 text-red-900'
                        : 'bg-sky-50 text-sky-900'
                    }`}
                  >
                    <span className="font-medium shrink-0">
                      Raccorder {waterType === 'c' ? 'le chaud' : 'le froid'} à
                    </span>
                    <select
                      value={
                        matchingFixtureTargets.some((m) => m.key === routeTargetKey)
                          ? routeTargetKey
                          : matchingFixtureTargets[0].key
                      }
                      onChange={(e) => setRouteTargetKey(e.target.value)}
                      className="px-2 py-1 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-900 max-w-[240px]"
                    >
                      {matchingFixtureTargets.map((m) => (
                        <option key={m.key} value={m.key}>
                          {m.label} (~{m.manhattan} m)
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleAutoRoute}
                      className={`ml-auto inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-white rounded-md cursor-pointer whitespace-nowrap transition-colors ${
                        waterType === 'c'
                          ? 'bg-[#C83228] hover:bg-[#a8261e]'
                          : 'bg-[#174A86] hover:bg-[#123c6e]'
                      }`}
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      Raccorder auto
                    </button>
                  </div>
                )}

                {/* Piece selector tabs + EF/EC toggle */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
                    {(
                      [
                        ['tube', 'Tube'],
                        ['coude', 'Coude'],
                        ['te', 'Té'],
                        ['vanne', 'Vanne'],
                        ['collecteur', 'Collecteur'],
                        ['raccord', 'Appareil'],
                      ] as [AddKind, string][]
                    ).map(([k, lbl]) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setAddKind(k)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer transition-colors ${
                          addKind === k
                            ? 'bg-white text-[#174A86] shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>

                  <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-md shrink-0">
                    <button
                      type="button"
                      onClick={() => setWaterType('f')}
                      className={`px-2 py-1 text-[11px] font-semibold rounded cursor-pointer transition-colors ${
                        waterType === 'f' ? 'bg-[#174A86] text-white' : 'text-slate-500 hover:text-slate-800'
                      }`}
                      title="Eau froide"
                    >
                      EF
                    </button>
                    <button
                      type="button"
                      onClick={() => setWaterType('c')}
                      className={`px-2 py-1 text-[11px] font-semibold rounded cursor-pointer transition-colors ${
                        waterType === 'c' ? 'bg-[#C83228] text-white' : 'text-slate-500 hover:text-slate-800'
                      }`}
                      title="Eau chaude"
                    >
                      EC
                    </button>
                  </div>
                </div>

                {/* Essential parameters row + primary Add button */}
                <div className="flex flex-wrap items-center gap-2">
                  {addKind === 'tube' && (
                    <>
                      <div className="inline-flex items-center gap-1">
                        <input
                          type="number"
                          min={0.2}
                          max={40}
                          step={0.5}
                          value={tubeLen}
                          onChange={(e) => setTubeLen(Math.max(0.2, Number(e.target.value) || 0.5))}
                          className="w-16 px-2 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md text-right"
                        />
                        <span className="text-xs text-slate-400 mr-1">m</span>
                        {[1, 2, 5].map((inc) => (
                          <button
                            key={inc}
                            type="button"
                            onClick={() => setTubeLen(inc)}
                            className={`px-2 py-1 text-[11px] font-mono rounded-md cursor-pointer transition-colors ${
                              tubeLen === inc
                                ? 'bg-slate-200 text-slate-900 font-semibold'
                                : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                            }`}
                          >
                            {inc}m
                          </button>
                        ))}
                      </div>
                      <select
                        value={tubeDia}
                        onChange={(e) => setTubeDia(e.target.value as BuilderDiameter)}
                        className="px-2 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                      >
                        {BUILDER_DIAMETERS.map((d) => (
                          <option key={d} value={d}>Ø{d}</option>
                        ))}
                      </select>
                      <select
                        value={tubeFinish}
                        onChange={(e) => setTubeFinish(e.target.value as TubeFinish)}
                        className="px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      >
                        <option value="gaine">Gainé</option>
                        <option value="nu">Nu</option>
                        <option value="isole">Isolé</option>
                      </select>
                      <select
                        value={nextDir}
                        onChange={(e) => setNextDir(e.target.value as DirKey)}
                        className="px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      >
                        {DIR_KEYS.filter((d) => !activePort || d !== oppositeDir(activePort.dir)).map(
                          (d) => (
                            <option key={d} value={d}>
                              {DIR_SHORT[d]}
                            </option>
                          )
                        )}
                      </select>
                    </>
                  )}

                  {addKind === 'coude' && (
                    <>
                      <input
                        type="range"
                        min={0}
                        max={355}
                        step={5}
                        value={normalizeAngleDeg(elbowAngleDeg)}
                        onChange={(e) => setElbowAngleDeg(Number(e.target.value))}
                        className="w-24 sm:w-32 accent-[#174A86] cursor-pointer"
                        title="Orientation en ° autour du tuyau d’entrée"
                      />
                      <div className="inline-flex items-center gap-0.5">
                        <input
                          type="number"
                          min={0}
                          max={359}
                          step={1}
                          value={normalizeAngleDeg(elbowAngleDeg)}
                          onChange={(e) => setElbowAngleDeg(normalizeAngleDeg(Number(e.target.value) || 0))}
                          className="w-12 px-1.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md text-right"
                        />
                        <span className="text-xs text-slate-400">°</span>
                      </div>
                      <div className="inline-flex items-center gap-1">
                        {[0, 90, 180, 270].map((a) => (
                          <button
                            key={a}
                            type="button"
                            onClick={() => setElbowAngleDeg(a)}
                            className={`px-2 py-1 text-[11px] font-mono rounded-md cursor-pointer transition-colors ${
                              normalizeAngleDeg(elbowAngleDeg) === a
                                ? 'bg-[#174A86] text-white'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            {a}°
                          </button>
                        ))}
                      </div>
                      <select
                        value={tubeDia}
                        onChange={(e) => setTubeDia(e.target.value as BuilderDiameter)}
                        className="px-2 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                      >
                        {BUILDER_DIAMETERS.map((d) => (
                          <option key={d} value={d}>Ø{d}</option>
                        ))}
                      </select>
                      <select
                        value={reducedDia}
                        onChange={(e) => setReducedDia(e.target.value as BuilderDiameter | '')}
                        className="px-2 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                      >
                        <option value="">Égal</option>
                        {BUILDER_DIAMETERS.filter((d) => d !== tubeDia).map((d) => (
                          <option key={d} value={d}>→ Ø{d}</option>
                        ))}
                      </select>
                    </>
                  )}

                  {addKind === 'te' && (
                    <>
                      <select
                        value={
                          relativeDirOptions.some((o) => o.key === nextDir)
                            ? nextDir
                            : relativeDirOptions[0]?.key || '+y'
                        }
                        onChange={(e) => setNextDir(e.target.value as DirKey)}
                        className="px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      >
                        {relativeDirOptions.map((o) => (
                          <option key={o.key} value={o.key}>
                            Piquage : {o.label}
                          </option>
                        ))}
                      </select>
                      <select
                        value={tubeDia}
                        onChange={(e) => setTubeDia(e.target.value as BuilderDiameter)}
                        className="px-2 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                      >
                        {BUILDER_DIAMETERS.map((d) => (
                          <option key={d} value={d}>Ø{d}</option>
                        ))}
                      </select>
                      <select
                        value={reducedDia}
                        onChange={(e) => setReducedDia(e.target.value as BuilderDiameter | '')}
                        className="px-2 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                      >
                        <option value="">Égal</option>
                        {BUILDER_DIAMETERS.filter((d) => d !== tubeDia).map((d) => (
                          <option key={d} value={d}>{tubeDia}×{d}×{tubeDia}</option>
                        ))}
                      </select>
                    </>
                  )}

                  {addKind === 'vanne' && (
                    <select
                      value={tubeDia}
                      onChange={(e) => setTubeDia(e.target.value as BuilderDiameter)}
                      className="px-2 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                    >
                      {BUILDER_DIAMETERS.map((d) => (
                        <option key={d} value={d}>Ø{d} mm</option>
                      ))}
                    </select>
                  )}

                  {addKind === 'collecteur' && (
                    <>
                      <select
                        value={colWays}
                        onChange={(e) => setColWays(Number(e.target.value))}
                        className="px-2 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md"
                      >
                        {[2, 3, 4, 5, 6, 7, 8].map((w) => (
                          <option key={w} value={w}>{w} voies</option>
                        ))}
                      </select>
                      <select
                        value={
                          relativeDirOptions.some((o) => o.key === colOutletDir)
                            ? colOutletDir
                            : relativeDirOptions[0]?.key || '+z'
                        }
                        onChange={(e) => setColOutletDir(e.target.value as DirKey)}
                        className="px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      >
                        {relativeDirOptions.map((o) => (
                          <option key={o.key} value={o.key}>
                            Départs : {o.short}
                          </option>
                        ))}
                      </select>
                      <select
                        value={colInletGender}
                        onChange={(e) => setColInletGender(e.target.value as 'male' | 'femelle')}
                        className="px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      >
                        <option value="femelle">Entrée F (opposé M)</option>
                        <option value="male">Entrée M (opposé F)</option>
                      </select>
                      <select
                        value={tubeDia}
                        onChange={(e) => setTubeDia(e.target.value as BuilderDiameter)}
                        className="px-2 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                      >
                        {BUILDER_DIAMETERS.map((d) => (
                          <option key={d} value={d}>Ø{d}</option>
                        ))}
                      </select>
                      <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={colIntegrated}
                          onChange={(e) => setColIntegrated(e.target.checked)}
                          className="rounded border-slate-300"
                        />
                        Vannes
                      </label>
                    </>
                  )}

                  {addKind === 'raccord' && (() => {
                    const spec = TERMINAL_FIXTURE_SPEC[termType];
                    return (
                    <>
                      <select
                        value={termType}
                        onChange={(e) => {
                          const next = e.target.value as TerminalFixtureType;
                          const nextSpec = TERMINAL_FIXTURE_SPEC[next];
                          setTermType(next);
                          setTubeDia(TERMINAL_DEFAULT_DIAMETER[next]);
                          setTermMounting(nextSpec.defaultMounting);
                          setTermSchell(nextSpec.defaultSchell);
                          if (nextSpec.forceColdWater) setWaterType('f');
                        }}
                        className="px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md max-w-[210px]"
                      >
                        {(Object.keys(TERMINAL_FIXTURE_LABELS) as TerminalFixtureType[]).map((k) => (
                          <option key={k} value={k}>
                            {TERMINAL_FIXTURE_LABELS[k]}
                          </option>
                        ))}
                      </select>
                      <select
                        value={termMounting}
                        onChange={(e) => setTermMounting(e.target.value as OutletMounting)}
                        className="px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                        title="Type de pose / encastrement"
                      >
                        {(Object.keys(MOUNTING_LABELS) as OutletMounting[]).map((k) => (
                          <option key={k} value={k}>
                            {MOUNTING_LABELS[k]}
                          </option>
                        ))}
                      </select>
                      <label
                        className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer select-none whitespace-nowrap"
                        title={spec.schellLabel}
                      >
                        <input
                          type="checkbox"
                          checked={termSchell}
                          onChange={(e) => setTermSchell(e.target.checked)}
                          className="w-3.5 h-3.5 rounded border-slate-300 text-[#174A86]"
                        />
                        {spec.schellShortLabel}
                      </label>
                      <input
                        type="text"
                        value={termLabel}
                        onChange={(e) => setTermLabel(e.target.value)}
                        placeholder="Nom optionnel"
                        className="w-28 px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      />
                    </>
                    );
                  })()}

                  <button
                    type="button"
                    onClick={handleAddPiece}
                    disabled={!freeInsertMode && !activePort}
                    className={`ml-auto inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white rounded-md disabled:opacity-40 cursor-pointer whitespace-nowrap transition-colors ${
                      freeInsertMode
                        ? 'bg-indigo-600 hover:bg-indigo-700'
                        : 'bg-[#174A86] hover:bg-[#123c6e]'
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {freeInsertMode ? 'Poser libre' : 'Ajouter'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
      )}

      {/* Live BOM & Export Modal */}
      {showBomModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowBomModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-slate-200 rounded-t-xl sm:rounded-lg shadow-2xl w-full max-w-2xl max-h-[88dvh] flex flex-col overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Nomenclature du chemin 3D
                </h2>
                <p className="text-xs text-slate-500">
                  {bom.totalMeters} m de tube · {bom.elbowCount} coudes · {bom.teeCount} tés ·{' '}
                  {bom.collectorCount} collecteur(s) · {bom.terminalCount} point(s)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowBomModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-900 rounded-md hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto flex-1">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="text-xs text-slate-500 border-b border-slate-200">
                    <th className="py-2 text-left font-medium">Désignation</th>
                    <th className="py-2 text-right font-medium w-28">Quantité</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {bom.items.map((item) => (
                    <tr key={item.key}>
                      <td className="py-2.5 text-slate-900">{item.label}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {item.qty} {item.unit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <span className="text-[11px] text-slate-500">
                Synchronise lignes, collecteurs et raccords (préfixés « 3D — »).
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowBomModal(false)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 cursor-pointer"
                >
                  Fermer
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onProjectToSchema(network);
                    setShowBomModal(false);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#174A86] bg-white border border-[#174A86] rounded-md hover:bg-sky-50 cursor-pointer"
                >
                  <Layers className="w-3.5 h-3.5" />
                  Transcrire sur le schéma 2D
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onExportToProject(network);
                    setShowBomModal(false);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#174A86] rounded-md hover:bg-[#123c6e] cursor-pointer"
                >
                  <ShoppingCart className="w-3.5 h-3.5" />
                  Envoyer vers la liste d’achat
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* New Blank Network Modal */}
      {showBlankModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowBlankModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-slate-200 rounded-t-xl sm:rounded-lg shadow-2xl w-full max-w-md p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                Nouveau chemin 3D
              </h2>
              <button
                type="button"
                onClick={() => setShowBlankModal(false)}
                className="p-1 text-slate-400 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Point de départ
                </label>
                <select
                  value={blankStart}
                  onChange={(e) => {
                    const next = e.target.value as StartFixtureType;
                    setBlankStart(next);
                    if (next === 'groupe_hydro_f_26_34') {
                      setBlankDia('26');
                      setBlankWater('f');
                    }
                  }}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-md"
                >
                  {(Object.keys(START_FIXTURE_LABELS) as StartFixtureType[]).map((k) => (
                    <option key={k} value={k}>
                      {START_FIXTURE_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Diamètre départ
                  </label>
                  <select
                    value={blankDia}
                    onChange={(e) => setBlankDia(e.target.value as BuilderDiameter)}
                    className="w-full px-2.5 py-2 text-xs font-mono bg-white border border-slate-300 rounded-md"
                  >
                    {BUILDER_DIAMETERS.map((d) => (
                      <option key={d} value={d}>Ø{d} mm</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Circuit
                  </label>
                  <select
                    value={blankWater}
                    onChange={(e) => setBlankWater(e.target.value as WaterType)}
                    className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    <option value="f">Eau froide (EF)</option>
                    <option value="c">Eau chaude (EC)</option>
                  </select>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              {onResetToEmpty ? (
                <button
                  type="button"
                  onClick={() => {
                    resetTransientState();
                    onResetToEmpty();
                    setShowBlankModal(false);
                    setTimeout(() => frameCamera('iso'), 40);
                  }}
                  className="text-xs font-medium text-red-700 hover:underline cursor-pointer"
                >
                  Tout vider (0 pièce)
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowBlankModal(false)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const blank = createBlankNetwork(blankStart, blankDia, blankWater);
                    resetTransientState();
                    onChangeNetwork(blank);
                    setActivePortKey(`${blank.nodes[blank.nodes.length - 1].id}:0`);
                    setShowBlankModal(false);
                    setTimeout(() => frameCamera('iso'), 40);
                  }}
                  className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#174A86] rounded-md hover:bg-[#123c6e] cursor-pointer"
                >
                  Démarrer
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
