import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ROOT = __dirname;
const CLIENT_DIST = path.join(ROOT, 'client', 'dist');
const SERVER_DIST = path.join(ROOT, 'server', 'dist');
const SERVER_PKG_PATH = path.join(ROOT, 'server', 'package.json');
const CACHED_NODE_LINUX = path.join(ROOT, '.cache-runtime', 'node-linux-x64');

const DEPLOY_DIR = path.join(ROOT, 'deploy');
const DEPLOY_PUBLIC = path.join(DEPLOY_DIR, 'public');
const DEPLOY_APP = path.join(DEPLOY_DIR, 'app');
const DEPLOY_APP_DIST = path.join(DEPLOY_APP, 'dist');
const DEPLOY_RUNTIME_NODE = path.join(DEPLOY_DIR, 'runtime', 'node');
const DEPLOY_LOGS = path.join(DEPLOY_DIR, 'logs');
const TAR_OUTPUT_NAME = 'inas-monitoria-pagamentos-linux-x64.tar.gz';
const TAR_OUTPUT_PATH = path.join(DEPLOY_DIR, TAR_OUTPUT_NAME);

const resetConfig = process.argv.includes('--reset-config');
const skipTar = process.argv.includes('--no-tar');

function ensureBuildExists() {
  if (!fs.existsSync(path.join(CLIENT_DIST, 'index.html'))) {
    console.error('[Erro] Frontend não compilado. Execute primeiro: npm run build');
    process.exit(1);
  }
  if (!fs.existsSync(path.join(SERVER_DIST, 'index.js'))) {
    console.error('[Erro] Backend não compilado. Execute primeiro: npm run build');
    process.exit(1);
  }
}

function copyDirClean(src, dest) {
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });
  fs.cpSync(src, dest, { recursive: true });
}

function writeTextFile(filePath, content, eol = '\n') {
  const normalized = content.replace(/\r?\n/g, eol);
  fs.writeFileSync(filePath, normalized, 'utf8');
}

function buildConfigEnvContent() {
  return `# ============================================================================
# INAS, IP — Sistema de Monitoria de Pagamentos
# Ficheiro de Configuração da Base de Dados Oracle e do Servidor Web
# ============================================================================
# Edite os valores abaixo conforme o ambiente (Desenvolvimento / Produção)
# e reinicie o serviço:
#   Linux:   ./parar.sh && ./iniciar.sh
#   Windows: parar.bat  e  iniciar.bat
# ============================================================================

# --- Ligação à Base de Dados Oracle (Modo Thin, sem Oracle Instant Client) ---
ORACLE_HOST=172.31.4.7
ORACLE_PORT=1521
ORACLE_SERVICE=INASDEV2
ORACLE_USER=inas
ORACLE_PASSWORD=inas
ORACLE_SCHEMA=INAS

# --- Pool de Ligações Oracle ---
ORACLE_POOL_MIN=6
ORACLE_POOL_MAX=16

# --- Servidor Web (Frontend + API na mesma porta) ---
HOST=0.0.0.0
PORT=8762
CACHE_TTL_SECONDS=120
NODE_ENV=production
`;
}

