import type { HandLandmarker, HandLandmarkerResult, NormalizedLandmark } from '@mediapipe/tasks-vision';

export type GestureAction = 'reload' | 'switch' | 'inspect';
export type LeftPose = 'missing' | 'neutral' | 'fist' | 'thumbs-up' | 'v' | 'ok';
export type RightPose = 'missing' | 'straighten' | 'release' | 'ready' | 'pinched';
export type CalibrationStatus = 'idle' | 'collecting' | 'done' | 'unstable';

export interface GestureFrame {
  x: number;
  y: number;
  tracked: boolean;
  leftTracked: boolean;
  ready: boolean;
  pinched: boolean;
  fire: boolean;
  ads: boolean;
  action: GestureAction | null;
  rightPose: RightPose;
  leftPose: LeftPose;
  calibrating: boolean;
  calibration: CalibrationStatus;
  detectedMs: number | null;
  landmarks: NormalizedLandmark[][];
}

interface GestureOptions {
  sensitivity?: number;
  inferenceHz?: number;
}
interface Point {
  x: number;
  y: number;
}
type Hand = NormalizedLandmark[];
type HandSide = 'Right' | 'Left';
const LEFT_ACTIONS: Partial<Record<LeftPose, GestureAction>> = {
  'thumbs-up': 'reload',
  v: 'switch',
  ok: 'inspect',
};

const NO_FRESH_FRAME_MS = 180;
const PINCH_ENTER = 0.36;
const PINCH_EXIT = 0.65;
const AIM_BLEND = 12;
const CALIBRATION_MS = 420;
const PALM_POINTS = [0, 5, 9, 13, 17];
const FINGER_TIPS = [8, 12, 16, 20];

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const handScale = (hand: Hand) => Math.max(0.04, distance(hand[5], hand[17]));

function palmPosition(hand: Hand): Point {
  let x = 0;
  let y = 0;
  for (const index of PALM_POINTS) {
    x += hand[index].x;
    y += hand[index].y;
  }
  // Only these screen coordinates are mirrored. MediaPipe sees the raw video.
  return { x: (1 - x / PALM_POINTS.length - 0.2) / 0.6, y: (y / PALM_POINTS.length - 0.15) / 0.7 };
}

function indexAligned(hand: Hand): boolean {
  const ax = hand[6].x - hand[5].x;
  const ay = hand[6].y - hand[5].y;
  const bx = hand[8].x - hand[6].x;
  const by = hand[8].y - hand[6].y;
  const cosine = (ax * bx + ay * by) / (Math.hypot(ax, ay) * Math.hypot(bx, by) || 1);
  return cosine > 0.8 && distance(hand[8], hand[5]) > distance(hand[6], hand[5]) * 1.7;
}

function classifyLeft(hand: Hand): LeftPose {
  const scale = handScale(hand);
  const fingerReach = FINGER_TIPS.map(tip => distance(hand[tip], hand[0]) / Math.max(0.03, distance(hand[tip - 2], hand[0])));
  const [index, middle, ring, pinky] = fingerReach.map(reach => reach > 1.18);
  const indexPinch = distance(hand[4], hand[8]) / scale;
  if (middle && ring && pinky && indexPinch < 0.34) return 'ok';
  if (index && middle && !ring && !pinky && distance(hand[8], hand[12]) / scale > 0.25) return 'v';
  if (fingerReach.some(reach => reach > 1.13)) return 'neutral';

  const thumbAway = distance(hand[4], hand[5]) / scale;
  const thumbLift = hand[2].y - hand[4].y;
  const thumbTilt = Math.abs(hand[4].x - hand[2].x);
  if (thumbAway > 0.70 && thumbLift > scale * 0.26 && thumbLift > thumbTilt * 0.6) return 'thumbs-up';
  return thumbAway < 0.78 ? 'fist' : 'neutral';
}

/** Input state independent of the camera. Sample each new inference, then tick at render cadence. */
export class GestureTracking {
  private aim = { x: 0.5, y: 0.5 };
  private desired = { ...this.aim };
  private center = { ...this.aim };
  private sensitivity = 1;
  private sampleAt = -Infinity;
  private tickAt: number | undefined;
  private rightPose: RightPose = 'missing';
  private leftPose: LeftPose = 'missing';
  private rightPresent = false;
  private leftPresent = false;
  private recoveryUntil = -Infinity;
  private pinchDampUntil = -Infinity;
  private pinchArmed = false;
  private pinched = false;
  private openFrames = 0;
  private pinchFrames = 0;
  private fire = false;
  private action: GestureAction | null = null;
  private leftCandidate: LeftPose = 'missing';
  private leftCandidateAt = -Infinity;
  private leftCandidateFrames = 0;
  private leftActionArmed = false;
  private lastLeftAction = -Infinity;
  private calibration: CalibrationStatus = 'idle';
  private calibrationAt = -Infinity;
  private calibrationPoints: Point[] = [];

