import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => ({
  base: process.env.VITE_BASE || (mode === 'development' || mode === 'local' ? './' : '/GameInterstellar/'),
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false
  }
}));
