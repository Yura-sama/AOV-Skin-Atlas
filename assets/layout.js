"use strict";

// Keep DOM order; use short grid tracks so tall cards do not stretch their neighbours.
const AtlasLayout = (() => {
  const grid = document.getElementById("skins");
  if (typeof ResizeObserver !== "function" || typeof MutationObserver !== "function")
    return { refresh() {} };
  const tracked = new Set();
  let frame = 0;
  function refresh() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const visible = Array.from(grid.children).filter(card => !card.hidden);
      for (const card of visible) {
        const span = Math.max(1, Math.ceil((card.getBoundingClientRect().height + 12) / 8));
        const value = "span " + span;
        if (card.style.gridRowEnd !== value) card.style.gridRowEnd = value;
      }
    });
  }
  const resize = new ResizeObserver(refresh);
  function sync() {
    const next = new Set(grid.children);
    for (const card of tracked) if (!next.has(card)) { resize.unobserve(card); tracked.delete(card); }
    for (const card of next) if (!tracked.has(card)) { tracked.add(card); resize.observe(card); }
    refresh();
  }
  const mutation = new MutationObserver(records => {
    if (records.some(record => record.type === "childList" && record.target === grid)) sync();
    else if (records.some(record => record.type === "attributes" && record.target.parentElement === grid)) refresh();
  });
  mutation.observe(grid, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
  grid.classList.add("compact-grid");
  sync();
  return { refresh };
})();
