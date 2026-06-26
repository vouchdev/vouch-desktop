import { defineConfig } from 'vitest/config'
export default defineConfig({
  resolve: {
    // temporary: prefer .ts over .js so vitest picks gen-methods.ts while gen-methods.js still coexists (removed in Phase 7)
    extensions: ['.ts', '.tsx', '.js', '.jsx', '.json'],
  },
  test: { environment: 'jsdom', include: ['test/**/*.test.{ts,tsx}'] },
})
