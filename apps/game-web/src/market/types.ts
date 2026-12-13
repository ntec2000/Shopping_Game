/** v10 서버 응답 모양 (Market.php·Community.php) */
export interface Seller { name: string; ceo: string | null; bizNo: string | null; address: string | null; contact: string | null; closedDays: string | null; parking: string | null; mapUrl: string | null; area: string | null }
export interface PopupAd { id: number; storeId: string; storeName: string; title: string; body: string | null; label: '광고' }
export interface Prize { id: number; title: string; terms: string | null; valueWon: number; qty: number; left: number | null; entries: number | null; mode: 'FIRST_COME' | 'RAFFLE'; status: string; validUntil: string; mine: boolean; code: string | null }
export interface Sale { id: number; storeId: string | null; storeName: string | null; title: string; normalPrice: number; salePrice: number; pct: number; startsAt: string; endsAt: string }
export interface Reviews { keywords: Record<string, number>; canWrite: boolean; list: { id: number; name: string; keywords: string[]; body: string | null; reply: string | null; mine: boolean; at: string }[]; badge: boolean }
export interface StoreExtras { seller: Seller | null; notParty: string; favorite: boolean; prizes: Prize[]; timesales: Sale[]; reviews: Reviews }
export interface MyPrize { prizeId: number; title: string; storeId: string; storeName: string | null; code: string | null; status: 'READY' | 'USED' | 'WAITING' | 'LOST'; validUntil: string; terms: string | null }
export interface Favorites { stores: string[]; alerts: { kind: string; ref: string; text: string }[] }
export interface Season { title: string; emoji?: string; from: string; to: string; tone?: string; href?: string; body?: string }
export interface Level { level: number; name: string; score: number; next: number | null; rule?: string }
export interface Company { appName: string; company: Partial<Record<'name' | 'ceo' | 'address' | 'phone' | 'email' | 'bizNo' | 'mailOrderNo' | 'terms' | 'privacy', string>>; notParty: string }
