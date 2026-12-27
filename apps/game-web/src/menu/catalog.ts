/**
 * 전체 메뉴 목록: 대분류 → 중분류 → 소분류 3단계.
 * (카카오톡 "더보기"·네이버 "전체 서비스"·쿠팡 "카테고리" 화면 구성을 참고)
 * 그림은 이모지 한 글자(em)로 적고, 화면에서는 같은 이모지의 3D 그림(Fluent Emoji 3D, MIT)으로 바꿔 보인다.
 * 화면 없는 순수 데이터·규칙만 두어 node:test로 시험한다.
 * 참고한 공개 소스(MIT, 코드 복사 없이 구성 방식만): Vant Grid·Swipe·Sidebar, NutUI Category, Ant Design Mobile SideBar·SearchBar.
 */
export interface MenuItem { href: string; name: string; em: string; tags?: string; badge?: string }
export interface MenuSub { name: string; items: MenuItem[] }
export interface MenuGroup { id: string; name: string; em: string; subs: MenuSub[] }

import { hiddenHref } from '../games/hidden.ts';
const I = (href: string, name: string, em: string, tags?: string, badge?: string): MenuItem => ({ href, name, em, tags, badge });
const g = (id: string) => `#/g/${id}`;
const tv = (id: string) => `#/trivia/${id}`;

