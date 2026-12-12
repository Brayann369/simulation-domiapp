<script setup lang="ts">
// Mapa con Leaflet y teselas de OpenStreetMap. Los marcadores son divIcon para no depender de imágenes.
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import L from 'leaflet'
import type { Punto } from '@/domain/types'

export interface Marcador {
  id: string
  punto: Punto
  tipo: 'prestador' | 'carga' | 'pin' | 'yo' | 'origen' | 'destino'
  titulo?: string
}

const props = withDefaults(
  defineProps<{
    centro: Punto
    zoom?: number
    marcadores?: Marcador[]
    seleccionable?: boolean
    alto?: string
    /** Línea del trayecto (p. ej. [origen, destino]). */
    ruta?: Punto[]
    /** Si es true, encuadra marcadores y ruta cada vez que cambian de cantidad. */
    encuadrar?: boolean
  }>(),
  { zoom: 15, marcadores: () => [], alto: '100%', ruta: () => [], encuadrar: false },
)
const emit = defineEmits<{ elegir: [p: Punto] }>()

const el = ref<HTMLDivElement>()
let mapa: L.Map | null = null
let capa: L.LayerGroup | null = null

const HTML: Record<Marcador['tipo'], string> = {
  prestador: '<div style="background:var(--color-marca-400)" class="mk">🏍️</div>',
  carga: '<div style="background:#334155" class="mk">🚚</div>',
  yo: '<div class="mk-yo"></div>',
  pin: '<div class="mk-pin">📍</div>',
  origen: '<div style="background:#16a34a" class="mk">A</div>',
  destino: '<div style="background:#dc2626" class="mk">B</div>',
}

let ultimoEncuadre = -1

function pintar() {
  if (!mapa || !capa) return
  capa.clearLayers()
  if (props.ruta.length > 1)
    L.polyline(
      props.ruta.map((p) => [p.lat, p.lng] as [number, number]),
      { className: 'mk-ruta', weight: 5, opacity: 0.8, dashArray: '8 8' },
    ).addTo(capa)
  for (const m of props.marcadores) {
    const icono = L.divIcon({ html: HTML[m.tipo], className: '', iconSize: [34, 34], iconAnchor: m.tipo === 'pin' ? [17, 32] : [17, 17] })
    L.marker([m.punto.lat, m.punto.lng], { icon: icono, title: m.titulo, keyboard: false }).addTo(capa)
  }
  const puntos = [...props.marcadores.map((m) => m.punto), ...props.ruta]
  if (props.encuadrar && puntos.length > 1 && puntos.length !== ultimoEncuadre) {
    ultimoEncuadre = puntos.length
    mapa.fitBounds(L.latLngBounds(puntos.map((p) => [p.lat, p.lng] as [number, number])), { padding: [40, 40], maxZoom: 17 })
  }
}

onMounted(() => {
  mapa = L.map(el.value!, { zoomControl: false, attributionControl: true }).setView([props.centro.lat, props.centro.lng], props.zoom)
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '© OpenStreetMap',
  }).addTo(mapa)
  capa = L.layerGroup().addTo(mapa)
  if (props.seleccionable) mapa.on('click', (e: L.LeafletMouseEvent) => emit('elegir', { lat: e.latlng.lat, lng: e.latlng.lng }))
  pintar()
  // El contenedor puede cambiar de tamaño al montarse dentro de hojas o transiciones.
  setTimeout(() => mapa?.invalidateSize(), 250)
})

watch(() => [props.marcadores, props.ruta], pintar, { deep: true })
watch(
  () => props.centro,
  (c) => mapa?.panTo([c.lat, c.lng]),
)

onBeforeUnmount(() => {
  mapa?.remove()
  mapa = null
})
</script>

<template>
  <div ref="el" class="ui-mapa z-0 w-full" :style="{ height: alto }" role="application" aria-label="Mapa" />
</template>

<style>
.ui-mapa .mk {
  display: flex;
  height: 34px;
  width: 34px;
  align-items: center;
  justify-content: center;
  border: 3px solid white;
  border-radius: 9999px;
  font-size: 15px;
  box-shadow: 0 2px 8px rgb(0 0 0 / 0.3);
}
.ui-mapa .mk-ruta {
  stroke: var(--color-marca-400);
}
.ui-mapa .mk-yo {
  margin: 8px;
  height: 18px;
  width: 18px;
  border: 3px solid white;
  border-radius: 9999px;
  background: #2563eb;
  box-shadow: 0 0 0 8px rgb(37 99 235 / 0.2);
}
.ui-mapa .mk-pin {
  font-size: 30px;
  line-height: 34px;
  text-align: center;
  filter: drop-shadow(0 2px 3px rgb(0 0 0 / 0.35));
}
</style>
