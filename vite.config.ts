import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// base './' so the build works from any GitHub Pages path (https://<user>.github.io/<repo>/).
// Routing uses the URL hash, so no server-side fallback is needed.
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
})
