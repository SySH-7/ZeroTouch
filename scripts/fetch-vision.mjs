import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const target = join(root, 'public/vision');
const wasm = join(target, 'wasm');
const model = join(target, 'hand_landmarker.task');
const expected = 'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1';
const source = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const require = createRequire(import.meta.url);
const packageWasm = join(dirname(require.resolve('@mediapipe/tasks-vision')), 'wasm');
const runtime = [
  'vision_wasm_internal.js',
  'vision_wasm_internal.wasm',
  'vision_wasm_nosimd_internal.js',
  'vision_wasm_nosimd_internal.wasm',
];
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

await mkdir(wasm, { recursive: true });
let cached = await readFile(model).catch(error => {
  if (error.code === 'ENOENT') return null;
  throw error;
});
if (!cached || hash(cached) !== expected) {
  const response = await fetch(source, { signal: AbortSignal.timeout(45000) });
  if (!response.ok) throw new Error(`MediaPipe model download failed (HTTP ${response.status}).`);
  cached = Buffer.from(await response.arrayBuffer());
  if (hash(cached) !== expected) throw new Error('MediaPipe model SHA-256 verification failed.');
  const temporary = `${model}.${process.pid}.tmp`;
  try {
    await writeFile(temporary, cached);
    await rename(temporary, model);
  } finally {
    await rm(temporary, { force: true });
  }
}
await Promise.all(runtime.map(name => copyFile(join(packageWasm, name), join(wasm, name))));
await copyFile(join(root, 'docs/licenses/mediapipe-apache-2.0.txt'), join(target, 'LICENSE.txt'));
await writeFile(join(target, 'NOTICE.txt'), `MediaPipe Tasks Vision and Hand Landmarker
Copyright The MediaPipe Authors
Apache License, Version 2.0
https://github.com/google-ai-edge/mediapipe

Official unmodified Hand Landmarker model (float16/1):
${source}
SHA-256: ${expected}
`);
console.log('MediaPipe runtime and verified model are available under public/vision/.');