const ALL_MENU: MenuGroup[] = [
  ...(import.meta.env?.VITE_TALK === '1' ? [{ id: 'community', name: '톡', em: '👥', subs: [
    { name: '대화', items: [I('#/friends', '친구', '🙂', '프로필 친구 추가 QR'), I('#/emoticons', '이모티콘 샵', '😊', '스티커 캐릭터 선물 움직이는 글자'), I('#/poll', '오픈 투표', '📊', '익명 주소 투표'), I('#/survey', '설문', '📝', '취향 조사 만족도 의견 평가 익명'), I('#/gifts', '선물함', '🎁', '받은 선물 포인트 할인권'), I('#/gift-shop', '선물 가게', '🎁', '가게 상품 골라 친구에게 택배 선물하기'), I('#/talk', '채팅', '💬', '메신저 대화방 단체'), I('#/calendar', '달력', '📅', '일정 약속'), I('#/clock', '시계·알람', '⏰', '타이머 스톱워치 알람 세계 시계'), I('#/calc', '계산기', '🧮', '셈 더하기 빼기 퍼센트 공학용'), I('#/weather', '날씨', '☀️', '기온 비 눈 바람 습도 예보 도시'), I('#/anniv', '기념일·축하 카드', '🎉', '생일 결혼 연애 디데이 깜짝 카드'), I('#/later', '예약함', '⏳', '예약 메시지 예약 글쓰기 예약 카드 보내기', 'NEW')] },
    { name: '모임과 소식', items: [I('#/flea', '벼룩시장', '🧺', '중고 사고팔기 나눔 구해요'), I('#/club', '모임·게시판·장터', '👥', '밴드 카페 동네 중고 거래'), I('#/story', '마이 스토리', '📖', '짧은 글 방명록'), I('#/shorts', '짧은 영상', '🎬', '숏폼 세로 영상 1분')] },
    { name: '동네 가게', items: [I('#/shops', '가게 톡', '🏪', '오늘의 특가 타임세일 공동구매 단골 사장님'), I('#/shops?do=ask', '일 맡기기', '🤝', '전문가 단기 알바 청소 수리 이사 과외 견적 요청'), I('#/quote-doc', '견적서 만들기', '🧾', '정식 견적서 품목 부가세 양식 인쇄 PDF'), I('#/shop-center', '판매자센터', '🧑‍🍳', '사장님 상품 주문 재고 매출 단골 문의 가게 설정'), I('#/bookings', '견적·예약', '🧾', '견적 비교 픽업 예약 배달 주문 QR'), I('#/parcels', '택배 보관함', '📦', '송장 배송 조회 반품'), I('#/travel', '여행 계획', '🧳', '렌터카 숙소 맛집 AI 일정 예산')] },
    { name: '내 기록과 도구', items: [I('#/tools', '생활 도구', '🔨', '계산기 단위 평수 환율 대출 이자 문서 스캐너 PDF 돋보기 거울 나침반 수평계 소음 QR 비밀번호 메모 할 일 습관 응급 자막 읽어 주기 저장공간', 'NEW'), I('#/card', '카드·포스터 만들기', '🖼️', '초대장 청첩장 생일 돌잔치 부고 안내문 전단 할인 광고 축하 사진 넣기', 'NEW'), I('#/theme', '테마와 색', '🎨', '어두운 화면 다크모드 배경 색 바꾸기 모양 디자인 글자색'), I('#/photos', '사진첩', '🖼️', '앨범 갤러리 사진 모아 보기 함께 쓰는 앨범 즐겨찾기 보관함 과거 오늘', 'NEW'), I('#/namecards', '명함', '🪪', '디지털 명함 QR 스캔 보관함'), I('#/ledger', '가계부', '🧾', '영수증 예산 지출'), I('#/pets', '반려동물', '🐾', '강아지 고양이 산책 예방접종'), I('#/garden', '습관 정원', '🎯', '습관 매일 기록 화분 식물 물 주기 연속', 'NEW'), I('#/plants', '식물 일지', '🌷', '식물 기르기 물 주기 비료 분갈이 사진 화분', 'NEW'), I('#/diary', '하루 기록', '📝', '일기 기분 감사 매일 기록', 'NEW'), I('#/memo', '회의·녹음 정리', '📝', '받아 적기 회의록 요약 파워포인트 엑셀 통화'), I('#/work?do=clock', '출퇴근 기록', '⏱️', '근태 출근 퇴근 직원 알바 시간표 휴가'), I('#/work', '업무 공간', '📋', '할 일 결재 회의실 문서 회사'), I('#/membership', '월정액 회원', '🎫', '구독 멤버십 회원 혜택 낙찰 할인 해지'), I('#/pay', '결제 내역', '💳', '월정액 예약금 티켓 환불'), I('#/interpret', '통역 대화', '🗣️', '번역 외국어 말하기'), I('#/music', '음악', '🎤', '배경 음악 노래 집중'), I('#/simple', '쉬운 화면', '🙋', '어르신 큰 글자 도움 가족')] },
  ] }] : []),
  { id: 'shop', name: '쇼핑·동네', em: '🛍️', subs: [
    { name: '쇼핑몰', items: [I('#/mall', '쇼핑몰', '🛍️', '상품 타임딜 할인권 찾기'), I('#/goods', '굿즈 샵', '🎤', '연예인 아이돌 앨범 포토카드 응원봉 인형 중고'), I('#/mall/cart', '장바구니', '🛒', '담은 상품 주문'), I('#/mall/my', '내 가게', '🏪', '상품 올리기 상세 페이지 블록 편집기')] },
    { name: '매장', items: [I('#/stores', '매장 둘러보기', '🏪', '가게 메뉴'), I('#/nearby', '동네 매장', '📍', '근처 지도'), I('#/favorites', '찜', '❤️', '좋아요 관심'), I('#/orders', '내 주문', '🧾', '픽업 예약 주문 내역')] },
    { name: '단골·행사', items: [I('#/stamps', '단골 스탬프', '💮', '도장'), I('#/events', '공연·행사', '🎪', '축제 전시')] },
    { name: '사장님', items: [I('#/owner', '사장님 매장 관리', '🧑‍🍳', '상품 등록 사장'), I('#/ad-info', '매장 광고 안내', '📣', '광고 신청 홍보')] },
  ] },
  { id: 'auction', name: '경매·흥정', em: '🔨', subs: [
    { name: '실시간', items: [...(import.meta.env?.VITE_TALK === '1' ? [I('#/onair', '라이브 방송', '🔴', '방송 시작 경매 방송 세미나 보기', 'NEW')] : []), I('#/live', '실시간 경매', '🔨', '라이브 15분', 'LIVE'), I('#/bid', '실시간 입찰', '🙋', '자동입찰'), I('#/auction2', '이색 경매', '🔨', '봉인 최저 유일가 깜짝 마감 역경매 버티기')] },
    { name: '게임으로 사기', items: [I('#/game', '경매 할인 게임', '⏳', '할인 게임'), I('#/haggle', '흥정 경매', '💬', '가격 깎기', 'NEW'), I('#/deals', '가격 제안과 견적', '🤝', '즉시 구매 역경매 견적', 'NEW')] },
    { name: '내 경매', items: [I('#/results', '경매 결과·시세', '📊', '낙찰가 시세'), I('#/mybox', '내 경매함', '📦', '낙찰 신청')] },
  ] },
  { id: 'benefit', name: '혜택', em: '💰', subs: [
    { name: '포인트 모으기', items: [
      I('#/goals', '목표 모으기', '🤝', '오늘의 목표 함께 모으기 상품 담기'),
      I('#/missions', '오늘의 미션', '📋', '출석 할일', 'HOT'), I('#/perks', '포인트 더 받기', '💰', '적립 보너스'),
      I('#/video-ads', '영상 광고 보기', '📺', '광고 영상 시청 적립 포인트 유튜브', 'NEW'), I('#/videos', '영상', '🎬', '위로 넘기는 세로 영상'), I('#/invite', '친구 초대', '🤝', '추천 공유'),
    ] },
    { name: '포인트 쓰기', items: [
      import.meta.env?.VITE_TALK === '1' ? I('#/exchange', '까까바 앱으로 보내기', '🎟️', '포인트 전달 연결') : I('#/exchange', '포인트 교환', '🎟️', '게임 아이템 받기'), I('#/wallet', '내 지갑', '👛', '쿠폰 QR 할인권 선물'), I('#/donate', '기부와 응원', '💞', '나눔 봉사 포인트'),
      I('#/points', '포인트 현황', '📈', '그래프 통계'), I('#/history', '포인트 내역', '🧾', '적립 사용 기록'),
    ] },
    { name: '등급·기록', items: [I('#/my-rank', '계급과 포인트', '⭐', '내 계급 진급 보상 활동 포인트 안내 이등병 대장'), I('#/badges', '배지', '🏅', '업적 등급'), I('#/ranking', '랭킹', '🏆', '순위'), ...(import.meta.env?.VITE_TALK === '1' ? [] : [I('#/theme', '테마와 색', '🎨', '어두운 화면 배경 색 바꾸기 디자인')])] },
  ] },
  { id: 'game', name: '게임', em: '🎮', subs: [
    { name: '포인트 게임', items: [
      I('#/memory', '카드 뒤집기', '🃏', '기억력 적립'), I('#/shoot', '상품 격파', '💥', '슈팅 적립'),
      I('#/quiz', '가격 맞히기', '🏷️', '적립'), I('#/play', '게임 라운지', '🎮', '전체 게임'),
    ] },
    { name: '포인트 미니게임', items: [
      I(g('pmcross'), '길 건너 가게 가기', '🧸', '횡단', 'NEW'), I(g('pmcandle'), '케이크 초 꽂기', '🎂', '타이밍'), I(g('pmpop'), '꽃밭 묶음 팡', '🌷', '블록 없애기'),
      I(g('pmjuice'), '주스 나눠 담기', '🥂', '색 정리 퍼즐'), I(g('pmtiles'), '그림 짝 잇기', '🔍', '사천성'),
    ] },
    { name: '3D 게임', items: [
      I(g('race3d'), '네온 레이싱', '🏎️', '자동차 경주', 'NEW'), I(g('maze3d'), '3D 미로', '🌀', '공 굴리기'),
      I(g('bowling3d'), '3D 볼링', '🎳'), I(g('darts3d'), '3D 다트', '🎯'), I(g('golf3d'), '3D 미니 골프', '⛳'),
    ] },
    { name: '고급 게임', items: [
      I(g('blocks'), '블록 낙하', '🧱', '테트리스'), I(g('snake'), '꼬리 뱀', '🐍'), I(g('breakout'), '벽돌 깨기', '🏓'),
      I(g('mines'), '지뢰 찾기', '💣'), I(g('sudoku'), '스도쿠', '🔢', '숫자 퍼즐'), I(g('flyer'), '날갯짓 비행', '🐦'),
      I(g('shooter'), '우주 방어', '🚀', '슈팅'), I(g('gems'), '보석 맞추기', '💎', '애니팡'), I(g('runner'), '점프 러너', '🏃'),
      I(g('flood'), '색 채우기', '🎨'), I(g('arcrane'), '종이학 편대', '🕊️', '슈팅 비행기 갤러그 추억의 오락실', 'NEW'), I(g('arccook'), '골목 식당', '🍜', '요리 식당 음식 주문', 'NEW'), I(g('arcthief'), '너구리 도둑 잡기', '🦝', '두더지 잡기 추억의 오락실', 'NEW'), I(g('arcfish'), '방파제 낚시 대회', '🎣', '낚시 바다 물고기 대회', 'NEW'), I(g('arcramen'), '한 그릇 라면집', '🍲', '요리 라면 식당 체험', 'NEW'), I(g('arcquiz'), '지도 탐험 퀴즈', '🌏', '지리 한국 세계 과학 상식 두뇌 퀴즈', 'NEW'),
    ] },
    { name: '해외 인기 게임', items: [
      I(g('2048'), '2048', '🔟', '숫자 합치기'), I(g('klondike'), '솔리테어', '♠️', '카드'), I(g('freecell'), '프리셀', '♣️', '카드'),
      I(g('yacht'), '요트 주사위', '🎲', '야추'), I(g('navy'), '해전', '🚢', '배틀십'), I(g('nonogram'), '네모 로직', '🧩', '노노그램'),
    ] },
    { name: '전략 보드', items: [
      I(g('bgisle'), '섬 개척', '🌱', '자원 교역 개척 유로 보드게임'), I(g('bgmarket'), '시장 골목', '🏪', '가게 타일 유로 보드게임'), I(g('bgwar'), '고지 점령', '🚩', '워게임 헥스 전쟁 보드게임'),
      I(g('bgshadow'), '그림자 추적', '🔍', '탐정 숨은 정보 추리 보드게임'), I(g('bgland'), '영토 넓히기', '🗺️', '전략 땅따먹기 보드게임'),
    ] },
    { name: '보드·카드', items: [
      I(g('cardduel'), '카드 대전', '🐉', '카드 게임 TCG 덱 전략 대전'),
      I(g('gomoku'), '오목', '⚫'), I(g('go9'), '바둑 9줄', '⚪', '바둑'), I(g('chess'), '체스', '♟️'),
      I(g('reversi'), '리버시', '🔵', '오델로'), I(g('four'), '사목 잇기', '🔴'), I(g('checkers'), '체커', '🟤'),
      I(g('dots'), '점 잇기', '✏️'), I(g('mancala'), '만칼라', '🥜'), I(g('matgo'), '고스톱·맞고', '🎴', '화투 맞고 고스톱'), I(g('koikoi'), '코이코이', '🌸', '화투 하나후다 코이코이'),
      I(g('holdem'), '텍사스 홀덤', '🤵', '포커'),
    ] },
    { name: '카지노 (재미로만)', items: [
      I(g('slot'), '잭팟 슬롯', '🎰', '재미로만'), I(g('roulette'), '룰렛', '🎡', '재미로만'), I(g('blackjack'), '블랙잭', '🂡', '재미로만'),
      I(g('baccarat'), '바카라', '💵', '재미로만'), I(g('vpoker'), '비디오 포커', '🖥️', '재미로만'), I(g('hilo'), '하이로우', '↕️', '재미로만'),
      I(g('dice'), '주사위 대소', '🎲', '재미로만'), I(g('keno'), '키노', '🔢', '재미로만'), I(g('plinko'), '플링코', '🔻', '재미로만'),
      I(g('giftbox'), '선물 상자', '🎁', '재미로만'),
    ] },
    { name: '무료 미니 게임', items: [
      I('#/arcade/reaction', '반응 속도', '⚡'), I('#/arcade/mole', '두더지 잡기', '🔨'), I('#/arcade/simon', '기억 패턴', '🧠'),
      I('#/arcade/stack', '상자 쌓기', '📦'), I('#/arcade/catch', '장바구니 받기', '🛒'), I('#/arcade/maze', '미로 탈출', '🧭'),
      I('#/arcade', '무료 게임 전체', '🕹️', '15종'), I('#/sing', '노래방', '🎤', '유튜브 반주 노래 예약 QR 음정 점수'), I('#/yut', '윷놀이', '🎲', '흔들어 던지는 윷 컴퓨터와 한 판'), I('#/face-play', '표정 놀이방', '🙂', '웃음 참기 눈싸움 표정 따라 하기 카메라'),
    ] },
  ] },
  { id: 'quiz', name: '퀴즈', em: '❓', subs: [
    { name: '쇼핑 퀴즈', items: [
      I('#/quiz', '가격 맞히기', '🏷️', '4지선다'), I('#/easy/hilo', '더 비싼 상품', '⚖️'), I('#/easy/cheapest', '최저가 찾기', '🔍'),
      I('#/easy/whichstore', '어느 매장?', '🏪'), I('#/easy/budget', '예산 장보기', '🛍️'), I('#/easy/flash', '순간 기억', '📸'),
    ] },
    { name: '세계·지리', items: [
      I(tv('capital'), '수도', '🏛️'), I(tv('flag'), '국기', '🚩'), I(tv('currency'), '화폐', '💱'), I(tv('continent'), '대륙', '🌍'),
      I(tv('domain'), '국가 도메인', '🌐'), I(tv('geo'), '세계 지리', '🏔️'), I(tv('city'), '세계 도시', '🏙️'), I(tv('travel'), '세계 여행', '✈️'),
      I(tv('ktravel'), '국내 여행', '🗺️'), I(tv('food'), '세계 음식', '🍜'),
    ] },
    { name: '역사·인물', items: [
      I(tv('khistory'), '한국사', '📜'), I(tv('whistory'), '세계사', '🏺'), I(tv('person'), '인물 사진', '🖼️'), I(tv('who'), '세계 인물', '🧑‍🚀'),
      I(tv('kwho'), '한국 인물', '🧑‍🎓'), I(tv('whois'), '인물 설명', '🧑‍🏫'),
    ] },
    { name: '말·글', items: [
      I(tv('idiom'), '사자성어', '📘'), I(tv('proverb'), '속담', '🗣️'), I(tv('spell'), '맞춤법', '✍️'), I(tv('slang'), '신조어·줄임말', '💬'),
      I(tv('hanja'), '한자', '🈶'), I(tv('english'), '영어 단어 (하)', '🔤'), I(tv('english2'), '영어 단어 (중)', '📗'), I(tv('english3'), '영어 단어 (상)', '📕'),
    ] },
    { name: '과학·자연', items: [
      I(tv('science'), '과학', '🔬'), I(tv('element'), '원소 기호', '⚗️'), I(tv('animal'), '동물', '🐾'), I(tv('space'), '우주', '🪐'),
      I(tv('body'), '인체', '🫀'), I(tv('invent'), '발명', '💡'), I(tv('solar'), '24절기', '🌾'),
    ] },
    { name: '계산·숫자', items: [
      I(tv('math'), '암산 (하)', '➕'), I(tv('math2'), '암산 (중)', '✖️'), I(tv('math3'), '암산 (상)', '🧮'), I(tv('discount'), '할인 계산', '💸'),
      I(tv('unit'), '단위 환산', '📏'), I(tv('calendar'), '달력·요일', '📅'), I(tv('clock'), '시간 계산', '⏰'), I(tv('roman'), '로마 숫자', '🏟️'),
      I(tv('zodiac'), '띠·간지', '🐉'),
    ] },
    { name: '문화·생활', items: [
      I(tv('sports'), '스포츠', '⚽'), I(tv('economy'), '경제 상식', '💹'), I(tv('art'), '예술', '🎭'), I(tv('painting'), '명화와 화가', '🖌️'),
      I(tv('movie'), '영화와 감독', '🎬'), I(tv('ent'), '연예 상식', '🎤'), I(tv('book'), '책과 작가', '📚'), I(tv('it'), 'IT 용어', '💻'),
      I(tv('life'), '생활 상식', '🏠'), I('#/trivia', '상식 퀴즈 전체', '❓', '49분야'),
    ] },
  ] },
  { id: 'fun', name: '재미·운세', em: '🔮', subs: [
    { name: '읽을거리', items: [I('#/cards', '카드 뉴스', '📰', '절약 안전 건강 생활', 'NEW')] },
    { name: '성격', items: [I('#/type16', '16가지 성격 유형', '🧩', 'MBTI 엠비티아이 성격 테스트 인지기능', 'NEW')] },
    { name: '로또', items: [I('#/lotto', '로또 행운 번호', '🍀', '추첨기 당첨번호', 'HOT')] },
    { name: '운세', items: [
      I('#/fortune', '오늘의 운세', '🔮', '띠 오늘'), I('#/fortune/saju', '사주·명리', '☯️'), I('#/fortune/tojeong', '토정비결', '📜'),
      I('#/fortune/match', '궁합', '💞'), I('#/fortune/name', '성명학', '🖋️', '이름'), I('#/fortune/iching', '주역', '🪙'),
      I('#/fortune/star', '별자리', '⭐'), I('#/fortune/tarot', '타로', '🃏'), I('#/fortune/dream', '꿈해몽', '🌕', '꿈 해몽 풀이 카드', 'NEW'), I('#/fortune/birth', '탄생석·탄생화', '💎', '꽃말 보석 생일 월별', 'NEW'),
    ] },
    { name: '키우기·응모', items: [
      I('#/farm', '텃밭', '🌱', '키우기 물주기'), ...(import.meta.env?.VITE_TALK === '1' ? [I('#/buddy', '펫 키우기', '🧸', '다마고치 고양이 강아지 병아리 알 키우기', 'NEW'), I('#/manito', '마니또', '🎭', '비밀 친구 뽑기 선물 단톡방', 'NEW')] : []), I('#/raffle', '매일 포인트', '🎫', '하루 한 번 받기'), I('#/prize', '경품 응모', '🎁', '돌림판 활쏘기'),
      I('#/roulette', '매장 룰렛', '🎡', '무료'), I('#/jackpot', '상품 맞추기', '🎯', '오늘의 매장 상품 보기'),
    ] },
  ] },
  { id: 'my', name: '내 정보', em: '🙂', subs: [
    { name: '내 계정', items: [I('#/me', '내 정보', '🙂', '닉네임 계급'), I('#/profile', '내 프로필', '🪪', '미니홈'), I('#/inbox', '알림함', '🔔', '알림 소식'), I('#/ticker', '흐르는 소식 고르기', '📰', '뉴스 주식 날씨 광고 켜기 끄기')] },
    { name: '생활', items: [I('#/interests', '관심사', '📰', '뉴스 맞춤'), I('#/health', '건강', '💪', '걸음 물'), I('#/steps', '걸음 수', '🏃', '걷기 만보기 만보계 거리 칼로리')] },
  ] },
];
/** 빼 둔 게임(games/hidden.ts)은 메뉴·검색에 보이지 않는다 */
export const MENU: MenuGroup[] = ALL_MENU.map((gr) => ({ ...gr, subs: gr.subs.map((s) => ({ ...s, items: s.items.filter((i) => !hiddenHref(i.href)) })).filter((s) => s.items.length) }));

