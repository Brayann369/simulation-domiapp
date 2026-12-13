// V10, La Plaza (fase 3): dos teléfonos en el mismo contexto. Laura hace la tercera denuncia de una
// publicación sospechosa y a Andrés se le quita del feed sin recargar. El filtro no deja pasar un
// insulto. Desde /sim se retira la publicación con sanción a su autor y se sanciona a Laura: a ella le
// cambia la pantalla sin recargar, puede leer pero no comentar ni publicar, y su cuenta sigue activa
// (CU-103, CU-106, CU-111, CU-113; RN-77, RN-85).
import { expect, test } from '@playwright/test'
import { abrirSimulador, entrarComo, prepararContexto, reiniciarDatos } from './utiles'

test.setTimeout(180_000)

test('denuncia que oculta, filtro de palabras y sanción de La Plaza', async ({ context, page }) => {
  const errores = await prepararContexto(context)
  const andres = page
  const laura = await context.newPage()
  const sospechosa = /Gane \$500\.000 diarios/

  await reiniciarDatos(andres)

  // A: ve la publicación sospechosa en Comunidad.
  await entrarComo(andres, 'Cliente verificado')
  await andres.goto('/c/plaza?seccion=comunidad')
  await expect(andres.getByText(sospechosa)).toBeVisible()

  // B: la denuncia (es la tercera persona) y se oculta.
  await entrarComo(laura, 'Cliente básico')
  await laura.goto('/plaza/publicacion/pl-c-ganancias')
  await laura.getByRole('button', { name: 'Denunciar esta publicación' }).click()
  const hoja = laura.getByRole('dialog')
  await hoja.getByRole('radio', { name: 'Es una estafa' }).check()
  await hoja.getByLabel('Cuéntanos más (opcional)').fill('Piden plata por adelantado.')
  await hoja.getByRole('button', { name: 'Enviar denuncia' }).click()
  await expect(laura.getByText('Gracias. La ocultamos mientras un moderador la revisa')).toBeVisible()
  await expect(laura.getByText('Esta publicación no está disponible').first()).toBeVisible()

  // A: desaparece de su feed sin recargar.
  await expect(andres.getByText(sospechosa)).toHaveCount(0)

  // B: el filtro no deja comentar un insulto (sin tildes ni letras repetidas).
  await laura.goto('/plaza/publicacion/pl-c-notaria')
  await laura.getByLabel('Tu comentario').fill('Qué pregunta tan imbéciiil')
  await laura.getByRole('button', { name: 'Comentar', exact: true }).click()
  await expect(laura.getByRole('alert').getByText(/no se permite en La Plaza/)).toBeVisible()

  // A, en /sim: retira la publicación sancionando a su autor y sanciona a Laura 7 días.
  await abrirSimulador(andres)
  const grupo = andres.getByRole('article', { name: 'Denuncias de una publicación de Mauricio Duarte León' })
  await expect(grupo.getByText('3 denuncia(s)')).toBeVisible()
  await grupo.getByLabel('Motivo para Mauricio Duarte León').fill('Estafa: pide dinero por adelantado')
  await grupo.getByRole('button', { name: 'Retirar y sancionar 7 días' }).click()
  await expect(grupo).toHaveCount(0)
  const cuenta = andres.getByRole('article', { name: 'Cuenta de Laura Gómez Rincón' })
  await cuenta.getByLabel('Motivo de la sanción de Laura Gómez Rincón').fill('Intentó insultar en los comentarios')
  await cuenta.getByRole('button', { name: '7 días' }).click()
  await expect(cuenta.getByText(/Sancionada hasta el/)).toBeVisible()

  // B: sin recargar, en vez de la caja de comentarios ve el aviso; puede seguir leyendo.
  await expect(laura.getByText(/No puedes publicar, comentar ni denunciar en La Plaza hasta el/)).toBeVisible()
  await expect(laura.getByLabel('Tu comentario')).toHaveCount(0)
  await expect(laura.getByText('Los sábados abre de 8 a 12.')).toBeVisible()

  // B: en el feed no tiene Publicar, y su cuenta de DomiApp sigue activa.
  await laura.goto('/c/plaza?seccion=comunidad')
  await expect(laura.getByText(/No puedes publicar, comentar ni denunciar/)).toBeVisible()
  await expect(laura.getByRole('button', { name: 'Publicar en Comunidad' })).toHaveCount(0)
  await laura.goto('/c/inicio')
  await expect(laura).toHaveURL(/\/c\/inicio/)

  expect(errores, errores.join('\n')).toEqual([])
})
