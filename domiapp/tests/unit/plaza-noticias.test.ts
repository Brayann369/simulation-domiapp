// V10, La Plaza, Fase 4: servidor simulado de noticias urgentes con alerta (CU-109, RN-75), fijadas
// (CU-108, RN-76), verificación y roles (CU-110) y reportes de domiciliarios con premio en el
// rodamiento (CU-104, CU-107, RN-86).
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { api } from '@/api'
import type { AlertaPlaza, NuevaPublicacionPlaza, NuevoReportePlaza } from '@/api/contratos'
import { ApiError } from '@/api/errores'
import { CONFIG, TIEMPO } from '@/domain/config'
import { claveDia } from '@/domain/rules/rodamiento'
import { leer } from '@/mock/db'
import { ahora, avanzar } from '@/mock/clock'
import { plazaNoticiasSim } from '@/mock/server/plaza/admin'
import { cerrarDiasPendientes } from '@/mock/server/rodamiento'
import { PLAZA_ADMIN, PLAZA_ALCALDIA, PLAZA_MODERADOR, PLAZA_REPORTE_SEED, PLAZA_REPORTERO } from '@/mock/seed/plaza'
import { baseLimpia, otroTelefono } from './preparar'

const P = CONFIG.plaza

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

const urgente = (texto = 'Cierre total de la vía a Vélez por derrumbe en el kilómetro 4'): NuevaPublicacionPlaza => ({
  seccion: 'noticia',
  categoria: 'vias',
  texto,
  medios: [],
  urgente: true,
})
const foto = { tipo: 'imagen' as const, ref: '/plaza/accidente.svg', refMiniatura: '/plaza/accidente.svg', ancho: 640, alto: 480 }
const reporte = (texto = 'Choque entre un carro y una moto frente al parque'): NuevoReportePlaza => ({ texto, fotos: [foto], mostrarNombre: false })

const titulos = (usuarioId: string) => (leer().notificaciones?.[usuarioId] ?? []).map((n) => n.titulo)
const pub = (id: string) => leer().plazaPublicaciones.find((p) => p.id === id)!

let alertas: AlertaPlaza[] = []
let dejar: () => void = () => {}
beforeEach(() => {
  baseLimpia()
  alertas = []
  dejar = api.tiempoReal.escuchar((e) => {
    if (e.tipo === 'plaza:alerta') alertas.push(e.alerta)
  })
})
afterEach(() => dejar())

describe('CU-109: noticia urgente con alerta', () => {
  it('la entidad publica urgente: queda fijada 6 horas, sale la alerta y se notifica a todo el municipio', async () => {
    await como(PLAZA_ALCALDIA)
    const p = await api.plaza.publicar(urgente())
    expect(p).toMatchObject({ estado: 'publicada', urgente: true, alertaEnviada: true, fijada: true })
    expect(pub(p.id).fijadaHasta! - pub(p.id).alertaEnviadaEn!).toBe(P.horasFijadaUrgente * TIEMPO.HORA)
    expect(alertas).toHaveLength(1)
    expect(alertas[0]).toMatchObject({ municipioId: 'barbosa', publicacionId: p.id, autorUsuarioId: PLAZA_ALCALDIA })
    expect(titulos('c-verificado')).toContain('Alerta en Barbosa')
    // A quien la publicó no le llega su propia alerta, ni a los de otro municipio.
    expect(titulos(PLAZA_ALCALDIA)).not.toContain('Alerta en Barbosa')
    const deVelez = leer().usuarios.find((u) => u.municipioId === 'velez')
    if (deVelez) expect(titulos(deVelez.id)).not.toContain('Alerta en Barbosa')
  })

  it(`RN-75: la urgente número ${P.maxAlertasDiaMunicipio + 1} del día sale fijada, sin alerta, y se le avisa al autor`, async () => {
    await como(PLAZA_ALCALDIA)
    for (let i = 0; i < P.maxAlertasDiaMunicipio; i++) expect((await api.plaza.publicar(urgente(`Aviso urgente número ${i + 1} para el municipio`))).alertaEnviada).toBe(true)
    const tercera = await api.plaza.publicar(urgente('Tercer aviso urgente del día para el municipio'))
    expect(tercera).toMatchObject({ estado: 'publicada', urgente: true, alertaEnviada: false, fijada: true })
    expect(alertas).toHaveLength(P.maxAlertasDiaMunicipio)
    expect(titulos(PLAZA_ALCALDIA)).toContain('Tu noticia urgente salió sin alerta')
    // Al día siguiente vuelve a haber cupo.
    avanzar(TIEMPO.DIA)
    expect((await api.plaza.publicar(urgente('Aviso urgente del día siguiente para el municipio'))).alertaEnviada).toBe(true)
  })

  it('el reportero y las cuentas comunes no marcan urgente; en Comunidad tampoco', async () => {
    await como(PLAZA_REPORTERO)
    expect(await codigoDe(api.plaza.publicar(urgente()))).toBe('no_permitido')
    expect((await api.plaza.miPerfil()).puedeMarcarUrgente).toBe(false)
    await como(PLAZA_ALCALDIA)
    expect((await api.plaza.miPerfil()).puedeMarcarUrgente).toBe(true)
    expect(await codigoDe(api.plaza.publicar({ ...urgente(), seccion: 'comunidad', categoria: 'ayudas' }))).toBe('no_permitido')
  })

  it('marcar urgente después: la entidad en sus noticias, el administrador en cualquiera', async () => {
    await como(PLAZA_ALCALDIA)
    const propia = await api.plaza.publicar({ ...urgente(), urgente: false })
    expect(await codigoDe(api.plaza.marcarUrgente('pl-n-feria'))).toBe('no_permitido') // no es suya
    expect(await api.plaza.marcarUrgente(propia.id)).toEqual({ alertaEnviada: true })
    expect(await codigoDe(api.plaza.marcarUrgente(propia.id))).toBe('datos_invalidos') // ya es urgente
    await como(PLAZA_ADMIN)
    expect(await api.plaza.marcarUrgente('pl-n-feria')).toEqual({ alertaEnviada: true })
    expect(leer().plazaAcciones.filter((a) => a.accion === 'urgente')).toHaveLength(2)
  })
})

