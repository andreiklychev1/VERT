import http from 'node:http'
import { spawn } from 'node:child_process'
import { createReadStream } from 'node:fs'
import { mkdtemp, writeFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { pipeline } from 'node:stream/promises'
import { areas, contentTypes, MAX_BYTES, MAX_FILES, tools } from './tools.mjs'
import { link, page } from './pages.mjs'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const port = Number(process.env.PORT ?? 4100)
const allowedBody = MAX_BYTES + 1024 * 1024
const vertBuild = join(root, 'build')
const temporary = resolve(process.env.JOB_DIR || tmpdir())
const webTypes = {
  '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8', '.js':'text/javascript; charset=utf-8',
  '.json':'application/json', '.wasm':'application/wasm', '.png':'image/png', '.jpg':'image/jpeg',
  '.jpeg':'image/jpeg', '.svg':'image/svg+xml', '.woff':'font/woff', '.woff2':'font/woff2', '.webp':'image/webp',
  '.ico':'image/x-icon', '.txt':'text/plain; charset=utf-8', '.gz':'application/gzip'
}
let jobs = 0

class Problem extends Error {
  constructor(status, message) { super(message); this.status = status }
}

function send(res, status, contentType, data) {
  res.writeHead(status, { 'Content-Type': contentType })
  res.end(data)
}

async function serveFile(req, res, path, headers) {
  let metadata
  try { metadata = await stat(path) } catch { return false }
  if (!metadata.isFile()) return false
  res.writeHead(200, {
    'Content-Type': webTypes[extname(path)] ?? 'application/octet-stream',
    'Content-Length': metadata.size,
    ...headers,
  })
  if (req.method === 'HEAD') res.end()
  else await pipeline(createReadStream(path), res)
  return true
}

function run(job) {
  return new Promise((resolveJob, reject) => {
    const executable = process.env.PYTHON_BIN ?? 'python'
    const child = spawn(executable, [join(root, 'service', 'process.py'), JSON.stringify(job)],
      { cwd: dirname(job.output), windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], timeout: 115_000 })
    let stdout = ''
    child.stdout.on('data', (chunk) => { if (stdout.length < 4096) stdout += chunk.toString() })
    child.once('error', () => reject(new Problem(503, 'Обработчик временно недоступен.')))
    child.once('close', (code) => {
      if (code === 0) return resolveJob()
      try {
        const { status, error } = JSON.parse(stdout)
        if ([422, 503].includes(status) && typeof error === 'string') return reject(new Problem(status, error))
      } catch {}
      reject(new Problem(422, 'Файл не удалось обработать. Проверьте формат и размер.'))
    })
  })
}

async function processFiles(req, res, slug, tool) {
  if (jobs >= 2) throw new Problem(503, 'Сервис занят. Повторите попытку через минуту.')
  if (!req.headers['content-type']?.startsWith('multipart/form-data;')) throw new Problem(400, 'Выберите файлы для обработки.')
  if (Number(req.headers['content-length']) > allowedBody) throw new Problem(413, 'Общий размер файлов превышает 100 МБ.')
  jobs++
  let work
  try {
    let count = 0
    const chunks = []
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      count += chunk.length
      if (count > allowedBody) {
        res.setHeader('Connection', 'close')
        throw new Problem(413, 'Общий размер файлов превышает 100 МБ.')
      }
      chunks.push(chunk)
    }
    const form = await new Request('http://localhost/upload', {
      method: 'POST', headers: { 'Content-Type': req.headers['content-type'] }, body: Buffer.concat(chunks),
    }).formData().catch(() => { throw new Problem(400, 'Не удалось прочитать загруженные файлы.') })
    const incoming = form.getAll('files')
    const minimum = tool.minimum ?? 1
    if (incoming.length < minimum || incoming.length > (tool.multiple ? MAX_FILES : 1)) {
      throw new Problem(400, minimum > 1 ? 'Для объединения выберите от 2 до 25 PDF.' : 'Проверьте количество файлов.')
    }
    if (incoming.some((file) => !(file instanceof File) || !file.size)) throw new Problem(400, 'Загружен пустой файл.')
    if (incoming.reduce((sum, file) => sum + file.size, 0) > MAX_BYTES) throw new Problem(413, 'Общий размер файлов превышает 100 МБ.')
    const extensions = incoming.map((file) => extname(file.name).slice(1).toLowerCase())
    if (extensions.some((extension) => !tool.input.includes(extension))) throw new Problem(400, 'Файл не подходит для выбранной операции.')
    const ranges = form.get('ranges') ?? ''
    if (typeof ranges !== 'string' || ranges.length > 400) throw new Problem(400, 'Список диапазонов слишком длинный.')
    work = await mkdtemp(join(temporary, '2hours-'))
    const paths = []
    for (let index = 0; index < incoming.length; index++) {
      const file = join(work, 'input-' + index + '.' + extensions[index])
      await writeFile(file, new Uint8Array(await incoming[index].arrayBuffer()))
      paths.push(file)
    }
    const output = join(work, 'output.' + tool.output)
    await run({ action: slug, area: tool.area, files: paths, output, options: ranges.trim() })
    const metadata = await stat(output)
    if (!metadata.size || metadata.size > 200 * 1024 * 1024) throw new Problem(422, 'Невозможно скачать результат такого размера.')
    res.writeHead(200, {
      'Content-Type': contentTypes[tool.output], 'Content-Length': metadata.size,
      'Content-Disposition': 'attachment; filename="2hours-result.' + tool.output + '"',
      'X-Result-Extension': tool.output,
    })
    await pipeline(createReadStream(output), res)
  } finally {
    try { if (work) await rm(work, { recursive: true, force: true }) }
    finally { jobs-- }
  }
}

