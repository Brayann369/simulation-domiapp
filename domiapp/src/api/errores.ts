export type CodigoError =
  | 'celular_invalido'
  | 'codigo_invalido'
  | 'codigo_vencido'
  | 'espera_reenvio'
  | 'celular_no_verificado'
  | 'celular_registrado'
  | 'no_registrado'
  | 'politica_no_aceptada'
  | 'datos_invalidos'
  | 'no_encontrado'
  | 'no_permitido'
  | 'sin_sesion'
  | 'almacenamiento_lleno'
  | 'red'
  | 'rodamiento_pendiente'
  | 'servicio_en_curso'
  | 'turno_incompleto'
  | 'ya_en_turno'
  | 'fuera_de_turno'
  | 'nada_que_pagar'
  | 'sin_verificar'
  | 'texto_no_permitido'
  | 'transicion_invalida'
  | 'reglas_no_aceptadas'
  | 'sancionado'
  | 'limite_reportes'
  | 'limite_activas'
  | 'limite_promociones'

/** Error que devuelve la API (simulada o real) con un mensaje listo para mostrar. */
export class ApiError extends Error {
  readonly codigo: CodigoError
  constructor(codigo: CodigoError, mensaje: string) {
    super(mensaje)
    this.codigo = codigo
  }
}

export function mensajeDe(e: unknown): string {
  if (e instanceof ApiError) return e.message
  console.error(e)
  return 'Algo salió mal. Inténtalo de nuevo.'
}
