import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const SCALE = 0.074;
const FORWARD = new THREE.Vector3(0, 1, -0.1).normalize();
const SIDE = new THREE.Vector3(0.63, 0.02, 0.78).normalize();
const SUPPORT = new THREE.Vector3(1, 0.34, 0.03).normalize();
const FINGER_AXIS = new THREE.Vector3(0, 0, 1);

interface Finger {
  bone: THREE.Object3D;
  neutral: THREE.Quaternion;
  flex: number;
}

class Arm {
  private readonly shoulder: THREE.Object3D;
  private readonly upper: THREE.Object3D;
  private readonly forearm: THREE.Object3D;
  private readonly wrist: THREE.Object3D;
  private readonly cuff = new THREE.Group();
  private readonly sleeve: THREE.Mesh;
  private readonly fingers: Finger[] = [];
  private readonly end: THREE.Vector3;
  private readonly elbowOffset: THREE.Vector3;
  private readonly worldPoint = new THREE.Vector3();
  private readonly worldTurn = new THREE.Quaternion();
  private readonly rootTurn = new THREE.Quaternion();
  private readonly x = new THREE.Vector3();
  private readonly y = new THREE.Vector3();
  private readonly z = new THREE.Vector3();
  private readonly basis = new THREE.Matrix4();
  private readonly move = new THREE.Quaternion();
  private readonly elbow = new THREE.Vector3();

  constructor(private readonly rig: THREE.Group, private readonly right: boolean,
    textile: THREE.Material, armor: THREE.Material, trim: THREE.Material) {
    const name = right ? 'r' : 'l';
    const joint = (prefix: string) => {
      const sourceName = `${prefix}.${name}`;
      // glTF preserves the source name here when Three removes punctuation.
      let object: THREE.Object3D | undefined;
      rig.traverse(node => {
        if (node.userData.name === sourceName) object = node;
      });
      if (!object) throw new Error(`Missing viewmodel joint ${prefix}.${name}`);
      return object;
    };
    this.shoulder = joint('shoulder');
    this.upper = joint('bicep');
    this.forearm = joint('forearm');
    this.wrist = joint('wrist');
    this.end = new THREE.Vector3(right ? 0.29 : -0.28, -0.52, 0.43);
    this.elbowOffset = new THREE.Vector3(right ? 0.11 : -0.11, -0.135, right ? 0.225 : 0.235);
    const hem = new THREE.Mesh(new THREE.CylinderGeometry(0.316, 0.36, 0.48, 24), textile);
    hem.scale.z = 0.9;
    this.cuff.add(hem);
    const seal = new THREE.Mesh(new THREE.TorusGeometry(0.317, 0.024, 8, 28), armor);
    seal.rotation.x = Math.PI / 2;
    seal.scale.y = 0.9;
    seal.position.y = 0.225;
    this.cuff.add(seal);
    const tag = new THREE.Mesh(new RoundedBoxGeometry(0.032, 0.10, 0.15, 2, 0.01), trim);
    tag.position.set(right ? 0.276 : -0.317, 0.06, right ? 0.162 : 0.055);
    this.cuff.add(tag);
    this.sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.482, 1, 24), textile);
    this.sleeve.scale.z = 0.87;
    this.forearm.add(this.cuff, this.sleeve);

    const dorsalPad = new THREE.Mesh(new RoundedBoxGeometry(0.078, 0.38, 0.31, 3, 0.034), armor);
    dorsalPad.position.set((right ? 1 : -1) * 0.217, 0.37, -0.024);
    this.wrist.add(dorsalPad);
    for (const finger of ['index', 'middle', 'ring', 'pinky', 'thumb']) {
      for (const jointIndex of [1, 2, 3]) {
        const bone = joint(`finger_${finger}${jointIndex}`);
        const flex = finger === 'thumb' ? [0.29, 0.25, 0.16][jointIndex - 1]
          : [0.67, 0.89, 0.48][jointIndex - 1] * (finger === 'pinky' ? 1.1 : 1);
        this.fingers.push({ bone, neutral: bone.quaternion.clone(), flex });
      }
    }
  }

  private setJoint(bone: THREE.Object3D, origin: THREE.Vector3, direction: THREE.Vector3, cross: THREE.Vector3) {
    const parent = bone.parent;
    if (!parent) return;
    this.y.copy(direction).normalize();
    this.z.crossVectors(cross, this.y).normalize();
    this.x.crossVectors(this.y, this.z).normalize();
    this.worldTurn.setFromRotationMatrix(this.basis.makeBasis(this.x, this.y, this.z));
    this.rig.getWorldQuaternion(this.rootTurn);
    this.worldTurn.premultiply(this.rootTurn);
    parent.getWorldQuaternion(this.rootTurn);
    bone.quaternion.copy(this.rootTurn.invert().multiply(this.worldTurn));
    this.rig.localToWorld(this.worldPoint.copy(origin).multiplyScalar(1 / SCALE));
    bone.position.copy(parent.worldToLocal(this.worldPoint));
  }

  pose(wrist: THREE.Vector3, openness: number) {
    const cross = this.right ? SIDE : SUPPORT;
    this.elbow.copy(wrist).add(this.elbowOffset);
    this.setJoint(this.shoulder, this.end, this.worldPoint.copy(this.elbow).sub(this.end), cross);
    this.setJoint(this.upper, this.end, this.worldPoint.copy(this.elbow).sub(this.end), cross);
    this.setJoint(this.forearm, this.elbow, this.worldPoint.copy(wrist).sub(this.elbow), cross);
    const forearmLength = wrist.distanceTo(this.elbow) / SCALE;
    this.cuff.position.y = forearmLength - 0.23;
    this.sleeve.scale.y = forearmLength - 0.33;
    this.sleeve.position.y = this.sleeve.scale.y / 2;
    this.setJoint(this.wrist, wrist, FORWARD, cross);
    const curl = (1 - openness * 0.82) * (this.right ? 1 : -1);
    for (const { bone, neutral, flex } of this.fingers) {
      this.move.setFromAxisAngle(FINGER_AXIS, curl * flex);
      bone.quaternion.copy(neutral).multiply(this.move);
    }
  }
}

