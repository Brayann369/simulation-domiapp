// "Abrir en mapas": manda el destino a la app de navegación del teléfono.
// En web abre Google Maps; en Android un enlace geo: abre la app de mapas que tenga el usuario.
// Solo se envían coordenadas (no la dirección ni datos del cliente).
// En Capacitor se cambia por @capacitor/app-launcher (o el plugin de navegación que se elija).
import type { Punto } from '@/domain/types'

const coord = (p: Punto) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`

/** Enlace de Google Maps con la ruta hasta el punto (funciona en cualquier navegador). */
export function urlGoogleMaps(destino: Punto): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${coord(destino)}&travelmode=driving`
}

/** Enlace geo: estándar (Android). */
export function urlGeo(destino: Punto): string {
  return `geo:${coord(destino)}?q=${coord(destino)}`
}

export function abrirEnMapas(destino: Punto): void {
  const android = typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent)
  if (android) {
    window.location.href = urlGeo(destino)
    return
  }
  window.open(urlGoogleMaps(destino), '_blank', 'noopener')
}
