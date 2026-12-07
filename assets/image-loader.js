"use strict";

/**
 * Bounded image pipeline. Each gallery owns one cancellation signal.
 * A new view cancels in-flight requests and discards queued work.
 * Browser image errors do not establish whether an HTTP resource exists.
 */
class AtlasLoader {
  constructor(concurrency = 4) {
    this.concurrency = concurrency;
    this.active = 0;
    this.jobs = [];
    this.successfulUrls = new Map();
    this.stills = new Map();
    this.inflight = new Map();
    this.controller = new AbortController();
  }

  reset(discardStills = false) {
    this.controller.abort();
    this.jobs.length = 0;
    this.inflight.clear();
    if (discardStills) {
      this.stills.clear();
      this.successfulUrls.clear();
    }
    this.controller = new AbortController();
  }

  enqueue(task) {
    this.jobs.push({ task, signal: this.controller.signal });
    this.pump();
  }

  pump() {
    while (this.active < this.concurrency && this.jobs.length) {
      const { task, signal } = this.jobs.shift();
      if (signal.aborted) continue;
      this.active++;
      Promise.resolve().then(() => {
        if (!signal.aborted) return task();
      }).catch(error => {
        console.warn("Atlas image job:", error);
      }).finally(() => {
        this.active--;
        this.pump();
      });
    }
  }

  // Keep pristine loaded images. Their DOM clones may have independent handlers and labels.
  async load(url, signal, timeoutMs = 8500) {
    if (signal.aborted) return {ok:false, reason:"aborted"};
    let image = this.stills.get(url);
    if (!image) {
      let request = this.inflight.get(url);
      if (!request) {
        request = this.loadOriginal(url, signal, timeoutMs);
        this.inflight.set(url, request);
      }
      const result = await request;
      if (this.inflight.get(url) === request) this.inflight.delete(url);
      if (signal.aborted) return {ok:false, reason:"aborted"};
      if (!result.ok) return result;
      image = result.img;
      this.stills.set(url, image);
    }
    const copy = image.cloneNode(false);
    if (!copy.complete || !copy.naturalWidth) {
      try { await copy.decode(); }
      catch {
        if (!signal.aborted && this.stills.get(url) === image) this.stills.delete(url);
        return {ok:false, reason:signal.aborted ? "aborted" : "error"};
      }
    }
    return signal.aborted ? {ok:false, reason:"aborted"} : {ok:true, img:copy, url};
  }

  loadOriginal(url, signal, timeoutMs) {
    return new Promise(resolve => {
      if (signal.aborted) {
        resolve({ ok: false, reason: "aborted" });
        return;
      }
      const image = new Image();
      let finished = false;
      let timer;
      const finish = result => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        signal.removeEventListener("abort", abort);
        image.onload = image.onerror = null;
        if (!result.ok) image.removeAttribute("src");
        resolve(result);
      };
      const abort = () => finish({ ok: false, reason: "aborted" });
      image.onload = () => finish({
        ok: image.naturalWidth > 0, img: image, url
      });
      image.onerror = () => finish({ ok: false, reason: "error" });
      signal.addEventListener("abort", abort, { once: true });
      timer = setTimeout(() => finish({
        ok: false, reason: "timeout"
      }), timeoutMs);
      image.decoding = "async";
      image.referrerPolicy = "no-referrer";
      image.src = atlasReviewURL(url);
      if (image.complete && image.naturalWidth) {
        finish({ ok: true, img: image, url });
      }
    });
  }

  async firstAvailable(key, urls) {
    const signal = this.controller.signal;
    const cached = this.successfulUrls.get(key);
    // Prefer only a cached URL which is still allowed for this record.
    const ordered = [...new Set([
      ...(cached && urls.includes(cached) ? [cached] : []), ...urls
    ])];
    for (const url of ordered) {
      if (signal.aborted) return null;
      let result = await this.load(url, signal);
      if (result.reason === "timeout" && !signal.aborted) {
        await new Promise(resolve => setTimeout(resolve, 350));
        if (signal.aborted) return null;
        result = await this.load(url, signal);
      }
      if (signal.aborted) return null;
      if (result.ok) {
        this.successfulUrls.set(key, url);
        return result;
      }
    }
    if (!signal.aborted) this.successfulUrls.delete(key);
    return null;
  }
}
