// 설치한 앱을 윈도우에서 실제로 켜 보는 시험. node smoke.mjs <kkakkabatalk.exe>
import { spawn, execFileSync } from 'node:child_process';
import { chromium } from 'playwright-core';
const exe = process.argv[2], wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ps = (x) => execFileSync('powershell', ['-NoProfile', '-Command', x], { encoding: 'utf8' }).trim();
const shot = (n) => ps(`Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[Windows.Forms.Screen]::PrimaryScreen.Bounds; $i=New-Object Drawing.Bitmap $b.Width,$b.Height; [Drawing.Graphics]::FromImage($i).CopyFromScreen(0,0,0,0,$b.Size); $i.Save('${process.cwd()}\\${n}.png')`);
const count = () => Number(ps('@(Get-Process kkakkabatalk -ErrorAction SilentlyContinue).Count'));
const wins = () => ps(`Add-Type 'using System;using System.Text;using System.Collections.Generic;using System.Runtime.InteropServices;public class W{delegate bool P(IntPtr h,IntPtr l);[DllImport("user32.dll")]static extern bool EnumWindows(P p,IntPtr l);[DllImport("user32.dll")]static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);[DllImport("user32.dll")]static extern bool IsWindowVisible(IntPtr h);[DllImport("user32.dll",CharSet=CharSet.Unicode)]static extern int GetClassName(IntPtr h,StringBuilder s,int n);public static string All(uint id){var o=new List<string>();EnumWindows((h,l)=>{uint p;GetWindowThreadProcessId(h,out p);if(p==id){var s=new StringBuilder(99);GetClassName(h,s,99);o.Add(h+":"+s+":"+IsWindowVisible(h));}return true;},IntPtr.Zero);return string.Join(" | ",o);}}'; $q=Get-Process kkakkabatalk; [W]::All($q.Id)`);
const window = () => wins().includes('Tauri Window:True');
let bad = 0; const ok = (name, yes, more = '') => { console.log(`${yes ? 'ok' : '::error::실패'} ${name} ${more}`); if (!yes) bad++; };
const until = async (f, ms = 30000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(500)) { try { if (await f()) return true; } catch { /* 화면이 바뀌는 중 */ } } return false; };
// 시험할 때만 여는 문. 관리자 권한으로 도는 앱은 환경 변수를 무시하므로 이 시험 PC의 정책(HKLM)에 적는다. 앱 자체에는 이런 문이 없다
ps("New-Item -Force 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Edge\\WebView2\\AdditionalBrowserArguments' | New-ItemProperty -Force -Name 'kkakkabatalk.exe' -Value '--remote-debugging-port=9333' | Out-Null");
const start = () => spawn(exe, [], { detached: true, stdio: 'ignore' }).unref();

start();
let b; ok('앱이 켜짐', await until(async () => (b = await chromium.connectOverCDP('http://127.0.0.1:9333')), 40000));
if (!b) { // 까닭을 남기고 끝낸다
  shot('0-fail'); console.log(ps("Get-CimInstance Win32_Process | Where-Object Name -match 'kkakka|webview2' | Select-Object ProcessId,ParentProcessId,CommandLine | Format-List | Out-String -Width 1200"));
  console.log(ps("Get-WinEvent -FilterHashtable @{LogName='Application';Level=2} -MaxEvents 4 -ErrorAction SilentlyContinue | Format-List TimeCreated,Message | Out-String -Width 400")); process.exit(1);
}
const page = () => b.contexts()[0].pages().find((p) => p.url().startsWith('https://kkakkabatalk.com')) ?? b.contexts()[0].pages()[0];
ok('사이트가 열림', await until(() => page().url().startsWith('https://kkakkabatalk.com/')), page().url());
let p = page(); await p.waitForLoadState('load'); await wait(6000);
ok('로그인 화면이 보임', await until(() => p.evaluate(() => document.body.innerText.trim().length > 20)));
console.log(ps("(Get-CimInstance Win32_Process | Where-Object CommandLine -match 'embedded-browser-webview=1 --webview-exe-name' | Select-Object -First 1).CommandLine"));
ok('앱 안임을 앎', await p.evaluate(() => 'KkbDesk' in globalThis));
ok('PC 기능을 부를 수 없음', await p.evaluate(async () => { const t = globalThis.__TAURI_INTERNALS__; if (!t) return true; for (const c of ['plugin:opener|open_url', 'plugin:autostart|enable', 'plugin:window|close', 'plugin:event|listen']) { try { await t.invoke(c, { url: 'https://example.com', event: 'x', target: { kind: 'Any' }, handler: 1 }); return false; } catch { /* 거절이 맞음 */ } } return true; }));
ok('안전한 연결(카메라·마이크·알림을 물을 수 있음)', await p.evaluate(() => isSecureContext && !!navigator.mediaDevices && 'Notification' in globalThis), await p.evaluate(() => Notification.permission));
shot('1-start');

