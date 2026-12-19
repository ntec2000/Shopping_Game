import { HttpApi } from './http.ts';
import type { Api } from './types.ts';

/**
 * mock(기기 안 가짜 서버)은 처음 부를 때 불러온다 → 첫 화면 파일에 mock 코드·예시 자료가 들어가지 않음.
 * Api 의 함수는 모두 Promise 를 돌려주므로, 불러오기를 기다린 뒤 같은 함수를 부르면 된다.
 */
function lazyMock(): Api {
  let inst: Promise<Api> | null = null;
  const get = () => (inst ??= import('./mock.ts').then((m) => new m.MockApi()));
  return new Proxy({ mode: 'mock' } as Api, {
    get(target, key) {
      if (key === 'mode') return target.mode;
      if (typeof key !== 'string' || key === 'then') return undefined;
      return (...args: unknown[]) => get().then((a) => (a[key as keyof Api] as (...x: unknown[]) => unknown)(...args));
    },
  });
}

const mode = import.meta.env.VITE_API_MODE ?? 'mock';
export const api: Api = mode === 'http' ? new HttpApi(import.meta.env.VITE_API_BASE) : lazyMock();
export * from './types.ts';
