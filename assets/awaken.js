"use strict";

const AtlasAwaken = (() => {
  const data = window.ATLAS_AWAKEN || {};
  const entries = new Map();
  const children = new Map();
  let generation = 0;
  const cdn = "https://dl.ops.kgtw.garenanow.com/CHT/HeroTrainingLoadingNew_B36/";
  const tags = "https://dl.ops.kgvn.garenanow.com/hok/SkinLabel/";
  for (const group of Object.values(data))
    for (const step of group.chain)
      if (step.skinId !== group.skinId) children.set(step.skinId, group.skinId);

  const el = id => document.getElementById(id);
  function node(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  function clear() {
    generation++;
    entries.clear();
  }

  function preferences() {
    for (const entry of entries.values()) {
      for (const id of entry.details.querySelectorAll(".awake-code"))
        id.hidden = !el("ids").checked;
      for (const tag of entry.details.querySelectorAll(".awake-tag-box"))
        tag.hidden = !el("tags").checked;
    }
  }

  function makeStage(entry, stage) {
    const { group, catalog, loader } = entry;
    const level = stage.displayLevel;
    const file = stage.splash;
    const card = node("article", "awake-card");
    const photo = node("div", "photo awake-photo");
    const placeholder = node("span", "placeholder", file ? "Đang tải…" : "Chưa rõ ảnh bậc này");
    photo.append(placeholder);
    const meta = node("div", "meta");
    meta.append(node("strong", "skinname", "Lv" + level));
    const code = node("small", "awake-code", stage.skinId ? "Skin " + stage.skinId : "Chưa rõ Skin ID");
    meta.append(code);
    if (file) meta.append(node("small", "awake-file", file +
      (stage.shared ? " (ảnh chung)" : "")));

    const tagBox = node("div", "awake-tag-box");
    tagBox.title = stage.tag;
    const tagStatus = node("span", "awake-tag-fallback", "Lv" + level);
    tagBox.append(tagStatus);
    photo.append(tagBox);
    const retry = node("button", "", "Tải lại");
    retry.hidden = true;
    meta.append(retry);
    card.append(photo, meta);
    entry.details.append(card);
    let imageOK = false, tagOK = false, busy = false;
    function load() {
      if (busy || (imageOK && tagOK)) return;
      busy = true;
      retry.hidden = true;
      const stamp = generation;
      loader.enqueue(async () => {
        try {
          if (!imageOK && file) {
            const result = await loader.firstAvailable("wake-art:" + file, [cdn + file]);
            if (stamp !== generation) return;
            if (result) {
              imageOK = true;
              result.img.className = "main";
              result.img.alt = file;
              result.img.tabIndex = 0;
              result.img.onclick = () => view({url: result.url});
              result.img.onkeydown = e => { if (e.key === "Enter") view({url: result.url}); };
              placeholder.hidden = true;
              photo.prepend(result.img);
            } else placeholder.textContent = "Ảnh lỗi / chưa có";
          }
          if (!tagOK) {
            const result = await loader.firstAvailable("wake-tag:" + stage.tag, [tags + stage.tag]);
            if (stamp !== generation) return;
            if (result) {
              tagOK = true;
              result.img.className = "awake-tag-image";
              result.img.alt = "Lv" + level;
              tagBox.prepend(result.img);
              tagStatus.hidden = true;
            } else tagStatus.textContent = "Lv" + level;
          }
          if (stamp === generation) retry.hidden = !((file && !imageOK) || !tagOK);
        } finally { busy = false; }
      });
    }
    retry.onclick = load;
    load();
  }

  function attach(record, catalog, loader) {
    const group = data[record.id];
    if (!group) return;
    const details = node("details", "awake-inline");
    const summary = node("summary", "", "Awaken · " + group.stages.length + " mốc");
    details.append(summary);
    const entry = { group, details, catalog, loader, loaded: false, generation };
    entries.set(record.id, entry);
    record.card.append(details);
    details.addEventListener("toggle", () => {
      if (!details.open || entry.loaded || entry.generation !== generation) return;
      entry.loaded = true;
      details.append(node("small", "awake-kind", group.kind === "legacy" ? "Dùng chung Skin ID" : "Skin ID theo bậc"));
      if (group.chain.length) {
        const chain = node("div", "awake-chain");
        for (const step of group.chain)
          chain.append(node("span", "awake-step awake-code", "Lv" + step.level + ": " + step.skinId));
        details.append(chain);
      }
      for (const stage of group.stages) makeStage(entry, stage);
      preferences();
    });
  }

  return {
    clear, preferences, attach,
    isParent: id => !!data[id],
    parentOf: id => children.get(id),
    open: id => { const entry = entries.get(id); if (entry) entry.details.open = true; }
  };
})();
