import { defineConfig } from 'vitest/config';

// 실제 공식 도구를 내려받아 설치하는 검증. 개인 PC가 아니라 GitHub의 Windows에서만 돌린다.
export default defineConfig({
  test: { include: ['tests/real/*.real.ts'], testTimeout: 480_000 },
});
