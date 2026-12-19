/** 선택 목록에 없는 옛 지역 값은 전체 지역으로 표시한다. */
export function savedArea(value: string | null, areas: readonly string[]): string {
  return value && areas.includes(value) ? value : '';
}

/** 지역과 검색어를 함께 적용한다. */
export function matchStore(store: { name: string; type?: string; address?: string }, area: string, query: string): boolean {
  const text = [store.name, store.type, store.address].filter(Boolean).join(' ').toLocaleLowerCase();
  const fullNames: Record<string, string[]> = {
    경기: ['경기도'], 강원: ['강원도', '강원특별자치도'], 충북: ['충청북도'], 충남: ['충청남도'],
    전북: ['전라북도', '전북특별자치도'], 전남: ['전라남도'], 경북: ['경상북도'], 경남: ['경상남도'],
  };
  const address = (store.address ?? '').trimStart();
  const matchesArea = !area || [area, ...(fullNames[area] ?? [])].some((name) => address.startsWith(name));
  return matchesArea && text.includes(query.trim().toLocaleLowerCase());
}