describe('CU-108, RN-76: fijar', () => {
  const noticia = (texto: string): NuevaPublicacionPlaza => ({ seccion: 'noticia', categoria: 'general', texto, medios: [] })
  const fijadasNoticias = () => leer().plazaPublicaciones.filter((p) => p.municipioId === 'barbosa' && p.seccion === 'noticia' && p.estado === 'publicada' && (p.fijadaHasta ?? 0) > ahora())

  it('solo el administrador fija; con 3 vigentes no deja otra, y una urgente desplaza la que vence primero', async () => {
    await como(PLAZA_ALCALDIA)
    const a = await api.plaza.publicar(noticia('Jornada de vacunación el sábado en el parque principal'))
    const b = await api.plaza.publicar(noticia('Cambio de horario de la biblioteca municipal desde el lunes'))
    const c = await api.plaza.publicar(noticia('Inscripciones abiertas para la escuela de fútbol municipal'))
    expect(await codigoDe(api.plaza.fijar(a.id, 24))).toBe('no_permitido')
    await como(PLAZA_ADMIN)
    const yaFijadas = fijadasNoticias().length // la farmacia de turno del seed
    const aFijar = [a, b, c].slice(0, P.maxFijadasPorPestana - yaFijadas)
    for (const x of aFijar) await api.plaza.fijar(x.id, 48)
    expect(fijadasNoticias()).toHaveLength(P.maxFijadasPorPestana)
    const sobra = [a, b, c][aFijar.length]!
    expect(await codigoDe(api.plaza.fijar(sobra.id, 24))).toBe('datos_invalidos')
    // La urgente entra igual y la que vence primero deja de estar fijada.
    const venceAntes = [...fijadasNoticias()].sort((x, y) => x.fijadaHasta! - y.fijadaHasta!)[0]!
    const u = await api.plaza.publicar(urgente())
    expect(u.fijada).toBe(true)
    expect(fijadasNoticias()).toHaveLength(P.maxFijadasPorPestana)
    expect(pub(venceAntes.id).fijadaHasta).toBeUndefined()
  })

  it('desfijar: la saca de arriba del feed', async () => {
    await como(PLAZA_ADMIN)
    const feed = async () => (await api.plaza.feed({ municipioId: 'barbosa', seccion: 'noticia' })).items
    expect((await feed())[0]).toMatchObject({ id: 'pl-n-farmacia', fijada: true })
    await api.plaza.desfijar('pl-n-farmacia')
    expect((await feed()).find((p) => p.id === 'pl-n-farmacia')?.fijada).toBe(false)
    expect(await codigoDe(api.plaza.desfijar('pl-n-farmacia'))).toBe('datos_invalidos')
  })
})

