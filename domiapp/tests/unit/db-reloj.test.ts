import { beforeEach, describe, expect, it } from 'vitest'
import { leer, mutar, reiniciar } from '@/mock/db'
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
    expect(db.usuarios.filter((u) => u.rol === 'conductor_carga')).toHaveLength(3)
    // 4 clientes de las cuentas demo + 8 clientes bot de las rutas compartidas (V7).
    expect(db.usuarios.filter((u) => u.rol === 'cliente')).toHaveLength(12)
    expect(db.rutas.filter((r) => r.estado === 'abierta')).toHaveLength(2)
    expect(db.negocios).toHaveLength(10)
    expect(db.direcciones.length).toBeGreaterThanOrEqual(40)
    expect(db.servicios.length).toBeGreaterThan(0)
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
