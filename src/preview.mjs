import { readFileSync } from 'node:fs'
import { marked } from 'marked'

const themeCss = theme => readFileSync(new URL(import.meta.resolve(`github-markdown-css/github-markdown-${theme}.css`)), 'utf8')
const themes = { light: themeCss('light'), dark: themeCss('dark') }

// 只重定向本项目徽章，不拼装第二份 README，也不改变个人站和其他链接的目的地址。
export function preview(theme) {
  const mode = theme === 'dark' ? 'dark' : 'light'
  const other = mode === 'light' ? 'dark' : 'light'
  const markdown = readFileSync(new URL('../README.md', import.meta.url), 'utf8')
    .replaceAll('https://readme.professorlee.work/readme/', '/readme/')
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>professorLee · README preview</title>
<style>
${themes[mode]}
:root{color-scheme:${mode};background:light-dark(#fff,#0d1117);color:light-dark(#1f2328,#f0f6fc)}
body{margin:0;font:13px ui-monospace,monospace}
main{max-width:680px;margin:24px auto;padding:24px;border:1px solid light-dark(#d1d9e0,#3d444d);border-radius:6px}
header{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:24px;font-size:12px}
header a{color:light-dark(#0969da,#4493f8);text-decoration:none}header a:hover{text-decoration:underline}
@media(max-width:760px){main{margin:0;border:none;padding:16px}}
</style></head><body><main>
<header><span><b>professor-lee</b> / README.md</span><a href="/?theme=${other}">${other} mode</a></header>
<article class="markdown-body">${marked.parse(markdown)}</article>
</main></body></html>`
}
