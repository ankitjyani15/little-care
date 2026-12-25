import process from 'node:process';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { spawnSync } from 'node:child_process';
import { URL, fileURLToPath } from 'node:url';
import { publicVercelEnvironment } from './vercel-public-config.mjs';

// Invoked by the owner AFTER interactive vercel link. Values are public,
// explicitly allowlisted and overwritten only in the linked Production environment.
try {
  const root=new URL('../',import.meta.url);
  const project=JSON.parse(readFileSync(new URL('.vercel/project.json',root),'utf8'));
  if(typeof project.projectId!=='string'||!project.projectId||typeof project.orgId!=='string'||!project.orgId)
    throw new Error('Run npx vercel link in this project first.');
  const local=parseEnv(readFileSync(new URL('.env.local',root),'utf8').replace(/^\uFEFF/,''));
  const values=publicVercelEnvironment(local);
  // npm supplies its CLI JS entry point to npm-run scripts, avoiding shell interpolation
  // of values or using Windows .cmd wrappers with a constructed command line.
  if(!process.env.npm_execpath) throw new Error('Run this with npm run vercel:env.');
  process.stdout.write('Uploading '+Object.keys(values).length+' public variables to linked Vercel Production project.\n');
  for(const [name,value] of Object.entries(values)){
    const result=spawnSync(process.execPath,[
      process.env.npm_execpath,'exec','--yes','--package=vercel','--','vercel','env','add',name,
      '--environment','production','--value',value,'--no-sensitive','--yes','--force',
    ], {cwd:fileURLToPath(root),stdio:'inherit'});
    if(result.status!==0) throw new Error('Upload stopped at '+name+'. Check the linked project and CLI login; rerun to finish.');
  }
  process.stdout.write('Public Vercel Production variables configured. Server secrets were not uploaded.\n');
} catch(error) {
  process.stderr.write((error instanceof Error?error.message:'Vercel setup failed.')+'\n');
  process.exitCode=1;
}

