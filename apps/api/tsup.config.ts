import { defineConfig } from 'tsup';

/**
 * The workspace packages (@requ/shared, @requ/db) ship TypeScript source, not
 * compiled JS — great for dev, unusable for `node dist/index.js`. So the API is
 * bundled rather than merely transpiled: tsup inlines the workspace code and
 * leaves real node_modules dependencies external.
 */
export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  target: 'node20',
  platform: 'node',
  outDir: 'dist',
  clean: true,
  sourcemap: true,
  // Prisma's client is generated into node_modules and must stay external.
  external: ['@prisma/client', '.prisma/client'],
  noExternal: ['@requ/shared', '@requ/db'],
  banner: {
    // Bundled CJS dependencies still reach for require(); ESM output has none.
    js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);",
  },
});
