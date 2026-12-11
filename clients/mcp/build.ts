import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import * as esbuild from 'esbuild'

const rootDir = process.cwd()
const outDir = join(rootDir, 'clients', 'mcp', 'dist')
mkdirSync(outDir, { recursive: true })

const APP_CSS = `
:root {
  color-scheme: light dark;
  --sb-bg: var(--color-background-primary, #fdf8f4);
  --sb-surface: var(--color-background-secondary, #ffffff);
  --sb-hover: var(--color-background-tertiary, #f5ede6);
  --sb-border: var(--color-border-primary, #eae0d7);
  --sb-fg: var(--color-text-primary, #2b1d16);
  --sb-fg-sec: var(--color-text-secondary, #6e5d52);
  --sb-fg-dim: var(--color-text-tertiary, #9c8a7d);
  --sb-accent: #c95406;
  --sb-accent-bg: rgba(201, 84, 6, 0.13);
  --sb-danger: #c63b2d;
  --sb-person-bg: #fae6ee;
  --sb-person-fg: #a62655;
  --sb-project-bg: #ede8fb;
  --sb-project-fg: #4e35b5;
  --sb-topic-bg: #fdecd9;
  --sb-topic-fg: #b84a04;
  --sb-decision-bg: #f3e6f7;
  --sb-decision-fg: #752589;
}
@media (prefers-color-scheme: dark) {
  :root {
    --sb-bg: var(--color-background-primary, #120c10);
    --sb-surface: var(--color-background-secondary, #1b1318);
    --sb-hover: var(--color-background-tertiary, #241a20);
    --sb-border: var(--color-border-primary, #2b2027);
    --sb-fg: var(--color-text-primary, #fbf3ec);
    --sb-fg-sec: var(--color-text-secondary, #a89b91);
    --sb-fg-dim: var(--color-text-tertiary, #6b5e54);
    --sb-accent: #f97316;
    --sb-accent-bg: rgba(249, 115, 22, 0.18);
    --sb-danger: #f07567;
    --sb-person-bg: #361a27;
    --sb-person-fg: #f48eb3;
    --sb-project-bg: #261f40;
    --sb-project-fg: #b5a3f8;
    --sb-topic-bg: #352113;
    --sb-topic-fg: #fba366;
    --sb-decision-bg: #2f1a36;
    --sb-decision-fg: #d98ff0;
  }
}
* { box-sizing: border-box; margin: 0; }
html, body, #root { height: 100%; }
body {
  background: transparent;
  color: var(--sb-fg);
  font: 13px/1.45 var(--font-sans, -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif);
  -webkit-font-smoothing: antialiased;
}
button, input, textarea, select { font: inherit; color: inherit; }

.sb-root {
  position: relative;
  display: flex;
  flex-direction: column;
  background: var(--sb-bg);
  overflow: hidden;
}
.sb-root.inline { height: 420px; border: none; border-radius: 0; }
.sb-root.fullscreen { height: 100%; border: none; border-radius: 0; }

.sb-header {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  padding: 9px 12px;
  border-bottom: 1px solid var(--sb-border);
  background: var(--sb-surface);
}
.sb-title-block { display: flex; align-items: center; gap: 7px; min-width: 0; }
.sb-title { font-weight: 600; font-size: 13px; }
.sb-subtitle { font-size: 11px; color: var(--sb-fg-dim); }
.sb-controls { display: flex; align-items: center; gap: 6px; }
.sb-filter {
  width: 140px;
  height: 26px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid var(--sb-border);
  background: var(--sb-bg);
  font-size: 12px;
  outline: none;
}
.sb-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 26px;
  padding: 0 9px;
  border-radius: 6px;
  border: 1px solid var(--sb-border);
  background: var(--sb-bg);
  color: var(--sb-fg-sec);
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
}
.sb-btn:hover { background: var(--sb-hover); color: var(--sb-fg); }
.sb-btn-primary {
  background: var(--sb-accent);
  border-color: var(--sb-accent);
  color: #ffffff;
}
.sb-btn-primary:hover { filter: brightness(0.95); color: #ffffff; }
.sb-btn:disabled { opacity: 0.45; cursor: default; }

.sb-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}
.sb-list { padding: 4px 6px; }
.sb-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 8px;
  border-radius: 7px;
  cursor: default;
}
.sb-row:hover, .sb-row.selected { background: var(--sb-hover); }
.sb-left { display: flex; align-items: flex-start; gap: 8px; flex: 1; min-width: 0; }
.sb-dot-btn {
  width: 16px;
  height: 19px;
  border: none;
  background: transparent;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;
  padding: 0;
}
.sb-dot-spacer { width: 16px; flex-shrink: 0; }
.sb-dot {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: var(--sb-accent);
  border: 1.5px solid var(--sb-accent);
}
.sb-dot.resolved { background: transparent; border-color: var(--sb-fg-dim); }
.sb-body { flex: 1; min-width: 0; white-space: pre-wrap; word-break: break-word; }
.sb-body.resolved { color: var(--sb-fg-dim); }
.sb-link {
  color: var(--sb-accent);
  text-decoration: underline;
  text-underline-offset: 2px;
  overflow-wrap: anywhere;
}
.sb-code {
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-size: 11px;
  padding: 1px 4px;
  border-radius: 4px;
  background: var(--sb-hover);
}
.sb-date { margin-left: 6px; font-size: 11px; color: var(--sb-fg-dim); }
.sb-right {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 4px;
  max-width: 42%;
  flex-shrink: 0;
}
.sb-chip {
  display: inline-flex;
  align-items: center;
  padding: 2px 7px;
  border-radius: 999px;
  border: none;
  font-size: 11px;
  font-weight: 500;
  white-space: nowrap;
}
.sb-chip-clickable { cursor: pointer; }
.sb-chip-clickable:hover { filter: brightness(0.94); }
.sb-chip-semantic { background: var(--sb-accent-bg); color: var(--sb-accent); }
.sb-chip-decision { background: var(--sb-decision-bg); color: var(--sb-decision-fg); }

.sb-entity-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
  gap: 6px;
  padding: 10px 12px;
}
.sb-entity-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid var(--sb-border);
  background: var(--sb-surface);
  text-align: left;
  cursor: pointer;
}
.sb-entity-card:hover { background: var(--sb-hover); }
.sb-entity-name { font-size: 12px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sb-empty { padding: 32px 12px; text-align: center; color: var(--sb-fg-dim); font-size: 12px; }

.sb-footer {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 36px;
  padding: 5px 12px;
  border-top: 1px solid var(--sb-border);
  background: var(--sb-surface);
  font-size: 11px;
  color: var(--sb-fg-dim);
}
.sb-row-actions { display: inline-flex; align-items: center; gap: 5px; }
.sb-proto-toggle {
  border: none;
  background: transparent;
  color: var(--sb-fg-dim);
  cursor: pointer;
  padding: 0;
  font-size: 11px;
}
.sb-proto-toggle:hover { color: var(--sb-fg); }
.sb-proto-log {
  flex: none;
  padding: 8px 12px;
  border-top: 1px solid var(--sb-border);
  background: var(--sb-surface);
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-size: 11px;
  display: flex;
  flex-direction: column;
  gap: 3px;
  max-height: 120px;
  overflow-y: auto;
}
.sb-proto-line { display: flex; gap: 8px; color: var(--sb-fg-sec); }
.sb-proto-dir { color: var(--sb-accent); flex-shrink: 0; }

/* In-widget overlays matching Second Brain.app popovers */
.sb-backdrop {
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.42);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 14px;
  z-index: 30;
}
.sb-modal {
  width: 100%;
  max-width: 460px;
  max-height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--sb-surface);
  border: 1px solid var(--sb-border);
  border-radius: 10px;
  overflow: hidden;
  box-shadow: 0 12px 28px rgba(0, 0, 0, 0.38);
}
.sb-modal-sm { max-width: 320px; }
.sb-modal-xs { max-width: 240px; }
.sb-modal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 9px 12px;
  border-bottom: 1px solid var(--sb-border);
}
.sb-modal-title {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.5px;
  text-transform: uppercase;
  color: var(--sb-fg-sec);
}
.sb-modal-search {
  width: 100%;
  padding: 9px 12px;
  border: none;
  border-bottom: 1px solid var(--sb-border);
  background: transparent;
  font-size: 13px;
  outline: none;
}
.sb-modal-list { overflow-y: auto; max-height: 220px; padding: 4px 0; }
.sb-modal-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 10px;
  border-top: 1px solid var(--sb-border);
  background: var(--sb-bg);
  font-size: 11px;
  color: var(--sb-fg-dim);
}
.sb-textarea {
  width: 100%;
  min-height: 76px;
  padding: 10px 12px;
  border: none;
  background: transparent;
  font-size: 13px;
  line-height: 1.5;
  resize: none;
  outline: none;
}
.sb-modal-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 12px;
  border-top: 1px solid var(--sb-border);
}
.sb-tag-picker {
  padding: 8px 12px 10px;
  border-top: 1px solid var(--sb-border);
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.sb-pills { display: flex; align-items: center; flex-wrap: wrap; gap: 5px; }
.sb-pill {
  padding: 3px 9px;
  border-radius: 999px;
  border: 1px solid var(--sb-border);
  background: transparent;
  color: var(--sb-fg-sec);
  font-size: 11px;
  text-transform: capitalize;
  cursor: pointer;
}
.sb-pill:hover { background: var(--sb-hover); color: var(--sb-fg); }
.sb-pill.active {
  border-color: var(--sb-accent);
  background: var(--sb-accent-bg);
  color: var(--sb-accent);
  font-weight: 600;
}
.sb-inline-input {
  flex: 1;
  min-width: 110px;
  border: none;
  background: transparent;
  font-size: 12px;
  outline: none;
}
.sb-suggest-row { display: flex; flex-wrap: wrap; gap: 4px; }
.sb-check-row {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 10px;
  border: none;
  background: transparent;
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}
.sb-check-row:hover, .sb-check-row.active { background: var(--sb-hover); }
.sb-check-left { display: inline-flex; align-items: center; gap: 8px; min-width: 0; flex: 1; }
.sb-box {
  width: 15px;
  height: 15px;
  border-radius: 4px;
  border: 1.5px solid var(--sb-border);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 10px;
  flex-shrink: 0;
}
.sb-box.radio { border-radius: 999px; }
.sb-box.checked {
  background: var(--sb-accent);
  border-color: var(--sb-accent);
  color: #ffffff;
}
.sb-text-danger {
  border: none;
  background: transparent;
  color: var(--sb-danger);
  font-size: 11px;
  cursor: pointer;
  padding: 2px 4px;
}
.sb-text-danger:hover { text-decoration: underline; }
.sb-check-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sb-check-name.bold { font-weight: 600; }
.sb-move-btn {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  border: none;
  background: transparent;
  text-align: left;
  cursor: pointer;
}
.sb-dim { color: var(--sb-fg-dim); font-size: 11px; }
.sb-create-row {
  padding: 8px 10px;
  border-top: 1px solid var(--sb-border);
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.sb-chip-actions { border-top: 1px solid var(--sb-border); padding: 4px 0; }
.sb-menu-item {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 7px 12px;
  border: none;
  background: transparent;
  color: var(--sb-fg);
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}
.sb-menu-item:hover { background: var(--sb-hover); }
.sb-menu-item.active { color: var(--sb-accent); font-weight: 600; }
.sb-menu-item.danger { color: var(--sb-danger); }
`

