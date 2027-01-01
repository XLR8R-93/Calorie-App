import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import preact from '@preact/preset-vite';
import { defineConfig, type Plugin } from 'vite';

/** Writes sw.js with the exact list of built files, so the whole app works offline. */
function offline(): Plugin {
  return {
    name: 'offline',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const pub = readdirSync('public');
      const files = [...Object.keys(bundle).filter((f) => f !== 'index.html'), ...pub];
      const hash = createHash('sha256').update(files.join());
      hash.update(JSON.stringify(bundle['index.html'] ?? '')).update(readFileSync('src/sw.js'));
      for (const f of pub) hash.update(readFileSync(`public/${f}`));
      const source = readFileSync('src/sw.js', 'utf8')
        .replace('__VERSION__', hash.digest('hex').slice(0, 12))
        .replace('__FILES__', JSON.stringify(['./', ...files]));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [preact(), offline()],
  build: { target: 'safari17', assetsInlineLimit: 0 },
  test: { include: ['tests/**/*.test.ts'] },
} as Parameters<typeof defineConfig>[0]);
