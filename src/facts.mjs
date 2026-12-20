// 同源徽章共用抓取结果。失败时沿用上次成功的快照，没有快照则返回 null。
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const CACHE = process.env.CACHE_FILE ?? join(ROOT, '.cache', 'data.json')   // 生产用 CACHE_FILE 指到代码目录之外，部署同步不会碰到数据

const PROFILE = 'professor-lee'
const BEIJING = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai', hourCycle: 'h23', year: 'numeric', month: '2-digit',
  hour: '2-digit', minute: '2-digit',
})

// OS Age 与 Local 使用同一个北京时间，避免部署机处于 UTC 时生日月切换不同步。
export function localParts(now) {
  const { year, month, hour, minute } = Object.fromEntries(BEIJING.formatToParts(now).map(p => [p.type, p.value]))
  return { age: Number(year) - 2005 - (Number(month) < 11 ? 1 : 0), time: `${hour}:${minute}`, period: bucketOf(Number(hour)) }
}

// 远端生成时可以传入工作站的计数，不能把服务器的包数当成个人电脑的包数。
export function packages() {
  const count = process.env.PROFILE_PACMAN_COUNT
  if (count) return /^\d+$/.test(count) ? count : null
  try {
    const list = execFileSync('pacman', ['-Qq'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    return list.match(/\n/g)?.length ?? 0
  } catch {
    return null
  }
}

export const BUCKETS = [
  { key: 'late night', en: 'late night', from: 23, to: 2 },
  { key: 'pre-dawn',   en: 'pre-dawn',   from: 2,  to: 6 },
  { key: 'morning',    en: 'morning',    from: 6,  to: 12 },
  { key: 'afternoon',  en: 'afternoon',  from: 12, to: 18 },
  { key: 'evening',    en: 'evening',    from: 18, to: 23 },
]
export function bucketOf(hour) {
  const b = BUCKETS.find(b => (b.from < b.to ? hour >= b.from && hour < b.to : hour >= b.from || hour < b.to))
  return b.key
}

// ---------- token ----------
function ghToken() {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN.trim()
  try { return execFileSync('gh', ['auth', 'token'], { encoding: 'utf8' }).trim() } catch { return null }
}

// ---------- 缓存 ----------
function loadCache() { try { return JSON.parse(readFileSync(CACHE, 'utf8')) } catch { return {} } }
function saveCache(c) {
  try { mkdirSync(dirname(CACHE), { recursive: true }); writeFileSync(CACHE, JSON.stringify(c, null, 1)) } catch {}
}
const fresh = (entry, ttlSec) => entry && (Date.now() - entry.at) < ttlSec * 1000

// 一次页面请求中，贡献数与热力图、仓库与语言图会同时请求相同的数据。
const pending = new Map()
async function cached(key, ttlSec, fn) {
  if (pending.has(key)) return pending.get(key)
  const previous = loadCache()[key]
  if (fresh(previous, ttlSec)) return previous.value
  const request = fn().then(value => {
    if (value == null) return previous?.value ?? null
    // 读回其他并发来源刚保存的结果，只覆盖本键。
    const cache = loadCache()
    cache[key] = { at: Date.now(), value }
    saveCache(cache)
    return value
  }).catch(error => {
    console.error(`[facts] ${key} 失败：${error.message}`)
    return previous?.value ?? null
  }).finally(() => pending.delete(key))
  pending.set(key, request)
  return request
}

// ---------- GitHub ----------
const GH = 'https://api.github.com'
// 无 token 时不发 Authorization 头（`bearer null` 会被 GitHub 判 401，连公开数据也读不到）
const ghHeaders = (tok) => ({
  ...(tok ? { Authorization: `bearer ${tok}` } : {}),
  'User-Agent': 'profLee-readme',
  Accept: 'application/vnd.github+json',
})

export function contributions() {
  return cached('contributions', 3600, async () => {
    const tok = ghToken(); if (!tok) return null
    const q = `{ user(login:"${PROFILE}"){ contributionsCollection{ contributionCalendar{
      totalContributions weeks{ contributionDays{ date contributionCount weekday } } } } } }`
    const r = await fetch(`${GH}/graphql`, { method: 'POST', headers: { ...ghHeaders(tok), 'Content-Type': 'application/json' }, body: JSON.stringify({ query: q }) })
    if (!r.ok) throw new Error(`graphql ${r.status}`)
    const j = await r.json()
    const cal = j?.data?.user?.contributionsCollection?.contributionCalendar
    if (!cal) throw new Error('graphql 结构异常')
    return { total: cal.totalContributions, days: cal.weeks.flatMap(w => w.contributionDays) }
  })
}

export function commitBuckets() {
  return cached('commitBuckets', 3600, async () => {
    const tok = ghToken()          // 公开 Search 端点未认证也可用（额度低，失败会回退缓存）
    const counts = Object.fromEntries(BUCKETS.map(b => [b.key, 0]))
    let total = 0
    for (let page = 1; page <= 3; page++) {
      const r = await fetch(`${GH}/search/commits?q=author:${PROFILE}&per_page=100&page=${page}&sort=author-date&order=desc`,
        { headers: { ...ghHeaders(tok), Accept: 'application/vnd.github.cloak-preview+json' } })
      if (!r.ok) throw new Error(`search ${r.status}`)
      const j = await r.json()
      const items = j.items ?? []
      for (const it of items) {
        const iso = it.commit?.author?.date
        if (!iso) continue
        // 用提交自带的原始偏移取"提交当时的小时"（不做时区平移）
        const h = Number(iso.slice(11, 13))
        counts[bucketOf(h)]++; total++
      }
      if (items.length < 100) break
    }
    return total ? { counts, total } : null
  })
}

export function languages() {
  return cached('languages', 86400, async () => {
    const tok = ghToken()          // 公开 REST 端点未认证也可用
    const r = await fetch(`${GH}/users/${PROFILE}/repos?per_page=100`, { headers: ghHeaders(tok) })
    if (!r.ok) throw new Error(`repos ${r.status}`)
    const repos = (await r.json()).filter(x => !x.fork)
    const agg = {}
    for (const x of repos) {
      const lr = await fetch(`${GH}/repos/${PROFILE}/${x.name}/languages`, { headers: ghHeaders(tok) })
      if (!lr.ok) throw new Error(`languages ${lr.status}`)
      for (const [k, v] of Object.entries(await lr.json())) agg[k] = (agg[k] ?? 0) + v
    }
    const total = Object.values(agg).reduce((a, b) => a + b, 0)
    if (!total) return null
    const sorted = Object.entries(agg).sort((a, b) => b[1] - a[1]).map(([name, bytes]) => ({ name, pct: bytes / total * 100 }))
    return { repos: repos.length, stars: repos.reduce((a, b) => a + (b.stargazers_count ?? 0), 0), langs: sorted }
  })
}

// 北京当前天气，不把当日最高气温标作当前值。
export function weather() {
  return cached('currentWeather', 1800, async () => {
    const r = await fetch('https://api.open-meteo.com/v1/forecast?latitude=39.9042&longitude=116.4074&current=temperature_2m,weather_code&timezone=Asia%2FShanghai', { signal: AbortSignal.timeout(10000) })
    if (!r.ok) throw new Error(`open-meteo ${r.status}`)
    const { current } = await r.json()
    const { temperature_2m: temperature, weather_code: code } = current
    if (!Number.isFinite(temperature) || !Number.isFinite(code)) return null
    const word = code === 0 ? 'clear' : code <= 3 ? 'cloudy' : code <= 48 ? 'fog' : code <= 67 ? 'rain' : code <= 77 || code === 85 || code === 86 ? 'snow' : code <= 82 ? 'showers' : 'storm'
    return `${Math.round(temperature)}°C ${word}`
  })
}