function context(req, path) {
  const host = (req.headers.host ?? '').toLowerCase().split(':')[0]
  if (host === areas.pdf.host) return { area: 'pdf', route: path, local: false }
  if (host === areas.convert.host) return { area: 'convert', route: path, local: false }
  if (!['localhost', '127.0.0.1'].includes(host)) throw new Problem(421, 'Используйте адрес сервиса «2часа».')
  const pdfPath = path === '/pdf' || path.startsWith('/pdf/')
  return { area: pdfPath ? 'pdf' : 'convert', route: pdfPath ? path.slice(4) || '/' : path, local: true }
}

const server = http.createServer({ requestTimeout: 45_000, headersTimeout: 10_000 }, async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  try {
    const path = new URL(req.url, 'http://localhost').pathname
    const { area, route, local } = context(req, path)
    if (req.method === 'POST' && path.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'no-store')
      const slug = path.slice(5)
      const tool = Object.hasOwn(tools, slug) ? tools[slug] : null
      if (!tool || (!local && tool.area !== area)) throw new Problem(404, 'Инструмент не найден.')
      const origin = req.headers.origin
      if (origin && new URL(origin).host !== req.headers.host) throw new Problem(403, 'Откройте инструмент на сайте «2часа».')
      return await processFiles(req, res, slug, tool)
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new Problem(405, 'Метод не поддерживается.')
    if (Object.hasOwn(assetRoutes, path)) {
      if (await serveFile(req, res, join(root, assetRoutes[path]))) return
      throw new Problem(404, 'Файл недоступен в этой сборке.')
    }
    if (area === 'convert' && /^\/all-formats(?:\/|$)/.test(route)) {
      if (route === '/all-formats') { res.writeHead(308, { Location: '/all-formats/' }); return res.end() }
      const filename = resolve(vertBuild, '.' + decodeURIComponent(route.slice('/all-formats'.length)))
      const file = extname(filename) ? filename : join(filename, 'index.html')
      if (file.startsWith(vertBuild + sep) && await serveFile(req, res, file, {
        'Cross-Origin-Embedder-Policy': 'credentialless',
        'Cross-Origin-Opener-Policy': 'same-origin',
      })) return
      return send(res, 503, 'text/plain; charset=utf-8', 'Универсальный браузерный конвертер появится после сборки VERT.')
    }
    if (path === '/site.webmanifest') {
      const manifest = {
        name: '2часа · ' + areas[area].title, short_name: '2часа', lang: 'ru', start_url: '/', display: 'standalone',
        theme_color: area === 'pdf' ? '#ffffff' : '#17323d', background_color: area === 'pdf' ? '#ffffff' : '#17323d',
        icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png' }],
      }
      return send(res, 200, 'application/manifest+json; charset=utf-8', JSON.stringify(manifest))
    }
    if (path === '/robots.txt') return send(res, 200, 'text/plain; charset=utf-8', 'User-agent: *\nAllow: /\nSitemap: https://' + areas[area].host + '/sitemap.xml\n')
    if (path === '/sitemap.xml') {
      const links = ['', ...Object.keys(tools).filter((slug) => tools[slug].area === area)]
      const urls = links.map((slug) => '<url><loc>' + link(area, slug, false) + '</loc></url>').join('')
      return send(res, 200, 'application/xml; charset=utf-8', '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + urls + '</urlset>')
    }
    const slug = route.slice(1).replace(/\/$/, '')
    const tool = Object.hasOwn(tools, slug) ? tools[slug] : null
    const missing = !!slug && (!tool || tool.area !== area)
    const markup = page({ area, slug: missing ? '' : slug, local, missing })
    return send(res, missing ? 404 : 200, 'text/html; charset=utf-8', req.method === 'HEAD' ? '' : markup)
  } catch (error) {
    if (res.headersSent || res.destroyed) return
    if (!(error instanceof Problem)) console.error(error.code ?? error.name)
    const message = error instanceof Problem ? error.message : 'Не удалось выполнить обработку. Попробуйте позже.'
    send(res, error.status ?? 500, 'application/json; charset=utf-8', JSON.stringify({ error: message }))
  }
})

const assetRoutes = {
  '/assets/tools.css': 'service/public/tools.css', '/assets/tools.js': 'service/public/tools.js',
  '/assets/audio-waves.svg': 'service/public/audio-waves.svg',
  '/assets/brand-fonts.css': 'static/brand-fonts.css',
  '/assets/fonts/InterTight.woff': 'static/fonts/InterTight.woff',
  '/assets/fonts/JetBrainsMono.woff': 'static/fonts/JetBrainsMono.woff',
  '/license': 'LICENSE', '/source': 'source.tar.gz',
  '/favicon.ico': 'service/public/icons/favicon.ico', '/favicon.svg': 'service/public/icons/favicon.svg',
  '/apple-touch-icon.png': 'service/public/icons/apple-touch-icon.png',
  '/icon-192.png': 'service/public/icons/icon-192.png', '/icon-512.png': 'service/public/icons/icon-512.png',
  '/og/convert.png': 'service/public/og/convert.png', '/og/pdf.png': 'service/public/og/pdf.png',
  ...Object.fromEntries(Object.keys(tools).map((slug) => ['/og/' + slug + '.png', 'service/public/og/' + slug + '.png'])),
}

server.listen(port, process.env.BIND ?? '127.0.0.1', () => console.log('2часа · порт ' + port))

