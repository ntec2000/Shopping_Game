// 바깥에서 서버를 보고, 멈추면 이슈 하나를 열고 다시 되면 닫는다. 이슈 담당자(저장소 주인)에게 GitHub이 메일과 앱 알림을 보낸다.
// 시험: node --test scripts/uptime.test.mjs
const SITE = 'https://kkakkabatalk.com', TITLE = '서버가 답하지 않아요', LABEL = 'uptime';
/** 주소와 맞는 답. 쇼핑은 로그인하지 않으면 401, 방송은 보통 요청에 404가 정상이다 */
export const LOOK = [
  ['웹 서버', '/talk-api/app-info.php', [200]],
  ['톡', '/_matrix/client/versions', [200]],
  ['쇼핑', '/api/v1/features', [200, 401]],
  ['방송', '/live-ws/rtc/v1', [200, 400, 401, 404, 426]],
];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** 멈춘 것의 이름들. 세 번(1분 간격) 모두 답이 틀린 것만 */
export async function down(get, pause = () => wait(60_000)) {
  let left = LOOK;
  for (let i = 0; i < 3 && left.length; i++) {
    if (i) await pause();
    const ok = await Promise.all(left.map(async ([, path, good]) => { try { return good.includes(await get(SITE + path)); } catch { return false; } }));
    left = left.filter((_, n) => !ok[n]);
  }
  return left.map(([name]) => name);
}

/** 이슈를 열거나 닫는다. 이미 열려 있으면 다시 알리지 않는다 */
export async function tell(names, api, owner) {
  const open = (await api('GET', `/issues?state=open&labels=${LABEL}&per_page=20`)).filter((x) => x.title === TITLE && !x.pull_request && x.user?.login === 'github-actions[bot]');
  if (names.length && !open.length) return void await api('POST', '/issues', { title: TITLE, labels: [LABEL], assignees: [owner],
    body: `@${owner} 바깥에서 세 번 확인했지만 답이 없어요: **${names.join(', ')}**\n\n서버 PC가 켜져 있는지, 인터넷이 되는지 봐 주세요. 다시 되면 이 이슈는 저절로 닫혀요.` });
  if (!names.length) for (const x of open) {
    await api('POST', `/issues/${x.number}/comments`, { body: '다시 돼요.' });
    await api('PATCH', `/issues/${x.number}`, { state: 'closed' });
  }
}

if (process.argv[1]?.endsWith('uptime.mjs')) {
  const repo = process.env.GITHUB_REPOSITORY, names = await down(async (u) => (await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(20_000), headers: { 'user-agent': 'uptime-check' } })).status);
  console.log(names.length ? `답이 없음: ${names.join(', ')}` : '모두 정상');
  if (process.env.UPTIME_TOKEN) await tell(names, async (method, path, body) => {
    const r = await fetch(`https://api.github.com/repos/${repo}${path}`, { method, body: body && JSON.stringify(body), headers: { authorization: `Bearer ${process.env.UPTIME_TOKEN}`, accept: 'application/vnd.github+json' } });
    if (!r.ok) throw new Error(`GitHub ${method} ${path} ${r.status}`);
    return r.json();
  }, repo.split('/')[0]);
}
