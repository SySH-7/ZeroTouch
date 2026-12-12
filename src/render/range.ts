import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

const artUrl = (name: string) => `${import.meta.env.BASE_URL}art/range/${name}`;
const halfTurn = Math.PI / 2;
type Vec3 = [number, number, number];

class StaticArchitecture {
  private readonly batches = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private readonly matrix = new THREE.Matrix4();
  private readonly rotation = new THREE.Euler();
  private readonly position = new THREE.Vector3();

  constructor(private readonly group: THREE.Group) {}

  private add(geometry: THREE.BufferGeometry, material: THREE.Material, at: Vec3, angles: Vec3) {
    this.rotation.set(...angles);
    this.position.set(...at);
    this.matrix.makeRotationFromEuler(this.rotation).setPosition(this.position);
    geometry.applyMatrix4(this.matrix);
    const batch = this.batches.get(material) ?? [];
    batch.push(geometry);
    this.batches.set(material, batch);
  }

  box(material: THREE.Material, at: Vec3, size: Vec3, angles: Vec3 = [0, 0, 0]) {
    // Each box face gets a UV scale proportional to its local size.
    const geometry = new THREE.BoxGeometry(...size);
    const uv = geometry.getAttribute('uv');
    const [w, h, d] = size;
    const faceSizes = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let i = 0; i < uv.count; i++) {
      const [u, v] = faceSizes[Math.floor(i / 4)]!;
      uv.setXY(i, uv.getX(i) * u / 2.4, uv.getY(i) * v / 2.4);
    }
    this.add(geometry, material, at, angles);
  }

  plane(material: THREE.Material, at: Vec3, w: number, h: number, angles: Vec3, repeat = 1) {
    const geometry = new THREE.PlaneGeometry(w, h);
    const uv = geometry.getAttribute('uv');
    if (repeat !== 1) {
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, uv.getX(i) * w / repeat, uv.getY(i) * h / repeat);
      }
    }
    this.add(geometry, material, at, angles);
  }

  pipe(material: THREE.Material, at: Vec3, radius: number, length: number, angles: Vec3, radialSegments = 10) {
    this.add(new THREE.CylinderGeometry(radius, radius, length, radialSegments), material, at, angles);
  }

  finish() {
    for (const [material, geometries] of this.batches) {
      const geometry = mergeGeometries(geometries)!;
      geometries.forEach((part) => part.dispose());
      const mesh = new THREE.Mesh(geometry, material);
      mesh.receiveShadow = material instanceof THREE.MeshStandardMaterial;
      this.group.add(mesh);
    }
    this.batches.clear();
  }
}

