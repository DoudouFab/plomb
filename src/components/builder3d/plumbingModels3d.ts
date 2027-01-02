import * as THREE from 'three';
import {
  ComputedPlacement,
  DIR_VEC,
  DirKey,
  PortPlacement,
  TERMINAL_FIXTURE_SPEC,
  Vec3Tuple,
  isDualWaterFixture,
} from '../../types/builder3d';
import {
  FITTING_LENGTH,
  angleFromDirKey,
  computeChauffeEauGeometry,
  dualFixtureSpacing,
  elbowOutVecFromAngle,
  evaluateTubeCurve,
  getDualFixtureOffsetDir,
  getElbowFrame,
  normalizeAngleDeg,
  radiusForDiameter,
  resolveCollectorOutletDir,
} from '../../utils/builder3dLayout';

const _up = new THREE.Vector3(0, 1, 0);
const _tmpDir = new THREE.Vector3();

export function dirToVec(d: DirKey): THREE.Vector3 {
  const v = DIR_VEC[d];
  return new THREE.Vector3(v.x, v.y, v.z);
}

export function toThreeVec(v: Vec3Tuple | undefined, fallback: DirKey): THREE.Vector3 {
  if (v) return new THREE.Vector3(v.x, v.y, v.z).normalize();
  return dirToVec(fallback);
}

export function quatFromVec(v: Vec3Tuple): THREE.Quaternion {
  _tmpDir.set(v.x, v.y, v.z);
  if (_tmpDir.lengthSq() < 1e-8) return new THREE.Quaternion();
  _tmpDir.normalize();
  // Guard exact anti-parallel (0, -1, 0) so quaternion never produces NaN
  if (_tmpDir.y < -0.9999) {
    return new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
  }
  return new THREE.Quaternion().setFromUnitVectors(_up, _tmpDir);
}

export function quatFromDir(d: DirKey): THREE.Quaternion {
  return quatFromVec(DIR_VEC[d]);
}

function createMeterDialTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2 - 4, 0, Math.PI * 2);
    ctx.fill();

    // Outer technical ring
    ctx.strokeStyle = '#174A86';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2 - 14, 0, Math.PI * 2);
    ctx.stroke();

    // Tick marks
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      const r0 = i % 5 === 0 ? size / 2 - 34 : size / 2 - 26;
      const r1 = size / 2 - 19;
      ctx.strokeStyle = i % 5 === 0 ? '#0F2F57' : '#64748B';
      ctx.lineWidth = i % 5 === 0 ? 3 : 1.5;
      ctx.beginPath();
      ctx.moveTo(size / 2 + Math.cos(a) * r0, size / 2 + Math.sin(a) * r0);
      ctx.lineTo(size / 2 + Math.cos(a) * r1, size / 2 + Math.sin(a) * r1);
      ctx.stroke();
    }

    // Digital drum counter window
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(54, 78, 148, 38);
    ctx.fillStyle = '#E2E8F0';
    ctx.font = 'bold 24px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('00142', 114, 98);
    ctx.fillStyle = '#EF4444';
    ctx.fillText('8', 184, 98);

    // m3 label
    ctx.fillStyle = '#0F2F57';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText('m³ · DN20', size / 2, 138);

    // Small red dial
    ctx.strokeStyle = '#C83228';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(size / 2, 178, 22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(size / 2, 178);
    ctx.lineTo(size / 2 + 12, 166);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createDraftingFloorTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#E8EDF3';
    ctx.fillRect(0, 0, size, size);

    // Minor 0.25m lines (4 divisions)
    ctx.strokeStyle = '#D5DEE8';
    ctx.lineWidth = 2;
    for (let i = 1; i < 4; i++) {
      const p = (i * size) / 4;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }

    // Major 1m border line
    ctx.strokeStyle = '#9FB0C4';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, size - 4, size - 4);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(100, 100);
  return tex;
}

export interface PlumbingMaterialLib {
  brass: THREE.MeshStandardMaterial;
  brassDark: THREE.MeshStandardMaterial;
  steel: THREE.MeshStandardMaterial;
  rubber: THREE.MeshStandardMaterial;
  pipeCold: THREE.MeshStandardMaterial;
  pipeHot: THREE.MeshStandardMaterial;
  gaineCold: THREE.MeshStandardMaterial;
  gaineHot: THREE.MeshStandardMaterial;
  insulation: THREE.MeshStandardMaterial;
  meterBody: THREE.MeshStandardMaterial;
  meterDial: THREE.MeshStandardMaterial;
  ceramic: THREE.MeshStandardMaterial;
  valveBlue: THREE.MeshStandardMaterial;
  valveRed: THREE.MeshStandardMaterial;
  highlightSelected: THREE.MeshStandardMaterial;
  portFree: THREE.MeshStandardMaterial;
  portActive: THREE.MeshStandardMaterial;
  portOccupied: THREE.MeshStandardMaterial;
  portHotWaiting: THREE.MeshStandardMaterial;
  portColdWaiting: THREE.MeshStandardMaterial;
  portConnected: THREE.MeshStandardMaterial;
  portLinkSelected: THREE.MeshStandardMaterial;
  gizmoRing: THREE.MeshBasicMaterial;
  gizmoKnob: THREE.MeshStandardMaterial;
  gizmoBend: THREE.MeshStandardMaterial;
  gizmoEnd: THREE.MeshStandardMaterial;
  gizmoMove: THREE.MeshStandardMaterial;
  dtuToolWarn: THREE.MeshStandardMaterial;
  dtuLimitWarn: THREE.MeshStandardMaterial;
  hitInvisible: THREE.MeshBasicMaterial;
  floorMat: THREE.MeshStandardMaterial;
  floorTex: THREE.CanvasTexture;
  dialTex: THREE.CanvasTexture;
  dispose: () => void;
}

