import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import type { Plugin, ProxyOptions } from 'vite';
import { defineConfig } from 'vitest/config';
import { CONTENT_SECURITY_POLICY, DEFAULT_PORT, ROUTES } from './src/core/runtime.ts';
import { isOwnHost, isOwnOrigin } from './src/service/access.ts';

const service = `http://127.0.0.1:${process.env.OFFICOMMAND_PORT ?? DEFAULT_PORT}`;
/**
 * The service refuses foreign hosts and origins. The dev server speaks to it in the name of the service, so it has to
 * refuse them itself. Browsers leave the origin out only when a page reads from its own server.
 */
const toService: ProxyOptions = {
  target: service,
  changeOrigin: true,
  headers: { origin: service },
  bypass({ method, headers, socket }) {
    const port = socket.localPort!;
    const isPlainRead = headers.origin === undefined && method === 'GET' && headers.upgrade === undefined;
    if (!isOwnHost(headers.host, port) || !(isPlainRead || isOwnOrigin(headers.origin, port))) return false;
  },
};

const LICENSE_LIST = 'licenses.json';

/**
 * Turns Vite's list of bundled packages into licenses.txt. Vite looks at scripts only, so packages of which just files
 * are used, such as fonts, are added here. So are all packages that this project names itself: some of them are built
 * into the commands and the service, which have no list of their own. A package without a text stops the build.
 */
function licenses(): Plugin {
  return {
    name: 'licenses',
    apply: 'build',
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const list = bundle[LICENSE_LIST];
        if (list?.type !== 'asset') return this.error('Vite did not list the licenses of the bundled packages.');
        delete bundle[LICENSE_LIST];
        const { root } = this.environment.config;
        const packages = JSON.parse(String(list.source)) as {
          name: string;
          version: string;
          identifier?: string;
          text?: string;
        }[];

        const files = Object.values(bundle).flatMap((file) => (file.type === 'asset' ? file.originalFileNames : []));
        const { dependencies } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
        const folders = [
          ...files.flatMap((file) => /^.*node_modules\/(?:@[^/]+\/)?[^/]+(?=\/)/.exec(file)?.[0] ?? []),
          ...Object.keys(dependencies).map((name) => `node_modules/${name}`),
        ];
        for (const folder of new Set(folders.map((path) => resolve(root, path)))) {
          const { name, version, license } = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'));
          if (packages.some((known) => known.name === name && known.version === version)) continue;
          const file = readdirSync(folder).find((entry) => /^licen[cs]e/i.test(entry));
          packages.push({ name, version, identifier: license, text: file && readFileSync(join(folder, file), 'utf8') });
        }

        const texts = packages.map(({ name, version, identifier, text }) => {
          // For packages that come without one. The version is in the name, so that each new one is looked at again.
          const ours = `licenses/${name.replace('/', '+')}@${version}.txt`;
          if (!text && existsSync(join(root, ours))) text = readFileSync(join(root, ours), 'utf8');
          if (!text?.trim()) return this.error(`${name} ${version} has no license text. Put the one of its repository into ${ours}`);
          const heading = `${name} ${version}${identifier ? ` (${identifier})` : ''}`;
          return `${heading}\n${'='.repeat(heading.length)}\n\n${text.trim()}\n`;
        });
        this.emitFile({ type: 'asset', fileName: 'licenses.txt', source: texts.sort().join('\n\n') });
      },
    },
  };
}

export default defineConfig({
  plugins: [react(), licenses()],
  server: {
    host: '127.0.0.1',
    port: DEFAULT_PORT + 1,
    proxy: {
      [ROUTES.live]: { ...toService, ws: true, rewriteWsOrigin: true },
      '/api': toService,
    },
  },
  preview: {
    host: '127.0.0.1',
    port: DEFAULT_PORT + 2,
    headers: { 'Content-Security-Policy': CONTENT_SECURITY_POLICY },
  },
  build: {
    outDir: 'dist/web',
    // Inlined files would become data: addresses, which the content security policy refuses for fonts.
    assetsInlineLimit: 0,
    license: { fileName: LICENSE_LIST },
    modulePreload: { polyfill: false },
    // three.js alone is larger than the default limit; it is loaded separately from the interface.
    chunkSizeWarningLimit: 1200,
    rolldownOptions: { input: ['index.html', 'app/index.html'] },
  },
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
    // Tests of the command line start several processes each, which takes longer on a busy computer.
    testTimeout: 20_000,
  },
});
