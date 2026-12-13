// V10, La Plaza (fase 6): escenarios "Vecino nuevo" y "Tope de alertas", bots y métricas, con dos pestañas.
// Desde /sim un vecino bot nuevo publica en Comunidad y queda en revisión; al aprobarla, Andrés la ve sin
// recargar. Luego la alcaldía publica urgentes hasta pasar el tope: a Andrés le llega la alerta y la última
// sale sin alerta (RN-75). Los bots actúan a pedido y las métricas cuentan a Andrés entre quienes entraron.
import { expect, test } from '@playwright/test'
import { abrirSimulador, entrarComo, prepararContexto, reiniciarDatos } from './utiles'

test.setTimeout(180_000)

test('vecino nuevo aprobado desde el simulador, tope de alertas, bots y métricas', async ({ context, page }) => {
  const errores = await prepararContexto(context)
  const andres = page
  const sim = await context.newPage()

  await reiniciarDatos(andres)
  await entrarComo(andres, 'Cliente verificado')
  await andres.goto('/c/plaza?seccion=comunidad')
  await expect(andres.getByText(/Se perdió Canelo/)).toBeVisible()

  // Escenario 2: un vecino nuevo publica y queda en revisión.
  await abrirSimulador(sim)
  await sim.getByRole('button', { name: 'Un vecino nuevo publica' }).click()
  const aviso = sim.getByText(/publicó por primera vez: quedó en revisión/)
  await expect(aviso).toBeVisible()
  const vecino = ((await aviso.textContent()) ?? '').split(' publicó')[0]!.trim()
  const pendiente = sim.getByRole('article', { name: `Pendiente de ${vecino}` })
  await expect(pendiente).toBeVisible()
  const pregunta = ((await pendiente.locator('p.line-clamp-3').textContent()) ?? '').trim()
  await expect(andres.getByText(pregunta)).toHaveCount(0)
  await pendiente.getByRole('button', { name: 'Aprobar' }).click()
  await expect(pendiente).toHaveCount(0)
  // Andrés la ve sin recargar.
  await expect(andres.getByText(pregunta)).toBeVisible()

  // Escenario 6: tope de alertas.
  await sim.getByRole('button', { name: 'La alcaldía publica urgentes' }).click()
  await expect(sim.getByText('La alcaldía publicó 3 urgente(s): 2 con alerta y 1 sin alerta')).toBeVisible()
  await expect(sim.getByText('Alertas hoy: 2 de 2')).toBeVisible()
  const alerta = andres.getByRole('dialog', { name: 'Alerta en Barbosa' })
  await expect(alerta).toBeVisible()
  await alerta.getByRole('button', { name: 'Entendido' }).click()

  // Bots: actúan a pedido.
  await sim.getByRole('button', { name: 'Que actúen ya' }).click()
  await expect(sim.getByText(/comentó «/).first()).toBeVisible()

  // Métricas de Barbosa: Andrés entró hoy y salieron las 2 alertas.
  const hoy = sim.getByRole('table', { name: 'Métricas por día' }).getByRole('row').last()
  await expect(hoy.getByRole('cell').nth(2)).not.toHaveText('0')
  await expect(sim.getByLabel('Totales de La Plaza').getByText('Alertas hoy').locator('xpath=following-sibling::dd')).toHaveText('2')

  expect(errores, errores.join('\n')).toEqual([])
})