// 시험 도구가 붙어 있으면 화면이 늘 '보이는 중'으로 꾸며진다. 화면이 스스로 적게 하고, 떼었다가 다시 붙여 읽는다
await p.evaluate(() => { globalThis.seen = []; setInterval(() => globalThis.seen.push(document.hidden), 200); }); await b.close();
const close = () => ps("$q=Get-Process kkakkabatalk; if ($q.MainWindowTitle) { $q.CloseMainWindow() }"); close(); await wait(2500);
ok('닫으면 창만 숨고 앱은 남음', !window() && count() === 1, `앱 ${count()}개`);
const hiddenAll = async () => { b = await chromium.connectOverCDP('http://127.0.0.1:9333'); p = page(); return p.evaluate(() => globalThis.seen.slice(-6)); };
await wait(1500); const seen = await hiddenAll(); ok('숨으면 화면도 앎(새 글을 윈도우 알림으로)', seen.slice(0, 4).every(Boolean), seen.join());
const t = await p.evaluate(async () => { const a = performance.now(); let n = 0; while (performance.now() - a < 5000) { await new Promise((r) => setTimeout(r, 250)); n++; } return n; });
ok('숨어 있어도 멈추지 않음', t >= 4, `5초에 ${t}번`);
start(); await wait(3000);
ok('다시 켜면 숨은 창이 나옴, 두 개가 되지 않음', window() && count() === 1, `앱 ${count()}개`);
ok('다시 보이는 것을 화면이 앎', await until(() => p.evaluate(() => !document.hidden), 5000));
close(); await wait(2000); ok('다시 닫음', !window());
await p.evaluate(() => window.focus()); await wait(2000);
ok('알림을 누르면 숨은 창이 나옴', window() && await p.evaluate(() => !document.hidden)); shot('2-back');

await p.evaluate(() => { location.href = 'https://example.com/'; }); await wait(3000);
ok('모르는 사이트는 창 안에서 열지 않음', p.url().startsWith('https://kkakkabatalk.com/'), p.url());
const before = b.contexts()[0].pages().length;
await p.evaluate(() => { window.open('https://example.com/?new', '_blank'); }); await wait(2000);
ok('새 창 주소는 PC 브라우저로', b.contexts()[0].pages().length === before); shot('3-outside');

const idps = await p.evaluate(async () => (await (await fetch('/_matrix/client/v3/login')).json()).flows.flatMap((f) => f.identity_providers ?? []).map((x) => [x.id, x.name]));
console.log('간편 로그인', JSON.stringify(idps));
for (const [id, name] of idps) { // 로그인은 하지 않고, 로그인 화면이 막히지 않는지만 본다
  await p.goto(`https://kkakkabatalk.com/_matrix/client/v3/login/sso/redirect/${encodeURIComponent(id)}?redirectUrl=${encodeURIComponent('https://kkakkabatalk.com/')}`).catch(() => {}); await wait(5000);
  const text = await p.evaluate(() => document.body.innerText.slice(0, 300)).catch(() => '');
  ok(`${name} 로그인 화면`, !/disallowed_useragent|not be secure|안전하지 않을|액세스 차단|Access blocked/i.test(text) && !p.url().startsWith('https://kkakkabatalk.com/_matrix'), `${new URL(p.url()).host} ${text.replace(/\s+/g, ' ').slice(0, 90)}`);
  shot(`4-${id.replace(/\W/g, '')}`); await p.goto('https://kkakkabatalk.com/').catch(() => {}); await wait(1500);
}
await b.close().catch(() => {}); ps('Stop-Process -Name kkakkabatalk -Force');
process.exit(bad ? 1 : 0);
