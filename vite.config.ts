import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  base: './',
  plugins: [vue(), tailwindcss()],
  server: { watch: { ignored: ['**/output/**', '**/docs/**'] } },
  build: { assetsInlineLimit: 3200, outDir: 'docs' },
})
