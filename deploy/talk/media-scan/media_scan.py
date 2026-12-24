#!/usr/bin/env python3
"""톡 서버에 올라온 파일을 ClamAV로 검사하고, 걸린 파일은 톡 서버의 격리 기능으로 막는다. (선택 설치, 기본은 꺼짐)

- 파일은 이 서버 안에서만 검사한다. 밖으로 보내지 않는다.
- 이름, 보낸 사람, 대화 내용은 읽지 않는다. 기록에는 파일 번호와 걸린 이름만 남는다.
- 비밀 대화의 파일은 잠겨 있어 검사할 수 없다. 받는 사람의 기기가 검사한다.
- 기기끼리 바로 보내는 파일은 서버를 거치지 않아 여기서 보지 않는다.

환경값: MEDIA_DIR(media_store 폴더), SERVER_NAME, SYNAPSE_URL(기본 http://127.0.0.1:8008),
        TOKEN_FILE(관리자 토큰만 든 파일, 0600), STATE_FILE, SCANNER(기본 clamdscan), DRY_RUN=1이면 막지 않고 적기만 한다.
"""
import json, os, re, stat, subprocess, sys, time, urllib.error, urllib.parse, urllib.request

env = os.environ.get
MEDIA, SERVER, URL = env('MEDIA_DIR', ''), env('SERVER_NAME', ''), env('SYNAPSE_URL', 'http://127.0.0.1:8008').rstrip('/')
TOKEN, STATE, SCANNER, DRY = env('TOKEN_FILE', ''), env('STATE_FILE', '/var/lib/kkb-media-scan/state.json'), env('SCANNER', 'clamdscan'), env('DRY_RUN') == '1'
BATCH, SETTLE = 200, 5  # 한 번에 200개, 쓰는 중인 파일을 피하려고 5초 지난 것만


def fail(why):
    print(f'media-scan: {why}', file=sys.stderr); sys.exit(2)


def new_files(root, since, now):
    out = []
    for a in os.scandir(root):
        if not a.is_dir(follow_symlinks=False): continue
        for b in os.scandir(a.path):
            if not b.is_dir(follow_symlinks=False): continue
            for f in os.scandir(b.path):
                if not f.is_file(follow_symlinks=False): continue
                media = a.name + b.name + f.name
                if not re.fullmatch(r'[A-Za-z0-9_-]{10,80}', media): continue
                at = f.stat(follow_symlinks=False).st_mtime
                if since <= at <= now - SETTLE: out.append((at, media, f.path))
    return sorted(out)


def scan(paths):
    """걸린 파일의 {경로: 이름}. 검사기가 고장 나면 None (통과로 치지 않는다)"""
    try: r = subprocess.run([SCANNER, '--fdpass', '--no-summary', '--infected', '--', *paths], capture_output=True, text=True, timeout=600)
    except (OSError, subprocess.TimeoutExpired): return None
    if r.returncode not in (0, 1): return None
    hits = dict(m.groups() for m in (re.match(r'(.+): (.+) FOUND$', x) for x in r.stdout.splitlines()) if m)
    return {k: v for k, v in hits.items() if k in paths} if r.returncode == 1 else {}


def quarantine(media, token):
    q = urllib.request.Request(f'{URL}/_synapse/admin/v1/media/quarantine/{urllib.parse.quote(SERVER, safe="")}/{urllib.parse.quote(media, safe="")}', data=b'{}', method='POST',
                               headers={'Authorization': f'Bearer {token}', 'Content-Type': 'application/json'})
    with urllib.request.urlopen(q, timeout=20) as r: return r.status == 200


def main():
    root = os.path.join(MEDIA, 'local_content')
    if not SERVER or not os.path.isdir(root): fail('MEDIA_DIR 또는 SERVER_NAME이 맞지 않아요.')
    token = ''
    if not DRY:
        try:
            if stat.S_IMODE(os.stat(TOKEN).st_mode) & 0o077: fail('TOKEN_FILE은 본인만 읽을 수 있어야 해요(chmod 600).')
            token = open(TOKEN, encoding='ascii').read().strip()
        except OSError: fail('TOKEN_FILE을 읽지 못했어요.')
    try: state = json.load(open(STATE, encoding='utf8'))
    except (OSError, ValueError): state = {}
    now = time.time(); since, seen = float(state.get('at', now - 86400)), set(state.get('seen', []))
    files = [x for x in new_files(root, since, now) if x[1] not in seen][:BATCH]
    if not files: return
    hits = scan([p for _, _, p in files])
    if hits is None: fail('검사기가 답하지 않아요. 다음에 같은 파일부터 다시 검사해요.')
    for at, media, path in files:
        if path not in hits: continue
        print(f'media-scan: {"찾음" if DRY else "막음"} {media} {hits[path][:80]}')
        if not DRY:
            try: quarantine(media, token)
            except (urllib.error.URLError, OSError) as e: fail(f'{media}을 막지 못했어요({getattr(e, "code", type(e).__name__)}). 다음에 다시 해요.')
    last = files[-1][0]  # 같은 시각에 올라온 파일을 빠뜨리지 않게 마지막 시각의 번호를 함께 적는다
    keep = {'at': last, 'seen': [m for a, m, _ in files if a == last] + ([m for m in seen] if last == since else [])}
    os.makedirs(os.path.dirname(STATE) or '.', exist_ok=True); tmp = STATE + '.new'
    with open(tmp, 'w', encoding='utf8') as f: json.dump(keep, f)
    os.replace(tmp, STATE)


if __name__ == '__main__': main()
