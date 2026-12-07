'use strict';
const AtlasInline=(()=>{
  const timing={rootOffset:0,moonOffset:2/3,sunOffset:0};

  const scripts=new Map();
  let active,resources,liveRequest,layoutInfo,software;
  function prefersMedia(){
    if(software!==undefined)return software;
    const probe=document.createElement('canvas'),gl=probe.getContext('webgl2');
    if(!gl)return software=true;
    const ext=gl.getExtension('WEBGL_debug_renderer_info');
    const renderer=ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return software=/swiftshader|llvmpipe|softpipe|software raster/i.test(renderer);
  }

  function script(src) {
    if(scripts.has(src))return scripts.get(src);
    const load=new Promise((resolve,reject)=>{
      const element=document.createElement('script');
      element.src=src;
      element.onload=resolve;
      element.onerror=()=>{
        element.remove();
        scripts.delete(src);
        reject(new Error('Không mở được '+src));
      };
      document.head.append(element);
    });
    scripts.set(src,load);
    return load;
  }
  async function packet(name,signal) {
    const url = name === 'label' ? 'media/15217-9100b473473a/label.json.gz' : 'motion/'+name+'.json.gz';
    const response=await fetch(url,{signal,cache:"no-store"});
    if (!response.ok) throw new Error('Thiếu tài nguyên '+name);
    const bytes=new Uint8Array(await response.arrayBuffer());
    if(bytes[0]!==31 || bytes[1]!==139)return JSON.parse(new TextDecoder().decode(bytes));
    return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
  }
  function releaseLive() {
    const pending=resources;
    resources=null;
    liveRequest?.abort();
    liveRequest=null;
    pending?.then(({portrait,label})=>{portrait.dispose();label.dispose();},()=>{});
  }
  function getLive() {
    if (resources) return resources;
    const request=new AbortController();
    liveRequest=request;
    const signal=request.signal;
    const pending=(async()=>{
      const [p,l,fx]=await Promise.all([
        packet('portrait',signal),packet('label',signal),packet('portraitfx',signal),
        script('motion/engine.js?v=inline-i2'),script('assets/inline-label.js?v=inline-i2')
      ]);
      signal.throwIfAborted();
      const [portrait,label]=await Promise.allSettled([
        createPortraitR2(p,{width:400,height:624,timing,fxPacket:fx,variant:'registered_uv'}),createInlineLabel(l)
      ]);
      if (portrait.status==='rejected' || label.status==='rejected') {
        if (portrait.status==='fulfilled') portrait.value.dispose();
        if (label.status==='fulfilled') label.value.dispose();
        throw portrait.reason || label.reason;
      }
      return {portrait:portrait.value,label:label.value};
    })();
    resources=pending;
    pending.catch(()=>{ if(resources===pending){resources=null;liveRequest=null;} });
    return pending;
  }

  function mount(record,onStateChange=()=>{}) {
    const {card,photo}=record;
    const splash=document.createElement('button');
    splash.type='button';
    splash.className='motion-splash-hit';
    splash.setAttribute('aria-label','Xem splash art · '+(record.info?.[1] || record.id));
    displayAnimatedMedia(splash,'portrait');
    splash.addEventListener('click',()=>record.openSplash?.());
    photo.append(splash);
    const tagCaption=record.meta.querySelector('.tagtext');
    if(tagCaption)tagCaption.textContent='Nhãn động';
    const slot=document.createElement('div');
    slot.className='motion-portrait-slot';
    const hit=document.createElement('span');
    hit.setAttribute('role','img');
    hit.className='motion-label-hit';
    hit.setAttribute('aria-label','Nhãn động SSS+ Tối Thượng và Tân Xuân');
    displayAnimatedMedia(hit,'tag');
    slot.append(hit);
    photo.append(slot);
    card.classList.add('motion-card-15217');
    photo.classList.toggle('inline-large-art',document.getElementById('largeCards').checked);
    const nativeCanvas=document.createElement('canvas');
    const base=nativeCanvas.getContext('2d',{alpha:false});
    const lifetime=new AbortController();
    const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
    let visible=false,stopped=false,closed=false,state='idle';
    let backend='loading',portrait,label,media,switching=false,lastRAF=0,slowStart=0,slowFrames=0,observedFrames=0;
    let startedAt=null,baseTime=0,raf=0,frame=-1,geo;
    let ready,resolveReady;
    function resetReady(){ready=new Promise(resolve=>{resolveReady=resolve;});}
    resetReady();
    function setState(next){
      if(state===next)return;
      state=next;
      onStateChange(next);
    }
    const stats={drawn:0};
    function time(){
      return baseTime+(startedAt===null?0:(performance.now()-startedAt)/1000);
    }
    function startClock(){
      if(startedAt===null && visible && !document.hidden && !stopped)startedAt=performance.now();
    }
    function pauseClock(){
      if(startedAt!==null){baseTime=time();startedAt=null;}
    }
    function draw(t) {
      if(!portrait || !geo)return;
      const tick=Math.floor(t*30+1e-7);
      if(tick===frame)return;
      frame=tick;
      portrait.draw(t,timing);
      if(!card.classList.contains('hide-motion-label')){
        const {px,py,pw,ph,offset,photoWidth}=geo;
        // Material colours depend on the destination. Give the passes the current
        // portrait, photo margin, card border and gutter, then display only the delta.
        base.fillStyle='#101119';base.fillRect(0,0,nativeCanvas.width,nativeCanvas.height);
        base.fillStyle='#32364b';base.fillRect(px-offset-geo.pixelScale,py,photoWidth+2*geo.pixelScale,ph);
        base.fillStyle='#222536';base.fillRect(px-offset,py,photoWidth,ph);
        base.drawImage(portrait.canvas,px,py,pw,ph);
        label.composite(base,t,geo.labelBox);
      }
      stats.drawn++;
    }
    // Bounds in the 277 x 432 shop portrait. Across all 300 frames the median
    // visible label spans 214.51 units; the widest particle extent is 93.16..321.82.
    function projectLabel() {
      const slotBox=slot.getBoundingClientRect(), photoBox=photo.getBoundingClientRect();
      const w=slotBox.width, h=slotBox.height, photoWidth=photo.clientWidth;
      if(!w || !h || !photoWidth)return null;
      const scale=Math.min(2*atlasRegularTagWidth(photo)/214.51,photoWidth/(321.82-93.16));
      const left=photoBox.left+photo.clientLeft-slotBox.left;
      const right=Math.min(w*.96,left+photoWidth);
      const x=Math.max(left-93.16*scale,right-321.82*scale);
      const y=h*.05;
      function place(element,region) {
        const box={left:x+region.x*scale,top:y+region.y*scale,
          width:region.width*scale,height:region.height*scale};
        Object.assign(element.style,{left:box.left+'px',top:box.top+'px',
          width:box.width+'px',height:box.height+'px'});
        return box;
      }
      place(hit,{x:112.27,y:9.98,width:186.06,height:61.52});
      return {w,h,photoWidth,scale,place};
    }
    function resize(){
      if(media){media.resize();return;}
      const projection=projectLabel();
      if(!projection || !label)return;
      // A clipped top strip covers all painted particles of this prefab. The
      // shader's top scissor is at the portrait boundary, as in the R2 capture.
      const region={x:32,y:0,width:335,height:118};
      const box=projection.place(label.canvas,region);
      const dpr=Math.min(window.devicePixelRatio||1,3);
      nativeCanvas.width=Math.max(1,Math.round(box.width*dpr));
      nativeCanvas.height=Math.max(1,Math.round(box.height*dpr));
      const sx=nativeCanvas.width/box.width, sy=nativeCanvas.height/box.height;
      // Render the smaller label against the actual unscaled portrait under each pixel.
      geo={px:-box.left*sx,py:-box.top*sy,pw:projection.w*sx,ph:projection.h*sy,
        photoWidth:projection.photoWidth*sx,offset:(projection.photoWidth-projection.w)*sx/2,pixelScale:sx,
        labelBox:{x:-region.x*projection.scale*sx,y:-region.y*projection.scale*sy,width:277*projection.scale*sx}};
      frame=-1;
      if(visible)draw(time());
    }
    function tick(timestamp=performance.now()){
      raf=0;
      if(closed||stopped||!visible||document.hidden||backend==='loading'||backend==='static')return;
      const t=time();
      if(media){
        media.paint(t,!card.classList.contains('hide-motion-label'));
        stats.drawn=media.frames;
      }else if(portrait){
        draw(t);
        // A hardware-backed renderer can still be too slow. Sample a sustained
        // visible interval after warmup before switching away from authored draws.
        if(!slowStart){slowStart=timestamp;slowFrames=0;observedFrames=0;}
        observedFrames++;
        if(lastRAF && timestamp-lastRAF>48)slowFrames++;
        if(timestamp-slowStart>2500){
          const visibleRate=observedFrames*1000/(timestamp-slowStart);
          if((visibleRate<18 || slowFrames>=20) && !switching){
            switching=true;native().catch(()=>{switching=false;});
          }
          slowFrames=observedFrames=0;slowStart=timestamp;
        }
        lastRAF=timestamp;
      }
      raf=requestAnimationFrame(tick);
    }
    function covered(){return document.getElementById('viewer').open || document.getElementById('tagViewer').open;}
    function sync(){
      if(closed)return;
      if(!visible || document.hidden || stopped || covered() || (reducedMotion.matches && state!=='idle')){
        pauseClock();cancelAnimationFrame(raf);raf=0;media?.pause();
        slowStart=lastRAF=0;
        return;
      }
      if(state==='idle'){start();return;}
      if(backend==='loading'||backend==='static')return;
      startClock();
      if(!raf){media?.play(time());tick();}
    }
    function firstFrame(){
      card.classList.add('motion-ready');
      hit.hidden=false;
      sync();
      setState('ready');
      resolveReady(true);
    }
    function failed(){
      if(closed)return;
      pauseClock();
      cancelAnimationFrame(raf);raf=0;
      media?.dispose();media=null;
      portrait?.canvas.remove();label?.canvas.remove();
      portrait=null;label=null;frame=-1;slowStart=lastRAF=0;
      backend='static';
      card.classList.remove('motion-ready');
      hit.hidden=true;
      resolveReady(false);
      setState('error');
    }
    function getLayout(){
      if(!layoutInfo) {
        const load=fetch('media/15217-label-layout.json',{signal:lifetime.signal,cache:'no-store'}).then(r=>{
          if(!r.ok)throw Error('Thiếu vị trí nhãn');
          return r.json();
        });
        layoutInfo=load;
        load.catch(()=>{if(layoutInfo===load)layoutInfo=null;});
      }
      return layoutInfo;
    }
    async function native(){
      const [layout]=await Promise.all([getLayout(),script('assets/inline-media.js?v=rank-fit-1')]);
      if(closed)return;
      let next;
      next=await createCatalogMedia(slot,layout,projectLabel,lifetime.signal,()=>{
        if(next && media===next)failed();
      });
      const t=time();
      try{await next.seek(t);}catch(error){next.dispose();throw error;}
      if(closed){next.dispose();return;}
      media=next;
      next.attach();
      if(portrait){portrait.canvas.remove();label.canvas.remove();portrait=null;label=null;releaseLive();}
      backend=media.backend;
      if(!stopped && visible && !document.hidden && !covered() && !reducedMotion.matches)media.play(time());
      firstFrame();
    }
    async function start(){
      if(closed || state==='loading' || state==='ready')return;
      if(state==='error')resetReady();
      backend='loading';switching=false;
      setState('loading');
      try {
        if(prefersMedia()){
          try {await native();return;} catch { /* Try the authored renderer if native playback is unavailable. */ }
        }
        if(closed)return;
        const pair=await getLive();
        if(closed)return;
        ({portrait,label}=pair);
        portrait.canvas.className='motion-portrait-layer';
        label.canvas.className='motion-material-layer';
        slot.prepend(portrait.canvas,label.canvas);
        backend='webgl2';
        resize();
        draw(0);
        firstFrame();
      } catch(error){
        if(closed)return;
        try {if(prefersMedia())throw error;await native();}
        catch {failed();}
      }
    }
    const seen=new IntersectionObserver(entries=>{
      visible=entries[0].isIntersecting;sync();
    });
    const sizeObserver=new ResizeObserver(resize);
    const modals=new MutationObserver(sync);
    for(const id of ['viewer','tagViewer'])modals.observe(document.getElementById(id),{attributes:true,attributeFilter:['open']});
    seen.observe(photo);sizeObserver.observe(photo);
    document.addEventListener('visibilitychange',sync);
    reducedMotion.addEventListener('change',sync);
    hit.hidden=true;
    const api={media:{portrait:true,tag:true},get ready(){return ready;},get state(){return state;},stats,get backend(){return backend;},get time(){return time();},
      retry(){if(closed)return Promise.resolve(false);if(state==='error')start();return ready;},
      pause(){stopped=true;sync();},
      play(){stopped=false;sync();},
      seek(t){if(!Number.isFinite(t)||t<0)return;pauseClock();baseTime=t;frame=-1;
        const result=media?.seek(t);draw(t);sync();return result;},
      destroy(){closed=true;lifetime.abort();seen.disconnect();sizeObserver.disconnect();modals.disconnect();
        document.removeEventListener('visibilitychange',sync);reducedMotion.removeEventListener('change',sync);cancelAnimationFrame(raf);media?.dispose();resolveReady(false);}
    };
    card.atlasMotion=api;active=api;
    start();
    return api;
  }
  return {mount,clear(){active?.destroy();active=null;layoutInfo=null;releaseLive();}};
})();
