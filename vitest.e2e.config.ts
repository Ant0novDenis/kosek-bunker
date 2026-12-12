import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

/** Сквозные тесты на собранном приложении (npm run e2e). */
export default defineConfig({
  resolve: {
    alias: {
      '@core': resolve(import.meta.dirname, 'src/core'),
      '@shared': resolve(import.meta.dirname, 'src/shared'),
    },
  },
  test: { include: ['tests/e2e/**/*.e2e.ts'], testTimeout: 180_000, hookTimeout: 60_000, fileParallelism: false },
})
