/* Draw the original label passes over a copy of the card's current colour buffer. */
window.createInlineLabel = async function createDTLabel(packet) {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', {alpha:true, premultipliedAlpha:false, antialias:true, depth:false, stencil:false, preserveDrawingBuffer:true});
  if (!gl) throw new Error('WebGL 2 is required to render the label materials');

  const link = (vert, frag) => {
    const program = gl.createProgram();
    for (const [kind, text] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]]) {
      const shader = gl.createShader(kind);
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    return program;
  };
  const arrayBuffer = (target, data) => {
    const buffer = gl.createBuffer();
    gl.bindBuffer(target, buffer);
    gl.bufferData(target, data, gl.STATIC_DRAW);
    return buffer;
  };
  const texture = (wrapX, wrapY, filter) => {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapX);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrapY);
    return tex;
  };
  const imageTextures = new Map();
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  await Promise.all(Object.entries(packet.textures).map(async ([key, t]) => {
    const img = new Image();
    img.src = t.url;
    await img.decode();
    const wraps = [gl.REPEAT, gl.CLAMP_TO_EDGE, gl.MIRRORED_REPEAT];
    const tex = texture(wraps[t.settings[1]] || gl.REPEAT, wraps[t.settings[2]] || gl.REPEAT,
                        t.settings[0] === 0 ? gl.NEAREST : gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    imageTextures.set(key, tex);
  }));
  for (const [key, pixel] of [ ['white',[255,255,255,255]], ['bump',[128,128,255,255]] ]) {
    const tex = texture(gl.CLAMP_TO_EDGE, gl.CLAMP_TO_EDGE, gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(pixel));
    imageTextures.set(key, tex);
  }
  const meshes = {};
  for (const [key, mesh] of Object.entries(packet.meshes)) {
    meshes[key] = {position: arrayBuffer(gl.ARRAY_BUFFER, new Float32Array(mesh.vertices)),
                   uv: arrayBuffer(gl.ARRAY_BUFFER, new Float32Array(mesh.uv0)),
                   index: arrayBuffer(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(mesh.indices)),
                   count: mesh.indices.length};
  }
  const shaders = {};
  for (const [key, stages] of Object.entries(packet.programs)) {
    const p = link(...stages);
    const attributes = [];
    const uniforms = [];
    for (let i=0; i<gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES); ++i) {
      const a = gl.getActiveAttrib(p, i);
      attributes.push([a.name, gl.getAttribLocation(p,a.name)]);
    }
    for (let i=0; i<gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); ++i) {
      const u = gl.getActiveUniform(p, i);
      uniforms.push([u.name.replace('[0]',''), u.type, gl.getUniformLocation(p,u.name)]);
    }
    shaders[key] = {p, attributes, uniforms};
  }
  const copy = link(`#version 300 es
    out vec2 uv; void main(){uv=vec2((gl_VertexID<<1)&2, gl_VertexID&2);gl_Position=vec4(uv*2.-1.,0.,1.);}`,
    `#version 300 es
    precision highp float; in vec2 uv; uniform sampler2D background; out vec4 color;
    void main(){color=texture(background,uv);}`);
  const copyVAO=gl.createVertexArray(), materialVAO=gl.createVertexArray();
  const destination=texture(gl.CLAMP_TO_EDGE, gl.CLAMP_TO_EDGE, gl.NEAREST);
  const resolvedColor=texture(gl.CLAMP_TO_EDGE,gl.CLAMP_TO_EDGE,gl.NEAREST);
  const delta=link(`#version 300 es
    out vec2 uv; void main(){uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(uv*2.-1.,0.,1.);}`,
    `#version 300 es
    precision highp float; in vec2 uv; uniform sampler2D background; uniform sampler2D result; out vec4 color;
    void main(){
      vec3 bg=texture(background,uv).rgb;
      vec3 change=texture(result,uv).rgb-bg;
      vec3 need=max(change/max(1.-bg,vec3(1e-5)),-change/max(bg,vec3(1e-5)));
      float alpha=max(need.r,max(need.g,need.b));
      color=alpha>0.00001 ? vec4(clamp(bg+change/alpha,0.,1.),alpha) : vec4(0.);
    }`);
  const backgroundSampler=gl.getUniformLocation(delta,'background');
  const resultSampler=gl.getUniformLocation(delta,'result');

  const copySampler=gl.getUniformLocation(copy,'background');
  const factors=[gl.ZERO, gl.ONE, gl.DST_COLOR, gl.SRC_COLOR, gl.ONE_MINUS_DST_COLOR, gl.SRC_ALPHA,
                 gl.ONE_MINUS_SRC_COLOR, gl.DST_ALPHA, gl.ONE_MINUS_DST_ALPHA, gl.SRC_ALPHA_SATURATE, gl.ONE_MINUS_SRC_ALPHA];
  const base=[1/74,0,0,0, 0,1/37,0,0, 0,0,.0001,0, 2/74,-2.5/37,0,1];
  const unresolved=new Set();
  const drawFrame=(ctx, seconds, box) => {
    const W=ctx.canvas.width, H=ctx.canvas.height;
    if (canvas.width!==W || canvas.height!==H) {canvas.width=W;canvas.height=H;}
    gl.viewport(0,0,W,H);
    gl.bindVertexArray(copyVAO);
    gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST); gl.colorMask(true,true,true,true);
    gl.useProgram(copy); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,destination);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,ctx.canvas);
    gl.uniform1i(copySampler,0); gl.drawArrays(gl.TRIANGLES,0,3);

    const shop=packet.registration;
    const scale=box.width/shop.portraitWidth, native=scale*shop.scale;
    const left=box.x+(shop.tx-shop.portraitX)*scale, top=box.y+(shop.ty-shop.portraitY)*scale;
    const sx=512*native/W, sy=256*native/H;
    const vp=base.slice();
    vp[0]*=sx; vp[5]*=sy;
    vp[12]=base[12]*sx+(left*2/W+sx-1);
    vp[13]=base[13]*sy+(1-top*2/H-sy);
    gl.bindVertexArray(materialVAO); gl.enable(gl.BLEND);gl.frontFace(gl.CW);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0,0,W,Math.max(0, Math.min(H,H-Math.round(box.y))));
    const frame=((Math.floor(seconds*30+1e-7)%300)+300)%300;
    for (const [path, meshId, materialId, world, edits, color] of packet.frames[frame]) {
      const m=packet.materials[materialId], mesh=meshes[meshId];
      const {p, attributes, uniforms}=shaders[m.program];
      gl.useProgram(p);
      for(const [name,location] of attributes) {
        if(name==='in_POSITION0'||name==='in_TEXCOORD0') {
          const position=name==='in_POSITION0';
          gl.bindBuffer(gl.ARRAY_BUFFER, position?mesh.position:mesh.uv); gl.enableVertexAttribArray(location);
          gl.vertexAttribPointer(location,position?3:2,gl.FLOAT,false,0,0);
        } else {
          gl.disableVertexAttribArray(location);
          gl.vertexAttrib4fv(location,name==='in_COLOR0'?(color||[1,1,1,1]):[0,0,0,0]);
        }
      }
      const props={...m.parameters,_Time:[seconds/20,seconds,2*seconds,3*seconds],
          _ScreenParams:[W,H,1+1/W,1+1/H],hlslcc_mtx4x4unity_ObjectToWorld:world,
          hlslcc_mtx4x4unity_MatrixVP:vp,hlslcc_mtx4x4glstate_matrix_projection:vp};
      for(const [name,val] of Object.entries(edits)) {
        const [prop,ch]=name.split('.');
        if(!ch){props[prop]=val;continue;}
        const v=[...(props[prop]||[0,0,0,0])];v[Math.max('rgba'.indexOf(ch),'xyzw'.indexOf(ch))]=val;props[prop]=v;
      }
      let slot=0;
      for(const [name,type,location] of uniforms){
        if(type===gl.SAMPLER_2D) {
          gl.activeTexture(gl.TEXTURE0+slot);
          const key=m.samplers[name];
          gl.bindTexture(gl.TEXTURE_2D,imageTextures.get(key)||imageTextures.get('white'));
          gl.uniform1i(location,slot++); continue;
        }
        let v=props[name];
        if(v===undefined){unresolved.add(m.program+'/'+name);v=type===gl.FLOAT?0:[0,0,0,0];}
        if(type===gl.FLOAT)gl.uniform1f(location,v);
        else if(type===gl.FLOAT_VEC4)gl.uniform4fv(location,v);
        else if(type===gl.FLOAT_VEC3)gl.uniform3fv(location,v.slice(0,3));
        else if(type===gl.FLOAT_VEC2)gl.uniform2fv(location,v.slice(0,2));
        else throw Error('Unsupported original uniform '+name);
      }
      const [sr,dr,sa,da,,,mask]=m.rt0;
      gl.blendFuncSeparate(factors[sr],factors[dr],factors[sa],factors[da]);
      gl.colorMask(Boolean(mask&8),Boolean(mask&4),Boolean(mask&2),Boolean(mask&1));
      if(m.cull===2 || m.cull===1){gl.enable(gl.CULL_FACE);gl.cullFace(m.cull===2?gl.BACK:gl.FRONT);}
      else gl.disable(gl.CULL_FACE);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,mesh.index);
      gl.drawElements(gl.TRIANGLES,mesh.count,gl.UNSIGNED_SHORT,0);
    }
    gl.disable(gl.SCISSOR_TEST);
    // Encode the RGB change from the opaque destination as a transparent layer.
    // Source over the same destination recovers the original authored RGB. This
    // leaves the existing card border, grid gutter and neighboring hit areas intact.
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, resolvedColor);
    gl.copyTexImage2D(gl.TEXTURE_2D,0,gl.RGBA,0,0,W,H,0);
    gl.bindVertexArray(copyVAO);
    gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    gl.colorMask(true,true,true,true);
    gl.useProgram(delta);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,destination);
    gl.uniform1i(backgroundSampler,0); gl.uniform1i(resultSampler,1);
    gl.drawArrays(gl.TRIANGLES,0,3);
  };
  return {canvas,composite:drawFrame,dispose(){gl.getExtension('WEBGL_lose_context')?.loseContext();}};
};
