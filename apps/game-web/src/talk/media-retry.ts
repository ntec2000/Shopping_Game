/** 실패 후 다시 누를 수 있고, 같은 사진의 중복 요청은 합친다. */
export function mediaRetry(load: () => Promise<void>, failed: () => void): () => void {
  let pending = false;
  return () => {
    if (pending) return;
    pending = true;
    void load().catch(failed).finally(() => { pending = false; });
  };
}
