import { test, expect } from '@playwright/test'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { fixture } from './fixture.mjs'
import { existsSync } from 'node:fs'

test('hosted owner session, attributable publication and session expiry', async ({ page }) => {
  test.skip(!existsSync('.tmp/site-build/server/index.js'), 'Run npm run build:site first')
  const { default: worker } = await import('../.tmp/site-build/server/index.js')
  const { env, headers, close } = fixture()
  let authenticated = true
  const server = createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const body = chunks.length ? Buffer.concat(chunks) : undefined
    const request = new Request('http://127.0.0.1:' + server.address().port + req.url, {
      method: req.method,
      headers: { ...req.headers, ...(authenticated ? headers : {}) },
      body,
    })
    const response = await worker.fetch(request, env)
    res.writeHead(response.status, Object.fromEntries(response.headers))
    res.end(Buffer.from(await response.arrayBuffer()))
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    await page.goto('http://127.0.0.1:' + server.address().port + '/')
    await expect(page.getByText('Owner · Faculty')).toBeVisible()
    await page.getByText('Create notice').click()
    const dialog = page.getByRole('dialog')
    await dialog.getByText('Try sample').click()
    await dialog.getByText('Generate draft').click()
    await expect(dialog.getByLabel('Published by')).toHaveValue('Alex Rao')
    await expect(dialog.getByLabel('Published by')).not.toBeEditable()
    await dialog.getByText('Review notice').click()
    await dialog.getByText('Publish notice').click()
    await expect(page.locator('.notice')).toHaveCount(1)
    await page.reload()
    await expect(page.locator('.notice')).toHaveCount(1)
    await page.getByText('Student preview', { exact: true }).click()
    await expect(page.locator('.notice')).toHaveCount(1)
    await page.getByLabel('Account menu').click()
    await expect(page.getByRole('link', { name: 'Sign out' })).toHaveAttribute(
      'href',
      '/signout-with-chatgpt?return_to=%2F',
    )
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready
    })
    authenticated = false
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    await expect(page.getByRole('link', { name: 'Sign in with ChatGPT' })).toBeVisible()
    await expect(page.locator('.notice')).toHaveCount(0)
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(
      'Data Structures Lab Report',
    )
    expect(
      await page.evaluate(async () => {
        const names = await caches.keys()
        return (await Promise.all(names.map(async (key) => (await caches.open(key)).keys())))
          .flat()
          .some((item) => item.url.includes('/api/'))
      }),
    ).toBeFalsy()
  } finally {
    server.closeAllConnections()
    server.close()
    close()
  }
})
