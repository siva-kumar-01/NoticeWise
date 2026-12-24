import { createServer } from 'vite'
import { start } from './http.mjs'
start(5174)
const server = await createServer({ server: { host: '127.0.0.1', port: 5173, strictPort: true } })
await server.listen()
server.printUrls()
