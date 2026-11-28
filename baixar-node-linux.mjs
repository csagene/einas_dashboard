import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const CACHE_DIR = path.join(__dirname, '.cache-runtime');
const EXTRACT_DIR = path.join(CACHE_DIR, 'node-linux-x64');
const BASE_URL = 'https://nodejs.org/dist/latest-v20.x';

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

async function main() {
  fs.mkdirSync(CACHE_DIR, { recursive: true });

  console.log('[Runtime] A consultar última versão estável Node.js 20 LTS para Linux x64...');
  const sumsRes = await fetch(`${BASE_URL}/SHASUMS256.txt`);
  if (!sumsRes.ok) {
    throw new Error(`Falha ao consultar ${BASE_URL}/SHASUMS256.txt (HTTP ${sumsRes.status})`);
  }
  const sumsText = await sumsRes.text();
  const match = sumsText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => /node-v20\.\d+\.\d+-linux-x64\.tar\.gz$/.test(l));

  if (!match) {
    throw new Error('Não foi encontrado o pacote linux-x64.tar.gz em SHASUMS256.txt');
  }

  const [expectedSha, filename] = match.split(/\s+/);
  const version = filename.replace(/^node-/, '').replace(/-linux-x64\.tar\.gz$/, '');
  const archivePath = path.join(CACHE_DIR, filename);

  if (fs.existsSync(archivePath) && sha256File(archivePath) === expectedSha) {
    console.log(`[Runtime] Arquivo já em cache e verificado: ${filename}`);
  } else {
    console.log(`[Runtime] A transferir ${BASE_URL}/${filename} ...`);
    const dlRes = await fetch(`${BASE_URL}/${filename}`);
    if (!dlRes.ok) {
      throw new Error(`Falha ao transferir ${filename} (HTTP ${dlRes.status})`);
    }
    const buf = Buffer.from(await dlRes.arrayBuffer());
    fs.writeFileSync(archivePath, buf);
    const actualSha = sha256File(archivePath);
    if (actualSha !== expectedSha) {
      fs.rmSync(archivePath, { force: true });
      throw new Error(`SHA-256 inválido! Esperado ${expectedSha}, obtido ${actualSha}`);
    }
    console.log(`[Runtime] Download concluído e SHA-256 verificado (${(buf.length / 1024 / 1024).toFixed(1)} MB).`);
  }

  const topDir = filename.replace(/\.tar\.gz$/, '');
  const tmpExtract = path.join(CACHE_DIR, '_tmp_extract');
  fs.rmSync(tmpExtract, { recursive: true, force: true });
  fs.mkdirSync(tmpExtract, { recursive: true });

  console.log('[Runtime] A extrair binário portátil bin/node para Linux x64...');
  execFileSync('tar', ['-xzf', archivePath, '-C', tmpExtract, `${topDir}/bin/node`, `${topDir}/LICENSE`], {
    stdio: 'inherit',
  });

  fs.rmSync(EXTRACT_DIR, { recursive: true, force: true });
  fs.mkdirSync(path.join(EXTRACT_DIR, 'bin'), { recursive: true });
  fs.copyFileSync(path.join(tmpExtract, topDir, 'bin', 'node'), path.join(EXTRACT_DIR, 'bin', 'node'));
  fs.copyFileSync(path.join(tmpExtract, topDir, 'LICENSE'), path.join(EXTRACT_DIR, 'LICENSE'));
  fs.writeFileSync(path.join(EXTRACT_DIR, 'VERSION.txt'), `${version} (linux-x64)\n`, 'utf8');
  fs.rmSync(tmpExtract, { recursive: true, force: true });

  // Validar assinatura ELF 64-bit x86-64 (0x7F 'E' 'L' 'F', class=2 [64-bit], machine=0x3E [x86-64])
  const nodeBinPath = path.join(EXTRACT_DIR, 'bin', 'node');
  const fd = fs.openSync(nodeBinPath, 'r');
  const hdr = Buffer.alloc(20);
  fs.readSync(fd, hdr, 0, 20, 0);
  fs.closeSync(fd);
  const isElf64X64 =
    hdr[0] === 0x7f &&
    hdr[1] === 0x45 &&
    hdr[2] === 0x4c &&
    hdr[3] === 0x46 &&
    hdr[4] === 2 &&
    hdr.readUInt16LE(18) === 0x3e;

  if (!isElf64X64) {
    throw new Error('O binário extraído não é um executável Linux ELF 64-bit x86-64 válido!');
  }

  const stat = fs.statSync(nodeBinPath);
  console.log(`[Runtime] Pronto! Node.js ${version} Linux x64 ELF verificado (${(stat.size / 1024 / 1024).toFixed(1)} MB) em:`);
  console.log(`          ${EXTRACT_DIR}`);
}

main().catch((err) => {
  console.error('[Erro]', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
