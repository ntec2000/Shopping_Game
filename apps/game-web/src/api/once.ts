/** 동시에 불러도 한 번만 하고 모두 같은 결과를 기다린다. 성공(true)하면 다시 하지 않고, 실패하면 다음에 다시 한다 */
export function onceOk(run: () => Promise<boolean>): () => Promise<void> {
  let p: Promise<void> | null = null;
  return () => p ??= run().then((ok) => { if (!ok) p = null; }, (e) => { p = null; throw e; });
}
