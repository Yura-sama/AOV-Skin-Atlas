"use strict";

// Mark the displayed asset by its original media type, including its fallback image.
function displayAnimatedMedia(target, kind) {
  target.dataset.animatedMedia = kind;
  target.draggable = false;
  let touch, suppressClick = false;
  const clear = () => { touch = null; };
  target.addEventListener("pointerdown", event => {
    suppressClick = false;
    touch = event.isPrimary && event.pointerType !== "mouse"
      ? {id:event.pointerId, time:event.timeStamp, x:event.clientX, y:event.clientY} : null;
  });
  target.addEventListener("pointermove", event => {
    if (touch && touch.id === event.pointerId && Math.hypot(event.clientX-touch.x, event.clientY-touch.y) > 10) clear();
  });
  target.addEventListener("pointerup", event => {
    if (touch && touch.id === event.pointerId && event.timeStamp-touch.time >= 450) suppressClick = true;
    clear();
  });
  target.addEventListener("pointercancel", clear);
  target.addEventListener("contextmenu", event => {
    event.preventDefault();
    suppressClick = true;
  });
  target.addEventListener("dragstart", event => event.preventDefault());
  target.addEventListener("click", event => {
    if (kind === "tag" || (suppressClick && event.detail !== 0)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
    suppressClick = false;
  }, true);
}
for (const surface of document.querySelectorAll("[data-animated-media]")) {
  displayAnimatedMedia(surface, surface.dataset.animatedMedia);
}
