import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

type Point = [number, number];
type XYZ = [number, number, number];

export const EMITTERS = [
  { name: 'ARC–01', color: 0xff9a47, aperture: [0, 0.04, -0.462], optic: [0, 0.129, -0.160] },
  { name: 'PRISM–02', color: 0x91ccc2, aperture: [0, 0.025, -0.441], optic: [0, 0.132, -0.187] },
] as const;

function canvas(width: number, height: number) {
  const surface = document.createElement('canvas');
  surface.width = width;
  surface.height = height;
  const context = surface.getContext('2d');
  if (!context) throw new Error('Canvas 2D unavailable');
  return { surface, context };
}

function microSurface() {
  const { surface, context } = canvas(256, 256);
  const pixels = context.createImageData(256, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const level = 134 + Math.round(10 * Math.sin(y * 3.11) + 12 * Math.sin(y * 1.04) +
        10 * Math.sin(y * 9.711 + x * 2.31) + 6 * Math.sin(x * 0.11 + y * 1.8));
      const index = (y * 256 + x) * 4;
      pixels.data.set([level, level, level, 255], index);
    }
  }
  context.putImageData(pixels, 0, 0);
  const texture = new THREE.CanvasTexture(surface);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

export function radialTexture() {
  const { surface, context } = canvas(128, 128);
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, '#ffffffff');
  gradient.addColorStop(0.12, '#ffffffd9');
  gradient.addColorStop(0.25, '#ffffff79');
  gradient.addColorStop(0.53, '#ffffff16');
  gradient.addColorStop(1, '#ffffff00');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(surface);
}

function panelTexture(name: string, color: string, index: number) {
  const { surface, context } = canvas(768, 256);
  context.fillStyle = '#141b1d';
  context.fillRect(0, 0, 768, 256);
  context.strokeStyle = '#ffdbae24';
  context.lineWidth = 3;
  context.strokeRect(2, 2, 764, 252);
  context.fillStyle = color;
  context.fillRect(35, 38, 13, 178);
  context.font = 'bold 86px sans-serif';
  context.fillText(name, 74, 128);
  context.font = 'bold 25px monospace';
  context.fillStyle = '#dce3dc';
  context.fillText(index ? 'PHASE ARRAY / ZT' : 'PULSE ARRAY / ZT', 82, 174);
  context.fillStyle = '#95a9a3';
  context.font = '19px monospace';
  context.fillText('ZEROTOUCH  |  OPTICAL SYSTEMS', 82, 210);
  for (let n = 0; n < 28; n++) {
    context.fillStyle = n % 3 === 0 ? color : '#95a9a3';
    context.fillRect(530 + n * 7, 200 - (n % 4) * 2, n % 3 === 0 ? 4 : 2, 19);
  }
  const texture = new THREE.CanvasTexture(surface);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

class Body {
  private readonly batches = new Map<THREE.Material, THREE.BufferGeometry[]>();

  add(geometry: THREE.BufferGeometry, material: THREE.Material, xyz: XYZ, rotation: XYZ = [0, 0, 0]) {
    const euler = new THREE.Euler(...rotation);
    geometry.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(euler));
    geometry.translate(...xyz);
    const batch = this.batches.get(material) ?? [];
    batch.push(geometry.index ? geometry.toNonIndexed() : geometry);
    if (geometry.index) geometry.dispose();
    this.batches.set(material, batch);
  }

  box(size: XYZ, xyz: XYZ, material: THREE.Material, rotation?: XYZ) {
    this.add(new THREE.BoxGeometry(...size), material, xyz, rotation);
  }

  profile(outline: readonly Point[], width: number, bevel: number, material: THREE.Material, center = 0) {
    const shape = new THREE.Shape();
    outline.forEach(([z, y], index) => index ? shape.lineTo(-z, y) : shape.moveTo(-z, y));
    shape.closePath();
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: width,
      bevelSize: bevel,
      bevelThickness: bevel,
      bevelSegments: 2,
      steps: 1,
    });
    const uv = geometry.getAttribute('uv');
    for (let index = 0; index < uv.count; index++) {
      uv.setXY(index, uv.getX(index) * 3.5, uv.getY(index) * 3.5);
    }
    this.add(geometry, material, [center - width / 2, 0, 0], [0, Math.PI / 2, 0]);
  }

  ring(radius: number, tube: number, xyz: XYZ, material: THREE.Material, rotation?: XYZ) {
    this.add(new THREE.TorusGeometry(radius, tube, 8, 36), material, xyz, rotation);
  }

  drum(radius: number, depth: number, xyz: XYZ, material: THREE.Material, rotation: XYZ = [Math.PI / 2, 0, 0]) {
    this.add(new THREE.CylinderGeometry(radius, radius, depth, 20), material, xyz, rotation);
  }

  finish(parent: THREE.Group) {
    for (const [material, parts] of this.batches) {
      const combined = mergeGeometries(parts);
      if (combined) parent.add(new THREE.Mesh(combined, material));
      parts.forEach(part => part.dispose());
    }
  }
}

