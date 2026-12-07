/* Play the compiled material with its saved uniforms and original texture inputs. */
export async function materialPlayer(canvas, packet, signal) {
  const gl=canvas.getContext("webgl2",{alpha:true,premultipliedAlpha:false,antialias:false,preserveDrawingBuffer:true});
  if (!gl) throw new Error("WebGL 2");
  const response=await fetch(packet.program,{signal});
  if (!response.ok) throw new Error("shader");
  const native=await response.json();
  const release=[];
  const cleanup=()=>{ for(const dispose of release.reverse()) dispose(); };
  try {
    const program=gl.createProgram();
    release.push(()=>gl.deleteProgram(program));
    for(const [index, code] of native.stages.entries()) {
      const shader=gl.createShader([gl.VERTEX_SHADER,gl.FRAGMENT_SHADER][index]);
      gl.shaderSource(shader,code); gl.compileShader(shader);
      const ok=gl.getShaderParameter(shader,gl.COMPILE_STATUS);
      const error=gl.getShaderInfoLog(shader);
      if(ok) gl.attachShader(program,shader);
      gl.deleteShader(shader);
      if(!ok) throw new Error(error);
    }
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    const pictures=new Map();
    const closePictures=()=>{
      for (const bitmap of pictures.values()) bitmap.close();
      pictures.clear();
    };
    release.push(closePictures);
    const loads=await Promise.allSettled(Object.entries(packet.textures).map(async ([key,t])=>{
      const res=await fetch(t.src,{signal});
      if(!res.ok) throw new Error(t.src);
      const bitmap=await createImageBitmap(await res.blob(),{imageOrientation:"flipY",premultiplyAlpha:"none",colorSpaceConversion:"none"});
      pictures.set(key,bitmap);
    }));
    signal.throwIfAborted();
    const failed=loads.find(result=>result.status==="rejected");
    if(failed) throw failed.reason;
    gl.useProgram(program);
    const vao=gl.createVertexArray(); release.push(()=>gl.deleteVertexArray(vao)); gl.bindVertexArray(vao);
    const buffer=gl.createBuffer(); release.push(()=>gl.deleteBuffer(buffer)); gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,0,0, 1,-1,1,0, -1,1,0,1, 1,1,1,1]),gl.STATIC_DRAW);
    for (const [name,offset] of [["in_POSITION0",0],["in_TEXCOORD0",8]]) {
      const loc=gl.getAttribLocation(program,name);
      if(loc>=0) {gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc,2,gl.FLOAT,false,16,offset);}
    }
    const tint=gl.getAttribLocation(program,"in_COLOR0");
    if(tint>=0) gl.vertexAttrib4f(tint,1,1,1,1);
    const identity=[1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
    const wraps=[gl.REPEAT,gl.CLAMP_TO_EDGE,gl.MIRRORED_REPEAT];
    const solid={black:[0,0,0,255],white:[255,255,255,255],bump:[128,128,255,255]};
    let tUnit=0,timeLoc;
    const textures=[];
    for (let i=0;i<gl.getProgramParameter(program,gl.ACTIVE_UNIFORMS);i++){
      const u=gl.getActiveUniform(program,i), loc=gl.getUniformLocation(program,u.name), name=u.name.replace(/\[0\]$/,"");
      if(name==="_Time") {timeLoc=loc; continue;}
      if(name==="hlslcc_mtx4x4unity_ObjectToWorld" || name==="hlslcc_mtx4x4unity_MatrixVP"){gl.uniform4fv(loc,identity);continue;}
      if(u.type===gl.SAMPLER_2D) {
        const t=packet.textures[name], texture=gl.createTexture();
        release.push(()=>gl.deleteTexture(texture)); textures.push(texture);
        gl.activeTexture(gl.TEXTURE0+tUnit);gl.bindTexture(gl.TEXTURE_2D,texture);
        if(t) gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,pictures.get(name));
        else {
          const pixel=solid[native.fallback[name]];
          if(!pixel) throw new Error("texture "+name);
          gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(pixel));
        }
        const uploadError=gl.getError();
        if(uploadError!==gl.NO_ERROR) throw new Error("Texture upload "+name+" ("+uploadError+")");
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,wraps[t?.wrap[0]??0]??gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,wraps[t?.wrap[1]??0]??gl.CLAMP_TO_EDGE);
        const filter=t?.filter===0?gl.NEAREST:gl.LINEAR;
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,filter);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,filter);
        gl.uniform1i(loc,tUnit++); continue;
      }
      const raw=packet.uniforms[name]??native.defaults[name];
      if(raw===undefined) throw new Error("uniform "+name);
      const values=Array.isArray(raw)?raw:[raw];
      const dims={[gl.FLOAT]:1,[gl.FLOAT_VEC2]:2,[gl.FLOAT_VEC3]:3,[gl.FLOAT_VEC4]:4}[u.type];
      if(!dims) throw new Error("uniform type "+name);
      gl["uniform"+dims+"fv"](loc,values.slice(0,dims));
    }
    // texImage2D has already uploaded the pixels to the GPU.
    closePictures();
    function render(seconds){
      gl.useProgram(program);gl.bindVertexArray(vao);gl.viewport(0,0,canvas.width,canvas.height);
      for(let i=0;i<textures.length;i++){gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,textures[i]);}
      gl.uniform4fv(timeLoc,[seconds/20,seconds,seconds*2,seconds*3]);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    }
    return {render,cleanup};
  } catch(error){cleanup();throw error;}
}
