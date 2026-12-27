/** 개발용 실시간 줄 예시 (실제 기사 아님 — 서버가 RSS·기상청·KOPIS로 채운다) */
import type { LiveFeed } from '../ui/livebar.ts';
export const liveFeedSample = (): LiveFeed => ({
  updatedAt: new Date().toISOString(),
  news: [
    { title: '[예시] 연말 전통시장 할인 행사 전국에서 열려', url: 'https://www.korea.kr/', source: '예시' },
    { title: '[예시] 이번 주말 전국 맑고 아침 영하권 추위', url: 'https://www.weather.go.kr/', source: '예시' },
    { title: '[예시] 동네 상권 살리기 지역 화폐 사용처 늘어', url: 'https://www.korea.kr/', source: '예시' },
  ],
  weather: { city: '서울', temp: 3, sky: 'sun', text: '맑음', pm10: 18, pm10Grade: '좋음' },
  stocks: { date: '12월 18일', items: [{ name: '[예시] 코스피', price: 2800.12, rate: 0.52 }, { name: '[예시] 코스닥', price: 861.4, rate: -0.31 }] },
  ads: [{ title: '[예시] 동네 빵집 새로 열었어요', url: '#/stores' }],
  shows: { count: 142, items: [{ title: '[예시] 연말 송년 음악회', place: '세종문화회관', url: '#/events' }, { title: '[예시] 가족 뮤지컬', place: '예술의전당', url: '#/events' }] },
});
