declare module 'oracledb' {
  namespace oracledb {
    export const OUT_FORMAT_OBJECT: number;
    export const CLOB: number;
    export let outFormat: number;
    export let fetchAsString: number[];

    export type BindParameters = Record<string, unknown> | unknown[];

    export interface ExecuteOptions {
      outFormat?: number;
      maxRows?: number;
      fetchArraySize?: number;
      autoCommit?: boolean;
    }

    export interface Result<T = unknown> {
      rows?: T[];
      metaData?: Array<{ name: string }>;
    }

    export interface Connection {
      execute<T = unknown>(
        sql: string,
        bindParams?: BindParameters,
        options?: ExecuteOptions
      ): Promise<Result<T>>;
      close(): Promise<void>;
    }

    export interface PoolAttributes {
      user: string;
      password: string;
      connectString: string;
      poolMin?: number;
      poolMax?: number;
      poolIncrement?: number;
      poolTimeout?: number;
      queueTimeout?: number;
      stmtCacheSize?: number;
    }

    export interface Pool {
      connectionsOpen: number;
      connectionsInUse: number;
      getConnection(): Promise<Connection>;
      close(drainTime?: number): Promise<void>;
    }

    export function createPool(attrs: PoolAttributes): Promise<Pool>;
  }

  export default oracledb;
}
