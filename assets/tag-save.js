"use strict";

const AtlasTagSave = (() => {
  const dialog = document.getElementById("tagViewer");
  const heading = document.getElementById("tagTitle");
  const preview = document.getElementById("tagPreview");
  const original = document.getElementById("tagOriginal");
  const save = document.getElementById("saveTag");
  const message = document.getElementById("tagMessage");
  let request, downloadURL;

  function release() {
    request?.abort();
    request = null;
    if (downloadURL) URL.revokeObjectURL(downloadURL);
    downloadURL = null;
    preview.hidden = true;
    preview.removeAttribute("src");
    original.removeAttribute("href");
    save.removeAttribute("href");
    save.hidden = true;
  }

  async function showPreview(url, task) {
    preview.src = url;
    await preview.decode();
    if (!task.signal.aborted && dialog.open) preview.hidden = false;
  }

  async function open(target, sourceURL) {
    if (dialog.open) return;
    release();
    const source = target.currentSrc || target.src;
    const file = new URL(sourceURL || source, document.baseURI).pathname.split("/").pop();
    const task = new AbortController();
    request = task;
    heading.textContent = "Nhãn trang phục";
    save.textContent = "Lưu nhãn gốc";
    original.textContent = "Mở tệp nhãn";
    preview.alt = target.alt;
    original.href = source;
    original.hidden = false;
    message.textContent = "Đang mở nhãn…";
    dialog.showModal();
    try {
      // A cross-origin image can display even when its download fetch is denied.
      const shown = showPreview(source, task).catch(() => {});
      const response = await fetch(source, {signal:task.signal, referrerPolicy:"no-referrer"});
      if (!response.ok) throw new Error("Tag response " + response.status);
      const blob = await response.blob();
      if (task.signal.aborted) return;
      downloadURL = URL.createObjectURL(blob);
      await shown;
      if (task.signal.aborted || !dialog.open) return;
      save.href = downloadURL;
      save.download = decodeURIComponent(file || "label");
      save.hidden = false;
      message.textContent = preview.hidden ? save.download
        : save.download + " · " + preview.naturalWidth + " × " + preview.naturalHeight;
    } catch (error) {
      if (!task.signal.aborted) message.textContent = "Mở tệp nhãn để lưu trực tiếp từ nguồn.";
    }
  }

  function attach(target, sourceURL) {
    target.tabIndex = 0;
    target.setAttribute("aria-haspopup", "dialog");
    target.title = "Lưu nhãn gốc";
    let timer, x, y;
    function cancel() { clearTimeout(timer); }
    function show(event) {
      event.preventDefault();
      event.stopPropagation();
      cancel();
      open(target, sourceURL);
    }
    target.addEventListener("contextmenu", show);
    target.addEventListener("pointerdown", event => {
      cancel();
      if (!event.isPrimary || event.pointerType !== "touch") return;
      x = event.clientX; y = event.clientY;
      timer = setTimeout(() => { if (target.isConnected) open(target, sourceURL); }, 550);
    });
    target.addEventListener("pointermove", event => {
      if (Math.hypot(event.clientX - x, event.clientY - y) > 10) cancel();
    });
    for (const event of ["pointerup", "pointercancel", "pointerleave"]) target.addEventListener(event, cancel);
    target.addEventListener("click", show);
    target.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") show(event);
    });
  }

  document.getElementById("closeTag").onclick = () => dialog.close();
  dialog.addEventListener("close", () => { if (!dialog.open) release(); });
  return {attach};
})();
