'use strict';
// An opaque destination can affect each game pass. This compact replay samples
// the original material output over three gray inputs for each colour channel.
function waitForCatalogVideo(video,event,signal){
  return new Promise((resolve,reject)=>{
    function finish(){
      video.removeEventListener(event,finish);
      signal.removeEventListener('abort',finish);
      if(signal.aborted)reject(signal.reason);else resolve();
    }
    if(signal.aborted){finish();return;}
    video.addEventListener(event,finish);
    signal.addEventListener('abort',finish);
  });
}
window.createCatalogMedia=async function createCatalogMedia(slot,layout,projectLabel,lifetime,onFailure) {
  const load=new AbortController(),videos=[];
  let player;
  function dispose(reason){
    if(load.signal.aborted)return;
    lifetime.removeEventListener('abort',disposeOnExit);
    load.abort(reason);
    player?.dispose();
    for(const video of videos){
      video.pause();video.removeAttribute('src');video.load();video.remove();
    }
  }
  function disposeOnExit(){dispose(lifetime.reason);}
  lifetime.throwIfAborted();
  lifetime.addEventListener('abort',disposeOnExit,{once:true});
  const makeVideo=(file,loop)=>{
    const video=document.createElement('video');video.className='motion-portrait-layer';
    video.muted=true;video.defaultMuted=true;video.playsInline=true;video.preload='auto';video.loop=loop;
    video.disablePictureInPicture=true;video.setAttribute('aria-hidden','true');
    videos.push(video);
    const ready=waitForCatalogVideo(video,'loadeddata',load.signal);
    video.addEventListener('error',()=>{
      AtlasHeroMedia.forget('media/'+file);
      dispose(Error('Không đọc được '+file));
      onFailure();
    },{signal:load.signal});
    AtlasHeroMedia.file('media/'+file).then(src=>{
      if(!load.signal.aborted)video.src=src;
    },error=>dispose(error));
    return ready;
  };
  try{
    await Promise.all([makeVideo('15218-intro.mp4',false),makeVideo('15218-portrait.mp4',true),
      makeVideo('15217-material.mp4?v=9100b473473a',true)]);
    load.signal.throwIfAborted();
    player=createCatalogPlayer(slot,layout,projectLabel,...videos,load.signal);
    return {...player,get frames(){return player.frames;},dispose};
  }catch(error){dispose(error);throw error;}
};
function createCatalogPlayer(slot,layout,projectLabel,intro,body,transfer,signal){
  const surface=document.createElement('canvas');
  surface.className='motion-material-layer';surface.setAttribute('aria-hidden','true');
  const topCutoff=Math.max(0,-layout.y/layout.height);
  let source=intro,playing=false,drawLabel,disposeGL,updateBox;
  let box;
  const gl=surface.getContext('webgl2',{alpha:true,premultipliedAlpha:false,antialias:false,depth:false});
  if(gl) {
    const program=gl.createProgram();
    function attach(type,text){
      const s=gl.createShader(type);gl.shaderSource(s,text);gl.compileShader(s);
      if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
      gl.attachShader(program,s);gl.deleteShader(s);
    }
    attach(gl.VERTEX_SHADER,`#version 300 es
      out vec2 uv; void main(){vec2 a=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
      uv=vec2(a.x,1.-a.y);gl_Position=vec4(2.*a-1.,0.,1.);}`);
    attach(gl.FRAGMENT_SHADER,`#version 300 es
      precision highp float;in vec2 uv;out vec4 color;
      uniform sampler2D portrait,material;
      uniform vec4 box;
      uniform vec3 margins;
      uniform float topCutoff;
      void main(){
        vec2 xy=box.xy+uv*box.zw;
        vec3 bg=vec3(16.,17.,25.)/255.;
        if(xy.y>=0. && xy.y<1.){
          if(xy.x>=-margins.x-margins.z && xy.x<1.+margins.y+margins.z)bg=vec3(50.,54.,75.)/255.;
          if(xy.x>=-margins.x && xy.x<1.+margins.y)bg=vec3(34.,37.,54.)/255.;
          if(xy.x>=0. && xy.x<1.)bg=texture(portrait,xy).rgb;
        }
        vec2 p=vec2(uv.x,clamp(uv.y,0.5/256.,1.-0.5/256.)/3.);
        vec3 dark=texture(material,p).rgb,mid=texture(material,p+vec2(0,1./3.)).rgb;
        vec3 bright=texture(material,p+vec2(0,2./3.)).rgb;
        vec3 result=mix(mix(dark,mid,bg*(255./128.)),mix(mid,bright,(bg-(128./255.))*(255./127.)),step(vec3(128./255.),bg));
        vec3 d=result-bg;vec3 needed=max(d/max(1.-bg,vec3(0.001)),-d/max(bg,vec3(.001)));
        float a=max(needed.r,max(needed.g,needed.b));
        color=(uv.y<topCutoff||xy.y<0.||a<.003)?vec4(0):vec4(clamp(bg+d/a,0.,1.),a);
      }`);
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const textures=[0,1].map(n=>{
      gl.activeTexture(gl.TEXTURE0+n);const tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);
      for(const [s,v] of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],
                             [gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])
        gl.texParameteri(gl.TEXTURE_2D,s,v);
      gl.uniform1i(gl.getUniformLocation(program,n?'material':'portrait'),n);
      return tex;
    });
    gl.uniform1f(gl.getUniformLocation(program,'topCutoff'),topCutoff);
    const boxUniform=gl.getUniformLocation(program,'box');
    updateBox=()=>gl.uniform4f(boxUniform,box.x,box.y,box.width,box.height);
    const margins=gl.getUniformLocation(program,'margins');
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
    drawLabel=(m,border)=>{
      for(const [i,v] of [source,transfer].entries()){
        gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,textures[i]);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,v);
      }
      gl.uniform3f(margins,m,m,border);gl.viewport(0,0,surface.width,surface.height);
      gl.drawArrays(gl.TRIANGLES,0,3);
    };
    disposeGL=()=>gl.getExtension('WEBGL_lose_context')?.loseContext();
  }else{
    // The same transfer planes also work in browsers without WebGL. Only the small
    // label area is read from the portrait and processed, at CSS-pixel resolution.
    const ctx=surface.getContext('2d',{willReadFrequently:true});
    const bands=document.createElement('canvas'), dst=document.createElement('canvas');
    const bx=bands.getContext('2d',{willReadFrequently:true}),dx=dst.getContext('2d',{willReadFrequently:true});
    drawLabel=(margin,border)=>{
      const w=surface.width,h=surface.height,count=w*h*4;
      if(bands.width!==w||bands.height!==3*h){bands.width=dst.width=w;bands.height=3*h;dst.height=h;}
      bx.drawImage(transfer,0,0,w,3*h);
      const samples=bx.getImageData(0,0,w,3*h).data;
      const x=-box.x/box.width*w,y=-box.y/box.height*h,pw=w/box.width,ph=h/box.height;
      dx.fillStyle='#101119';dx.fillRect(0,0,w,h);
      dx.fillStyle='#32364b';dx.fillRect(x-(margin+border)*pw,y,pw*(1+2*(margin+border)),ph);
      dx.fillStyle='#222536';dx.fillRect(x-margin*pw,y,pw*(1+2*margin),ph);
      dx.drawImage(source,x,y,pw,ph);
      const plane=dx.getImageData(0,0,w,h), bg=plane.data;
      for(let i=0;i<count;i+=4){
        if(Math.floor(i/4/w)+.5<Math.max(y,topCutoff*h)){bg[i+3]=0;continue;}
        let a=0;const previous=[bg[i],bg[i+1],bg[i+2]];
        for(let c=0;c<3;c++){
          const k=i+c,v=previous[c],z=samples[k+count];
          const value=v<128?samples[k]+(z-samples[k])*v/128:z+(samples[k+2*count]-z)*(v-128)/127;
          bg[k]=value;
          const d=bg[k]-v;a=Math.max(a,d/Math.max(1,255-v),-d/Math.max(1,v));
        }
        if(a>0)for(let c=0;c<3;c++)bg[i+c]=previous[c]+(bg[i+c]-previous[c])/a;
        bg[i+3]=a*255;
      }
      ctx.putImageData(plane,0,0);
    };
  }

  body.hidden=true;
  let margin=0,border=0,lastTick=-1,lastPeriod=-1,frames=0;
  function resize(){
    const p=projectLabel();
    if(!p)return;
    const bounds=p.place(surface,layout);
    box={x:bounds.left/p.w,y:bounds.top/p.h,width:bounds.width/p.w,height:bounds.height/p.h};
    const dpr=gl?Math.min(2,devicePixelRatio||1):1;
    surface.width=Math.max(1,Math.round(bounds.width*dpr));
    surface.height=Math.max(1,Math.round(bounds.height*dpr));
    updateBox?.();
    margin=(p.photoWidth-p.w)/(2*p.w);border=1/p.w;lastTick=-1;
  }
  function select(t){
    const next=t<5?intro:body;
    if(next===source)return false;
    source.pause();source.hidden=true;source=next;source.hidden=false;
    return true;
  }
  function setTime(video,t){
    if(Math.abs(t-video.currentTime)>.006)video.currentTime=Math.min(video.duration-.001,Math.max(0,t));
  }
  function synchronize(t,force=false){
    const changed=select(t), local=t<5?t:(t-5)%(301/30);
    if(force||changed)setTime(source,local);
    if(force)setTime(transfer,t%10);
    if(playing){
      if(source.paused)source.play().catch(()=>{});
      if(transfer.paused)transfer.play().catch(()=>{});
    }
  }
  function paint(t,enabled){
    synchronize(t);
    const tick=Math.floor(transfer.currentTime*30+1e-6),ptick=Math.floor(source.currentTime*30+1e-6);
    if(enabled&&box&&source.readyState>=2&&transfer.readyState>=2&&(tick!==lastTick||ptick!==lastPeriod)){
      drawLabel(margin,border);frames++;lastTick=tick;lastPeriod=ptick;
    }
  }
  function seek(t){
    signal.throwIfAborted();
    synchronize(t,true);
    const items=[source,transfer].filter(v=>v.seeking);
    return Promise.all(items.map(v=>waitForCatalogVideo(v,'seeked',signal)))
      .then(()=>{signal.throwIfAborted();lastTick=-1;paint(t,true);});
  }
  resize();
  return {get frames(){return frames;},backend:gl?'media-webgl2':'media-2d',resize,paint,seek,
    attach(){slot.prepend(intro,body,surface);},
    play(t){playing=true;synchronize(t,true);},pause(){playing=false;source.pause();transfer.pause();},
    dispose(){surface.remove();disposeGL?.();}};
}
