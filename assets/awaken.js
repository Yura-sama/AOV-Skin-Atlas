"use strict";

const AtlasAwaken = (() => {
  const data = window.ATLAS_AWAKEN || {};
  const files = new Map();
  const cards = [];
  let generation = 0;
  let queue = null;
  const el = id => document.getElementById(id);
  const node = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const tagBase = "https://dl.ops.kgvn.garenanow.com/hok/SkinLabel/";
  const expected = new Set(Object.values(data).flatMap(group =>
    group.stages.map(stage => stage.art)));
  const png = file => file.type === "image/png" || /\.png$/i.test(file.name);
  function clear() {
    generation++;
    cards.length = 0;
    el("awakenGroups").replaceChildren();
    el("awakenPanel").hidden = true;
  }
  function preferences() {
    for (const card of cards) {
      card.code.hidden = !el("ids").checked;
      card.tagBox.hidden = !el("tags").checked;
    }
    for (const grid of el("awakenGroups").querySelectorAll(".skin-grid"))
      grid.classList.toggle("one", el("one").checked);
  }
  function displayArt(card) {
    const url = files.get(card.stage.art);
    if (card.image) card.image.remove();
    card.image = null;
    card.placeholder.hidden = false;
    if (!url) {
      card.placeholder.textContent = "Chưa có splash";
      return;
    }
    const image = new Image();
    image.className = "main";
    image.alt = card.stage.art;
    image.tabIndex = 0;
    const open = () => {
      el("large").src = url;
      el("original").href = url;
      el("copy").hidden = true;
      if (!el("viewer").open) el("viewer").showModal();
    };
    image.onload = () => {
      if (card.image !== image) return;
      card.placeholder.hidden = true;
    };
    image.onerror = () => {
      if (card.image !== image) return;
      card.placeholder.textContent = "PNG lỗi";
    };
    image.onclick = open;
    image.onkeydown = e => { if (e.key === "Enter") open(); };
    card.image = image;
    card.photo.append(image);
    image.src = url;
  }
  function loadTag(card) {
    if (card.loading) return;
    const stamp = generation;
    card.loading = true;
    card.tagStatus.textContent = "Đang tải tag…";
    card.retry.hidden = true;
    queue.enqueue(async () => {
      try {
        const result = await queue.firstAvailable("awake-tag:" + card.stage.tag,
          [tagBase + card.stage.tag]);
        if (stamp !== generation) return;
        if (!result) {
          card.tagStatus.textContent = "Tag lỗi tải";
          card.retry.hidden = false;
          return;
        }
        const image = result.img;
        image.alt = card.stage.tag;
        image.className = "awake-tag-image";
        card.tagBox.prepend(image);
        card.tagStatus.textContent = "";
      } finally {
        card.loading = false;
      }
    });
  }
  function makeStage(group, stage, grid) {
    const card = node("article", "card awake-card");
    const photo = node("div", "photo awake-photo");
    const placeholder = node("span", "placeholder", "Chưa có splash");
    photo.append(placeholder);
    const meta = node("div", "meta");
    const title = node("strong", "skinname", "Nâng cấp " + stage.level);
    const code = node("small", "awake-code", "Skin gốc " + group.skinId +
      " · Wake ID " + stage.conditionId);
    const filename = node("small", "awake-file", stage.art);
    const tagBox = node("div", "awake-tag-box");
    const tagName = node("small", "tagtext", stage.tag +
      (stage.secondaryTag ? " / " + stage.secondaryTag : ""));
    const tagStatus = node("small", "tagtext", "");
    const retry = node("button", "", "Tải lại tag");
    retry.hidden = true;
    tagBox.append(tagName, tagStatus, retry);
    meta.append(title, code, filename, tagBox);
    card.append(photo, meta);
    grid.append(card);
    const r = { stage, photo, placeholder, code, tagBox, tagStatus, retry };
    cards.push(r);
    retry.onclick = () => loadTag(r);
    displayArt(r);
    loadTag(r);
  }
  function show(heroId, catalog, loader) {
    const groups = Object.values(data).filter(group => group.heroId === heroId);
    if (!groups.length) return;
    queue = loader;
    el("awakenPanel").hidden = false;
    for (const group of groups) {
      const name = catalog[heroId]?.skins.find(s => s[0] === group.skinId)?.[1];
      const details = node("details", "awake-group");
      details.open = true;
      details.append(node("summary", "", (name || "Skin") + " · " + group.skinId));
      if (group.chain.length) {
        const chain = node("div", "awake-chain");
        chain.append(node("small", "", "Chuỗi Skin ID (AwakenCondition)"));
        for (const step of group.chain)
          chain.append(node("span", "awake-step", "Lv" + step.level + ": " + step.skinId));
        chain.append(node("small", "", "Chuỗi ID và các mốc mở khóa bên dưới là hai bảng khác nhau."));
        details.append(chain);
      }
      const grid = node("div", "skin-grid awake-grid");
      details.append(grid);
      el("awakenGroups").append(details);
      for (const stage of group.stages) makeStage(group, stage, grid);
    }
    preferences();
  }
  function init() {
    el("awakePick").onclick = () => el("awakeFiles").click();
    el("awakeFiles").onchange = () => {
      let count = 0;
      for (const file of el("awakeFiles").files) {
        if (!expected.has(file.name) || !png(file) || file.size > 32 * 1024 * 1024) continue;
        const old = files.get(file.name);
        if (old) URL.revokeObjectURL(old);
        files.set(file.name, URL.createObjectURL(file));
        count++;
      }
      for (const card of cards) displayArt(card);
      el("awakeFiles").value = "";
      flash(count ? "Đã thêm " + count + " ảnh" : "Không có PNG trùng tên trong data");
    };
  }
  return { clear, show, preferences, init };
})();
