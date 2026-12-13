// V10, La Plaza (fase 4): escenario "Accidente en el parque" con tres pestañas. El domiciliario manda un
// reporte desde la app de prestadores; desde /sim el administrador lo publica como noticia urgente; a
// Andrés (otra pestaña del mismo municipio) le llega la alerta sin recargar y abre la noticia con el
// crédito al domiciliario, que ve su reporte publicado con el premio en el rodamiento
// (CU-104, CU-107, CU-109; RN-75, RN-86).
import { expect, test } from '@playwright/test'
import { abrirSimulador, entrarComo, prepararContexto, reiniciarDatos } from './utiles'

test.setTimeout(180_000)

test('reporte del domiciliario convertido en noticia urgente: la alerta llega a otra pestaña', async ({ context, page }) => {
  const errores = await prepararContexto(context)
  const andres = page
  const domi = await context.newPage()
  const sim = await context.newPage()

  await reiniciarDatos(andres)
  await entrarComo(andres, 'Cliente verificado')
  await andres.goto('/c/inicio')

  // El domiciliario envía el reporte desde La Plaza de su app.
  await entrarComo(domi, 'Domiciliario responsable')
  await domi.goto('/p/plaza')
  await domi.getByRole('button', { name: 'Enviar reporte' }).click()
  await expect(domi.getByText('Solo con la moto detenida. No fotografíes heridos.')).toBeVisible()
  await expect(domi.getByText('Te quedan 5 de 5 hoy.')).toBeVisible()
  await domi.getByRole('button', { name: 'Usar foto simulada' }).click()
  await domi.getByLabel('Qué está pasando').fill('Choque entre un carro y una moto frente al parque')
  await domi.getByRole('button', { name: 'Enviar reporte' }).click()
  await expect(domi.getByText('Reporte enviado. Un moderador lo revisa')).toBeVisible()
  await expect(domi.getByText('Te quedan 4 de 5 hoy.')).toBeVisible()
  await expect(domi.getByRole('listitem').filter({ hasText: 'Choque entre un carro y una moto' }).getByText('En revisión')).toBeVisible()

  // /sim: el administrador lo publica como noticia urgente.
  await abrirSimulador(sim)
  await sim.getByLabel('Actuar como').selectOption({ label: 'Equipo DomiApp (administrador)' })
  const reporte = sim.getByRole('article', { name: 'Reporte de Carlos Ruiz Mendoza' })
  await expect(reporte.getByText('Choque entre un carro y una moto frente al parque')).toBeVisible()
  await reporte.getByLabel('Texto de la noticia de Carlos Ruiz Mendoza').fill('Choque entre un carro y una moto frente al parque principal. Tomen otra vía.')
  await reporte.getByLabel('Urgente: alerta a todo el municipio').check()
  await reporte.getByRole('button', { name: 'Publicar como noticia' }).click()
  await expect(reporte).toHaveCount(0)
  await expect(sim.getByText('Alertas hoy: 1 de 2')).toBeVisible()

  // Andrés: la alerta llega sin recargar y abre la noticia con el crédito.
  const alerta = andres.getByRole('dialog', { name: 'Alerta en Barbosa' })
  await expect(alerta.getByText('Choque entre un carro y una moto frente al parque principal. Tomen otra vía.')).toBeVisible()
  await alerta.getByRole('button', { name: 'Ver la noticia' }).click()
  await expect(andres).toHaveURL(/\/plaza\/publicacion\//)
  await expect(andres.getByText('Reportado por un domiciliario DomiApp')).toBeVisible()
  await expect(andres.getByText('Urgente', { exact: true }).first()).toBeVisible()

  // En el feed de Noticias sale arriba, fijada.
  await andres.goto('/c/plaza')
  await expect(andres.getByRole('list', { name: 'Noticias de Barbosa' }).getByRole('listitem').first()).toContainText('Choque entre un carro y una moto')

  // El domiciliario (también de Barbosa) recibió la alerta; al cerrarla ve su reporte publicado con el premio.
  await domi.getByRole('dialog', { name: 'Alerta en Barbosa' }).getByRole('button', { name: 'Entendido' }).click()
  const suyo = domi.getByRole('listitem').filter({ hasText: 'Choque entre un carro y una moto' })
  await expect(suyo.getByText('Publicado')).toBeVisible()
  await expect(suyo.getByText(/−\$\s?500 en tu rodamiento/)).toBeVisible()

  expect(errores, errores.join('\n')).toEqual([])
})
