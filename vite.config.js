import { defineConfig } from 'vite';

export default defineConfig(({ command }) => {
  const repoBase = process.env.VITE_BASE_PATH || '/tryout-skb-cpns/';

  return {
    base: command === 'serve' ? '/' : repoBase,
    build: {
      outDir: 'dist',
      sourcemap: false,
    },
  };
});