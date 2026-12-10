<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { useRoute } from 'vue-router'
import { FlaskConical } from 'lucide-vue-next'
import { admin } from '@/mock/server/admin'
import { escuchar } from '@/mock/bus'

const route = useRoute()
const pendientes = ref(admin.cuantosPendientes())
const quitar = escuchar(() => (pendientes.value = admin.cuantosPendientes()))
onBeforeUnmount(quitar)
const oculto = computed(() => route.name === 'sim' || route.name === 'splash')
</script>

<template>
  <RouterLink
    v-if="!oculto"
    to="/sim"
    class="fixed top-1/2 z-40 flex size-10 -translate-y-1/2 items-center justify-center rounded-l-2xl bg-sky-600/90 text-white shadow-lg"
    style="right: max(0px, calc((100vw - var(--ancho-movil)) / 2))"
    aria-label="Abrir simulador"
  >
    <FlaskConical class="size-5" />
    <span v-if="pendientes" class="absolute -top-1.5 -left-1.5 rounded-full bg-peligro px-1.5 text-[10px] font-bold">{{ pendientes }}</span>
  </RouterLink>
</template>
