"use strict";

// Average painted width across regular catalog tags. Coefficients weight each
// available PNG by occurrence across 1,116 ordinary skin cards (alpha ≥16).
function atlasRegularTagWidth(photo) {
  const w = photo.getBoundingClientRect().width;
  const full = Math.min(.26 * w, 110);
  const medium = photo.classList.contains("inline-large-art") ? full : Math.min(.30 * w, 75);
  return medium * 0.747409951 + full * 0.027434065;
}
const AtlasMotionTags=(()=>{
  const checkbox=document.getElementById("tags");
  const dialogs=[document.getElementById("tagViewer"),document.getElementById("viewer")];
  const cards=new Set();
  const refulgenceIds=new Set(["10620","13118","13613","15015","19016","54307"]);
  // Width is measured on the visible loop, not its transparent 512px plane.
  // The envelope also includes the intro and the furthest particle tips.
  const sources={
    hayate:{scale:2,paintedWidth:429,right:493,top:40,caption:"SSS+ Tối Thượng và Dimension Breaker"},
    refulgence:{scale:1.5,paintedWidth:356,right:450,top:52,caption:"SSS+ Hữu Hạn"}
  };

  function mount(record,notify=()=>{}){
    const photo=record.photo;
    if(!photo)return null;
    // The existing Điêu Thuyền material renderer contains its own passive label surface.
    if(record.id==="15217")return record.motion?{kind:"dt",get state(){return record.motion.state;}}:null;
    const kind=refulgenceIds.has(record.id)?"refulgence":record.id==="13215"?"hayate":null;
    if(!kind)return null;
    const source=sources[kind];
    const art=document.createElement("div");
    art.className="rank-motion-art";art.dataset.rank=kind;art.hidden=true;
    const planes=["rank-transmission","rank-radiance"].map(name=>{
      const canvas=document.createElement("canvas");canvas.className=name;canvas.setAttribute("aria-hidden","true");
      art.append(canvas);return canvas.getContext("2d",{alpha:false});
    });
    const hit=document.createElement("span");
    hit.className="rank-motion-hit";hit.setAttribute("role","img");hit.setAttribute("aria-label","Nhãn động "+source.caption);
    displayAnimatedMedia(hit,"tag");art.append(hit);photo.append(art);
    const frame=photo.querySelector(".atlas-motion-image"),reduced=matchMedia("(prefers-reduced-motion: reduce)");
    const files=kind==="refulgence" ? ["refulgence","refulgence-loop"] : ["hayate"];
    let state="idle",onScreen=false,destroyed=false,players=[],active=0,request=0,last=-1;
    const pending=new WeakSet();
    const api={kind,get state(){return state;},sync,retry,destroy};cards.add(api);

    function setState(value){if(state!==value){state=value;notify(value);}}
    function fit(){
      const w=photo.clientWidth,h=photo.clientHeight;
      if(!w||!h)return;
      const host=photo.getBoundingClientRect();
      const rect=frame?.getBoundingClientRect() || host;
      const target=source.scale * atlasRegularTagWidth(photo);
      const backingRatio=Math.min(devicePixelRatio||1,2);
      const projected=Math.min(512, target*512/source.paintedWidth*backingRatio);
      // The thin outer rays lose contrast when sampled down. The live canvas
      // sweep calibrates visible width as the backing resolution doubles.
      const paintedWidth=kind==="refulgence"
        ? Math.min(356, 320+16.5*Math.log2(Math.max(80,projected)/80))
        : source.paintedWidth;
      const planeWidth=Math.min(target * 512 / paintedWidth, w, h*2);
      const unit=planeWidth/512;
      const right=rect.right-host.left-photo.clientLeft-.04*rect.width;
      const top=rect.top-host.top-photo.clientTop+.05*rect.height;
      // Align painted pixels to the portrait; retain the full effect inside the card.
      art.style.left=Math.max(0, Math.min(right-source.right*unit,w-planeWidth))+"px";
      art.style.top=Math.max(0, Math.min(top-source.top*unit,h-planeWidth/2))+"px";
      art.style.width=planeWidth+"px";
      last=-1;draw();
    }
    function wanted(){return onScreen&&checkbox.checked&&!document.hidden&&!dialogs.some(d=>d.open);}
    function draw(){
      const video=players[active];
      if(!checkbox.checked||!video||video.readyState<2||video.seeking||last===video.currentTime)return;
      const w=video.videoWidth,h=video.videoHeight/2;
      if(!w||!h)return;
      art.hidden=false;
      const width=Math.max(1,Math.min(w,Math.round(art.clientWidth*Math.min(devicePixelRatio||1,2))));
      const height=Math.max(1,Math.round(width*h/w));
      for(const [i,ctx] of planes.entries()){
        const canvas=ctx.canvas;
        if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
        ctx.drawImage(video,0,i===0?h:0,w,h,0,0,width,height);
      }
      last=video.currentTime;record.tag?.remove();record.tag=null;setState("ready");
    }
    function tick(){
      request=0;
      if(!wanted()||reduced.matches)return;
      draw();request=requestAnimationFrame(tick);
    }
    function halt(){
      cancelAnimationFrame(request);request=0;
      for(const v of players)v.pause();
    }
    function dispose(){
      halt();
      const retired=players;players=[];last=-1;
      for(const v of retired){
        v.onerror=v.onloadeddata=v.onseeked=v.onended=null;
        v.removeAttribute("src");v.load();
      }
    }
    function fail(v,path){
      if(!players.includes(v)||destroyed)return;
      AtlasHeroMedia.forget(path);
      dispose();art.hidden=true;setState("error");
    }
    function prepare(){
      active=kind==="refulgence"&&reduced.matches?1:0;
      setState("loading");
      players=files.map((name,i)=>{
        const v=document.createElement("video"),path="media/motion-tags/"+name+".mp4";
        v.muted=true;v.playsInline=true;v.disableRemotePlayback=true;v.disablePictureInPicture=true;
        v.preload="auto";v.loop=i===files.length-1;v.setAttribute("controlsList","nodownload");
        v.onloadeddata=()=>{if(players[active]===v)sync();};
        v.onseeked=()=>{if(players[active]===v)draw();};
        v.onended=()=>{
          if(players[active]!==v||i===files.length-1)return;
          active=i+1;last=-1;sync();
        };
        v.onerror=()=>fail(v,path);
        AtlasHeroMedia.file(path).then(src=>{
          if(!destroyed&&players[i]===v){v.src=src;v.load();}
        }).catch(()=>fail(v,path));
        return v;
      });
    }
    function sync(){
      if(destroyed||state==="error")return;
      if(!players.length)prepare();
      if(kind==="refulgence"&&reduced.matches&&active===0){
        players[0].pause();active=1;last=-1;
      }
      art.hidden=!checkbox.checked||state!=="ready";
      const v=players[active];
      draw();
      if(!wanted()||reduced.matches){halt();return;}
      if(!v||v.readyState<2)return;
      if(v.paused&&!pending.has(v)){
        pending.add(v);
        v.play().catch(()=>{if(players[active]===v)draw();}).finally(()=>pending.delete(v));
      }
      if(!request)request=requestAnimationFrame(tick);
    }
    function retry(){if(state==="error"){setState("idle");sync();}}
    const observer=new IntersectionObserver(([entry])=>{onScreen=entry.isIntersecting;sync();});
    const resize=new ResizeObserver(fit);
    observer.observe(photo);resize.observe(photo);if(frame)resize.observe(frame);
    reduced.addEventListener("change",sync);fit();sync();
    function destroy(){
      destroyed=true;dispose();observer.disconnect();resize.disconnect();
      reduced.removeEventListener("change",sync);art.remove();cards.delete(api);
    }
    return api;
  }
  function refresh(){for(const card of cards)card.sync();}
  const changed=new MutationObserver(refresh);
  for(const dialog of dialogs)changed.observe(dialog,{attributes:true,attributeFilter:["open"]});
  document.addEventListener("visibilitychange",refresh);
  return {mount,refresh,retry(){for(const card of cards)card.retry();},clear(){for(const card of [...cards])card.destroy();}};
})();
