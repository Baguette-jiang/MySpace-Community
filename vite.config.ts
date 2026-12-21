import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5184,
    strictPort: true,
    fs: {
      deny: [
        '.env',
        '.env.*',
        '**/.git/**',
        '**/.npm-cache/**',
        '**/.local/community-signing/**',
        '**/community-data/**',
        '**/community-backups/**',
        '**/*.{pem,p12,key,jks,sqlite,sqlite-wal,sqlite-shm}',
      ],
    },
    proxy: { '/api': { target: 'http://127.0.0.1:4329', changeOrigin: true } },
  },
  build: { chunkSizeWarningLimit: 850 },
})
