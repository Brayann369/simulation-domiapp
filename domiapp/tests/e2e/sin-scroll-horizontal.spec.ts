// (c) Ninguna pantalla principal tiene scroll horizontal en un Android pequeño (360×740).
import { expect, test, type Page } from '@playwright/test'
import { desbordeHorizontal, entrarComo, prepararContexto, reiniciarDatos } from './utiles'

test.use({ viewport: { width: 360, height: 740 } })

const PUBLICAS = ['/bienvenida', '/elegir', '/entrar', '/pl/pl-m-bici']
const CLIENTE = ['/c/inicio', '/c/actividad', '/c/negocios', '/c/perfil', '/c/pedir/paquete', '/notificaciones', '/quejas', '/casos', '/c/bloqueados', '/c/plaza', '/c/plaza?seccion=mercado', '/plaza/publicar?seccion=mercado', '/plaza/publicacion/pl-m-bici', '/plaza/publicacion/pl-c-perro', '/plaza/mias', '/plaza/reglas', '/plaza/mensajes', '/plaza/publicacion/pl-c-promo']
const PRESTADOR = ['/p/inicio', '/p/servicios', '/p/ganancias', '/p/perfil', '/p/historial', '/p/quejas', '/notificaciones', '/p/plaza', '/p/plaza/reporte']

async function revisar(page: Page, rutas: string[], malas: string[]) {
  for (const ruta of rutas) {
    await page.goto(ruta)
    await expect(page.locator('#app main').first()).toBeVisible()
    await page.waitForTimeout(700) // datos simulados con latencia y mapa
    const exceso = await desbordeHorizontal(page)
    if (exceso > 0) malas.push(`${ruta}: ${exceso}px de más`)
    // V10: con La Plaza la barra llega a 6 pestañas; ninguna etiqueta puede salirse de su casilla.
    const cortadas = await page.locator('nav[aria-label="Navegación principal"] a').evaluateAll((as) =>
      as.filter((a) => a.scrollWidth > a.clientWidth).map((a) => a.textContent?.trim()),
    )
    if (cortadas.length) malas.push(`${ruta}: pestañas cortadas ${cortadas.join(', ')}`)
  }
}

test('sin scroll horizontal a 360 px', async ({ page, context }) => {
  const errores = await prepararContexto(context)
  const malas: string[] = []

  await reiniciarDatos(page)
  await revisar(page, PUBLICAS, malas)

  await entrarComo(page, 'Cliente verificado')
  await revisar(page, CLIENTE, malas)

  const prestador = await context.newPage()
  await entrarComo(prestador, 'Domiciliario responsable')
  await revisar(prestador, PRESTADOR, malas)

  expect(malas, malas.join('\n')).toEqual([])
  expect(errores, errores.join('\n')).toEqual([])
})
