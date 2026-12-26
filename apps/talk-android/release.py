"""빌드한 APK를 서버의 /app/ 폴더에 올릴 모양으로 만든다: kkakkabatalk-<번호>.apk 와 version.json
쓰는 법: python release.py <빌드 결과 폴더> <만들 폴더> ["바뀐 점 한두 줄"]
서버에는 APK를 먼저, version.json을 나중에 올린다(거꾸로 하면 아직 없는 파일을 받으러 간다)."""
import hashlib, json, os, shutil, sys

src, out, notes = sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else ''
meta = json.load(open(os.path.join(src, 'output-metadata.json'), encoding='utf-8'))
assert meta['applicationId'] == 'com.kkakkabatalk.app' and len(meta['elements']) == 1, '까까바톡 APK 하나가 아닙니다'
one = meta['elements'][0]
os.makedirs(out, exist_ok=True)
apk = os.path.join(out, f"kkakkabatalk-{one['versionCode']}.apk")
shutil.copyfile(os.path.join(src, one['outputFile']), apk)
data = open(apk, 'rb').read()
info = {'versionCode': one['versionCode'], 'versionName': one['versionName'], 'size': len(data), 'sha256': hashlib.sha256(data).hexdigest(), 'notes': notes[:500]}
with open(os.path.join(out, 'version.json'), 'w', encoding='utf-8', newline='\n') as f: json.dump(info, f, ensure_ascii=False)
print(json.dumps(info, ensure_ascii=False))
