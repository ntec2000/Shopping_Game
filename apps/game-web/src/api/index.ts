import { HttpApi } from './http.ts';
import { MockApi } from './mock.ts';
import type { Api } from './types.ts';

const mode = import.meta.env.VITE_API_MODE ?? 'mock';
export const api: Api = mode === 'http' ? new HttpApi(import.meta.env.VITE_API_BASE) : new MockApi();
export * from './types.ts';