function standard(color: number, roughness: number, metalness = 0) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function signage(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  draw(ctx);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return new THREE.MeshStandardMaterial({
    map: texture, transparent: true, roughness: 0.73, depthWrite: false, polygonOffset: true,
    polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
}

function markings() {
  const type = (ctx: CanvasRenderingContext2D, font: string, color: string, value: string, x: number, y: number) => {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.fillText(value, x, y);
  };

  const entry = signage(1024, 248, (ctx) => {
    ctx.fillStyle = '#242923';
    ctx.fillRect(0, 0, 1024, 248);
    ctx.fillStyle = '#afa08a';
    ctx.fillRect(18, 18, 988, 3);
    ctx.fillRect(18, 227, 988, 2);
    ctx.fillStyle = '#be9861';
    ctx.fillRect(24, 48, 218, 152);
    type(ctx, 'bold 94px sans-serif', '#242923', 'B01', 40, 155);
    type(ctx, 'bold 68px sans-serif', '#dad2bb', 'TEST HALL', 285, 134);
    type(ctx, '23px monospace', '#b2ac9b', 'ZEROTOUCH   /   OPTICAL TRAINING SYSTEM', 289, 185);
  });

  const shutter = signage(896, 256, (ctx) => {
    type(ctx, 'bold 150px sans-serif', '#ccc7b2', '01', 0, 161);
    ctx.fillStyle = '#c18a48';
    ctx.fillRect(219, 30, 4, 154);
    type(ctx, 'bold 64px sans-serif', '#d0c8ae', 'OPTICAL BAY', 254, 112);
    type(ctx, '30px monospace', '#bab4a3', 'DIGITAL TARGET ARRAY', 258, 167);
  });

  const column = signage(256, 320, (ctx) => {
    ctx.fillStyle = '#a97437';
    ctx.fillRect(5, 5, 246, 310);
    ctx.strokeStyle = '#333027';
    ctx.lineWidth = 3;
    ctx.strokeRect(12, 12, 231, 295);
    type(ctx, '26px monospace', '#383026', 'ACCESS', 35, 45);
    type(ctx, 'bold 89px sans-serif', '#2b2a20', 'B1', 32, 155);
    type(ctx, '21px monospace', '#382c21', 'LANE CLEAR', 20, 204);
    ctx.save();
    ctx.beginPath();
    ctx.rect(16, 244, 224, 48);
    ctx.clip();
    ctx.rotate(-0.63);
    ctx.fillStyle = '#42352a';
    for (let x = -210; x < 155; x += 32) ctx.fillRect(x, 180, 14, 300);
    ctx.restore();
  });

  const line = signage(128, 64, (ctx) => {
    ctx.fillStyle = '#ae884e';
    ctx.fillRect(0, 9, 128, 46);
    ctx.fillStyle = '#5c573d88';
    for (let i = 0; i < 340; i++) {
      ctx.fillRect((i * 71) % 128, (i * 13) % 64, 1 + i % 5, 1);
    }
  });

  const distances = [5, 10, 15, 20].map((value) => signage(256, 128, (ctx) => {
    type(ctx, 'bold 96px monospace', '#a9a68f', `${value}m`, 18, 106);
  }));

  return { entry, shutter, column, line, distances };
}

function contactShadow(group: THREE.Group) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(32, 32, 3, 32, 32, 32);
  gradient.addColorStop(0, '#0c0d0be0');
  gradient.addColorStop(0.56, '#0d100d99');
  gradient.addColorStop(1, '#0d100d00');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, opacity: 0.75 });
  const geometry = new THREE.PlaneGeometry();

  return (x: number, z: number, w: number, l: number) => {
    const shadow = new THREE.Mesh(geometry, material);
    shadow.position.set(x, 0.009, z);
    shadow.rotation.x = -halfTurn;
    shadow.scale.set(w, l, 1);
    group.add(shadow);
  };
}

function placeLight(group: THREE.Group, color: number, intensity: number, at: Vec3, aim: Vec3, length: number, angle: number, penumbra: number) {
  const light = new THREE.SpotLight(color, intensity, length, angle, penumbra);
  light.position.set(...at);
  light.target.position.set(...aim);
  group.add(light, light.target);
  return light;
}

