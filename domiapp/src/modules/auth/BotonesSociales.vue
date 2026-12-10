<script setup lang="ts">
// CU-04: entrar con Google o Apple (simulado). Apple exige ofrecer su opción si se ofrece Google.
import { ref } from 'vue'
import { api, type ProveedorSocial } from '@/api'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiAvatar from '@/design/UiAvatar.vue'

const emit = defineEmits<{ elegir: [proveedor: ProveedorSocial, cuenta: string] }>()
const abierto = ref(false)
const proveedor = ref<ProveedorSocial>('google')
const cuentas = ref<readonly { id: string; nombre: string }[]>([])

async function abrir(p: ProveedorSocial) {
  proveedor.value = p
  cuentas.value = await api.auth.cuentasSociales(p)
  abierto.value = true
}
function elegir(id: string) {
  abierto.value = false
  emit('elegir', proveedor.value, id)
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <button class="flex min-h-13 items-center justify-center gap-3 rounded-2xl bg-white font-semibold ring-1 ring-stone-200" @click="abrir('google')">
      <span class="text-lg font-black text-[#4285f4]">G</span> Continuar con Google
    </button>
    <button class="flex min-h-13 items-center justify-center gap-3 rounded-2xl bg-black font-semibold text-white" @click="abrir('apple')">
      <span class="text-lg"></span> Continuar con Apple
    </button>
  </div>
  <UiBottomSheet v-model="abierto" :titulo="proveedor === 'google' ? 'Elige una cuenta de Google' : 'Iniciar sesión con Apple'">
    <p class="mb-2 text-sm text-stone-500">Cuentas simuladas para probar.</p>
    <button v-for="c in cuentas" :key="c.id" class="flex w-full items-center gap-3 rounded-2xl p-3 text-left hover:bg-stone-50" @click="elegir(c.id)">
      <UiAvatar :nombre="c.nombre" :tamano="40" />
      <div class="min-w-0">
        <p class="font-medium">{{ c.nombre }}</p>
        <p class="truncate text-sm text-stone-500">{{ c.id }}</p>
      </div>
    </button>
  </UiBottomSheet>
</template>
