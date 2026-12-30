/**
 * 공개 게임 저장소 하나를 public/open-games/<id>.html 한 파일로 묶는다. (자료·코드 모두 안에 들어가 바깥 연결이 없다)
 * 쓰는 법: node scripts/open-games/pack.mjs <저장소를 받은 폴더> [id …]   · 목록과 커밋은 games.json
 * 게임이 가진 빌드 설정·설치 스크립트는 실행하지 않는다(우리 vite 설정만, npm은 --ignore-scripts).
 */
import { build } from 'vite';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const here = import.meta.dirname, [root, ...ids] = process.argv.slice(2);
const out = process.env.OPEN_OUT || path.resolve(here, '../../public/open-games');
const list = JSON.parse(fs.readFileSync(process.env.OPEN_LIST || path.join(here, 'games.json'), 'utf8')).filter((g) => !ids.length || ids.includes(g.id));
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', glb: 'model/gltf-binary', gltf: 'model/gltf+json', bin: 'application/octet-stream', json: 'application/json', hdr: 'application/octet-stream', wasm: 'application/wasm', txt: 'text/plain', glsl: 'text/plain', vert: 'text/plain', frag: 'text/plain', obj: 'text/plain', mtl: 'text/plain', fnt: 'text/plain', atlas: 'text/plain', xml: 'text/xml', js: 'text/javascript', tmx: 'text/xml' };
const ext = (f) => f.split('.').pop().toLowerCase();
const data = (f) => `data:${MIME[ext(f)] || 'application/octet-stream'};base64,${fs.readFileSync(f).toString('base64')}`;
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.name === '.git' || e.name === 'node_modules' || e.isSymbolicLink() ? [] : e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const npm = (cwd, a) => execFileSync('npm', [...a, '--ignore-scripts', '--no-audit', '--no-fund', '--legacy-peer-deps', '--loglevel=error'], { cwd, stdio: ['ignore', 'ignore', 'inherit'] });
const inside = (base, p) => { const f = path.resolve(base, p); return (f === base || f.startsWith(base + path.sep)) && fs.existsSync(f) && fs.statSync(f).isFile() ? f : null; };

