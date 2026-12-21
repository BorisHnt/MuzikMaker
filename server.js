import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'

const types = { html: 'text/html', css: 'text/css', js: 'text/javascript', svg: 'image/svg+xml', ttf: 'font/ttf', woff2: 'font/woff2' }
const port = Number(process.env.PORT || 5173)
createServer(async (req, res) => {
  const path = req.url.split('?')[0].replace(/^\/$/, '/index.html')
  const ext = path.split('.').pop()
  if (/^\/(?:[\w-]+\/)*[\w-]+\.\w+$/.test(path) && Object.hasOwn(types, ext)) {
    try {
      const file = await readFile(new URL('.' + path, import.meta.url))
      res.writeHead(200, { 'Content-Type': types[ext], 'Cache-Control': 'no-cache' })
      return res.end(file)
    } catch {}
  }
  res.writeHead(404).end()
}).listen(port, '127.0.0.1', () => console.log('MuzikMaker http://127.0.0.1:' + port))
