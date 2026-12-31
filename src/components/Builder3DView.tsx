import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Layers,
  Link2,
  Plus,
  RotateCcw,
  ShoppingCart,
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
  START_FIXTURE_LABELS,
  StartFixtureType,
  TERMINAL_DEFAULT_DIAMETER,
  TERMINAL_FIXTURE_LABELS,
  TerminalFixtureType,
  isDualWaterFixture,
} from '../types/builder3d';
import { TubeFinish, WaterType } from '../types/plumbing';
import {
  angleFromDirKey,
  buildAutoRouteNodes,
  computeBuilderBom,
  computeBuilderLayout,
  createBlankNetwork,
  createStarterNetwork,
  elbowOutVecFromAngle,
  findUpstreamTubeFinish,
  formatElbowAngleShort,
  getBreadcrumbPath,
  getDescendantIds,
  getRelativeDirOptions,
  loadBuilderNetwork,
  nearestDirKey,
  normalizeAngleDeg,
  oppositeDir,
  perpendicularDirs,
  resolveCollectorOutletDir,
  saveBuilderNetwork,
} from '../utils/builder3dLayout';
import {
  PlumbingMaterialLib,
  buildPlacementMesh,
  buildPortMarkerMesh,
  createPlumbingMaterials,
  disposeObjectTree,
} from './builder3d/plumbingModels3d';

interface Builder3DViewProps {
  onExportToProject: (network: BuilderNetwork) => void;
  onProjectToSchema: (network: BuilderNetwork) => void;
}

type AddKind = Exclude<BuilderNodeKind, 'compteur'>;
type CamPreset = 'iso' | 'front' | 'top';

const _targetVec = new THREE.Vector3();
const _camGoal = new THREE.Vector3();

