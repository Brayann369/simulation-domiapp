// V10, La Plaza (fase 1): dos teléfonos en el mismo contexto. La cuenta Nueva publica en Comunidad y
// queda en revisión; la Confiable no la ve hasta que PlazaSim la aprueba, y le aparece sin recargar.
// Después la Confiable publica en el Mercado con dos fotos y sale de inmediato (CU-89, CU-90, CU-105).
import { expect, test } from '@playwright/test'
import { abrirSimulador, entrarComo, prepararContexto, reiniciarDatos } from './utiles'

test.setTimeout(180_000)

test('la Nueva queda en revisión, se aprueba desde el simulador y la Confiable publica directo', async ({ context, page }) => {
  const errores = await prepararContexto(context)
  const laura = page
  const andres = await context.newPage()
  const pregunta = '¿Alguien tiene el teléfono del veterinario que atiende los domingos?'

  await reiniciarDatos(laura)

  // A (Nueva): publica en Comunidad y ve "En revisión".
  await entrarComo(laura, 'Cliente básico')
  await laura.goto('/c/plaza?seccion=comunidad')
  await laura.getByRole('button', { name: 'Publicar en Comunidad' }).click()
  // CU-91 (fase 3): antes de la primera publicación acepta las reglas.
  await laura.getByRole('dialog').getByRole('button', { name: 'Acepto las reglas' }).click()
  await expect(laura.getByText('Quedará en revisión')).toBeVisible()
  await laura.getByRole('button', { name: 'Preguntas', exact: true }).click()
  await laura.getByLabel('Texto').fill(pregunta)
  await laura.getByRole('button', { name: 'Publicar', exact: true }).click()
  await expect(laura).toHaveURL(/\/plaza\/publicacion\//)
  await expect(laura.getByRole('status').getByText('En revisión', { exact: true })).toBeVisible()

  // B (Confiable): ve el feed de Comunidad pero no la pregunta.
  await entrarComo(andres, 'Cliente verificado')
  await andres.goto('/c/plaza?seccion=comunidad')
  await expect(andres.getByText(/Se perdió Canelo/)).toBeVisible()
  await expect(andres.getByText(pregunta)).toHaveCount(0)

  // A: desde el simulador, el moderador la aprueba.
  await abrirSimulador(laura)
  const pendiente = laura.getByRole('article', { name: 'Pendiente de Laura Gómez Rincón' })
  await expect(pendiente.getByText(pregunta)).toBeVisible()
  await pendiente.getByRole('button', { name: 'Aprobar' }).click()
  await expect(pendiente).toHaveCount(0)

  // B: le aparece sin recargar.
  await expect(andres.getByText(pregunta)).toBeVisible()

  // B: publica en el Mercado con dos fotos y sale directo, sin aviso de revisión.
  await andres.goto('/c/plaza?seccion=mercado')
  await andres.getByRole('button', { name: 'Publicar en Mercado' }).click()
  await expect(andres.getByLabel('Título')).toBeVisible()
  await expect(andres.getByText('Quedará en revisión')).toHaveCount(0)
  await andres.getByRole('button', { name: 'Tecnología', exact: true }).click()
  await andres.getByLabel('Título').fill('Celular usado en buen estado')
  await andres.getByLabel('Precio').fill('250000')
  await andres.getByLabel('Descripción').fill('Funciona perfecto, con cargador y forro. Se entrega en el parque.')
  await andres.getByRole('button', { name: 'Usar foto simulada' }).click()
  await expect(andres.getByText('(1 de 5)')).toBeVisible()
  await andres.getByRole('button', { name: 'Usar foto simulada' }).click()
  await expect(andres.getByText('(2 de 5)')).toBeVisible()
  await andres.getByRole('button', { name: 'Publicar', exact: true }).click()
  await expect(andres).toHaveURL(/\/plaza\/publicacion\//)
  await expect(andres.getByRole('heading', { name: 'Celular usado en buen estado' })).toBeVisible()
  await expect(andres.getByText('En revisión', { exact: true })).toHaveCount(0)

  // A: la ve en el Mercado.
  await laura.goto('/c/plaza?seccion=mercado')
  await expect(laura.getByText('Celular usado en buen estado')).toBeVisible()

  expect(errores, errores.join('\n')).toEqual([])
})
