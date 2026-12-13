import { beforeEach, describe, expect, it } from 'vitest'
import { DB_VERSION, leer, mutar, reiniciar } from '@/mock/db'
import { ahora, avanzar, fijarVelocidad } from '@/mock/clock'
import { escuchar } from '@/mock/bus'
import { TIEMPO } from '@/domain/config'
import { baseLimpia } from './preparar'

describe('base simulada', () => {
  beforeEach(baseLimpia)

  it('siembra los datos del plan', () => {
    const db = leer()
    expect(db.municipios.map((m) => m.id)).toEqual(['barbosa', 'guepsa', 'velez', 'moniquira'])
    expect(db.usuarios.filter((u) => u.rol === 'domiciliario')).toHaveLength(12)
    expect(db.usuarios.filter((u) => u.rol === 'conductor_carga')).toHaveLength(4)
    // 4 clientes de las cuentas demo + 8 clientes bot de las rutas compartidas (V7)
    // + 11 clientes con oficio del seed de Trabajos (V9) + 5 cuentas de La Plaza (V10).
    expect(db.usuarios.filter((u) => u.rol === 'cliente')).toHaveLength(28)
    expect(db.rutas.filter((r) => r.estado === 'abierta')).toHaveLength(2)
    expect(db.negocios).toHaveLength(10)
    expect(db.direcciones.length).toBeGreaterThanOrEqual(40)
    expect(db.servicios.length).toBeGreaterThan(0)
    // V9: lista de oficios de P12, 13 trabajadores sembrados, 5 publicaciones (entregas 4 y 6) y 3 reportes.
    expect(db.version).toBe(DB_VERSION)
    expect(db.oficios).toHaveLength(37)
    expect(db.perfilesTrabajador).toHaveLength(13)
    expect(db.publicaciones.map((p) => p.id)).toEqual(['pub-seed-1', 'pub-seed-2', 'pub-seed-3', 'pub-seed-4', 'pub-seed-5'])
    // Solo la del muro trae un interesado (cada publicación con sus propias listas).
    expect(db.publicaciones.map((p) => p.interesados.length)).toEqual([1, 0, 0, 0, 0])
    expect(db.reportesTrabajo).toHaveLength(3)
    expect(db.oficiosPropuestos.map((o) => o.texto)).toEqual(['Tejedora'])
  })

  it('V9: una base de la versión 9 pasa a la actual sin perder datos', () => {
    const actual = leer()
    const usuarios = actual.usuarios.length
    const servicios = actual.servicios.length
    const v9 = JSON.parse(JSON.stringify(actual)) as Record<string, unknown>
    v9.version = 9
    for (const k of ['oficios', 'oficiosPropuestos', 'perfilesTrabajador', 'publicaciones', 'chatsTrabajo', 'mensajesTrabajo', 'acuerdosTrabajo', 'alertasTrabajo', 'reportesTrabajo', 'recomendacionesDia', 'botPlanesTrabajos', 'semillaTrabajos'])
      delete v9[k]
    ;(v9.usuarios as { nombre: string }[])[0]!.nombre = 'Dato de prueba'
    localStorage.setItem('domiapp:db', JSON.stringify(v9))
    window.dispatchEvent(new StorageEvent('storage', { key: 'domiapp:db' }))
    const migrada = leer()
    expect(migrada.version).toBe(DB_VERSION)
    expect(migrada.usuarios).toHaveLength(usuarios)
    expect(migrada.usuarios[0]!.nombre).toBe('Dato de prueba')
    expect(migrada.servicios).toHaveLength(servicios)
    expect(migrada.oficios).toHaveLength(37)
    expect(migrada.perfilesTrabajador).toHaveLength(13)
    expect(migrada.semillaTrabajos).toBeGreaterThan(0)
  })

  it('V10: una base de la versión 10 pasa a la 11 con La Plaza, sin perder datos', () => {
    const actual = leer()
    const v10 = JSON.parse(JSON.stringify(actual)) as Record<string, unknown>
    v10.version = 10
    for (const k of ['plazaPerfiles', 'plazaPublicaciones', 'plazaAcciones', 'plazaComentarios', 'plazaMeGusta', 'semillaPlaza']) delete v10[k]
    v10.usuarios = (v10.usuarios as { id: string }[]).filter((u) => !u.id.startsWith('pl-'))
    ;(v10.usuarios as { nombre: string }[])[0]!.nombre = 'Dato de prueba'
    localStorage.setItem('domiapp:db', JSON.stringify(v10))
    window.dispatchEvent(new StorageEvent('storage', { key: 'domiapp:db' }))
    const migrada = leer()
    expect(migrada.version).toBe(DB_VERSION)
    expect(migrada.usuarios[0]!.nombre).toBe('Dato de prueba')
    expect(migrada.usuarios).toHaveLength(actual.usuarios.length)
    expect(migrada.perfilesTrabajador).toHaveLength(actual.perfilesTrabajador.length)
    expect(migrada.plazaPublicaciones).toHaveLength(actual.plazaPublicaciones.length)
    expect(migrada.plazaComentarios).toHaveLength(actual.plazaComentarios.length)
    expect(migrada.semillaPlaza).toBeGreaterThan(0)
  })

  it('persiste, avisa por el bus y se reinicia', () => {
    let avisos = 0
    const quitar = escuchar((e) => e.tipo === 'db' && avisos++)
    mutar((db) => {
      db.usuarios[0]!.nombre = 'Cambiado Ya'
    })
    expect(JSON.parse(localStorage.getItem('domiapp:db')!).usuarios[0].nombre).toBe('Cambiado Ya')
    reiniciar()
    expect(leer().usuarios[0]!.nombre).not.toBe('Cambiado Ya')
    expect(avisos).toBe(2)
    quitar()
  })
})

describe('reloj simulado', () => {
  beforeEach(baseLimpia)

  it('avanza y acelera', () => {
    const t0 = ahora()
    avanzar(TIEMPO.HORA)
    expect(ahora() - t0).toBeGreaterThanOrEqual(TIEMPO.HORA)
    fijarVelocidad(60)
    expect(leer().reloj.velocidad).toBe(60)
  })
})