export function createPlumbingMaterials(maxAnisotropy: number): PlumbingMaterialLib {
  const dialTex = createMeterDialTexture();
  dialTex.anisotropy = maxAnisotropy;
  const floorTex = createDraftingFloorTexture();
  floorTex.anisotropy = maxAnisotropy;

  const mats = {
    brass: new THREE.MeshStandardMaterial({
      color: 0xc9a043,
      metalness: 0.88,
      roughness: 0.26,
    }),
    brassDark: new THREE.MeshStandardMaterial({
      color: 0x9b762a,
      metalness: 0.84,
      roughness: 0.42,
    }),
    steel: new THREE.MeshStandardMaterial({
      color: 0xd1d8e0,
      metalness: 0.92,
      roughness: 0.2,
    }),
    rubber: new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.05,
      roughness: 0.78,
    }),
    pipeCold: new THREE.MeshStandardMaterial({
      color: 0x174a86,
      metalness: 0.08,
      roughness: 0.36,
    }),
    pipeHot: new THREE.MeshStandardMaterial({
      color: 0xc83228,
      metalness: 0.08,
      roughness: 0.36,
    }),
    gaineCold: new THREE.MeshStandardMaterial({
      color: 0x2563eb,
      metalness: 0.04,
      roughness: 0.62,
    }),
    gaineHot: new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      metalness: 0.04,
      roughness: 0.62,
    }),
    insulation: new THREE.MeshStandardMaterial({
      color: 0x475569,
      metalness: 0.02,
      roughness: 0.92,
    }),
    meterBody: new THREE.MeshStandardMaterial({
      color: 0x154b8c,
      metalness: 0.55,
      roughness: 0.38,
    }),
    meterDial: new THREE.MeshStandardMaterial({
      map: dialTex,
      roughness: 0.28,
      metalness: 0.05,
    }),
    ceramic: new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      metalness: 0.04,
      roughness: 0.22,
    }),
    valveBlue: new THREE.MeshStandardMaterial({
      color: 0x1d4ed8,
      metalness: 0.12,
      roughness: 0.45,
    }),
    valveRed: new THREE.MeshStandardMaterial({
      color: 0xb91c1c,
      metalness: 0.12,
      roughness: 0.45,
    }),
    highlightSelected: new THREE.MeshStandardMaterial({
      color: 0xd97706,
      emissive: 0xd97706,
      emissiveIntensity: 0.25,
      metalness: 0.3,
      roughness: 0.35,
    }),
    portFree: new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      emissive: 0x0284c7,
      emissiveIntensity: 0.45,
      metalness: 0.1,
      roughness: 0.3,
      transparent: true,
      opacity: 0.85,
    }),
    portActive: new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.65,
      metalness: 0.15,
      roughness: 0.25,
    }),
    portOccupied: new THREE.MeshStandardMaterial({
      color: 0x64748b,
      metalness: 0.5,
      roughness: 0.45,
    }),
    portHotWaiting: new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xdc2626,
      emissiveIntensity: 0.65,
      metalness: 0.1,
      roughness: 0.25,
      transparent: true,
      opacity: 0.92,
    }),
    portColdWaiting: new THREE.MeshStandardMaterial({
      color: 0x2563eb,
      emissive: 0x1d4ed8,
      emissiveIntensity: 0.65,
      metalness: 0.1,
      roughness: 0.25,
      transparent: true,
      opacity: 0.92,
    }),
    portConnected: new THREE.MeshStandardMaterial({
      color: 0x16a34a,
      emissive: 0x15803d,
      emissiveIntensity: 0.25,
      metalness: 0.2,
      roughness: 0.35,
    }),
    portLinkSelected: new THREE.MeshStandardMaterial({
      color: 0x7c3aed,
      emissive: 0x6d28d9,
      emissiveIntensity: 0.72,
      metalness: 0.15,
      roughness: 0.22,
    }),
    gizmoRing: new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    gizmoKnob: new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.55,
      metalness: 0.2,
      roughness: 0.25,
    }),
    gizmoBend: new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      emissive: 0x0284c7,
      emissiveIntensity: 0.5,
      metalness: 0.15,
      roughness: 0.25,
    }),
    gizmoEnd: new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x059669,
      emissiveIntensity: 0.5,
      metalness: 0.15,
      roughness: 0.25,
    }),
    gizmoMove: new THREE.MeshStandardMaterial({
      color: 0x4f46e5,
      emissive: 0x4338ca,
      emissiveIntensity: 0.55,
      metalness: 0.18,
      roughness: 0.24,
    }),
    dtuToolWarn: new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.22,
      metalness: 0.08,
      roughness: 0.45,
    }),
    dtuLimitWarn: new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xdc2626,
      emissiveIntensity: 0.35,
      metalness: 0.08,
      roughness: 0.45,
    }),
    hitInvisible: new THREE.MeshBasicMaterial({
      visible: false,
    }),
    floorMat: new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.9,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    }),
  };

  return {
    ...mats,
    floorTex,
    dialTex,
    dispose: () => {
      Object.values(mats).forEach((m) => m.dispose());
      dialTex.dispose();
      floorTex.dispose();
    },
  };
}

function tagNode(obj: THREE.Object3D, nodeId: string, portIndex?: number) {
  obj.traverse((child) => {
    child.userData.nodeId = nodeId;
    if (portIndex !== undefined) child.userData.portIndex = portIndex;
    if (child instanceof THREE.Mesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
}

function addHexNut(
  parent: THREE.Group,
  radius: number,
  thickness: number,
  y: number,
  mat: THREE.Material
) {
  const nut = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 1.38, radius * 1.38, thickness, 6),
    mat
  );
  nut.position.y = y;
  parent.add(nut);
}

function addCrimpCollar(
  parent: THREE.Group,
  radius: number,
  y: number,
  mats: PlumbingMaterialLib
) {
  const sleeve = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 1.18, radius * 1.18, 0.055, 18),
    mats.steel
  );
  sleeve.position.y = y;
  parent.add(sleeve);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 1.16, 0.008, 8, 18),
    mats.rubber
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = y - 0.025;
  parent.add(ring);
}

