"use strict";

// An open hero owns its animation bytes. Visibility only controls animation clocks.
const AtlasHeroMedia = (() => {
  let controller = new AbortController();
  const pending = new Map(), objectURLs = new Set();
  const posters = new Map();
  function file(path, keepPoster = false) {
    const url = new URL(path, document.baseURI).href;
    if (posters.has(url)) return Promise.resolve(posters.get(url));
    if (pending.has(url)) return pending.get(url);
    const {signal} = controller;
    const request = fetch(url, {signal, cache:"no-store"}).then(async response => {
      if (!response.ok) throw Error("Không tải được " + url);
      const blob = await response.blob();
      signal.throwIfAborted();
      const local = URL.createObjectURL(blob);
      if (keepPoster) posters.set(url, local);
      else objectURLs.add(local);
      return local;
    });
    pending.set(url, request);
    request.catch(() => { if (pending.get(url) === request) pending.delete(url); });
    return request;
  }
  function clear(discardPosters = false) {
    controller.abort();
    controller = new AbortController();
    pending.clear();
    for (const url of objectURLs) URL.revokeObjectURL(url);
    objectURLs.clear();
    if (discardPosters) {
      for (const url of posters.values()) URL.revokeObjectURL(url);
      posters.clear();
    }
  }
  function forget(path) {
    const key = new URL(path, document.baseURI).href;
    pending.delete(key);
    if (posters.has(key)) {
      objectURLs.add(posters.get(key));
      posters.delete(key);
    }
    // Other layers may still display this blob. clear() revokes it when the hero closes.
  }
  return {file, forget, clear};
})();