  setSensitivity(value: number) {
    if (Number.isFinite(value)) this.sensitivity = clamp(value, 0.4, 2.4);
  }

  calibrate(): boolean {
    if (!this.rightPresent || this.pinched || this.calibration === 'collecting') return false;
    this.calibration = 'collecting';
    this.calibrationAt = this.sampleAt;
    this.calibrationPoints.length = 0;
    this.fire = false;
    this.action = null;
    return true;
  }

  resetCalibration() {
    this.center = { x: 0.5, y: 0.5 };
    this.calibration = 'idle';
    this.calibrationPoints.length = 0;
  }

  clearTracking() {
    this.loseRight();
    this.loseLeft();
    this.fire = false;
    this.action = null;
  }

  sample(right: Hand | undefined, left: Hand | undefined, now: number) {
    if (now - this.sampleAt > NO_FRESH_FRAME_MS) this.clearTracking();
    this.sampleAt = now;
    if (right) this.readRight(right, now);
    else this.loseRight();
    if (left) this.readLeft(left, now);
    else this.loseLeft();
  }

  tick(now: number): Omit<GestureFrame, 'detectedMs' | 'landmarks'> {
    if (now - this.sampleAt > NO_FRESH_FRAME_MS) this.clearTracking();
    const dt = clamp((now - (this.tickAt ?? now)) / 1000, 0, 0.05);
    this.tickAt = now;
    const calibrating = this.calibration === 'collecting';
    const fire = this.fire && !calibrating;
    if (this.rightPresent && !calibrating && !fire) {
      // Keep the last rendered aim on the trigger frame. Neither the pinch
      // transition nor a newly reacquired hand can jump the reticle.
      const speed = now < this.pinchDampUntil ? 5.5 : AIM_BLEND;
      const blend = 1 - Math.exp(-dt * speed);
      const dx = this.desired.x - this.aim.x;
      const dy = this.desired.y - this.aim.y;
      const recoveryBlend = dt * 1.45 / Math.max(0.01, Math.hypot(dx, dy));
      const step = now < this.recoveryUntil ? Math.min(blend, recoveryBlend) : blend;
      this.aim.x += dx * step;
      this.aim.y += dy * step;
    }
    const frame = {
      ...this.aim,
      tracked: this.rightPresent,
      leftTracked: this.leftPresent,
      ready: this.pinchArmed,
      pinched: this.pinched,
      fire,
      ads: this.leftPose === 'fist' && !calibrating,
      action: calibrating ? null : this.action,
      rightPose: this.rightPose,
      leftPose: this.leftPose,
      calibrating,
      calibration: this.calibration,
    };
    this.fire = false;
    this.action = null;
    return frame;
  }

  private readRight(hand: Hand, now: number) {
    if (!this.rightPresent) this.recoveryUntil = now + 280;
    this.rightPresent = true;
    const aim = palmPosition(hand);
    const ratio = distance(hand[4], hand[12]) / handScale(hand);
    if (this.calibration === 'collecting') this.collectCenter(aim, ratio, now);
    this.desired.x = clamp(0.5 + (aim.x - this.center.x) * this.sensitivity, 0.02, 0.98);
    this.desired.y = clamp(0.5 + (aim.y - this.center.y) * this.sensitivity, 0.03, 0.97);

    if (this.pinched) {
      if (ratio <= PINCH_EXIT) {
        this.rightPose = 'pinched';
        return;
      }
      this.pinched = false;
    }

    if (!indexAligned(hand)) {
      this.pinchArmed = false;
      this.openFrames = 0;
      this.pinchFrames = 0;
      this.rightPose = 'straighten';
      return;
    }

    if (ratio > PINCH_EXIT) {
      this.openFrames++;
      if (this.openFrames >= 2) this.pinchArmed = true;
    } else {
      this.openFrames = 0;
    }
    if (this.pinchArmed && ratio < PINCH_ENTER) {
      this.pinchFrames++;
      if (this.pinchFrames >= 2) {
        this.pinched = true;
        this.pinchArmed = false;
        this.fire = this.calibration !== 'collecting';
        this.pinchDampUntil = now + 120;
      }
    } else {
      this.pinchFrames = 0;
    }
    this.rightPose = this.pinched ? 'pinched' : this.pinchArmed ? 'ready' : 'release';
  }

