/** 자동으로 만든 파일: scripts/open-games/list.mjs. 직접 고치지 말고 games.json을 고친다. */
export interface OpenGame { id: string; name: string; tag: string; desc: string; how: string[]; by: string; license: string; mb: number; v: string; land?: boolean }
export const LIST: OpenGame[] = [
  { id: 'ogyarn', name: '털실 행성', tag: '모험', desc: '걸어온 길이 색실이 되어 행성을 물들여요', how: ['왼쪽 조이스틱으로 걷고, 화면을 밀어 둘러봐요','빛나는 콘센트에서 실을 집어 필요한 곳까지 걸어가 연결해요','실이 짧으면 되감고 더 가까운 길을 찾아요'], by: 'makerjackie', license: 'MIT', mb: 2.8, v: '1cec5296' },
  { id: 'ogsnackhole', name: '꿀꺽 구멍', tag: '액션', desc: '작은 구멍이 점점 커져 도시를 통째로 삼켜요', how: ['화면을 누른 채 밀면 구멍이 따라 움직여요','구멍보다 작은 것부터 삼켜 크기를 키워요','모은 돈으로 크기·속도·시간을 올리면 새 지도가 열려요'], by: 'SamadiPour', license: 'MIT', mb: 10.7, v: '52dcc693' },
  { id: 'ogaurelia', name: '빛의 섬', tag: '모험', desc: '노을 진 섬을 걷고 날아 등대의 빛을 되찾아요', how: ['왼쪽 조이스틱으로 걷고, 화면을 밀어 둘러봐요','화살표를 누르면 점프, 누르고 있으면 날개로 날아요','빛 조각 일곱 개를 모으면 등대가 켜져요'], by: 'ammosu', license: 'MIT', mb: 1.6, v: 'e89eb073' },
  { id: 'ogstorm', name: '폭풍 항해', tag: '모험', desc: '번개 치는 바다를 작은 배로 건너요', how: ['왼쪽 조이스틱으로 방향과 빠르기를 정해요','화면을 밀면 둘러보고, 오른쪽 끝을 밀면 가까이 보여요','고래, 해파리, 바닷속 유적을 만날 수 있어요'], by: 'heldeneye', license: 'MIT', mb: 4.1, v: '92ab97a1' },
  { id: 'ogboostline', name: '부스트 라인', tag: '레이싱', desc: '차로 뛰고 날고 돌며 고속도로를 달려요', how: ['화면을 옆으로 밀거나 ← → 단추로 차선을 바꿔요','점프를 누르고 있으면 날고, 공중에서 뒤집기를 할 수 있어요','깨끗하게 내려앉아야 점수가 쌓여요'], by: 'phanindra798', license: 'MIT', mb: 1.9, v: '19041a2c' },
  { id: 'oggems', name: '보석 기둥', tag: '퍼즐', desc: '떨어지는 보석을 세 개씩 맞춰 터뜨려요', how: ['◀ ▶로 옮기고 ⟳로 보석 순서를 바꿔요','같은 색 세 개를 가로·세로·대각선으로 맞추면 터져요','위까지 쌓이면 끝나요'], by: 'fecolinhares', license: 'MIT', mb: 1.5, v: '8fb39646' },
  { id: 'ogloop', name: '작은 고리 세상', tag: '퍼즐', desc: '아홉 칸 세상에서 돌을 제자리로 밀어요', how: ['방향 단추나 칸을 눌러 로봇을 움직여요','돌을 밀어 같은 모양 자리에 놓아요','가장자리로 나가면 반대쪽에서 나와요. 되돌리기는 마음껏 써요'], by: 'mattias800', license: 'MIT', mb: 1.6, v: '642c03b9' },
  { id: 'ogfishing', name: '물때 낚시', tag: '스포츠', desc: '호수에서 먼바다까지 21종 물고기를 낚아요', how: ['화면을 누르고 있다가 놓으면 낚싯줄을 던져요','찌가 쑥 들어가고 !가 뜨면 바로 눌러요','누르고 있으면 감기고, 빨간 표시 때는 놓아야 줄이 안 끊어져요'], by: 'bridge-mind', license: 'MIT', mb: 1.4, v: '70116bad' },
  { id: 'ogorbit', name: '공중 섬 굴리기', tag: '퍼즐', desc: '벽과 천장까지 굴러다니며 열쇠를 찾아요', how: ['화면 단추로 앞으로 구르고 방향을 바꿔요','점프로 빈칸과 뜨거운 바닥을 넘어요','열쇠를 모두 모으면 출구가 열려요'], by: 'jaydemks', license: 'MIT', mb: 1.8, v: 'de3453d0' },
  { id: 'ogstardust', name: '별가루 나그네', tag: '모험', desc: '둥근 별을 한 바퀴 돌며 별가루를 모아요', how: ['왼쪽 조이스틱으로 달리고, 오른쪽 단추로 두 번까지 점프해요','점프한 뒤 돌진하면 다른 별까지 날아갈 수 있어요','별가루를 모두 모으면 문이 열려요. 가시와 그림자는 피해요'], by: 'zzuli-ljz', license: 'MIT', mb: 1.4, v: '711a668a' },
];
