import path from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) {
            return
          }

          if (id.includes('/firebase/') || id.includes('/@firebase/')) {
            return 'firebase'
          }

          if (
            id.includes('/recharts/') ||
            id.includes('/recharts-scale/') ||
            id.includes('/react-smooth/') ||
            id.includes('/victory-vendor/') ||
            id.includes('/d3-')
          ) {
            return 'charts'
          }

          if (id.includes('/react-dom/') || id.includes('/react/') || id.includes('/scheduler/')) {
            return 'react-vendor'
          }

          if (id.includes('/react-router/') || id.includes('/react-router-dom/')) {
            return 'router'
          }

          return
        },
      },
    },
  },
})
