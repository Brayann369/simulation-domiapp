<script setup lang="ts">
// Después de contratar (solo clientes): pedir un acarreo para los materiales o ir a la ferretería en
// Negocios. Junta Trabajos con lo que la app ya hace (P12, cierre de CU-82).
import { useRouter } from 'vue-router'
import { Truck, Wrench } from 'lucide-vue-next'
import UiBottomSheet from '@/design/UiBottomSheet.vue'
import UiButton from '@/design/UiButton.vue'
import { filtroNegocios } from '@/modules/cliente/negocios/filtro'

defineProps<{ nombre: string }>()
const abierto = defineModel<boolean>({ default: false })
const router = useRouter()

function acarreo() {
  abierto.value = false
  void router.push('/c/pedir/acarreo')
}

function ferreteria() {
  abierto.value = false
  Object.assign(filtroNegocios, { alcance: 'mi_municipio', texto: '', categorias: ['Ferretería'] })
  void router.push({ name: 'c-negocios' })
}
</script>

<template>
  <UiBottomSheet v-model="abierto" :titulo="`Listo: ${nombre} aceptó`">
    <p class="text-stone-600">¿Necesitas algo más para el trabajo?</p>
    <div class="mt-4 flex flex-col gap-2">
      <button type="button" class="tarjeta flex min-h-16 items-center gap-3 px-4 py-3 text-left ring-1 ring-stone-200 active:bg-stone-50" @click="acarreo">
        <span class="flex size-11 shrink-0 items-center justify-center rounded-full bg-marca-50 text-marca-700"><Truck class="size-6" aria-hidden="true" /></span>
        <span class="min-w-0 flex-1">
          <span class="block font-semibold">Pedir un acarreo</span>
          <span class="block text-sm text-stone-500">Para traer los materiales o llevarse los escombros</span>
        </span>
      </button>
      <button type="button" class="tarjeta flex min-h-16 items-center gap-3 px-4 py-3 text-left ring-1 ring-stone-200 active:bg-stone-50" @click="ferreteria">
        <span class="flex size-11 shrink-0 items-center justify-center rounded-full bg-marca-50 text-marca-700"><Wrench class="size-6" aria-hidden="true" /></span>
        <span class="min-w-0 flex-1">
          <span class="block font-semibold">Ir a la ferretería</span>
          <span class="block text-sm text-stone-500">Pide los materiales a un negocio del pueblo</span>
        </span>
      </button>
    </div>
    <UiButton bloque variante="fantasma" class="mt-3" @click="abierto = false">Ahora no</UiButton>
  </UiBottomSheet>
</template>
