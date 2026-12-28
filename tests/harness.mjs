import { createServer } from 'node:http'
import { once } from 'node:events'
import { fixture } from './fixture.mjs'
import { existsSync } from 'node:fs'
export async function withWorker(page, run, seed = false) {
  if (!existsSync('.tmp/site-build/server/index.js')) throw Error('Run npm run build:site first')
  const { default: worker } = await import('../.tmp/site-build/server/index.js')
  const { env, headers, student, close } = fixture(seed)
  delete headers['x-noticewise-membership']
  delete student['x-noticewise-membership']
  delete student['x-noticewise-session']
  student['oai-authenticated-user-email'] = 'student@iitm.ac.in'
  student['oai-authenticated-user-id'] = 'local-student'
  let identity = {}
  const tasks = new Set()
  const ctx = {
    waitUntil(task) {
      tasks.add(task)
      task.finally(() => tasks.delete(task))
    },
  }
  const server = createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const body = chunks.length ? Buffer.concat(chunks) : undefined
    const request = new Request('http://127.0.0.1:' + server.address().port + req.url, {
      method: req.method,
      headers: { ...req.headers, ...identity },
      body,
    })
    const response = await worker.fetch(request, env, ctx)
    res.writeHead(response.status, Object.fromEntries(response.headers))
    res.end(Buffer.from(await response.arrayBuffer()))
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    await page.goto('http://127.0.0.1:' + server.address().port + '/')
    await run({
      env,
      headers,
      student,
      setIdentity: (value) => {
        identity = value
      },
    })
  } finally {
    server.closeAllConnections()
    server.close()
    await Promise.allSettled(tasks)
    close()
  }
}
