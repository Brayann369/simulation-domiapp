import { describe, expect, it } from 'vitest'
import { agrupar, claveDe, disenoActual, disenosDe, elegirDiseno } from '@/disenos/registro'

describe('diseños de pantalla', () => {
  it('agrupa los clones por ruta e ignora nombres fuera de la convención', () => {
    const r = agrupar({ './c-pedir/Diseno2.vue': 'a', './c-pedir/Diseno10.vue': 'b', './c-pedir/Diseno1.vue': 'x', './c-inicio/DisenoNuevo.vue': 'y' })
    expect([...r.keys()]).toEqual(['c-pedir'])
    expect([...r.get('c-pedir')!]).toEqual([[2, 'a'], [10, 'b']])
  })

  it('cada tipo de una ruta tiene sus propios diseños', () => {
    expect(claveDe({ name: 'c-pedir', params: { tipo: 'llevarme' } })).toBe('c-pedir.llevarme')
    expect(claveDe({ name: 'c-servicio', params: { id: 's-1' } })).toBe('c-servicio')
    expect(disenosDe('c-pedir.llevarme')).toEqual([1, 2, 3])
    expect(disenosDe('c-pedir.paquete')).toEqual([1, 2, 3])
    expect(disenosDe('c-pedir.compras')).toEqual([1, 2, 3])
    expect(disenosDe('c-pedir.pago')).toEqual([1, 2])
    expect(disenosDe('c-pedir.acarreo')).toEqual([1, 2])
  })

  it('sin clones, o si el elegido ya no existe, se ve el Diseño 1', () => {
    expect(disenosDe('ruta-sin-clones')).toEqual([1])
    elegirDiseno('ruta-sin-clones', 7)
    expect(disenoActual('ruta-sin-clones')).toBe(1)
  })
})
