import { defineConfig } from 'vitest/config';

// 빌드된 앱을 실제 Electron으로 실행하는 검증. `npm run test:e2e`로 돌린다.
export default defineConfig({
  test: { include: ['tests/e2e/*.e2e.ts'], testTimeout: 30_000, hookTimeout: 60_000 },
});
