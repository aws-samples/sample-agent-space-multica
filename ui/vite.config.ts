// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
import { defineConfig } from 'vite'

// The built bundle (dist/index.mjs) carries the same header as its sources.
const SPDX_HEADER = '// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.\n// SPDX-License-Identifier: MIT-0'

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
      output: { banner: SPDX_HEADER },
    },
  },
})
