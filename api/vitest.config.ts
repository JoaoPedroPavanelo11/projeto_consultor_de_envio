import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Os arquivos de teste dividem o mesmo banco, então rodam um de cada vez.
  test: { include: ['test/**/*.test.ts'], fileParallelism: false },
});
