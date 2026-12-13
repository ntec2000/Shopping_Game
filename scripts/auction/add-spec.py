"""경매 예시 상품에 상세 정보(상태·정가·검수·구성품) 넣기. 리셀·리퍼브 몰의 '항목 구성'만 참고, 값은 모두 예시.
사용: python3 scripts/auction/add-spec.py data/auctions.json data/auctions-premium.draft.json"""
import json, sys, re

CHECKS = {
  'bag': ['가죽 상태·모서리 마모', '바느질·금속 장식', '안감·내부 오염', '정품 여부(감정사 확인 예정)'],
  'watch': ['무브먼트 작동·오차', '방수 점검', '유리·베젤 흠집', '보증서·시리얼 대조'],
  'jewel': ['소재 함량 각인', '보석 감정서 대조', '세팅·고리 상태', '중량 측정'],
  'cloth': ['소재 라벨', '보풀·얼룩', '단추·지퍼', '사이즈 실측'],
  'shoe': ['밑창 마모', '박스·택', '사이즈', '오염'],
  'appliance': ['전원·기본 동작', '외관 흠집', '부품 누락', '제조연월·보증 기간'],
  'digital': ['전원·화면', '배터리 상태', '포트·버튼', '초기화 여부'],
  'food': ['산지·등급 표시', '유통기한', '포장 상태', '냉장·냉동 배송'],
  'art': ['작품 보증서', '표면·액자 상태', '크기 실측', '서명 확인'],
  'etc': ['외관 상태', '기본 동작', '구성품', '보증 여부'],
}
BOX = {
  'bag': ['본품', '더스트백', '보증 카드'], 'watch': ['본품', '보증서', '정품 박스', '여분 링크'], 'jewel': ['본품', '감정서', '케이스'],
  'cloth': ['본품', '여분 단추', '택'], 'shoe': ['본품', '정품 박스', '여분 끈'], 'appliance': ['본품', '전원 코드', '설명서', '보증서'],
  'digital': ['본품', '충전기', '설명서'], 'food': ['본품', '보냉 포장'], 'art': ['작품', '보증서'], 'etc': ['본품', '설명서'],
}
def kind(x):
  n, c = x['name'], x['category']
  if re.search('가방|백|토트|스카프', n): return 'bag' if '스카프' not in n else 'cloth'
  if '시계' in n: return 'watch'
  if re.search('반지|귀걸이|목걸이|팔찌|주얼리', n + c): return 'jewel'
  if re.search('코트|패딩|의류', n + c): return 'cloth'
  if re.search('러닝화|스니커즈', n): return 'shoe'
  if re.search('한우|과일|식품', n + c): return 'food'
  if re.search('원화|청자|만년필', n): return 'art'
  if re.search('이어폰|노트북|카메라', n): return 'digital'
  if re.search('가전|주방|TV|냉장고|세탁기|청소기|에어컨|오븐|오디오|에어프라이어|에스프레소', n + c): return 'appliance'
  return 'etc'
def condition(x):
  m = re.search(r'\((전시 상품|리퍼브|미개봉|이월 상품)\)', x['name'])
  if m: return {'전시 상품': '전시', '리퍼브': '리퍼브', '미개봉': '미개봉', '이월 상품': '이월 새상품'}[m.group(1)]
  return '새상품'
RATE = {'새상품': 1.12, '미개봉': 1.12, '이월 새상품': 1.25, '전시': 1.35, '리퍼브': 1.5}
for f in sys.argv[1:]:
  d = json.load(open(f))
  for x in d['items']:
    k, cond = kind(x), condition(x)
    x['spec'] = {
      'condition': cond,
      'listPrice': int(round(x['startPrice'] * RATE[cond] / 10000) * 10000),  # 정가(예시)
      'checks': CHECKS[k], 'box': BOX[k],
      'warranty': '판매처 보증 1년 (예시)' if k in ('appliance', 'digital', 'watch') else None,
    }
    if x['spec']['warranty'] is None: del x['spec']['warranty']
  json.dump(d, open(f, 'w'), ensure_ascii=False, indent=1); open(f, 'a').write('\n')
  print(f, len(d['items']))