function fixtureGlare(positions: Vec3[], tones: number[]) {
  const colors = tones.flatMap((tone) => new THREE.Color(tone).toArray());
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions.flat(), 3));
  geometry.setAttribute('tint', new THREE.Float32BufferAttribute(colors, 3));
  const material = new THREE.ShaderMaterial({
    vertexShader: `
      attribute vec3 tint;
      varying vec3 color;
      void main() {
        color = tint;
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = clamp(560.0 / -view.z, 8.0, 180.0);
      }
    `,
    fragmentShader: `
      varying vec3 color;
      void main() {
        vec2 uv = (gl_PointCoord - 0.5) * vec2(0.82, 1.12);
        float r = length(uv);
        float strength = exp(-37.0 * r * r) * (1.0 - smoothstep(0.25, 0.41, r));
        gl_FragColor = vec4(color, strength * 0.265);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  return new THREE.Points(geometry, material);
}

export function buildRange() {
  const group = new THREE.Group();
  group.name = 'B01 optical test hall';

  const textures = new THREE.TextureLoader();
  async function applySurface(name: string, materials: THREE.MeshStandardMaterial[]) {
    const [base, normal, arm] = await Promise.all([
      textures.loadAsync(artUrl(`${name}-base.webp`)),
      textures.loadAsync(artUrl(`${name}-normal.jpg`)),
      textures.loadAsync(artUrl(`${name}-arm.jpg`)),
    ]);
    base.colorSpace = THREE.SRGBColorSpace;
    for (const texture of [base, normal, arm]) {
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      texture.anisotropy = 4;
    }
    for (const material of materials) {
      material.map = base;
      material.normalMap = normal;
      material.roughnessMap = arm;
      material.metalnessMap = arm;
      material.aoMap = arm;
      material.needsUpdate = true;
    }
  }

  const floor = standard(0x989991, 0.47);
  floor.normalScale.set(0.54, 0.54);
  const wall = standard(0x999887, 0.96);
  wall.normalScale.set(0.68, 0.68);
  const ceiling = standard(0x727a72, 0.96);
  const pier = standard(0x7f8175, 0.92);
  const apron = standard(0x767e70, 1);
  const shutter = standard(0x7f8981, 0.82, 0.72);
  shutter.normalScale.set(0.7, 0.7);
  const sideMetal = standard(0x737c75, 0.9, 0.48);
  const heat = standard(0x6b5141, 0.6, 0.72);
  const frame = standard(0x29312d, 0.65, 0.49);
  const slot = standard(0x161a17, 0.96, 0.16);
  const brightMetal = standard(0x848a7d, 0.49, 0.68);
  const track = standard(0x5d5e51, 0.72, 0.58);
  const safety = standard(0xa37542, 0.77, 0.09);
  const diffuser = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.9, 2.65, 2.19) });
  const amber = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 0.48, 0.12) });
  const standby = new THREE.MeshBasicMaterial({ color: 0x8da896 });
  const signs = markings();
  const a = new StaticArchitecture(group);
  const flarePositions: Vec3[] = [];
  const flareTones: number[] = [];

  // Original architectural shell spans the launch platform, optical bay, and two service walks.
  a.plane(floor, [0, 0, -10], 12.7, 30.8, [-halfTurn, 0, 0], 3.6);
  a.plane(ceiling, [0, 5.42, -10], 12.7, 30.8, [halfTurn, 0, 0], 3.3);
  a.plane(wall, [0, 2.71, -25.18], 12.7, 5.42, [0, 0, 0], 3.9);
  a.plane(wall, [0, 2.71, 5.19], 12.7, 5.42, [0, Math.PI, 0], 3.9);
  for (const side of [-1, 1]) {
    const turn: Vec3 = [0, -side * halfTurn, 0];
    a.plane(wall, [side * 6.28, 2.71, -10], 30.8, 5.42, turn, 4.0);
    a.plane(apron, [side * 6.26, 0.54, -10], 30.8, 1.08, turn, 3.1);
    a.box(frame, [side * 6.19, 1.06, -10], [0.14, 0.065, 30.1]);
    a.box(slot, [side * 6.17, 0.09, -10], [0.22, 0.18, 30.2]);
    a.box(apron, [side * 5.62, 0.03, -10], [1.3, 0.06, 30.15]);
    a.box(slot, [side * 4.91, 0.004, -10], [0.19, 0.008, 29.6]);
    a.box(track, [side * 4.8, 0.019, -10], [0.032, 0.022, 29.6]);
    a.box(track, [side * 5.02, 0.019, -10], [0.032, 0.022, 29.6]);
    a.box(frame, [side * 3.01, 5.13, -10], [0.17, 0.3, 30.35]);
    a.box(frame, [side * 3.01, 4.94, -10], [0.28, 0.085, 30.35]);
    a.pipe(heat, [side * 5.57, 4.57, -10], 0.103, 30.2, [halfTurn, 0, 0]);
    a.pipe(brightMetal, [side * 5.73, 4.35, -10], 0.052, 30.2, [halfTurn, 0, 0]);
    a.pipe(frame, [side * 5.88, 4.24, -10], 0.043, 30.2, [halfTurn, 0, 0]);
    a.box(slot, [side * 0.48, 5.19, -11], [0.08, 0.095, 27.8]);

    for (let z = 3.6; z >= -24; z -= 1.0) {
      a.box(frame, [side * 4.91, 0.026, z], [0.182, 0.025, 0.065]);
      a.box(slot, [side * 5.67, 0.064, z], [1.06, 0.009, 0.009]);
    }

    for (const z of [-1.1, -6.75, -12.4, -18.05, -23.7]) {
      a.box(pier, [side * 5.97, 2.55, z], [0.63, 5.1, 0.56]);
      a.box(frame, [side * 5.61, 2.53, z], [0.105, 5.06, 0.23]);
      a.box(frame, [side * 5.67, 4.64, z], [0.72, 0.14, 0.23]);
      a.box(slot, [side * 5.92, 0.32, z], [0.72, 0.64, 0.63]);
      a.box(safety, [side * 5.53, 0.32, z], [0.031, 0.64, 0.65]);
      a.pipe(brightMetal, [side * 5.57, 4.57, z], 0.132, 0.14, [halfTurn, 0, 0]);
      a.pipe(track, [side * 5.73, 4.35, z], 0.079, 0.14, [halfTurn, 0, 0]);
    }

    for (const z of [-3.9, -9.55, -15.2, -20.85]) {
      a.box(slot, [side * 6.23, 2.22, z], [0.14, 2.03, 4.94]);
      a.plane(sideMetal, [side * 6.145, 2.22, z], 4.74, 1.85, turn, 1.44);
      a.box(track, [side * 6.11, 1.29, z], [0.075, 0.085, 4.87]);
      a.box(frame, [side * 6.10, 3.16, z], [0.075, 0.09, 4.89]);
      a.box(slot, [side * 6.06, 3.81, z - 0.5], [0.21, 0.17, 1.08]);
      a.box(amber, [side * 5.94, 3.80, z - 0.5], [0.012, 0.044, 0.88]);
      flarePositions.push([side * 5.9, 3.79, z - 0.28]);
      flareTones.push(0xf7a55e);
    }

    for (const z of [0, -6.2, -12.4, -18.6]) {
      a.box(frame, [side * 2.97, 4.83, z], [0.29, 0.16, 3.0]);
      a.box(diffuser, [side * 2.97, 4.744, z], [0.13, 0.03, 2.77]);
      flarePositions.push([side * 2.97, 4.72, z + 0.22]);
      flareTones.push(0xffead2);
    }

    // A narrow wear-patterned lane marking carries the perspective without becoming a light strip.
    a.plane(signs.line, [side * 3.82, 0.008, -10.1], 0.055, 26.0, [-halfTurn, 0, Math.PI], 2.3);
    for (let index = 0; index < signs.distances.length; index++) {
      const z = -4.4 - index * 4.85;
      a.plane(signs.distances[index]!, [side * 4.35, 0.012, z - 0.29], 0.57, 0.28, [-halfTurn, 0, 0]);
      a.box(safety, [side * 3.79, 0.009, z], [0.36, 0.009, 0.041]);
    }
  }

  // Receding steel portals and ceiling service trays.
  for (const z of [-1.1, -6.75, -12.4, -18.05, -23.7]) {
    a.box(frame, [0, 5.10, z], [12.12, 0.33, 0.38]);
    a.box(track, [0, 4.91, z], [12.12, 0.065, 0.58]);
    a.box(frame, [0, 5.32, z], [12.12, 0.085, 0.58]);
    for (const x of [-5.14, -3.39, 3.39, 5.14]) {
      a.pipe(brightMetal, [x, 4.864, z + 0.16], 0.043, 0.042, [0, 0, 0], 6);
    }
  }
  for (const z of [-2.2, -4.7, -7.3, -9.95, -12.55, -15.1, -17.7, -20.37, -23.15]) {
    a.box(frame, [0, 5.18, z], [0.94, 0.095, 0.11]);
  }
  for (const z of [0.7, -4.4, -10.7, -17.25, -23.5]) {
    a.box(track, [0, 0.002, z], [9.35, 0.008, 0.016]);
  }

  // The mural is lit and stamped onto the building rather than painted into the HUD.
  a.box(frame, [0, 4.47, -6.74], [3.76, 0.9, 0.14]);
  a.plane(signs.entry, [0, 4.47, -6.66], 3.55, 0.86, [0, 0, 0]);
  a.box(amber, [0, 4.02, -6.65], [3.57, 0.035, 0.038]);
  a.box(slot, [0, 2.18, -24.76], [8.34, 4.46, 0.6]);
  a.plane(shutter, [0, 2.11, -24.445], 7.91, 4.12, [0, 0, 0], 2.02);
  a.plane(signs.shutter, [0.14, 3.14, -24.433], 4.65, 1.32, [0, 0, 0]);
  a.box(safety, [0, 0.28, -24.38], [8.02, 0.045, 0.14]);
  a.box(frame, [0, 4.4, -24.4], [8.26, 0.16, 0.19]);
  a.box(slot, [0, 4.65, -24.17], [3.38, 0.22, 0.27]);
  a.box(diffuser, [0, 4.53, -24.17], [3.13, 0.028, 0.14]);
  flarePositions.push([0, 4.51, -24.09]);
  flareTones.push(0xffe2b5);
  for (const side of [-1, 1]) {
    const x = side * 4.88;
    a.box(slot, [x, 1.68, -24.71], [1.39, 3.35, 0.74]);
    a.box(frame, [x, 1.64, -24.302], [1.12, 3.07, 0.07]);
    a.box(track, [x, 2.34, -24.246], [0.9, 0.055, 0.068]);
    a.box(safety, [x - 0.24, 1.16, -24.2], [0.08, 0.28, 0.085]);
    a.box(standby, [x + 0.65, 2.40, -24.295], [0.09, 0.16, 0.02]);
    a.box(amber, [side * 4.05, 3.06, -24.328], [0.09, 1.15, 0.065]);
    a.box(safety, [side * 4.73, 1.77, -1.11], [0.10, 3.54, 0.10]);
    a.box(frame, [side * 4.85, 2.56, -1.23], [0.18, 5.12, 0.16]);
    a.plane(signs.column, [side * 5.65, 2.43, -0.811], 0.3, 0.375, [0, 0, 0]);
  }
  for (const x of [-2.15, -1.43, -0.72, 0.72, 1.43, 2.15]) {
    a.box(standby, [x, 2.17, -24.387], [0.07, 0.035, 0.017]);
  }
  a.finish();
  group.add(fixtureGlare(flarePositions, flareTones));

  const ambient = new THREE.HemisphereLight(0xa8bbc7, 0x51463e, 0.87);
  group.add(ambient);
  const key = placeLight(group, 0xffe3b9, 133, [1.9, 4.75, 0.5], [0.9, 0, -5], 16, 0.79, 0.65);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.normalBias = 0.023;
  key.shadow.bias = -0.00035;
  placeLight(group, 0xd9e9e6, 168, [-2.5, 4.72, -10.4], [0, 0.1, -11.4], 17, 0.89, 0.68);
  placeLight(group, 0xffba75, 177, [2.96, 4.5, -9.35], [4.55, 0, -9.5], 13, 0.8, 0.7);
  placeLight(group, 0xffd7a0, 187, [2.6, 4.65, -19.1], [0, 1, -22.6], 14, 0.91, 0.72);
  placeLight(group, 0xe3eee2, 76, [0.15, 4.52, -23.85], [0, 1, -24.65], 9, 0.86, 0.72);

  const loader = new GLTFLoader();
  const shadow = contactShadow(group);
  async function prop(name: string, positions: { at: Vec3; yaw: number; size: number; shadowSize?: [number, number] }[]) {
    const { scene } = await loader.loadAsync(artUrl(`${name}.glb`));
    scene.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.castShadow = true;
        object.receiveShadow = true;
      }
    });
    scene.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(scene);
    const extent = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    scene.position.sub(center.setY(bounds.min.y));
    for (const { at, yaw, size, shadowSize } of positions) {
      const model = new THREE.Group();
      model.add(scene.clone(true));
      model.position.set(...at);
      model.rotation.y = yaw;
      model.scale.setScalar(size / Math.max(extent.x, extent.y, extent.z));
      group.add(model);
      if (shadowSize) shadow(at[0], at[2], ...shadowSize);
    }
  }

  const assets = [
    applySurface('floor', [floor]),
    applySurface('wall', [wall, pier, ceiling, apron]),
    applySurface('iron', [shutter, sideMetal]),
    prop('cart', [{ at: [5.42, 0.068, -3.7], yaw: -0.21, size: 1.58, shadowSize: [1.9, 1.35] }]),
    prop('power-box', [
      { at: [-6.05, 1.24, -3.06], yaw: halfTurn, size: 1.36 },
      { at: [6.04, 1.38, -13.61], yaw: -halfTurn, size: 1.24 },
    ]),
    prop('barrier', [
      { at: [-4.17, 0.002, -7.0], yaw: halfTurn - 0.18, size: 2.15, shadowSize: [1.5, 2.69] },
      { at: [4.17, 0.002, -13.5], yaw: -halfTurn + 0.18, size: 2.15, shadowSize: [1.5, 2.69] },
    ]),
  ];

  const ready = Promise.allSettled(assets).then((results) => {
    for (const result of results) {
      if (result.status === 'rejected') console.warn('Range asset did not load', result.reason);
    }
  });
  const environment = new HDRLoader().loadAsync(artUrl('warehouse.hdr')).then((texture) => {
    texture.mapping = THREE.EquirectangularReflectionMapping;
    return texture;
  }).catch((error: unknown) => {
    console.warn('Range IBL did not load', error);
    return null;
  });

  return { group, ready, environment };
}
