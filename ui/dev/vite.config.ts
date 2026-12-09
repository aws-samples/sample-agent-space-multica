// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
import { fileURLToPath } from 'node:url'

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url))
// Review harness only; never shipped. React comes from a scratch install (see UX_0.4.0.md), the SDK is mocked.
const UI = process.env.APP_UI_SRC || here('../src')
const REACT = process.env.REACT_DIR || here('./node_modules')

export default ({
  root: here('.'),
  logLevel: 'warn',
  resolve: {
    alias: [
      { find: '@app', replacement: UI },
      { find: /^@kirocrew\/app-sdk$/, replacement: here('./sdk.ts') },
      { find: /^react$/, replacement: `${REACT}/react/index.js` },
      { find: /^react\/jsx-runtime$/, replacement: `${REACT}/react/jsx-runtime.js` },
      { find: /^react-dom\/client$/, replacement: `${REACT}/react-dom/client.js` },
    ],
  },
  build: { outDir: process.env.OUT || 'dist', emptyOutDir: true, minify: false, sourcemap: false },
})