describe('CU-110: verificar cuentas y roles', () => {
  it('el administrador hace reportera a Laura: puede publicar en Noticias, con insignia y aviso', async () => {
    await como('c-basico')
    expect((await api.plaza.miPerfil()).secciones).not.toContain('noticia')
    await como(PLAZA_MODERADOR)
    expect(await codigoDe(api.plaza.verificarCuenta({ tipo: 'usuario', id: 'c-basico' }, 'reportero'))).toBe('no_permitido')
    await como(PLAZA_ADMIN)
    await api.plaza.verificarCuenta({ tipo: 'usuario', id: 'c-basico' }, 'reportero')
    expect(titulos('c-basico')).toContain('Tu cuenta de La Plaza es reportero verificado')
    await como('c-basico')
    const perfil = await api.plaza.miPerfil()
    expect(perfil).toMatchObject({ verificacion: 'reportero', sinRevision: true, puedeMarcarUrgente: false })
    expect(perfil.secciones).toContain('noticia')
    await api.plaza.aceptarReglas()
    const p = await api.plaza.publicar({ seccion: 'noticia', categoria: 'general', texto: 'Mañana no hay servicio de bus al mediodía', medios: [] })
    expect(p).toMatchObject({ estado: 'publicada', autor: { verificacion: 'reportero' } })
  })

  it('una entidad necesita el nombre con el que publica; quitar la insignia la saca de Noticias', async () => {
    await como(PLAZA_ADMIN)
    expect(await codigoDe(api.plaza.verificarCuenta({ tipo: 'usuario', id: 'c-basico' }, 'entidad'))).toBe('datos_invalidos')
    await api.plaza.verificarCuenta({ tipo: 'usuario', id: 'c-basico' }, 'entidad', 'Bomberos Barbosa')
    expect(leer().plazaPerfiles.find((p) => p.autor.id === 'c-basico')).toMatchObject({ verificacion: 'entidad', nombreVerificado: 'Bomberos Barbosa' })
    await api.plaza.verificarCuenta({ tipo: 'usuario', id: 'c-basico' }, 'ninguna')
    await como('c-basico')
    expect((await api.plaza.miPerfil()).secciones).not.toContain('noticia')
  })

  it('el administrador nombra moderadora a Laura; no cambia su propio rol', async () => {
    await como(PLAZA_ADMIN)
    expect(await codigoDe(api.plaza.cambiarRol(PLAZA_ADMIN, 'usuario'))).toBe('no_permitido')
    await api.plaza.cambiarRol('c-basico', 'moderador')
    await como('c-basico')
    expect(await api.plaza.pendientes()).toBeInstanceOf(Array)
    expect(titulos('c-basico')).toContain('Ahora eres moderador en La Plaza')
  })
})

