<script setup lang="ts">
import { ChevronRight } from 'lucide-vue-next'
import Logo from './Logo.vue'
</script>

<template>
  <main class="pt-seguro pb-seguro flex min-h-dvh flex-col bg-white px-5">
    <div class="py-6"><Logo :tamano="36" /></div>
    <h1 class="text-3xl font-extrabold">¿Qué quieres hacer?</h1>
    <p class="mt-1 text-stone-500">Puedes cambiar después con otra cuenta.</p>

    <div class="mt-8 flex flex-col gap-4">
      <RouterLink to="/registro/cliente" class="tarjeta flex items-center gap-4 p-5 ring-1 ring-stone-100 active:scale-[0.99]">
        <div class="flex size-16 shrink-0 items-center justify-center rounded-2xl bg-marca-50 text-4xl" aria-hidden="true">🙋</div>
        <div class="flex-1">
          <p class="text-lg font-bold">Pedir un servicio</p>
          <p class="text-sm text-stone-500">Traslados, pedidos, mandados y acarreos</p>
        </div>
        <ChevronRight class="size-6 text-stone-400" aria-hidden="true" />
      </RouterLink>
      <RouterLink to="/registro/prestador" class="tarjeta flex items-center gap-4 p-5 ring-1 ring-stone-100 active:scale-[0.99]">
        <div class="flex size-16 shrink-0 items-center justify-center rounded-2xl bg-sky-50 text-4xl" aria-hidden="true">🏍️</div>
        <div class="flex-1">
          <p class="text-lg font-bold">Trabajar con DomiApp</p>
          <p class="text-sm text-stone-500">Como domiciliario o conductor de carga</p>
        </div>
        <ChevronRight class="size-6 text-stone-400" aria-hidden="true" />
      </RouterLink>
    </div>

    <div class="mt-auto py-6 text-center">
      <span class="text-stone-500">¿Ya tienes cuenta?</span>
      <RouterLink to="/entrar" class="ml-1 font-bold text-marca-600">Inicia sesión</RouterLink>
    </div>
  </main>
</template>
