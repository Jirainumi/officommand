import { defineConfig } from 'vite';

/** The commands and the service. Their packages are loaded from node_modules. */
export default defineConfig({
  publicDir: false,
  build: {
    ssr: 'src/cli/main.ts',
    target: 'node20',
    outDir: 'dist/cli',
    rolldownOptions: { output: { entryFileNames: 'main.mjs' } },
  },
});