describe('CU-104, CU-107, RN-86: reportes de domiciliarios', () => {
  it('el domiciliario envía con la ubicación del momento; el cliente y el conductor de carga no pueden', async () => {
    await como('c-basico')
    expect((await api.plaza.miPerfil()).puedeReportar).toBe(false)
    expect(await codigoDe(api.plaza.enviarReporte(reporte()))).toBe('no_permitido')
    await como('k-01')
    expect(await codigoDe(api.plaza.enviarReporte(reporte()))).toBe('no_permitido')
    await como('p-01')
    expect((await api.plaza.miPerfil()).puedeReportar).toBe(true)
    const r = await api.plaza.enviarReporte(reporte())
    const p01 = leer().usuarios.find((u) => u.id === 'p-01')!
    expect(r).toMatchObject({ estado: 'nuevo', mostrarNombre: false, municipio: { id: p01.municipioId } })
    expect(r.punto).toEqual('ubicacion' in p01 ? p01.ubicacion : null)
    expect(r.domiciliario).toBeUndefined()
    expect((await api.plaza.misReportes()).restantesHoy).toBe(P.maxReportesDiaDomiciliario - 1)
  })

  it(`RN-86: máximo ${P.maxReportesDiaDomiciliario} al día; al día siguiente puede volver a enviar`, async () => {
    await como('p-01')
    for (let i = 0; i < P.maxReportesDiaDomiciliario; i++) await api.plaza.enviarReporte(reporte(`Reporte número ${i + 1} desde la calle`))
    expect(await codigoDe(api.plaza.enviarReporte(reporte()))).toBe('limite_reportes')
    expect((await api.plaza.misReportes()).restantesHoy).toBe(0)
    avanzar(TIEMPO.DIA)
    expect((await api.plaza.enviarReporte(reporte())).estado).toBe('nuevo')
  })

  it('valida la línea y las fotos, y pasa por el filtro de palabras', async () => {
    await como('p-01')
    expect(await codigoDe(api.plaza.enviarReporte({ ...reporte(), fotos: [] }))).toBe('datos_invalidos')
    expect(await codigoDe(api.plaza.enviarReporte(reporte('ya')))).toBe('datos_invalidos')
    expect(await codigoDe(api.plaza.enviarReporte(reporte('Ese imbécil chocó en el parque')))).toBe('texto_no_permitido')
  })

  it('la moderadora lo publica: crédito anónimo, firma del equipo de DomiApp, premio y aviso al domiciliario', async () => {
    await como('p-01')
    const r = await api.plaza.enviarReporte(reporte())
    await como(PLAZA_MODERADOR)
    const cola = await api.plaza.reportesNuevos()
    expect(cola.map((x) => x.id)).toEqual(expect.arrayContaining([PLAZA_REPORTE_SEED, r.id]))
    expect(cola.find((x) => x.id === r.id)?.domiciliario?.id).toBe('p-01')
    // La moderadora no marca urgente.
    expect(await codigoDe(api.plaza.convertirReporte(r.id, { categoria: 'emergencias', texto: 'Choque en el parque principal', urgente: true }))).toBe('no_permitido')
    const noticia = await api.plaza.convertirReporte(r.id, { categoria: 'emergencias', texto: 'Choque entre un carro y una moto frente al parque principal. Hay trancón.' })
    expect(noticia).toMatchObject({ seccion: 'noticia', estado: 'publicada', creditoReportero: 'Reportado por un domiciliario DomiApp', autor: { nombre: 'Equipo DomiApp' } })
    expect(noticia.medios).toHaveLength(1)
    expect(leer().plazaReportes.find((x) => x.id === r.id)).toMatchObject({ estado: 'publicado', publicacionId: noticia.id, premioAplicado: true })
    expect(titulos('p-01')).toContain('Tu reporte salió en La Plaza')
    expect(await codigoDe(api.plaza.convertirReporte(r.id, { categoria: 'emergencias', texto: 'Otra vez' }))).toBe('transicion_invalida')
    await como('p-01')
    expect((await api.plaza.misReportes()).reportes[0]).toMatchObject({ estado: 'publicado', premio: P.premioReportePesos })
  })

  it('con "Mostrar mi nombre", el crédito lleva su nombre; el administrador la puede publicar urgente', async () => {
    await como('p-01')
    const r = await api.plaza.enviarReporte({ ...reporte(), mostrarNombre: true })
    await como(PLAZA_ADMIN)
    const noticia = await api.plaza.convertirReporte(r.id, { categoria: 'emergencias', texto: 'Accidente frente al parque principal', urgente: true })
    expect(noticia.creditoReportero).toBe('Reportado por Carlos Ruiz Mendoza, domiciliario DomiApp')
    expect(noticia).toMatchObject({ urgente: true, alertaEnviada: true })
    expect(alertas).toHaveLength(1)
  })

  it('descartar: aviso sin penalidad y sin premio', async () => {
    await como(PLAZA_MODERADOR)
    await api.plaza.descartarReporte(PLAZA_REPORTE_SEED, 'Ya lo publicó la alcaldía')
    const r = leer().plazaReportes.find((x) => x.id === PLAZA_REPORTE_SEED)!
    expect(r).toMatchObject({ estado: 'descartado', premioAplicado: false, motivoDescarte: 'Ya lo publicó la alcaldía' })
    expect(titulos(r.domiciliarioId)).toContain('No publicamos tu reporte')
  })

  it('el premio se descuenta del rodamiento del día en que se publicó', async () => {
    await como('p-01')
    const r = await api.plaza.enviarReporte(reporte())
    await como(PLAZA_MODERADOR)
    await api.plaza.convertirReporte(r.id, { categoria: 'emergencias', texto: 'Choque frente al parque principal' })
    const dia = claveDia(ahora())
    avanzar(TIEMPO.DIA)
    cerrarDiasPendientes()
    const rod = leer().rodamientos.find((x) => x.prestadorId === 'p-01' && x.dia === dia)
    expect(rod).toMatchObject({ premiosReporte: 1, premio: P.premioReportePesos })
  })

  it('escenario "Accidente en el parque": el domiciliario bot reporta y el administrador lo publica urgente', async () => {
    const id = plazaNoticiasSim.accidenteEnElParque()
    expect(plazaNoticiasSim.reportes().map((x) => x.id)).toContain(id)
    const noticiaId = plazaNoticiasSim.convertir(id, { categoria: 'emergencias', texto: 'Choque en el parque principal: tomen otra vía', urgente: true }, PLAZA_ADMIN)
    expect(pub(noticiaId)).toMatchObject({ urgente: true, reporteOrigenId: id })
    expect(alertas.map((a) => a.publicacionId)).toEqual([noticiaId])
    expect(plazaNoticiasSim.alertasHoy('barbosa')).toBe(1)
  })
})
