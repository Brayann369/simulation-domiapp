<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import UiButton from '@/design/UiButton.vue'
import Logo from './Logo.vue'

const router = useRouter()
const PASOS = [
  { emoji: '🏍️', titulo: 'Te llevamos', texto: 'Pide un domiciliario que te lleve a donde necesites dentro del pueblo o a la vereda.' },
  { emoji: '🛍️', titulo: 'Pedidos y mandados', texto: 'Pide a los negocios de Barbosa o manda a comprar lo que necesites.' },
  { emoji: '🚚', titulo: 'Acarreos', texto: 'Mueve mercancía con conductores de carga de confianza, con el precio acordado.' },
]
const actual = ref(0)
const carrusel = ref<HTMLDivElement>()

function alDesplazar() {
  const el = carrusel.value
  if (el) actual.value = Math.round(el.scrollLeft / el.clientWidth)
}
const sinMovimiento = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
function ir(i: number) {
  carrusel.value?.scrollTo({ left: i * carrusel.value.clientWidth, behavior: sinMovimiento ? 'auto' : 'smooth' })
}
function siguiente() {
  if (actual.value < PASOS.length - 1) ir(actual.value + 1)
  else router.push({ name: 'elegir' })
}
</script>

<template>
  <main class="pt-seguro pb-seguro flex min-h-dvh flex-col bg-white">
    <div class="flex items-center justify-between px-5 py-4">
      <Logo :tamano="32" />
      <RouterLink to="/elegir" class="text-sm font-semibold text-stone-500">Saltar</RouterLink>
    </div>
    <div ref="carrusel" class="flex flex-1 snap-x snap-mandatory overflow-x-auto [scrollbar-width:none]" @scroll.passive="alDesplazar">
      <section v-for="p in PASOS" :key="p.titulo" class="flex w-full shrink-0 snap-center flex-col items-center justify-center px-8 text-center">
        <div class="mb-8 flex size-48 items-center justify-center rounded-full bg-marca-50 text-8xl" aria-hidden="true">{{ p.emoji }}</div>
        <h2 class="text-3xl font-extrabold">{{ p.titulo }}</h2>
        <p class="mt-3 text-lg text-stone-500">{{ p.texto }}</p>
      </section>
    </div>
    <div class="flex justify-center gap-2 py-6">
      <button
        v-for="(p, i) in PASOS"
        :key="p.titulo"
        type="button"
        class="relative h-2 rounded-full transition-all before:absolute before:-inset-x-2 before:-inset-y-4 before:content-['']"
        :class="i === actual ? 'w-6 bg-marca-500' : 'w-2 bg-stone-300'"
        :aria-label="`Ir a ${p.titulo}`"
        :aria-current="i === actual ? 'step' : undefined"
        @click="ir(i)"
      />
    </div>
    <div class="px-5 pb-4">
      <UiButton bloque @click="siguiente">{{ actual === PASOS.length - 1 ? 'Empezar' : 'Siguiente' }}</UiButton>
    </div>
  </main>
</template>
