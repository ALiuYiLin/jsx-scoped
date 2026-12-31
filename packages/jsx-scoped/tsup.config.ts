import { defineConfig } from 'tsup'

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    babel: 'src/babel/index.ts',
    postcss: 'src/postcss/index.ts',
  },
  format: ['esm', 'cjs'],
  dts: true,
  sourcemap: true,
  clean: true,
  target: 'node18',
  outDir: 'dist',
  external: [
    '@babel/core',
    '@babel/parser',
    'postcss',
    'postcss-selector-parser',
    'vite',
    'sass',
    'less',
  ],
})
