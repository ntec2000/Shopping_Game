/** 카메라·마이크 허락을 묻는 사이 창을 닫거나 더 새 요청이 오면, 늦게 받은 스트림을 바로 꺼서 켜진 채 남지 않게 한다 */
export function mediaGate() {
  let gen = 0;
  return {
    /** 기다리는 요청을 모두 무효로 한다(창 닫기·나가기) */
    cancel: () => { gen++; },
    /** 가장 새 요청만 스트림을 받는다. 늦은 것은 끄고 null. 무효가 된 요청의 실패는 조용히 null */
    async open(get: () => Promise<MediaStream>): Promise<MediaStream | null> {
      const my = ++gen; let s: MediaStream;
      try { s = await get(); } catch (e) { if (my !== gen) return null; throw e; }
      if (my !== gen) { s.getTracks().forEach((t) => t.stop()); return null; }
      return s;
    },
  };
}