function buildIniciarBat() {
  return `@echo off
setlocal EnableExtensions
chcp 65001 >nul
title INAS, IP - Sistema de Monitoria de Pagamentos

set "BASE_DIR=%~dp0"
set "CONFIG_FILE=%BASE_DIR%config.env"
set "PUBLIC_DIR=%BASE_DIR%public"

echo ============================================================
echo   INAS, IP - Sistema de Monitoria de Pagamentos
echo ============================================================
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo [ERRO] Node.js nao foi encontrado no Windows.
  echo Nota: o runtime embutido em runtime\\node\\bin\\node destina-se a servidores Linux x64.
  echo Para executar em Windows, instale Node.js 18+: https://nodejs.org/
  echo.
  pause
  exit /b 1
)

if not exist "%CONFIG_FILE%" (
  if exist "%BASE_DIR%config.env.exemplo" (
    copy /Y "%BASE_DIR%config.env.exemplo" "%CONFIG_FILE%" >nul
    echo [Aviso] config.env criado a partir de config.env.exemplo.
    echo         Verifique os dados da base de dados Oracle em config.env.
    echo.
  )
)

set "PORT=8762"
if exist "%CONFIG_FILE%" (
  for /f "usebackq eol=# tokens=1,* delims==" %%A in ("%CONFIG_FILE%") do (
    if /I "%%~A"=="PORT" set "PORT=%%~B"
  )
)
set "PORT=%PORT: =%"

if not exist "%BASE_DIR%app\\node_modules" (
  echo A instalar dependencias de producao em app\\node_modules...
  pushd "%BASE_DIR%app"
  call npm.cmd install --omit=dev --no-audit --no-fund
  popd
  if errorlevel 1 (
    echo [ERRO] Falha ao instalar dependencias.
    pause
    exit /b 1
  )
)

for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":%PORT% " ^| findstr "LISTENING"') do (
  echo A encerrar instancia anterior na porta %PORT% ^(PID %%a^)...
  taskkill /F /PID %%a >nul 2>&1
)

echo Configuracao: %CONFIG_FILE%
echo A iniciar aplicacao em http://localhost:%PORT% ...
echo ^(Pressione CTRL+C para encerrar ou execute parar.bat^)
echo.

if /I not "%~1"=="--no-browser" if /I not "%~1"=="/sem-navegador" (
  start "" cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:%PORT%"
)

cd /d "%BASE_DIR%"
node "%BASE_DIR%app\\dist\\index.js"
if errorlevel 1 (
  echo.
  echo [ERRO] O servidor encerrou com erro. Verifique a configuracao em config.env.
  pause
)
endlocal
`;
}

function buildPararBat() {
  return `@echo off
setlocal EnableExtensions
chcp 65001 >nul
title INAS, IP - Encerrar Monitoria de Pagamentos

set "BASE_DIR=%~dp0"
set "CONFIG_FILE=%BASE_DIR%config.env"
set "PORT=8762"

if exist "%CONFIG_FILE%" (
  for /f "usebackq eol=# tokens=1,* delims==" %%A in ("%CONFIG_FILE%") do (
    if /I "%%~A"=="PORT" set "PORT=%%~B"
  )
)
set "PORT=%PORT: =%"

set "FOUND=0"
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":%PORT% " ^| findstr "LISTENING"') do (
  set "FOUND=1"
  echo A encerrar processo na porta %PORT% ^(PID %%a^)...
  taskkill /F /PID %%a >nul 2>&1
)

if "%FOUND%"=="1" (
  echo Sistema encerrado com sucesso.
) else (
  echo Nenhuma instancia em execucao na porta %PORT%.
)
echo.
pause
endlocal
`;
}