export const Builder3DView: React.FC<Builder3DViewProps> = ({
  onExportToProject,
  onProjectToSchema,
}) => {
  const [network, setNetwork] = useState<BuilderNetwork>(() => loadBuilderNetwork());
  const [history, setHistory] = useState<BuilderNetwork[]>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [activePortKey, setActivePortKey] = useState<string | null>(null);
  const [dockOpen, setDockOpen] = useState(true);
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
  const [routeTargetKey, setRouteTargetKey] = useState<string>('');
  const [routeNotice, setRouteNotice] = useState<string | null>(null);
  const [blankStart, setBlankStart] = useState<StartFixtureType>('compteur_f_20_27');
  const [blankDia, setBlankDia] = useState<BuilderDiameter>('26');
  const [blankWater, setBlankWater] = useState<WaterType>('f');

  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneGroupRef = useRef<THREE.Group | null>(null);
  const matsRef = useRef<PlumbingMaterialLib | null>(null);
  const requestRenderRef = useRef<(() => void) | null>(null);
  const setCamGoalRef = useRef<((pos: THREE.Vector3, target: THREE.Vector3) => void) | null>(null);
  const onPickRef = useRef<(nodeId: string | null, portKey: string | null) => void>(() => {});

  useEffect(() => {
    saveBuilderNetwork(network);
  }, [network]);

  const layout = useMemo(() => computeBuilderLayout(network), [network]);
  const bom = useMemo(() => computeBuilderBom(network), [network]);

  // Keep an active open port selected whenever the tree changes
  const activePort = useMemo(() => {
    if (activePortKey) {
      const found = layout.openPorts.find((p) => `${p.nodeId}:${p.portIndex}` === activePortKey);
      if (found) return found;
    }
    return layout.openPorts[0] || null;
  }, [layout.openPorts, activePortKey]);

  const selectedNode = useMemo(
    () => (selectedNodeId ? network.nodes.find((n) => n.id === selectedNodeId) || null : null),
    [network.nodes, selectedNodeId]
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
    if ((addKind === 'coude' || addKind === 'te') && !validPerp.includes(nextDir)) {
      setNextDir(validPerp[0]);
    }
    if (!validPerp.includes(colOutletDir)) {
      setColOutletDir(resolveCollectorOutletDir(activePort.dir));
    }
  }, [activePortIdentity, addKind]);

  // Pick handler invoked from 3D raycast
  onPickRef.current = (nodeId, portKey) => {
    if (portKey) {
      const target = layout.fixtureTargets.find((p) => `${p.nodeId}:${p.portIndex}` === portKey);
      if (target) {
        setRouteTargetKey(portKey);
        setSelectedNodeId(target.nodeId);
        setDockOpen(true);
        return;
      }
      const open = layout.openPorts.find((p) => `${p.nodeId}:${p.portIndex}` === portKey);
      if (open) {
        setActivePortKey(portKey);
        setSelectedNodeId(null);
        setDockOpen(true);
        return;
      }
    }
    if (nodeId) {
      setSelectedNodeId(nodeId);
      const pl = layout.byId.get(nodeId);
      const freePort = pl?.ports.find((p) => p.role !== 'fixture_target' && !p.occupiedById);
      if (freePort) {
        setActivePortKey(`${freePort.nodeId}:${freePort.portIndex}`);
      }
      setDockOpen(true);
    } else {
      setSelectedNodeId(null);
    }
  };

  // Keyboard shortcut H to toggle bottom dock
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (e.key.toLowerCase() === 'h') {
        setDockOpen((v) => !v);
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
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(mount.clientWidth || 800, mount.clientHeight || 520);
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xeef2f6);
    scene.fog = new THREE.Fog(0xeef2f6, 18, 52);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      42,
      (mount.clientWidth || 800) / Math.max(1, mount.clientHeight || 520),
      0.1,
      120
    );
    camera.position.set(5.5, 4.8, 7.6);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.minDistance = 1.0;
    controls.maxDistance = 36;
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.target.set(0.6, 1.8, 0.4);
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
    key.shadow.camera.far = 42;
    const d = 12;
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

    // Materials & drafting floor
    const mats = createPlumbingMaterials(renderer.capabilities.getMaxAnisotropy());
    matsRef.current = mats;

    const floorGeo = new THREE.PlaneGeometry(40, 40);
    const floor = new THREE.Mesh(floorGeo, mats.floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0;
    floor.receiveShadow = true;
    scene.add(floor);

    const modelGroup = new THREE.Group();
    scene.add(modelGroup);
    sceneGroupRef.current = modelGroup;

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

    // Pointer picking (distinguish click from orbit drag)
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };
    const onPointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(modelGroup.children, true);
      if (hits.length > 0) {
        // Prioritize port markers if clicked right near an open port
        const portHit = hits.find((h) => typeof h.object.userData?.portKey === 'string');
        if (portHit) {
          onPickRef.current(
            String(portHit.object.userData.nodeId || ''),
            String(portHit.object.userData.portKey)
          );
          return;
        }
        const nodeId = hits[0].object.userData?.nodeId;
        onPickRef.current(typeof nodeId === 'string' ? nodeId : null, null);
      } else {
        onPickRef.current(null, null);
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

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
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      disposeObjectTree(modelGroup);
      floorGeo.dispose();
      mats.dispose();
      envRT.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Rebuild 3D meshes whenever layout / selection / active port changes
  useEffect(() => {
    const group = sceneGroupRef.current;
    const mats = matsRef.current;
    if (!group || !mats) return;

    disposeObjectTree(group);
    group.clear();

    const activeKey = activePort ? `${activePort.nodeId}:${activePort.portIndex}` : null;

    for (const pl of layout.placements) {
      const mesh = buildPlacementMesh(pl, mats, pl.node.id === selectedNodeId);
      group.add(mesh);

      // Show clickable port rings on open ports, collector outlets, chauffe-eau hot outlet & dual fixture waiting inlets
      for (const p of pl.ports) {
        if (
          p.role === 'fixture_target' ||
          !p.occupiedById ||
          pl.node.kind === 'collecteur' ||
          pl.node.kind === 'te'
        ) {
          const isAct = `${p.nodeId}:${p.portIndex}` === activeKey;
          group.add(buildPortMarkerMesh(p, mats, isAct));
        }
      }
    }

    requestRenderRef.current?.();
  }, [layout, selectedNodeId, activePort]);

  // Smooth camera preset framing
  const frameCamera = useCallback(
    (preset: CamPreset) => {
      const { center, span } = layout.bounds;
      _targetVec.set(center.x, Math.max(0.8, center.y), center.z);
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

  // Frame initial view once on mount
  const framedOnceRef = useRef(false);
  useEffect(() => {
    if (framedOnceRef.current) return;
    framedOnceRef.current = true;
    frameCamera('iso');
  }, [frameCamera]);

  const commitNetwork = (next: BuilderNetwork) => {
    setHistory((prev) => [...prev.slice(-39), network]);
    setNetwork(next);
  };

  const handleUndo = () => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setNetwork(prev);
    setSelectedNodeId(null);
  };

  const handleAddPiece = () => {
    if (!activePort) return;
    const id = 'b-' + Date.now();
    const validPerp = perpendicularDirs(activePort.dir);
    let node: BuilderNode;

    if (addKind === 'tube') {
      const len = Math.max(0.15, Math.min(40, Number(tubeLen) || 1));
      node = {
        id,
        parentId: activePort.nodeId,
        parentPort: activePort.portIndex,
        kind: 'tube',
        label: `Tube ${len} m Ø${tubeDia}`,
        water: waterType,
        diameter: tubeDia,
        lengthM: len,
        dir: nextDir,
        finish: tubeFinish,
      };
    } else if (addKind === 'coude') {
      const inVec = activePort.dirVec || {
        x: activePort.dir === '+x' ? 1 : activePort.dir === '-x' ? -1 : 0,
        y: activePort.dir === '+y' ? 1 : activePort.dir === '-y' ? -1 : 0,
        z: activePort.dir === '+z' ? 1 : activePort.dir === '-z' ? -1 : 0,
      };
      const deg = normalizeAngleDeg(elbowAngleDeg);
      const outVec = elbowOutVecFromAngle(inVec, deg);
      const dirKey = nearestDirKey(outVec);
      node = {
        id,
        parentId: activePort.nodeId,
        parentPort: activePort.portIndex,
        kind: 'coude',
        label: `Coude 90° ${formatElbowAngleShort(deg, inVec)}`,
        water: waterType,
        diameter: tubeDia,
        dir: dirKey,
        elbowAngleDeg: deg,
        ...(reducedDia && reducedDia !== tubeDia ? { reducedTo: reducedDia } : {}),
      };
    } else if (addKind === 'te') {
      const relOpts = getRelativeDirOptions(activePort.dir);
      const picked = relOpts.find((o) => o.key === nextDir) || relOpts[0];
      const brDia = reducedDia || tubeDia;
      node = {
        id,
        parentId: activePort.nodeId,
        parentPort: activePort.portIndex,
        kind: 'te',
        label: `Té ${tubeDia}×${brDia}×${tubeDia}`,
        water: waterType,
        diameter: tubeDia,
        dir: activePort.dir,
        branchDir: picked.key,
        ...(reducedDia && reducedDia !== tubeDia ? { reducedTo: reducedDia } : {}),
      };
    } else if (addKind === 'vanne') {
      node = {
        id,
        parentId: activePort.nodeId,
        parentPort: activePort.portIndex,
        kind: 'vanne',
        label: `Vanne d’arrêt Ø${tubeDia}`,
        water: waterType,
        diameter: tubeDia,
        dir: activePort.dir,
      };
    } else if (addKind === 'collecteur') {
      const ways = Math.max(2, Math.min(8, colWays));
      const outletDir = resolveCollectorOutletDir(activePort.dir, colOutletDir);
      node = {
        id,
        parentId: activePort.nodeId,
        parentPort: activePort.portIndex,
        kind: 'collecteur',
        label: `Collecteur ${ways} voies M/F`,
        water: waterType,
        diameter: tubeDia,
        dir: activePort.dir,
        outletDir,
        collectorInletGender: colInletGender,
        ways,
        integratedValves: colIntegrated,
      };
    } else {
      const customName = termLabel.trim();
      const isCE = termType === 'chauffe_eau';
      node = {
        id,
        parentId: activePort.nodeId,
        parentPort: activePort.portIndex,
        kind: 'raccord',
        label: customName || TERMINAL_FIXTURE_LABELS[termType],
        // Water heater inlet is always cold water (EF); its hot outlet (EC) is created automatically
        water: isCE ? 'f' : waterType,
        diameter: tubeDia,
        dir: activePort.dir,
        terminalType: termType,
      };
      setTermLabel('');
    }

    const nextNet = { ...network, nodes: [...network.nodes, node] };
    commitNetwork(nextNet);
    setSelectedNodeId(id);

    if (node.kind === 'raccord' && node.terminalType === 'chauffe_eau') {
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

  // Auto-route orthogonal tubes + 90° elbows from activePort to selected waiting fixture
  const handleAutoRoute = () => {
    if (!activePort || matchingFixtureTargets.length === 0) return;
    const chosen =
      matchingFixtureTargets.find((m) => m.key === routeTargetKey) || matchingFixtureTargets[0];
    const { nodes: routedNodes, totalMeters, elbowCount } = buildAutoRouteNodes(
      activePort,
      chosen.port,
      tubeDia,
      tubeFinish,
      chosen.label
    );
    const nextNet = { ...network, nodes: [...network.nodes, ...routedNodes] };
    commitNetwork(nextNet);
    const lastId = routedNodes[routedNodes.length - 1]?.id || null;
    setSelectedNodeId(lastId);

    // Move smoothly to the next available open port of the same water type (e.g., next collector way)
    const nextLayout = computeBuilderLayout(nextNet);
    const nextSameWater = nextLayout.openPorts.find((p) => p.water === chosen.port.water);
    setActivePortKey(nextSameWater ? `${nextSameWater.nodeId}:${nextSameWater.portIndex}` : null);
    setRouteTargetKey('');
    setRouteNotice(
      `Raccordé à ${chosen.label} : ${totalMeters} m + ${elbowCount} coude${elbowCount > 1 ? 's' : ''} placés`
    );
  };

  const handleUpdateSelected = (patch: Partial<BuilderNode>) => {
    if (!selectedNode) return;
    const nextNodes = network.nodes.map((n) =>
      n.id === selectedNode.id ? { ...n, ...patch } : n
    );
    commitNetwork({ ...network, nodes: nextNodes });
  };

  const handleDeleteSelected = () => {
    if (!selectedNode || !selectedNode.parentId) return;
    const toRemove = getDescendantIds(network, selectedNode.id);
    const parentPortKey = `${selectedNode.parentId}:${selectedNode.parentPort}`;
    commitNetwork({
      ...network,
      nodes: network.nodes.filter((n) => !toRemove.has(n.id)),
    });
    setSelectedNodeId(null);
    setActivePortKey(parentPortKey);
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

      {/* Minimal Top-Left Spec & Camera Bar (solid surface, zero backdrop-filter over WebGL) */}
      <div className="absolute top-3 left-3 right-3 sm:right-auto z-10 flex flex-wrap items-center gap-2 max-w-[96vw]">
        <div className="bg-white border border-slate-200 rounded-lg shadow-sm px-3 py-1.5 flex items-center gap-2.5 text-xs">
          <span className="font-semibold text-[#0F2F57] whitespace-nowrap">
            Création 3D
          </span>
          <span className="text-slate-300">|</span>
          <span className="font-mono tabular-nums text-slate-600 whitespace-nowrap">
            {bom.totalMeters} m · {bom.collectorCount} coll. · {bom.elbowCount} coudes · {bom.teeCount} tés
          </span>
        </div>

        <div className="inline-flex items-center bg-white border border-slate-200 rounded-lg shadow-sm p-0.5">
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
              className="px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 rounded-md cursor-pointer whitespace-nowrap"
            >
              {label}
            </button>
          ))}
        </div>

        <div className="inline-flex items-center bg-white border border-slate-200 rounded-lg shadow-sm p-0.5 gap-0.5">
          <button
            type="button"
            onClick={() => onProjectToSchema(network)}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-[#174A86] hover:bg-[#123c6e] rounded-md cursor-pointer whitespace-nowrap"
            title="Transcrire tout le chemin 3D vers l’onglet Schéma 2D"
          >
            <Layers className="w-3.5 h-3.5" />
            → Schéma 2D
          </button>
          <button
            type="button"
            onClick={() => setShowBomModal(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#174A86] hover:bg-slate-100 rounded-md cursor-pointer whitespace-nowrap"
          >
            <ClipboardList className="w-3.5 h-3.5" />
            Liste 3D ({bom.items.length})
          </button>
          <button
            type="button"
            onClick={() => {
              commitNetwork(createStarterNetwork());
              setSelectedNodeId(null);
              setActivePortKey('n-col-ec:0');
              setWaterType('c');
              setTimeout(() => frameCamera('iso'), 40);
            }}
            className="px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 rounded-md cursor-pointer whitespace-nowrap"
            title="Recharger l'exemple compteur → collecteur EF → chauffe-eau → collecteur EC"
          >
            Exemple
          </button>
          <button
            type="button"
            onClick={() => setShowBlankModal(true)}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 rounded-md cursor-pointer whitespace-nowrap"
            title="Commencer un nouveau réseau vierge"
          >
            <RotateCcw className="w-3 h-3" />
            Vierge
          </button>
        </div>

        {layout.fixtureTargets.length > 0 && (
          <button
            type="button"
            onClick={() => {
              const first = layout.fixtureTargets[0];
              setWaterType(first.water);
              const matchOpen = layout.openPorts.find((p) => p.water === first.water);
              if (matchOpen) setActivePortKey(`${matchOpen.nodeId}:${matchOpen.portIndex}`);
              setRouteTargetKey(`${first.nodeId}:${first.portIndex}`);
              setDockOpen(true);
            }}
            className="inline-flex items-center gap-1.5 bg-red-50 border border-red-200 text-red-800 rounded-lg shadow-sm px-2.5 py-1 text-[11px] font-semibold hover:bg-red-100 cursor-pointer whitespace-nowrap"
            title="Appareils ayant encore une entrée EC ou EF à raccorder"
          >
            <Link2 className="w-3.5 h-3.5" />
            {layout.fixtureTargets.length} entrée{layout.fixtureTargets.length > 1 ? 's' : ''} à raccorder
          </button>
        )}

        {routeNotice && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-lg shadow-sm px-2.5 py-1 text-[11px] font-medium whitespace-nowrap">
            {routeNotice}
          </div>
        )}

        {breadcrumb.length > 0 && (
          <div className="hidden md:flex items-center gap-1 bg-white border border-slate-200 rounded-lg shadow-sm px-2.5 py-1 text-[11px] text-slate-500 max-w-[460px] overflow-hidden">
            <span className="truncate">
              {breadcrumb.map((b) => b.label).join(' → ')}
              {activePort ? ` → ${activePort.label}` : ''}
            </span>
          </div>
        )}
      </div>

      {/* Collapsible Unified Bottom Creation Dock */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 w-[min(980px,96vw)] flex flex-col items-center">
        <button
          type="button"
          onClick={() => setDockOpen((v) => !v)}
          className="inline-flex items-center gap-1 px-3 py-1 bg-white border border-b-0 border-slate-200 rounded-t-lg text-[11px] font-medium text-slate-600 hover:text-slate-900 shadow-xs cursor-pointer"
        >
          {dockOpen ? (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              Masquer l’éditeur
            </>
          ) : (
            <>
              <ChevronUp className="w-3.5 h-3.5" />
              Construire le chemin de l’eau
            </>
          )}
        </button>

        {dockOpen && (
          <div className="w-full bg-white border border-slate-200 rounded-xl shadow-xl p-2.5 sm:p-3 space-y-2">
            {/* Row 1: Open ports & collector voies selector */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <div className="flex items-center gap-1.5 overflow-x-auto max-w-full pb-0.5">
                <span className="text-[11px] font-semibold text-slate-500 shrink-0 mr-1">
                  Sortie active :
                </span>
                {layout.openPorts.length === 0 ? (
                  <span className="text-[11px] text-amber-700 font-medium">
                    Aucune sortie libre — cliquez un tube ou supprimez un raccord final
                  </span>
                ) : (
                  layout.openPorts.slice(0, 12).map((p) => {
                    const key = `${p.nodeId}:${p.portIndex}`;
                    const parentNode = layout.byId.get(p.nodeId)?.node;
                    const isAct = activePort && `${activePort.nodeId}:${activePort.portIndex}` === key;
                    const shortParent =
                      parentNode?.kind === 'collecteur'
                        ? `Coll. ${parentNode.ways}V`
                        : parentNode?.kind === 'te'
                        ? 'Té'
                        : parentNode?.kind === 'compteur'
                        ? 'Compteur'
                        : parentNode?.kind === 'tube'
                        ? `Tube Ø${parentNode.diameter}`
                        : parentNode?.label.slice(0, 14) || 'Pièce';
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => {
                          setActivePortKey(key);
                          setSelectedNodeId(null);
                        }}
                        className={`px-2 py-1 text-[11px] font-medium rounded-md border shrink-0 cursor-pointer transition-colors ${
                          isAct
                            ? 'bg-amber-50 border-amber-400 text-amber-900'
                            : 'bg-sky-50 border-sky-200 text-sky-900 hover:bg-sky-100'
                        }`}
                      >
                        {shortParent} · {p.label}
                      </button>
                    );
                  })
                )}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={history.length === 0}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 rounded-md hover:bg-slate-200 disabled:opacity-35 cursor-pointer"
                  title="Annuler la dernière action"
                >
                  <Undo2 className="w-3 h-3" />
                  Annuler
                </button>
                {selectedNode && selectedNode.parentId && (
                  <button
                    type="button"
                    onClick={handleDeleteSelected}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-red-700 bg-red-50 border border-red-200 rounded-md hover:bg-red-100 cursor-pointer"
                    title="Supprimer la pièce sélectionnée et sa suite"
                  >
                    <Trash2 className="w-3 h-3" />
                    Suppr.
                  </button>
                )}
              </div>
            </div>

            {/* 1-click Auto-Route bar when building toward a nearby dual-water appliance */}
            {activePort && matchingFixtureTargets.length > 0 && (
              <div
                className={`flex flex-wrap items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs ${
                  waterType === 'c'
                    ? 'bg-red-50 border-red-200 text-red-900'
                    : 'bg-sky-50 border-sky-200 text-sky-900'
                }`}
              >
                <span className="inline-flex items-center gap-1 font-semibold shrink-0">
                  <Link2 className="w-3.5 h-3.5" />
                  Raccorder {waterType === 'c' ? 'l’eau chaude (EC)' : 'l’eau froide (EF)'} à :
                </span>
                <select
                  value={
                    matchingFixtureTargets.some((m) => m.key === routeTargetKey)
                      ? routeTargetKey
                      : matchingFixtureTargets[0].key
                  }
                  onChange={(e) => setRouteTargetKey(e.target.value)}
                  className="px-2 py-1 text-[11px] font-medium bg-white border border-slate-300 rounded-md text-slate-800 max-w-[260px]"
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
                  className={`ml-auto inline-flex items-center gap-1 px-3 py-1 text-[11px] font-semibold text-white rounded-md cursor-pointer whitespace-nowrap ${
                    waterType === 'c'
                      ? 'bg-[#C83228] hover:bg-[#a8261e]'
                      : 'bg-[#174A86] hover:bg-[#123c6e]'
                  }`}
                >
                  <Link2 className="w-3.5 h-3.5" />
                  Auto-raccorder (tubes + coudes)
                </button>
              </div>
            )}

            {/* Inline quick-edit strip if an existing piece is selected */}
            {selectedNode && (
              <div className="flex flex-wrap items-center gap-2 px-2.5 py-1.5 bg-amber-50 border border-amber-200 rounded-lg text-xs">
                <span className="font-semibold text-amber-900 shrink-0">
                  Édition : {selectedNode.label}
                </span>
                {selectedNode.kind === 'tube' && (
                  <>
                    <label className="inline-flex items-center gap-1 text-[11px] text-amber-900">
                      Long.
                      <input
                        type="number"
                        min={0.2}
                        max={40}
                        step={0.1}
                        value={selectedNode.lengthM ?? 1}
                        onChange={(e) => {
                          const v = Math.max(0.15, Math.min(40, Number(e.target.value) || 0.5));
                          handleUpdateSelected({ lengthM: v, label: `Tube ${v} m Ø${selectedNode.diameter}` });
                        }}
                        className="w-16 px-1.5 py-0.5 text-xs font-mono bg-white border border-amber-300 rounded"
                      />
                      m
                    </label>
                    <select
                      value={selectedNode.diameter}
                      onChange={(e) =>
                        handleUpdateSelected({ diameter: e.target.value as BuilderDiameter })
                      }
                      className="px-1.5 py-0.5 text-[11px] font-mono bg-white border border-amber-300 rounded"
                    >
                      {BUILDER_DIAMETERS.map((d) => (
                        <option key={d} value={d}>Ø{d}</option>
                      ))}
                    </select>
                    <select
                      value={selectedNode.finish || 'gaine'}
                      onChange={(e) =>
                        handleUpdateSelected({ finish: e.target.value as TubeFinish })
                      }
                      className="px-1.5 py-0.5 text-[11px] bg-white border border-amber-300 rounded"
                    >
                      <option value="nu">Nu</option>
                      <option value="gaine">Gainé</option>
                      <option value="isole">Isolé</option>
                    </select>
                  </>
                )}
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
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-amber-900">
                      <span className="font-medium">Orientation :</span>
                      <input
                        type="range"
                        min={0}
                        max={355}
                        step={5}
                        value={currentDeg}
                        onChange={(e) => applyAngle(Number(e.target.value))}
                        className="w-24 sm:w-28 accent-amber-600 cursor-pointer"
                        title="Rotation en degrés autour de l’axe du tuyau d’entrée"
                      />
                      <input
                        type="number"
                        min={0}
                        max={359}
                        step={1}
                        value={currentDeg}
                        onChange={(e) => applyAngle(Number(e.target.value) || 0)}
                        className="w-14 px-1.5 py-0.5 text-[11px] font-mono bg-white border border-amber-300 rounded text-right"
                      />
                      <span className="font-mono">°</span>
                      {[0, 45, 90, 135, 180, 270].map((a) => (
                        <button
                          key={a}
                          type="button"
                          onClick={() => applyAngle(a)}
                          className={`px-1.5 py-0.5 text-[10px] font-mono rounded border cursor-pointer ${
                            currentDeg === a
                              ? 'bg-amber-600 border-amber-700 text-white'
                              : 'bg-white border-amber-300 text-amber-900 hover:bg-amber-100'
                          }`}
                        >
                          {a}°
                        </button>
                      ))}
                    </div>
                  );
                })()}
                {selectedNode.kind === 'te' && (() => {
                  const selPl = layout.byId.get(selectedNode.id);
                  const opts = selPl ? getRelativeDirOptions(selPl.inDir) : [];
                  return (
                    <label className="inline-flex items-center gap-1 text-[11px] text-amber-900">
                      Piquage
                      <select
                        value={selectedNode.branchDir || selPl?.ports[1]?.dir || opts[0]?.key}
                        onChange={(e) =>
                          handleUpdateSelected({ branchDir: e.target.value as DirKey })
                        }
                        className="px-1.5 py-0.5 text-[11px] bg-white border border-amber-300 rounded"
                      >
                        {opts.map((o) => (
                          <option key={o.key} value={o.key}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  );
                })()}
                {selectedNode.kind === 'collecteur' && (() => {
                  const selPl = layout.byId.get(selectedNode.id);
                  const opts = selPl ? getRelativeDirOptions(selPl.inDir) : [];
                  const curOut = selPl
                    ? resolveCollectorOutletDir(selPl.inDir, selectedNode.outletDir)
                    : selectedNode.outletDir || '+z';
                  return (
                    <>
                      <label className="inline-flex items-center gap-1 text-[11px] text-amber-900">
                        Voies
                        <select
                          value={selectedNode.ways || 5}
                          onChange={(e) => {
                            const ways = Number(e.target.value);
                            handleUpdateSelected({ ways, label: `Collecteur ${ways} voies` });
                          }}
                          className="px-1.5 py-0.5 text-[11px] bg-white border border-amber-300 rounded"
                        >
                          {[2, 3, 4, 5, 6, 7, 8].map((w) => (
                            <option key={w} value={w}>{w} voies</option>
                          ))}
                        </select>
                      </label>
                      <label className="inline-flex items-center gap-1 text-[11px] text-amber-900">
                        Départs
                        <select
                          value={curOut}
                          onChange={(e) =>
                            handleUpdateSelected({ outletDir: e.target.value as DirKey })
                          }
                          className="px-1.5 py-0.5 text-[11px] bg-white border border-amber-300 rounded"
                        >
                          {opts.map((o) => (
                            <option key={o.key} value={o.key}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="inline-flex items-center gap-1 text-[11px] text-amber-900">
                        Entrée
                        <select
                          value={selectedNode.collectorInletGender || 'femelle'}
                          onChange={(e) =>
                            handleUpdateSelected({
                              collectorInletGender: e.target.value as 'male' | 'femelle',
                            })
                          }
                          className="px-1.5 py-0.5 text-[11px] bg-white border border-amber-300 rounded"
                        >
                          <option value="femelle">Femelle → sortie Mâle</option>
                          <option value="male">Mâle → sortie Femelle</option>
                        </select>
                      </label>
                    </>
                  );
                })()}
                <button
                  type="button"
                  onClick={() => setSelectedNodeId(null)}
                  className="ml-auto text-[11px] text-amber-800 hover:underline cursor-pointer"
                >
                  Fermer
                </button>
              </div>
            )}

            {/* Row 2: Piece builder bar */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200 overflow-x-auto max-w-full">
                {(
                  [
                    ['tube', 'Tube'],
                    ['coude', 'Coude 90°'],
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

              {/* Water EF/EC toggle */}
              <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-md border border-slate-200">
                <button
                  type="button"
                  onClick={() => setWaterType('f')}
                  className={`px-2 py-1 text-[11px] font-semibold rounded cursor-pointer ${
                    waterType === 'f' ? 'bg-[#174A86] text-white' : 'text-slate-600'
                  }`}
                >
                  EF
                </button>
                <button
                  type="button"
                  onClick={() => setWaterType('c')}
                  className={`px-2 py-1 text-[11px] font-semibold rounded cursor-pointer ${
                    waterType === 'c' ? 'bg-[#C83228] text-white' : 'text-slate-600'
                  }`}
                >
                  EC
                </button>
              </div>

              {/* Contextual inputs per piece */}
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
                      className="w-16 px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md text-right"
                    />
                    <span className="text-xs text-slate-500">m</span>
                    {[1, 2, 5].map((inc) => (
                      <button
                        key={inc}
                        type="button"
                        onClick={() => setTubeLen(inc)}
                        className="px-1.5 py-1 text-[11px] font-mono bg-slate-100 hover:bg-slate-200 text-slate-700 rounded cursor-pointer"
                      >
                        {inc}m
                      </button>
                    ))}
                  </div>
                  <select
                    value={tubeDia}
                    onChange={(e) => setTubeDia(e.target.value as BuilderDiameter)}
                    className="px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md"
                    title="Ø25 multicouche ≈ standard Ø26"
                  >
                    {BUILDER_DIAMETERS.map((d) => (
                      <option key={d} value={d}>
                        Ø{d} mm
                      </option>
                    ))}
                  </select>
                  <select
                    value={tubeFinish}
                    onChange={(e) => setTubeFinish(e.target.value as TubeFinish)}
                    className="px-2 py-1 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    <option value="gaine">Gainé</option>
                    <option value="nu">Nu</option>
                    <option value="isole">Isolé</option>
                  </select>
                  <select
                    value={nextDir}
                    onChange={(e) => setNextDir(e.target.value as DirKey)}
                    className="px-2 py-1 text-xs bg-white border border-slate-300 rounded-md"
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

              {(addKind === 'coude' || addKind === 'te') && (
                <>
                  {addKind === 'coude' ? (
                    <div className="inline-flex flex-wrap items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-md px-2 py-1">
                      <span className="text-[11px] font-medium text-slate-600">
                        {formatElbowAngleShort(elbowAngleDeg, activePort?.dirVec)}
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={355}
                        step={5}
                        value={normalizeAngleDeg(elbowAngleDeg)}
                        onChange={(e) => setElbowAngleDeg(Number(e.target.value))}
                        className="w-20 sm:w-24 accent-[#174A86] cursor-pointer"
                        title="Orientation en ° autour du tuyau d’entrée (0°=Haut, 90°=Droite, 180°=Bas, 270°=Gauche)"
                      />
                      <input
                        type="number"
                        min={0}
                        max={359}
                        step={1}
                        value={normalizeAngleDeg(elbowAngleDeg)}
                        onChange={(e) => setElbowAngleDeg(normalizeAngleDeg(Number(e.target.value) || 0))}
                        className="w-12 px-1 py-0.5 text-[11px] font-mono bg-white border border-slate-300 rounded text-right"
                      />
                      <span className="text-[11px] text-slate-500">°</span>
                      {[0, 45, 90, 180, 270].map((a) => (
                        <button
                          key={a}
                          type="button"
                          onClick={() => setElbowAngleDeg(a)}
                          className={`px-1 py-0.5 text-[10px] font-mono rounded border cursor-pointer ${
                            normalizeAngleDeg(elbowAngleDeg) === a
                              ? 'bg-[#174A86] border-[#174A86] text-white'
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {a}°
                        </button>
                      ))}
                    </div>
                  ) : (
                    <select
                      value={
                        relativeDirOptions.some((o) => o.key === nextDir)
                          ? nextDir
                          : relativeDirOptions[0]?.key || '+y'
                      }
                      onChange={(e) => setNextDir(e.target.value as DirKey)}
                      className="px-2 py-1 text-xs bg-white border border-slate-300 rounded-md"
                      title="Orientation par rapport à l’axe du tuyau d’où l’on vient"
                    >
                      {relativeDirOptions.map((o) => (
                        <option key={o.key} value={o.key}>
                          Piquage : {o.label}
                        </option>
                      ))}
                    </select>
                  )}
                  <select
                    value={tubeDia}
                    onChange={(e) => setTubeDia(e.target.value as BuilderDiameter)}
                    className="px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md"
                  >
                    {BUILDER_DIAMETERS.map((d) => (
                      <option key={d} value={d}>Ø{d}</option>
                    ))}
                  </select>
                  <select
                    value={reducedDia}
                    onChange={(e) => setReducedDia(e.target.value as BuilderDiameter | '')}
                    className="px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md"
                  >
                    <option value="">Égal</option>
                    {BUILDER_DIAMETERS.filter((d) => d !== tubeDia).map((d) => (
                      <option key={d} value={d}>
                        {addKind === 'te' ? `→ ${tubeDia}×${d}×${tubeDia}` : `→ Ø${d}`}
                      </option>
                    ))}
                  </select>
                </>
              )}

              {addKind === 'vanne' && (
                <select
                  value={tubeDia}
                  onChange={(e) => setTubeDia(e.target.value as BuilderDiameter)}
                  className="px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md"
                >
                  {BUILDER_DIAMETERS.map((d) => (
                    <option key={d} value={d}>Ø{d}</option>
                  ))}
                </select>
              )}

              {addKind === 'collecteur' && (
                <>
                  <select
                    value={colWays}
                    onChange={(e) => setColWays(Number(e.target.value))}
                    className="px-2 py-1 text-xs font-medium bg-white border border-slate-300 rounded-md"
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
                    className="px-2 py-1 text-xs bg-white border border-slate-300 rounded-md"
                    title="Position des départs par rapport au tube d’entrée en bout"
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
                    className="px-2 py-1 text-xs bg-white border border-slate-300 rounded-md"
                    title="Choix de l’entrée du collecteur M/F (le bout opposé reste libre pour chaîner ou boucher)"
                  >
                    <option value="femelle">Entrée F (bout opposé M)</option>
                    <option value="male">Entrée M (bout opposé F)</option>
                  </select>
                  <select
                    value={tubeDia}
                    onChange={(e) => setTubeDia(e.target.value as BuilderDiameter)}
                    className="px-2 py-1 text-xs font-mono bg-white border border-slate-300 rounded-md"
                  >
                    {BUILDER_DIAMETERS.map((d) => (
                      <option key={d} value={d}>Entrée Ø{d}</option>
                    ))}
                  </select>
                  <label className="inline-flex items-center gap-1 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={colIntegrated}
                      onChange={(e) => setColIntegrated(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    Vannes intégrées
                  </label>
                </>
              )}

              {addKind === 'raccord' && (
                <>
                  <select
                    value={termType}
                    onChange={(e) => {
                      const next = e.target.value as TerminalFixtureType;
                      setTermType(next);
                      setTubeDia(TERMINAL_DEFAULT_DIAMETER[next]);
                    }}
                    className="px-2 py-1 text-xs bg-white border border-slate-300 rounded-md max-w-[200px]"
                  >
                    {(Object.keys(TERMINAL_FIXTURE_LABELS) as TerminalFixtureType[]).map((k) => (
                      <option key={k} value={k}>
                        {TERMINAL_FIXTURE_LABELS[k]}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={termLabel}
                    onChange={(e) => setTermLabel(e.target.value)}
                    placeholder="Nom (ex: Douche étage)"
                    className="w-32 px-2 py-1 text-xs bg-white border border-slate-300 rounded-md"
                  />
                  {termType === 'chauffe_eau' && (
                    <span className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5 whitespace-nowrap">
                      EF + EC sous le ballon
                    </span>
                  )}
                  {isDualWaterFixture(termType) && (
                    <span className="text-[11px] font-medium text-slate-700 bg-slate-100 border border-slate-200 rounded px-1.5 py-0.5 whitespace-nowrap">
                      {termType === 'lavabo' || termType === 'evier'
                        ? '1C + 1F · Vannes Schell (même plan)'
                        : '1C + 1F (même plan)'}
                    </span>
                  )}
                </>
              )}

              <button
                type="button"
                onClick={handleAddPiece}
                disabled={!activePort}
                className="ml-auto inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#174A86] rounded-md hover:bg-[#123c6e] disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Ajouter
              </button>
            </div>
          </div>
        )}
      </div>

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
                  onChange={(e) => setBlankStart(e.target.value as StartFixtureType)}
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
            <div className="flex justify-end gap-2 pt-2">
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
                  commitNetwork(blank);
                  setSelectedNodeId(null);
                  setActivePortKey(`${blank.nodes[0].id}:0`);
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
      )}
    </div>
  );
};
