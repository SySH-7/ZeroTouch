import * as THREE from 'three';
import type { Quality } from '../settings';
import type { Target, ViewMode } from '../game';
import { PulseEmitter } from './emitter';
import { buildRange } from './range';

type TargetVisual = { model: THREE.Group; bezel: THREE.Group; target: Target | undefined };
type Input = { x: number; y: number; ads: boolean; tracked: boolean };
const center = new THREE.Vector3(0, 1.78, 3.85);
const eye = new THREE.Vector2();
const ring = (inner: number, outer: number) => new THREE.RingGeometry(inner, outer, 48);
const menuTargets = [[-2.3,2.0,-13.0],[-0.3,3.65,-18.5],[0.7,1.65,-17.6],[2.45,2.4,-14.1],[4.65,3.65,-17.3]];

function targetVisual(): TargetVisual {
  const model = new THREE.Group();
  const bezel = new THREE.Group();
  const warm = new THREE.MeshStandardMaterial({ color: 0xefa750, emissive: 0xe6842c, emissiveIntensity: 1.22, roughness: 0.43, side: THREE.DoubleSide });
  const gold = new THREE.MeshBasicMaterial({ color: 0xffd893, side: THREE.DoubleSide });
  const panel = new THREE.MeshStandardMaterial({ color: 0x242b29, metalness: 0.63, roughness: 0.4 });
  const discs = [
    [new THREE.CircleGeometry(0.38, 64), panel, 0],
    [ring(0.423, 0.447), warm, -0.022],
    [ring(0.375, 0.388), warm, 0.025],
    [ring(0.263, 0.270), gold, 0.026],
    [ring(0.148, 0.155), warm, 0.029],
    [new THREE.CircleGeometry(0.066, 24), gold, 0.035],
  ] as const;
  discs.forEach(([geometry, material, z]) => {
    const face = new THREE.Mesh(geometry, material);
    face.position.z = z;
    model.add(face);
  });
  const segment = new THREE.RingGeometry(0.491, 0.523, 12, 1, 0.07, 0.56);
  for (let n = 0; n < 4; n++) {
    const edge = new THREE.Mesh(segment, warm);
    edge.rotation.z = Math.PI * n / 2;
    bezel.add(edge);
  }
  const back = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.36, 0.08, 48), panel);
  back.rotation.x = Math.PI / 2;
  back.position.z = -0.025;
  model.add(back, bezel);
  return { model, bezel, target: undefined };
}

export class RangeStage {
  readonly renderer: THREE.WebGLRenderer;
  readonly canvas: HTMLCanvasElement;
  readonly emitter = new PulseEmitter();
  readonly ready: Promise<unknown>;
  readonly #world = new THREE.Scene();
  readonly #rig = new THREE.Scene();
  readonly #camera = new THREE.PerspectiveCamera(62, 1, 0.055, 85);
  readonly #rigCamera = new THREE.PerspectiveCamera(62, 1, 0.035, 12);
  readonly #ray = new THREE.Raycaster();
  readonly #targetPlane = new THREE.Plane(new THREE.Vector3(0,0,1));
  readonly #targetPoint = new THREE.Vector3();
  readonly #contact = new THREE.Vector3();
  readonly #origin = new THREE.Vector3();
  readonly #traceVertices = new Float32Array(6);
  readonly #traceGeo = new THREE.BufferGeometry();
  readonly #traceMat = new THREE.LineBasicMaterial({ color: 0xffc672, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  readonly #impact = new THREE.Group();
  readonly #impactRing = new THREE.Mesh(ring(0.24, 0.29), new THREE.MeshBasicMaterial({ color: 0xffdc9d, opacity: 0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  readonly #sparkVertices = new Float32Array(24 * 6);
  readonly #sparkGeo = new THREE.BufferGeometry();
  readonly #sparkMat = new THREE.LineBasicMaterial({ color: 0xffd17b, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  readonly #sparks = Array.from({ length: 24 }, () => ({ x: 0, y: 0, z: 0 }));
  readonly #deck: TargetVisual[];
  readonly #observer: ResizeObserver;
  #displayOnly = true;
  #quality: Quality = 'balanced';
  #effectAge = 10;
  #ads = 0;