function buildIniciarSh() {
  return `#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "\${BASH_SOURCE[0]}")" && pwd)"
export CONFIG_FILE="\$SCRIPT_DIR/config.env"
export PUBLIC_DIR="\$SCRIPT_DIR/public"
PID_FILE="\$SCRIPT_DIR/servidor.pid"
LOG_DIR="\$SCRIPT_DIR/logs"
LOG_FILE="\$LOG_DIR/servidor.log"
BUNDLED_NODE="\$SCRIPT_DIR/runtime/node/bin/node"

# 1. Resolver o runtime Node.js portátil embutido (não exige Node instalado no servidor!)
if [[ -f "\$BUNDLED_NODE" ]]; then
  if [[ ! -x "\$BUNDLED_NODE" ]]; then
    chmod +x "\$BUNDLED_NODE" || true
  fi
  NODE_BIN="\$BUNDLED_NODE"
elif command -v node >/dev/null 2>&1; then
  NODE_BIN="$(command -v node)"
else
  echo "[ERRO] Runtime Node.js não encontrado em \$BUNDLED_NODE nem no PATH do sistema." >&2
  exit 1
fi

# 2. Garantir ficheiro de configuração config.env ao lado do script
if [[ ! -f "\$CONFIG_FILE" && -f "\$SCRIPT_DIR/config.env.exemplo" ]]; then
  cp "\$SCRIPT_DIR/config.env.exemplo" "\$CONFIG_FILE"
  echo "[Aviso] config.env criado a partir de config.env.exemplo."
  echo "        Ajuste os dados da base de dados Oracle em \$CONFIG_FILE."
fi

# 3. Ler porta e base de dados de config.env (tolerante a finais de linha Windows CRLF)
ler_cfg() {
  local key="\$1"
  local def="\$2"
  if [[ -f "\$CONFIG_FILE" ]]; then
    local val
    val="$(grep -E "^\${key}=" "\$CONFIG_FILE" | tail -n 1 | cut -d '=' -f 2- | tr -d '[:space:]\\r' || true)"
    if [[ -n "\$val" ]]; then
      echo "\$val"
      return
    fi
  fi
  echo "\$def"
}

PORT="$(ler_cfg PORT 8762)"
ORACLE_HOST="$(ler_cfg ORACLE_HOST 172.31.4.7)"
ORACLE_PORT="$(ler_cfg ORACLE_PORT 1521)"
ORACLE_SERVICE="$(ler_cfg ORACLE_SERVICE INASDEV2)"

if [[ ! -d "\$SCRIPT_DIR/app/node_modules" ]]; then
  echo "[ERRO] Pasta app/node_modules ausente. Copie o pacote completo de deploy." >&2
  exit 1
fi

mkdir -p "\$LOG_DIR"

# Modo foreground (recomendado para systemd / supervisor)
if [[ "\${1:-}" == "--foreground" ]]; then
  cd "\$SCRIPT_DIR"
  exec "\$NODE_BIN" "\$SCRIPT_DIR/app/dist/index.js"
fi

# 4. Parar instância anterior se já estiver em execução
if [[ -f "\$PID_FILE" ]]; then
  OLD_PID="$(cat "\$PID_FILE" || true)"
  if [[ -n "\$OLD_PID" ]] && kill -0 "\$OLD_PID" 2>/dev/null; then
    echo "A encerrar instancia anterior (PID \$OLD_PID)..."
    kill "\$OLD_PID" || true
    for _ in 1 2 3 4 5; do
      if ! kill -0 "\$OLD_PID" 2>/dev/null; then
        break
      fi
      sleep 1
    done
    if kill -0 "\$OLD_PID" 2>/dev/null; then
      kill -9 "\$OLD_PID" || true
    fi
  fi
  rm -f "\$PID_FILE"
fi

# 5. Iniciar em segundo plano (independente do terminal SSH)
cd "\$SCRIPT_DIR"
nohup "\$NODE_BIN" "\$SCRIPT_DIR/app/dist/index.js" >> "\$LOG_FILE" 2>&1 &
NEW_PID=$!
echo "\$NEW_PID" > "\$PID_FILE"

sleep 2
if kill -0 "\$NEW_PID" 2>/dev/null; then
  NODE_VER="$("\$NODE_BIN" -v 2>/dev/null || echo 'embutido')"
  echo "============================================================"
  echo "  INAS, IP - Sistema de Monitoria de Pagamentos"
  echo "  Estado:   EM EXECUCAO (PID \$NEW_PID)"
  echo "  URL:      http://localhost:\$PORT"
  echo "  Oracle:   \${ORACLE_HOST}:\${ORACLE_PORT}/\${ORACLE_SERVICE}"
  echo "  Config:   \$CONFIG_FILE"
  echo "  Runtime:  \$NODE_BIN (\$NODE_VER)"
  echo "  Log:      \$LOG_FILE"
  echo "============================================================"
  echo "Comandos uteis:  ./estado.sh  |  ./parar.sh  |  tail -f logs/servidor.log"
else
  echo "[ERRO] O servidor nao conseguiu iniciar. Ultimas linhas do log:" >&2
  tail -n 25 "\$LOG_FILE" >&2 || true
  rm -f "\$PID_FILE"
  exit 1
fi
`;
}

