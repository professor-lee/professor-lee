// 本地预览与一次性生成共用同一组徽章，预览依赖不会进入发布路径。
import { createServer } from 'node:http'
import { mkdirSync, renameSync, writeFileSync } from 'node:fs'
import { join, parse, resolve } from 'node:path'
import { badges } from './svg.mjs'

const args = process.argv.slice(2)
const flag = (name, fallback) => {
  const i = args.indexOf(name)
  return i < 0 ? fallback : args[i + 1] ?? fallback
}

if (args.includes('--once')) {
  // 原有定时任务的 terminal.svg 参数作为文件名模板，不再生成整页动画。
  const { dir, name, ext } = parse(resolve(flag('--once', 'dist/terminal.svg')))
  mkdirSync(dir, { recursive: true })
  const now = new Date()
  await Promise.all(Object.entries(badges).map(async ([key, render]) => {
    const body = await render(now)
    const path = join(dir, `${name}-${key}${ext}`)
    const tmp = `${path}.${process.pid}.tmp`
    writeFileSync(tmp, body)
    renameSync(tmp, path)
    console.log(`已生成 ${path}`)
  }))
} else {
  const { preview } = await import('./preview.mjs')
  const port = Number(flag('--port', process.env.PORT ?? 8731))
  const host = flag('--host', '127.0.0.1')
  const ttl = Number(process.env.SVG_TTL_SECONDS ?? 60)
  createServer(async (req, res) => {
    try {
      const { pathname, searchParams } = new URL(req.url, 'http://localhost')
      if (pathname === '/') {
        const html = preview(searchParams.get('theme'))
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
        res.end(html)
      } else if (pathname === '/healthz') {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ok: true, badges: Object.keys(badges), ttl }))
      } else {
        const key = pathname.match(/^\/readme\/terminal-([a-z-]+)\.svg$/)?.[1]
        if (!Object.hasOwn(badges, key)) return res.writeHead(404).end('not found')
        const body = await badges[key](new Date())
        res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': `public, max-age=${ttl}` })
        res.end(body)
      }
    } catch (error) {
      console.error(error)
      res.writeHead(500).end('render failed')
    }
  }).listen(port, host, () => console.log(`[profLee] http://${host}:${port}/`))
}
