import { expect, it } from 'vitest';
import { lookupBarcode, productUrl } from '../src/core/food';

// Asks the real Open Food Facts service. Only run on request: LIVE=1 npx vitest run tests/live.test.ts
it.runIf(process.env.LIVE)('reads real products', { timeout: 60_000 }, async () => {
  const res = await fetch(productUrl('3017624010701'), { headers: { Origin: 'https://example.com' } });
  console.log(`\n::notice title=Open Food Facts::HTTP ${res.status}, allow-origin ${res.headers.get('access-control-allow-origin')}`);
  for (const code of ['3017624010701', '9300650658615', '9300652010374']) {
    const r = await lookupBarcode(code);
    console.log(`\n::notice title=${code}::${JSON.stringify(r)}`);
  }
  expect((await lookupBarcode('3017624010701')).kind).toBe('found');
});
