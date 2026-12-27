const form = document.getElementById('form'), field = document.getElementById('field-username'), note = document.getElementById('field-username-output');
function say(text, bad) { note.textContent = text; note.classList.toggle('error', bad); if (bad) field.focus(); return !bad; }
async function usable() {
  if (!/^[a-z0-9._=\/-]{1,60}$/.test(field.value)) return say('영어 소문자, 숫자, 점, 밑줄, 빼기만 쓸 수 있어요.', true);
  try {
    const r = await fetch('check?username=' + encodeURIComponent(field.value), { credentials: 'same-origin' });
    if (r.ok && (await r.json()).available !== true) return say('이미 쓰고 있거나 쓸 수 없는 아이디예요. 다른 아이디를 적어 주세요.', true);
    const n = await fetch('/talk-api/my-id.php', { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ free: field.value }) }); // 다른 사람이 새로 정한 아이디와 겹치지 않게
    if (n.ok && (await n.json()).free === false) return say('이미 쓰고 있거나 쓸 수 없는 아이디예요. 다른 아이디를 적어 주세요.', true);
    if (!r.ok || !n.ok) throw 0;
  } catch { say('지금은 확인하지 못했어요. 가입할 때 서버가 다시 확인해요.', false); return true; }
  return say('쓸 수 있는 아이디예요.', false);
}
field.addEventListener('change', usable);
document.getElementById('check-username').addEventListener('click', usable);
form.addEventListener('submit', async (e) => { e.preventDefault(); if (await usable()) form.submit(); });