  private loseRight() {
    this.rightPresent = false;
    this.pinchArmed = false;
    this.pinched = false;
    this.openFrames = 0;
    this.pinchFrames = 0;
    this.fire = false;
    this.rightPose = 'missing';
    if (this.calibration === 'collecting') {
      this.calibration = 'unstable';
      this.calibrationPoints.length = 0;
    }
  }

  private collectCenter(aim: Point, ratio: number, now: number) {
    if (ratio > PINCH_EXIT) this.calibrationPoints.push(aim);
    if (now - this.calibrationAt < CALIBRATION_MS) return;
    const samples = this.calibrationPoints.length;
    const mean = this.calibrationPoints.reduce((sum, point) => ({ x: sum.x + point.x, y: sum.y + point.y }), { x: 0, y: 0 });
    mean.x /= Math.max(1, samples);
    mean.y /= Math.max(1, samples);
    const stable = samples >= 7 && this.calibrationPoints.every(point => distance(point, mean) <= 0.065);
    this.calibration = stable ? 'done' : 'unstable';
    if (stable) this.center = mean;
    this.calibrationPoints.length = 0;
  }

  private readLeft(hand: Hand, now: number) {
    this.leftPresent = true;
    const candidate = classifyLeft(hand);
    if (this.leftCandidate !== candidate) {
      this.leftCandidate = candidate;
      this.leftCandidateAt = now;
      this.leftCandidateFrames = 0;
    }
    this.leftCandidateFrames++;
    const elapsed = now - this.leftCandidateAt;
    const discreteAction = LEFT_ACTIONS[candidate];
    const enoughFrames = this.leftCandidateFrames >= (discreteAction ? 4 : 3);
    const holdMs = discreteAction ? 150 : candidate === 'fist' ? 100 : 65;
    if (this.leftPose === 'fist' && candidate !== 'fist' && elapsed >= 65 && this.leftCandidateFrames >= 3) {
      this.leftPose = 'neutral';
    }
    if (!enoughFrames || elapsed < holdMs) return;

    this.leftPose = candidate;
    if (!discreteAction) {
      if (elapsed >= 145) this.leftActionArmed = true;
      return;
    }
    if (!this.leftActionArmed || now - this.lastLeftAction < 520) return;
    this.leftActionArmed = false;
    this.lastLeftAction = now;
    if (this.calibration !== 'collecting') this.action = discreteAction;
  }

  private loseLeft() {
    this.leftPresent = false;
    this.leftPose = 'missing';
    this.leftCandidate = 'missing';
    this.leftCandidateFrames = 0;
    this.leftActionArmed = false;
    this.action = null;
  }
}

function pickHands(result: HandLandmarkerResult) {
  const hands: Partial<Record<HandSide, { points: Hand; confidence: number }>> = {};
  result.landmarks.forEach((points, index) => {
    const label = result.handednesses[index]?.[0];
    const side = label?.categoryName;
    if (points.length !== 21 || (side !== 'Right' && side !== 'Left')) return;
    if (label.score < (hands[side]?.confidence ?? 0)) return;
    hands[side] = { points, confidence: label.score };
  });
  return hands;
}

function cameraError(error: unknown) {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError') return '浏览器未授权摄像头。请在站点权限中允许后重试。';
    if (error.name === 'NotFoundError') return '未找到可用摄像头。';
    if (error.name === 'NotReadableError') return '暂时无法读取摄像头。请检查是否有其他程序正在使用。';
  }
  return error instanceof Error ? error.message : String(error);
}

export class GestureEngine {
  private readonly video: HTMLVideoElement;
  private readonly tracking = new GestureTracking();
  private readonly interval: number;
  private stream: MediaStream | null = null;
  private landmarker: HandLandmarker | null = null;
  private connections: typeof HandLandmarker.HAND_CONNECTIONS = [];
  private generation = 0;
  private opening: Promise<void> | null = null;
  private lastVideoTime = -1;
  private lastInferenceAt = -Infinity;
  private hands: ReturnType<typeof pickHands> = {};
  private detectedMs: number | null = null;
  error: string | null = null;

  constructor(video: HTMLVideoElement, options: GestureOptions = {}) {
    this.video = video;
    this.interval = 1000 / clamp(options.inferenceHz ?? 30, 10, 60);
    this.setSensitivity(options.sensitivity ?? 1);
  }

  get active() {
    return this.stream !== null && this.landmarker !== null;
  }

