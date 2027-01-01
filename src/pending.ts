import { listedProduct, loadCatalogue } from './catalogue';
import { lookupBarcode, type FoodItem, type LookupResult } from './core/food';
import type { PendingBarcode } from './core/types';
import { getData, newId, put, write } from './store';

// Open Food Facts allows 15 product lookups a minute.
const GAP_MS = 4_500;
const RETRY_MS = 60_000;
// A weak signal can take many tries; a server that keeps refusing is not worth as many.
const MAX_ATTEMPTS = { offline: 30, busy: 5 };

export type ScanResult = Exclude<LookupResult, { kind: 'offline' | 'busy' }> | { kind: 'queued' };

/** Saved foods answer instantly. Anything that can't be reached is queued. */
export async function scan(barcode: string): Promise<ScanResult> {
  const saved = getData().foods.find((f) => f.barcode === barcode);
  if (saved) return { kind: 'found', food: saved };
  const result = await lookupBarcode(barcode);
  if (result.kind === 'found') await put('foods', result.food);
  if (result.kind !== 'offline' && result.kind !== 'busy') return result;
  // No answer from the internet, but the product may be in the list that comes with the app.
  await loadCatalogue().catch(() => {});
  const listed = listedProduct(barcode);
  if (listed) return { kind: 'found', food: listed };
  if (!getData().pending.some((p) => p.barcode === barcode)) {
    await put('pending', { id: newId(), barcode, scannedDate: Date.now(), status: 'pending', attempts: 0 });
  }
  schedule();
  return { kind: 'queued' };
}

let running = false;
let timer: ReturnType<typeof setTimeout> | undefined;
// Least-tried first, so one stubborn barcode can't hold up the rest.
const waiting = () =>
  getData()
    .pending.filter((p) => p.status === 'pending')
    .sort((a, b) => a.attempts - b.attempts);

function schedule() {
  clearTimeout(timer);
  if (waiting().length) timer = setTimeout(() => void processQueue(), RETRY_MS);
}

async function settle(p: PendingBarcode, status: PendingBarcode['status'], food?: FoodItem) {
  // It may have been removed or entered by hand while the lookup was running.
  if (!getData().pending.some((x) => x.id === p.id)) return;
  const row = { ...p, status, attempts: p.attempts + 1 };
  await write([...(food ? [{ table: 'foods' as const, put: [food] }] : []), { table: 'pending', put: [row] }]);
}

export async function processQueue() {
  if (running || !navigator.onLine || document.hidden) return;
  running = true;
  try {
    for (const [i, p] of waiting().entries()) {
      if (i) await new Promise((r) => setTimeout(r, GAP_MS));
      const r = await lookupBarcode(p.barcode);
      if (r.kind === 'found') await settle(p, 'ready', r.food);
      else if (r.kind === 'not-found' || r.kind === 'incomplete') await settle(p, 'failed');
      else {
        await settle(p, p.attempts + 1 >= MAX_ATTEMPTS[r.kind] ? 'failed' : 'pending');
        break;
      }
    }
  } finally {
    running = false;
    schedule();
  }
}

export function startQueue() {
  const go = () => void processQueue();
  addEventListener('online', go);
  document.addEventListener('visibilitychange', go);
  go();
}
