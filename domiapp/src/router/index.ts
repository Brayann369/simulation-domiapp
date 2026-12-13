import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'
import { useSesion } from '@/stores/sesion'
import { conDisenos } from '@/disenos/registro'
import { resolverAcceso } from './acceso'

const rutasDev: RouteRecordRaw[] = import.meta.env.DEV
  ? [
      { path: '/sim', name: 'sim', component: () => import('@/modules/simulador/SimuladorView.vue'), meta: { dev: true } },
      { path: '/design', name: 'design', component: () => import('@/modules/simulador/DesignView.vue'), meta: { dev: true } },
    ]
  : []

const routes: RouteRecordRaw[] = [
  { path: '/', name: 'splash', component: () => import('@/modules/comun/SplashView.vue'), meta: { publica: true } },
  { path: '/bienvenida', name: 'bienvenida', component: () => import('@/modules/comun/BienvenidaView.vue'), meta: { publica: true, soloSinSesion: true } },
  { path: '/elegir', name: 'elegir', component: () => import('@/modules/comun/ElegirView.vue'), meta: { publica: true, soloSinSesion: true } },
  { path: '/entrar', name: 'entrar', component: () => import('@/modules/auth/LoginView.vue'), meta: { publica: true, soloSinSesion: true } },
  { path: '/registro/cliente', name: 'registro-cliente', component: () => import('@/modules/auth/RegistroClienteView.vue'), meta: { publica: true, soloSinSesion: true } },
  { path: '/registro/prestador', name: 'registro-prestador', component: () => import('@/modules/auth/RegistroPrestadorView.vue'), meta: { publica: true, soloSinSesion: true } },
  { path: '/suspendida', name: 'suspendida', component: () => import('@/modules/comun/SuspendidaView.vue') },

  {
    path: '/c',
    component: () => import('@/layouts/ClienteLayout.vue'),
    meta: { rol: 'cliente' },
    children: [
      { path: '', redirect: { name: 'c-inicio' } },
      { path: 'inicio', name: 'c-inicio', component: () => import('@/modules/cliente/InicioView.vue') },
      { path: 'actividad', name: 'c-actividad', component: () => import('@/modules/cliente/ActividadView.vue') },
      { path: 'negocios', name: 'c-negocios', component: () => import('@/modules/cliente/NegociosView.vue') },
      // V9 (RN-65): pestaña Trabajos con "Buscar trabajador" y "Ofertas" (?seccion=)
      { path: 'trabajos', name: 'c-trabajos', component: () => import('@/modules/trabajos/TrabajosView.vue') },
      // V10 (P13): La Plaza con Noticias, Comunidad y Mercado (?seccion=, ?municipio=, ?categoria=)
      { path: 'plaza', name: 'c-plaza', component: () => import('@/modules/plaza/PlazaView.vue') },
      { path: 'perfil', name: 'c-perfil', component: () => import('@/modules/cliente/PerfilView.vue') },
    ],
  },
  { path: '/c/perfil/datos', name: 'c-datos', component: () => import('@/modules/compartido/EditarDatosView.vue'), meta: { rol: 'cliente' } },
  { path: '/c/perfil/direcciones', name: 'c-direcciones', component: () => import('@/modules/cliente/DireccionesView.vue'), meta: { rol: 'cliente' } },
  { path: '/c/perfil/direcciones/:id', name: 'c-direccion', component: () => import('@/modules/cliente/DireccionFormView.vue'), meta: { rol: 'cliente' } },
  { path: '/c/perfil/contacto', name: 'c-contacto', component: () => import('@/modules/cliente/ContactoConfianzaView.vue'), meta: { rol: 'cliente' } },
  { path: '/c/pedir/:tipo', name: 'c-pedir', component: () => import('@/modules/cliente/PedirView.vue'), meta: { rol: 'cliente' } },
  // V7: negocios, pedidos y rutas compartidas
  { path: '/c/negocios/:id', name: 'c-negocio', component: () => import('@/modules/cliente/negocios/NegocioView.vue'), meta: { rol: 'cliente' } },
  { path: '/c/negocios/:id/chat', name: 'c-chat-negocio', component: () => import('@/modules/cliente/negocios/ChatNegocioView.vue'), meta: { rol: 'cliente' } },
  { path: '/c/pedidos/:id', name: 'c-pedido', component: () => import('@/modules/cliente/negocios/PedidoView.vue'), meta: { rol: 'cliente' } },
  { path: '/c/rutas', name: 'c-rutas', component: () => import('@/modules/cliente/negocios/RutasView.vue'), meta: { rol: 'cliente' } },
  { path: '/c/favoritos', name: 'c-favoritos', component: () => import('@/modules/cliente/negocios/FavoritosView.vue'), meta: { rol: 'cliente' } },
  { path: '/c/servicio/:id', name: 'c-servicio', component: () => import('@/modules/cliente/ServicioView.vue'), meta: { rol: 'cliente' } },
  { path: '/servicio/:id/chat', name: 'chat', component: () => import('@/modules/compartido/ChatView.vue') },
  { path: '/servicio/:id/llamada', name: 'llamada', component: () => import('@/modules/compartido/LlamadaView.vue') },
  { path: '/c/verificar', name: 'c-verificar', component: () => import('@/modules/cliente/VerificarIdentidadView.vue'), meta: { rol: 'cliente' } },
  // V8: moderación, casos y notificaciones (ambos roles salvo c-bloqueados)
  { path: '/notificaciones', name: 'notificaciones', component: () => import('@/modules/compartido/NotificacionesView.vue') },
  { path: '/quejas', name: 'quejas', component: () => import('@/modules/compartido/QuejasView.vue') },
  { path: '/quejas/nueva', name: 'queja-nueva', component: () => import('@/modules/compartido/QuejaNuevaView.vue') },
  { path: '/casos', name: 'casos', component: () => import('@/modules/compartido/CasosView.vue') },
  { path: '/c/bloqueados', name: 'c-bloqueados', component: () => import('@/modules/cliente/BloqueadosView.vue'), meta: { rol: 'cliente' } },

  // V9: Trabajos (P12). Sin rol: las usan clientes, domiciliarios y conductores de carga.
  { path: '/trabajos/oficios', name: 'trabajos-oficios', component: () => import('@/modules/trabajos/RegistrarOficiosView.vue'), meta: { permitePendiente: true } },
  { path: '/trabajos/perfil', name: 'trabajos-mi-perfil', component: () => import('@/modules/trabajos/MiPerfilTrabajadorView.vue') },
  { path: '/trabajos/perfil/editar', name: 'trabajos-editar', component: () => import('@/modules/trabajos/EditarPerfilTrabajadorView.vue') },
  { path: '/trabajos/asistido', name: 'trabajos-asistido', component: () => import('@/modules/trabajos/RegistroAsistidoView.vue') },
  { path: '/c/trabajos/trabajador/:id', name: 'c-trabajador', component: () => import('@/modules/trabajos/PerfilTrabajadorView.vue'), meta: { rol: 'cliente' } },
  { path: '/trabajos/chats', name: 'trabajos-chats', component: () => import('@/modules/trabajos/ChatsTrabajosView.vue') },
  { path: '/trabajos/chat/:id', name: 'trabajos-chat', component: () => import('@/modules/trabajos/ChatTrabajoView.vue') },
  // V9, entrega 4 (CU-78 a CU-83)
  { path: '/c/trabajos/publicar', name: 'c-publicar', component: () => import('@/modules/trabajos/PublicarView.vue'), meta: { rol: 'cliente' } },
  { path: '/c/trabajos/mis-publicaciones', name: 'c-mis-publicaciones', component: () => import('@/modules/trabajos/MisPublicacionesView.vue'), meta: { rol: 'cliente' } },
  { path: '/trabajos/publicacion/:id', name: 'trabajos-publicacion', component: () => import('@/modules/trabajos/PublicacionView.vue') },
  // V9, entrega 5 (CU-82, CU-84)
  { path: '/trabajos/acuerdos', name: 'trabajos-acuerdos', component: () => import('@/modules/trabajos/MisAcuerdosView.vue') },

  // V10: La Plaza (P13). Sin rol: la usan clientes, domiciliarios y conductores de carga.
  // La página pública para compartir irá en /pl/:id (Fase 2).
  // V10, Fase 2 (CU-100): página pública de una publicación, sin sesión.
  { path: '/pl/:id', name: 'plaza-publica', component: () => import('@/modules/plaza/PaginaPublicaPlazaView.vue'), meta: { publica: true } },
  // V10, Fase 3 (P13, sección 16): las reglas de La Plaza.
  { path: '/plaza/reglas', name: 'plaza-reglas', component: () => import('@/modules/plaza/ReglasPlazaView.vue') },
  { path: '/plaza/publicacion/:id', name: 'plaza-publicacion', component: () => import('@/modules/plaza/PublicacionPlazaView.vue') },
  { path: '/plaza/publicar', name: 'plaza-publicar', component: () => import('@/modules/plaza/PublicarPlazaView.vue') },
  { path: '/plaza/mias', name: 'plaza-mias', component: () => import('@/modules/plaza/MisPublicacionesPlazaView.vue') },
  // V10, Fase 5 (CU-101): conversaciones del Mercado (usan el chat de Trabajos, /trabajos/chat/:id).
  { path: '/plaza/mensajes', name: 'plaza-chats', component: () => import('@/modules/plaza/ChatsPlazaView.vue') },
  // V10, Fase 4 (CU-104): solo los domiciliarios (lo valida también el servidor).
  { path: '/p/plaza/reporte', name: 'plaza-reporte', component: () => import('@/modules/plaza/EnviarReportePlazaView.vue'), meta: { rol: 'prestador' } },

  {
    path: '/p',
    component: () => import('@/layouts/PrestadorLayout.vue'),
    meta: { rol: 'prestador' },
    children: [
      { path: '', redirect: { name: 'p-inicio' } },
      { path: 'inicio', name: 'p-inicio', component: () => import('@/modules/prestador/InicioView.vue') },
      { path: 'servicios', name: 'p-servicios', component: () => import('@/modules/prestador/ServiciosView.vue') },
      { path: 'ganancias', name: 'p-ganancias', component: () => import('@/modules/prestador/GananciasView.vue') },
      // V9 (RN-65): solo se muestra en la barra si tiene perfil de trabajador.
      { path: 'trabajos', name: 'p-trabajos', component: () => import('@/modules/trabajos/OfertasParaMiView.vue') },
      // V10 (P13): La Plaza, igual que en la app de clientes.
      { path: 'plaza', name: 'p-plaza', component: () => import('@/modules/plaza/PlazaView.vue') },
      { path: 'perfil', name: 'p-perfil', component: () => import('@/modules/prestador/PerfilView.vue') },
    ],
  },
  { path: '/p/servicio/:id', name: 'p-servicio', component: () => import('@/modules/prestador/ServicioView.vue'), meta: { rol: 'prestador' } },
  { path: '/p/pendiente', name: 'p-pendiente', component: () => import('@/modules/prestador/PendienteView.vue'), meta: { rol: 'prestador' } },
  { path: '/p/perfil/datos', name: 'p-datos', component: () => import('@/modules/compartido/EditarDatosView.vue'), meta: { rol: 'prestador' } },
  { path: '/p/perfil/vehiculo', name: 'p-vehiculo', component: () => import('@/modules/prestador/VehiculoView.vue'), meta: { rol: 'prestador' } },
  { path: '/p/perfil/documentos', name: 'p-documentos', component: () => import('@/modules/prestador/DocumentosView.vue'), meta: { rol: 'prestador' } },
  { path: '/p/rodamiento/pagar', name: 'p-pagar-rodamiento', component: () => import('@/modules/prestador/PagarRodamientoView.vue'), meta: { rol: 'prestador' } },
  { path: '/p/historial', name: 'p-historial', component: () => import('@/modules/prestador/HistorialView.vue'), meta: { rol: 'prestador' } },
  { path: '/p/quejas', name: 'p-quejas', component: () => import('@/modules/prestador/QuejasRecibidasView.vue'), meta: { rol: 'prestador' } },

  ...rutasDev,
  { path: '/:pathMatch(.*)*', name: 'no-encontrada', component: () => import('@/modules/comun/NoEncontradaView.vue'), meta: { publica: true } },
]

export const router = createRouter({
  history: createWebHistory(),
  routes: conDisenos(routes),
  scrollBehavior: (_to, _from, guardada) => guardada ?? { top: 0 },
})

router.beforeEach(async (to) => {
  const sesion = useSesion()
  await sesion.asegurarCargada()
  return resolverAcceso(to, sesion.usuario)
})
