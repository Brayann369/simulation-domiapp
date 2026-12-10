import type { GeoApi } from '@/api/contratos'
import { distanciaM, fueraDelCasco } from '@/domain/rules/geo'
import { esPrestador } from '@/domain/types'
import { leer } from '../db'
import { copia, red } from './util'

const sinTildes = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export const geoMock: GeoApi = {
  async municipios() {
    await red('lectura')
    return copia(leer().municipios)
  },

  async buscarDirecciones(texto, municipioId) {
    await red('lectura')
    const q = sinTildes(texto.trim())
    return copia(
      leer()
        .direcciones.filter((d) => !municipioId || d.municipioId === municipioId)
        .filter((d) => !q || sinTildes(`${d.texto} ${d.referencia ?? ''}`).includes(q))
        .slice(0, 8),
    )
  },

  async describirPunto(p) {
    await red('lectura')
    const db = leer()
    const municipio = [...db.municipios].sort((a, b) => distanciaM(p, a.centro) - distanciaM(p, b.centro))[0]!
    const cercana = [...db.direcciones].sort((a, b) => distanciaM(p, a.punto) - distanciaM(p, b.punto))[0]
    const fuera = fueraDelCasco(p, municipio)
    const base = cercana && distanciaM(p, cercana.punto) < 400 ? `Cerca de ${cercana.texto.split(' · ')[0]}` : `Punto en el mapa`
    return {
      texto: `${base}, ${municipio.nombre}${fuera ? ' (zona rural)' : ''}`,
      municipioId: municipio.id,
      fueraDelPueblo: fuera,
    }
  },

  async prestadoresDisponibles() {
    await red('lectura')
    return leer()
      .usuarios.filter(esPrestador)
      .filter((p) => p.estadoCuenta === 'activa' && p.disponibilidad.activo)
      .map((p) => ({ id: p.id, rol: p.rol, vehiculo: p.vehiculo.tipo, punto: p.ubicacion }))
  },
}
