// Copies kuromoji's Japanese dictionary (~17 MB, gzipped .dat files) into public/
// so the app can download it on demand. Runs before dev and build; the copy is not committed.
import { cpSync, existsSync, mkdirSync, readdirSync } from 'node:fs';

const from = 'node_modules/kuromoji/dict';
const to = 'public/kuromoji';
if (!existsSync(from)) {
  console.error(`kuromoji dictionary not found at ${from} — run npm install`);
  process.exit(1);
}
mkdirSync(to, { recursive: true });
cpSync(from, to, { recursive: true });
console.log(`copied ${readdirSync(to).length} dictionary files to ${to}`);