interface DeviceModel {
  group: THREE.Group;
  cell: THREE.Group;
  cellHome: THREE.Vector3;
  signal: THREE.MeshStandardMaterial;
  chargeBars: THREE.Mesh[];
}

export function buildEmitter(index: 0 | 1): DeviceModel {
  const group = new THREE.Group();
  const body = new Body();
  const isArc = index === 0;
  const { name, color, aperture, optic } = EMITTERS[index];
  const micro = microSurface();
  const alloy = new THREE.MeshStandardMaterial({
    color: isArc ? 0x98978d : 0x627876, metalness: 0.62, roughness: 0.37,
    roughnessMap: micro, bumpMap: micro, bumpScale: 0.0017,
  });
  const oxide = new THREE.MeshStandardMaterial({
    color: isArc ? 0x263133 : 0x162f36, roughness: 0.52, metalness: 0.4,
    roughnessMap: micro, bumpMap: micro, bumpScale: 0.0015,
  });
  const polymer = new THREE.MeshStandardMaterial({
    color: 0x1a2223, roughness: 0.75, metalness: 0.12, bumpMap: micro, bumpScale: 0.0012,
  });
  const polished = new THREE.MeshStandardMaterial({
    color: 0xc5c4b2, roughness: 0.32, metalness: 0.72,
  });
  const accent = new THREE.MeshStandardMaterial({
    color: isArc ? 0xc06f24 : 0x518b83, roughness: 0.42, metalness: 0.16,
    bumpMap: micro, bumpScale: 0.0015,
  });
  const signal = new THREE.MeshStandardMaterial({
    color, emissive: color, emissiveIntensity: 0.8, roughness: 0.27, metalness: 0.16,
  });
  const dark = new THREE.MeshStandardMaterial({ color: 0x101716, roughness: 0.7, metalness: 0.05 });
  const alignX: XYZ = [0, 0, Math.PI / 2];
  const faceX: XYZ = [0, -Math.PI / 2, 0];

  // Common palm housing and molded ridges. The forward optical modules are unique.
  body.profile([
    [0.127, 0.019], [0.082, 0.035], [-0.005, 0.006], [-0.035, -0.048],
    [0.012, -0.090], [0.035, -0.199], [0.094, -0.208], [0.113, -0.167],
    [0.105, -0.097], [0.133, -0.024],
  ], 0.064, 0.014, polymer);
  for (let ridge = 0; ridge < 7; ridge++) {
    const y = -0.095 - ridge * 0.012;
    const z = 0.115 + ridge * -0.0035;
    body.box([0.075, 0.0045, 0.019], [0, y, z], dark, [0.28, 0, 0]);
  }
  body.profile([[0.172, 0.058], [0.164, -0.020], [0.122, -0.049],
    [-0.073, -0.067], [-0.305, -0.058], [-0.395, -0.011], [-0.402, 0.067],
    [-0.279, 0.095], [-0.134, 0.087], [-0.065, 0.064]], isArc ? 0.112 : 0.147, 0.013, oxide);
  body.profile([[-0.167, -0.054], [-0.184, -0.085], [-0.255, -0.100],
    [-0.287, -0.087], [-0.314, -0.046]], isArc ? 0.107 : 0.126, 0.008, polymer);
  for (let ridge = 0; ridge < 4; ridge++) {
    body.box([0.099, 0.004, 0.008], [0, -0.09 + ridge * 0.003, -0.26 - ridge * 0.01], alloy);
  }

  if (isArc) {
    body.profile([[0.162, 0.061], [0.105, 0.083], [0.018, 0.068], [-0.113, 0.072],
      [-0.249, 0.107], [-0.319, 0.091], [-0.333, 0.058], [-0.160, 0.039],
      [0.055, 0.041], [0.148, 0.026]], 0.114, 0.005, alloy);
    for (const sign of [-1, 1]) {
      body.profile([[0.126, 0.032], [0.082, 0.055], [-0.061, 0.043], [-0.152, 0.064],
        [-0.180, 0.039], [-0.143, -0.033], [0.036, -0.039], [0.127, -0.015]],
      0.013, 0.004, alloy, sign * 0.065);
      body.profile([[-0.171, -0.016], [-0.213, 0.058], [-0.333, 0.077],
        [-0.372, 0.055], [-0.379, 0.010], [-0.306, -0.028]], 0.010, 0.006, accent, sign * 0.062);
      for (let vent = 0; vent < 6; vent++) {
        const z = -0.224 - vent * 0.020;
        body.box([0.010, 0.029, 0.005], [sign * 0.0705, 0.019 + vent * 0.001, z], oxide, [0.42, 0, 0]);
      }
      body.box([0.004, 0.004, 0.088], [sign * 0.071, 0.052, -0.292], signal);
    }
    body.drum(0.061, 0.055, [0, 0.035, -0.400], alloy);
    body.drum(0.053, 0.044, [0, 0.04, -0.432], oxide);
    body.drum(0.041, 0.006, [0, 0.04, -0.453], dark);
    body.ring(0.038, 0.0039, [0, 0.04, -0.458], signal);
    body.ring(0.058, 0.006, [0, 0.039, -0.434], polished);
    for (let n = 0; n < 8; n++) {
      const angle = n * Math.PI / 4;
      const x = Math.cos(angle) * 0.054;
      const y = Math.sin(angle) * 0.054 + 0.04;
      body.box([0.012, 0.016, 0.041], [x, y, -0.411], dark, [0, 0, angle - Math.PI / 2]);
    }
  } else {
    for (const sign of [-1, 1]) {
      body.profile([[0.149, 0.028], [0.079, 0.091], [-0.081, 0.089], [-0.157, 0.040],
        [-0.336, 0.062], [-0.394, 0.036], [-0.404, -0.014], [-0.300, -0.051],
        [-0.057, -0.039], [0.137, -0.017]], 0.021, 0.008, alloy, sign * 0.080);
      body.profile([[0.152, 0.016], [0.095, 0.054], [0.014, 0.052], [-0.049, 0.019],
        [-0.032, -0.022], [0.122, -0.028]], 0.013, 0.005, accent, sign * 0.093);
      body.box([0.020, 0.024, 0.178], [sign * 0.068, 0.067, -0.234], polymer);
      body.box([0.007, 0.004, 0.168], [sign * 0.067, 0.081, -0.234], signal);
      for (let n = 0; n < 7; n++) {
        const z = -0.175 - n * 0.023;
        body.box([0.011, 0.028, 0.004], [sign * 0.094, 0.011, z], dark, [0.47, 0, 0]);
      }
      body.drum(0.035, 0.068, [sign * 0.057, 0.023, -0.400], oxide);
      body.ring(0.029, 0.0045, [sign * 0.057, 0.023, -0.433], polished);
      body.ring(0.018, 0.0031, [sign * 0.057, 0.023, -0.437], signal);
    }
    body.box([0.054, 0.033, 0.035], [0, 0.027, -0.417], dark);
    body.ring(0.012, 0.003, [...aperture], signal);
    body.profile([[-0.299, 0.079], [-0.341, 0.097], [-0.391, 0.078],
      [-0.376, 0.049], [-0.295, 0.051]], 0.103, 0.005, oxide);
  }

  const railY = isArc ? 0.082 : 0.096;
  for (let notch = 0; notch < 11; notch++) {
    body.box([isArc ? 0.063 : 0.077, 0.006, 0.012], [0, railY, 0.082 - notch * 0.022], oxide);
  }
  const [ox, oy, oz] = optic;
  body.box([0.066, 0.013, 0.092], [ox, oy - 0.036, oz], dark);
  body.ring(isArc ? 0.030 : 0.033, 0.008, [ox, oy, oz], oxide);
  body.ring(isArc ? 0.026 : 0.030, 0.0025, [ox, oy, oz + 0.003], polished);
  body.box([0.0055, 0.0055, 0.008], [ox, oy + 0.025, oz + 0.007], signal);
  for (const sign of [-1, 1]) {
    const x = sign * (isArc ? 0.0735 : 0.099);
    for (const z of [0.098, -0.128, -0.344]) {
      body.drum(0.009, 0.006, [x, -0.009, z], polymer, alignX);
      body.drum(0.006, 0.007, [x + sign * 0.004, -0.009, z], polished, alignX);
      body.box([0.004, 0.0025, 0.009], [x + sign * 0.008, -0.009, z], dark, [0.25, 0, 0]);
    }
  }

  const label = panelTexture(name, isArc ? '#ffb46a' : '#a4ddd2', index);
  const panel = new THREE.MeshStandardMaterial({ map: label, roughness: 0.6, metalness: 0.19 });
  body.add(new THREE.PlaneGeometry(isArc ? 0.192 : 0.102, isArc ? 0.055 : 0.029), panel,
    [isArc ? -0.077 : -0.104, isArc ? 0.009 : 0.016, isArc ? -0.008 : -0.12], faceX);
  const readout = new THREE.MeshStandardMaterial({ color: 0x172323, roughness: 0.28, metalness: 0.28 });
  body.box([0.089, 0.051, 0.012], [0, 0.025, 0.180], alloy);
  body.box([0.073, 0.042, 0.009], [0, 0.026, 0.187], dark);
  body.box([0.059, 0.031, 0.007], [0, 0.026, 0.193], readout);
  const chargeBars = Array.from({ length: 5 }, (_, bar) => {
    const light = new THREE.Mesh(new THREE.BoxGeometry(0.0046, 0.013 + bar * 0.002, 0.002), signal);
    light.position.set(-0.018 + bar * 0.009, 0.024, 0.197);
    group.add(light);
    return light;
  });
  for (const x of [-0.050, 0.050]) {
    body.drum(0.006, 0.007, [x, 0.028, 0.181], dark);
    body.drum(0.0035, 0.008, [x, 0.028, 0.184], polished);
  }
  body.finish(group);

  const cell = new THREE.Group();
  const cellBody = new Body();
  cellBody.box([0.085, 0.052, 0.106], [0, 0, 0], alloy);
  cellBody.box([0.081, 0.052, 0.012], [0, 0, 0.05], polymer);
  cellBody.box([0.081, 0.052, 0.012], [0, 0, -0.05], polymer);
  for (const x of [-0.044, 0.044]) {
    cellBody.box([0.004, 0.033, 0.080], [x, 0, 0], accent);
    cellBody.box([0.006, 0.007, 0.058], [x, 0, 0], signal);
  }
  cellBody.finish(cell);
  const cellHome = new THREE.Vector3(0, -0.068, -0.113);
  cell.position.copy(cellHome);
  group.add(cell);

  return { group, cell, cellHome, signal, chargeBars };
}
