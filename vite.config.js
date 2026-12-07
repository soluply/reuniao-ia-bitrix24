import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import bitrix24UIPluginVite from '@bitrix24/b24ui-nuxt/vite'

export default defineConfig({
  plugins: [
    vue(),
    bitrix24UIPluginVite({
      router: false, // tela única: não mexer na URL que o Bitrix24 abriu
      colorMode: false, // tema claro fixo (o modo do sistema deixaria o iframe preto no portal claro)
      dts: false,
      experimental: { componentDetection: true }
    })
  ],
  build: { outDir: 'dist', emptyOutDir: true, cssCodeSplit: false },
  server: { proxy: { '/api': 'http://localhost:3000' } }
})