export function buildPlacementMesh(
  placement: ComputedPlacement,
  mats: PlumbingMaterialLib,
  isSelected: boolean
): THREE.Group {
  const rot = placement.node.freeRot;
  const hasRot =
    !placement.node.parentId &&
    Boolean(rot) &&
    (Math.abs(rot!.x) > 0.01 || Math.abs(rot!.y) > 0.01 || Math.abs(rot!.z) > 0.01);

  if (hasRot && placement.baseLocal) {
    const { start } = placement;
    const unrotated: ComputedPlacement = {
      ...placement,
      ...placement.baseLocal,
      baseLocal: undefined,
      node: { ...placement.node, freeRot: undefined },
    };
    const inner = buildPlacementMesh(unrotated, mats, isSelected);
    inner.position.set(-start.x, -start.y, -start.z);

    const pivot = new THREE.Group();
    pivot.position.set(start.x, start.y, start.z);
    pivot.rotation.set(
      (rot!.x * Math.PI) / 180,
      (rot!.y * Math.PI) / 180,
      (rot!.z * Math.PI) / 180,
      'XYZ'
    );
    pivot.add(inner);
    tagNode(pivot, placement.node.id);
    return pivot;
  }

  const { node, start, inDir, outDir } = placement;
  const group = new THREE.Group();
  const r = radiusForDiameter(node.diameter);
  const accentMat = isSelected ? mats.highlightSelected : null;

  const buildGroupeHydroLocal = () => {
    const local = new THREE.Group();
    const len = FITTING_LENGTH.groupeHydro;
    const bodyMat = accentMat || mats.meterBody;

    // Horizontal blue pressure tank (ballon) with rounded end caps
    const tank = new THREE.Mesh(
      new THREE.CylinderGeometry(0.155, 0.155, 0.42, 24),
      bodyMat
    );
    tank.position.set(0, len * 0.44, -0.04);
    local.add(tank);

    const capBack = new THREE.Mesh(
      new THREE.SphereGeometry(0.155, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      bodyMat
    );
    capBack.position.set(0, len * 0.44 + 0.21, -0.04);
    local.add(capBack);

    const capFront = new THREE.Mesh(
      new THREE.SphereGeometry(0.155, 20, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
      bodyMat
    );
    capFront.position.set(0, len * 0.44 - 0.21, -0.04);
    local.add(capFront);

    // Metal cradle feet under the tank
    const footGeo = new THREE.BoxGeometry(0.18, 0.03, 0.08);
    const foot1 = new THREE.Mesh(footGeo, mats.steel);
    foot1.position.set(0, len * 0.24, -0.19);
    local.add(foot1);
    const foot2 = new THREE.Mesh(footGeo, mats.steel);
    foot2.position.set(0, len * 0.64, -0.19);
    local.add(foot2);

    // Top pump motor + brass/steel volute head
    const motor = new THREE.Mesh(
      new THREE.CylinderGeometry(0.082, 0.082, 0.24, 18),
      accentMat || mats.insulation
    );
    motor.position.set(0, len * 0.34, 0.175);
    local.add(motor);

    const pumpHead = new THREE.Mesh(
      new THREE.CylinderGeometry(0.095, 0.095, 0.11, 18),
      mats.brassDark
    );
    pumpHead.position.set(0, len * 0.56, 0.175);
    local.add(pumpHead);

    // Brass manifold neck + circular pressure gauge (manomètre)
    const neck = new THREE.Mesh(
      new THREE.CylinderGeometry(0.024, 0.024, 0.12, 12),
      mats.brass
    );
    neck.rotation.x = Math.PI / 2;
    neck.position.set(0, len * 0.62, 0.245);
    local.add(neck);

    const gaugeCase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.052, 0.052, 0.03, 20),
      mats.steel
    );
    gaugeCase.position.set(0, len * 0.62, 0.31);
    local.add(gaugeCase);

    const gaugeDial = new THREE.Mesh(
      new THREE.CircleGeometry(0.045, 20),
      mats.meterDial
    );
    gaugeDial.position.set(0, len * 0.62, 0.326);
    gaugeDial.rotation.z = -Math.PI / 2;
    local.add(gaugeDial);

    // Compact black pressure switch box beside the motor
    const switchBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.085, 0.085, 0.065),
      mats.rubber
    );
    switchBox.position.set(0.095, len * 0.44, 0.21);
    local.add(switchBox);

    // Rear inlet collar + front 1" female (26×34) brass discharge union aligned with port 0
    const outletPipe = new THREE.Mesh(
      new THREE.CylinderGeometry(Math.max(r * 1.1, 0.038), Math.max(r * 1.1, 0.038), len * 0.28, 16),
      accentMat || mats.brass
    );
    outletPipe.position.set(0, len - 0.1, 0);
    local.add(outletPipe);
    addHexNut(local, Math.max(r * 1.25, 0.044), 0.052, len - 0.026, mats.brassDark);

    const inletStub = new THREE.Mesh(
      new THREE.CylinderGeometry(Math.max(r * 1.05, 0.034), Math.max(r * 1.05, 0.034), 0.12, 14),
      mats.brass
    );
    inletStub.position.set(0, 0.06, 0);
    local.add(inletStub);

    return local;
  };

  if (node.kind === 'compteur') {
    if (node.startType === 'groupe_hydro_f_26_34') {
      const local = buildGroupeHydroLocal();
      local.quaternion.copy(quatFromDir(outDir));
      group.position.set(start.x, start.y, start.z);
      group.add(local);
      tagNode(group, node.id);
      return group;
    }
    const local = new THREE.Group();
    const len = FITTING_LENGTH.compteur;

    // Inlet & outlet hex brass unions
    const unionIn = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 1.05, r * 1.05, 0.09, 16),
      accentMat || mats.brass
    );
    unionIn.position.y = 0.045;
    local.add(unionIn);
    addHexNut(local, r * 1.05, 0.04, 0.055, mats.brassDark);

    const unionOut = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 1.05, r * 1.05, 0.09, 16),
      accentMat || mats.brass
    );
    unionOut.position.y = len - 0.045;
    local.add(unionOut);
    addHexNut(local, r * 1.05, 0.04, len - 0.055, mats.brassDark);

    // Main blue bronze meter body
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.105, 0.105, len - 0.16, 20),
      accentMat || mats.meterBody
    );
    body.position.y = len / 2;
    local.add(body);

    // Bezel neck + circular dial register facing up (+Z after local rotation)
    const neck = new THREE.Mesh(
      new THREE.CylinderGeometry(0.088, 0.095, 0.085, 24),
      mats.brassDark
    );
    neck.rotation.x = Math.PI / 2;
    neck.position.set(0, len / 2, 0.095);
    local.add(neck);

    const dial = new THREE.Mesh(
      new THREE.CircleGeometry(0.082, 24),
      mats.meterDial
    );
    dial.position.set(0, len / 2, 0.139);
    local.add(dial);

    // Protective rear cap ring
    const flange = new THREE.Mesh(
      new THREE.CylinderGeometry(0.115, 0.115, 0.025, 20),
      mats.steel
    );
    flange.position.y = len / 2;
    local.add(flange);

    local.quaternion.copy(quatFromDir(outDir));
    group.position.set(start.x, start.y, start.z);
    group.add(local);
    tagNode(group, node.id);
    return group;
  }

  if (node.kind === 'tube') {
    const finish = node.finish || 'gaine';
    const dtuMat =
      placement.curveDtuStatus === 'limit'
        ? mats.dtuLimitWarn
        : placement.curveDtuStatus === 'tool_required'
        ? mats.dtuToolWarn
        : null;
    const baseMat =
      dtuMat ||
      accentMat ||
      (finish === 'isole'
        ? mats.insulation
        : finish === 'gaine'
        ? node.water === 'c'
          ? mats.gaineHot
          : mats.gaineCold
        : node.water === 'c'
        ? mats.pipeHot
        : mats.pipeCold);

    const tubeRadius =
      finish === 'isole' ? r * 1.65 : finish === 'gaine' ? r * 1.25 : r;

    // Curved Quadratic Bézier tube when user bends the pipe with the mouse
    if (placement.curveControl) {
      const p0 = new THREE.Vector3(0, 0, 0);
      const p1 = new THREE.Vector3(
        placement.curveControl.x - start.x,
        placement.curveControl.y - start.y,
        placement.curveControl.z - start.z
      );
      const p2 = new THREE.Vector3(
        placement.end.x - start.x,
        placement.end.y - start.y,
        placement.end.z - start.z
      );
      const curve = new THREE.QuadraticBezierCurve3(p0, p1, p2);
      const metrics = evaluateTubeCurve(start, placement.end, placement.curveControl, node.diameter);
      const tubularSegs = Math.min(48, Math.max(20, Math.round(metrics.arcLengthM * 18)));
      const tubeGeo = new THREE.TubeGeometry(curve, tubularSegs, tubeRadius, 16, false);
      const tubeMesh = new THREE.Mesh(tubeGeo, baseMat);
      group.add(tubeMesh);

      if (finish === 'gaine') {
        const ribCount = Math.min(34, Math.max(5, Math.floor(metrics.arcLengthM * 5)));
        const ribGeo = new THREE.TorusGeometry(tubeRadius * 1.04, tubeRadius * 0.08, 6, 14);
        const ribMesh = new THREE.InstancedMesh(ribGeo, baseMat, ribCount);
        const dummy = new THREE.Object3D();
        for (let i = 0; i < ribCount; i++) {
          const t = 0.06 + (i / Math.max(1, ribCount - 1)) * 0.88;
          const pt = curve.getPoint(t);
          const tan = curve.getTangent(t).normalize();
          dummy.position.copy(pt);
          dummy.quaternion.copy(quatFromVec({ x: tan.x, y: tan.y, z: tan.z }));
          dummy.rotateX(Math.PI / 2);
          dummy.updateMatrix();
          ribMesh.setMatrixAt(i, dummy.matrix);
        }
        ribMesh.instanceMatrix.needsUpdate = true;
        ribMesh.computeBoundingSphere();
        group.add(ribMesh);
      }

      const cStart = new THREE.Group();
      addCrimpCollar(cStart, r, 0.032, mats);
      cStart.quaternion.copy(quatFromVec(metrics.startTangent));
      group.add(cStart);

      const cEnd = new THREE.Group();
      addCrimpCollar(cEnd, r, 0.032, mats);
      cEnd.quaternion.copy(quatFromVec(metrics.endTangent));
      cEnd.position
        .copy(p2)
        .add(
          new THREE.Vector3(
            -metrics.endTangent.x * 0.064,
            -metrics.endTangent.y * 0.064,
            -metrics.endTangent.z * 0.064
          )
        );
      group.add(cEnd);

      group.position.set(start.x, start.y, start.z);
      tagNode(group, node.id);
      return group;
    }

    // Straight tube aligned exactly along chord vector (start -> end)
    const chordVec = {
      x: placement.end.x - start.x,
      y: placement.end.y - start.y,
      z: placement.end.z - start.z,
    };
    const len = Math.max(0.12, Math.hypot(chordVec.x, chordVec.y, chordVec.z));
    const local = new THREE.Group();

    const mainCyl = new THREE.Mesh(
      new THREE.CylinderGeometry(tubeRadius, tubeRadius, Math.max(0.04, len - 0.06), 20),
      baseMat
    );
    mainCyl.position.y = len / 2;
    local.add(mainCyl);

    // Corrugation ribs on gaine (bounded count so geometry stays snappy)
    if (finish === 'gaine') {
      const ribCount = Math.min(28, Math.max(4, Math.floor(len * 5)));
      const ribGeo = new THREE.TorusGeometry(tubeRadius * 1.04, tubeRadius * 0.08, 6, 16);
      const ribMesh = new THREE.InstancedMesh(ribGeo, baseMat, ribCount);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < ribCount; i++) {
        const t = (i + 0.5) / ribCount;
        dummy.position.set(0, 0.08 + t * Math.max(0.05, len - 0.16), 0);
        dummy.rotation.set(Math.PI / 2, 0, 0);
        dummy.updateMatrix();
        ribMesh.setMatrixAt(i, dummy.matrix);
      }
      ribMesh.instanceMatrix.needsUpdate = true;
      ribMesh.computeBoundingSphere();
      local.add(ribMesh);
    }

    // Stainless crimp collars at both ends
    addCrimpCollar(local, r, 0.032, mats);
    addCrimpCollar(local, r, len - 0.032, mats);

    local.quaternion.copy(
      placement.outVec ? quatFromVec(placement.outVec) : quatFromVec(chordVec)
    );
    group.position.set(start.x, start.y, start.z);
    group.add(local);
    tagNode(group, node.id);
    return group;
  }

  if (node.kind === 'coude') {
    const arm = FITTING_LENGTH.coudeArm;
    const uIn = toThreeVec(placement.inVec, inDir);
    const uOut = toThreeVec(placement.outVec, outDir);
    const p0 = new THREE.Vector3(0, 0, 0);
    const vIn = uIn.clone().multiplyScalar(arm);
    const vOut = uOut.clone().multiplyScalar(arm);
    const p1 = vIn.clone();
    const p2 = vIn.clone().add(vOut);

    const curve = new THREE.QuadraticBezierCurve3(p0, p1, p2);
    const bendGeo = new THREE.TubeGeometry(curve, 18, r * 1.15, 16, false);
    const bend = new THREE.Mesh(bendGeo, accentMat || mats.brass);
    group.add(bend);

    // End stainless crimp collars aligned to incoming and outgoing axes
    const cIn = new THREE.Group();
    addCrimpCollar(cIn, r, 0.03, mats);
    cIn.quaternion.copy(quatFromVec({ x: uIn.x, y: uIn.y, z: uIn.z }));
    group.add(cIn);

    const rOut = node.reducedTo ? radiusForDiameter(node.reducedTo) : r;
    const cOut = new THREE.Group();
    addCrimpCollar(cOut, rOut, 0.03, mats);
    cOut.quaternion.copy(quatFromVec({ x: uOut.x, y: uOut.y, z: uOut.z }));
    cOut.position.copy(p2).add(uOut.clone().multiplyScalar(-0.06));
    group.add(cOut);

    // Brass center reinforce bead
    const bead = new THREE.Mesh(
      new THREE.SphereGeometry(r * 1.28, 16, 12),
      accentMat || mats.brassDark
    );
    bead.position.copy(p1).lerp(curve.getPoint(0.5), 0.55);
    group.add(bead);

    group.position.set(start.x, start.y, start.z);
    tagNode(group, node.id);
    return group;
  }

  if (node.kind === 'te') {
    const arm = FITTING_LENGTH.teArm;
    const uIn = toThreeVec(placement.inVec, inDir);
    const center = uIn.clone().multiplyScalar(arm);
    const branchDir = placement.ports[1]?.dir || '+y';
    const rBranch = node.reducedTo ? radiusForDiameter(node.reducedTo) : r;

    // Straight run barrel
    const run = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 1.18, r * 1.18, arm * 2, 18),
      accentMat || mats.brass
    );
    body.position.y = arm;
    run.add(body);
    addCrimpCollar(run, r, 0.032, mats);
    addCrimpCollar(run, r, arm * 2 - 0.032, mats);
    run.quaternion.copy(quatFromVec({ x: uIn.x, y: uIn.y, z: uIn.z }));
    group.add(run);

    // Center reinforced boss
    const boss = new THREE.Mesh(
      new THREE.SphereGeometry(r * 1.32, 16, 14),
      accentMat || mats.brassDark
    );
    boss.position.copy(center);
    group.add(boss);

    // Perpendicular branch barrel aligned to exact continuous branch dirVec
    const br = new THREE.Group();
    const brCyl = new THREE.Mesh(
      new THREE.CylinderGeometry(rBranch * 1.18, rBranch * 1.18, arm, 16),
      accentMat || mats.brass
    );
    brCyl.position.y = arm / 2;
    br.add(brCyl);
    addCrimpCollar(br, rBranch, arm - 0.032, mats);
    const branchVec = placement.ports[1]?.dirVec || DIR_VEC[branchDir];
    br.quaternion.copy(quatFromVec(branchVec));
    br.position.copy(center);
    group.add(br);

    group.position.set(start.x, start.y, start.z);
    tagNode(group, node.id);
    return group;
  }

  if (node.kind === 'vanne') {
    const len = FITTING_LENGTH.vanne;
    const local = new THREE.Group();

    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 1.25, r * 1.25, len * 0.65, 16),
      accentMat || mats.brass
    );
    body.position.y = len / 2;
    local.add(body);

    addHexNut(local, r * 1.12, 0.045, 0.035, mats.brassDark);
    addHexNut(local, r * 1.12, 0.045, len - 0.035, mats.brassDark);

    // Stem + colored quarter-turn lever handle
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.022, 0.085, 12),
      mats.steel
    );
    stem.rotation.x = Math.PI / 2;
    stem.position.set(0, len / 2, r * 1.1 + 0.035);
    local.add(stem);

    const leverMat = node.water === 'c' ? mats.valveRed : mats.valveBlue;
    const lever = new THREE.Mesh(
      new THREE.BoxGeometry(0.024, 0.145, 0.018),
      leverMat
    );
    lever.position.set(0, len / 2 + 0.055, r * 1.1 + 0.075);
    local.add(lever);

    local.quaternion.copy(
      placement.outVec ? quatFromVec(placement.outVec) : quatFromDir(outDir)
    );
    if (typeof node.rollAngleDeg === 'number' && Number.isFinite(node.rollAngleDeg)) {
      local.rotateY((normalizeAngleDeg(node.rollAngleDeg) * Math.PI) / 180);
    }
    group.position.set(start.x, start.y, start.z);
    group.add(local);
    tagNode(group, node.id);
    return group;
  }

  if (node.kind === 'collecteur') {
    const ways = Math.max(2, Math.min(8, Math.round(node.ways || 4)));
    const outletDir = resolveCollectorOutletDir(inDir, node.outletDir);
    const vIn = toThreeVec(placement.inVec, inDir);
    const vOut = toThreeVec(placement.outVec, outletDir);
    const qIn = quatFromVec({ x: vIn.x, y: vIn.y, z: vIn.z });
    const qOut = quatFromVec({ x: vOut.x, y: vOut.y, z: vOut.z });
    const firstStation = FITTING_LENGTH.collecteurInlet;
    const pitch = FITTING_LENGTH.collecteurPortPitch;
    const inletGender = node.collectorInletGender || 'femelle';
    const bodyStart = 0.08;
    const bodyEnd = firstStation + (ways - 1) * pitch + 0.12;
    const barLen = bodyEnd - bodyStart;
    const barCenter = vIn.clone().multiplyScalar((bodyStart + bodyEnd) / 2);

    // Axial inlet end (Mâle = threaded nipple, Femelle = hex socket collar)
    const inlet = new THREE.Group();
    const inletNeck = new THREE.Mesh(
      new THREE.CylinderGeometry(
        inletGender === 'male' ? r * 1.02 : r * 1.24,
        inletGender === 'male' ? r * 1.02 : r * 1.24,
        bodyStart + 0.04,
        inletGender === 'male' ? 16 : 6
      ),
      accentMat || (inletGender === 'male' ? mats.brass : mats.brassDark)
    );
    inletNeck.position.y = (bodyStart + 0.04) / 2;
    inlet.add(inletNeck);
    addHexNut(inlet, r * 1.26, 0.045, 0.068, mats.brassDark);
    if (inletGender === 'male') {
      // Visible brass thread rings on male inlet
      for (let t = 0; t < 3; t++) {
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(r * 1.02, 0.006, 6, 16),
          mats.brassDark
        );
        ring.rotation.x = Math.PI / 2;
        ring.position.y = 0.015 + t * 0.018;
        inlet.add(ring);
      }
    }
    inlet.quaternion.copy(qIn);
    group.add(inlet);

    // Heavy forged brass manifold bar running along `inVec`
    const barGroup = new THREE.Group();
    const barMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, barLen, 0.11),
      accentMat || mats.brass
    );
    barGroup.add(barMesh);

    // Opposite open axial end (Femelle if inlet is Mâle, Mâle if inlet is Femelle)
    const farIsMale = inletGender === 'femelle';
    if (farIsMale) {
      const maleNipple = new THREE.Mesh(
        new THREE.CylinderGeometry(r * 1.02, r * 1.02, 0.06, 16),
        mats.brass
      );
      maleNipple.position.y = barLen / 2 + 0.03;
      barGroup.add(maleNipple);
      for (let t = 0; t < 3; t++) {
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(r * 1.02, 0.006, 6, 16),
          mats.brassDark
        );
        ring.rotation.x = Math.PI / 2;
        ring.position.y = barLen / 2 + 0.02 + t * 0.016;
        barGroup.add(ring);
      }
    } else {
      const femCollar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.068, 0.068, 0.055, 6),
        mats.brassDark
      );
      femCollar.position.y = barLen / 2 + 0.027;
      barGroup.add(femCollar);
      const innerRecess = new THREE.Mesh(
        new THREE.CylinderGeometry(r * 0.88, r * 0.88, 0.015, 14),
        mats.rubber
      );
      innerRecess.position.y = barLen / 2 + 0.051;
      barGroup.add(innerRecess);
    }
    barGroup.quaternion.copy(qIn);
    barGroup.position.copy(barCenter);
    group.add(barGroup);

    // Rear wall-mounting bracket rail opposite the outlet side
    const bracket = new THREE.Mesh(
      new THREE.BoxGeometry(0.024, barLen + 0.04, 0.045),
      mats.steel
    );
    bracket.quaternion.copy(qIn);
    bracket.position.copy(barCenter).add(vOut.clone().multiplyScalar(-0.078));
    group.add(bracket);

    // Individual outlet ports (1..N) exiting perpendicularly along exact continuous `vOut`
    const leverMat = node.water === 'c' ? mats.valveRed : mats.valveBlue;

    for (let w = 0; w < ways; w++) {
      const portBase = vIn.clone().multiplyScalar(firstStation + w * pitch);
      const pGroup = new THREE.Group();

      const nipple = new THREE.Mesh(
        new THREE.CylinderGeometry(0.036, 0.042, FITTING_LENGTH.collecteurPortRise, 14),
        mats.brass
      );
      nipple.position.y = FITTING_LENGTH.collecteurPortRise / 2;
      pGroup.add(nipple);
      addHexNut(pGroup, 0.038, 0.032, 0.058, mats.brassDark);
      addCrimpCollar(pGroup, 0.032, FITTING_LENGTH.collecteurPortRise - 0.022, mats);

      if (node.integratedValves !== false) {
        const miniStem = new THREE.Mesh(
          new THREE.CylinderGeometry(0.012, 0.012, 0.055, 8),
          mats.steel
        );
        miniStem.rotation.x = Math.PI / 2;
        miniStem.position.set(0, 0.095, 0.045);
        pGroup.add(miniStem);

        const miniHandle = new THREE.Mesh(
          new THREE.BoxGeometry(0.022, 0.075, 0.014),
          leverMat
        );
        miniHandle.position.set(0, 0.11, 0.074);
        pGroup.add(miniHandle);
      }

      pGroup.quaternion.copy(qOut);
      pGroup.position.copy(portBase);
      group.add(pGroup);
    }

    group.position.set(start.x, start.y, start.z);
    tagNode(group, node.id);
    return group;
  }

  // 'raccord' terminal fitting / stylized architectural fixture
  const tt = node.terminalType || 'raccord_f_15_21';

  // Special case 1: French vertical cumulus water heater — BOTH EF inlet & EC outlet UNDERNEATH the tank
  if (tt === 'chauffe_eau') {
    const geom = computeChauffeEauGeometry(start, inDir);
    const localCenter = new THREE.Vector3(
      geom.tankCenter.x - start.x,
      geom.tankCenter.y - start.y,
      geom.tankCenter.z - start.z
    );
    const localColdBottom = new THREE.Vector3(
      geom.coldBottomPos.x - start.x,
      geom.coldBottomPos.y - start.y,
      geom.coldBottomPos.z - start.z
    );
    const localHot = new THREE.Vector3(
      geom.hotPos.x - start.x,
      geom.hotPos.y - start.y,
      geom.hotPos.z - start.z
    );

    // If fed horizontally, short brass elbow run leads underneath the tank bottom to the EF nipple
    if (!geom.isVerticalFeed) {
      const horizLen = localColdBottom.length();
      const feedRun = new THREE.Group();
      const feedCyl = new THREE.Mesh(
        new THREE.CylinderGeometry(r * 0.95, r * 0.95, horizLen, 14),
        accentMat || mats.brass
      );
      feedCyl.position.y = horizLen / 2;
      feedRun.add(feedCyl);
      feedRun.quaternion.copy(quatFromDir(inDir));
      group.add(feedRun);
    }

    // Cold inlet riser UNDER the tank (blue collar + brass hex nut + miniature groupe de sécurité)
    const coldStub = new THREE.Group();
    const riseLen = 0.22;
    const coldPipe = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 1.15, r * 1.15, riseLen, 14),
      accentMat || mats.brass
    );
    coldPipe.position.y = riseLen / 2;
    coldStub.add(coldPipe);
    addHexNut(coldStub, r * 1.28, 0.04, 0.05, mats.brassDark);
    addHexNut(coldStub, r * 1.28, 0.04, riseLen - 0.04, mats.brassDark);
    const coldRing = new THREE.Mesh(
      new THREE.TorusGeometry(r * 1.32, 0.011, 8, 18),
      mats.valveBlue
    );
    coldRing.rotation.x = Math.PI / 2;
    coldRing.position.y = 0.1;
    coldStub.add(coldRing);
    // Miniature safety group discharge knob
    const sgKnob = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.022, 0.055, 10),
      mats.valveBlue
    );
    sgKnob.rotation.z = Math.PI / 2;
    sgKnob.position.set(-0.055, 0.06, 0);
    coldStub.add(sgKnob);
    coldStub.position.copy(localColdBottom);
    group.add(coldStub);

    // Hot outlet riser UNDER the tank (red collar + brass hex nut) landing EXACTLY at localHot
    const hotStub = new THREE.Group();
    const hotPipe = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 1.15, r * 1.15, riseLen, 14),
      accentMat || mats.brass
    );
    hotPipe.position.y = riseLen / 2;
    hotStub.add(hotPipe);
    addHexNut(hotStub, r * 1.28, 0.04, 0.05, mats.brassDark);
    addHexNut(hotStub, r * 1.28, 0.04, riseLen - 0.04, mats.brassDark);
    const hotRing = new THREE.Mesh(
      new THREE.TorusGeometry(r * 1.32, 0.011, 8, 18),
      mats.valveRed
    );
    hotRing.rotation.x = Math.PI / 2;
    hotRing.position.y = 0.1;
    hotStub.add(hotRing);
    hotStub.position.copy(localHot);
    group.add(hotStub);

    // Main white enameled vertical tank sitting ABOVE both bottom connections
    const tank = new THREE.Mesh(
      new THREE.CylinderGeometry(geom.tankRadius, geom.tankRadius, geom.tankHeight, 24),
      accentMat || mats.ceramic
    );
    tank.position.copy(localCenter);
    group.add(tank);

    const topCap = new THREE.Mesh(
      new THREE.SphereGeometry(geom.tankRadius, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      accentMat || mats.ceramic
    );
    topCap.position.set(localCenter.x, localCenter.y + geom.tankHeight / 2, localCenter.z);
    topCap.scale.set(1, 0.32, 1);
    group.add(topCap);

    const botCap = new THREE.Mesh(
      new THREE.SphereGeometry(geom.tankRadius, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
      mats.steel
    );
    botCap.position.set(localCenter.x, localCenter.y - geom.tankHeight / 2, localCenter.z);
    botCap.scale.set(1, 0.28, 1);
    group.add(botCap);

    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(geom.tankRadius + 0.006, geom.tankRadius + 0.006, 0.045, 24),
      mats.steel
    );
    band.position.set(localCenter.x, localCenter.y + 0.08, localCenter.z);
    group.add(band);

    group.position.set(start.x, start.y, start.z);
    tagNode(group, node.id);
    return group;
  }

  // Special case 2: Dual-water appliances (lavabo, evier, douche, baignoire) => 1 chaud + 1 froid on the SAME wall plane
  if (isDualWaterFixture(tt)) {
    const sideDir = getDualFixtureOffsetDir(inDir);
    const spacing = dualFixtureSpacing(tt);
    const vSide = dirToVec(sideDir);
    const firstRingMat = node.water === 'c' ? mats.valveRed : mats.valveBlue;
    const secondRingMat = node.water === 'c' ? mats.valveBlue : mats.valveRed;
    const isSchell = node.wallSchell ?? TERMINAL_FIXTURE_SPEC[tt].defaultSchell;

    const addWallInlet = (offsetDist: number, ringMat: THREE.Material) => {
      const inletG = new THREE.Group();
      // Chrome wall rosace flush against the wall plane (both EF & EC on the exact same plane!)
      const rosace = new THREE.Mesh(
        new THREE.CylinderGeometry(0.036, 0.038, 0.012, 18),
        mats.steel
      );
      rosace.position.y = 0.018;
      inletG.add(rosace);

      // Chrome/brass body protruding from the wall
      const stub = new THREE.Mesh(
        new THREE.CylinderGeometry(r * 0.95, r * 0.95, 0.1, 14),
        accentMat || (isSchell ? mats.steel : mats.brass)
      );
      stub.position.y = 0.06;
      inletG.add(stub);

      if (isSchell) {
        // Classic chrome Schell angle stop valve (vanne d'arrêt Schell)
        const knob = new THREE.Mesh(
          new THREE.CylinderGeometry(0.022, 0.022, 0.032, 12),
          ringMat
        );
        knob.position.y = 0.115;
        inletG.add(knob);

        const outlet = new THREE.Mesh(
          new THREE.CylinderGeometry(0.016, 0.016, 0.055, 10),
          mats.steel
        );
        outlet.rotation.x = Math.PI / 2;
        outlet.position.set(0, 0.085, 0.038);
        inletG.add(outlet);
      } else {
        addHexNut(inletG, r * 1.18, 0.038, 0.078, mats.brassDark);
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(r * 1.25, 0.01, 8, 16),
          ringMat
        );
        ring.rotation.x = Math.PI / 2;
        ring.position.y = 0.042;
        inletG.add(ring);
      }

      inletG.quaternion.copy(quatFromDir(inDir));
      if (offsetDist !== 0) {
        inletG.position.copy(vSide.clone().multiplyScalar(offsetDist));
      }
      group.add(inletG);
    };

    addWallInlet(0, firstRingMat);
    addWallInlet(spacing, secondRingMat);

    // Shared fixture body centered between the coplanar EF/EC inlets
    const mid = vSide
      .clone()
      .multiplyScalar(spacing / 2)
      .add(dirToVec(inDir).multiplyScalar(0.16));

    if (tt === 'douche' || tt === 'baignoire') {
      // Brushed chrome thermostatic mixer bar spanning the 150 mm entraxe
      const mixer = new THREE.Mesh(
        new THREE.CylinderGeometry(0.026, 0.026, spacing + 0.1, 16),
        accentMat || mats.steel
      );
      mixer.quaternion.copy(quatFromDir(sideDir));
      mixer.position.copy(mid);
      group.add(mixer);

      if (tt === 'baignoire') {
        const tub = new THREE.Mesh(
          new THREE.BoxGeometry(0.46, 0.24, 0.22),
          accentMat || mats.ceramic
        );
        tub.position.copy(mid).add(dirToVec(inDir).multiplyScalar(0.14));
        group.add(tub);
      } else {
        const riser = new THREE.Mesh(
          new THREE.CylinderGeometry(0.014, 0.014, 0.36, 10),
          mats.steel
        );
        riser.position.set(mid.x, mid.y + 0.19, mid.z);
        group.add(riser);
      }
    } else {
      // Lavabo / Évier white ceramic basin set slightly forward of the twin Schell valves
      const w = tt === 'evier' ? 0.36 : 0.26;
      const base = new THREE.Mesh(
        new THREE.BoxGeometry(w, 0.16, 0.22),
        accentMat || mats.ceramic
      );
      base.position.copy(mid).add(dirToVec(inDir).multiplyScalar(0.13));
      group.add(base);

      const spout = new THREE.Mesh(
        new THREE.CylinderGeometry(0.016, 0.018, 0.12, 12),
        mats.steel
      );
      spout.position.set(mid.x, mid.y + 0.12, mid.z);
      group.add(spout);
    }

    group.position.set(start.x, start.y, start.z);
    tagNode(group, node.id);
    return group;
  }

  if (tt === 'groupe_hydro') {
    const local = buildGroupeHydroLocal();
    local.quaternion.copy(quatFromDir(outDir));
    group.position.set(start.x, start.y, start.z);
    group.add(local);
    tagNode(group, node.id);
    return group;
  }

  // Standard single-water terminal fitting / appliance
  const local = new THREE.Group();

  const spec = TERMINAL_FIXTURE_SPEC[tt];
  const effectiveMount = node.mounting ?? spec.defaultMounting;
  const effectiveSchell = node.wallSchell ?? spec.defaultSchell;

  // Recessed / hollow-wall mounting plate when encastré or cloison creuse
  if (effectiveMount === 'encastre' || effectiveMount === 'cloison_creuse' || effectiveMount === 'exterieur') {
    const plateMat = effectiveMount === 'encastre' ? mats.brassDark : mats.steel;
    const plate = new THREE.Mesh(
      new THREE.CylinderGeometry(0.052, 0.056, 0.016, 18),
      plateMat
    );
    plate.position.y = 0.018;
    local.add(plate);
  }

  // Brass coupling nut
  const coupling = new THREE.Mesh(
    new THREE.CylinderGeometry(r * 1.15, r * 1.15, 0.09, 14),
    accentMat || (effectiveSchell ? mats.steel : mats.brass)
  );
  coupling.position.y = 0.045;
  local.add(coupling);
  addHexNut(local, r * 1.15, 0.04, 0.065, mats.brassDark);

  // Small chrome Schell / appliance angle stop valve knob when enabled
  if (effectiveSchell) {
    const ringMat = node.water === 'c' ? mats.valveRed : mats.valveBlue;
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.014, 0.014, 0.05, 10),
      mats.steel
    );
    stem.rotation.x = Math.PI / 2;
    stem.position.set(0, 0.075, r * 1.15 + 0.025);
    local.add(stem);

    const knob = new THREE.Mesh(
      new THREE.CylinderGeometry(0.024, 0.022, 0.024, 12),
      ringMat
    );
    knob.rotation.x = Math.PI / 2;
    knob.position.set(0, 0.075, r * 1.15 + 0.052);
    local.add(knob);
  }

  if (tt === 'wc') {
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.3, 0.18),
      accentMat || mats.ceramic
    );
    base.position.y = 0.24;
    local.add(base);
    const chrome = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.02, 0.07, 10),
      mats.steel
    );
    chrome.position.set(0, 0.24, 0.125);
    chrome.rotation.x = Math.PI / 2;
    local.add(chrome);
  } else if (tt === 'adoucisseur') {
    const tank = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.18, 0.44, 20),
      accentMat || mats.meterBody
    );
    tank.position.y = 0.31;
    local.add(tank);
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.185, 0.185, 0.03, 20),
      mats.steel
    );
    cap.position.y = 0.53;
    local.add(cap);
  } else if (tt === 'applique_cloison') {
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.024, 0.14),
      mats.steel
    );
    plate.position.y = 0.11;
    local.add(plate);
    const nozzle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.038, 0.038, 0.08, 14),
      accentMat || mats.brass
    );
    nozzle.position.y = 0.14;
    local.add(nozzle);
  } else {
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 1.25, r * 1.25, 0.14, 14),
      accentMat || mats.steel
    );
    cap.position.y = 0.15;
    local.add(cap);
  }

  local.quaternion.copy(quatFromDir(outDir));
  group.position.set(start.x, start.y, start.z);
  group.add(local);
  tagNode(group, node.id);
  return group;
}

