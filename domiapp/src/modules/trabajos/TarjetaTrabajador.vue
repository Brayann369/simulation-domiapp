<script setup lang="ts">
// CU-75: un trabajador en la lista de resultados. En la entrega 2 se ve en "Así te ven".
import { BadgeCheck, MapPin, Sparkles, Star, Sun } from 'lucide-vue-next'
import type { VistaTrabajador } from '@/api'
import UiAvatar from '@/design/UiAvatar.vue'
import { anios, trabajos } from './formulario'

const props = defineProps<{ t: VistaTrabajador; to?: string }>()
const oficio = () => props.t.oficios[0]
</script>

<template>
  <component :is="to ? 'RouterLink' : 'div'" :to="to" class="tarjeta flex items-center gap-3 p-3">
    <UiAvatar :nombre="t.nombre" :foto="t.foto" :tamano="56" />
    <div class="min-w-0 flex-1">
      <p class="flex items-center gap-1 font-bold">
        <span class="truncate">{{ t.nombre }}</span>
        <BadgeCheck v-if="t.insignias.includes('verificado')" class="size-4 shrink-0 text-emerald-600" aria-label="Verificado" />
      </p>
      <p v-if="oficio()" class="truncate text-sm text-stone-600">
        {{ oficio()!.nombre }} · {{ anios(oficio()!.anios) }}{{ t.oficios.length > 1 ? ` · +${t.oficios.length - 1}` : '' }}
      </p>
      <p class="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-stone-500">
        <span class="flex items-center gap-0.5">
          <Star class="size-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />{{ t.totalResenas ? t.estrellas.toFixed(1) : 'Sin reseñas' }}
        </span>
        <span>{{ trabajos(t.trabajosConfirmados) }}</span>
        <span class="flex items-center gap-0.5"><MapPin class="size-3.5" aria-hidden="true" />{{ t.municipioBase.nombre }}</span>
      </p>
    </div>
    <div class="flex shrink-0 flex-col items-end gap-1">
      <span v-if="t.insignias.includes('disponible_hoy')" class="flex items-center gap-1 rounded-full bg-marca-50 px-2 py-0.5 text-xs font-semibold text-marca-700">
        <Sun class="size-3.5" aria-hidden="true" />Hoy
      </span>
      <span v-if="t.insignias.includes('nuevo')" class="flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-800">
        <Sparkles class="size-3.5" aria-hidden="true" />Nuevo
      </span>
    </div>
  </component>
</template>
