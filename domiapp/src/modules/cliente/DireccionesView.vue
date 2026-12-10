<script setup lang="ts">
import { computed } from 'vue'
import { Briefcase, Home, MapPin, Plus } from 'lucide-vue-next'
import UiTopBar from '@/design/UiTopBar.vue'
import UiButton from '@/design/UiButton.vue'
import UiEmptyState from '@/design/UiEmptyState.vue'
import UiListItem from '@/design/UiListItem.vue'
import { useSesion } from '@/stores/sesion'

const sesion = useSesion()
const dirs = computed(() => sesion.cliente?.direcciones ?? [])
const icono = (etiqueta: string) => (/casa/i.test(etiqueta) ? Home : /trabajo/i.test(etiqueta) ? Briefcase : MapPin)
</script>

<template>
  <UiTopBar titulo="Mis direcciones" atras="/c/perfil" />
  <main class="px-4 py-5">
    <UiEmptyState v-if="!dirs.length" :icono="MapPin" titulo="Sin direcciones guardadas" texto="Guarda tu casa o tu trabajo para pedir más rápido." />
    <div v-else class="tarjeta divide-y divide-stone-100 overflow-hidden">
      <UiListItem v-for="d in dirs" :key="d.id" :icono="icono(d.etiqueta)" :titulo="d.etiqueta" :subtitulo="d.texto" :to="`/c/perfil/direcciones/${d.id}`" />
    </div>
    <RouterLink to="/c/perfil/direcciones/nueva" class="mt-5 block">
      <UiButton bloque variante="secundario"><Plus class="size-5" />Agregar dirección</UiButton>
    </RouterLink>
  </main>
</template>