export function buildPortMarkerMesh(
  port: PortPlacement,
  mats: PlumbingMaterialLib,
  isActive: boolean,
  isLinkSelected = false
): THREE.Group {
  const g = new THREE.Group();
  const isTarget = port.role === 'fixture_target';
  const mat = isLinkSelected
    ? mats.portLinkSelected
    : isTarget
    ? port.connectedById
      ? mats.portConnected
      : port.water === 'c'
      ? mats.portHotWaiting
      : mats.portColdWaiting
    : isActive
    ? mats.portActive
    : port.occupiedById || port.connectedById
    ? mats.portOccupied
    : mats.portFree;

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(
      isLinkSelected ? 0.11 : isActive ? 0.095 : isTarget ? 0.072 : 0.068,
      isLinkSelected ? 0.022 : isActive ? 0.016 : isTarget ? 0.015 : 0.012,
      10,
      20
    ),
    mat
  );
  ring.rotation.x = Math.PI / 2;
  g.add(ring);

  // Invisible larger sphere hit-target for effortless mouse & touch picking
  const hit = new THREE.Mesh(
    new THREE.SphereGeometry(isTarget ? 0.14 : 0.125, 10, 8),
    mats.hitInvisible
  );
  g.add(hit);

  if (isLinkSelected) {
    const marker = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.068, 0),
      mats.portLinkSelected
    );
    marker.position.y = 0.15;
    g.add(marker);
  } else if (isActive && !isTarget) {
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(0.055, 0.14, 12),
      mats.portActive
    );
    cone.position.y = 0.12;
    g.add(cone);
  }

  if (isTarget && !port.connectedById) {
    // Small inner indicator diamond/sphere so waiting EC/EF inlets stand out clearly
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 8), mat);
    g.add(dot);
  }

  g.quaternion.copy(
    port.dirVec ? quatFromVec(port.dirVec) : quatFromDir(port.dir)
  );
  g.position.set(port.pos.x, port.pos.y, port.pos.z);

  g.traverse((c) => {
    c.userData.portKey = `${port.nodeId}:${port.portIndex}`;
    c.userData.nodeId = port.nodeId;
    c.userData.portIndex = port.portIndex;
    if (isTarget) c.userData.isFixtureTarget = true;
  });
  return g;
}

