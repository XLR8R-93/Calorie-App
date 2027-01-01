import { openDB, type IDBPDatabase } from 'idb';
import { useEffect, useState } from 'preact/hooks';
import { emptyData, TABLES, type Data, type Table } from './core/types';

// Everything is held in memory and written through to IndexedDB. Years of logs
// are only a few thousand small records, so there is no need to query the disk.
type Row<T extends Table> = Data[T][number];
const keyOf = (table: Table, row: Row<Table>) => (table === 'foods' ? (row as Row<'foods'>).barcode : (row as { id: string }).id);

let db: IDBPDatabase;
let data: Data = emptyData();
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

export const getData = () => data;

export async function openStore() {
  db = await openDB('calorie-app', 2, {
    upgrade(d) {
      // Adds what is missing and leaves everything already saved alone.
      for (const t of TABLES) if (!d.objectStoreNames.contains(t)) d.createObjectStore(t, { keyPath: t === 'foods' ? 'barcode' : 'id' });
    },
    // Lets a newer version of the app open the data, instead of making it wait for this one.
    blocking: () => {
      db.close();
      location.reload();
    },
  });
  const rows = await Promise.all(TABLES.map((t) => db.getAll(t)));
  data = Object.fromEntries(TABLES.map((t, i) => [t, rows[i]])) as unknown as Data;
  changed();
  // Asks iOS not to clear the data when storage runs low. Never blocks start-up.
  navigator.storage?.persist?.().catch(() => {});
}

/** Runs several writes as one: all are saved, or none and the error is thrown. */
export async function write(changes: { table: Table; put?: Row<Table>[]; remove?: string[] }[]) {
  const tx = db.transaction([...new Set(changes.map((c) => c.table))], 'readwrite');
  for (const c of changes) {
    for (const row of c.put ?? []) void tx.objectStore(c.table).put(row);
    for (const key of c.remove ?? []) void tx.objectStore(c.table).delete(key);
  }
  // Saves straight away, so closing the app right after a tap doesn't lose it.
  tx.commit();
  await tx.done;
  const next = { ...data };
  for (const c of changes) {
    const gone = new Set([...(c.remove ?? []), ...(c.put ?? []).map((r) => keyOf(c.table, r))]);
    const kept = (next[c.table] as Row<Table>[]).filter((r) => !gone.has(keyOf(c.table, r)));
    (next[c.table] as Row<Table>[]) = [...kept, ...(c.put ?? [])];
  }
  data = next;
  changed();
}

export const put = <T extends Table>(table: T, ...rows: Row<T>[]) => write([{ table, put: rows }]);
export const remove = (table: Table, ...keys: string[]) => write([{ table, remove: keys }]);

export async function replaceAll(next: Data) {
  const tx = db.transaction([...TABLES], 'readwrite');
  for (const t of TABLES) {
    void tx.objectStore(t).clear();
    for (const row of next[t]) void tx.objectStore(t).put(row);
  }
  tx.commit();
  await tx.done;
  data = next;
  changed();
}

export function useData(): Data {
  const [, tick] = useState(0);
  useEffect(() => {
    const l = () => tick((n) => n + 1);
    listeners.add(l);
    l();
    return () => void listeners.delete(l);
  }, []);
  return data;
}

export const newId = () => crypto.randomUUID();
