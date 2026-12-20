// README 中的独立透明徽章。仅末尾光标闪烁，图形与数据快照保持静止。
import { readFileSync } from 'node:fs'
import { BUCKETS, commitBuckets, contributions, languages, localParts, packages, weather } from './facts.mjs'

const NORD = ['#2E3440', '#3B4252', '#434C5E', '#4C566A', '#D8DEE9', '#E5E9F0', '#ECEFF4', '#8FBCBB',
  '#88C0D0', '#81A1C1', '#5E81AC', '#BF616A', '#D08770', '#EBCB8B', '#A3BE8C', '#B48EAD']

// JetBrains Mono Nerd Font 子集：图标、亮色前景、暗色前景，顺序与原 fastfetch 一致。
const STACK = [
  ['\uE73C', '#3775AA', '#5F91BC'],
  ['\uE7A8', '#A67C63', '#DEA584'],
  ['\uE738', '#D56600', '#E76F00'],
  ['\uE81B', '#7E52FE', '#9975FF'],
  ['\uE8DC', '#36966B', '#42B883'],
  ['\uE719', '#339833', '#41A041'],
  ['\uE7CB', '#47838E', '#61959F'],
  ['\uE7B0', '#218ADA', '#2496ED'],
  ['\uE702', '#EC4F31', '#F15A3E'],
  ['\uE76E', '#336690', '#6C92B0'],
  ['\uE76D', '#DB382D', '#E4645B'],
  ['\uE8D6', '#646BFE', '#787FFF'],
  ['\uE84B', '#00995A', '#00DC82'],
  ['\uE7C4', '#003B57', '#7393A3'],
  ['\uE776', '#009539', '#1CA24F'],
  ['\uE73E', '#000000', '#8F8F8F'],
]

const font = readFileSync(new URL('../assets/fonts/profLee-mono.woff2', import.meta.url), 'base64')
const embedded = `@font-face{font-family:profLee;src:url(data:font/woff2;base64,${font}) format('woff2')}text{font-family:profLee,monospace}`
const colors = `svg{color:#2E3440;fill:currentColor;font:13px ui-monospace,SFMono-Regular,Consolas,"Liberation Mono",monospace}
.key{fill:#7E527E}.muted{fill:#4C566A}.accent{fill:#5E81AC}
@media(prefers-color-scheme:dark){svg{color:#ECEFF4}.key{fill:#B48EAD}.muted{fill:#D8DEE9}.accent{fill:#88C0D0}}`
const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

function svg(title, width, height, content, css = '') {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img"><title>${escape(title)}</title><style>${colors}${css}</style>${content}</svg>`
}

function wordmark() {
  const art = readFileSync(new URL('../assets/art.txt', import.meta.url), 'utf8').trimEnd().split('\n')
  // 单宽字形 0.6em。行步小于字形墨迹高度，避免块字逐行断开。
  const lines = art.map((line, i) => `<text y="${18 + i * 18}" font-size="18">${escape(line)}</text>`).join('')
  return svg('professorLee', Math.ceil(art[0].length * 18 * 0.6), 60, lines, embedded)
}

function stack() {
  const light = STACK.map(([, color], i) => `.s${i}{fill:${color}}`).join('')
  const dark = STACK.map(([, , color], i) => `.s${i}{fill:${color}}`).join('')
  const icons = STACK.map(([glyph], i) =>
    `<text class="s${i}" x="${4 + (i % 8) * 44}" y="${24 + Math.floor(i / 8) * 34}" font-size="24">${glyph}</text>`).join('')
  return svg('Technology stack', 336, 66, icons, `${embedded}${light}@media(prefers-color-scheme:dark){${dark}}`)
}

function palette() {
  const dots = NORD.map((color, i) => `<circle cx="${10 + i * 21}" cy="9" r="6" fill="${color}" stroke="currentColor" stroke-opacity=".32"/>`).join('')
  return svg('Nord', 336, 18, dots)
}

// 统一标签和取值的起始位置；背景由 GitHub 提供，宽度不随天气和数字变化。
function field(label, value) {
  const text = value ?? '--'
  return svg(`${label}: ${text}`, 226, 23,
    `<text class="key" y="16">${label}</text><text x="68" y="16">${escape(text)}</text>`)
}

