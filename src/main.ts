import './style.css';
import { initLanguage } from './i18n';
import { RangeGame } from './game';
import { GestureEngine, type GestureAction, type GestureFrame } from './gesture';
import { RangeAudio } from './render/audio';
import { RangeStage } from './render/stage';
import { drawGuide } from './guide';
import { readSettings, saveSettings, type Quality } from './settings';

function el<T extends HTMLElement = HTMLElement>(id: string) {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing element #${id}`);
  return element as T;
}

const game = new RangeGame();
let settings = readSettings();
const audio = new RangeAudio();
const stageMount = el('stage');
const menu = el('menu');
const startButton = el<HTMLButtonElement>('start');
const hud = el('hud');
const reticle = el('reticle');
const toast = el('range-toast');
const hitFeedback = el('hit-feedback');
const preview = el('preview');
const video = el<HTMLVideoElement>('camera-video');
const debug = el<HTMLCanvasElement>('landmark-overlay');
const cameraDialog = el<HTMLDialogElement>('camera');
const cameraToggle = el<HTMLButtonElement>('camera-toggle');
const calibrate = el<HTMLButtonElement>('calibrate');
const confirmCamera = el<HTMLButtonElement>('camera-ready');
const pauseDialog = el<HTMLDialogElement>('pause-screen');
const resultDialog = el<HTMLDialogElement>('result');
const activeLamps = Array.from(document.querySelectorAll('[data-camera-lamp]'));
const cameraMessage = el('camera-status');
const cameraMessageText = cameraMessage.lastElementChild!;
const cameraMessageLamp = cameraMessage.firstElementChild!;
const rightState = el('right-state');
const leftState = el('left-state');
const gameInput = el('game-input-state');
const menuInput = el('menu-input-state');
const calibrationSlot = el('camera-preview-slot');
const cameraLabel = el('camera-button-label');
const gestureReadout = el('gesture-readout');
const keyboardHint = el('keyboard-hint');

const gesture = new GestureEngine(video, { sensitivity: settings.sensitivity });
const pointer = { x: 0.5, y: 0.5, ads: false };
const aim = { x: 0.5, y: 0.5, ads: false, tracked: true };
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let stage: RangeStage | undefined;
let cameraStarting = false;
let cameraRequest = 0;
let shotQueued = false;
let toastTimeout = 0;
let feedbackTimeout = 0;
let previewOpen = false;
let previous = performance.now();
let lastPreviewDraw = 0;
let lastStatusDraw = 0;
let lastActive = false;
let clock = 0;

const rightText = { missing: '等待入镜', straighten: '伸直食指', release: '松开捏合', ready: '掌心追踪', pinched: '已捏合' };
const leftText = { missing: '等待入镜', neutral: '待命', fist: '开镜', 'thumbs-up': '换弹', v: '切换', ok: '检视' };

function write(element: Element, text: string) {
  if (element.textContent !== text) element.textContent = text;
}
function padded(value: number) { return String(value).padStart(2, '0'); }
function percent(value: number | null) { return value === null ? '—' : `${Math.round(value * 100)}%`; }

function showToast(message: string) {
  clearTimeout(toastTimeout);
  write(toast,message);
  toastTimeout = window.setTimeout(() => write(toast,''), 1120);
}

function updateScore() {
  write(el('hits'), `${padded(game.hits)} / ${padded(game.shots)}`);
  write(el('accuracy'), percent(game.accuracy));
  write(el('streak'), padded(game.streak));
  write(el('ammo'), padded(game.remaining));
  write(el('capacity'), ` / ${game.emitter.capacity}`);
  write(el('emitter-name'), game.emitter.name);
  stage?.emitter.setCharge(game.remaining / game.emitter.capacity);
  el('energy-bar').style.setProperty('--energy', `${game.remaining / game.emitter.capacity * 100}%`);
}

