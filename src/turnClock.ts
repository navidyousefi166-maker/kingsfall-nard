// The label changes once per second. Anchor each tick to the original
// deadline so slow frames never add time, and resync on foregrounding.
export function watchTurnClock(deadline: number, tick: (now: number) => void) {
  let timer = 0;
  function refresh() {
    window.clearTimeout(timer);
    if (document.hidden) return;
    const now = Date.now();
    tick(now);
    const left = deadline - now;
    if (left > 0) timer = window.setTimeout(refresh, ((left - 1) % 1000) + 1);
  }
  document.addEventListener("visibilitychange", refresh);
  refresh();
  return () => {
    window.clearTimeout(timer);
    document.removeEventListener("visibilitychange", refresh);
  };
}