/** https://cdn…/three@0.160.0/build/x.js → [three, 0.160.0, build/x.js] */
function cdn(u) {
  let m = /^https?:\/\/(?:cdn\.jsdelivr\.net\/npm|unpkg\.com|esm\.sh)\/((?:@[^/]+\/)?[^@/]+)@([^/]+)\/?(.*)$/.exec(u); if (m) return [m[1], m[2], m[3].replace(/[?#].*/, '')];
  m = /^https?:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/three\.js\/(?:r|0\.)(\d+)[^/]*\/(.*)$/.exec(u); if (m) return ['three', `0.${m[1]}`, `build/${m[2]}`];
  m = /^https?:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/gsap\/([^/]+)\/(.*)$/.exec(u); if (m) return ['gsap', m[1], `dist/${m[2]}`];
  m = /^https?:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/cannon\.js\/([^/]+)\/(.*)$/.exec(u); if (m) return ['cannon', m[1], `build/${m[2]}`];
  return null;
}
const cache = path.join(root, '.cdn'); let libs = new Set();
function pkg([name, ver, file]) {
  const d = path.join(cache, `${name.replace('/', '+')}@${ver}`), p = path.join(d, 'node_modules', name);
  if (!fs.existsSync(p)) { fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'package.json'), '{}'); npm(d, ['install', `${name}@${/^\d+\.\d+$/.test(ver) ? `~${ver}.0` : ver}`]); }
  if (file) return path.join(p, file);
  const j = JSON.parse(fs.readFileSync(path.join(p, 'package.json'), 'utf8')); return path.join(p, j.module || j.main || 'index.js');
}
const importmap = (html) => { const m = /<script[^>]*type=["']importmap["'][^>]*>([\s\S]*?)<\/script>/i.exec(html); return m ? JSON.parse(m[1]).imports || {} : {}; };

async function viteBuild(g, dir, entry) {
  const appRoot = path.join(dir, g.root || path.dirname(g.entry || 'index.html'));
  const html = fs.readFileSync(entry, 'utf8'), im = importmap(html), dist = path.join(dir, '.kkb-dist');
  if (fs.existsSync(path.join(dir, 'package.json')) && !fs.existsSync(path.join(dir, 'node_modules')) && g.npm !== false) {
    const j = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')), dv = j.devDependencies || {};
    const deps = { ...j.dependencies, ...Object.fromEntries(Object.entries(dv).filter(([k]) => /^(three|@dimforge|cannon|phaser|gsap|howler|kontra|littlejsengine|@fontsource|postprocessing|simplex-noise|yuka)/.test(k))) };
    for (const k of g.drop || []) delete deps[k];
    fs.renameSync(path.join(dir, 'package.json'), path.join(dir, 'package.orig.json')); fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'g', version: '0.0.0', type: j.type, dependencies: deps }));
    for (const f of ['package-lock.json', '.npmrc']) if (fs.existsSync(path.join(dir, f))) fs.renameSync(path.join(dir, f), path.join(dir, `${f}.orig`));
    if (Object.keys(deps).length) npm(dir, ['install']);
  }
  const plugin = { name: 'kkb-cdn', enforce: 'pre',
    resolveId(id, from) {
      let u = id; const pre = Object.keys(im).filter((k) => k.endsWith('/') && id.startsWith(k)).sort((a, b) => b.length - a.length)[0];
      if (im[id]) u = im[id]; else if (pre) u = im[pre] + id.slice(pre.length);
      const c = cdn(u); if (c) return pkg(c);
      if (u !== id) return path.resolve(path.dirname(entry), u.replace(/^\//, ''));
      return from && from.includes(cache) && /^three$/.test(id) && im.three ? pkg(cdn(im.three)) : null;
    },
    generateBundle(_, b) { for (const c of Object.values(b)) for (const id of c.moduleIds || []) { const m = /^\0?(.*\/node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(id); if (m) libs.add(m[1]); } },
    transformIndexHtml: { order: 'pre', handler: (h) => h.replace(/<script[^>]*type=["']importmap["'][^>]*>[\s\S]*?<\/script>/i, '') } };
  await build({ root: appRoot, configFile: false, envFile: false, base: './', logLevel: 'error', plugins: [plugin], css: { postcss: {} }, define: g.define || {},
    resolve: { alias: Object.fromEntries(Object.entries(g.alias || {}).map(([k, v]) => [k, path.join(dir, v)])) },
    publicDir: g.publicDir ? path.join(dir, g.publicDir) : 'public',
    build: { outDir: dist, emptyOutDir: true, target: 'es2022', sourcemap: false, assetsInlineLimit: 0, cssCodeSplit: false, modulePreload: false, minify: true, rolldownOptions: { input: entry, output: { codeSplitting: false } } } });
  const f = walk(dist).find((x) => x.endsWith('.html')); return [dist, f];
}

function inline(g, base, file) {
  const dir = path.dirname(file), done = new Set(); let html = fs.readFileSync(file, 'utf8');
  for (const [a, b] of g.replace || []) { if (!html.includes(a)) console.warn(`  바꿀 글이 없음: ${a.slice(0, 50)}`); html = html.replaceAll(a, () => b); }
  for (const [a, z, t] of g.cut || []) { const i = html.indexOf(a), j = html.indexOf(z, i); if (i < 0 || j < 0) throw new Error(`바꿀 곳을 못 찾음: ${a}`); html = html.slice(0, i) + t + html.slice(j + z.length); }
  const loc = (u) => { u = decodeURI(u.replace(/[?#].*/, '')); return u.startsWith('/') ? inside(base, `.${u}`) || inside(dir, `.${u}`) : inside(base, path.relative(base, path.resolve(dir, u))); };
  const css = (t, from) => t.replace(/@import\s+(?:url\()?["']?https?:[^;]+;/g, '').replace(/url\(\s*"data:[^"]*"\s*\)|url\(\s*'data:[^']*'\s*\)|url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (m, q, u) => { if (!u) return m; if (/^(data:|#|%23|https?:)/.test(u)) return /^https?:/.test(u) ? 'none' : m; const f = inside(base, path.relative(base, path.resolve(from, u.replace(/[?#].*/, '')))); return f ? `url(${data(f)})` : 'none'; });
  html = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<base\b[^>]*>/gi, '').replace(/<noscript>[\s\S]*?<\/noscript>/gi, '')
    .replace(/<meta[^>]+http-equiv=[^>]*>/gi, '').replace(/<meta[^>]+(?:property|name)=["'](?:og:|twitter:|google|keywords|author|description)[^>]*>/gi, '').replace(/<script[^>]*application\/ld\+json[^>]*>[\s\S]*?<\/script>/gi, '');
  html = html.replace(/<link\b(?:"[^"]*"|'[^']*'|[^'">])*>/gi, (t) => { const u = /href=["']?([^"'\s>]+)/i.exec(t)?.[1] || ''; if (/rel=["']?stylesheet/i.test(t)) { const f = !/^https?:/.test(u) && loc(u); return f ? `<style>${css(fs.readFileSync(f, 'utf8'), path.dirname(f))}</style>` : ''; } return ''; });
  html = html.replace(/<style([^>]*)>([\s\S]*?)<\/style>/gi, (_, a, t) => `<style${a}>${css(t, dir)}</style>`);
  const used = [html]; let late = '';
  html = html.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (t, a, body) => {
    const u = /\bsrc=["']?([^"'\s>]+)/i.exec(a)?.[1]; if (!u) return t;
    if (/googletagmanager|analytics|umami|adsbygoogle|gstatic/.test(u)) return '';
    const c = cdn(u); if (c) libs.add(path.join(cache, `${c[0].replace('/', '+')}@${c[1]}`, 'node_modules', c[0])); const f = c ? pkg(c) : /^(https?:)?\/\//.test(u) ? null : loc(u); if (!f) { console.warn(`  빠진 스크립트: ${u}`); return ''; }
    done.add(f); const js = fs.readFileSync(f, 'utf8').replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--').replace(/\/\/# sourceMappingURL=.*/g, ''); used.push(js);
    const s = `<script${/type=["']?module/i.test(a) ? ' type="module"' : ''}>${js}\n</script>`;
    if (/\bdefer\b/i.test(a) && !/type=["']?module/i.test(a)) { late += s; return ''; } return s;
  });
  if (late) html = /<\/body>/i.test(html) ? html.replace(/<\/body>/i, () => `${late}</body>`) : html + late;
  html = html.replace(/(<(?:img|audio|video|source|image)\b[^>]*?\s(?:src|href)=)(["'])([^"']+)\2/gi, (m, p, q, u) => { const f = !/^(data:|https?:|#)/.test(u) && loc(u); return f ? `${p}${q}${data(f)}${q}` : m; });
  const text = used.join('\n'), assets = {};
  for (const f of walk(base)) {
    const e = ext(f), rel = path.relative(base, f).split(path.sep).join('/'), n = path.basename(f);
    if (!(MIME[e] || (e === 'js' && /worker/i.test(n))) || f === file || (g.assets ? !g.assets.some((r) => new RegExp(r).test(rel)) : !(text.includes(n) || text.includes(encodeURI(n)) || (n.length - e.length > 5 && text.includes(n.slice(0, -e.length - 1)))))) continue;
    if (done.has(f) || /^(package|tsconfig|manifest|vercel)/.test(n) || (g.skip || []).some((r) => new RegExp(r).test(rel))) continue;
    assets[path.relative(dir, f).split(path.sep).join('/').replace(/^(\.\.\/)+/, '')] = data(f);
  }
  const conf = { assets, dpr: g.dpr, pad: g.pad, look: !!(g.pad?.look || g.look), ko: g.ko, koRe: g.koRe, save: g.save, target: g.target, lang: g.lang, cue: g.cue, debug: process.env.OPEN_DEBUG ? 1 : undefined };
  const csp = `default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'${g.eval ? " 'unsafe-eval'" : ''} blob: data:; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:; connect-src data: blob:; worker-src blob: data:; base-uri 'none'; form-action 'none'`;
  const js = (s) => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
  const lic = `<!-- ${g.name} · 원작 https://github.com/${g.repo} (${g.commit?.slice(0, 7) || ''}) · ${g.license}${g.copyright ? ` · ${g.copyright}` : ''} · 까까바톡에 맞게 묶음. 라이선스 전문: open-games/${g.id}.txt -->`;
  const head = `${lic}<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}">${/name=["']viewport/i.test(html) ? '' : '<meta name="viewport" content="width=device-width,initial-scale=1">'}<script>window.__KKB=${js(JSON.stringify(conf))};${js(fs.readFileSync(path.join(here, 'shim.js'), 'utf8'))}</script><style>html,body{overscroll-behavior:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;word-break:keep-all}button{word-break:keep-all}${g.css || ''}</style>`;
  html = html.replace(/<meta[^>]+charset=[^>]*>/i, '');
  html = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => m + head) : `<!DOCTYPE html><html><head>${head}</head>${html.replace(/<!doctype[^>]*>/i, '')}</html>`;
  if (!/^\s*<!doctype/i.test(html) && !g.quirks) html = `<!DOCTYPE html>${html}`;
  return html;
}

const licOf = (d) => { const f = fs.readdirSync(d).find((n) => /^(licen[sc]e|copying|ofl)/i.test(n)); return f ? fs.readFileSync(path.join(d, f), 'utf8').trim() : ''; };
/** 게임과 함께 묶인 부품의 라이선스 전문: <id>.txt */
function notice(g, dir) {
  const rows = [`${g.name} (${g.id})\n원작: https://github.com/${g.repo} (${g.commit})\n라이선스: ${g.license}\n까까바톡에 맞게 묶고 우리말 글과 화면 단추를 더했습니다.\n\n${licOf(dir)}`];
  if (g.credits) rows.push(g.credits);
  for (const o of fs.existsSync(path.join(dir, 'node_modules')) ? fs.readdirSync(path.join(dir, 'node_modules')).filter((n) => /^@fontsource/.test(n)) : []) for (const n of fs.readdirSync(path.join(dir, 'node_modules', o))) libs.add(path.join(dir, 'node_modules', o, n));
  for (const l of [...libs].sort()) { const j = JSON.parse(fs.readFileSync(path.join(l, 'package.json'), 'utf8')), t = licOf(l); j.license ??= j.licenses?.[0]?.type; if (!/^\(?(MIT|Apache-2.0|BSD|ISC|CC0|OFL|0BSD|Unlicense|Zlib)/i.test(String(j.license))) throw new Error(`부품 라이선스 확인: ${j.name} ${j.license}`); rows.push(`${j.name} ${j.version} · ${j.license}\n\n${t || '(라이선스 파일 없음: 위 이름의 표준 라이선스)'}`); }
  return `${rows.join('\n\n' + '─'.repeat(40) + '\n\n')}\n`;
}
fs.mkdirSync(out, { recursive: true });
let bad = 0;
for (const g of list) {
  try {
    libs = new Set(); const dir = path.join(root, g.repo.replace('/', '~')), entry = path.join(dir, g.entry || 'index.html');
    for (const [f, a, b] of g.patch || []) { const p = path.join(dir, f), s = fs.readFileSync(p, 'utf8'); if (s.includes(a)) fs.writeFileSync(p, s.replaceAll(a, () => b)); else if (!s.includes(b)) throw new Error(`고칠 곳을 못 찾음: ${f} ${a.slice(0, 40)}`); }
    const mod = g.mode ? g.mode === 'vite' : /type=["']?module/i.test(fs.readFileSync(entry, 'utf8'));
    const [base, file] = mod ? await viteBuild(g, dir, entry) : [path.join(dir, g.root || path.dirname(g.entry || 'index.html')), entry];
    const html = inline(g, path.resolve(base), file); fs.writeFileSync(path.join(out, `${g.id}.html`), html); fs.writeFileSync(path.join(out, `${g.id}.txt`), notice(g, dir));
    console.log(`${g.id} ${(html.length / 1e6).toFixed(2)}MB`);
  } catch (e) { bad++; console.log(`${g.id} 실패: ${String(e.message || e).split('\n').slice(0, 4).join(' ').slice(0, 300)}`); }
}
process.exitCode = bad ? 1 : 0;
