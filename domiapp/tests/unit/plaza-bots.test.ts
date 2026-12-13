// V10, La Plaza, Fase 6: bots periódicos (P13, sección 17), escenarios "Vecino nuevo" y "Tope de alertas", y
// métricas (visitas, compartidos y PlazaApi.metricas).
import { beforeEach, describe, expect, it } from 'vitest'
import { api } from '@/api'
import { ApiError } from '@/api/errores'
import { CONFIG, TIEMPO } from '@/domain/config'
import { claveDia } from '@/domain/rules/rodamiento'
import { leer, type TareaBotPlaza } from '@/mock/db'
import { ahora } from '@/mock/clock'
import { escribir } from '@/mock/server/util'
import { correrBotPlaza } from '@/mock/bots/plaza'
import { pasoBotsPlaza, plazaBotsSim, TAREAS_BOT_PLAZA, tocaBotPlaza } from '@/mock/bots/plazaActividad'
import { plazaAdmin, VECINOS } from '@/mock/server/plaza/admin'
import { PLAZA_ALCALDIA, PLAZA_DOMICILIARIO_REPORTERO, PLAZA_MODERADOR, PLAZA_NEGOCIO } from '@/mock/seed/plaza'
import { baseLimpia, otroTelefono } from './preparar'

const B = CONFIG.plaza.bots
const LAURA = 'c-basico'

async function como(id: string) {
  otroTelefono()
  await api.auth.entrarComoDemo(id)
}

async function codigoDe(p: Promise<unknown>) {
  try {
    await p
  } catch (e) {
    return e instanceof ApiError ? e.codigo : String(e)
  }
  return null
}

/** Le toca solo a `tarea` en el instante t (las demás, dentro de 100 días). */
function correr(tarea: TareaBotPlaza, t = ahora()): string[] {
  const hechos: string[] = []
  escribir((db) => {
    db.plazaBots = Object.fromEntries(TAREAS_BOT_PLAZA.map((k) => [k, k === tarea ? t : t + 100 * TIEMPO.DIA]))
    pasoBotsPlaza(db, t, () => 0, hechos)
  })
  return hechos
}

const pubsDe = (tipo: 'usuario' | 'negocio', id: string) => leer().plazaPublicaciones.filter((p) => p.autor.tipo === tipo && p.autor.id === id)

beforeEach(() => baseLimpia())

describe('agenda de los bots', () => {
  it('la primera vez solo agenda: nadie comenta ni publica apenas se abre la base', () => {
    const antes = leer()
    const t = ahora()
    correrBotPlaza(t)
    const db = leer()
    expect(Object.keys(db.plazaBots).sort()).toEqual([...TAREAS_BOT_PLAZA].sort())
    expect(db.plazaBots.comentario).toBeGreaterThanOrEqual(t + B.minutosComentario[0] * TIEMPO.MIN)
    expect(db.plazaBots.comentario).toBeLessThanOrEqual(t + B.minutosComentario[1] * TIEMPO.MIN)
    expect(db.plazaComentarios).toHaveLength(antes.plazaComentarios.length)
    expect(db.plazaPublicaciones).toHaveLength(antes.plazaPublicaciones.length)
    expect(db.plazaReportes).toHaveLength(antes.plazaReportes.length)
    // Ya no hay nada que hacer hasta el siguiente turno.
    expect(tocaBotPlaza(db, t)).toBe(false)
  })

  it('la promoción toca a la hora configurada: hoy si aún no llega, si no mañana', () => {
    correrBotPlaza(ahora())
    const turno = new Date(leer().plazaBots.promocion!)
    expect(turno.getHours()).toBe(B.horaPromocion)
    expect(turno.getTime()).toBeGreaterThan(ahora())
    expect(turno.getTime() - ahora()).toBeLessThanOrEqual(TIEMPO.DIA)
  })

  it('apagados no hacen nada ni se agendan', () => {
    plazaBotsSim.activar(false)
    expect(tocaBotPlaza(leer(), ahora())).toBe(false)
    expect(correrBotPlaza(ahora()).size).toBe(0)
    expect(leer().plazaBots).toEqual({})
    expect(() => plazaBotsSim.actuarYa()).toThrow('apagados')
  })
})

