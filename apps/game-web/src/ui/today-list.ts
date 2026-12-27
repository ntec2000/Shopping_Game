/** 오늘의 포인트를 받을 수 있는 것의 이름과 주소. 카지노 모양 게임과 화투는 적립하지 않으므로 넣지 않는다 */
export async function todayItems(): Promise<{ id: string; name: string; href: string }[]> {
  const [{ ACTS }, { ARCADE }, { ALL, pays }] = await Promise.all([import('../talk/earn-data.ts'), import('../pages/arcade.ts'), import('../pages/lounge.ts')]);
  return [...Object.entries(ACTS).map(([id, [name, href]]) => ({ id, name, href })),
    ...ARCADE.map((g) => ({ id: `game:${g.id}`, name: g.name, href: `#/arcade/${g.id}` })),
    ...ALL.filter(pays).map((g) => ({ id: `game:${g.id}`, name: g.name, href: `#/g/${g.id}` }))];
}