function buildPararSh() {
  return `#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "\${BASH_SOURCE[0]}")" && pwd)"
PID_FILE="\$SCRIPT_DIR/servidor.pid"
CONFIG_FILE="\$SCRIPT_DIR/config.env"

PORT="8762"
if [[ -f "\$CONFIG_FILE" ]]; then
  CFG_PORT="$(grep -E '^PORT=' "\$CONFIG_FILE" | tail -n 1 | cut -d '=' -f 2- | tr -d '[:space:]\\r' || true)"
  if [[ -n "\$CFG_PORT" ]]; then
    PORT="\$CFG_PORT"
  fi
fi

STOPPED=0
if [[ -f "\$PID_FILE" ]]; then
  PID="$(cat "\$PID_FILE" || true)"
  if [[ -n "\$PID" ]] && kill -0 "\$PID" 2>/dev/null; then
    echo "A encerrar servidor INAS (PID \$PID)..."
    kill "\$PID"
    for _ in 1 2 3 4 5; do
      if ! kill -0 "\$PID" 2>/dev/null; then
        break
      fi
      sleep 1
    done
    if kill -0 "\$PID" 2>/dev/null; then
      kill -9 "\$PID" || true
    fi
    echo "Servidor encerrado com sucesso."
    STOPPED=1
  else
    echo "Processo (PID \${PID:-desconhecido}) ja nao estava em execucao."
  fi
  rm -f "\$PID_FILE"
fi

if [[ "\$STOPPED" -eq 0 ]]; then
  if command -v fuser >/dev/null 2>&1 && fuser "\${PORT}/tcp" >/dev/null 2>&1; then
    echo "A encerrar processo a escutar na porta \$PORT..."
    fuser -k "\${PORT}/tcp" >/dev/null 2>&1 || true
    echo "Porta \$PORT libertada."
  else
    echo "Nenhuma instancia em execucao na porta \$PORT."
  fi
fi
`;
}

function buildEstadoSh() {
  return `#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "\${BASH_SOURCE[0]}")" && pwd)"
PID_FILE="\$SCRIPT_DIR/servidor.pid"
CONFIG_FILE="\$SCRIPT_DIR/config.env"
LOG_FILE="\$SCRIPT_DIR/logs/servidor.log"
BUNDLED_NODE="\$SCRIPT_DIR/runtime/node/bin/node"

PORT="8762"
if [[ -f "\$CONFIG_FILE" ]]; then
  CFG_PORT="$(grep -E '^PORT=' "\$CONFIG_FILE" | tail -n 1 | cut -d '=' -f 2- | tr -d '[:space:]\\r' || true)"
  if [[ -n "\$CFG_PORT" ]]; then
    PORT="\$CFG_PORT"
  fi
fi

echo "============================================================"
echo "  INAS, IP - Estado do Sistema de Monitoria de Pagamentos"
echo "============================================================"
if [[ -x "\$BUNDLED_NODE" ]]; then
  echo "Runtime embutido: \$BUNDLED_NODE ($("\$BUNDLED_NODE" -v 2>/dev/null || echo 'ok'))"
else
  echo "Runtime embutido: ausente (usa node do sistema)"
fi
echo "Configuracao:     \$CONFIG_FILE"
echo "Porta configurada: \$PORT"

if [[ -f "\$PID_FILE" ]]; then
  PID="$(cat "\$PID_FILE" || true)"
  if [[ -n "\$PID" ]] && kill -0 "\$PID" 2>/dev/null; then
    echo "Processo:         ACTIVO (PID \$PID)"
  else
    echo "Processo:         PARADO (servidor.pid obsoleto)"
  fi
else
  echo "Processo:         PARADO (sem servidor.pid)"
fi

if command -v curl >/dev/null 2>&1; then
  echo ""
  echo "Teste de saude (http://127.0.0.1:\${PORT}/api/health):"
  curl -fsS --max-time 5 "http://127.0.0.1:\${PORT}/api/health" || echo "Sem resposta na porta \$PORT"
  echo ""
fi

if [[ -f "\$LOG_FILE" ]]; then
  echo ""
  echo "Ultimas 10 linhas do log (\$LOG_FILE):"
  tail -n 10 "\$LOG_FILE"
fi
`;
}

