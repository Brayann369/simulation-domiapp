// Color de marca que se está probando en la demo (solo en desarrollo). Cambia los tokens `--color-marca-*`
// en toda la app; los diseños con paleta propia (`.tema-noche`, `.libreta`) los redefinen y no cambian.
import { computed, watch } from 'vue'
import { useStorage } from '@vueuse/core'
import { COLORES, esHex, legible, NARANJA, paleta, TONOS } from '@/design/colores'

/** Se conserva al recargar y pasa a los demás teléfonos de prueba (otras pestañas). */
const guardado = useStorage<string>('domiapp:color', NARANJA)

export const color = computed(() => (esHex(guardado.value) ? legible(guardado.value.toLowerCase()) : NARANJA))
export const colorDeLista = computed(() => COLORES.find((c) => c.hex === color.value))

/** Aplica un color. Devuelve true si era muy claro y hubo que oscurecerlo. */
export function elegirColor(hex: string): boolean {
  guardado.value = legible(hex.toLowerCase())
  return guardado.value !== hex.toLowerCase()
}

if (import.meta.env.DEV)
  watch(
    color,
    (hex) => {
      const raiz = document.documentElement.style
      const tonos = hex === NARANJA ? null : paleta(hex)
      for (const t of TONOS)
        if (tonos) raiz.setProperty(`--color-marca-${t}`, tonos[t])
        else raiz.removeProperty(`--color-marca-${t}`)
    },
    { immediate: true },
  )
