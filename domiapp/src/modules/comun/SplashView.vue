<script setup lang="ts">
import { onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useSesion } from '@/stores/sesion'
import { inicioDe } from '@/router/acceso'
import Logo from './Logo.vue'

const router = useRouter()
const sesion = useSesion()

onMounted(async () => {
  await Promise.all([sesion.asegurarCargada(), new Promise((r) => setTimeout(r, 1100))])
  await router.replace(sesion.usuario ? inicioDe(sesion.usuario) : { name: 'bienvenida' })
})
</script>

<template>
  <main aria-busy="true" class="flex min-h-dvh flex-col items-center justify-center bg-marca-500">
    <div class="animate-[pulse_1.6s_ease-in-out_infinite] motion-reduce:animate-none"><Logo :tamano="64" claro /></div>
    <p class="mt-4 font-medium text-white">Domicilios de tu pueblo</p>
  </main>
</template>
