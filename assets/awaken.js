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
    const step = group.chain.find(x => x.label + ".png" === stage.secondaryTag);
    const skin = step && catalog[group.heroId]?.skins.find(x => x[0] === step.skinId);
    const file = group.kind === "legacy" ? stage.splash :
      step ? (skin?.[2] || step.skinId + ".jpg") : null;
    const card = node("article", "awake-card");
    const photo = node("div", "photo awake-photo");
    const placeholder = node("span", "placeholder", file ? "Đang tải…" : "Chưa rõ ảnh bậc này");
    photo.append(placeholder);
    const meta = node("div", "meta");
    meta.append(node("strong", "skinname", "Lv" + level));
    const code = node("small", "awake-code", group.kind === "legacy" ?
      "Skin " + group.skinId + " · Wake " + stage.conditionId :
      (step ? "Skin " + step.skinId : "Chưa rõ Skin ID") + " · Wake " + stage.conditionId);
    meta.append(code);
    if (file) meta.append(node("small", "awake-file", file +
      (group.kind === "real" && skin?.[2] && skin[2] !== step.skinId + ".jpg" ? " (ảnh chung)" : "")));
    if (stage.effectRefs?.length) meta.append(node("small", "awake-code", "Ref: " + stage.effectRefs.join(", ")));
    const tagBox = node("div", "awake-tag-box");
    const tagName = node("small", "tagtext", stage.tag);
    const tagStatus = node("small", "tagtext", "");
    tagBox.append(tagName, tagStatus);
    const retry = node("button", "", "Tải lại");
    retry.hidden = true;
    meta.append(tagBox, retry);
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
              result.img.alt = stage.tag;
              tagBox.prepend(result.img);
              tagStatus.textContent = "";
            } else tagStatus.textContent = "Tag lỗi tải";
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
      details.append(node("small", "awake-kind", group.kind === "legacy" ? "ID gốc + resource ref" : "Chuỗi Skin ID"));
      if (group.chain.length) {
        const chain = node("div", "awake-chain");
        for (const step of group.chain)
          chain.append(node("span", "awake-step awake-code", "Lv" + step.level + ": " + step.skinId));
        details.append(chain);
      }
      for (const stage of group.stages) makeStage(entry, stage);
      if (group.actor?.prefab) {
        const evidence = node("details", "awake-evidence");
        evidence.append(node("summary", "", "ActorInfo"));
        evidence.append(node("small", "awake-code", group.actor.prefab));
        for (const slot of group.actor.savedSlots || [])
          evidence.append(node("small", "awake-code", slot.skinId + ": " + slot.lod + (slot.inChain ? "" : " (ngoài chuỗi)")));
        details.append(evidence);
      }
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
