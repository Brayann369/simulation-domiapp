import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import { router } from './router'
import { iniciarLiderazgo } from './mock/lider'
import { arrancarServidor } from './mock/bots/temporizador'
import './design/estilos.css'

// La pestaña líder corre el "servidor" simulado (Temporizador y bots).
iniciarLiderazgo(arrancarServidor)

createApp(App).use(createPinia()).use(router).mount('#app')
