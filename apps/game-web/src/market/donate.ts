/** 기부의 규칙. 서버도 같은 값으로 다시 확인한다 */
export interface Project { id: string; title: string; by: string; why: string; goal: number; raised: number; until: number; cheers: number; cheered: boolean; mine: number; proof?: string | null }
export interface Donations { projects: Project[]; total: number }
export const GIVE = { min: 100, max: 3000, step: 100 } as const;
export const donateWrong = (n: number, points: number) => !Number.isInteger(n) || n < GIVE.min || n > GIVE.max || n % GIVE.step ? '한 번에 100P부터 3,000P까지, 100P씩 보탤 수 있어요.' : n > points ? '가진 포인트보다 많아요.' : '';
/** 다 모이기 전에는 100%로 보이지 않는다 */
export const percent = (p: Pick<Project, 'goal' | 'raised'>) => p.goal > 0 ? Math.max(0, Math.min(100, Math.floor(p.raised / p.goal * 100))) : 0;
