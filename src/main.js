import { createApp } from 'vue'
import b24UiPlugin from '@bitrix24/b24ui-nuxt/vue-plugin'
import './style.css'
import App from './App.vue'

createApp(App).use(b24UiPlugin).mount('#app')
