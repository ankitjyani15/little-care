import process from 'node:process';
import { publicVercelEnvironment } from './vercel-public-config.mjs';

try {
  publicVercelEnvironment(process.env);
  process.stdout.write('Private cloud deployment configuration validated. No secret values printed.\n');
} catch(error) {
  process.stderr.write('Vercel build stopped: '+(error instanceof Error?error.message:'Invalid public configuration.')+'\n');
  process.exitCode=1;
}