const AtlasCardMotion = (() => {
  const assetRoot = new URL("../chuyen-dong/", document.currentScript.src);
  const sources = new Map(Object.entries({"10620":{"poster":"t/1f03d098c728b361769c7be2.png"},"10812":{"poster":"t/a1ff1fe7f1609dc9834ad7f0.png"},"11107":{"poster":"t/9f524278e8864fe61bf33b19.png"},"11108":{"poster":"t/da9285e634c2d6733fd3c4b1.png"},"11215":{"poster":"t/47ffc84ab504580cb6435f81.png"},"11620":{"poster":"t/d34717f7178a1c1ed7db1b41.png"},"11604":{"poster":"t/ff695f8b1709084b2fb7d58a.png"},"13015":{"poster":"t/fd1154d7b7e804d0a680ae18.png"},"13006":{"poster":"t/6178dc8e317be809d2e65f2f.png"},"13116":{"poster":"t/989b5b8a6551bc29597de4f5.png"},"13118":{"poster":"t/d036dc20ded0884639048c7d.png"},"13108":{"poster":"t/d3ca379d78fe14210a1a8c83.png"},"13311":{"poster":"t/e35e6c828a9a39e40c6c0029.png"},"13314":{"poster":"t/6c4980869ff25aff1104752f.png"},"13613":{"poster":"t/d4c8faa70e33482a0b4ba5c5.png"},"14107":{"poster":"t/3770c495fbe0d36812fbaa97.png"},"14214":{"poster":"t/8a8282673154f5f20177d517.png"},"15013":{"poster":"t/f364c5018d8753a80e809fad.png"},"15015":{"poster":"t/5cfca0c0cd7f31cc0dc1848f.png"},"15016":{"poster":"t/d90667cf6b27f4309fa4cda2.png"},"15004":{"poster":"t/bc71c8a981e24c80eac8ed73.png"},"15412":{"poster":"t/8f52f56d014ca2753fb1f9b3.png"},"16705":{"poster":"t/7f237b49c8b4ccc8e7bdb2ce.png"},"16707":{"poster":"t/43a5f8d34d410d5fc36844ae.png"},"17108":{"poster":"t/e0dbe2387f8973564bbf3379.png"},"17408":{"poster":"t/253e69dd57c26ca323958963.png"},"18704":{"poster":"t/90ad403abcdc60f1d0b5e5a0.png"},"19016":{"poster":"t/4a5b02b6d9a30a83ec4559e2.png"},"19006":{"poster":"t/c731ac988492706e20029c87.png"},"19908":{"poster":"t/d8f9aba456836d6c61c67575.png"},"50119":{"poster":"t/306161ac41d3a454a66376b6.png"},"51015":{"poster":"t/a93bf60e0c59615807648a60.png"},"51005":{"poster":"t/ec04e2187520b435e01d3992.png"},"52011":{"poster":"t/2cbd2a82627baccc03eda42e.png"},"52414":{"poster":"t/886b072f2502195076e65c13.png"},"52809":{"poster":"t/a3b34859174dbf42d7e7ac59.png"},"53612":{"poster":"t/2b7016a5317d42b2a76e3a88.png"},"53806":{"poster":"t/f6e276532aefe485d85a4aa2.png"},"54211":{"poster":"t/3a6cb2284b2d86f4b800fcc3.png"},"54309":{"poster":"t/03bf6e0514f8c99b5a00f626.png"},"54307":{"poster":"t/fcefc567a3789e1a8215f32b.png"},"54507":{"poster":"t/466f575bab086f1e451f3c36.png"},"59804":{"poster":"t/83910c20d06721da2d73eabf.png"},"59903":{"poster":"t/55c51d48be1c8ed340c43c90.png"},"12313":{"poster":"maloch-portrait-12313.webp","movie":"maloch-portrait-12313.mp4","ratio":0.6428571428571429},"13215":{"poster":"hayate-portrait-13215.webp","movie":"hayate-portrait-13215.mp4","ratio":0.6342592592592593},"13213":{"poster":"hayate-13213.webp","movie":"hayate-13213.mp4"}}));
  const cards = new Map();
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const url = path => new URL(path, assetRoot).href;
  let nativeAllowed, updatePending = false, frameTicket = 0;

  function canDraw() {
    if (nativeAllowed !== undefined) return nativeAllowed;
    if (navigator.connection?.saveData || (navigator.deviceMemory && navigator.deviceMemory <= 2)) return false;
    const gl = document.createElement("canvas").getContext("webgl2");
    if (!gl) return nativeAllowed = false;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const name = gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
    nativeAllowed = !/swiftshader|llvmpipe|softpipe|software raster/i.test(name);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return nativeAllowed;
  }
  function changed() {
    if (updatePending) return;
    updatePending = true;
    queueMicrotask(update);
  }
  function modal() {
    return Boolean(document.querySelector("dialog[open]"));
  }
  function saveBytes() {
    return navigator.connection?.saveData || /(^|-)2g$/.test(navigator.connection?.effectiveType || "");
  }
  function active(c) {
    return c.visible && !document.hidden && !modal() && !reduced.matches;
  }
  function showPoster(c) {
    if (c.posterLoading || c.image.hasAttribute("src")) return;
    c.posterLoading = true;
    AtlasHeroMedia.file(url(c.source.poster), true).then(src => {
      if (cards.get(c.photo) === c) c.image.src = src;
    }, () => {
      if (cards.get(c.photo) !== c) return;
      c.posterLoading = false;
      c.posterFailed = true;
      c.notify("poster-error");
    });
  }
  function discard(c) {
    const job = c.job;
    if (!job) return;
    c.job = null;
    job.control.abort();
    if (job.video) {
      job.video.pause();
      job.video.removeAttribute("src");
      job.video.load();
    }
    if (job.player) job.player.cleanup();
    if (job.canvas) job.canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
    job.video?.remove();
    job.canvas?.remove();
    if (c.state !== "error") c.state = "idle";
    c.button.dataset.backend = "poster";
  }
  function finish(c, job, backend) {
    if (c.job !== job) return;
    c.state = "ready";
    c.button.dataset.backend = backend;
    job.shown = true;
    c.notify(c.state);
    changed();
  }
  function fail(c, job) {
    if (c.job !== job) return;
    discard(c);
    c.state = "error";
    c.notify(c.state);
    changed();
  }
  function video(c, job) {
    const el = document.createElement("video");
    job.video = el;
    el.muted = true;
    el.playsInline = true;
    el.loop = true;
    el.disablePictureInPicture = true;
    el.disableRemotePlayback = true;
    el.setAttribute("controlslist", "nodownload noremoteplayback");
    el.setAttribute("aria-hidden", "true");
    el.autoplay = false;
    el.preload = "auto";
    el.hidden = true;
    const path = url(c.source.movie || ("clips/" + c.id + ".mp4"));
    el.addEventListener("error", () => {
      if (c.job !== job) return;
      AtlasHeroMedia.forget(path);
      fail(c, job);
    }, {once:true});
    el.addEventListener("loadeddata", () => {
      if (job !== c.job) return;
      if (Number.isFinite(el.duration) && c.clock > 0) el.currentTime = (c.clock / 1000) % el.duration;
      el.hidden = false;
      finish(c, job, "video");
    }, {once:true});
    c.stage.append(el);
    AtlasHeroMedia.file(path).then(src => {
      if (c.job === job) el.src = src;
    }, () => fail(c, job));
  }
  // Fetch every packet on opening the hero, while limiting simultaneous GPU setup.
  const uploads = new Set();
  async function preparePlayer(module, canvas, packet, signal) {
    while (uploads.size >= 2) {
      await Promise.race(uploads);
      signal.throwIfAborted();
    }
    const loading = module.materialPlayer(canvas, packet, signal);
    const finished = loading.then(() => {}, () => {});
    uploads.add(finished);
    try { return await loading; }
    finally { uploads.delete(finished); }
  }
  async function start(c, live) {
    const job = {control:new AbortController(), native:live, shown:false};
    const {signal} = job.control;
    c.job = job;
    c.state = "loading";
    if (!live) { video(c, job); return; }
    try {
      const [module, response] = await Promise.all([
        import(url("player.js")),
        AtlasHeroMedia.file(url(c.id + ".json")).then(src => fetch(src, {signal})),
      ]);
      if (!response.ok) throw Error("portrait source");
      const packet = await response.json();
      signal.throwIfAborted();
      await Promise.all([
        AtlasHeroMedia.file(url(packet.program)).then(src => { packet.program = src; }),
        ...Object.values(packet.textures).map(async tex => {
          tex.src = await AtlasHeroMedia.file(url(tex.src));
        })
      ]);
      signal.throwIfAborted();
      const canvas = document.createElement("canvas");
      job.canvas = canvas;
      canvas.width = canvas.height = 256;
      canvas.setAttribute("aria-hidden", "true");
      job.player = await preparePlayer(module, canvas, packet, signal);
      if (signal.aborted) { job.player.cleanup(); return; }
      canvas.addEventListener("webglcontextlost", () => {
        if (c.job !== job || signal.aborted) return;
        c.needsVideo = true;
        discard(c);
        changed();
      }, {once:true});
      job.player.render(c.clock / 1000);
      job.lastTick = 0;
      c.stage.append(canvas);
      finish(c, job, "webgl2");
    } catch (error) {
      if (signal.aborted) return;
      c.needsVideo = true;
      discard(c);
      changed();
    }
  }
  function setPlaying(c, playing) {
    const job = c.job;
    if (!job?.shown || job.playing === playing) return;
    job.playing = playing;
    if (job.video) {
      if (playing) job.video.play().catch(() => {});
      else job.video.pause();
    }
    if (job.player) job.lastTick = playing ? performance.now() : 0;
  }
  function draw(now) {
    frameTicket = 0;
    for (const c of cards.values()) {
      const job = c.job;
      if (!job?.player || !job.playing) continue;
      if (now - job.lastTick >= 32) {
        c.clock += now - job.lastTick;
        job.lastTick = now;
        try { job.player.render(c.clock / 1000); }
        catch { c.needsVideo = true; discard(c); changed(); }
      }
      if (c.job?.player && !frameTicket) frameTicket = requestAnimationFrame(draw);
    }
  }
  function update() {
    updatePending = false;
    const budget = saveBytes() ? 2 : (innerWidth < 760 ? 3 : 4);
    const eligible = [...cards.values()].filter(c => c.state !== "error" && active(c)).sort((a,b) =>
      b.fraction - a.fraction || Math.abs(a.center - innerHeight / 2) - Math.abs(b.center - innerHeight / 2));
    const playing = new Set(eligible.slice(0,budget));
    for (const c of cards.values()) {
      if (!c.job && c.state !== "error") start(c, !c.source.movie && !c.needsVideo && canDraw());
      setPlaying(c, playing.has(c));
      if (c.job?.player && c.job.playing && !frameTicket) frameTicket = requestAnimationFrame(draw);
    }
  }

  const seen = new IntersectionObserver(entries => {
    for (const item of entries) {
      const c = cards.get(item.target);
      if (c) {
        c.visible = item.isIntersecting && item.intersectionRect.height > 0;
        c.fraction = item.intersectionRatio;
        c.center = item.boundingClientRect.top + item.boundingClientRect.height / 2;
      }
    }
    changed();
  }, {threshold:[0,0.15,0.4,0.75,1]});
  document.addEventListener("visibilitychange", changed);
  reduced.addEventListener("change", changed);
  const dialogs = new MutationObserver(changed);
  // A magnified tag may create its own dialog after the catalog script has loaded.
  dialogs.observe(document.documentElement, {subtree:true,attributes:true,attributeFilter:["open"]});
  function mount(record, notify = () => {}) {
    const source = sources.get(record.id);
    if (!source) return null;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "atlas-motion-art";
    button.setAttribute("aria-label","Xem splash art · "+(record.info?.[1] || record.id));
    displayAnimatedMedia(button, "portrait");
    button.addEventListener("click", () => record.openSplash?.());
    const stage = document.createElement("span");
    stage.className = "atlas-motion-image";
    const image = new Image();
    image.alt = "";
    image.draggable = false;
    image.decoding = "async";
    image.hidden = true;
    const c = {id:record.id, photo:record.photo, button, stage, image, source, notify, visible:false,
      state:"idle", needsVideo:false, job:null, clock:0};
    image.onload = () => {
      if (cards.get(record.photo) !== c) return;
      c.posterLoading = false;
      image.hidden = false;
      button.classList.add("has-poster");
      c.posterFailed = false;
      notify("poster");
    };
    image.onerror = () => {
      if (cards.get(record.photo) !== c) return;
      c.posterLoading = false;
      c.posterFailed = true;
      AtlasHeroMedia.forget(url(c.source.poster));
      notify("poster-error");
    };
    stage.append(image);
    button.append(stage);
    // Rank artwork (including delayed image results) retains its own hit area above the portrait.
    record.photo.append(button);
    record.photo.classList.add("has-inline-portrait");
    if (document.getElementById("largeCards")?.checked) record.photo.classList.add("inline-large-art");
    // In shop both measured square SpriteRenderers project 20% past the slot.
    // The other two prefabs have already been rendered in their own display rectangle.
    button.style.setProperty("--motion-ratio", source.ratio || 164 / 256);
    button.style.setProperty("--projected-width", source.ratio ? "100%" : "120%");
    cards.set(record.photo, c);
    seen.observe(record.photo);
    showPoster(c);
    changed();
    const api = {
      media:{portrait:true,tag:false},
      get state() { return c.state; },
      get backend() { return button.dataset.backend || "poster"; },
      get posterFailed() { return Boolean(c.posterFailed); },
      retry() {
        if (c.state === "error") {
          c.state = "idle";
          c.needsVideo = false;
        }
        if (c.posterFailed && !c.posterLoading) {
          c.posterFailed = false;
          image.removeAttribute("src");
          showPoster(c);
        }
        changed();
      },
      destroy() {
        seen.unobserve(record.photo);
        cards.delete(record.photo);
        discard(c);
        image.onload=image.onerror=null;
        button.remove();
      },
    };
    record.card.atlasMotion = api;
    c.api = api;
    return api;
  }
  return {
    has: id => sources.has(String(id)),
    poster: id => { const s = sources.get(String(id)); return s && url(s.poster); },
    mount,
    clear() {
      for (const c of cards.values()) c.api.destroy();
      cancelAnimationFrame(frameTicket);
      frameTicket=0;
    }
  };
})();