  constructor(host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.canvas = this.renderer.domElement;
    this.canvas.id = 'range-canvas';
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.autoClear = false;
    host.append(this.canvas);
    this.#world.background = new THREE.Color('#131b1b');
    this.#world.fog = new THREE.FogExp2('#131b1b', 0.020);

    const range = buildRange();
    this.#world.add(range.group);
    this.ready = Promise.all([
      range.ready,
      range.environment.then(texture => {
        if (texture) {
          this.#world.environment = this.#rig.environment = texture;
          this.#world.environmentIntensity = 0.58;
          this.#rig.environmentIntensity = 0.75;
        }
      }),
    ]);
    this.#deck = Array.from({ length: 5 }, targetVisual);
    this.#deck.forEach(({ model }) => this.#world.add(model));

    this.#traceGeo.setAttribute('position', new THREE.BufferAttribute(this.#traceVertices, 3).setUsage(THREE.DynamicDrawUsage));
    const trace = new THREE.Line(this.#traceGeo, this.#traceMat);
    trace.frustumCulled = false;
    this.#sparkGeo.setAttribute('position', new THREE.BufferAttribute(this.#sparkVertices, 3).setUsage(THREE.DynamicDrawUsage));
    const sparks = new THREE.LineSegments(this.#sparkGeo, this.#sparkMat);
    sparks.frustumCulled = false;
    this.#impact.add(this.#impactRing, sparks);
    this.#world.add(trace, this.#impact);

    this.#rig.add(this.#rigCamera);
    this.#rigCamera.add(this.emitter.object);
    this.#rig.add(new THREE.HemisphereLight(0xcad8dc, 0x442f1f, 1.7));
    this.#rigLight(0xffe0bb, 3.8, -1, 2, 0.6);
    this.#rigLight(0xa8d8e4, 1.55, 2, 0.4, -2);
    this.#rigLight(0xffae6f, 1.5, 0.5, 0.65, 2);
    this.#observer = new ResizeObserver(() => this.#resize());
    this.#observer.observe(host);
    this.setQuality('balanced');
  }

  #rigLight(color: number, intensity: number, x: number, y: number, z: number) {
    const light = new THREE.DirectionalLight(color, intensity);
    light.position.set(x,y,z);
    this.#rig.add(light);
  }

  setQuality(quality: Quality) {
    this.#quality = quality;
    this.renderer.shadowMap.enabled = quality !== 'performance';
    this.#resize();
  }

  #resize() {
    const { clientWidth: width, clientHeight: height } = this.canvas.parentElement!;
    if (!width || !height) return;
    const ratio = this.#quality === 'performance' ? 0.9 : this.#quality === 'high' ? 1.65 : 1.2;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, ratio));
    this.renderer.setSize(width, height, false);
    for (const camera of [this.#camera, this.#rigCamera]) {
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    }
  }

  update(dt: number, clock: number, time: number, menu: boolean, view: ViewMode, input: Input, targets: Target[]) {
    this.#displayOnly = menu;
    const preview = menu || !targets.length;
    this.emitter.object.visible = !preview;
    if (preview) {
      const sway = Math.sin(clock * 0.22) * 0.20;
      this.#camera.position.set(-2.65 + sway, 2.17, 4.65);
      this.#camera.lookAt(-6.3 + sway * 0.4, 2.32, -17);
      this.#ads = 0;
    } else {
      this.#camera.position.copy(center);
      this.#ads = THREE.MathUtils.damp(this.#ads, input.ads ? 1 : 0, 12, dt);
      if (view === 'immersive') {
        const yaw = (0.5 - input.x) * 1.33;
        const pitch = (0.5 - input.y) * 0.85 + 0.027;
        this.#camera.rotation.set(pitch, yaw, 0, 'YXZ');
      } else {
        this.#camera.lookAt(0, 2.43, -16);
      }
      this.emitter.update(dt, {
        aimX: view === 'arcade' ? (input.x - 0.5) * 2 : 0,
        aimY: view === 'arcade' ? (0.5 - input.y) * 2 : 0,
        ads: input.ads, tracked: input.tracked,
      });
    }

    const fov = preview ? (this.#camera.aspect < 0.95 ? 74 : 55) : this.#camera.aspect < 0.95 ? 70 : 61;
    this.#camera.fov = fov - (view === 'immersive' && !preview ? this.#ads * 13 : 0);
    this.#camera.updateProjectionMatrix();
    this.#camera.updateMatrixWorld();
    this.#rigCamera.fov = 59 - this.#ads * 2;
    this.#rigCamera.updateProjectionMatrix();
    this.#rigCamera.updateMatrixWorld();

    this.#deck.forEach((visual, i) => {
      const target = targets[i];
      visual.target = preview ? undefined : target;
      const phase = clock * 0.9 + i * 0.8;
      if (preview) {
        const [x,y,z] = menuTargets[i];
        visual.model.position.set(x,y + Math.sin(phase)*0.05,z);
        visual.model.visible = true;
        visual.model.scale.setScalar(1.07);
      } else if (target) {
        visual.model.position.set(target.x,target.y,target.z);
        visual.model.visible = time >= target.rearm;
        visual.model.scale.setScalar(THREE.MathUtils.smoothstep(time - target.rearm, 0, 0.24));
        if (target.rearm === 0) visual.model.scale.setScalar(1);
      }
      visual.bezel.rotation.z = clock * 0.18 + i * 0.45;
    });

    this.#effectAge += dt;
    this.#traceMat.opacity = preview ? 0 : Math.max(0, 1 - this.#effectAge / 0.115) * 0.72;
    const life = Math.max(0, 1 - this.#effectAge / 0.42);
    this.#impact.visible = !preview && life > 0 && this.#impactRing.visible;
    this.#impactRing.material.opacity = life * 0.83;
    this.#impactRing.scale.setScalar(0.8 + (1-life) * 3.6);
    this.#sparkMat.opacity = life;
    if (this.#impact.visible) {
      const t = this.#effectAge;
      this.#sparks.forEach(({x,y,z}, i) => {
        this.#sparkVertices.set([x*t, y*t-t*t*3,z*t,x*(t+0.025),y*(t+0.025)-t*t*3,z*(t+0.025)],i*6);
      });
      this.#sparkGeo.attributes.position.needsUpdate = true;
    }
  }

  render() {
    this.renderer.clear();
    this.renderer.render(this.#world, this.#camera);
    if (!this.#displayOnly) {
      this.renderer.clearDepth();
      this.renderer.render(this.#rig, this.#rigCamera);
    }
  }

  trace(x: number, y: number) {
    this.#ray.setFromCamera(eye.set(x * 2 - 1, 1 - y * 2), this.#camera);
    let hit: Target | undefined;
    let nearest = Infinity;
    this.#ray.ray.at(22, this.#contact);
    for (const { model, target } of this.#deck) {
      if (!target || !model.visible) continue;
      this.#targetPlane.constant = -model.position.z;
      const contact = this.#ray.ray.intersectPlane(this.#targetPlane, this.#targetPoint);
      if (!contact || contact.distanceToSquared(model.position) > (target.radius * model.scale.x) ** 2) continue;
      const distance = contact.distanceToSquared(this.#camera.position);
      if (distance >= nearest) continue;
      nearest = distance;
      hit = target;
      this.#contact.copy(contact);
    }
    return hit;
  }

  flash(hit: boolean, emitterIndex: number) {
    this.#effectAge = 0;
    this.#traceMat.color.set(emitterIndex === 0 ? 0xffc374 : 0xa9e8da);
    this.emitter.pulseOrigin.getWorldPosition(this.#origin);
    this.#origin.project(this.#rigCamera);
    this.#origin.z = -0.82;
    this.#origin.unproject(this.#camera);
    this.#traceVertices.set([...this.#origin.toArray(), ...this.#contact.toArray()]);
    this.#traceGeo.attributes.position.needsUpdate = true;
    this.#impact.position.copy(this.#contact);
    this.#impact.position.z += 0.12;
    this.#impactRing.visible = hit;
    this.#sparks.forEach((spark, i) => {
      const angle = i / this.#sparks.length * Math.PI * 2;
      const speed = 1.05 + Math.random() * 3.1;
      spark.x = Math.cos(angle) * speed;
      spark.y = Math.sin(angle) * speed;
      spark.z = Math.random() * 2;
    });
  }
}