function buildSystemdExample() {
  return `# Exemplo de servico systemd para arranque automatico no Linux
# 1. Ajuste User, WorkingDirectory e ExecStart para o caminho onde descompactou o pacote
# 2. Copie para: /etc/systemd/system/inas-monitoria.service
# 3. Active com:
#      sudo systemctl daemon-reload
#      sudo systemctl enable --now inas-monitoria
#      sudo systemctl status inas-monitoria

[Unit]
Description=INAS, IP - Sistema de Monitoria de Pagamentos
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=inas
WorkingDirectory=/opt/inas-monitoria-pagamentos
ExecStart=/opt/inas-monitoria-pagamentos/iniciar.sh --foreground
Restart=always
RestartSec=5
StandardOutput=append:/opt/inas-monitoria-pagamentos/logs/servidor.log
StandardError=append:/opt/inas-monitoria-pagamentos/logs/servidor.log

[Install]
WantedBy=multi-user.target
`;
}

function buildReadmeTxt() {
  return `==============================================================================
  INAS, IP — Sistema de Monitoria de Pagamentos
  Pacote Auto-Contido para Servidor Linux 64-bit (Porta 8762)
==============================================================================

ESTE PACOTE É 100% AUTO-CONTIDO PARA LINUX 64-BIT:
  - NÃO precisa instalar Node.js no servidor (já inclui runtime portátil em runtime/node/)
  - NÃO precisa instalar Oracle Instant Client (driver Oracle em modo Thin)
  - NÃO precisa de acesso à Internet no servidor de produção
  - Funciona em paralelo com o Java 8 já instalado no servidor (sem conflitos)

------------------------------------------------------------------------------
1. INSTALAÇÃO RÁPIDA NO SERVIDOR LINUX (Ubuntu 20+/RHEL 8+/Rocky/Oracle Linux/Debian 11+)
------------------------------------------------------------------------------
  Passo 1: Copie o arquivo "${TAR_OUTPUT_NAME}" para o servidor Linux (ex: /opt/).

  Passo 2: Descompacte no servidor:
      cd /opt
      tar -xzf ${TAR_OUTPUT_NAME}
      cd inas-monitoria-pagamentos

  Passo 3: Configure a ligação à base de dados Oracle e a porta (8762) em "config.env":
      nano config.env

      Campos principais:
        ORACLE_HOST=172.31.4.7
        ORACLE_PORT=1521
        ORACLE_SERVICE=INASDEV2
        ORACLE_USER=inas
        ORACLE_PASSWORD=inas
        ORACLE_SCHEMA=INAS
        PORT=8762

  Passo 4: Inicie o sistema:
      ./iniciar.sh

      (Caso tenha copiado os ficheiros sem usar o .tar.gz, dê permissões primeiro:
       chmod +x iniciar.sh parar.sh estado.sh runtime/node/bin/node)

  Passo 5: Verifique o estado e os registos:
      ./estado.sh
      tail -f logs/servidor.log

  Passo 6: Para parar o serviço:
      ./parar.sh

------------------------------------------------------------------------------
2. ARRANQUE AUTOMÁTICO NO BOOT (SYSTEMD — OPCIONAL)
------------------------------------------------------------------------------
  Consulte o modelo incluído em "inas-monitoria.service.exemplo" para registar
  como serviço Linux permanente (sudo systemctl enable --now inas-monitoria).

------------------------------------------------------------------------------
3. CONTEÚDO DO PACOTE
------------------------------------------------------------------------------
  config.env                      -> Configuração da BD Oracle e porta (8762)
  config.env.exemplo              -> Modelo de referência
  iniciar.sh                      -> Arranca a aplicação em segundo plano (Linux)
  parar.sh                        -> Encerra a aplicação (Linux)
  estado.sh                       -> Verifica processo, ligação Oracle e logs (Linux)
  inas-monitoria.service.exemplo  -> Modelo de serviço systemd (Linux)
  iniciar.bat / parar.bat         -> Scripts equivalentes para testes em Windows
  runtime/node/bin/node           -> Runtime Node.js 20 LTS portátil para Linux x64
  public/                         -> Pacote compilado do Frontend (HTML/JS/CSS)
  app/                            -> Pacote compilado do Backend + node_modules
  logs/                           -> Registos de execução (servidor.log)

------------------------------------------------------------------------------
4. ACESSO PELA REDE / FIREWALL
------------------------------------------------------------------------------
  - Libere a porta TCP 8762 na firewall do servidor (ex: ufw allow 8762/tcp ou
    firewall-cmd --permanent --add-port=8762/tcp && firewall-cmd --reload).
  - Painel Web:    http://<IP-DO-SERVIDOR>:8762
  - Saúde da BD:   http://<IP-DO-SERVIDOR>:8762/api/health
`;
}

