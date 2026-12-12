import * as THREE from 'three';
import { buildEmitter, EMITTERS, radialTexture } from './emitter-model';
import { GloveRig } from './glove-rig';

export { EMITTERS } from './emitter-model';

export interface EmitterInput {
  aimX: number;
  aimY: number;
  ads: boolean;
  tracked: boolean;
}

type Action = 'reload' | 'inspect' | 'switch';
const DURATION: Record<Action, number> = { reload: 1.12, inspect: 1.35, switch: 0.38 };
const CENTER: EmitterInput = { aimX: 0, aimY: 0, ads: false, tracked: true };

const ease = (a: number, b: number, value: number) => THREE.MathUtils.smoothstep(value, a, b);
const peak = (value: number, from: number, high: number, low: number, to: number) =>
  ease(from, high, value) * (1 - ease(low, to, value));

export class PulseEmitter {
  readonly object = new THREE.Group();
  readonly pulseOrigin = new THREE.Object3D();
  private readonly models = [buildEmitter(0), buildEmitter(1)];
  private readonly flashTexture = radialTexture();
  private readonly flash = new THREE.Sprite(new THREE.SpriteMaterial({
    map: this.flashTexture,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  }));
  private readonly halo = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.0031, 8, 30),
    new THREE.MeshBasicMaterial({
      transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
  private readonly glow = new THREE.PointLight(0xff9a47, 0, 0.78, 2);
  private gloveRig: GloveRig | null = null;
  private alive = true;
  private active: 0 | 1 = 0;
  private target: 0 | 1 = 0;
  private action: Action | null = null;
  private actionAge = 0;
  private elapsed = 0;
  private zoom = 0;
  private aimX = 0;
  private aimY = 0;
  private loss = 0;
  private pulseAge = 1;
  private charge = 1;

  constructor() {
    this.object.name = 'Camera-relative pulse emitter';
    this.models.forEach(model => this.object.add(model.group));
    this.pulseOrigin.add(this.flash, this.halo, this.glow);
    this.object.add(this.pulseOrigin);
    this.flash.position.z = -0.014;
    this.halo.position.z = -0.03;
    this.glow.position.z = -0.03;
    this.reset();
    void GloveRig.load().then(rig => {
      if (!this.alive) {
        this.disposeGroup(rig.object);
        return;
      }
      this.gloveRig = rig;
      this.object.add(rig.object);
      rig.update(this.active, 0, this.models[this.active].cell.position, 0);
    }).catch(error => console.warn('ZeroTouch viewmodel gloves could not load', error));
  }

  reset() {
    this.target = 0;
    this.action = null;
    this.actionAge = 0;
    this.elapsed = 0;
    this.zoom = this.aimX = this.aimY = this.loss = 0;
    this.pulseAge = this.charge = 1;
    this.select(0);
    this.update(0);
  }

  fire() {
    if (this.action === 'inspect') this.action = null;
    this.pulseAge = 0;
    this.paintPulse();
  }

  reload() {
    this.begin('reload');
  }

  inspect() {
    if (!this.action || this.action === 'inspect') this.begin('inspect');
  }

  switchTo(index: number) {
    const target = index === 1 ? 1 : 0;
    if (target === this.target) return;
    this.target = target;
    this.begin('switch');
  }

  setCharge(fraction: number) {
    const charge = THREE.MathUtils.clamp(fraction, 0, 1);
    if (this.charge === charge) return;
    this.charge = charge;
    if (this.active === this.target) this.paintCharge();
  }

  private paintCharge() {
    const bars = this.models[this.active].chargeBars;
    const activeBars = Math.ceil(this.charge * bars.length);
    bars.forEach((bar, index) => { bar.visible = index < activeBars; });
  }

  private select(index: 0 | 1) {
    this.active = index;
    this.models.forEach((model, current) => { model.group.visible = current === index; });
    const attributes = EMITTERS[index];
    const [x, y, z] = attributes.aperture;
    this.pulseOrigin.position.set(x, y, z);
    this.flash.material.color.setHex(attributes.color);
    this.halo.material.color.setHex(attributes.color);
    this.glow.color.setHex(attributes.color);
    this.paintCharge();
  }

  private begin(action: Action) {
    // Complete a pending model change if the game replaces its transition.
    if (this.action === 'switch' && action !== 'switch') this.select(this.target);
    this.actionAge = 0;
    this.action = action;
  }

  private paintPulse() {
    const flash = Math.max(0, 1 - this.pulseAge / 0.093);
    const wave = Math.max(0, 1 - this.pulseAge / 0.16);
    this.flash.visible = flash > 0;
    this.flash.material.opacity = flash * 0.95;
    this.flash.scale.setScalar(0.11 + this.pulseAge * 1.4);
    this.halo.visible = wave > 0;
    this.halo.material.opacity = wave * 0.52;
    this.halo.scale.setScalar(0.65 + this.pulseAge * 7);
    this.glow.intensity = flash * flash * 1.75;
    this.models[this.active].signal.emissiveIntensity = 0.68 + flash * 2;
  }

  update(dt: number, input: EmitterInput = CENTER) {
    const step = Math.max(0, Math.min(0.05, dt));
    this.elapsed += step;
    this.pulseAge = Math.min(1, this.pulseAge + step);
    const aimDamping = 1 - Math.exp(-step * 12);
    const readyDamping = 1 - Math.exp(-step * 9);
    const readyForZoom = !this.action && input.ads && input.tracked;
    this.zoom += ((readyForZoom ? 1 : 0) - this.zoom) * (1 - Math.exp(-step * 13));
    this.loss += ((input.tracked ? 0 : 1) - this.loss) * readyDamping;
    // Preserve the last pose during a tracking interruption.
    if (input.tracked) {
      this.aimX += (THREE.MathUtils.clamp(input.aimX, -1, 1) - this.aimX) * aimDamping;
      this.aimY += (THREE.MathUtils.clamp(input.aimY, -1, 1) - this.aimY) * aimDamping;
    }

    let switchDrop = 0;
    let show = 0;
    let reload = 0;
    this.actionAge += step;
    if (this.action) {
      const progress = Math.min(1, this.actionAge / DURATION[this.action]);
      if (this.action === 'switch') {
        switchDrop = peak(progress, 0, 0.43, 0.57, 1);
        if (progress >= 0.5 && this.active !== this.target) this.select(this.target);
      } else if (this.action === 'inspect') {
        show = peak(progress, 0, 0.34, 0.75, 1);
      } else {
        reload = progress;
      }
      if (progress >= 1) this.action = null;
    }

    const model = this.models[this.active];
    const recharge = peak(reload, 0.02, 0.23, 0.71, 1);
    const eject = peak(reload, 0.16, 0.43, 0.56, 0.82);
    model.cell.position.copy(model.cellHome);
    model.cell.position.x -= eject * 0.095;
    model.cell.position.y -= eject * 0.111;
    model.cell.position.z += eject * 0.027;
    model.cell.rotation.z = eject * -0.44;

    const zoom = this.zoom;
    const hip = 1 - zoom;
    const time = this.elapsed;
    const breathe = Math.sin(time * 1.8) * 0.003 + Math.sin(time * 3.24) * 0.001;
    const sway = Math.sin(time * 2.3) * 0.003;
    const impulse = (1 - Math.exp(-this.pulseAge * 145)) * Math.exp(-this.pulseAge * 25);
    const [opticX, opticY] = EMITTERS[this.active].optic;

    this.object.position.set(
      hip * (0.282 + this.aimX * 0.043 + sway) - opticX * zoom - show * 0.146 - recharge * 0.032,
      hip * (-0.221 + this.aimY * 0.039 + breathe) - opticY * zoom + show * 0.092 - switchDrop * 0.42 - this.loss * 0.058,
      -0.63 + impulse * 0.033 - show * 0.086 + zoom * 0.024,
    );
    this.object.rotation.set(
      hip * (-0.048 + this.aimY * 0.044) + impulse * 0.112 + this.loss * 0.18 + switchDrop * 0.33 + recharge * 0.16,
      hip * (0.213 - this.aimX * 0.084) + show * 0.61 + recharge * 0.26,
      hip * (-0.083 + this.aimX * 0.031) - show * 0.23 - recharge * 0.28 + switchDrop * 0.12,
    );

    this.gloveRig?.update(this.active, reload, model.cell.position, Math.min(1, impulse * 1.7));
    this.paintPulse();
  }

  private disposeGroup(group: THREE.Group) {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    const textures = new Set<THREE.Texture>();
    const addMaterial = (material: THREE.Material) => {
      materials.add(material);
      Object.values(material).forEach(value => {
        if (value instanceof THREE.Texture) textures.add(value);
      });
    };
    group.traverse(object => {
      if (object instanceof THREE.Mesh) {
        geometries.add(object.geometry);
        const list = Array.isArray(object.material) ? object.material : [object.material];
        list.forEach(addMaterial);
        if (object instanceof THREE.SkinnedMesh) object.skeleton.dispose();
      } else if (object instanceof THREE.Sprite) {
        addMaterial(object.material);
      }
    });
    textures.forEach(texture => texture.dispose());
    materials.forEach(material => material.dispose());
    geometries.forEach(geometry => geometry.dispose());
    group.removeFromParent();
  }

  dispose() {
    this.alive = false;
    this.disposeGroup(this.object);
  }
}
