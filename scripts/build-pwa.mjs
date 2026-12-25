import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { posix } from 'node:path';
import { URL, fileURLToPath } from 'node:url';
import { build, loadEnv } from 'vite';
import { requireFirebaseConfig } from '../src/services/firebase/config.ts';
import { requireSupabaseConfig } from '../src/services/supabase/config.ts';

const dist = new URL('../dist/', import.meta.url);
const template = await readFile(new URL('../src/pwa/service-worker.js', import.meta.url), 'utf8');

async function assetFiles(directory) {
  const entries = await readdir(new URL(directory, dist), { withFileTypes: true });
  const files = await Promise.all(entries.map(async (entry) => {
    const path = posix.join(directory, entry.name);
    return entry.isDirectory() ? assetFiles(`${path}/`) : [path];
  }));
  return files.flat();
}

const root = fileURLToPath(new URL('../', import.meta.url));
const env = loadEnv('production', root, 'VITE_');
let messagingAsset = null;
if (env.VITE_APP_MODE === 'cloud') {
  requireFirebaseConfig(env); requireSupabaseConfig(env);
  await build({ configFile: false, root, mode: 'production', build: {
    outDir: 'dist', emptyOutDir: false, copyPublicDir: false, minify: true,
    rollupOptions: { input: fileURLToPath(new URL('../src/pwa/fcm-worker.ts', import.meta.url)),
      output: { format: 'iife', inlineDynamicImports: true, entryFileNames: 'assets/fcm-worker-[hash].js', name: 'LittleCareFcm' } },
  } });
  const workerFiles = (await assetFiles('assets/')).filter(file => /^assets\/fcm-worker-[^/]+\.js$/.test(file));
  if (workerFiles.length !== 1) throw new Error('Expected exactly one Firebase worker bundle.');
  messagingAsset = '/'+workerFiles[0];
}
const files = ['index.html', 'manifest.webmanifest', ...(await assetFiles('assets/')), ...(await assetFiles('icons/'))].sort();
const hash = createHash('sha256').update(template);
for (const file of files) hash.update(file).update(await readFile(new URL(file, dist)));
const version = `little-care-shell-${hash.digest('hex').slice(0, 20)}`;
const worker = template.replace("'__LITTLE_CARE_FCM_WORKER__'", JSON.stringify(messagingAsset)).replace("'__LITTLE_CARE_CACHE__'", JSON.stringify(version)).replace("'__LITTLE_CARE_FILES__'", JSON.stringify(files.map((file) => `/${file}`)));
await writeFile(new URL('sw.js', dist), worker);