// ============================================================================
// Gerador POSIX USTAR + PAX .tar.gz em Node puro (preserva chmod 0755 no Linux!)
// ============================================================================
function padOctal(value, length) {
  const oct = Math.floor(value).toString(8);
  const padded = oct.padStart(length - 1, '0').slice(-(length - 1));
  return padded + '\0';
}

function makeTarHeader(name, size, mode, mtimeSec, typeflag) {
  const header = Buffer.alloc(512, 0);
  const nameBytes = Buffer.from(name, 'utf8');
  nameBytes.copy(header, 0, 0, Math.min(nameBytes.length, 100));
  header.write(padOctal(mode, 8), 100, 8, 'ascii');
  header.write(padOctal(0, 8), 108, 8, 'ascii'); // uid
  header.write(padOctal(0, 8), 116, 8, 'ascii'); // gid
  header.write(padOctal(size, 12), 124, 12, 'ascii');
  header.write(padOctal(mtimeSec, 12), 136, 12, 'ascii');
  header.fill(0x20, 148, 156); // checksum placeholder (spaces)
  header.write(typeflag, 156, 1, 'ascii');
  header.write('ustar\0', 257, 6, 'ascii');
  header.write('00', 263, 2, 'ascii');
  header.write('inas', 265, 4, 'ascii');
  header.write('inas', 297, 4, 'ascii');

  let sum = 0;
  for (let i = 0; i < 512; i++) sum += header[i];
  header.write(sum.toString(8).padStart(6, '0') + '\0 ', 148, 8, 'ascii');
  return header;
}

function makePaxPathRecord(fullPath) {
  const body = ` path=${fullPath}\n`;
  let len = Buffer.byteLength(body, 'utf8') + 1;
  while (true) {
    const candidate = `${len}${body}`;
    const actual = Buffer.byteLength(candidate, 'utf8');
    if (actual === len) return Buffer.from(candidate, 'utf8');
    len = actual;
  }
}

function isExecutableArchiveEntry(relPosixPath) {
  return (
    relPosixPath.endsWith('.sh') ||
    relPosixPath === 'runtime/node/bin/node'
  );
}

