import { getLoadedConfigFile } from './env.js';
import express from 'express';
import cors from 'cors';
import compression from 'compression';
import helmet from 'helmet';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

import { closePool, getDbConfig, initPool } from './db.js';
import metaRouter from './routes/meta.js';
import executiveRouter from './routes/executive.js';
import geographyRouter from './routes/geography.js';
import programsRouter from './routes/programs.js';
import operationsRouter from './routes/operations.js';
import providersRouter from './routes/providers.js';
import explorerRouter from './routes/explorer.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT || 8762);
const HOST = process.env.HOST || '0.0.0.0';

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  })
);
app.use(cors());
app.use(compression());
app.use(express.json());

// API Routes (100% Read-Only Analytics sobre Oracle INAS)
app.use('/api', metaRouter);
app.use('/api/executive', executiveRouter);
app.use('/api/geography', geographyRouter);
app.use('/api/programs', programsRouter);
app.use('/api/operations', operationsRouter);
app.use('/api/providers', providersRouter);
app.use('/api', explorerRouter);

// Servir frontend compilado em produção (porta única: frontend + API)
const publicCandidates = [
  process.env.PUBLIC_DIR ? path.resolve(process.env.PUBLIC_DIR) : null,
  path.resolve(__dirname, '../../public'),       // Pacote de produção (deploy/public)
  path.resolve(__dirname, '../../client/dist'),  // Ambiente de desenvolvimento (client/dist)
].filter((p): p is string => Boolean(p));

const clientDistDir = publicCandidates.find((p) => fs.existsSync(path.join(p, 'index.html')));
if (clientDistDir) {
  app.use(
    express.static(clientDistDir, {
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('index.html')) {
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        }
      },
    })
  );
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.sendFile(path.join(clientDistDir, 'index.html'));
  });
}

// Tratamento global de erros
app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[Unhandled Express Error]', err);
  res.status(500).json({
    error: 'Erro interno no servidor de monitoria',
    details: err instanceof Error ? err.message : String(err),
  });
});

async function start() {
  try {
    await initPool();
  } catch (err) {
    console.warn('[Server] Arranque em modo resiliente — a ligação Oracle será tentada novamente a cada pedido.', err);
  }

  const server = app.listen(PORT, HOST, () => {
    const dbCfg = getDbConfig();
    const configPath = getLoadedConfigFile() || '(valores predefinidos / variáveis de ambiente)';
    console.log(`\n=============================================================`);
    console.log(`  INAS, IP · Sistema de Monitoria de Pagamentos`);
    console.log(`  URL:      http://localhost:${PORT}`);
    console.log(`  Config:   ${configPath}`);
    console.log(`  Oracle:   ${dbCfg.user}@${dbCfg.host}:${dbCfg.port}/${dbCfg.service} (schema ${dbCfg.schema})`);
    console.log(`  Frontend: ${clientDistDir || 'não encontrado'}`);
    console.log(`=============================================================\n`);

    // Pré-aquecer cache inicial do ano corrente (2026) em segundo plano para abertura instantânea
    setTimeout(() => {
      Promise.all([
        fetch(`http://127.0.0.1:${PORT}/api/filters`).catch(() => {}),
        fetch(`http://127.0.0.1:${PORT}/api/executive?year=2026`).catch(() => {}),
      ]).then(() => {
        console.log('[Cache] Pré-aquecimento inicial (2026) concluído.');
      });
    }, 300);
  });

  server.on('error', async (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`\n[Erro] A porta ${PORT} já está a ser utilizada por outra instância.`);
      console.error(`Feche a instância anterior ou abra directamente: http://localhost:${PORT}\n`);
    } else {
      console.error('[Erro no servidor]', err.message);
    }
    await closePool();
    process.exit(1);
  });

  const shutdown = async () => {
    console.log('\n[Server] A encerrar graciosamente...');
    server.close(async () => {
      await closePool();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start();