function heatmap(calendar) {
  if (!calendar?.days.length) return field('Activity', null)
  const { days } = calendar
  const counts = days.map(day => day.contributionCount).filter(n => n > 0).sort((a, b) => a - b)
  const thresholds = [0.25, 0.5, 0.8].map(p => counts[Math.floor(counts.length * p)])
  const opacity = [0.14, 0.34, 0.54, 0.76, 1]
  // 首尾周可能不完整，保留真实 weekday，不填充尚未到来的日期。
  const cells = days.map(({ weekday, contributionCount: n }, i) => {
    const column = Math.floor((days[0].weekday + i) / 7)
    const level = n === 0 ? 0 : 1 + thresholds.filter(t => n > t).length
    return `<rect x="${column * 10}" y="${weekday * 10}" width="8" height="8" rx="1" opacity="${opacity[level]}"/>`
  }).join('')
  const width = Math.ceil((days[0].weekday + days.length) / 7) * 10 - 2
  return svg(`${calendar.total} contributions in ${days.length} days`, width, 68, `<g class="accent">${cells}</g>`)
}

// 沿用 fastfetch 终态的字符网格：连续实心段和浅色点阵共占 16 格。
function chart(title, rows, scale, valueWidth) {
  const cells = 16
  const bars = rows.map(({ label, value, display }, i) => {
    const filled = scale > 0 ? Math.min(cells, Math.round(cells * value / scale)) : 0
    // 与 48 列字标共用 18px 字号，过长的语言名只压缩标签列。
    const fit = label.length > 13 ? ' textLength="140.4" lengthAdjust="spacingAndGlyphs"' : ''
    return `<text y="${17 + i * 22}" font-size="18" xml:space="preserve">  <tspan class="muted"${fit}>${escape(label.padEnd(13))}</tspan>` +
      `<tspan font-size=".82em"><tspan class="accent">${'█'.repeat(filled)}</tspan><tspan class="empty">${'░'.repeat(cells - filled)}</tspan></tspan>` +
      ` ${String(display).padStart(valueWidth)}</text>`
  }).join('')
  return svg(title, 518, rows.length * 22, bars, `${embedded}
    .empty{fill:#4C566A;fill-opacity:.32}
    @media(prefers-color-scheme:dark){.empty{fill:#434C5E}}`)
}

function languageChart(stats) {
  if (!stats) return field('Languages', null)
  const top = stats.langs.slice(0, 4)
  // 语言按字节降序；满格从 40% 起，每 5 个百分点进一档，other 共用该刻度。
  const scale = Math.max(40, Math.ceil((top[0]?.pct ?? 0) / 5) * 5)
  const other = stats.langs.slice(4).reduce((sum, item) => sum + item.pct, 0)
  if (other > 0) top.push({ name: 'other', pct: other })
  return chart('Language share by bytes', top.map(({ name, pct }) => ({
    label: name, value: pct, display: `${pct.toFixed(1)}%`,
  })), scale, 6)
}

// 每个属性只取自己需要的数据。时钟、天气、静态素材不等待 GitHub。
export const badges = {
  wordmark, stack, palette,
  // <img> 内部不能继承外层文字颜色，匹配 GitHub 默认的浅色和深色正文。
  cursor: () => svg('Cursor', 8, 15, '<rect width="8" height="15"/>', `
    rect{fill:#1f2328;animation:blink .8s step-end infinite}
    @media(prefers-color-scheme:dark){rect{fill:#f0f6fc}}
    @keyframes blink{50%{opacity:0}}`),
  packages: () => {
    const count = packages()
    // 标签与值同属一张图，窄屏换列时不会把 Pkgs 留在上一行。
    return svg('pacman packages', 184, 18,
      `<g class="muted"><text y="13" font-weight="bold">Pkgs</text><text x="65" y="13">${count ?? '--'} (pacman)</text></g>`)
  },
  age: now => field('OS Age', `${localParts(now).age} years`),
  time: now => {
    const { time, period } = localParts(now)
    return field('Local', `${time} (${period})`)
  },
  weather: async () => field('Sky', await weather()),
  repos: async () => field('Repos', (await languages())?.repos),
  stars: async () => field('Stars', (await languages())?.stars),
  contributions: async () => {
    const calendar = await contributions()
    return field('Contrib', calendar ? `${calendar.total} / ${calendar.days.length} days` : null)
  },
  heatmap: async () => heatmap(await contributions()),
  'commit-time': async () => {
    const stats = await commitBuckets()
    if (!stats) return field('Commits', null)
    return chart(`Commit time, last ${stats.total} commits`, BUCKETS.map(({ en, key }) => ({
      label: en, value: stats.counts[key], display: stats.counts[key],
    })), Math.max(...Object.values(stats.counts)), 3)
  },
  languages: async () => languageChart(await languages()),
}
