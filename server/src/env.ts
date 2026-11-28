import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let loadedConfigFile: string | null = null;

function resolveConfigCandidates(): string[] {
  const candidates: string[] = [];
  if (process.env.CONFIG_FILE) {
    candidates.push(path.resolve(process.env.CONFIG_FILE));
  }
  candidates.push(
    path.resolve(__dirname, '../../config.env'), // deploy/config.env (a partir de deploy/app/dist)
    path.resolve(process.cwd(), 'config.env'),   // pasta actual de execução
    path.resolve(__dirname, '../config.env'),    // server/config.env
    path.resolve(__dirname, '../.env')           // server/.env (desenvolvimento)
  );
  return candidates;
}

for (const candidate of resolveConfigCandidates()) {
  if (fs.existsSync(candidate)) {
    dotenv.config({ path: candidate });
    loadedConfigFile = candidate;
    break;
  }
}

export function getLoadedConfigFile(): string | null {
  return loadedConfigFile;
}
