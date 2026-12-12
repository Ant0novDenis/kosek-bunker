import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: {
      '@core': resolve(import.meta.dirname, 'src/core'),
      '@shared': resolve(import.meta.dirname, 'src/shared'),
    },
  },
  test: {
    include: ['src/**/*.test.{ts,tsx}', 'tests/**/*.test.ts'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      include: ['src/core/**', 'src/shared/**', 'src/server/**', 'src/main/**'],
      exclude: ['**/*.test.*', '**/index.ts', '**/*.d.ts', 'src/core/pack/fixtures.ts', 'src/core/game/testkit.ts', 'src/main/testFiles.ts'],
      thresholds: { lines: 80 },
    },
  },
})
