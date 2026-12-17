import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Rutas relativas: la misma imagen sirve en la raíz de un dominio o bajo un prefijo (midominio.es/calculadoras/).
// En desarrollo, /api se reenvía al runserver de Django.
export default defineConfig({
  plugins: [react()],
  base: './',
  server: {
    port: 3000,
    proxy: { '/api': 'http://127.0.0.1:8000' },
  },
})