function syncCameraUi(frame?: GestureFrame) {
  const active = gesture.active;
  const working = active || cameraStarting;
  for (const lamp of activeLamps) {
    lamp.classList.toggle('on', active);
    lamp.classList.toggle('wait', cameraStarting && !active);
  }
  cameraMessageLamp.classList.toggle('on', active);
  cameraMessageLamp.classList.toggle('wait', cameraStarting && !active);
  write(menuInput, active ? '摄像头工作中' : cameraStarting ? '正在连接摄像头' : '键鼠可用');
  write(gameInput, active ? (frame?.tracked ? '摄像头 · 手势输入' : '摄像头 · 等待右手') : '键鼠输入');
  write(cameraLabel, active ? '摄像头与校准' : '连接摄像头');
  write(cameraToggle, cameraStarting ? '正在载入…' : active ? '关闭摄像头' : '开启摄像头');
  cameraToggle.disabled = cameraStarting;
  confirmCamera.disabled = !active;
  calibrate.disabled = !active || !frame?.tracked || frame.pinched || frame.calibrating;
  gestureReadout.hidden = !active || !settings.showStatus;
  keyboardHint.hidden = working;
  if (frame) {
    write(rightState, rightText[frame.rightPose]);
    write(leftState, leftText[frame.leftPose]);
  }
  if (cameraDialog.open) {
    let message = gesture.error ?? '摄像头未开启';
    if (cameraStarting) message = '正在连接摄像头并加载本地手势模型…';
    else if (active) {
      if (frame?.calibrating) message = '保持右掌稳定，正在采集中心位置…';
      else if (frame?.calibration === 'done') message = '中心已校准。可以进入靶场。';
      else if (frame?.calibration === 'unstable') message = '右掌移动较多，请保持稳定后再试。';
      else if (frame?.tracked) message = '右掌已识别，可以校准。';
      else message = '摄像头已连接。请让右掌进入画面。';
    }
    write(cameraMessageText,message);
  }
  const isCalibration = cameraDialog.open;
  if (previewOpen !== isCalibration) {
    if (isCalibration) calibrationSlot.append(preview);
    else document.body.append(preview);
    previewOpen = isCalibration;
  }
  preview.dataset.size = settings.previewSize;
  preview.hidden = !active || (!isCalibration && (game.state !== 'playing' || settings.previewSize === 'off'));
  debug.hidden = !settings.showDebug;
}

function closeDialog(dialog: HTMLDialogElement) {
  if (dialog.open) dialog.close();
}
function showDialog(id: string) {
  const dialog = el<HTMLDialogElement>(id);
  if (!dialog.open) dialog.showModal();
  if (dialog === cameraDialog) syncCameraUi();
}

async function toggleCamera() {
  if (gesture.active) {
    gesture.stop();
    pointer.x = aim.x;
    pointer.y = aim.y;
    syncCameraUi();
    return;
  }
  const request = ++cameraRequest;
  cameraStarting = true;
  syncCameraUi();
  try { await gesture.start(); } catch {
    // The message from the camera engine is shown inside the calibration dialog.
  } finally {
    if (request === cameraRequest) {
      cameraStarting = false;
      syncCameraUi();
    }
  }
}

function setState(state: typeof game.state) {
  game.state = state;
  menu.hidden = state !== 'menu';
  hud.hidden = state === 'menu';
  document.body.dataset.play = state;
  if (state !== 'playing') {
    pointer.ads = false;
    shotQueued = false;
  }
  syncCameraUi();
}

async function newSession() {
  if (!stage || startButton.disabled) return;
  closeDialog(resultDialog);
  closeDialog(pauseDialog);
  pointer.x = pointer.y = aim.x = aim.y = 0.5;
  pointer.ads = aim.ads = false;
  game.start();
  game.view = settings.view;
  stage.emitter.reset();
  setState('playing');
  write(el('view-readout'), game.view === 'arcade' ? 'ARCADE' : 'IMMERSIVE');
  updateScore();
  showToast(game.view === 'arcade' ? '街机视角' : '沉浸视角');
  await audio.unlock();
  if (game.state === 'playing') audio.play('start');
}

function pauseGame() {
  if (game.state !== 'playing') return;
  setState('paused');
  showDialog('pause-screen');
}

function resumeGame() {
  closeDialog(pauseDialog);
  setState('playing');
}

function finishGame() {
  if (game.state !== 'paused') return;
  closeDialog(pauseDialog);
  setState('result');
  const results = el('result-stats');
  results.replaceChildren();
  const rows = [['射击次数', String(game.shots)], ['命中次数', String(game.hits)], ['命中率', percent(game.accuracy)], ['最佳连击', String(game.best)]];
  rows.forEach(([label, value]) => {
    const cell = document.createElement('div');
    const heading = document.createElement('span');
    const figure = document.createElement('strong');
    heading.textContent = label;
    figure.textContent = value;
    cell.append(heading, figure);
    results.append(cell);
  });
  audio.play('end');
  showDialog('result');
}

function backToMenu() {
  closeDialog(resultDialog);
  setState('menu');
  startButton.focus();
}

function runAction(action: GestureAction) {
  if (!stage) return;
  if (action === 'reload' && game.reload()) {
    stage.emitter.reload();
    audio.play('reload', game.emitterIndex);
    showToast('装填中');
  } else if (action === 'switch' && game.switch()) {
    stage.emitter.switchTo(game.emitterIndex);
    audio.play('switch', game.emitterIndex);
    showToast(game.emitter.name);
  } else if (action === 'inspect' && game.inspect()) {
    stage.emitter.inspect();
    audio.play('inspect', game.emitterIndex);
  }
  updateScore();
}