/** 모든 메뉴 (같은 주소가 두 분류에 있으면 앞의 것 하나만) */
export const ALL_ITEMS: MenuItem[] = [...new Map(MENU.flatMap((gr) => gr.subs.flatMap((s) => s.items)).map((i) => [i.href, i] as const)).values()];
const byHref = new Map(ALL_ITEMS.map((i) => [i.href, i]));
export const findItem = (href: string) => byHref.get(href);
/** 대분류·중분류 이름 (검색 결과에 함께 보임) */
export function pathOf(href: string): [string, string] | null {
  for (const gr of MENU) for (const s of gr.subs) if (s.items.some((i) => i.href === href)) return [gr.name, s.name];
  return null;
}

const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
/** 한글 초성만 뽑기: "로또" → "ㄹㄸ" (네이버처럼 초성으로도 찾기) */
export function choseong(s: string): string {
  let out = '';
  for (const ch of s) {
    const c = ch.charCodeAt(0) - 0xac00;
    out += c >= 0 && c < 11172 ? CHO[Math.floor(c / 588)]! : ch;
  }
  return out;
}
const norm = (s: string) => s.toLowerCase().replace(/[\s·()]/g, '');
const isCho = (s: string) => /^[ㄱ-ㅎ]+$/.test(s);

/** 이름·태그·분류 이름·초성으로 찾기. 이름 앞부분이 맞는 것부터 */
export function searchMenu(q: string, items: MenuItem[] = ALL_ITEMS): MenuItem[] {
  const k = norm(q);
  if (!k) return [];
  const score = (i: MenuItem) => {
    const n = norm(i.name);
    if (n.startsWith(k)) return 0;
    if (n.includes(k)) return 1;
    if (isCho(k) && choseong(n).includes(k)) return 2;
    if (norm(i.tags ?? '').includes(k)) return 3;
    if (norm((pathOf(i.href) ?? []).join('')).includes(k)) return 4;
    return -1;
  };
  return items.map((i) => [i, score(i)] as const).filter(([, s]) => s >= 0).sort((a, b) => a[1] - b[1]).map(([i]) => i);
}
