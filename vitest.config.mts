import { defineConfig } from 'vitest/config'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  resolve: {
    alias: {
      '@': root,
      // 아래 스텁 파일의 주석 참고 — 테스트 환경 한정 대체다.
      'server-only': path.resolve(root, 'test/stubs/server-only.ts'),
    },
  },
  test: {
    include: ['lib/**/__tests__/**/*.test.ts', 'bridge/**/__tests__/**/*.test.ts'],
  },
})
