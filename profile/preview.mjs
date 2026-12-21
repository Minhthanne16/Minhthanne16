// Local preview: README.md in light and dark side by side at GitHub's README width. Run `npm run preview`.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { extname, resolve, sep } from 'node:path';

const repo = fileURLToPath(new URL('../', import.meta.url));
const port = Number(process.env.PORT) || 4173;

// <picture> follows the OS theme, so force each column by picking the light or dark file directly.
const column = (readme, mode) => readme.replace(/<source[^>]*>/g, '').replace(/-light\.svg/g, `-${mode}.svg`);

createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path === '/') {
      const readme = await readFile(resolve(repo, 'README.md'), 'utf8');
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      return res.end(`<!doctype html><meta charset="utf-8"><title>Profile preview</title>
<style>body{margin:0;display:flex;flex-wrap:wrap;gap:24px;padding:24px;background:#888;font-family:sans-serif}
.col{width:830px;padding:24px;border-radius:8px}.col p{margin:0 0 16px}img{vertical-align:top}
.light{background:#fff;color:#1f2328}.dark{background:#0d1117;color:#e6edf3}</style>
<div class="col light"><h3>Light</h3>${column(readme, 'light')}</div><div class="col dark"><h3>Dark</h3>${column(readme, 'dark')}</div>`);
    }
    const file = resolve(repo, '.' + path);
    if (!file.startsWith(resolve(repo) + sep) || !file.endsWith('.svg')) throw Object.assign(new Error('not found'), { code: 'ENOENT' });
    res.writeHead(200, { 'content-type': 'image/svg+xml' });
    res.end(await readFile(file));
  } catch (e) {
    res.writeHead(e.code === 'ENOENT' ? 404 : 500).end(String(e.message));
  }
}).listen(port, () => console.log(`Preview: http://localhost:${port}/`));
