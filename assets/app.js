"use strict";
const { heroes: BASE, skins: CATALOG } = window.ATLAS_DATA;

const CDN="https://dl.ops.kgtw.garenanow.com/CHT/HeroTrainingLoadingNew_B36/", TAG="https://dl.ops.kgvn.garenanow.com/hok/SkinLabel/";
const OFFICIAL_PREVIEW={"58900":"https://lienquan.garena.vn/wp-content/uploads/2026/10/SeaTalk_IMG_20261014_172710-1.jpeg","59300":"https://lienquan.garena.vn/wp-content/uploads/2026/07/Screenshot-2026-07-06-102529-1.png"};
const alternatives = window.ATLAS_IMAGE_FALLBACKS;
const IMAGES = window.ATLAS_IMAGES || {heroes:{},medium:{},splash:{}};
const HEAD_CDN = "https://dl.ops.kgtw.garenanow.com/CHT/HeroHeadPath/";
const viewerLoader = new AtlasLoader(1);
let viewerEpoch = 0;
const $=id=>document.getElementById(id), create=(tag,cls,txt)=>{let el=document.createElement(tag);if(cls)el.className=cls;if(txt!==undefined)el.textContent=txt;return el};
const get=(k,d)=>{try{return JSON.parse(localStorage.getItem("atlas."+k))??d}catch{return d}},save=(k,v)=>{try{localStorage.setItem("atlas."+k,JSON.stringify(v))}catch{}};
let custom=get("custom",[]);if(!Array.isArray(custom))custom=[];let opts=get("settings",{});for(let k of ["hide","ids","tags","one","largeCards"])if(typeof opts[k]==="boolean")$(k).checked=opts[k];if(["25","39","59","99"].includes(opts.limit))$("limit").value=opts.limit;
let current=null,epoch=0,records=new Map(),toastTimer;
const loader = new AtlasLoader(4);
const observedArt = new Set();
const observedTags = new Set();
let probing = false;
let cachedHeroId = null;
function resetRequests(nextHeroId) {
  const discardStills = nextHeroId !== undefined && nextHeroId !== cachedHeroId;
  if (nextHeroId !== undefined) cachedHeroId = nextHeroId;
  epoch++;
  if (discardStills || nextHeroId === undefined) {
    viewerEpoch++;
    if ($("viewer").open) $("viewer").close();
    if ($("tagViewer").open) $("tagViewer").close();
    viewerLoader.reset(discardStills);
  }
  AtlasMotionTags.clear();
  AtlasCardMotion.clear();
  AtlasInline.clear();
  AtlasHeroMedia.clear(discardStills);
  loader.reset(discardStills);
  AtlasAwaken.clear();
}
const normalize=s=>String(s).normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/g,"d").replace(/Đ/g,"D").toLowerCase().replace(/['’]/g,"");
function roster(){let map=new Map(BASE.map(h=>[h.id,h]));for(let h of custom)if(/^\d{3}$/.test(h.id)&&typeof h.name==="string")map.set(h.id,h);return [...map.values()]}
function flash(s){$("toast").textContent=s;$("toast").hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>{$("toast").hidden=true},2600)}
function showHeroes(){let q=normalize($("search").value),list=roster().filter(h=>normalize(h.name+" "+h.id).includes(q));let sort=$("sort").value;list.sort((a,b)=>sort==="name"?a.name.localeCompare(b.name,"vi"):sort==="new"?Number(!!b.new)-Number(!!a.new)||a.id.localeCompare(b.id):a.id.localeCompare(b.id));$("count").textContent=list.length+" tướng";$("heroes").replaceChildren();for(let h of list){let b=create("button","hero"+(h.new?" new":""));const portrait=create("span","hero-portrait",h.id);const file=IMAGES.heroes[h.id];if(file){const img=new Image();img.alt="";img.width=48;img.height=48;img.loading="lazy";img.decoding="async";img.referrerPolicy="no-referrer";img.onload=()=>{portrait.textContent="";portrait.append(img)};img.onerror=()=>{img.remove();portrait.textContent=h.id};portrait.append(img);img.src=atlasReviewURL(HEAD_CDN+file)}const info=create("span","hero-info");info.append(create("strong","",h.name),create("small","",h.id+(h.unverified?" · Chưa rõ đã ra mắt":h.new?" · Mới":h.user?" · Tự thêm":"")));b.append(portrait,info);b.onclick=()=>navigate(h.id);$("heroes").append(b)}}
function navigate(id){location.hash=id?encodeURIComponent(id):""}
function route() {
  let key;
  try { key = decodeURIComponent(location.hash.slice(1)); } catch { key = ""; }
  const skin = /^\d{5,7}(?:_\d{1,2})?$/.test(key) ? key : null;
  const hero = roster().find(item => item.id === (skin ? key.slice(0,3) : key));
  if (!hero) {
    resetRequests();
    current = null;
    records.clear();
    $("skins").replaceChildren();
    $("home").hidden = false;
    $("gallery").hidden = true;
    showHeroes();
    return;
  }
  current = hero;
  startGallery();
  const parent = skin && AtlasAwaken.parentOf(skin);
  const record = skin && records.get(parent || skin);
  if (record) {
    if (parent) AtlasAwaken.open(parent);
    requestAnimationFrame(() => { if (record.card.isConnected) record.card.scrollIntoView({block:"center"}); });
  } else window.scrollTo(0,0);
}
function pref(){for(let k of ["hide","ids","tags","one","largeCards"])opts[k]=$(k).checked;opts.limit=$("limit").value;save("settings",opts)}
function apply(){$("artHint").textContent=$("largeCards").checked?"Nhấn vào ảnh để xem ảnh gốc.":"Nhấn vào ảnh skin để xem splash art lớn.";for(let r of records.values()){r.card.hidden=!r.isAwakenSource&&$("hide").checked&&(r.state==="error"||r.state==="unconfirmed")&&!r.motion&&!AtlasAwaken.isParent(r.id);r.code.hidden=!$("ids").checked;if(r.motion)r.card.classList.toggle("hide-motion-label",!$("tags").checked);for(let t of r.meta.querySelectorAll(".tagtext"))t.hidden=!$("tags").checked;if(r.tag)r.tag.hidden=!$("tags").checked}$("skins").classList.toggle("one",$("one").checked);AtlasAwaken.preferences();AtlasMotionTags.refresh();report();pref()}
function report() {
  const rows = [...records.values()];
  const hasImage = r => r.state === "ok" || r.motion?.state === "ready";
  const ok = rows.filter(hasImage).length;
  const failed = rows.filter(r => r.state === "error" && !hasImage(r)).length;
  const tags = rows.filter(r => r.tagState === "ok").length;
  const completed = ok + failed + rows.filter(r => r.state === "unconfirmed" && !hasImage(r)).length;
  $("progress").max = Math.max(1, rows.length);
  $("progress").value = completed;
  const parts = [probing
    ? "Đã tìm thấy " + ok + " ảnh trong " + completed + " ID đã dò"
    : "Đã tải " + ok + "/" + rows.length + " ảnh"];
  if (probing && completed < rows.length) parts.push("Đang dò " + (rows.length - completed) + " ID");
  if (failed) parts.push(failed + " ảnh chưa tải được");
  if (tags) parts.push(tags + " tag");
  const failedTags = $("tags").checked ? rows.filter(r => r.tagState === "error").length : 0;
  if (failedTags) parts.push(failedTags + " tag chưa tải được");
  $("progressText").textContent = parts.join(" · ");
  const motionFailures = rows.filter(r => r.motion?.state === "error").length;
  if (motionFailures) $("progressText").textContent += " · " + motionFailures + " thẻ lỗi tải phần động";
  const canRetry = motionFailures || rows.some(r => r.state === "error" || r.motion?.posterFailed || r.animatedTag?.state === "error") || failedTags || AtlasAwaken.canRetry();
  $("retry").disabled = !canRetry;
  $("retry").hidden = Boolean(current?.image && !canRetry);
}
// Pass the current view generation to prevent old requests changing the new view.
function enqueue(fn, token) {
  if (token === epoch) loader.enqueue(fn);
}
function candidates(key, urls, token) {
  if (token !== epoch) return Promise.resolve(null);
  return loader.firstAvailable(key, urls);
}
function compareSkinIds(a,b){const [x,...ax]=a.split("_"),[y,...by]=b.split("_");return Number(x)-Number(y)||Number(ax[0]||0)-Number(by[0]||0)||a.localeCompare(b)}
function makeCard(id, title, container = $("skins")) {
  const nested = container !== $("skins");
  const card = create("article", nested ? "awake-source" : "card");
  const photo = create("div", "photo");
  const placeholder = create("span", "placeholder", "Đang chờ…");
  const meta = create("div", "meta");
  const code = create("span", nested ? "awake-code" : "code", title || id);
  const status = create("span", "status", "Chờ tải");
  photo.append(placeholder);
  meta.append(code, status);
  card.append(photo, meta);
  if (nested) {
    container.append(card);
  } else {
    const following = [...records.values()].filter(r => r.card.parentNode === container && compareSkinIds(r.id, id) > 0)
      .sort((a, b) => compareSkinIds(a.id, b.id))[0];
    container.insertBefore(card, following?.card || null);
  }
  const info = CATALOG[current.id]?.skins.find(x => x[0] === id);
  if (info?.[1]) meta.prepend(create("strong", "skinname", info[1]));
  if (info?.[3] || info?.[4]) meta.append(create("small", "tagtext", [info[3], info[4]].filter(Boolean).join(" · ")));
  const r = {id, info, isAwakenSource:nested, card, photo, placeholder, meta, code, status, state:"pending", tagState:"idle", tag:null, url:null};
  r.openSplash = () => view(r);
  card.dataset.skinId = id;
  records.set(id, r);
  if (id === "15217" && current.id === "152") {
    r.motion = AtlasInline.mount(r, state => {
      if (records.get(id) !== r) return;
      r.tagState = state === "ready" ? "ok" : "idle";
      report();
    });
  }
  if (!r.motion && AtlasCardMotion.has(id)) {
    r.motion = AtlasCardMotion.mount(r, state => {
      if (records.get(id) !== r) return;
      if (state === "poster") {
        r.nativePosterFailed = false;
        r.state = "ok";
        r.placeholder.hidden = true;
        r.status.textContent = "";
        observedArt.add(id);
      } else if (state === "poster-error") {
        r.nativePosterFailed = true;
        scheduleSkin(r, epoch);
      }
      if ((state === "poster" || state === "ready") && !r.animatedTag) scheduleTag(r, epoch);
      report();
    });
  }
  r.animatedTag = AtlasMotionTags.mount(r, state => {
    if (records.get(id) !== r) return;
    r.tagState = state === "ready" ? "ok" : state === "error" ? "error" : "idle";
    const caption = r.meta.querySelector(".tagtext");
    if (caption && (state === "ready" || state === "error")) {
      const label = state === "ready" ? "Nhãn động" : r.info?.[3];
      caption.textContent = [label, r.info?.[4]].filter(Boolean).join(" · ");
    }
    if (state === "error") scheduleTag(r, epoch);
    report();
  });
  if (!nested) AtlasAwaken.attach(r, makeCard, loader);
  return r;
}
function fullArtUrls(r){if(r.official)return [r.official];const explicit=r.info?.[2],version=IMAGES.splash?.[r.id];const files=[...new Set([explicit&&/_B\d/i.test(explicit)?explicit:null,version,explicit,r.id+".jpg",!AtlasAwaken.isParent(r.id)&&alternatives[r.id]&&alternatives[r.id]+".jpg"].filter(Boolean))];const urls=files.map(x=>CDN+x);if(OFFICIAL_PREVIEW[r.id])urls.push(OFFICIAL_PREVIEW[r.id]);return urls}
function hasArtSource(r) {
  return Boolean(r.official || r.info?.[2] || IMAGES.medium[r.id] || IMAGES.splash?.[r.id] ||
    alternatives[r.id] || OFFICIAL_PREVIEW[r.id] || observedArt.has(r.id));
}

function scheduleSkin(r, token) {
  if (r.running || token !== epoch) return;
  if (r.info?.[3] && r.tagState === "idle") scheduleTag(r, token);
  if (AtlasCardMotion.has(r.id) && r.motion && !r.nativePosterFailed) {
    r.fullUrls = fullArtUrls(r);
    return;
  }
  r.running = true;
  r.state = "pending";
  r.placeholder.hidden = false;
  r.placeholder.textContent = "Đang tải…";
  r.status.textContent = "Đang tải";
  apply();
  enqueue(async () => {
    try {
      r.fullUrls = fullArtUrls(r);
      const medium = !$("largeCards").checked && !r.official && IMAGES.medium[r.id];
      const urls = medium ? [HEAD_CDN + medium, ...r.fullUrls] : r.fullUrls;
      const key = "image:" + r.id + ":" + ($("largeCards").checked ? "full" : "compact");
      const v = await candidates(key, urls, token);
      if (token !== epoch || (AtlasCardMotion.has(r.id) && r.motion && !r.nativePosterFailed)) return;
      if (!v) {
        r.state = hasArtSource(r) ? "error" : "unconfirmed";
        r.placeholder.textContent = r.state === "error" ? "Chưa tải được ảnh" : "Chưa tìm thấy ảnh";
        r.status.textContent = "";
        return;
      }
      observedArt.add(r.id);
      r.state = "ok";
      r.url = v.url;
      const bust = v.url.startsWith(HEAD_CDN);
      r.photo.classList.toggle("medium-art", bust);
      r.placeholder.hidden = true;
      v.img.className = "main";
      v.img.alt = r.code.textContent;
      if (r.motion?.media.portrait) displayAnimatedMedia(v.img, "portrait");
      v.img.tabIndex = 0;
      v.img.onclick = () => view(r);
      v.img.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); view(r); } };
      if (!r.photo.querySelector("img.main")) r.photo.prepend(v.img);
      r.status.textContent = v.url === OFFICIAL_PREVIEW[r.id] ? "Ảnh từ Học viện" : "";
      if (!r.official && v.url !== OFFICIAL_PREVIEW[r.id]) scheduleTag(r, token);
    } finally {
      r.running = false;
      if (token === epoch) apply();
    }
  }, token);
}