function fire() {
  if (!stage) return;
  const x = game.view === 'arcade' ? aim.x : 0.5;
  const y = game.view === 'arcade' ? aim.y : 0.5;
  const result = game.shot(() => stage!.trace(x,y));
  if (result === 'blocked') return;
  if (result === 'dry') {
    audio.play('empty', game.emitterIndex);
    showToast(gesture.active ? '能量耗尽 · 左手竖拇指换弹' : '能量耗尽 · 按 R 换弹');
    return;
  }
  stage.emitter.fire();
  stage.flash(result === 'hit', game.emitterIndex);
  audio.play('fire', game.emitterIndex);
  if (result === 'hit') {
    audio.play('hit', game.emitterIndex);
    hud.style.setProperty('--hit-x', `${x * 100}%`);
    hud.style.setProperty('--hit-y', `${y * 100}%`);
    clearTimeout(feedbackTimeout);
    hitFeedback.classList.remove('flash');
    void hitFeedback.offsetWidth;
    hitFeedback.classList.add('flash');
    feedbackTimeout = window.setTimeout(() => hitFeedback.classList.remove('flash'), 300);
  }
  updateScore();
}

function applySettings() {
  stage?.setQuality(settings.quality);
  audio.setVolume(settings.volume);
  gesture.setSensitivity(settings.sensitivity);
  write(el('volume').nextElementSibling!, `${Math.round(settings.volume * 100)}%`);
  write(el('sensitivity').nextElementSibling!, `${settings.sensitivity.toFixed(2)}×`);
  syncCameraUi();
}

function bindSettings() {
  const vol = el<HTMLInputElement>('volume');
  const sensitivity = el<HTMLInputElement>('sensitivity');
  const quality = el<HTMLSelectElement>('quality');
  const status = el<HTMLInputElement>('show-status');
  const showDebug = el<HTMLInputElement>('show-debug');
  const previewSize = el<HTMLSelectElement>('preview-size');
  const sync = () => {
    settings = {
      ...settings, volume: vol.valueAsNumber / 100, sensitivity: sensitivity.valueAsNumber,
      quality: quality.value as Quality, showStatus: status.checked, showDebug: showDebug.checked,
      previewSize: previewSize.value as typeof settings.previewSize,
    };
    saveSettings(settings);
    applySettings();
  };
  vol.value = String(settings.volume * 100);
  sensitivity.value = String(settings.sensitivity);
  quality.value = settings.quality;
  status.checked = settings.showStatus;
  showDebug.checked = settings.showDebug;
  previewSize.value = settings.previewSize;
  [vol, sensitivity, quality, status, showDebug, previewSize].forEach(control => control.addEventListener('input', sync));
  document.querySelectorAll<HTMLInputElement>('input[name=view]').forEach(input => {
    input.checked = input.value === settings.view;
    input.addEventListener('change', () => {
      if (!input.checked) return;
      settings.view = input.value === 'immersive' ? 'immersive' : 'arcade';
      saveSettings(settings);
    });
  });
  el('hide-preview').addEventListener('click', () => {
    previewSize.value = 'off';
    sync();
  });
  applySettings();
}

function pointerPosition(event: PointerEvent) {
  const rect = stageMount.getBoundingClientRect();
  pointer.x = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
  pointer.y = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
}

stageMount.addEventListener('pointermove', event => {
  if (game.state === 'playing' && !gesture.active) pointerPosition(event);
});
stageMount.addEventListener('pointerdown', event => {
  if (game.state !== 'playing' || gesture.active) return;
  pointerPosition(event);
  if (event.button === 0) shotQueued = true;
  if (event.button === 2) pointer.ads = true;
});
stageMount.addEventListener('contextmenu', event => {
  if (game.state === 'playing') event.preventDefault();
});
window.addEventListener('pointerup', event => {
  if (event.button === 2) pointer.ads = false;
});
window.addEventListener('blur', () => { pointer.ads = false; });

document.addEventListener('keydown', event => {
  if (event.repeat || document.querySelector('dialog[open]') || game.state !== 'playing') return;
  if (event.code === 'Escape') {
    event.preventDefault();
    pauseGame();
  } else if (event.code === 'KeyR') runAction('reload');
  else if (event.code === 'KeyQ') runAction('switch');
  else if (event.code === 'KeyF') runAction('inspect');
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pauseGame();
});
window.addEventListener('pagehide', () => gesture.stop());