const uiBuild = await esbuild.build({
  entryPoints: [join(rootDir, 'clients', 'mcp', 'ui', 'main.tsx')],
  bundle: true,
  minify: true,
  write: false,
  format: 'iife',
  target: 'es2022',
  jsx: 'automatic',
  define: {
    'process.env.NODE_ENV': '"production"',
  },
})

const jsCode = uiBuild.outputFiles[0]?.text ?? ''
const escapedJs = jsCode.replace(/<\/script>/gi, '<\\/script>')

const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Second Brain</title>
  <style>${APP_CSS}</style>
</head>
<body>
  <div id="root"></div>
  <script>${escapedJs}</script>
</body>
</html>`

writeFileSync(join(outDir, 'app.html'), html, 'utf8')

await esbuild.build({
  entryPoints: [join(rootDir, 'clients', 'mcp', 'server.ts')],
  bundle: true,
  minify: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  external: ['@based/sdk', '@based/sdk/*'],
  banner: {
    js: 'import { createRequire as __sbCreateRequire } from "node:module"; const require = __sbCreateRequire(import.meta.url);',
  },
  outfile: join(outDir, 'server.mjs'),
})

console.log(
  `Built clients/mcp/dist/app.html (${Math.round(html.length / 1024)} KB) and clients/mcp/dist/server.mjs`,
)