function scheduleTag(r, token) {
  if (r.motion?.media.tag || (r.animatedTag && r.animatedTag.state !== "error") ||
      r.tagRunning || r.tagState === "ok" || r.tagState === "unconfirmed" ||
      (r.state !== "ok" && r.motion?.state !== "ready" && !r.info?.[3]) ||
      token !== epoch || r.official || (r.url && r.url === OFFICIAL_PREVIEW[r.id])) return;
  r.tagRunning = true;
  r.tagState = "pending";
  r.status.textContent = "Đang tải tag…";
  enqueue(async () => {
    try {
      const id = r.id, root = id.replace(/_\d+$/, "");
      const names = [r.info?.[3], id + ".png", root + ".png", root + "_1.png", root + "_2.png"];
      const urls = [...new Set(names.filter(Boolean))].map(name => TAG + name);
      const v = await candidates("tag:" + id, urls, token);
      if (token !== epoch) return;
      if (v) {
        if (r.animatedTag && r.animatedTag.state !== "error") return;
        observedTags.add(id);
        r.tagState = "ok";
        r.tag = v.img;
        v.img.className = "tag";
        v.img.alt = "Nhãn trang phục";
        if (r.animatedTag) {
          displayAnimatedMedia(v.img, "tag");
        } else {
          AtlasTagSave.attach(v.img, v.url);
        }
        r.photo.append(v.img);
      } else {
        r.tagState = r.info?.[3] || observedTags.has(id) ? "error" : "unconfirmed";
      }
      r.status.textContent = "";
    } finally {
      r.tagRunning = false;
      if (token === epoch) apply();
    }
  }, token);
}
function startGallery(scanAll=false){if($("retry").parentNode!==$("scanControls"))$("scanControls").insertBefore($("retry"),$("hide").closest("label"));resetRequests(current.id);records=new Map();probing=!current.image && (scanAll || !CATALOG[current.id]?.skins.length);$("home").hidden=true;$("gallery").hidden=false;$("skins").replaceChildren();$("heroTitle").textContent=current.name;$("heroHint").textContent="Hero ID "+current.id+" · "+(CATALOG[current.id]?.skins.length??0)+" skin trong data"+(current.unverified?" · Chưa rõ đã ra mắt":"");$("scanControls").hidden=!!current.image;$("directControls").hidden=!!current.image;$("modernNote").hidden=!current.image;if(current.image){$("modernNote").replaceChildren(create("span","","Ảnh từ Học viện. "),create("span","","Chưa rõ Skin ID. "));let a=create("a","","Xem Học viện");a.href="https://lienquan.garena.vn/hoc-vien/tuong-skin/d/"+current.slug+"/";a.target="_blank";a.rel="noopener";$("modernNote").append(a," ",$("retry"));let r=makeCard(current.id,current.name);r.official=current.image;scheduleSkin(r,epoch)}else{let known=CATALOG[current.id]?.skins||[];for(let info of known)if(!AtlasAwaken.parentOf(info[0]))makeCard(info[0]);if(scanAll||!known.length){let max=Number($("limit").value);for(let i=0;i<=max;i++){let id=current.id+String(i).padStart(2,"0");if(!records.has(id)&&!AtlasAwaken.parentOf(id))makeCard(id)}}for(let r of records.values())scheduleSkin(r,epoch)}apply();report()}
async function view(r) {
  const urls = r.fullUrls?.length ? r.fullUrls : r.id ? fullArtUrls(r) : r.url ? [r.url] : [];
  if (!urls.length) return;
  const stamp = ++viewerEpoch;
  viewerLoader.reset();
  $("large").removeAttribute("src");
  $("large").hidden = true;
  $("original").hidden = $("copy").hidden = true;
  $("viewerStatus").textContent = "Đang tải ảnh lớn…";
  if (!$("viewer").open) $("viewer").showModal();
  const result = await viewerLoader.firstAvailable("detail:" + urls[0], urls);
  if (stamp !== viewerEpoch || !$("viewer").open) return;
  const url = result?.url || r.url;
  if (!url) {
    $("viewerStatus").textContent = "Chưa tải được ảnh lớn.";
    return;
  }
  $("large").src = atlasReviewURL(url);
  $("large").hidden = false;
  $("original").href = url;
  $("original").hidden = false;
  $("copy").hidden = url.startsWith("blob:");
  $("viewerStatus").textContent = result ? "" : "Ảnh lớn chưa tải được, đang xem ảnh có sẵn.";
}
$("close").onclick=()=>$("viewer").close();$("viewer").addEventListener("close",()=>{if($("viewer").open)return;viewerEpoch++;viewerLoader.reset();$("large").removeAttribute("src")});$("copy").onclick=async()=>{try{await navigator.clipboard.writeText($("original").href);flash("Đã copy link")}catch{flash("Copy lỗi. Mở ảnh gốc để lấy link.")}};
$("back").onclick=()=>navigate("");$("search").oninput=showHeroes;$("sort").onchange=showHeroes;$("scan").onclick=()=>startGallery(true);$("catalogReset").onclick=()=>startGallery(false);
$("retry").onclick = () => {
  for (const r of records.values()) {
    if (r.state === "error") scheduleSkin(r, epoch);
    else if (r.tagState === "error" && $("tags").checked) scheduleTag(r, epoch);
    if (r.motion?.state === "error" || r.motion?.posterFailed) r.motion.retry();
  }
  AtlasMotionTags.retry();
  AtlasAwaken.retryFailed();
  report();
};
for(let k of ["hide","ids","one"])$(k).onchange=apply;$("tags").onchange=()=>{apply();if($("tags").checked)for(let r of records.values())if(r.state==="ok"&&r.tagState!=="ok")scheduleTag(r,epoch)};$("limit").onchange=pref;$("largeCards").onchange=()=>{pref();if(current)startGallery()};
$("add").onclick=()=>{let id=$("customId").value.trim(),name=$("customName").value.trim();if(!/^\d{3}$/.test(id)||!name){flash("Cần ID 3 số và tên tướng");return}custom=custom.filter(h=>h.id!==id);custom.push({id,name,user:true});save("custom",custom);if(current?.id===id){current=roster().find(h=>h.id===id);startGallery()}else navigate(id)};
$("openDirect").onclick=()=>{let id=$("direct").value.trim();if(!/^\d{5,7}(?:_\d{1,2})?$/.test(id)||!id.startsWith(current.id)){flash("Skin ID không thuộc tướng này");return}const parent=AtlasAwaken.parentOf(id);let r=records.get(parent||id)||makeCard(parent||id);if(parent)AtlasAwaken.open(r.id);if(r.state!=="ok")scheduleSkin(r,epoch);r.card.scrollIntoView({behavior:"smooth",block:"center"})};
window.addEventListener("hashchange",route);route();