describe('cada bot', () => {
  it('un vecino comenta algo reciente de su municipio que no escribió él, y le toca otra vez después', () => {
    const antes = leer().plazaComentarios.length
    const t = ahora()
    expect(correr('comentario', t)[0]).toMatch(/comentó/)
    const db = leer()
    expect(db.plazaComentarios).toHaveLength(antes + 1)
    const c = db.plazaComentarios.at(-1)!
    expect(VECINOS).toContain(c.autor.id)
    const p = db.plazaPublicaciones.find((x) => x.id === c.publicacionId)!
    expect(p.estado).toBe('publicada')
    expect(p.municipioId).toBe(db.usuarios.find((u) => u.id === c.autor.id)!.municipioId)
    expect(p.autor.id).not.toBe(c.autor.id)
    expect(p.totalComentarios).toBe(db.plazaComentarios.filter((x) => x.publicacionId === p.id && x.estado === 'visible').length)
    expect(db.plazaBots.comentario).toBe(t + B.minutosComentario[0] * TIEMPO.MIN)
  })

  it('un vecino da Me gusta una sola vez a cada publicación', () => {
    const antes = leer().plazaMeGusta.length
    correr('meGusta')
    correr('meGusta')
    const db = leer()
    const nuevos = db.plazaMeGusta.slice(antes)
    expect(nuevos).toHaveLength(2)
    expect(nuevos[0]!.publicacionId).not.toBe(nuevos[1]!.publicacionId)
    for (const m of nuevos) expect(db.plazaPublicaciones.find((p) => p.id === m.publicacionId)!.totalMeGusta).toBeGreaterThan(0)
  })

  it('la alcaldía publica un comunicado oficial sin revisión', () => {
    const antes = pubsDe('usuario', PLAZA_ALCALDIA).length
    correr('comunicado')
    const nuevas = pubsDe('usuario', PLAZA_ALCALDIA).slice(antes)
    expect(nuevas).toHaveLength(1)
    expect(nuevas[0]).toMatchObject({ seccion: 'noticia', categoria: 'comunicados', estado: 'publicada', urgente: false })
  })

  it('el negocio publica una promoción al día (RN-74)', () => {
    const manana = ahora() + TIEMPO.DIA
    const antes = pubsDe('negocio', PLAZA_NEGOCIO).length
    expect(correr('promocion', manana)).toHaveLength(1)
    expect(correr('promocion', manana + TIEMPO.HORA)).toHaveLength(0)
    const nuevas = pubsDe('negocio', PLAZA_NEGOCIO).slice(antes)
    expect(nuevas).toHaveLength(1)
    expect(nuevas[0]).toMatchObject({ seccion: 'comunidad', categoria: 'promociones', estado: 'publicada' })
    expect(claveDia(nuevas[0]!.creadaEn)).toBe(claveDia(manana))
  })

  it('el domiciliario bot reporta hasta tener los sin revisar del máximo', () => {
    const sinRevisar = () => leer().plazaReportes.filter((r) => r.domiciliarioId === PLAZA_DOMICILIARIO_REPORTERO && r.estado === 'nuevo').length
    for (let i = 0; i < B.maxReportesSinRevisar + 1; i++) correr('reporte')
    expect(sinRevisar()).toBe(B.maxReportesSinRevisar)
    expect(leer().plazaReportes.at(-1)!.fotos).toHaveLength(1)
  })

  it('"Que actúen ya" hace todo lo que puede de una vez', () => {
    correrBotPlaza(ahora())
    const hechos = plazaBotsSim.actuarYa()
    expect(hechos.some((h) => /comentó/.test(h))).toBe(true)
    expect(hechos.some((h) => /comunicado/.test(h))).toBe(true)
    expect(Object.values(leer().plazaBots).every((t) => t! > ahora())).toBe(true)
  })
})

describe('escenarios', () => {
  it('Vecino nuevo: un vecino bot Nuevo publica en Comunidad, queda en revisión y se aprueba', () => {
    const msg = plazaBotsSim.vecinoNuevo()
    expect(msg).toMatch(/revisión/)
    const pendiente = leer().plazaPublicaciones.at(-1)!
    expect(pendiente).toMatchObject({ seccion: 'comunidad', estado: 'pendiente' })
    expect(VECINOS).toContain(pendiente.autor.id)
    expect(plazaAdmin.pendientes().map((p) => p.id)).toContain(pendiente.id)
    const perfil = leer().plazaPerfiles.find((p) => p.autor.id === pendiente.autor.id)!
    expect(perfil.nivel).toBe('nuevo')
    expect(perfil.aceptoReglasEn).toBeDefined()
    plazaAdmin.aprobar(pendiente.id, PLAZA_MODERADOR)
    expect(leer().plazaPublicaciones.find((p) => p.id === pendiente.id)!.estado).toBe('publicada')
  })

  it('Tope de alertas: llena el cupo y la siguiente sale urgente sin alerta (RN-75)', () => {
    const max = CONFIG.plaza.maxAlertasDiaMunicipio
    const r = plazaBotsSim.topeDeAlertas()
    expect(r).toEqual({ publicadas: max + 1, conAlerta: max })
    const urgentes = pubsDe('usuario', PLAZA_ALCALDIA).filter((p) => p.urgente)
    expect(urgentes.filter((p) => p.alertaEnviadaEn !== undefined)).toHaveLength(max)
    expect(urgentes.at(-1)!.alertaEnviadaEn).toBeUndefined()
    // Otra vez el mismo día: ya no hay cupo, sale una sola y sin alerta.
    expect(plazaBotsSim.topeDeAlertas()).toEqual({ publicadas: 1, conAlerta: 0 })
  })
})

describe('métricas', () => {
  it('entrar al feed cuenta a la persona una vez al día; compartir suma en el día', async () => {
    await como(LAURA)
    await api.plaza.feed({ municipioId: 'barbosa', seccion: 'noticia' })
    await api.plaza.feed({ municipioId: 'barbosa', seccion: 'comunidad' })
    await api.plaza.enlaceCompartir('pl-c-perro')
    const hoy = leer().plazaActividad.filter((a) => a.municipioId === 'barbosa' && a.dia === claveDia(ahora()))
    expect(hoy).toHaveLength(1)
    expect(hoy[0]!.visitantes).toEqual([LAURA])
    expect(hoy[0]!.compartidos).toBe(1)
  })

  it('PlazaApi.metricas: solo moderadores; trae la semana con hoy al final', async () => {
    await como(LAURA)
    expect(await codigoDe(api.plaza.metricas('barbosa'))).toBe('no_permitido')
    await como(PLAZA_MODERADOR)
    const m = await api.plaza.metricas('barbosa')
    expect(m.dias).toHaveLength(CONFIG.plaza.diasMetricas)
    expect(m.dias.at(-1)!.dia).toBe(claveDia(ahora()))
    // El seed trae visitas de los días anteriores, así la tabla no arranca vacía.
    expect(m.dias.slice(0, -1).some((d) => d.visitantes > 0)).toBe(true)
    expect(m.totales.publicaciones).toBeGreaterThan(0)
    expect(await codigoDe(api.plaza.metricas('no-existe'))).toBe('datos_invalidos')
  })
})
