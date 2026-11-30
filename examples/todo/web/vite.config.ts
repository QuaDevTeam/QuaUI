import { defineConfig } from 'vitest/config'

export default defineConfig({
  // The QuaUI package is linked from this checkout; rebuild it with `pnpm quaui`.
  optimizeDeps: { exclude: ['@quajs/quaui'] },
  test: { include: ['test/**/*.test.{ts,tsx}'] },
})
