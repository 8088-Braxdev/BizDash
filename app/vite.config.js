import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// The app is served from https://bizdash.braxcode.com/app/.
export default defineConfig({
  base: '/app/',
  plugins: [react()],
})
