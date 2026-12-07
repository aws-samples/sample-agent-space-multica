import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    target: 'es2022',
    minify: 'oxc',
    sourcemap: true,
    outDir: 'dist',
    lib: {
      entry: 'src/App.tsx',
      formats: ['es'],
      fileName: () => 'index.mjs',
    },
    rollupOptions: {
      external: ['react', 'react/jsx-runtime', '@kirocrew/app-sdk', '@kirocrew/app-sdk/ui'],
    },
  },
})
