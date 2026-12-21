import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
// Keep the unversioned URL working for tabs opened before this release.
const legacy = 'dist/runtime/hands';
const modelUrl = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const entries = {
  'hand_landmarker.task': 'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1',
  'vision_wasm_internal.js': '4a97e2520ba506c680ecd6ba6acfb146888afa0e2746d57f205352bc6ebb82eb',
  'vision_wasm_internal.wasm': 'f00ec4731faa23b3e714d00e88d4d10e2df5c0a427d3a2b4ae6e3526fdd14ef7',
  'vision_wasm_nosimd_internal.js': '927def7b465c51b86e4b3060f93646aca4e27121f4b8fc0483786e407ea9cf1f',
  'vision_wasm_nosimd_internal.wasm': '3821ea9b1f7fb8c549ef2a064ef5c85750bf375c545a49fd6eea0df44a95f1f4',
};
const revision = createHash('sha256').update(Object.values(entries).join('')).digest('hex').slice(0,16);
const assetPath = `/__shipsite/static/hands-${revision}`;
if (!(await readFile('lib/hand-input.ts','utf8')).includes(`'${assetPath}'`)) {
  throw new Error(`Update the hand runtime path to ${assetPath} before publishing`);
}
const dest = 'dist' + assetPath;
await Promise.all([dest,legacy].map(path => mkdir(path,{recursive:true})));
for (const [name, hash] of Object.entries(entries)) {
  let data;
  if (name.endsWith('.task') && process.env.HAND_MODEL_FILE) {
    data = await readFile(process.env.HAND_MODEL_FILE);
  } else if (name.endsWith('.task')) {
    const response = await fetch(modelUrl,{signal:AbortSignal.timeout(45000)});
    if (!response.ok) throw new Error(`Hand model download: ${response.status}`);
    data = Buffer.from(await response.arrayBuffer());
  } else data = await readFile(`node_modules/@mediapipe/tasks-vision/wasm/${name}`);
  if (createHash('sha256').update(data).digest('hex') !== hash) throw new Error(`Runtime checksum mismatch: ${name}`);
  await Promise.all([dest,legacy].map(path => writeFile(`${path}/${name}`,data)));
}
