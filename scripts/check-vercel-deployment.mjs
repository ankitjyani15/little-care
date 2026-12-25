import process from 'node:process';
import { URL } from 'node:url';

// Public static-file probe; no login, medicines, FCM registration, or account credentials.
try {
  const url=new URL(process.argv[2]??'');
  if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||url.pathname!=='/')
    throw new Error('Provide the stable HTTPS production app URL (root path).');
  async function get(path) {
    const response=await globalThis.fetch(new URL(path,url),{
      redirect:'error',cache:'no-store',signal:globalThis.AbortSignal.timeout(15_000),
    });
    if(!response.ok) throw new Error(path+' returned HTTP '+response.status+'. Use the public production domain.');
    return response;
  }
  const page=await get('/');
  const html=await page.text();
  if(!html.includes('id="root"')||!html.includes('manifest.webmanifest')) throw new Error('Unexpected app shell.');
  const manifest=await (await get('/manifest.webmanifest')).json();
  if(manifest.name!=='Little Care'||manifest.scope!=='/'||manifest.display!=='standalone') throw new Error('PWA manifest is incorrect.');
  const workerResponse=await get('/sw.js');
  const cache=workerResponse.headers.get('cache-control')??'';
  if(!cache.includes('no-cache')&&!cache.includes('no-store')) throw new Error('Service worker must not be cached indefinitely.');
  const worker=await workerResponse.text();
  const fcmAsset=worker.match(/const FCM_WORKER = "(\/assets\/fcm-worker-[^"]+\.js)"/)?.[1];
  if(!fcmAsset||worker.includes('__LITTLE_CARE_CACHE__')) throw new Error('Cloud Firebase worker was not generated.');
  const bundle=await get(fcmAsset);
  await bundle.body?.cancel();
  process.stdout.write('HTTPS app shell, standalone manifest, uncached root worker and Firebase worker asset verified.\n');
  process.stdout.write('Private login, cloud CRUD and Android notification delivery still require device testing.\n');
} catch(error) {
  process.stderr.write('Deployment preflight failed: '+(error instanceof Error?error.message:'Unknown error.')+'\n');
  process.exitCode=1;
}