async function createLinuxTarGz(sourceDir, outFile, rootFolderName) {
  const entries = [];
  function walk(absDir, relDir) {
    const dirents = fs.readdirSync(absDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const d of dirents) {
      if (relDir === '' && (d.name === TAR_OUTPUT_NAME || d.name === 'servidor.pid')) continue;
      if (relDir === 'logs' && d.name.endsWith('.log')) continue;

      const absPath = path.join(absDir, d.name);
      const relPosix = relDir ? `${relDir}/${d.name}` : d.name;
      if (d.isDirectory()) {
        entries.push({ type: 'dir', absPath, relPosix });
        walk(absPath, relPosix);
      } else if (d.isFile()) {
        entries.push({ type: 'file', absPath, relPosix });
      }
    }
  }
  walk(sourceDir, '');

  const outStream = fs.createWriteStream(outFile);
  const gzip = zlib.createGzip({ level: 6 });
  gzip.pipe(outStream);

  let streamError = null;
  const onErr = (err) => {
    streamError = err;
  };
  gzip.on('error', onErr);
  outStream.on('error', onErr);

  const writeChunk = (buf) =>
    new Promise((resolve, reject) => {
      if (streamError) return reject(streamError);
      if (gzip.write(buf)) return resolve();
      gzip.once('drain', () => {
        if (streamError) reject(streamError);
        else resolve();
      });
    });

  const nowSec = Math.floor(Date.now() / 1000);

  // Directório raiz
  await writeChunk(makeTarHeader(`${rootFolderName}/`, 0, 0o755, nowSec, '5'));

  let fileCount = 0;
  for (const entry of entries) {
    const archivePath = `${rootFolderName}/${entry.relPosix}${entry.type === 'dir' ? '/' : ''}`;
    const stat = fs.statSync(entry.absPath);
    const mtimeSec = Math.floor(stat.mtimeMs / 1000);
    const mode =
      entry.type === 'dir'
        ? 0o755
        : isExecutableArchiveEntry(entry.relPosix)
          ? 0o755
          : 0o644;

    if (Buffer.byteLength(archivePath, 'utf8') > 99) {
      const paxData = makePaxPathRecord(archivePath);
      const paxName = `PaxHeaders/${path.basename(entry.relPosix).slice(0, 80)}`;
      await writeChunk(makeTarHeader(paxName, paxData.length, 0o644, mtimeSec, 'x'));
      await writeChunk(paxData);
      const paxPad = (512 - (paxData.length % 512)) % 512;
      if (paxPad > 0) await writeChunk(Buffer.alloc(paxPad, 0));
    }

    const headerName =
      Buffer.byteLength(archivePath, 'utf8') > 99
        ? archivePath.slice(-99)
        : archivePath;

    if (entry.type === 'dir') {
      await writeChunk(makeTarHeader(headerName, 0, mode, mtimeSec, '5'));
    } else {
      await writeChunk(makeTarHeader(headerName, stat.size, mode, mtimeSec, '0'));
      const data = fs.readFileSync(entry.absPath);
      await writeChunk(data);
      const pad = (512 - (stat.size % 512)) % 512;
      if (pad > 0) await writeChunk(Buffer.alloc(pad, 0));
      fileCount++;
    }
  }

  // Fim de arquivo TAR (dois blocos de 512 bytes a zero)
  await writeChunk(Buffer.alloc(1024, 0));

  await new Promise((resolve, reject) => {
    if (streamError) return reject(streamError);
    outStream.once('finish', () => {
      if (streamError) reject(streamError);
      else resolve();
    });
    gzip.end();
  });

  return { fileCount, sizeBytes: fs.statSync(outFile).size };
}