/**
 * Interactive 3D mouse drag handles for the currently selected piece:
 * - Fittings ('coude', 'te', 'collecteur', 'vanne'): circular 360° rotation ring + amber drag knob around flow axis.
 * - Tubes ('tube'): midpoint bend handle (drag to curve respecting DTU radius) + endpoint handle (drag to move end anywhere).
 */
export function buildGizmoHandlesMesh(
  placement: ComputedPlacement,
  mats: PlumbingMaterialLib
): THREE.Group | null {
  const { node, start, end, inDir } = placement;
  const g = new THREE.Group();

  const addFreeMoveHandle = (targetGroup: THREE.Group) => {
    if (node.parentId || node.kind === 'compteur') return;
    const anchor = new THREE.Vector3(start.x, start.y + 0.38, start.z);
    const stemGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(start.x, start.y, start.z),
      anchor,
    ]);
    const stem = new THREE.Line(
      stemGeo,
      new THREE.LineBasicMaterial({ color: 0x4f46e5, transparent: true, opacity: 0.7 })
    );
    targetGroup.add(stem);

    const moveGroup = new THREE.Group();
    moveGroup.position.copy(anchor);
    const gem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.088, 0),
      mats.gizmoMove
    );
    moveGroup.add(gem);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.13, 0.012, 8, 22),
      mats.gizmoMove
    );
    ring.rotation.x = Math.PI / 2;
    moveGroup.add(ring);
    const hit = new THREE.Mesh(
      new THREE.SphereGeometry(0.2, 10, 8),
      mats.hitInvisible
    );
    moveGroup.add(hit);
    moveGroup.traverse((c) => {
      c.userData.gizmoType = 'move';
      c.userData.nodeId = node.id;
    });
    targetGroup.add(moveGroup);
  };

  if (node.kind === 'tube') {
    const p0 = new THREE.Vector3(start.x, start.y, start.z);
    const p2 = new THREE.Vector3(end.x, end.y, end.z);
    const mid = p0.clone().add(p2).multiplyScalar(0.5);
    const curveMid = placement.curveControl
      ? new THREE.QuadraticBezierCurve3(
          p0,
          new THREE.Vector3(
            placement.curveControl.x,
            placement.curveControl.y,
            placement.curveControl.z
          ),
          p2
        ).getPoint(0.5)
      : mid.clone();

    // Bend handle at pipe midpoint (sky blue sphere — grab to curve!)
    const bendGroup = new THREE.Group();
    bendGroup.position.copy(curveMid);
    const bendSphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.085, 16, 12),
      placement.curveDtuStatus === 'limit'
        ? mats.dtuLimitWarn
        : placement.curveDtuStatus === 'tool_required'
        ? mats.dtuToolWarn
        : mats.gizmoBend
    );
    bendGroup.add(bendSphere);
    const bendRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.125, 0.012, 8, 22),
      mats.gizmoRing
    );
    bendGroup.add(bendRing);
    const bendHit = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 10, 8),
      mats.hitInvisible
    );
    bendGroup.add(bendHit);
    bendGroup.traverse((c) => {
      c.userData.gizmoType = 'bend';
      c.userData.nodeId = node.id;
    });
    g.add(bendGroup);

    // Subtle dashed-feel guide line from chord midpoint to curve apex when bent
    if (curveMid.distanceTo(mid) > 0.03) {
      const lineGeo = new THREE.BufferGeometry().setFromPoints([mid, curveMid]);
      const line = new THREE.Line(
        lineGeo,
        new THREE.LineBasicMaterial({ color: 0x0284c7, transparent: true, opacity: 0.65 })
      );
      g.add(line);
    }

    // Endpoint drag handle at tube tip (emerald octahedron — grab to place endpoint!)
    const endGroup = new THREE.Group();
    endGroup.position.copy(p2);
    const endOct = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.095, 0),
      mats.gizmoEnd
    );
    endGroup.add(endOct);
    const endHit = new THREE.Mesh(
      new THREE.SphereGeometry(0.19, 10, 8),
      mats.hitInvisible
    );
    endGroup.add(endHit);
    endGroup.traverse((c) => {
      c.userData.gizmoType = 'endpoint';
      c.userData.nodeId = node.id;
    });
    g.add(endGroup);

    addFreeMoveHandle(g);
    return g;
  }

  if (
    node.kind === 'coude' ||
    node.kind === 'te' ||
    node.kind === 'collecteur' ||
    node.kind === 'vanne'
  ) {
    const uIn = placement.inVec || DIR_VEC[inDir];
    const centerDist =
      node.kind === 'coude'
        ? FITTING_LENGTH.coudeArm
        : node.kind === 'te'
        ? FITTING_LENGTH.teArm
        : node.kind === 'vanne'
        ? FITTING_LENGTH.vanne / 2
        : FITTING_LENGTH.collecteurInlet + 0.14;
    const center = new THREE.Vector3(
      start.x + uIn.x * centerDist,
      start.y + uIn.y * centerDist,
      start.z + uIn.z * centerDist
    );

    const ringRadius = node.kind === 'collecteur' ? 0.34 : 0.28;
    const ringGroup = new THREE.Group();
    ringGroup.position.copy(center);
    ringGroup.quaternion.copy(quatFromVec(uIn));

    const ringMesh = new THREE.Mesh(
      new THREE.TorusGeometry(ringRadius, 0.011, 8, 40),
      mats.gizmoRing
    );
    // Torus lies in XY plane by default; align normal (+Z) with +Y (local flow axis)
    ringMesh.rotation.x = Math.PI / 2;
    ringGroup.add(ringMesh);
    g.add(ringGroup);

    // Current angle around incoming flow vector
    let deg = 0;
    if (node.kind === 'coude') {
      deg =
        typeof node.elbowAngleDeg === 'number'
          ? normalizeAngleDeg(node.elbowAngleDeg)
          : angleFromDirKey(uIn, node.dir);
    } else if (node.kind === 'te') {
      deg =
        typeof node.branchAngleDeg === 'number'
          ? normalizeAngleDeg(node.branchAngleDeg)
          : angleFromDirKey(uIn, node.branchDir || '+y');
    } else if (node.kind === 'collecteur') {
      const fb = resolveCollectorOutletDir(inDir, node.outletDir);
      deg =
        typeof node.outletAngleDeg === 'number'
          ? normalizeAngleDeg(node.outletAngleDeg)
          : angleFromDirKey(uIn, fb);
    } else {
      deg = typeof node.rollAngleDeg === 'number' ? normalizeAngleDeg(node.rollAngleDeg) : 0;
    }

    const dirVec = elbowOutVecFromAngle(uIn, deg);
    const knobPos = new THREE.Vector3(
      center.x + dirVec.x * ringRadius,
      center.y + dirVec.y * ringRadius,
      center.z + dirVec.z * ringRadius
    );

    // Small spoke connecting fitting axis to draggable knob
    const spokeGeo = new THREE.BufferGeometry().setFromPoints([center, knobPos]);
    const spoke = new THREE.Line(
      spokeGeo,
      new THREE.LineBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.7 })
    );
    g.add(spoke);

    const knobGroup = new THREE.Group();
    knobGroup.position.copy(knobPos);
    const knob = new THREE.Mesh(
      new THREE.SphereGeometry(0.068, 16, 12),
      mats.gizmoKnob
    );
    knobGroup.add(knob);
    const hit = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 10, 8),
      mats.hitInvisible
    );
    knobGroup.add(hit);
    knobGroup.traverse((c) => {
      c.userData.gizmoType = 'rotate';
      c.userData.nodeId = node.id;
    });
    g.add(knobGroup);

    // Store frame basis so pointermove can smoothly read exact angle
    g.userData.frame = getElbowFrame(uIn);
    addFreeMoveHandle(g);
    return g;
  }

  if (!node.parentId && node.kind !== 'compteur') {
    addFreeMoveHandle(g);
    return g;
  }

  return null;
}

export function disposeObjectTree(root: THREE.Object3D) {
  root.traverse((obj) => {
    if (
      obj instanceof THREE.Mesh ||
      obj instanceof THREE.InstancedMesh ||
      obj instanceof THREE.Line
    ) {
      obj.geometry.dispose();
    }
    if (obj instanceof THREE.Line && obj.material instanceof THREE.Material) {
      obj.material.dispose();
    }
  });
}
