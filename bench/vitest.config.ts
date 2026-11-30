import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: { environment: 'node', include: ['bench/web/**/*.test.{ts,tsx}'] },
})
