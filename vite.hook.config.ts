import { defineConfig } from 'vite';

/** The hook is copied away from this project, so it has to be one file without dependencies. */
export default defineConfig({
  publicDir: false,
  ssr: { noExternal: true },
  build: {
    ssr: 'src/hook/main.ts',
    target: 'node20',
    outDir: 'dist/hook',
    rolldownOptions: { output: { entryFileNames: 'hook.mjs', codeSplitting: false } },
  },
});