function makeFabric(source: THREE.Texture) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return source;
  context.drawImage(source.image as CanvasImageSource, 0, 0, 512, 512);
  const image = context.getImageData(0, 0, 512, 512);
  for (let y = 0; y < 512; y++) {
    for (let x = 0; x < 512; x++) {
      const pixel = (x + y * 512) * 4;
      const relief = image.data[pixel] * 0.075 + image.data[pixel + 1] * 0.065;
      const thread = ((x + y) % 4 === 0 ? 5 : 0) + ((x - y) % 4 === 0 ? 3 : 0);
      const worn = 14 + relief + thread;
      image.data[pixel] = worn;
      image.data[pixel + 1] = worn * 1.13;
      image.data[pixel + 2] = worn * 1.16;
    }
  }
  context.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = false;
  texture.anisotropy = 4;
  return texture;
}

export class GloveRig {
  private readonly right: Arm;
  private readonly left: Arm;
  private readonly wristR = new THREE.Vector3(0.048, -0.113, 0.124);
  private readonly wristL = new THREE.Vector3();
  private readonly homeL = new THREE.Vector3(-0.100, -0.132, -0.258);
  private readonly cellL = new THREE.Vector3();

  private constructor(readonly object: THREE.Group) {
    object.scale.setScalar(SCALE);
    const textile = new THREE.MeshStandardMaterial({ color: 0x222826, roughness: 0.87 });
    const armor = new THREE.MeshStandardMaterial({ color: 0x4b504b, roughness: 0.46, metalness: 0.26 });
    const trim = new THREE.MeshStandardMaterial({ color: 0xbc6f32, roughness: 0.62 });
    this.right = new Arm(object, true, textile, armor, trim);
    this.left = new Arm(object, false, textile, armor, trim);
  }

  static async load() {
    const asset = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}art/emitter/wrad-armature.glb`);
    asset.scene.traverse(object => {
      if (!(object instanceof THREE.SkinnedMesh)) return;
      object.frustumCulled = false;
      const original = object.material as THREE.MeshStandardMaterial;
      if (original.map) {
        const texture = makeFabric(original.map);
        if (texture !== original.map) original.map.dispose();
        original.map = texture;
      }
      original.color.setHex(0xbac1be);
      original.roughness = 0.88;
      original.metalness = 0;
    });
    return new GloveRig(asset.scene);
  }

  update(index: number, reload: number, cell: THREE.Vector3, press: number) {
    const supportReach = reload > 0 ? Math.min(1, reload * 7, (1 - reload) * 7) : 0;
    this.wristL.copy(this.homeL);
    if (index === 1) this.wristL.x -= 0.014;
    this.cellL.copy(cell);
    this.cellL.x -= 0.041;
    this.cellL.y -= 0.074;
    this.cellL.z += 0.026;
    this.wristL.lerp(this.cellL, supportReach);
    this.right.pose(this.wristR, 0.14 - press * 0.14);
    this.left.pose(this.wristL, 0.4 + supportReach * 0.19);
  }
}
