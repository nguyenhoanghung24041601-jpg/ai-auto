import { openDatabaseAsync, SQLiteDatabase } from 'expo-sqlite';
import { PersistedAppState, StoragePort } from './types';

const DB_NAME = 'lx_music_ios.db';
const STATE_KEY = 'app_state_v1';

interface KvRow {
  value: string;
}

export class ExpoSqliteStorageAdapter implements StoragePort {
  private dbPromise: Promise<SQLiteDatabase> | null = null;

  private async getDb(): Promise<SQLiteDatabase> {
    if (!this.dbPromise) {
      this.dbPromise = (async () => {
        const db = await openDatabaseAsync(DB_NAME);
        await db.execAsync(`
          PRAGMA journal_mode = WAL;
          CREATE TABLE IF NOT EXISTS app_kv (
            key TEXT PRIMARY KEY NOT NULL,
            value TEXT NOT NULL,
            updated_at INTEGER NOT NULL
          );
        `);
        return db;
      })();
    }
    return this.dbPromise;
  }

  async loadState(): Promise<PersistedAppState | null> {
    const db = await this.getDb();
    const row = await db.getFirstAsync<KvRow>(
      'SELECT value FROM app_kv WHERE key = ?',
      [STATE_KEY]
    );
    if (!row || typeof row.value !== 'string') {
      return null;
    }
    try {
      const parsed = JSON.parse(row.value) as PersistedAppState;
      if (!parsed || typeof parsed !== 'object' || parsed.schemaVersion !== 1) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  async saveState(state: PersistedAppState): Promise<void> {
    const db = await this.getDb();
    const serialized = JSON.stringify(state);
    await db.runAsync(
      `INSERT INTO app_kv (key, value, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET
         value = excluded.value,
         updated_at = excluded.updated_at`,
      [STATE_KEY, serialized, Date.now()]
    );
  }

  async clearState(): Promise<void> {
    const db = await this.getDb();
    await db.runAsync('DELETE FROM app_kv WHERE key = ?', [STATE_KEY]);
  }
}

export function createExpoSqliteStorageAdapter(): ExpoSqliteStorageAdapter {
  return new ExpoSqliteStorageAdapter();
}
