// 사이트에 닿는지 먼저 본다. 인터넷이 끊겼을 때 브라우저의 영어 오류 화면 대신 다시 연결하기를 보여 준다
// 첫 화면은 다른 곳에서 읽지 못하게 막혀 있어(Cross-Origin-Resource-Policy) 누구나 읽는 톡 서버의 버전 주소로 본다
const site = 'https://kkakkabatalk.com/', say = document.getElementById('say'), again = document.getElementById('again');
async function go() {
  again.hidden = true; say.textContent = '까까바톡을 여는 중이에요';
  try { await fetch(`${site}_matrix/client/versions`, { cache: 'no-store', signal: AbortSignal.timeout(15000) }); location.replace(site); }
  catch { say.textContent = '연결되지 않았어요. 인터넷을 확인해 주세요.'; again.hidden = false; }
}
again.addEventListener('click', go);
addEventListener('online', () => { if (!again.hidden) go(); });
go();
