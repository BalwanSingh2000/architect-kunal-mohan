/* =====================================================================
   3D HERO — photoreal-style modern residence (source file)
   Build:  cd _src && npm install && npm run build
   Output: assets/js/hero3d.bundle.js  (loaded lazily by assets/js/hero3d.js)

   - Physically based sky (Sky) + procedural clouds, Day / Dusk
   - Bevelled, textured architecture with normal maps
   - Leaf-card trees (canopy, ashoka, palms, frangipani), instanced grass
     with wind, hedges, bougainvillea, boundary walls, neighbourhood + treeline
   - Bloom + vignette post-processing (desktop)
   - Camera: one fixed, photographic angle (no orbit). Intro = crane-down.
   All textures are generated in code — no image downloads.
   ===================================================================== */
import * as THREE from "three";
import { Sky } from "three/examples/jsm/objects/Sky.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

export default function init(canvas) {
  /* ---------------- settings ---------------- */
  const params = new URLSearchParams(location.search);
  const fixedT = params.has("t") ? parseFloat(params.get("t")) : null;     // ?t=9 freezes time (testing)
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const mobile = matchMedia("(max-width: 760px)").matches;                       // layout (framing)
  const lowPower = mobile || (navigator.hardwareConcurrency || 8) <= 4;           // quality
  const lowQ = params.get("q") === "high" ? false : params.get("q") === "low" ? true : lowPower;
  const Q = lowQ
    ? { grass: 7000, cards: 0.55, post: false, shadow: 1024, treeline: 110, oct: 3, ashoka: 7 }
    : { grass: 30000, cards: 1, post: true, shadow: 2048, treeline: 240, oct: 5, ashoka: 11 };
  const PARALLAX = true;   // set false for a completely still camera

  const C = (h) => new THREE.Color(h);
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const mix = (a, b, k) => a + (b - a) * k;
  const easeIO = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  const easeOut = (x) => 1 - Math.pow(1 - x, 4);
  let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const rr = (a, b) => a + rnd() * (b - a);

  /* ---------------- renderer ---------------- */
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !Q.post, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, lowQ ? 1.4 : 1.6));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 30000);
  const windU = { value: 0 };

  /* =================================================================
     PROCEDURAL TEXTURES
     ================================================================= */
  function canvas2d(size, transparent) {
    const c = document.createElement("canvas"); c.width = c.height = size;
    const g = c.getContext("2d"); if (!transparent) { g.fillStyle = "#000"; g.fillRect(0, 0, size, size); }
    return [c, g];
  }
  function toTex(c, srgb = true) {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; return t;
  }
  function normalFrom(c, strength = 3) {
    const s = c.width, src = c.getContext("2d").getImageData(0, 0, s, s).data;
    const [o, g] = canvas2d(s); const out = g.createImageData(s, s), d = out.data;
    const H = (x, y) => { x = (x + s) % s; y = (y + s) % s; const i = (y * s + x) * 4; return (src[i] * 0.3 + src[i + 1] * 0.59 + src[i + 2] * 0.11) / 255; };
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const dx = (H(x + 1, y) - H(x - 1, y)) * strength, dy = (H(x, y + 1) - H(x, y - 1)) * strength;
      const l = Math.hypot(dx, dy, 1), i = (y * s + x) * 4;
      d[i] = (-dx / l * 0.5 + 0.5) * 255; d[i + 1] = (dy / l * 0.5 + 0.5) * 255; d[i + 2] = (1 / l * 0.5 + 0.5) * 255; d[i + 3] = 255;
    }
    g.putImageData(out, 0, 0); return toTex(o, false);
  }
  function speckle(g, s, n, cols, rMin, rMax, a) {
    for (let i = 0; i < n; i++) { g.globalAlpha = a * rnd(); g.fillStyle = cols[i % cols.length]; const r = rr(rMin, rMax); g.fillRect(rnd() * s, rnd() * s, r, r); }
    g.globalAlpha = 1;
  }
  function blotch(g, s, n, col, a, rMin = 0.05, rMax = 0.22) {
    for (let i = 0; i < n; i++) {
      const x = rnd() * s, y = rnd() * s, r = s * rr(rMin, rMax), gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, col); gr.addColorStop(1, "rgba(0,0,0,0)"); g.globalAlpha = a; g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    g.globalAlpha = 1;
  }
  function surface(draw, size = 512, nStrength = 3) {
    const [c, g] = canvas2d(size); draw(g, size); return { map: toTex(c), normal: normalFrom(c, nStrength) };
  }

  const TX = {
    concrete: surface((g, s) => {
      g.fillStyle = "#d9d4ca"; g.fillRect(0, 0, s, s);
      blotch(g, s, 50, "rgba(160,150,135,1)", 0.06); blotch(g, s, 40, "rgba(255,255,250,1)", 0.07);
      speckle(g, s, 14000, ["#c2baad", "#ece8e0", "#a8a093"], 1, 2.2, 0.3);
      for (let i = 0; i < 26; i++) { const x = rnd() * s, w = rr(2, 9), gr = g.createLinearGradient(0, 0, 0, s * rr(0.2, 0.6)); gr.addColorStop(0, "rgba(110,100,88,.16)"); gr.addColorStop(1, "rgba(110,100,88,0)"); g.fillStyle = gr; g.fillRect(x, 0, w, s); }
      g.strokeStyle = "rgba(120,110,95,.22)"; g.lineWidth = 1.2; for (let y = s / 4; y < s; y += s / 4) { g.beginPath(); g.moveTo(0, y); g.lineTo(s, y); g.stroke(); }
      for (let x = s / 8; x < s; x += s / 4) for (let y = s / 8; y < s; y += s / 4) { g.fillStyle = "rgba(90,85,78,.35)"; g.beginPath(); g.arc(x, y, 2.2, 0, 7); g.fill(); }   // tie-holes
    }, 512, 2),
    stone: surface((g, s) => {
      g.fillStyle = "#1f1b17"; g.fillRect(0, 0, s, s);
      const rowH = s / 18;
      for (let y = 0; y < s; y += rowH) {
        let x = -rnd() * 80;
        while (x < s) {
          const w = rr(40, 150), v = rr(80, 132) | 0, warm = rr(0, 18) | 0;
          const gr = g.createLinearGradient(0, y, 0, y + rowH); gr.addColorStop(0, `rgb(${v + warm + 14},${v + 6},${v - 6})`); gr.addColorStop(1, `rgb(${v + warm - 14},${v - 20},${v - 30})`);
          g.fillStyle = gr; g.fillRect(x + 2, y + 2, w - 3, rowH - 3); x += w;
        }
      }
      speckle(g, s, 9000, ["#000", "#fff"], 1, 2, 0.16);
    }, 512, 6),
    wood: surface((g, s) => {
      const n = 6, h = s / n;
      for (let i = 0; i < n; i++) {
        const v = rnd() * 26;
        g.fillStyle = `rgb(${150 + v | 0},${98 + v * 0.7 | 0},${58 + v * 0.4 | 0})`; g.fillRect(0, i * h, s, h);
        for (let k = 0; k < 28; k++) { g.strokeStyle = `rgba(70,40,18,${rr(0.08, 0.3)})`; g.lineWidth = rr(0.5, 1.8); g.beginPath(); const yy = i * h + rnd() * h; g.moveTo(0, yy); g.bezierCurveTo(s * .3, yy + rr(-5, 5), s * .6, yy + rr(-5, 5), s, yy + rr(-3, 3)); g.stroke(); }
        g.fillStyle = "rgba(25,14,6,.7)"; g.fillRect(0, i * h, s, 2.5);
      }
    }, 512, 2.5),
    paving: surface((g, s) => {
      g.fillStyle = "#3f3a33"; g.fillRect(0, 0, s, s);
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
        const v = rr(176, 196) | 0; g.fillStyle = `rgb(${v},${v - 8},${v - 22})`; g.fillRect(i * s / 2 + 3, j * s / 2 + 3, s / 2 - 6, s / 2 - 6);
      }
      blotch(g, s, 30, "rgba(120,105,85,1)", 0.12); speckle(g, s, 9000, ["#8e877b", "#ddd6c9"], 1, 2, 0.35);
    }, 512, 3),
    lawn: surface((g, s) => {
      g.fillStyle = "#34431f"; g.fillRect(0, 0, s, s);
      blotch(g, s, 40, "rgba(85,105,45,1)", 0.3); blotch(g, s, 30, "rgba(22,30,14,1)", 0.35);
      for (let i = 0; i < 26000; i++) { const x = rnd() * s, y = rnd() * s, l = rr(2, 6); g.strokeStyle = rnd() > .5 ? "rgba(110,135,62,.5)" : "rgba(30,44,20,.6)"; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + rr(-1, 1), y - l); g.stroke(); }
    }, 512, 1.5),
    bark: surface((g, s) => {
      g.fillStyle = "#4a3b2f"; g.fillRect(0, 0, s, s);
      for (let i = 0; i < 260; i++) { g.strokeStyle = rnd() > .5 ? "rgba(25,18,12,.55)" : "rgba(120,105,90,.35)"; g.lineWidth = rr(1, 4); g.beginPath(); let x = rnd() * s; g.moveTo(x, 0); for (let y = 0; y < s; y += 32) { x += rr(-4, 4); g.lineTo(x, y); } g.stroke(); }
    }, 256, 5),
    hedge: surface((g, s) => {
      g.fillStyle = "#1d2a14"; g.fillRect(0, 0, s, s);
      for (let i = 0; i < 2600; i++) { const v = rnd(); g.fillStyle = `rgb(${40 + v * 50 | 0},${62 + v * 60 | 0},${26 + v * 25 | 0})`; g.save(); g.translate(rnd() * s, rnd() * s); g.rotate(rnd() * 7); g.beginPath(); g.ellipse(0, 0, rr(5, 9), rr(2.5, 4), 0, 0, 7); g.fill(); g.restore(); }
    }, 512, 4),
    plaster: surface((g, s) => {
      g.fillStyle = "#cfc6b8"; g.fillRect(0, 0, s, s); blotch(g, s, 40, "rgba(140,128,112,1)", 0.14); speckle(g, s, 9000, ["#b8ae9f", "#e4ddd2"], 1, 2, 0.4);
      for (let i = 0; i < 18; i++) { const x = rnd() * s, gr = g.createLinearGradient(0, 0, 0, s * .5); gr.addColorStop(0, "rgba(80,70,60,.18)"); gr.addColorStop(1, "rgba(80,70,60,0)"); g.fillStyle = gr; g.fillRect(x, 0, rr(3, 12), s); }
    }, 256, 2)
  };

  // alpha "leaf card" textures
  function leafCard(pal, n, flowers) {
    const s = 512, [c, g] = canvas2d(s, true);
    for (let i = 0; i < 10; i++) { g.strokeStyle = "rgba(60,45,30,.9)"; g.lineWidth = rr(1.5, 3); g.beginPath(); g.moveTo(s / 2, s / 2); g.lineTo(s / 2 + rr(-200, 200), s / 2 + rr(-200, 200)); g.stroke(); }
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * s * 0.44, x = s / 2 + Math.cos(a) * r, y = s / 2 + Math.sin(a) * r;
      const light = 0.62 + 0.5 * (1 - y / s) - 0.25 * (1 - r / (s * .44)) * 0.6, col = pal[(rnd() * pal.length) | 0];
      g.save(); g.translate(x, y); g.rotate(a + rr(-1, 1));
      const L = rr(16, 30); g.fillStyle = `rgb(${col[0] * light | 0},${col[1] * light | 0},${col[2] * light | 0})`;
      g.beginPath(); g.ellipse(0, 0, L, L * 0.36, 0, 0, 7); g.fill();
      g.strokeStyle = "rgba(20,30,10,.35)"; g.lineWidth = 1; g.beginPath(); g.moveTo(-L, 0); g.lineTo(L, 0); g.stroke();
      g.restore();
      if (flowers && rnd() < flowers.p) { const f = flowers.cols[(rnd() * flowers.cols.length) | 0]; g.fillStyle = f; for (let k = 0; k < 5; k++) { g.beginPath(); g.arc(x + rr(-9, 9), y + rr(-9, 9), rr(4, 8), 0, 7); g.fill(); } }
    }
    const t = toTex(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
  }
  const LEAF = {
    neem: leafCard([[70, 110, 45], [90, 128, 52], [58, 92, 38], [110, 140, 60]], 1100),
    ashoka: leafCard([[44, 78, 34], [56, 92, 40], [36, 64, 28]], 1200),
    shrub: leafCard([[66, 104, 44], [84, 120, 50], [52, 86, 36]], 900),
    bougain: leafCard([[60, 100, 40], [76, 116, 48]], 600, { p: 0.55, cols: ["#d0257a", "#e0388d", "#b81d6a", "#f04f9e"] }),
    frangi: leafCard([[66, 104, 44], [84, 122, 50]], 500, { p: 0.35, cols: ["#fbf6ea", "#fff3d6", "#f7e7b8"] }),
    flowers: leafCard([[66, 104, 44], [80, 118, 46]], 700, { p: 0.5, cols: ["#f2c230", "#f7d55a", "#ffffff", "#e9a51f"] })
  };
  const FROND = (() => {
    const s = 512, [c, g] = canvas2d(s, true);
    g.strokeStyle = "#6a5a32"; g.lineWidth = 6; g.beginPath(); g.moveTo(s / 2, s); g.lineTo(s / 2, 0); g.stroke();
    for (let y = s - 10; y > 4; y -= 7) {
      const k = y / s, L = (s * 0.48) * Math.sin(Math.PI * (1 - k) * 0.95 + 0.15), v = rr(0.8, 1.1);
      [-1, 1].forEach((side) => { g.strokeStyle = `rgb(${62 * v | 0},${104 * v | 0},${40 * v | 0})`; g.lineWidth = rr(4, 7); g.beginPath(); g.moveTo(s / 2, y); g.quadraticCurveTo(s / 2 + side * L * 0.5, y - L * 0.25, s / 2 + side * L, y - L * 0.15 + rr(-6, 6)); g.stroke(); });
    }
    const t = toTex(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
  })();
  const SILHOUETTE = (() => {
    const s = 256, [c, g] = canvas2d(s, true);
    g.fillStyle = "#2c2418"; g.fillRect(s / 2 - 5, s * 0.6, 10, s * 0.4);
    for (let i = 0; i < 320; i++) { const a = rnd() * 7, r = Math.sqrt(rnd()), x = s / 2 + Math.cos(a) * r * s * 0.42, y = s * 0.38 + Math.sin(a) * r * s * 0.32, v = rr(0.6, 1.1); g.fillStyle = `rgb(${48 * v | 0},${70 * v | 0},${36 * v | 0})`; g.beginPath(); g.arc(x, y, rr(6, 16), 0, 7); g.fill(); }
    const t = toTex(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
  })();
  const WINDOWS = (() => {
    const s = 256, [c, g] = canvas2d(s), [e, ge] = canvas2d(s);
    g.fillStyle = "#6d655b"; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) {
      const x = 12 + i * 41, y = 14 + j * 60, lit = rnd() < 0.45;
      g.fillStyle = lit ? "#e8c48a" : "#2a2e33"; g.fillRect(x, y, 26, 36);
      if (lit) { ge.fillStyle = rnd() < .5 ? "#ffcf8a" : "#ffe2b0"; ge.fillRect(x, y, 26, 36); }
    }
    return { map: toTex(c), emissive: toTex(e) };
  })();
  const MISC = {
    caustics: (() => { const [c, g] = canvas2d(256); g.strokeStyle = "rgba(255,255,255,.5)"; for (let i = 0; i < 70; i++) { g.lineWidth = rr(1, 3); g.beginPath(); let x = rnd() * 256, y = rnd() * 256; g.moveTo(x, y); for (let k = 0; k < 4; k++) { x += rr(-40, 40); y += rr(-40, 40); g.quadraticCurveTo(x + 20, y - 20, x, y); } g.stroke(); } return toTex(c); })(),
    shelves: (() => {
      const s = 512, [c, g] = canvas2d(s); const gr = g.createLinearGradient(0, 0, 0, s); gr.addColorStop(0, "#f6d7a6"); gr.addColorStop(1, "#b9874f"); g.fillStyle = gr; g.fillRect(0, 0, s, s);
      for (let x = 0; x < s; x += s / 6) { if ((x / (s / 6)) % 2 === 1) continue; g.fillStyle = "rgba(90,55,25,.9)"; g.fillRect(x, 0, s / 6 - 8, s); for (let y = 12; y < s; y += s / 4) { g.fillStyle = "#6b4321"; g.fillRect(x, y + s / 4 - 18, s / 6 - 8, 6); let bx = x + 4; while (bx < x + s / 6 - 18) { const bw = rr(6, 16), bh = rr(40, 80), v = rr(60, 140) | 0; g.fillStyle = `rgb(${v + 60},${v + 20},${v})`; g.fillRect(bx, y + s / 4 - 18 - bh, bw, bh); bx += bw + 2; } } }
      const rg = g.createRadialGradient(s * .6, s * .3, 10, s * .6, s * .3, s * .7); rg.addColorStop(0, "rgba(255,240,210,.45)"); rg.addColorStop(1, "rgba(0,0,0,.25)"); g.fillStyle = rg; g.fillRect(0, 0, s, s); return toTex(c);
    })(),
    art: (() => { const s = 256, [c, g] = canvas2d(s); g.fillStyle = "#e9e1d3"; g.fillRect(0, 0, s, s); g.fillStyle = "#b48a4e"; g.beginPath(); g.arc(s * .38, s * .45, s * .22, 0, 7); g.fill(); g.fillStyle = "#2b2620"; g.fillRect(s * .55, s * .2, s * .12, s * .6); return toTex(c); })(),
    glow: (() => { const s = 128, [c, g] = canvas2d(s, true); const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(.2, "rgba(255,255,255,.5)"); gr.addColorStop(.55, "rgba(255,255,255,.1)"); gr.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = gr; g.fillRect(0, 0, s, s); return toTex(c, false); })()
  };

  /* =================================================================
     SKY, CLOUDS, ENVIRONMENT
     ================================================================= */
  const MODES = {
    dusk: { sun: V(-0.34, 0.022, -0.94).normalize(), turb: 9, ray: 3.2, mie: 0.004, g: 0.9, exp: 0.5 },
    day: { sun: V(-0.55, 0.78, 0.30).normalize(), turb: 3.5, ray: 1.2, mie: 0.003, g: 0.8, exp: 0.44 }
  };
  function setSky(sk, m, k) {   // k: 1 = dusk, 0 = day
    const u = sk.material.uniforms, A = MODES.day, B = MODES.dusk;
    u.turbidity.value = mix(A.turb, B.turb, k); u.rayleigh.value = mix(A.ray, B.ray, k);
    u.mieCoefficient.value = mix(A.mie, B.mie, k); u.mieDirectionalG.value = mix(A.g, B.g, k);
    u.sunPosition.value.copy(A.sun).lerp(B.sun, k).normalize();
  }
  const sky = new Sky(); sky.scale.setScalar(20000); sky.renderOrder = -2; scene.add(sky);

  const cloudMat = new THREE.ShaderMaterial({
    uniforms: { sunDir: { value: V(0, 1, 0) }, litCol: { value: C(0xffffff) }, darkCol: { value: C(0x888888) }, uTime: windU, coverage: { value: 0.52 }, opacity: { value: 0.9 } },
    defines: { OCT: Q.oct },
    vertexShader: "varying vec3 vDir; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vDir = w.xyz - cameraPosition; gl_Position = projectionMatrix*viewMatrix*w; }",
    fragmentShader: `uniform vec3 sunDir, litCol, darkCol; uniform float uTime, coverage, opacity; varying vec3 vDir;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float noise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.0-2.0*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),u.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x), u.y); }
      float fbm(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<OCT;i++){ v+=a*noise(p); p=p*2.03+vec2(1.7,9.2); a*=0.5; } return v; }
      void main(){
        vec3 d = normalize(vDir); if(d.y < 0.0) discard;
        vec2 uv = d.xz/(d.y+0.10)*0.9 + vec2(uTime*0.006, uTime*0.002);
        uv.y *= 2.2;                                   // stretched, stratocumulus-like
        float n = fbm(uv*1.4);
        float dens = smoothstep(coverage, coverage+0.30, n);
        vec2 toSun = normalize(sunDir.xz+1e-4)*0.06;
        float shade = fbm(uv*1.4 + toSun);
        float sunAmt = pow(max(dot(d, normalize(sunDir)), 0.0), 6.0);
        float lit = clamp(0.45 + (n - shade)*6.0 + sunAmt*1.2, 0.0, 1.4);
        vec3 col = mix(darkCol, litCol, lit);
        float fade = smoothstep(0.0, 0.10, d.y) * (1.0 - smoothstep(0.55, 0.95, d.y)*0.6);
        gl_FragColor = vec4(col, dens*fade*opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide, transparent: true, depthWrite: false
  });
  const clouds = new THREE.Mesh(new THREE.SphereGeometry(15000, 32, 16), cloudMat); clouds.renderOrder = -1; scene.add(clouds);

  const pmrem = new THREE.PMREMGenerator(renderer);
  function envFor(k) {
    const s = new THREE.Scene(), sk = new Sky(); sk.scale.setScalar(60); setSky(sk, null, k); s.add(sk);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(40, 24), new THREE.MeshBasicMaterial({ color: k ? 0x1a1510 : 0x55603f }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -2; s.add(ground);
    const rt = pmrem.fromScene(s, 0.03); return rt.texture;
  }
  const ENV = { dusk: envFor(1), day: envFor(0) };
  scene.environment = ENV.dusk;
  scene.fog = new THREE.Fog(0x8a5a40, 60, 260);

  /* ---------------- lights ---------------- */
  const hemi = new THREE.HemisphereLight(0x8090b0, 0x2a2018, 0.6); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffa060, 2); sun.castShadow = true;
  sun.shadow.mapSize.set(Q.shadow, Q.shadow);
  Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, near: 1, far: 260 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; sun.shadow.radius = 3;
  scene.add(sun, sun.target);

  /* =================================================================
     MATERIALS
     ================================================================= */
  function surfMat(tx, tile, o = {}) {
    const map = tx.map.clone(), normal = tx.normal.clone();
    [map, normal].forEach((t) => { t.repeat.set(1 / tile, 1 / tile); t.needsUpdate = true; });
    return new THREE.MeshStandardMaterial(Object.assign({ map, normalMap: normal, normalScale: new THREE.Vector2(0.8, 0.8), roughness: 0.85 }, o));
  }
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const M = {
    lawn: surfMat(TX.lawn, 5, { roughness: 1 }),
    concrete: surfMat(TX.concrete, 3.2, { roughness: 0.82 }),
    stone: surfMat(TX.stone, 2.2, { roughness: 0.8, normalScale: new THREE.Vector2(1.4, 1.4) }),
    paving: surfMat(TX.paving, 1.8, { roughness: 0.7 }),
    deck: surfMat(TX.wood, 1.4, { roughness: 0.62 }),
    floor: surfMat(TX.wood, 1.2, { roughness: 0.35 }),
    wood: surfMat(TX.wood, 1.0, { roughness: 0.5 }),
    doorWood: surfMat(TX.wood, 0.9, { color: 0x8a5a36, roughness: 0.45 }),
    fins: surfMat(TX.wood, 0.8, { color: 0xd9b08a, roughness: 0.6 }),
    bark: surfMat(TX.bark, 1.2, { roughness: 1 }),
    hedge: surfMat(TX.hedge, 1.2, { roughness: 1, normalScale: new THREE.Vector2(1.6, 1.6) }),
    boundary: surfMat(TX.plaster, 2.5, { roughness: 0.95 }),
    plaster: std({ color: 0xece2d2, roughness: 0.95 }),
    roof: std({ color: 0x23201d, roughness: 0.6 }),
    metal: std({ color: 0x161616, roughness: 0.32, metalness: 0.85 }),
    brass: std({ color: 0xb48a4e, roughness: 0.3, metalness: 1 }),
    fabric: std({ color: 0x6f5e4f, roughness: 1 }),
    fabric2: std({ color: 0xd8ccb8, roughness: 1 }),
    cushion: std({ color: 0xefe9de, roughness: 1 }),
    rug: std({ color: 0xb9a88f, roughness: 1 }),
    white: std({ color: 0xf0ece4, roughness: 0.3 }),
    pot: std({ color: 0x5a524a, roughness: 0.85 }),
    art: std({ map: MISC.art, roughness: 0.9 }),
    curtain: std({ color: 0xf3ede2, roughness: 1, transparent: true, opacity: 0.82, side: THREE.DoubleSide }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0xb8ccd0, roughness: 0.02, metalness: 0, transparent: true, opacity: 0.18, envMapIntensity: 2.4, depthWrite: false, side: THREE.DoubleSide }),
    water: new THREE.MeshPhysicalMaterial({ color: 0x0c5866, roughness: 0.02, clearcoat: 1, envMapIntensity: 1.6, emissive: 0x2bc2d6, emissiveMap: MISC.caustics, emissiveIntensity: 0 }),
    poolIn: std({ color: 0x1c7f8c, emissive: 0x1aa3b5, emissiveIntensity: 0 }),
    shelves: new THREE.MeshBasicMaterial({ map: MISC.shelves, color: 0x000000, toneMapped: true }),
    bulb: new THREE.MeshBasicMaterial({ color: 0x000000 }),
    cove: new THREE.MeshBasicMaterial({ color: 0x000000 }),
    neighbour: std({ map: WINDOWS.map, emissiveMap: WINDOWS.emissive, emissive: 0xffc888, emissiveIntensity: 0, roughness: 0.9 }),
    line: new THREE.LineBasicMaterial({ color: 0xd2ad74, transparent: true, opacity: 0, depthWrite: false })
  };
  MISC.caustics.repeat.set(2, 1.2);

  /* =================================================================
     BUILD HELPERS
     ================================================================= */
  const world = new THREE.Group(); scene.add(world);
  const blue = new THREE.Group(); world.add(blue);
  const parts = [];   // { pivot, delay, uniform? }

  function worldUV(geo, ox, oy, oz) {
    const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
      const x = p.getX(i) + ox, y = p.getY(i) + oy, z = p.getZ(i) + oz;
      if (ay >= ax && ay >= az) uv.setXY(i, x, z); else if (ax >= az) uv.setXY(i, z, y); else uv.setXY(i, x, y);
    }
    uv.needsUpdate = true;
  }
  function box(w, h, d, x, y, z, mat, o = {}) {
    const r = o.round === undefined ? Math.min(0.035, w / 4, h / 4, d / 4) : o.round;
    const geo = r > 0.004 ? new RoundedBoxGeometry(w, h, d, 2, r) : new THREE.BoxGeometry(w, h, d);
    worldUV(geo, x, y, z);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = o.cast !== false; mesh.receiveShadow = true;
    if (o.rot) mesh.rotation.set(o.rot[0], o.rot[1], o.rot[2]);
    const pivot = new THREE.Group(); pivot.position.set(x, y - h / 2, z); mesh.position.y = h / 2; pivot.add(mesh);
    (o.parent || world).add(pivot);
    if (o.delay !== undefined) parts.push({ pivot, delay: o.delay });
    if (o.edges) { const e = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, d)), M.line); e.position.set(x, y, z); blue.add(e); }
    return mesh;
  }
  function outline(w, h, d, x, y, z) { const e = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, d)), M.line); e.position.set(x, y, z); blue.add(e); }
  function group(delay, baseY = 0, uniform = false) {
    const pivot = new THREE.Group(); pivot.position.y = baseY; world.add(pivot);
    const inner = new THREE.Group(); inner.position.y = -baseY; pivot.add(inner);
    parts.push({ pivot, delay, uniform }); return inner;
  }
  const glows = [], lamps = [];
  function glow(x, y, z, scale, hex, grp, max = 1, parent = world) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: MISC.glow, color: hex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0 }));
    s.position.set(x, y, z); s.scale.setScalar(scale); parent.add(s); glows.push({ s, grp, max }); return s;
  }
  function lamp(hex, max, dist, x, y, z, grp, parent = world) {
    const l = new THREE.PointLight(hex, 0, dist, 2); l.position.set(x, y, z); parent.add(l); lamps.push({ l, grp, max }); return l;
  }

  /* ---------------- foliage system (leaf cards) ---------------- */
  const leafMats = new Map();
  function windify(mat, amt) {
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = windU;
      sh.vertexShader = "uniform float uTime;\n" + sh.vertexShader.replace("#include <begin_vertex>",
        `#include <begin_vertex>
         float wk = smoothstep(0.5, 4.0, position.y) * ${amt.toFixed(3)};
         transformed.x += sin(uTime*1.4 + position.y*0.8 + position.z*0.6) * wk;
         transformed.z += cos(uTime*1.1 + position.x*0.7) * wk * 0.7;`);
      sh.fragmentShader = sh.fragmentShader.replace("normal *= faceDirection;", "");
    };
  }
  function leafMat(tex) {
    if (leafMats.has(tex)) return leafMats.get(tex);
    const m = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.82, vertexColors: true });
    windify(m, 0.05);
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex, alphaTest: 0.45 });
    leafMats.set(tex, { m, depth }); return { m, depth };
  }
  // cards: [{p:Vector3, s:size}] ; center for spherical normals
  function foliageMesh(cards, tex, center, tint = 1, normalUp = 0.35) {
    const geos = [], q = new THREE.Quaternion(), e = new THREE.Euler(), mtx = new THREE.Matrix4(), col = new THREE.Color();
    cards.forEach((c) => {
      const g = new THREE.PlaneGeometry(c.s, c.s);
      e.set(rnd() * Math.PI, rnd() * Math.PI * 2, rnd() * Math.PI); q.setFromEuler(e);
      mtx.compose(c.p, q, V(1, 1, 1)); g.applyMatrix4(mtx);
      const n = c.p.clone().sub(center).normalize(); n.y += normalUp; n.normalize();
      const na = g.attributes.normal; for (let i = 0; i < na.count; i++) na.setXYZ(i, n.x, n.y, n.z);
      const shade = (0.65 + 0.45 * clamp((c.p.y - center.y) / (c.r || 2) * 0.5 + 0.5)) * tint * rr(0.85, 1.1);
      col.setRGB(shade * rr(0.94, 1.04), shade, shade * rr(0.88, 1.0));
      const ca = new Float32Array(na.count * 3); for (let i = 0; i < na.count; i++) { ca[i * 3] = col.r; ca[i * 3 + 1] = col.g; ca[i * 3 + 2] = col.b; }
      g.setAttribute("color", new THREE.BufferAttribute(ca, 3));
      geos.push(g);
    });
    const { m, depth } = leafMat(tex);
    const mesh = new THREE.Mesh(mergeGeometries(geos), m);
    mesh.customDepthMaterial = depth; mesh.castShadow = true; mesh.receiveShadow = true; return mesh;
  }
  function branchMesh(segs, mat) {
    const geos = [], up = V(0, 1, 0), q = new THREE.Quaternion(), mtx = new THREE.Matrix4();
    segs.forEach(([a, b, r0, r1]) => {
      const dir = b.clone().sub(a), len = dir.length(); const g = new THREE.CylinderGeometry(r1, r0, len, 7, 1);
      q.setFromUnitVectors(up, dir.normalize()); mtx.compose(a.clone().add(b).multiplyScalar(0.5), q, V(1, 1, 1)); g.applyMatrix4(mtx); geos.push(g);
    });
    const mesh = new THREE.Mesh(mergeGeometries(geos), mat); mesh.castShadow = true; mesh.receiveShadow = true; return mesh;
  }
  const nCards = (n) => Math.max(6, Math.round(n * Q.cards));

  function canopyTree(x, z, s, delay, tex = LEAF.neem, flowersTex = null) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rnd() * 6.28;
    const segs = [], tips = [], H = 3.2 * s, lean = V(rr(-.3, .3), 0, rr(-.3, .3));
    const top = V(lean.x, H, lean.z); segs.push([V(0, 0, 0), top, 0.26 * s, 0.18 * s]);
    const limbs = 4 + (rnd() * 2 | 0);
    for (let i = 0; i < limbs; i++) {
      const a = i / limbs * 6.28 + rr(-.4, .4), out = rr(1.6, 2.6) * s, end = top.clone().add(V(Math.cos(a) * out, rr(1.2, 2.2) * s, Math.sin(a) * out));
      segs.push([top, end, 0.16 * s, 0.08 * s]);
      for (let k = 0; k < 2; k++) { const b2 = end.clone().add(V(Math.cos(a + rr(-.9, .9)) * rr(.8, 1.4) * s, rr(.6, 1.2) * s, Math.sin(a + rr(-.9, .9)) * rr(.8, 1.4) * s)); segs.push([end, b2, 0.07 * s, 0.03 * s]); tips.push(b2); }
      tips.push(end);
    }
    g.add(branchMesh(segs, M.bark));
    const center = V(top.x, H + 1.9 * s, top.z), cards = [];
    tips.forEach((t) => { for (let i = 0; i < nCards(16); i++) cards.push({ p: t.clone().add(V(rr(-1, 1), rr(-.6, .9), rr(-1, 1)).multiplyScalar(1.25 * s)), s: rr(1.3, 2.0) * s, r: 2.6 * s }); });
    for (let i = 0; i < nCards(30); i++) { const a = rnd() * 6.28, r = Math.sqrt(rnd()) * 2.6 * s; cards.push({ p: center.clone().add(V(Math.cos(a) * r, rr(-1.2, 1.4) * s, Math.sin(a) * r)), s: rr(1.4, 2.1) * s, r: 2.6 * s }); }
    g.add(foliageMesh(cards, tex, center));
    if (flowersTex) { const fc = cards.filter(() => rnd() < 0.35).map((c) => ({ p: c.p.clone().add(V(rr(-.3, .3), .2, rr(-.3, .3))), s: c.s * 0.8, r: c.r })); g.add(foliageMesh(fc, flowersTex, center)); }
    world.add(g); parts.push({ pivot: g, delay, uniform: true }); return g;
  }
  function ashokaTree(x, z, s, delay) {
    const g = new THREE.Group(); g.position.set(x, 0, z);
    const H = rr(7, 9) * s; g.add(branchMesh([[V(0, 0, 0), V(0, H, 0), 0.16 * s, 0.05 * s]], M.bark));
    const cards = [], center = V(0, H * 0.55, 0);
    for (let i = 0; i < nCards(110); i++) {
      const y = rr(1.0, H + 0.4), k = 1 - y / (H + 0.6), r = (0.35 + 1.05 * Math.sin(Math.min(1, k * 1.15) * Math.PI * 0.85)) * s * rnd() ** 0.5, a = rnd() * 6.28;
      cards.push({ p: V(Math.cos(a) * r, y, Math.sin(a) * r), s: rr(0.9, 1.4) * s, r: H * 0.5 });
    }
    g.add(foliageMesh(cards, LEAF.ashoka, center, 0.95, 0.15));
    world.add(g); parts.push({ pivot: g, delay, uniform: true }); return g;
  }
  function palm(x, z, s, delay) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rnd() * 6.28;
    const H = rr(6.5, 8.5) * s, bend = rr(0.6, 1.4) * s, segs = [], pts = [];
    for (let i = 0; i <= 10; i++) { const k = i / 10; pts.push(V(bend * k * k, H * k, 0)); }
    for (let i = 0; i < 10; i++) segs.push([pts[i], pts[i + 1], (0.24 - 0.08 * i / 10) * s, (0.24 - 0.08 * (i + 1) / 10) * s]);
    const trunk = branchMesh(segs, M.bark); g.add(trunk);
    const crown = pts[10], geos = [], N = 16;
    for (let i = 0; i < N; i++) {
      const L = rr(3.0, 3.6) * s, W = rr(1.1, 1.4) * s, fg = new THREE.PlaneGeometry(W, L, 1, 10);
      fg.translate(0, L / 2, 0);
      const droop = i < 4 ? rr(0.05, 0.25) : rr(0.5, 1.1);
      const p = fg.attributes.position;
      for (let v = 0; v < p.count; v++) { const y = p.getY(v), k = y / L; p.setZ(v, -droop * L * k * k); p.setX(v, p.getX(v) * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, k * 1.05)))); }
      fg.rotateX(-rr(0.35, 0.75)); fg.rotateY(i / N * 6.28 + rr(-.2, .2)); fg.translate(crown.x, crown.y, crown.z);
      fg.computeVertexNormals();
      const na = fg.attributes.normal; for (let v = 0; v < na.count; v++) { const nn = V(p.getX(v) - crown.x, 1.2, p.getZ(v) - crown.z).normalize(); na.setXYZ(v, nn.x, nn.y, nn.z); }
      const ca = new Float32Array(p.count * 3).fill(rr(0.55, 0.72)); fg.setAttribute("color", new THREE.BufferAttribute(ca, 3));
      geos.push(fg);
    }
    const { m, depth } = leafMat(FROND); const fr = new THREE.Mesh(mergeGeometries(geos), m); fr.customDepthMaterial = depth; fr.castShadow = true; g.add(fr);
    world.add(g); parts.push({ pivot: g, delay, uniform: true }); return g;
  }
  function shrub(x, z, s, delay, tex = LEAF.shrub, y0 = 0) {
    const cards = [], c = V(x, y0 + 0.45 * s, z);
    for (let i = 0; i < nCards(22); i++) { const a = rnd() * 6.28, r = Math.sqrt(rnd()) * 0.7 * s; cards.push({ p: c.clone().add(V(Math.cos(a) * r, rr(-.35, .45) * s, Math.sin(a) * r)), s: rr(0.6, 0.95) * s, r: 0.7 * s }); }
    const mesh = foliageMesh(cards, tex, c); world.add(mesh); parts.push({ pivot: mesh, delay, uniform: true }); return mesh;
  }
  function hedge(x, z, w, d, h, delay, rotY = 0) {
    const inner = group(delay, 0);
    const core = box(w, h, d, x, h / 2, z, M.hedge, { parent: inner, round: Math.min(0.18, h / 3) });
    const cards = [], c = V(x, h / 2, z);
    for (let i = 0; i < nCards(w * d * 18 + w * 14); i++) { const px = x + rr(-w / 2, w / 2), pz = z + rr(-d / 2, d / 2), top = rnd() < 0.5; cards.push({ p: V(top ? px : px, top ? h + rr(-.1, .08) : rr(0.15, h), top ? pz : z + (rnd() < .5 ? -1 : 1) * d / 2), s: rr(0.35, 0.55), r: h }); }
    inner.add(foliageMesh(cards, LEAF.shrub, c, 0.85)); return core;
  }

  /* =================================================================
     SITE
     ================================================================= */
  const lawn = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), M.lawn);
  worldUV(lawn.geometry.rotateX(-Math.PI / 2), 0, 0, 0); lawn.receiveShadow = true; world.add(lawn);
  const grid = new THREE.GridHelper(70, 70, 0xd2ad74, 0xd2ad74);
  grid.material.transparent = true; grid.material.opacity = 0; grid.material.depthWrite = false; grid.position.y = 0.03; world.add(grid);

  const D = { plinth: 1.0, gf: 1.35, core: 1.55, slab: 1.9, up: 2.2, roof: 2.55, details: 2.75, interior: 2.6, land: 2.85 };

  box(17, 0.4, 11.2, -0.5, 0.2, 0.6, M.paving, { delay: D.plinth, edges: true });
  // stepping-stone entry path
  for (let z = 6.9, i = 0; z < 20; z += 1.05, i++) box(1.9, 0.08, 0.8, -2.5 + (i % 2 ? 0.08 : -0.08), 0.04, z, M.paving, { delay: D.plinth + i * 0.02, cast: false });
  // pool deck + pool + loungers
  box(10, 0.3, 7, 6, 0.15, 8.1, M.deck, { delay: D.plinth + .1, edges: true });
  box(6.5, 0.06, 3.7, 5.2, 0.33, 7.2, M.paving, { delay: D.plinth + .1, cast: false, round: 0.01 });
  const water = box(6.0, 0.04, 3.2, 5.2, 0.375, 7.2, M.water, { delay: D.plinth + .15, cast: false, round: 0 });
  box(5.9, 0.02, 0.05, 5.2, 0.36, 8.78, M.poolIn, { delay: D.plinth + .15, cast: false, round: 0 });
  [3.4, 5.2].forEach((x, i) => {
    const L = group(D.details + .1 + i * .05, 0.3);
    box(0.75, 0.22, 1.9, x, 0.45, 10.4, M.wood, { parent: L });
    box(0.7, 0.1, 1.25, x, 0.61, 10.7, M.cushion, { parent: L, round: 0.04 });
    box(0.7, 0.1, 0.75, x, 0.85, 9.72, M.cushion, { parent: L, round: 0.04, rot: [0.75, 0, 0] });
  });
  { // umbrella
    const U = group(D.details + .2, 0.3);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.5), M.metal); pole.position.set(7.4, 1.55, 10.4); pole.castShadow = true; U.add(pole);
    const top = new THREE.Mesh(new THREE.ConeGeometry(1.5, 0.45, 8, 1, true), M.fabric2); top.position.set(7.4, 2.7, 10.4); top.castShadow = true; top.material.side = THREE.DoubleSide; U.add(top);
  }

  /* ---------------- ground floor ---------------- */
  const GF = { x0: -6.5, x1: 3.0, z0: -2.5, z1: 3.5, y0: 0.4, y1: 3.6 };
  const gfW = GF.x1 - GF.x0, gfD = GF.z1 - GF.z0, gfH = GF.y1 - GF.y0, gfCx = (GF.x0 + GF.x1) / 2, gfCz = (GF.z0 + GF.z1) / 2;
  outline(gfW, gfH, gfD, gfCx, GF.y0 + gfH / 2, gfCz);
  box(gfW, 0.05, gfD, gfCx, 0.425, gfCz, M.floor, { delay: D.gf, cast: false, round: 0 });
  box(gfW, gfH, 0.2, gfCx, GF.y0 + gfH / 2, GF.z0 - 0.1, M.plaster, { delay: D.gf });
  box(gfW - 0.2, 0.06, 0.06, gfCx, 3.52, GF.z0 + 0.06, M.cove, { delay: D.gf, cast: false, round: 0 });
  box(gfW, gfH, 0.02, gfCx, GF.y0 + gfH / 2, GF.z1, M.glass, { delay: D.gf, cast: false, round: 0 });
  box(0.02, gfH, gfD, GF.x0, GF.y0 + gfH / 2, gfCz, M.glass, { delay: D.gf, cast: false, round: 0 });
  for (let x = GF.x0; x <= GF.x1 + 0.01; x += gfW / 6) box(0.06, gfH, 0.1, x, GF.y0 + gfH / 2, GF.z1, M.metal, { delay: D.gf, round: 0.01 });
  for (let z = GF.z0; z <= GF.z1 + 0.01; z += gfD / 4) box(0.1, gfH, 0.06, GF.x0, GF.y0 + gfH / 2, z, M.metal, { delay: D.gf, round: 0.01 });
  box(gfW, 0.07, 0.12, gfCx, GF.y0 + 0.035, GF.z1, M.metal, { delay: D.gf, round: 0.01 });
  box(gfW, 0.07, 0.12, gfCx, GF.y1 - 0.035, GF.z1, M.metal, { delay: D.gf, round: 0.01 });
  // pivot entrance door
  box(1.5, 3.1, 0.16, -2.5, 0.4 + 1.55, GF.z1 + 0.06, M.metal, { delay: D.gf });
  box(1.32, 2.98, 0.1, -2.5, 0.4 + 1.52, GF.z1 + 0.12, M.doorWood, { delay: D.gf, round: 0.01 });
  box(0.035, 1.4, 0.06, -2.02, 1.65, GF.z1 + 0.2, M.brass, { delay: D.gf, round: 0.01 });
  // sheer curtains gathered at the glass ends
  [GF.x0 + 0.4, GF.x1 - 0.45].forEach((x) => box(0.6, 3.0, 0.12, x, 1.95, GF.z1 - 0.22, M.curtain, { delay: D.gf, cast: false, round: 0.05 }));
  // stone core + feature wall
  box(1.4, 3.2, 6.8, 3.7, 2.0, 0.5, M.stone, { delay: D.core, edges: true });
  box(0.5, 2.7, 11, -9.0, 1.35, 0.6, M.stone, { delay: D.core, edges: true });
  box(0.62, 0.08, 11.1, -9.0, 2.74, 0.6, M.concrete, { delay: D.core });

  /* ---------------- interior ---------------- */
  const inGF = group(D.interior, 0.45);
  box(4.4, 0.02, 2.8, -3.6, 0.46, 0.9, M.rug, { parent: inGF, cast: false, round: 0 });
  box(3.2, 0.42, 1.0, -3.6, 0.66, -0.9, M.fabric, { parent: inGF, round: 0.08 });
  box(3.2, 0.55, 0.25, -3.6, 1.12, -1.3, M.fabric, { parent: inGF, round: 0.08 });
  box(0.25, 0.6, 1.0, -5.1, 0.75, -0.9, M.fabric, { parent: inGF, round: 0.08 });
  box(0.25, 0.6, 1.0, -2.1, 0.75, -0.9, M.fabric, { parent: inGF, round: 0.08 });
  box(0.5, 0.32, 0.15, -4.2, 1.05, -0.65, M.fabric2, { parent: inGF, round: 0.06 });
  box(0.5, 0.32, 0.15, -3.0, 1.05, -0.65, M.fabric2, { parent: inGF, round: 0.06 });
  box(1.4, 0.32, 0.8, -3.6, 0.61, 0.6, M.wood, { parent: inGF });
  box(0.9, 0.75, 0.9, -5.5, 0.83, 1.7, M.fabric2, { parent: inGF, round: 0.1 });
  box(2.6, 0.92, 1.0, 0.9, 0.91, 0.6, M.white, { parent: inGF });
  box(2.8, 0.06, 1.15, 0.9, 1.4, 0.6, M.wood, { parent: inGF });
  box(4.0, 2.3, 0.6, 1.0, 1.6, GF.z0 + 0.35, M.white, { parent: inGF });
  box(1.9, 1.15, 0.03, -3.6, 2.15, GF.z0 + 0.02, M.art, { parent: inGF, cast: false, round: 0 });
  { const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.5, 16), M.pot); pot.position.set(-6.0, 0.7, -1.9); inGF.add(pot); }
  [0.0, 0.9, 1.8].forEach((x) => {
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.9), M.metal); cord.position.set(x, 3.15, 0.6); inGF.add(cord);
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.25, 20, 1, true), M.brass); shade.position.set(x, 2.6, 0.6); inGF.add(shade);
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), M.bulb); b.position.set(x, 2.5, 0.6); inGF.add(b);
    glow(x, 2.45, 0.6, 0.9, 0xffc480, "gf", 0.7, inGF);
  });
  lamp(0xffb46a, 9, 9, 0.9, 2.4, 0.9, "gf");
  lamp(0xffb46a, 8, 10, -3.6, 2.9, 0.6, "gf");

  /* ---------------- first floor ---------------- */
  box(13.6, 0.45, 7.8, -0.6, 3.825, 0.4, M.concrete, { delay: D.slab, edges: true });
  for (let x = -6.2; x <= 2.6; x += 2.2) {
    box(0.16, 0.02, 0.16, x, 3.59, 4.0, M.bulb, { delay: D.slab, cast: false, round: 0 });
    glow(x, 3.5, 4.05, 0.7, 0xffc785, "soffit", 0.8);
    glow(x, 1.9, 3.62, 2.4, 0xffb46a, "soffit", 0.12);
  }
  const UP = { x0: -3, x1: 6.2, z0: -2.8, z1: 3.4 };
  const upW = UP.x1 - UP.x0, upCx = (UP.x0 + UP.x1) / 2, upD = UP.z1 - UP.z0, upCz = (UP.z0 + UP.z1) / 2;
  box(upW, 3.0, upD, upCx, 5.55, upCz, M.concrete, { delay: D.up, edges: true });
  box(7.4, 1.3, 0.2, 1.6, 5.6, UP.z1 + 0.02, M.metal, { delay: D.up, round: 0.01 });
  box(7.1, 1.05, 0.02, 1.6, 5.6, UP.z1 + 0.13, M.shelves, { delay: D.up, cast: false, round: 0 });
  box(1.2, 1.0, 0.05, -1.3, 5.6, UP.z1 + 0.15, M.curtain, { delay: D.up, cast: false, round: 0 });
  box(7.1, 1.05, 0.02, 1.6, 5.6, UP.z1 + 0.16, M.glass, { delay: D.up, cast: false, round: 0 });
  for (let x = -1.95; x <= 5.16; x += 7.1 / 4) box(0.05, 1.05, 0.06, x, 5.6, UP.z1 + 0.17, M.metal, { delay: D.up, round: 0 });
  glow(1.6, 5.6, UP.z1 + 0.6, 6.5, 0xffb46a, "up", 0.12);
  lamp(0xffb46a, 5, 8, 1.6, 5.6, UP.z1 + 1.2, "up");
  box(0.2, 2.2, 1.6, UP.x1 + 0.02, 5.55, 1.2, M.metal, { delay: D.up, round: 0.01 });
  box(0.02, 2.0, 1.4, UP.x1 + 0.13, 5.55, 1.2, M.shelves, { delay: D.up, cast: false, round: 0 });
  box(10.6, 0.32, 7.8, upCx, 7.21, upCz + 0.1, M.roof, { delay: D.roof, edges: true });
  box(10.62, 0.1, 7.82, upCx, 7.33, upCz + 0.1, M.metal, { delay: D.roof, round: 0.01 });
  for (let x = -1.8; x <= 5.2; x += 2.3) { box(0.14, 0.02, 0.14, x, 7.04, UP.z1 + 0.45, M.bulb, { delay: D.roof, cast: false, round: 0 }); glow(x, 6.97, UP.z1 + 0.5, 0.6, 0xffc785, "soffit", 0.75); glow(x, 6.0, UP.z1 + 0.05, 2.0, 0xffb46a, "soffit", 0.1); }
  // terrace
  box(4.0, 1.1, 0.02, -5.0, 4.6, 4.2, M.glass, { delay: D.details, cast: false, round: 0 });
  box(4.0, 0.05, 0.06, -5.0, 5.15, 4.2, M.metal, { delay: D.details, round: 0.01 });
  for (let z = -3.2; z <= 4.1; z += 0.3) box(0.09, 3.1, 0.14, -7.3, 5.6, z, M.fins, { delay: D.details + (z + 3.2) * 0.02, round: 0.015 });
  box(0.14, 0.12, 7.6, -7.3, 7.2, 0.45, M.fins, { delay: D.details });
  { const T = group(D.details + .1, 4.05);
    box(2.0, 0.35, 0.8, -5.0, 4.25, 0.0, M.wood, { parent: T }); box(1.9, 0.14, 0.75, -5.0, 4.48, 0.0, M.cushion, { parent: T, round: 0.05 });
    box(2.4, 0.5, 0.6, -5.0, 4.3, -2.6, M.concrete, { parent: T }); }
  shrub(-5.6, -2.6, 0.9, D.details + .25, LEAF.shrub, 4.4); shrub(-4.5, -2.6, 0.8, D.details + .3, LEAF.flowers, 4.4);
  lamp(0xffb46a, 3, 6, -5.0, 5.0, 1.5, "up");
  lamp(0x39c6d8, 6, 7, 5.2, 0.15, 7.2, "pool");
  glow(5.2, 0.42, 7.2, 5.5, 0x39c6d8, "pool", 0.22);

  /* =================================================================
     GARDEN & LANDSCAPE
     ================================================================= */
  // boundary walls
  box(40, 2.2, 0.3, -1, 1.1, -12.5, M.boundary, { delay: D.land - .2 });
  box(40.2, 0.08, 0.42, -1, 2.24, -12.5, M.concrete, { delay: D.land - .2 });
  box(0.3, 2.2, 30, 19, 1.1, 2.5, M.boundary, { delay: D.land - .2 });
  box(0.42, 0.08, 30.2, 19, 2.24, 2.5, M.concrete, { delay: D.land - .2 });

  // trees
  canopyTree(-15, -6.5, 1.35, D.land);
  canopyTree(13, -9, 1.25, D.land + .1);
  canopyTree(-17, 5.5, 1.0, D.land + .15);
  canopyTree(-6.8, 9.2, 0.62, D.land + .2, LEAF.neem, LEAF.frangi);     // frangipani by the entrance
  palm(16.2, -4.5, 1.0, D.land + .25); palm(-12.5, 10.5, 0.9, D.land + .3);
  for (let i = 0; i < Q.ashoka; i++) ashokaTree(-17 + i * (34 / (Q.ashoka - 1)) + rr(-.4, .4), -11.2 + rr(-.3, .3), rr(0.9, 1.1), D.land + .1 + i * .03);
  // hedges & shrubs & flowers
  hedge(-6.4, 6.7, 4.6, 0.6, 0.75, D.land + .1);
  hedge(1.0, 6.7, 3.6, 0.6, 0.75, D.land + .12);
  hedge(17.8, 2, 0.7, 20, 1.1, D.land + .15);
  for (let i = 0; i < 6; i++) shrub(-8.3 + i * 0.75 + rr(-.2, .2), 7.4 + rr(-.1, .2), rr(0.6, 0.85), D.land + .2 + i * .02, i % 2 ? LEAF.flowers : LEAF.shrub);
  [[1.6, 11.8], [10.8, 11.6], [10.9, 4.8], [-0.6, 7.6], [-4.4, 8.4]].forEach(([x, z], i) => shrub(x, z, rr(0.8, 1.2), D.land + .25 + i * .03));
  // bougainvillea draping over the feature wall
  { const cards = [], c = V(-9.0, 2.6, 0.6);
    for (let i = 0; i < nCards(140); i++) { const z = rr(-4.5, 5.5), side = rnd(); cards.push({ p: V(-9.0 + (side < .5 ? rr(0.2, 0.55) : rr(-0.4, 0.4)), side < .5 ? rr(0.9, 2.9) * (1 - Math.abs(z - 1) / 9) + 1.3 : rr(2.6, 3.3), z), s: rr(0.6, 1.0), r: 1.5 }); }
    const b = foliageMesh(cards, LEAF.bougain, c, 1.0); world.add(b); parts.push({ pivot: b, delay: D.land + .2, uniform: false }); }
  // potted plants at entrance
  [-4.0, -1.0].forEach((x, i) => { const P = group(D.details + .2 + i * .05, 0.4); const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.26, 0.75, 20), M.pot); pot.position.set(x, 0.78, 4.6); pot.castShadow = true; P.add(pot); });
  shrub(-4.0, 4.6, 0.85, D.details + .3, LEAF.shrub, 1.0); shrub(-1.0, 4.6, 0.85, D.details + .32, LEAF.shrub, 1.0);

  /* ---------------- instanced grass with wind ---------------- */
  {
    const blade = new THREE.PlaneGeometry(0.06, 0.42, 1, 4); blade.translate(0, 0.21, 0);
    const bp = blade.attributes.position, cols = [];
    for (let i = 0; i < bp.count; i++) { const y = bp.getY(i) / 0.42; bp.setX(i, bp.getX(i) * (1 - y * 0.92)); const c = C(0x26361a).lerp(C(0x8aa64e), y * 0.9); cols.push(c.r, c.g, c.b); }
    blade.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
    const bn = blade.attributes.normal; for (let i = 0; i < bn.count; i++) bn.setXYZ(i, 0, 1, 0);
    const gm = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 });
    gm.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = windU;
      sh.vertexShader = "uniform float uTime;\n" + sh.vertexShader.replace("#include <begin_vertex>",
        `#include <begin_vertex>
         vec4 wp0 = instanceMatrix * vec4(0.0,0.0,0.0,1.0);
         float hk = position.y * position.y * 6.0;
         transformed.x += sin(uTime*1.8 + wp0.x*0.45 + wp0.z*0.3) * 0.045 * hk;
         transformed.z += cos(uTime*1.3 + wp0.z*0.5) * 0.03 * hk;`);
      sh.fragmentShader = sh.fragmentShader.replace("normal *= faceDirection;", "");
    };
    const blocked = [[-9.6, 8.6, -5.6, 6.6], [0.9, 11.1, 4.5, 11.7], [-3.6, -1.4, 6.4, 20], [-9.4, -8.6, -5, 6.3], [-9, -3.9, 6.3, 7.1], [-1, 3, 6.3, 7.1], [17.3, 18.4, -8.5, 12.5]];
    const inBlock = (x, z) => blocked.some(([a, b, c, d]) => x > a && x < b && z > c && z < d);
    const grass = new THREE.InstancedMesh(blade, gm, Q.grass), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), tint = new THREE.Color();
    let n = 0;
    while (n < Q.grass) {
      const x = rr(-24, 19), z = rr(-12.3, 18); if (inBlock(x, z)) continue;
      e.set(rr(-0.25, 0.25), rnd() * 6.28, rr(-0.25, 0.25)); q.setFromEuler(e); const s = rr(0.5, 1.1) * (z > 12 ? 0.75 : 1);
      m4.compose(V(x, 0, z), q, V(s, s * rr(0.7, 1.3), s)); grass.setMatrixAt(n, m4);
      tint.setRGB(rr(0.8, 1.1), rr(0.85, 1.1), rr(0.75, 1)); grass.setColorAt(n, tint); n++;
    }
    grass.receiveShadow = true; world.add(grass); parts.push({ pivot: grass, delay: D.land - .1 });
  }

  /* ---------------- path bollards & garden lights ---------------- */
  for (let z = 8; z <= 18; z += 3) [-4.0, -1.0].forEach((x) => {
    box(0.12, 0.7, 0.12, x, 0.35, z, M.metal, { delay: D.land, round: 0.02 });
    box(0.13, 0.05, 0.13, x, 0.62, z, M.bulb, { delay: D.land, cast: false, round: 0 });
    glow(x, 0.62, z, 0.5, 0xffc785, "garden", 0.9); glow(x, 0.12, z, 1.8, 0xffb46a, "garden", 0.18);
  });
  [-3.5, 0.5, 4.5].forEach((z) => { glow(-8.65, 1.1, z, 3.0, 0xffb46a, "garden", 0.22); glow(-8.7, 0.1, z, 0.35, 0xffd9a0, "garden", 1); });
  // uplights on the big trees
  [[-15, -6.5], [14, -8]].forEach(([x, z]) => { lamp(0xffd2a0, 10, 9, x + 0.8, 0.3, z + 0.8, "garden"); glow(x + 0.8, 0.15, z + 0.8, 0.5, 0xffd9a0, "garden", 1); });

  /* =================================================================
     BACKGROUND: neighbourhood + treeline
     ================================================================= */
  {
    const camDir = V(Math.sin(0.62), 0, Math.cos(0.62));
    const nb = [[-34, -48, 12, 7, 10], [-8, -58, 11, 8, 10], [22, -60, 13, 7, 10], [50, -36, 11, 8, 12], [-56, -24, 11, 6, 10], [64, -6, 10, 7, 10]];
    nb.forEach(([x, z, w, h, d]) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), M.neighbour); m.position.set(x, h / 2, z); m.receiveShadow = true; world.add(m); const r = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 0.4, d + 0.6), M.roof); r.position.set(x, h + 0.2, z); world.add(r); });
    const quad = new THREE.PlaneGeometry(1, 1); quad.translate(0, 0.5, 0);
    const q2 = quad.clone().rotateY(Math.PI / 2), cross = mergeGeometries([quad, q2]);
    const tm = new THREE.MeshStandardMaterial({ map: SILHOUETTE, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 1 });
    const tl = new THREE.InstancedMesh(cross, tm, Q.treeline), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();
    let n = 0;
    while (n < Q.treeline) {
      const a = rnd() * 6.28, r = rr(42, 160), x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (V(x, 0, z).normalize().dot(camDir) > 0.15) continue;
      if (x > -22 && x < 21 && z > -13.5 && z < 26) continue;
      const h = rr(7, 17) * (r > 80 ? 1.25 : 1); q.setFromAxisAngle(V(0, 1, 0), rnd() * 3.14);
      m4.compose(V(x, 0, z), q, V(h * rr(0.8, 1.2), h, h * rr(0.8, 1.2))); tl.setMatrixAt(n, m4);
      const v = rr(0.55, 1); col.setRGB(v, v, v * 0.95); tl.setColorAt(n, col); n++;
    }
    world.add(tl);
  }

  /* fireflies */
  const flyN = lowQ ? 40 : 100, fly = new Float32Array(flyN * 3), flySeed = [];
  for (let i = 0; i < flyN; i++) { fly[i * 3] = rr(-16, 14); fly[i * 3 + 1] = rr(0.4, 3.2); fly[i * 3 + 2] = rr(-9, 16); flySeed.push(rnd() * 10); }
  const flyGeo = new THREE.BufferGeometry(); flyGeo.setAttribute("position", new THREE.BufferAttribute(fly, 3));
  const flies = new THREE.Points(flyGeo, new THREE.PointsMaterial({ map: MISC.glow, color: 0xffd28a, size: 0.16, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  world.add(flies); const flyBase = fly.slice();

  world.position.x = mobile ? 0 : 4.5;

  /* =================================================================
     POST-PROCESSING
     ================================================================= */
  let composer = null, bloom = null, vignette = null;
  if (Q.post) {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.55, 0.9); composer.addPass(bloom);
    vignette = new ShaderPass({
      uniforms: { tDiffuse: { value: null }, amount: { value: 0.55 }, grain: { value: 0.045 }, time: { value: 0 } },
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
      fragmentShader: `uniform sampler2D tDiffuse; uniform float amount, grain, time; varying vec2 vUv;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
        void main(){ vec4 c = texture2D(tDiffuse, vUv); float d = distance(vUv, vec2(0.5));
          c.rgb *= mix(1.0, smoothstep(0.95, 0.3, d), amount);
          c.rgb += (h(vUv*vec2(1731.0,977.0) + time) - 0.5) * grain * (c.rgb + 0.02);
          gl_FragColor = c; }`
    });
    composer.addPass(vignette);
    composer.addPass(new OutputPass());
  }

  /* ---------------- sizing ---------------- */
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w / h < 0.9 ? 50 : 32; camera.updateProjectionMatrix();
    if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); bloom.resolution.set(w / 2, h / 2); }
  }
  resize(); new ResizeObserver(resize).observe(canvas);

  /* ---------------- interaction ---------------- */
  const mouse = { x: 0, y: 0, sx: 0, sy: 0 };
  if (PARALLAX) addEventListener("pointermove", (e) => { mouse.x = e.clientX / innerWidth - 0.5; mouse.y = e.clientY / innerHeight - 0.5; }, { passive: true });
  let visible = true;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) loop(); }).observe(canvas);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) loop(); });

  let modeTarget = params.get("mode") === "day" ? 0 : 1, mode = modeTarget;
  const btn = document.getElementById("heroMode");
  if (btn) {
    btn.hidden = false; btn.setAttribute("aria-pressed", String(modeTarget === 0));
    btn.addEventListener("click", () => { modeTarget = modeTarget ? 0 : 1; btn.setAttribute("aria-pressed", String(modeTarget === 0)); loop(); });
  }

  /* =================================================================
     FRAME
     ================================================================= */
  const ON = { gf: 3.3, up: 3.7, soffit: 4.0, pool: 4.3, garden: 4.6 };
  function lightLevel(grp, t) { const k = t - ON[grp]; if (k < 0) return 0; const flick = k < 0.3 ? (Math.sin(k * 90) > -0.2 ? 1 : 0.25) : 1; return smooth(0, 0.5, k) * flick; }
  const bulbBase = C(0xffd9a0), coveBase = C(0xffc98a), sunDir = new THREE.Vector3(), camTarget = new THREE.Vector3();
  const tmp = new THREE.Color();
  let envIsDusk = true;
  const AZ = 0.62;   // fixed camera azimuth (no orbit)

  function frame(t, dt) {
    windU.value = t;
    mode += (modeTarget - mode) * Math.min(1, dt * 2.2);
    const m = mode;

    // sky, sun, ambience
    setSky(sky, null, m);
    sunDir.copy(MODES.day.sun).lerp(MODES.dusk.sun, m).normalize();
    sun.target.position.set(world.position.x, 0, 0);
    sun.position.copy(sun.target.position).addScaledVector(sunDir, 120);
    sun.color.lerpColors(C(0xfff3e2), C(0xff9550), m); sun.intensity = mix(5.2, 2.4, m);
    hemi.color.lerpColors(C(0xcfe0f5), C(0x7d86a6), m); hemi.groundColor.lerpColors(C(0x6b5a45), C(0x3a2c20), m); hemi.intensity = mix(1.4, 0.9, m);
    scene.fog.color.lerpColors(C(0xb9c9d4), C(0xa0644a), m);
    renderer.toneMappingExposure = mix(MODES.day.exp, MODES.dusk.exp, m);
    cloudMat.uniforms.sunDir.value.copy(sunDir);
    cloudMat.uniforms.litCol.value.lerpColors(C(0xffffff).multiplyScalar(2.2), C(0xffa070).multiplyScalar(3.0), m);
    cloudMat.uniforms.darkCol.value.lerpColors(C(0x9aa6b8).multiplyScalar(1.4), C(0x4a3a52).multiplyScalar(0.9), m);
    const wantDusk = m > 0.5; if (wantDusk !== envIsDusk) { scene.environment = wantDusk ? ENV.dusk : ENV.day; envIsDusk = wantDusk; }

    // construction
    parts.forEach((p) => {
      const k = easeOut(clamp((t - p.delay) / 0.85));
      if (p.uniform) p.pivot.scale.setScalar(Math.max(k, 1e-4)); else p.pivot.scale.set(1, Math.max(k, 1e-4), 1);
      p.pivot.visible = k > 0.002;
    });
    M.line.opacity = 0.95 * smooth(0.1, 1.0, t) * (1 - smooth(3.0, 4.6, t));
    grid.material.opacity = 0.35 * smooth(0, 0.8, t) * (1 - smooth(2.4, 3.6, t));

    // lights
    const nightK = mix(0.3, 1, m), gardenK = smooth(0.25, 0.9, m);
    const L = { gf: lightLevel("gf", t) * nightK, up: lightLevel("up", t) * nightK, soffit: lightLevel("soffit", t) * nightK, pool: lightLevel("pool", t) * mix(0.4, 1, m), garden: lightLevel("garden", t) * gardenK };
    lamps.forEach((o) => (o.l.intensity = o.max * L[o.grp]));
    glows.forEach((o) => (o.s.material.opacity = o.max * L[o.grp]));
    M.bulb.color.copy(tmp.copy(bulbBase).multiplyScalar(0.15 + Math.max(L.gf, L.soffit, L.garden) * 4));
    M.cove.color.copy(tmp.copy(coveBase).multiplyScalar(0.12 + L.gf * 3));
    M.shelves.color.setScalar(0.1 + L.up * 1.6);
    M.water.emissiveIntensity = 0.6 * L.pool; M.poolIn.emissiveIntensity = 2.2 * L.pool;
    M.neighbour.emissiveIntensity = 1.6 * smooth(0.3, 1, m) * smooth(4.2, 5.5, t);
    MISC.caustics.offset.set(t * 0.02, Math.sin(t * 0.6) * 0.03);

    flies.material.opacity = 0.85 * L.garden;
    if (L.garden > 0.01) {
      const p = flyGeo.attributes.position.array;
      for (let i = 0; i < flyN; i++) { const s = flySeed[i]; p[i * 3] = flyBase[i * 3] + Math.sin(t * 0.3 + s) * 0.8; p[i * 3 + 1] = flyBase[i * 3 + 1] + Math.sin(t * 0.7 + s * 2) * 0.3; p[i * 3 + 2] = flyBase[i * 3 + 2] + Math.cos(t * 0.25 + s) * 0.8; }
      flyGeo.attributes.position.needsUpdate = true;
    }

    // camera: crane down from a plan view into ONE fixed eye-level angle. No orbit.
    mouse.sx += (mouse.x - mouse.sx) * Math.min(1, dt * 2);
    mouse.sy += (mouse.y - mouse.sy) * Math.min(1, dt * 2);
    const intro = easeIO(clamp(t / 5.2));
    const scroll = clamp(scrollY / innerHeight);
    const ang = AZ + mouse.sx * 0.035;
    const r = mix(24, mobile ? 40 : 40, intro) + scroll * 6;
    const h = mix(60, mobile ? 9 : 7.0, intro) - mouse.sy * 0.5 + scroll * 5;
    camera.position.set(Math.sin(ang) * r, h, Math.cos(ang) * r);
    camTarget.set(mix(world.position.x, mobile ? 0.5 : -4.6, intro), mix(0, mobile ? 6.5 : 2.9, intro) + scroll * 1.2, mix(0, 1.0, intro));
    camera.lookAt(camTarget);

    if (composer) { vignette.uniforms.time.value = t % 10; bloom.strength = mix(0.08, 0.5, m); bloom.threshold = mix(1.2, 0.9, m); composer.render(); }
    else renderer.render(scene, camera);
  }

  /* ---------------- loop ---------------- */
  const clock = new THREE.Clock(false);
  let elapsedBefore = 0, running = false;
  function now() { return elapsedBefore + (clock.running ? clock.getElapsedTime() : 0); }
  function loop() {
    if (running) return; running = true;
    if (!clock.running) clock.start();
    const tick = () => {
      if (!visible || document.hidden) { running = false; elapsedBefore += clock.getElapsedTime(); clock.stop(); return; }
      const t = fixedT !== null ? fixedT : reduce ? 20 : now();
      frame(t, 1 / 60);
      if (reduce || fixedT !== null) { if (Math.abs(modeTarget - mode) > 0.002) { requestAnimationFrame(tick); return; } running = false; return; }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  frame(fixedT !== null ? fixedT : reduce ? 20 : 0, 1);
  if (fixedT !== null) window.__heroFrame = (tt) => frame(tt, 1 / 12);    // test hook (only with ?t=)
  canvas.classList.add("ready");
  loop();
}