async function main() {
  ensureBuildExists();

  fs.mkdirSync(DEPLOY_DIR, { recursive: true });
  fs.mkdirSync(DEPLOY_APP, { recursive: true });
  fs.mkdirSync(DEPLOY_LOGS, { recursive: true });

  console.log('[Deploy] A copiar pacote compilado do Frontend -> deploy/public ...');
  copyDirClean(CLIENT_DIST, DEPLOY_PUBLIC);

  console.log('[Deploy] A copiar pacote compilado do Backend  -> deploy/app/dist ...');
  copyDirClean(SERVER_DIST, DEPLOY_APP_DIST);

  if (fs.existsSync(path.join(CACHED_NODE_LINUX, 'bin', 'node'))) {
    console.log('[Deploy] A embutir runtime Node.js portátil Linux x64 -> deploy/runtime/node ...');
    copyDirClean(CACHED_NODE_LINUX, DEPLOY_RUNTIME_NODE);
  } else {
    console.warn('[Aviso] Runtime Linux x64 não encontrado em .cache-runtime/node-linux-x64.');
    console.warn('        Execute primeiro: node baixar-node-linux.mjs');
  }

  const serverPkg = JSON.parse(fs.readFileSync(SERVER_PKG_PATH, 'utf8'));
  const prodPkg = {
    name: serverPkg.name || 'inas-payment-dashboard-server',
    version: serverPkg.version || '1.0.0',
    private: true,
    type: 'module',
    engines: {
      node: '>=18.0.0',
    },
    scripts: {
      start: 'node dist/index.js',
    },
    dependencies: serverPkg.dependencies || {},
  };
  writeTextFile(path.join(DEPLOY_APP, 'package.json'), JSON.stringify(prodPkg, null, 2) + '\n', '\n');

  const configContent = buildConfigEnvContent();
  writeTextFile(path.join(DEPLOY_DIR, 'config.env.exemplo'), configContent, '\n');

  const configPath = path.join(DEPLOY_DIR, 'config.env');
  if (resetConfig || !fs.existsSync(configPath)) {
    writeTextFile(configPath, configContent, '\n');
    console.log('[Deploy] Ficheiro deploy/config.env criado.');
  } else {
    console.log('[Deploy] Ficheiro deploy/config.env existente preservado (use --reset-config para repor).');
  }

  writeTextFile(path.join(DEPLOY_DIR, 'iniciar.bat'), buildIniciarBat(), '\r\n');
  writeTextFile(path.join(DEPLOY_DIR, 'parar.bat'), buildPararBat(), '\r\n');
  writeTextFile(path.join(DEPLOY_DIR, 'iniciar.sh'), buildIniciarSh(), '\n');
  writeTextFile(path.join(DEPLOY_DIR, 'parar.sh'), buildPararSh(), '\n');
  writeTextFile(path.join(DEPLOY_DIR, 'estado.sh'), buildEstadoSh(), '\n');
  writeTextFile(path.join(DEPLOY_DIR, 'inas-monitoria.service.exemplo'), buildSystemdExample(), '\n');
  writeTextFile(path.join(DEPLOY_DIR, 'LEIA-ME-DEPLOY.txt'), buildReadmeTxt(), '\n');
  writeTextFile(path.join(DEPLOY_LOGS, '.gitkeep'), '', '\n');

  for (const scriptFile of ['iniciar.sh', 'parar.sh', 'estado.sh']) {
    try {
      fs.chmodSync(path.join(DEPLOY_DIR, scriptFile), 0o755);
    } catch {
      // ignorar em Windows
    }
  }

  if (!skipTar) {
    if (!fs.existsSync(path.join(DEPLOY_APP, 'node_modules'))) {
      console.warn('[Aviso] deploy/app/node_modules ausente — execute npm --prefix deploy/app install --omit=dev antes de gerar o tar.gz.');
    } else {
      console.log(`[Deploy] A gerar arquivo auto-contido ${TAR_OUTPUT_NAME} com permissões POSIX (+x)...`);
      const { fileCount, sizeBytes } = await createLinuxTarGz(
        DEPLOY_DIR,
        TAR_OUTPUT_PATH,
        'inas-monitoria-pagamentos'
      );
      console.log(
        `[Deploy] Arquivo criado: ${TAR_OUTPUT_PATH} (${fileCount} ficheiros, ${(sizeBytes / 1024 / 1024).toFixed(1)} MB)`
      );
    }
  }

  console.log('\n[Deploy] Concluído em:', DEPLOY_DIR);
}

main().catch((err) => {
  console.error('[Erro]', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
