"use strict";
const ObjectStudy = (() => {
  const stage = document.getElementById("studyStage"),
    canvas = document.getElementById("globe"),
    chart = document.getElementById("figureChart"),
    photo = document.getElementById("photo");
  const cache = new Map(),
    waiting = new Map();
  let gl,
    program,
    uniforms = {},
    texture,
    ringTexture,
    attempted = false,
    current = null;
  let magnification = 1,
    yaw = 0.45,
    pitch = 0.08,
    panX = 0,
    panY = 0,
    last = 0,
    dirty = true,
    software = null;
  const fragment = `
    precision highp float;
    uniform vec2 size;
    uniform float zoom, turn, tilt, kind, ringed;
    uniform vec3 tint;
    uniform sampler2D surface,ringMap;
    float hash(vec3 p){p=fract(p*.3183099+vec3(.11,.43,.73));p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
    float noise3(vec3 p){vec3 i=floor(p), f=fract(p);f=f*f*(3.-2.*f);
      return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
                 mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}
    void main(){
      float radius=min(size.x*.34,size.y*.325)*zoom*(ringed>0.5?.61:1.);
      vec2 xy=(gl_FragCoord.xy-size*.5)/radius;
      float roll=ringed>0.5?-.34:-.19;
      vec2 p=mat2(cos(roll),-sin(roll),sin(roll),cos(roll))*xy;
      float rr=dot(p,p);float z=sqrt(max(0.,1.-rr));
      vec3 n=vec3(p.x,p.y*cos(tilt)+z*sin(tilt),z*cos(tilt)-p.y*sin(tilt));
      vec3 s=vec3(n.x*cos(turn)+n.z*sin(turn),n.y,n.z*cos(turn)-n.x*sin(turn));
      float disk=clamp((1.-sqrt(rr))*radius+.5,0.,1.);
      vec3 color=vec3(0.);
      if(disk>0.){
        if(kind>1.5){
          float cells=.49*noise3(s*13.)+.28*noise3(s*31.)+.15*noise3(s*69.)+.08*noise3(s*160.);
          float limb=.56+.44*pow(z,.54);color=tint*(.62+.55*cells)*limb;
        }else{
          vec2 uv=vec2(fract(.5+atan(s.x,s.z)/6.2831853),.5-asin(clamp(s.y,-1.,1.))/3.14159265);
          color=texture2D(surface,uv).rgb;
          float light=max(0.,dot(vec3(xy,z),normalize(vec3(-.73,.42,.68))));
          color*=kind>.5?.73+.39*z:.105+.98*pow(light,.76);
        }
      }
      float alpha=disk;
      if(ringed>.5){
        float open=clamp(.33+tilt*.38,.14,.66);
        float radial=length(vec2(p.x,p.y/open));
        if(radial>1.13 && radial<2.30 && (p.y<0. || rr>=1.)){
          vec4 band=texture2D(ringMap,vec2((radial-1.13)/1.17,.5));
          vec3 at=vec3(xy,-p.y*sqrt(1.-open*open)/open);
          vec3 lamp=normalize(vec3(-.73,.42,.68));
          float t=max(0.,-dot(at,lamp));
          float shade=mix(.38,1.,smoothstep(.94,1.04,length(at+t*lamp)));
          float a=band.a;
          vec3 rings=pow(band.rgb,vec3(.70))*1.25*shade;
          float sum=a+alpha*(1.-a);
          color=(rings*a+color*alpha*(1.-a))/max(.001,sum);alpha=sum;
        }
      }
      if(kind>.5 && rr>1.){
        float glow=.37*exp(-(sqrt(rr)-1.)*14.)+.055*exp(-(sqrt(rr)-1.)*3.);
        color=tint;alpha=max(alpha,glow);
      }
      gl_FragColor=vec4(color*alpha,alpha);
    }`;
  function init() {
    if (attempted) return;
    attempted = true;
    gl = canvas.getContext("webgl", {
      alpha: true,
      antialias: false,
      preserveDrawingBuffer: false,
      premultipliedAlpha: true,
      powerPreference: "low-power",
    });
    if (!gl) return;
    function shader(type, src) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(sh));
      return sh;
    }
    try {
      program = gl.createProgram();
      gl.attachShader(
        program,
        shader(gl.VERTEX_SHADER, "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}"),
      );
      gl.attachShader(program, shader(gl.FRAGMENT_SHADER, fragment));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS))
        throw Error(gl.getProgramInfoLog(program));
      gl.useProgram(program);
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const a = gl.getAttribLocation(program, "a");
      gl.enableVertexAttribArray(a);
      gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
      for (const key of [
        "size",
        "zoom",
        "turn",
        "tilt",
        "kind",
        "ringed",
        "tint",
        "surface",
        "ringMap",
      ])
        uniforms[key] = gl.getUniformLocation(program, key);
      texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        1,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        new Uint8Array([210, 210, 210, 255]),
      );
      ringTexture = gl.createTexture();
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, ringTexture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        1,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        new Uint8Array([175, 156, 129, 220]),
      );
      gl.uniform1i(uniforms.ringMap, 1);
      gl.uniform1i(uniforms.surface, 0);
      gl.activeTexture(gl.TEXTURE0);
    } catch (e) {
      console.warn("Using the software globe renderer.", String(e));
      program = null;
    }
  }
  function textureFor(id) {
    if (cache.has(id)) return Promise.resolve(cache.get(id));
    if (waiting.has(id)) return waiting.get(id).promise;
    let resolve, reject;
    const promise = new Promise((yes, no) => {
      resolve = yes;
      reject = no;
    });
    waiting.set(id, { promise, resolve, reject });
    const tag = document.createElement("script");
    tag.src = "assets/maps/" + id + ".js";
    tag.onload = () => tag.remove();
    tag.onerror = () => {
      tag.remove();
      waiting.delete(id);
      reject(Error("Missing surface map"));
    };
    document.head.append(tag);
    return promise;
  }
  window.loadAtlasMap = (id, url) => {
    const pending = waiting.get(id);
    if (!pending) return;
    const img = new Image();
    img.onload = () => {
      cache.set(id, img);
      waiting.delete(id);
      pending.resolve(img);
    };
    img.onerror = () => {
      waiting.delete(id);
      pending.reject(Error("Image decode failed"));
    };
    img.src = url;
  };
  function color(obj) {
    return [1, 3, 5].map((i) => parseInt(obj.tint.slice(i, i + 2), 16) / 255);
  }
  function softwareGlobe(obj) {
    // A pre-lit map supplies a portable portrait when hardware WebGL is unavailable.
    // The reference stays pannable at every zoom level.
    if (obj.body) {
      photo.src = "assets/plates/" + obj.plate + ".webp";
      return;
    }
    const c = document.createElement("canvas");
    c.width = c.height = 850;
    const ctx = c.getContext("2d"),
      sz = c.width,
      R = 310,
      im = ctx.createImageData(sz, sz),
      rgb = color(obj);
    for (let y = 0; y < sz; y++)
      for (let x = 0; x < sz; x++) {
        const u = (x - sz / 2) / R,
          v = (y - sz / 2) / R,
          r = Math.hypot(u, v),
          i = (y * sz + x) * 4;
        let value = 1,
          alpha;
        if (r <= 1) {
          const z = Math.sqrt(1 - r * r);
          const cell =
            Math.sin(x * 0.085 + 6 * Math.sin(y * 0.044)) * 0.037 +
            Math.sin(y * 0.19 + 3 * Math.cos(x * 0.091)) * 0.021;
          value = (0.72 + 0.28 * z) * (1 + cell);
          alpha = 1;
        } else alpha = 0.35 * Math.exp(-(r - 1) * 14) + 0.04 * Math.exp(-(r - 1) * 4);
        for (let k = 0; k < 3; k++) im.data[i + k] = rgb[k] * value * 255;
        im.data[i + 3] = 255 * alpha;
      }
    ctx.putImageData(im, 0, 0);
    photo.src = c.toDataURL();
  }
  function applyPhoto() {
    photo.style.transform = "translate(" + panX + "px," + panY + "px) scale(" + magnification + ")";
  }
  function open(obj) {
    current = obj;
    magnification = 1;
    yaw = 0.4;
    pitch = 0.08;
    panX = panY = 0;
    last = 0;
    dirty = true;
    software = false;
    photo.style.transform = "";
    photo.hidden = true;
    canvas.hidden = true;
    chart.hidden = true;
    document.getElementById("plateHalo").hidden = Boolean(obj.studyType);
    photo.alt = obj.name + " close-up";
    if (obj.figure) {
      chart.hidden = false;
      chart.setAttribute("aria-label", obj.name + " finder chart, north up and east left");
      return;
    }
    if (obj.studyType === "photo") {
      photo.src = "assets/plates/" + obj.plate + ".jpg";
      photo.hidden = false;
      return;
    }
    init();
    if (!program) {
      software = true;
      softwareGlobe(obj);
      photo.hidden = false;
      return;
    }
    const token = obj;
    if (!obj.body) {
      canvas.hidden = false;
      return;
    }
    // Keep a detailed reference visible while the texture is decoded.
    photo.src = "assets/plates/" + obj.plate + ".webp";
    photo.hidden = false;
    Promise.all([textureFor(obj.id), obj.id === "saturn" ? textureFor("rings") : null])
      .then(([im, rings]) => {
        if (current !== token || !program) return;
        if (rings) {
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, ringTexture);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, rings);
          gl.activeTexture(gl.TEXTURE0);
        }
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
        canvas.hidden = false;
        photo.hidden = true;
        dirty = true;
        requestAnimationFrame((now) => {
          if (current === token) draw(now, false);
        });
      })
      .catch(() => {
        if (current === token) {
          software = true;
          photo.hidden = false;
          canvas.hidden = true;
        }
      });
  }
  function isPlate() {
    return current && Boolean(current.studyType || software);
  }
  function drag(x, y) {
    if (isPlate()) {
      const b = stage.getBoundingClientRect();
      panX = Sky.clamp(panX + x, -b.width * magnification * 0.5, b.width * magnification * 0.5);
      panY = Sky.clamp(panY + y, -b.height * magnification * 0.5, b.height * magnification * 0.5);
      if (current.figure) dirty = true;
      else applyPhoto();
    } else {
      yaw -= (x * 0.008) / magnification;
      pitch = Sky.clamp(pitch + (y * 0.006) / magnification, -1.25, 1.25);
      dirty = true;
    }
  }
  function zoom(value) {
    magnification = Sky.clamp(value, 0.65, 6);
    if (isPlate() && !current.figure) applyPhoto();
    dirty = true;
  }
  function reset() {
    zoom(1);
    panX = panY = 0;
    pitch = 0.08;
    yaw = 0.4;
    applyPhoto();
    dirty = true;
  }
  function draw(now, playing) {
    if (current?.figure) {
      if (dirty) {
        const { width, height } = stage.getBoundingClientRect();
        const ratio = Math.min(devicePixelRatio || 1, 4096 / Math.max(width, height, 1));
        ConstellationChart.draw(chart, current.figure, { width, height, ratio, zoom: magnification, panX, panY });
        dirty = false;
      }
      return;
    }
    if (!current || isPlate() || canvas.hidden || !program) return;
    const r = stage.getBoundingClientRect(),
      dpr = Math.min(
        window.devicePixelRatio || 1,
        4096 / Math.max(1, r.width),
        4096 / Math.max(1, r.height),
      );
    const w = Math.max(1, Math.round(r.width * dpr)),
      h = Math.max(1, Math.round(r.height * dpr));
    if (w !== canvas.width || h !== canvas.height) {
      canvas.width = w;
      canvas.height = h;
      dirty = true;
    }
    if (!dirty && (!playing || now - last < 65)) return;
    if (playing && last) yaw += Math.min(100, now - last) * 0.000028;
    last = now;
    dirty = false;
    gl.viewport(0, 0, w, h);
    gl.uniform2f(uniforms.size, w, h);
    gl.uniform1f(uniforms.zoom, magnification);
    gl.uniform1f(uniforms.turn, yaw);
    gl.uniform1f(uniforms.tilt, pitch);
    gl.uniform1f(uniforms.kind, current.id === "sun" ? 1 : current.body ? 0 : 2);
    gl.uniform1f(uniforms.ringed, current.id === "saturn" ? 1 : 0);
    gl.uniform3fv(uniforms.tint, color(current));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    program = null;
    if (current && !current.studyType) {
      software = true;
      canvas.hidden = true;
      softwareGlobe(current);
      photo.hidden = false;
      applyPhoto();
    }
  });
  canvas.addEventListener("webglcontextrestored", () => {
    attempted = false;
    program = null;
    if (current) open(current);
  });
  function caption() {
    if (software && current?.body) return "Surface reference · Solar System Scope";
    return current?.caption || "";
  }
  new ResizeObserver(() => {
    if (current?.figure) {
      dirty = true;
      draw(performance.now(), false);
    }
  }).observe(stage);
  return {
    open,
    close() {
      current = null;
      canvas.hidden = true;
      chart.hidden = true;
    },
    drag,
    zoom,
    reset,
    draw,
    isPlate,
    caption,
    get zoomValue() {
      return magnification;
    },
  };
})();
