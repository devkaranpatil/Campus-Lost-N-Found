/**
 * Configures Vite and frontend build behavior.
 *
 * File: frontend/vite.config.ts
 */

import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: true, // listen on 0.0.0.0 so other devices on the LAN can reach the dev server
  },
})
