import assert from 'node:assert/strict';
import test from 'node:test';
import { GestureTracking } from '../src/gesture.ts';

const point = (x: number, y: number) => ({ x, y, z: 0, visibility: 1 });

function pose(kind: 'open' | 'pinch' | 'fist' | 'thumb' | 'v' | 'ok', shift = 0) {
  const hand = Array.from({ length: 21 }, () => point(0.5, 0.5));
  hand[0] = point(0.5, 0.69);
  hand[2] = point(0.61, 0.57);
  hand[4] = point(0.60, 0.53);
  for (let finger = 0; finger < 4; finger++) {
    const base = 5 + finger * 4;
    const x = 0.59 - finger * 0.06;
    const extended = kind === 'open' || kind === 'pinch'
      || (kind === 'v' && finger < 2) || (kind === 'ok' && finger > 0);
    hand[base] = point(x, 0.50);
    hand[base + 1] = point(x, 0.42);
    hand[base + 2] = point(x, 0.39);
    hand[base + 3] = point(x, extended ? 0.31 : 0.53);
  }
  if (kind === 'pinch') hand[4] = point(hand[12].x + 0.012, hand[12].y);
  if (kind === 'thumb') hand[4] = point(0.68, 0.34);
  if (kind === 'ok') hand[4] = { ...hand[8] };
  return hand.map(p => ({ ...p, x: p.x + shift }));
}

function simulation() {
  const tracking = new GestureTracking();
  let time = 0;
  function sample(right?: ReturnType<typeof pose>, left?: ReturnType<typeof pose>) {
    time += 35;
    tracking.sample(right, left, time);
    return tracking.tick(time);
  }
  return { tracking, sample };
}

test('right pinch emits one edge and requires release again after tracking loss', () => {
  const { sample } = simulation();
  assert.equal(sample(pose('pinch')).fire, false);
  assert.equal(sample(pose('pinch')).fire, false);
  sample(pose('open'));
  assert.equal(sample(pose('open')).ready, true);
  assert.equal(sample(pose('pinch')).fire, false);
  const beforeFire = sample(pose('pinch'));
  assert.equal(beforeFire.fire, true);
  assert.equal(beforeFire.pinched, true);
  assert.equal(sample(pose('pinch')).fire, false);
  const lost = sample();
  assert.equal(lost.tracked, false);
  assert.equal(lost.pinched, false);
  assert.equal(lost.x, beforeFire.x);
  const recovered = sample(pose('pinch', 0.3));
  assert.equal(recovered.fire, false);
  assert.ok(Math.abs(recovered.x - lost.x) < 0.052);
  assert.equal(sample(pose('pinch')).fire, false);
});

test('fist aims, open palm stays neutral, and a held discrete gesture fires once', () => {
  const { sample } = simulation();
  function hold(kind: Parameters<typeof pose>[0], frames: number) {
    return Array.from({ length: frames }, () => sample(undefined, pose(kind)));
  }
  assert.equal(hold('fist', 6).at(-1)?.ads, true);
  const release = hold('open', 6);
  assert.equal(release.at(-1)?.ads, false);
  assert.ok(release.every(frame => frame.action === null));
  assert.deepEqual(hold('thumb', 26).flatMap(frame => frame.action ? [frame.action] : []), ['reload']);
  sample();
  assert.ok(hold('thumb', 12).every(frame => frame.action === null));
  hold('open', 7);
  assert.deepEqual(hold('v', 25).flatMap(frame => frame.action ? [frame.action] : []), ['switch']);
  hold('open', 7);
  assert.deepEqual(hold('ok', 25).flatMap(frame => frame.action ? [frame.action] : []), ['inspect']);
});

test('steadily holding a palm center offsets aim and stale video clears pose states', () => {
  const { tracking, sample } = simulation();
  const palm = pose('open', 0.12);
  sample(palm, pose('fist'));
  assert.equal(tracking.calibrate(), true);
  for (let index = 0; index < 26; index++) sample(palm, pose('fist'));
  const result = sample(palm, pose('fist'));
  assert.equal(result.calibration, 'done');
  assert.ok(Math.abs(result.x - 0.5) < 0.005);
  assert.ok(Math.abs(result.y - 0.5) < 0.005);
  assert.equal(result.ads, true);
  const stale = tracking.tick(2000);
  assert.equal(stale.tracked, false);
  assert.equal(stale.leftTracked, false);
  assert.equal(stale.ads, false);
});