  setSensitivity(value: number) {
    this.tracking.setSensitivity(value);
  }

  calibrate(): boolean {
    return this.active && this.tracking.calibrate();
  }

  resetCalibration() {
    this.tracking.resetCalibration();
  }

  start(): Promise<void> {
    if (this.active) return Promise.resolve();
    if (this.opening) return this.opening;
    const generation = ++this.generation;
    this.error = null;
    this.opening = this.open(generation).finally(() => {
      if (generation === this.generation) this.opening = null;
    });
    return this.opening;
  }

  stop() {
    this.generation++;
    this.opening = null;
    this.stream?.getTracks().forEach(track => track.stop());
    this.stream = null;
    this.video.pause();
    this.video.srcObject = null;
    this.landmarker?.close();
    this.landmarker = null;
    this.lastVideoTime = -1;
    this.lastInferenceAt = -Infinity;
    this.detectedMs = null;
    this.hands = {};
    this.tracking.clearTracking();
  }

  update(now: number): GestureFrame {
    if (this.landmarker && this.video.readyState >= 2 && now - this.lastInferenceAt >= this.interval && this.video.currentTime !== this.lastVideoTime) {
      this.lastVideoTime = this.video.currentTime;
      this.lastInferenceAt = now;
      try {
        const started = performance.now();
        const result = this.landmarker.detectForVideo(this.video, now);
        this.detectedMs = performance.now() - started;
        this.hands = pickHands(result);
        this.tracking.sample(this.hands.Right?.points, this.hands.Left?.points, now);
      } catch (error) {
        this.error = `摄像头识别中断。${cameraError(error)}`;
        this.stop();
      }
    }
    if (now - this.lastInferenceAt > NO_FRESH_FRAME_MS) this.hands = {};
    return {
      ...this.tracking.tick(now),
      detectedMs: this.detectedMs,
      landmarks: Object.values(this.hands).map(hand => hand.points),
    };
  }

  drawDebug(canvas: HTMLCanvasElement) {
    const width = this.video.videoWidth;
    const height = this.video.videoHeight;
    if (width && height && (canvas.width !== width || canvas.height !== height)) {
      canvas.width = width;
      canvas.height = height;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const [side, hand] of Object.entries(this.hands)) {
      const screenX = (point: Point) => (1 - point.x) * canvas.width;
      const screenY = (point: Point) => point.y * canvas.height;
      ctx.strokeStyle = side === 'Right' ? '#efb56a' : '#93ddd2';
      ctx.fillStyle = '#fff6de';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (const { start, end } of this.connections) {
        const from = hand.points[start];
        const to = hand.points[end];
        ctx.moveTo(screenX(from), screenY(from));
        ctx.lineTo(screenX(to), screenY(to));
      }
      ctx.stroke();
      for (const point of hand.points) {
        ctx.beginPath();
        ctx.arc(screenX(point), screenY(point), 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private async open(generation: number) {
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('摄像头需要 HTTPS 或 localhost。');
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user', frameRate: { ideal: 30 } },
        audio: false,
      });
      if (generation !== this.generation) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      this.stream = stream;
      this.video.muted = true;
      this.video.playsInline = true;
      this.video.srcObject = stream;
      stream.getVideoTracks()[0]?.addEventListener('ended', () => {
        if (this.stream !== stream) return;
        this.error = '摄像头连接已中断。';
        this.stop();
      }, { once: true });
      await this.video.play();

      const vision = await import('@mediapipe/tasks-vision');
      if (generation !== this.generation) return;
      const assetPath = `${import.meta.env.BASE_URL}vision`;
      const files = await vision.FilesetResolver.forVisionTasks(`${assetPath}/wasm`);
      if (generation !== this.generation) return;
      const options = { runningMode: 'VIDEO', numHands: 2 } as const;
      const modelAssetPath = `${assetPath}/hand_landmarker.task`;
      let model: HandLandmarker;
      try {
        model = await vision.HandLandmarker.createFromOptions(files, { ...options, baseOptions: { modelAssetPath, delegate: 'GPU' } });
      } catch {
        if (generation !== this.generation) return;
        model = await vision.HandLandmarker.createFromOptions(files, { ...options, baseOptions: { modelAssetPath, delegate: 'CPU' } });
      }
      if (generation !== this.generation) {
        model.close();
        return;
      }
      this.landmarker = model;
      this.connections = vision.HandLandmarker.HAND_CONNECTIONS;
    } catch (error) {
      if (generation !== this.generation) return;
      this.error = cameraError(error);
      this.stop();
      throw new Error(this.error, { cause: error });
    }
  }
}