document.querySelectorAll<HTMLButtonElement>('[data-open]').forEach(button => {
  button.addEventListener('click', () => showDialog(button.dataset.open!));
});
document.querySelectorAll<HTMLButtonElement>('[data-close]').forEach(button => {
  button.addEventListener('click', () => closeDialog(button.closest('dialog')!));
});
document.querySelectorAll<HTMLButtonElement>('[data-action]').forEach(button => {
  button.addEventListener('click', () => {
    const action = button.dataset.action;
    if (action === 'new') void newSession();
    else if (action === 'menu') backToMenu();
    else if (action === 'resume') resumeGame();
    else if (action === 'reset') {
      game.resetStats();
      resumeGame();
      updateScore();
      showToast('统计已重置');
    } else if (action === 'end') finishGame();
  });
});
cameraDialog.addEventListener('close', () => {
  if (!cameraDialog.open && cameraStarting) {
    cameraRequest++;
    cameraStarting = false;
    gesture.stop();
  }
  syncCameraUi();
});
cameraToggle.addEventListener('click', () => { void toggleCamera(); });
confirmCamera.addEventListener('click', () => closeDialog(cameraDialog));
calibrate.addEventListener('click', () => {
  if (gesture.calibrate()) write(cameraMessageText,'保持右掌稳定，正在采集中心位置…');
});
pauseDialog.addEventListener('cancel', event => {
  event.preventDefault();
  resumeGame();
});
resultDialog.addEventListener('cancel', event => {
  event.preventDefault();
  backToMenu();
});
el('pause').addEventListener('click', pauseGame);
startButton.addEventListener('click', () => { void newSession(); });

function render(now: number) {
  const dt = Math.min(0.045, (now - previous) / 1000);
  previous = now;
  const live = game.state === 'playing';
  const frame = gesture.update(now);
  const active = gesture.active;
  if (active !== lastActive) {
    if (!active) {
      pointer.x = aim.x;
      pointer.y = aim.y;
      if (live && gesture.error) showToast('摄像头已断开，已切换键鼠');
    }
    syncCameraUi(frame);
    lastActive = active;
  }
  if (now - lastStatusDraw > 82) {
    syncCameraUi(frame);
    lastStatusDraw = now;
  }
  if (active && !preview.hidden && settings.showDebug && now - lastPreviewDraw > 34) {
    gesture.drawDebug(debug);
    lastPreviewDraw = now;
  }

  if (live) {
    if (active) {
      aim.x = frame.x;
      aim.y = frame.y;
      aim.tracked = frame.tracked;
      aim.ads = frame.ads;
      if (frame.action) runAction(frame.action);
    } else {
      const blend = game.view === 'immersive' ? 1 - Math.exp(-21 * dt) : 1;
      aim.x += (pointer.x - aim.x) * blend;
      aim.y += (pointer.y - aim.y) * blend;
      if (Math.abs(pointer.x-aim.x) < .0001) aim.x = pointer.x;
      if (Math.abs(pointer.y-aim.y) < .0001) aim.y = pointer.y;
      aim.ads = pointer.ads;
      aim.tracked = true;
    }
    const previousAmmo = game.remaining;
    game.step(dt);
    if (previousAmmo !== game.remaining) updateScore();
    const screenX = game.view === 'arcade' ? aim.x : 0.5;
    const screenY = game.view === 'arcade' ? aim.y : 0.5;
    hud.style.setProperty('--aim-x', `${screenX * 100}%`);
    hud.style.setProperty('--aim-y', `${screenY * 100}%`);
    reticle.classList.toggle('lost', !aim.tracked);
    reticle.classList.toggle('ads', aim.ads);
  }

  const isMenu = game.state === 'menu';
  if (live || (isMenu && !reducedMotion.matches)) clock += dt;
  if (stage) {
    stage.update(live || isMenu ? dt : 0, clock, game.time, isMenu, game.view, aim, game.targets);
    if (live && (active ? frame.fire && frame.tracked : shotQueued)) fire();
    stage.render();
  }
  shotQueued = false;
  requestAnimationFrame(render);
}

drawGuide(el('gesture-guide'));
initLanguage();
bindSettings();
try {
  stage = new RangeStage(stageMount);
  stage.setQuality(settings.quality);
  stage.canvas.addEventListener('webglcontextlost', () => {
    pauseGame();
    const fatal = el('fatal');
    write(fatal,'图形连接已中断，请刷新页面后重试。');
    fatal.hidden = false;
  });
  stage.ready.then(() => {
    startButton.disabled = false;
  }).catch(error => {
    const fatal = el('fatal');
    write(fatal, '部分场景资源暂时无法读取。');
    fatal.hidden = false;
    console.error(error);
    startButton.disabled = false;
  });
} catch (error) {
  const fatal = el('fatal');
  write(fatal,'当前浏览器无法创建三维画面。请检查 WebGL 支持和图形加速设置。');
  fatal.hidden = false;
  console.error(error);
}
requestAnimationFrame(render);
