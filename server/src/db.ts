import './env.js';
import oracledb from 'oracledb';

oracledb.outFormat = oracledb.OUT_FORMAT_OBJECT;
oracledb.fetchAsString = [oracledb.CLOB];

let pool: oracledb.Pool | null = null;
let poolInitError: string | null = null;

export interface DbConfig {
  host: string;
  port: number;
  service: string;
  user: string;
  password: string;
  schema: string;
}

export function getDbConfig(): DbConfig {
  return {
    host: process.env.ORACLE_HOST || '172.31.4.7',
    port: Number(process.env.ORACLE_PORT || 1521),
    service: process.env.ORACLE_SERVICE || 'INASDEV2',
    user: process.env.ORACLE_USER || 'inas',
    password: process.env.ORACLE_PASSWORD || 'inas',
    schema: (process.env.ORACLE_SCHEMA || 'INAS').replace(/[^A-Za-z0-9_]/g, ''),
  };
}

export const SCHEMA = getDbConfig().schema;

export async function initPool(): Promise<oracledb.Pool> {
  if (pool) return pool;
  const cfg = getDbConfig();
  const connectString = `${cfg.host}:${cfg.port}/${cfg.service}`;
  try {
    pool = await oracledb.createPool({
      user: cfg.user,
      password: cfg.password,
      connectString,
      poolMin: Number(process.env.ORACLE_POOL_MIN || 6),
      poolMax: Number(process.env.ORACLE_POOL_MAX || 16),
      poolIncrement: 2,
      poolTimeout: 60,
      queueTimeout: 30000,
      stmtCacheSize: 50,
    });
    poolInitError = null;
    console.log(`[Oracle] Pool inicializado com sucesso em ${cfg.user}@${connectString}`);
    return pool;
  } catch (err: unknown) {
    poolInitError = err instanceof Error ? err.message : String(err);
    console.error(`[Oracle] Falha ao inicializar pool:`, poolInitError);
    throw err;
  }
}

export async function closePool(): Promise<void> {
  if (pool) {
    await pool.close(5);
    pool = null;
  }
}

export async function query<T = Record<string, unknown>>(
  sql: string,
  binds: oracledb.BindParameters = {},
  options: oracledb.ExecuteOptions = {}
): Promise<T[]> {
  const activePool = await initPool();
  let connection: oracledb.Connection | undefined;
  try {
    connection = await activePool.getConnection();
    const result = await connection.execute<T>(sql, binds, {
      outFormat: oracledb.OUT_FORMAT_OBJECT,
      maxRows: 50000,
      fetchArraySize: 1000,
      ...options,
    });
    return (result.rows || []) as T[];
  } finally {
    if (connection) {
      try {
        await connection.close();
      } catch {
        // ignore close errors
      }
    }
  }
}

export async function queryOne<T = Record<string, unknown>>(
  sql: string,
  binds: oracledb.BindParameters = {}
): Promise<T | null> {
  const rows = await query<T>(sql, binds, { maxRows: 1 });
  return rows[0] ?? null;
}

export async function getHealthStatus() {
  const cfg = getDbConfig();
  const started = Date.now();
  try {
    const row = await queryOne<{ BANNER: string; SYSDATE_NOW: Date }>(
      `SELECT (SELECT BANNER FROM V$VERSION WHERE ROWNUM = 1) AS BANNER, SYSDATE AS SYSDATE_NOW FROM DUAL`
    );
    return {
      connected: true,
      latencyMs: Date.now() - started,
      database: cfg.service,
      host: `${cfg.host}:${cfg.port}`,
      schema: cfg.schema,
      version: row?.BANNER || 'Oracle Database 19c',
      serverTime: row?.SYSDATE_NOW || new Date(),
      poolOpen: pool ? pool.connectionsOpen : 0,
      poolInUse: pool ? pool.connectionsInUse : 0,
      error: null,
    };
  } catch (err: unknown) {
    // Fallback query without V$VERSION privilege if needed
    try {
      const simple = await queryOne<{ OK: number; SYSDATE_NOW: Date }>(
        `SELECT 1 AS OK, SYSDATE AS SYSDATE_NOW FROM DUAL`
      );
      return {
        connected: true,
        latencyMs: Date.now() - started,
        database: cfg.service,
        host: `${cfg.host}:${cfg.port}`,
        schema: cfg.schema,
        version: 'Oracle Database 19c Enterprise Edition',
        serverTime: simple?.SYSDATE_NOW || new Date(),
        poolOpen: pool ? pool.connectionsOpen : 0,
        poolInUse: pool ? pool.connectionsInUse : 0,
        error: null,
      };
    } catch (innerErr: unknown) {
      return {
        connected: false,
        latencyMs: Date.now() - started,
        database: cfg.service,
        host: `${cfg.host}:${cfg.port}`,
        schema: cfg.schema,
        version: null,
        serverTime: null,
        poolOpen: 0,
        poolInUse: 0,
        error: innerErr instanceof Error ? innerErr.message : String(err),
      };
    }
  }
}

export function getLastPoolError(): string | null {
  return poolInitError;
}
