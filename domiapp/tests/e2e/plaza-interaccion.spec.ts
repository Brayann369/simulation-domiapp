// V10, La Plaza (fase 2): dos teléfonos en el mismo contexto. Laura comenta la pregunta de Andrés y a él
// le aparece sin recargar; Andrés responde y a Laura le llega el aviso. Laura da Me gusta y comparte; el
// enlace abre la página pública sin sesión, que no muestra lo que no está publicado (CU-98 a CU-100, CU-114).
import { expect, test } from '@playwright/test'
import { entrarComo, prepararContexto, reiniciarDatos } from './utiles'

test.setTimeout(180_000)

test('comentar y responder entre dos teléfonos, Me gusta, compartir y página pública', async ({ context, page }) => {
  const errores = await prepararContexto(context)
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  // Sin Web Share (como en un computador): compartir copia el enlace.
  await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'share', { value: undefined, configurable: true }))
  const andres = page
  const laura = await context.newPage()
  const detalle = '/plaza/publicacion/pl-c-notaria'
  const comentario = 'Yo fui el sábado pasado y atendieron hasta las 12 en punto.'
  const respuesta = 'Gracias, Laura. Entonces voy temprano.'

  await reiniciarDatos(andres)

  // A (autor): tiene abierta su pregunta.
  await entrarComo(andres, 'Cliente verificado')
  await andres.goto(detalle)
  await expect(andres.getByText('Los sábados abre de 8 a 12.')).toBeVisible()
  await expect(andres.getByRole('button', { name: 'Me gusta (0)' })).toBeVisible()

  // B: comenta.
  await entrarComo(laura, 'Cliente básico')
  await laura.goto(detalle)
  await laura.getByLabel('Tu comentario').fill(comentario)
  await laura.getByRole('button', { name: 'Comentar', exact: true }).click()
  await expect(laura.getByText(comentario)).toBeVisible()

  // A: le aparece sin recargar y responde.
  await expect(andres.getByText(comentario)).toBeVisible()
  await andres.getByRole('button', { name: 'Responder a Laura Gómez Rincón' }).click()
  await expect(andres.getByText('Respondiendo a Laura Gómez Rincón')).toBeVisible()
  await andres.getByLabel('Tu respuesta').fill(respuesta)
  await andres.getByRole('button', { name: 'Responder', exact: true }).click()
  await expect(andres.getByRole('list', { name: 'Respuestas (1)' }).getByText(respuesta)).toBeVisible()

  // B: ve la respuesta sin recargar y da Me gusta; A ve el contador sin recargar.
  await expect(laura.getByText(respuesta)).toBeVisible()
  await laura.getByRole('button', { name: 'Me gusta (0)' }).click()
  await expect(laura.getByRole('button', { name: 'Me gusta (1)' })).toHaveAttribute('aria-pressed', 'true')
  await expect(andres.getByRole('button', { name: 'Me gusta (1)' })).toHaveAttribute('aria-pressed', 'false')

  // B: comparte; se copia el enlace a la página pública.
  await laura.getByRole('button', { name: 'Compartir' }).click()
  await expect(laura.getByText('Enlace copiado')).toBeVisible()
  const copiado = await laura.evaluate(() => navigator.clipboard.readText())
  const enlace = /http\S+\/pl\/pl-c-notaria/.exec(copiado)?.[0]
  expect(enlace, copiado).toBeTruthy()

  // Los avisos: a Laura la respuesta, a Andrés el comentario.
  await laura.goto('/notificaciones')
  await expect(laura.getByText('Andrés Pardo Suárez respondió tu comentario')).toBeVisible()
  await andres.goto('/notificaciones')
  await expect(andres.getByText('Laura Gómez Rincón comentó tu publicación')).toBeVisible()

  // Un tercero sin sesión abre el enlace: ve la publicación y la invitación a descargar.
  const visitante = await context.newPage()
  await visitante.goto(enlace!)
  await expect(visitante.getByText(/¿Alguien sabe a qué hora abre la notaría/)).toBeVisible()
  await expect(visitante.getByText('1 Me gusta')).toBeVisible()
  await expect(visitante.getByText(comentario)).toHaveCount(0)

  // Lo que está en revisión no se ve en la página pública.
  await visitante.goto('/pl/pl-c-repuestos')
  await expect(visitante.getByText('Esta publicación ya no está disponible')).toBeVisible()
  await visitante.getByRole('button', { name: 'Descarga DomiApp' }).first().click()
  await expect(visitante).toHaveURL(/\/bienvenida/)

  expect(errores, errores.join('\n')).toEqual([])
})
