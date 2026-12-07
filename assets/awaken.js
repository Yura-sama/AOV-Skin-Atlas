"use strict";

const AtlasAwaken = (() => {
  const data = window.ATLAS_AWAKEN || {};
  const cardOwners = {"11633": "11604", "15033": "15004"};
  const groupsByCard = new Map();
  const entries = new Map();
  const children = new Map();
  const mobile = matchMedia("(max-width: 759px)");
  let generation = 0;
  const cdn = "https://dl.ops.kgtw.garenanow.com/CHT/HeroTrainingLoadingNew_B36/";
  const tags = "https://dl.ops.kgvn.garenanow.com/hok/SkinLabel/";
  for (const group of Object.values(data)) {
    const owner = cardOwners[group.skinId] || group.skinId;
    groupsByCard.set(owner, group);
    for (const step of group.chain) {
      if (step.skinId !== owner) children.set(step.skinId, owner);
    }
  }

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

  function placePanels() {
    const grid = el("skins");
    const cards = [...grid.children].filter(card => card.classList.contains("card") && !card.hidden);
    const columns = grid.classList.contains("one") ? 1 : 2;
    const tails = new Map();
    for (const {card, details, panel} of entries.values()) {
      if (!details.open || !mobile.matches) {
        if (panel.parentNode !== details) details.append(panel);
        continue;
      }
      const index = cards.indexOf(card);
      if (index < 0) continue;
      const last = cards[Math.min(cards.length, index - index % columns + columns) - 1];
      const anchor = tails.get(last) || last;
      if (anchor.nextElementSibling !== panel) anchor.after(panel);
      tails.set(last, panel);
    }
  }
  mobile.addEventListener("change", placePanels);

  function preferences() {
    if (!entries.size) return;
    placePanels();
    for (const entry of entries.values()) {
      for (const id of entry.panel.querySelectorAll(".awake-code"))
        id.hidden = !el("ids").checked;
      for (const tag of entry.panel.querySelectorAll(".awake-tag-box"))
        tag.hidden = !el("tags").checked;
      if (el("tags").checked)
        for (const row of entry.rows) if (row.tag === "idle") row.load("tag");
    }
  }

  function makeStage(entry, stage) {
    const { loader } = entry;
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
    card.append(photo, meta);
    entry.stages.append(card);
    const row = {
      image: file ? "idle" : "unavailable",
      tag: stage.tag ? "idle" : "unavailable",
      load
    };
    entry.rows.push(row);
    function load(kind) {
      if (!["idle", "error"].includes(row[kind])) return;
      row[kind] = "pending";
      const image = kind === "image";
      const url = image ? cdn + file : tags + stage.tag;
      const key = image ? "wake-art:" + file : "wake-tag:" + stage.tag;
      if (image) placeholder.textContent = "Đang tải…";
      const stamp = generation;
      loader.enqueue(async () => {
        const result = await loader.firstAvailable(key, [url]);
        if (stamp !== generation) return;
        row[kind] = result ? "ok" : "error";
        if (result && image) {
          result.img.className = "main";
          result.img.alt = file;
          result.img.tabIndex = 0;
          result.img.onclick = () => view({url: result.url});
          result.img.onkeydown = event => { if (event.key === "Enter") view({url: result.url}); };
          placeholder.hidden = true;
          photo.prepend(result.img);
        } else if (result) {
          result.img.className = "awake-tag-image";
          result.img.alt = "Nhãn Lv" + level;
          AtlasTagSave.attach(result.img, result.url);
          tagBox.prepend(result.img);
          tagStatus.hidden = true;
        } else if (image) {
          placeholder.textContent = "Chưa tải được ảnh";
        }
        report();
      });
    }
    if (file) load("image");
    if (stage.tag) load("tag");
  }

  function failedRows() {
    return [...entries.values()]
      .flatMap(entry => entry.rows).filter(row =>
        row.image === "error" || (el("tags").checked && row.tag === "error"));
  }

  function retryFailed() {
    for (const row of failedRows()) {
      if (row.image === "error") row.load("image");
      if (el("tags").checked && row.tag === "error") row.load("tag");
    }
  }

  function attach(record, createCard, loader) {
    const group = groupsByCard.get(record.id);
    if (!group) return;
    const details = node("details", "awake-inline");
    const summary = node("summary", "", "Awaken · " + group.stages.length + " mốc");
    const panel = node("section", "awake-panel");
    panel.setAttribute("aria-label", summary.textContent + " · Skin " + record.id);
    panel.id = "awaken-" + record.id;
    summary.setAttribute("aria-controls", panel.id);
    const stages = node("div", "awake-stages");
    details.append(summary, panel);
    const entry = {card: record.card, details, panel, stages, loader, rows: [], generation};
    entries.set(record.id, entry);
    record.card.append(details);
    if (group.skinId !== record.id) {
      // Keep level one's own artwork, tag and lookup record inside the owning card.
      const first = createCard(group.skinId, undefined, panel);
      first.meta.prepend(node("strong", "awake-level", "Lv1"));
    }
    details.addEventListener("toggle", () => {
      if (entry.generation !== generation) return;
      preferences();
      report();
      if (!details.open && mobile.matches) {
        summary.focus({preventScroll:true});
        const box = record.card.getBoundingClientRect();
        if (box.top < document.querySelector("header").getBoundingClientRect().bottom || box.bottom > innerHeight)
          record.card.scrollIntoView({block:"center", behavior:"instant"});
      }
    });
    panel.append(node("small", "awake-kind", group.kind === "legacy" ? "Dùng chung Skin ID" : "Skin ID theo bậc"));
    if (group.chain.length) {
      const chain = node("div", "awake-chain");
      for (const step of group.chain)
        chain.append(node("span", "awake-step awake-code", "Lv" + step.level + ": " + step.skinId));
      panel.append(chain);
    }
    panel.append(stages);
    for (const stage of group.stages) makeStage(entry, stage);
    const close = node("button", "awake-collapse", "Thu gọn");
    close.type = "button";
    close.setAttribute("aria-label", "Thu gọn Awaken " + record.id);
    close.onclick = () => { details.open = false; };
    panel.append(close);
  }

  return {
    clear, preferences, attach, retryFailed,
    canRetry: () => failedRows().length > 0,
    isParent: id => groupsByCard.has(id),
    parentOf: id => children.get(id),
    open: id => { const entry = entries.get(id); if (entry) entry.details.open = true; }
  };
})();
