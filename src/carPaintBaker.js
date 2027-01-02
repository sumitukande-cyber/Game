/**
 * One-Time Baked Photorealistic Metallic Paint & Rounded Car Geometry Kit.
 *
 * Designed specifically for crisp, glossy, studio-photographed vehicle surfaces
 * with ZERO live reflection / envMap / PBR overhead:
 *   - All specular softbox streaks, horizon reflection creases, metallic flake,
 *     and curved clearcoat shine are baked ONCE into lightweight CanvasTextures
 *     and locked to object-space geometry UVs (like a real photograph — the shine
 *     stays fixed on the sculpted curves instead of shifting live per frame).
 *   - All body shells, hoods, roofs, bumpers, fenders, lights, and wheels use
 *     smooth rounded ExtrudeGeometry bevels & curved profiles with smooth vertex
 *     normals so every edge gleams like stamped automotive sheet metal.
 */
import * as THREE from 'three';

function clamp(v, lo = 0, hi = 1) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1e-6));
  return t * t * (3 - 2 * t);
}

function hexToRgb(hex) {
  const n = Number(hex) >>> 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbStr(r, g, b, a = 1) {
  const rr = Math.round(clamp(r, 0, 255));
  const gg = Math.round(clamp(g, 0, 255));
  const bb = Math.round(clamp(b, 0, 255));
  return a >= 1 ? `rgb(${rr},${gg},${bb})` : `rgba(${rr},${gg},${bb},${a})`;
}

function mixRgb(a, b, t) {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

function hash2(x, y) {
  const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return h - Math.floor(h);
}

function setupBakedTex(canvas, { repeat = false } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.encoding = THREE.sRGBEncoding;
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Draws a studio-photographed metallic clearcoat gradient for ANY car paint hex
 * directly onto a reusable 2D canvas.
 * Special calibration preserves sculpted shine even on Gloss Black and Alpine White.
 */
export function drawMetallicPaintCanvas(canvas, hex) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const W = canvas.width;
  const H = canvas.height;

  const raw = hexToRgb(hex);
  const lum = (0.299 * raw[0] + 0.587 * raw[1] + 0.114 * raw[2]) / 255;

  // Lift ultra-dark paints (e.g. Gloss Black 0x020202) slightly into rich obsidian
  // so reflection bands pop dramatically instead of crushing flat black.
  const isVeryDark = lum < 0.11;
  const isVeryLight = lum > 0.72;
  const base = isVeryDark
    ? mixRgb(raw, [28, 34, 46], 0.72)
    : isVeryLight
      ? mixRgb(raw, [202, 212, 224], 0.24)
      : raw;

  const deepShadow = isVeryDark
    ? [6, 8, 13]
    : isVeryLight
      ? mixRgb(base, [96, 112, 132], 0.48)
      : mixRgb(base, [10, 14, 24], 0.62);

  const lowerFlop = isVeryDark
    ? [24, 31, 44]
    : isVeryLight
      ? mixRgb(base, [148, 162, 180], 0.30)
      : mixRgb(base, [18, 22, 34], 0.28);

  const groundBounce = isVeryDark
    ? [58, 52, 48]
    : mixRgb(base, [205, 188, 162], isVeryLight ? 0.22 : 0.28);

  const horizonDark = isVeryDark
    ? [8, 11, 18]
    : isVeryLight
      ? mixRgb(base, [76, 94, 118], 0.58)
      : mixRgb(base, [12, 16, 28], 0.54);

  const horizonLine = isVeryDark
    ? [196, 222, 255]
    : isVeryLight
      ? [252, 254, 255]
      : mixRgb(base, [234, 245, 255], 0.78);

  const upperMid = isVeryDark
    ? [46, 58, 78]
    : isVeryLight
      ? mixRgb(base, [236, 242, 250], 0.45)
      : mixRgb(base, [225, 238, 255], 0.34);

  const crownSky = isVeryDark
    ? [168, 198, 232]
    : isVeryLight
      ? [255, 255, 255]
      : mixRgb(base, [242, 249, 255], 0.64);

  // Remember: Canvas Y=0 is top (UV v=1.0), Y=H is bottom (UV v=0.0)
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0.00, rgbStr(255, 255, 255));
  g.addColorStop(0.07, rgbStr(...crownSky));
  g.addColorStop(0.18, rgbStr(...upperMid));
  g.addColorStop(0.27, rgbStr(...mixRgb(upperMid, [255, 255, 255], isVeryDark ? 0.62 : 0.52)));
  g.addColorStop(0.36, rgbStr(...mixRgb(base, [255, 255, 255], isVeryDark ? 0.30 : 0.20)));
  // Signature crisp automotive studio horizon crease right across curved shoulders & doors
  g.addColorStop(0.455, rgbStr(...horizonLine));
  g.addColorStop(0.485, rgbStr(...horizonDark));
  g.addColorStop(0.56, rgbStr(...mixRgb(base, [14, 18, 26], isVeryLight ? 0.16 : 0.30)));
  g.addColorStop(0.68, rgbStr(...lowerFlop));
  g.addColorStop(0.80, rgbStr(...groundBounce));
  g.addColorStop(0.91, rgbStr(...mixRgb(deepShadow, groundBounce, 0.22)));
  g.addColorStop(1.00, rgbStr(...deepShadow));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // Baked longitudinal tonal sweep so front/rear ends gleam differently from mid doors
  const hSweep = ctx.createLinearGradient(0, 0, W, 0);
  hSweep.addColorStop(0.00, 'rgba(255,255,255,0.16)');
  hSweep.addColorStop(0.22, 'rgba(255,255,255,0.03)');
  hSweep.addColorStop(0.48, 'rgba(255,255,255,0.20)');
  hSweep.addColorStop(0.74, 'rgba(10,16,28,0.10)');
  hSweep.addColorStop(1.00, 'rgba(255,255,255,0.14)');
  ctx.fillStyle = hSweep;
  ctx.fillRect(0, 0, W, H);

  // Diagonal studio softbox glare ribbons (locked to car like a studio photo!)
  const drawSoftboxBand = (x0, y0, x1, y1, widthPx, alpha) => {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.strokeStyle = `rgba(244,250,255,${alpha})`;
    ctx.lineWidth = widthPx;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
  };
  drawSoftboxBand(-20, H * 0.36, W + 20, H * 0.08, 34, isVeryDark ? 0.38 : 0.28);
  drawSoftboxBand(-10, H * 0.28, W + 20, H * 0.00, 11, isVeryDark ? 0.62 : 0.44);
  drawSoftboxBand(W * 0.08, H * 0.50, W * 0.92, H * 0.39, 10, isVeryDark ? 0.46 : 0.30);
  drawSoftboxBand(W * 0.02, H * 0.78, W * 0.98, H * 0.69, 9, isVeryDark ? 0.20 : 0.14);

  // Fine metallic paint flake micro-sparkle (baked once, zero live cost)
  const flakeCount = 950;
  for (let i = 0; i < flakeCount; i++) {
    const fx = hash2(i, 1.37) * W;
    const fy = hash2(i, 9.73) * H;
    const bright = hash2(i, 4.19);
    if (bright > 0.62) {
      const a = (isVeryDark ? 0.24 : 0.15) * ((bright - 0.62) / 0.38);
      ctx.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`;
      ctx.fillRect(fx, fy, 1.4, 1.4);
    } else if (bright < 0.22) {
      ctx.fillStyle = 'rgba(0,0,0,0.08)';
      ctx.fillRect(fx, fy, 1.5, 1.5);
    }
  }
}

/**
 * Reusable baked glossy metallic paint material controller.
 * Keeps shine radiant and fixed on the car even in shadow & under ACESFilmic 0.78 exposure.
 */
export function createBakedPaintController(n = 14703131) {
  let e = n;
  let canvas = null;
  let texture = null;
  if (typeof document !== 'undefined') {
    canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    drawMetallicPaintCanvas(canvas, n);
    texture = setupBakedTex(canvas);
  }
  const t = new THREE.MeshLambertMaterial({
    color: texture ? new THREE.Color(0xffffff) : linearColor(n),
    map: texture || null,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: texture || null,
    emissiveIntensity: texture ? 0.24 : 0.0,
  });
  return {
    mat: t,
    texture,
    setColor(i) {
      e = i;
      if (canvas && texture) {
        drawMetallicPaintCanvas(canvas, i);
        texture.needsUpdate = true;
        t.color.setHex(0xffffff);
      } else {
        t.color.copy(linearColor(i));
      }
    },
    setDamageTint(i = 1) {
      const s = clamp(i, 0.36, 1);
      if (texture) {
        t.color.setScalar(s);
        t.emissiveIntensity = 0.24 * s;
      } else {
        t.color.copy(linearColor(e)).multiplyScalar(s);
      }
    },
    getBaseHex() { return e; },
  };
}

/**
 * Creates a static baked studio chrome material (zero live PMREM/PBR reflections).
 */
export function createBakedChromeMaterial(n = 16777215, e = 1.08) {
  return new THREE.MeshPhongMaterial({
    color: linearColor(n),
    specular: new THREE.Color(0xeef4ff).multiplyScalar(clamp(e * 0.72, 0.35, 1.0)),
    shininess: 95,
  });
}

/**
 * Creates a static baked brushed-alloy metallic wheel rim material.
 * Tagged with userData.__isWheelRim = true so vehicleVisuals.js rim finishes work smoothly.
 */
export function createBakedRimMaterial(n = 13818080) {
  const e = new THREE.MeshPhongMaterial({
    color: linearColor(n),
    specular: new THREE.Color(0xd6e0ec),
    shininess: 55,
    emissive: new THREE.Color(0x000000),
    emissiveIntensity: 0,
  });
  e.userData.__isWheelRim = true;
  e.name = 'baked_alloy_rim';
  return e;
}

/**
 * Creates a glossy satin-dark automotive trim material (bumpers, claddings, pillars, arches).
 */
export function createBakedTrimMaterial(n = 1909033, e = 0.28) {
  if (e >= 0.38) {
    return new THREE.MeshPhongMaterial({
      color: linearColor(n),
      specular: new THREE.Color(0x4a5260),
      shininess: Math.round(clamp(e * 48, 12, 42)),
    });
  }
  return new THREE.MeshLambertMaterial({ color: linearColor(n) });
}

/**
 * Creates a baked glossy automotive tinted window material (zero live PMREM reflection taps).
 */
export function createBakedGlassMaterial() {
  return new THREE.MeshPhongMaterial({
    color: linearColor(2832962),
    specular: new THREE.Color(0xcfe8ff),
    shininess: 140,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
  });
}

/**
 * Creates a baked off-road tire rubber material with CPU-painted tread shading (no live bumpMap derivatives).
 */
export function createBakedTireMaterial() {
  let n = null;
  if (typeof document !== 'undefined') {
    const e = document.createElement('canvas');
    e.width = 128; e.height = 64;
    const t = e.getContext('2d');
    t.fillStyle = '#181b20'; t.fillRect(0, 0, 128, 64);
    for (let i = 0; i < 128; i += 12) {
      t.fillStyle = '#323842'; t.fillRect(i, 6, 7, 22); t.fillRect(i + 4, 34, 7, 24);
      t.fillStyle = '#0c0e12'; t.fillRect(i + 7, 0, 5, 64);
    }
    n = setupBakedTex(e, { repeat: true });
    n.repeat.set(3, 1);
  }
  return new THREE.MeshLambertMaterial({ color: linearColor(3422011), map: n || null });
}

/**
 * Creates a glowing baked projector LED headlight lens texture (round or bar style).
 */
export function createHeadlightLensMaterial(n="bar"){let e=null;if(typeof document<"u"){const i=document.createElement("canvas");i.width=128,i.height=n==="round"?128:64;const s=i.getContext("2d");if(s.fillStyle="#151b24",s.fillRect(0,0,i.width,i.height),n==="round"){const o=s.createRadialGradient(64,64,8,64,64,58);o.addColorStop(0,"#ffffff"),o.addColorStop(.42,"#fff5d4"),o.addColorStop(.68,"#9ec4ea"),o.addColorStop(.84,"#ffffff"),o.addColorStop(1,"#2a3342"),s.fillStyle=o,s.beginPath(),s.arc(64,64,56,0,Math.PI*2),s.fill(),s.strokeStyle="#ffffff",s.lineWidth=6,s.beginPath(),s.arc(64,64,48,.25,Math.PI*2-.25),s.stroke()}else{const o=(r,a,l)=>{const c=s.createRadialGradient(r,a,2,r,a,l);c.addColorStop(0,"#ffffff"),c.addColorStop(.45,"#fff4cf"),c.addColorStop(.8,"#8fb8e6"),c.addColorStop(1,"#202938"),s.fillStyle=c,s.beginPath(),s.arc(r,a,l,0,Math.PI*2),s.fill()};o(40,30,20),o(88,30,20),s.fillStyle="#eef8ff",s.fillRect(8,48,112,8)}e=setupBakedTex(i)}const t=new THREE.MeshBasicMaterial({color:new THREE.Color(1,.96,.86),map:e||null});return t._i=1.65,Object.defineProperty(t,"emissiveIntensity",{get(){return this._i},set(i){this._i=i;const s=clamp(i/1.65,.28,1.15);this.color.setRGB(Math.min(1,s),Math.min(1,s*.96),Math.min(1,s*.85))}}),t}

/**
 * Creates a sleek glowing ruby-red LED taillight material.
 */
export function createTaillightLensMaterial(){let n=null;if(typeof document<"u"){const t=document.createElement("canvas");t.width=128,t.height=64;const i=t.getContext("2d");i.fillStyle="#2a0808",i.fillRect(0,0,128,64);const s=i.createLinearGradient(0,8,0,56);s.addColorStop(0,"#ff8e72"),s.addColorStop(.35,"#ff1f1a"),s.addColorStop(.75,"#b80909"),s.addColorStop(1,"#440505"),i.fillStyle=s,i.fillRect(8,10,112,44),i.fillStyle="rgba(255,220,210,0.82)",i.fillRect(14,18,100,7),i.fillRect(14,38,100,6),n=setupBakedTex(t)}const e=new THREE.MeshBasicMaterial({color:new THREE.Color(.95,.22,.16),map:n||null});return e._i=.45,Object.defineProperty(e,"emissiveIntensity",{get(){return this._i},set(t){this._i=t;const i=clamp(.45+t*.55,.35,1.35);this.color.setRGB(Math.min(1,.96*i),Math.min(1,.18*i),Math.min(1,.14*i))}}),e}

/**
 * Assigns object-space baked studio reflection UVs locked directly to the mesh surface.
 * - Upward-facing panels & roofs sit at v ≈ 0.85..0.98 (bright sky + softbox peak).
 * - Rounded bevel corners sweep cleanly through v ≈ 0.58..0.85 (crisp white shine band!).
 * - Vertical door/fender flanks cross v ≈ 0.44..0.56 (signature horizon chrome line!).
 * - Lower rockers fade down to deep metallic shadow & warm ground bounce (v ≈ 0.05..0.28).
 */
export function applyBakedCarUVs(geo, opts = {}) {
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const pos = geo.attributes.position;
  const nrm = geo.attributes.normal;
  const uv = new Float32Array(pos.count * 2);

  const minY = opts.minY !== undefined ? opts.minY : bb.min.y;
  const maxY = opts.maxY !== undefined ? opts.maxY : bb.max.y;
  const spanY = Math.max(0.05, maxY - minY);
  const minZ = opts.minZ !== undefined ? opts.minZ : bb.min.z;
  const maxZ = opts.maxZ !== undefined ? opts.maxZ : bb.max.z;
  const spanZ = Math.max(0.05, maxZ - minZ);
  const minX = bb.min.x;
  const maxX = bb.max.x;
  const spanX = Math.max(0.05, maxX - minX);

  const heightWeight = opts.heightWeight !== undefined ? opts.heightWeight : 0.28;
  const normalWeight = opts.normalWeight !== undefined ? opts.normalWeight : 0.42;

  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const nx = nrm.getX(i);
    const ny = nrm.getY(i);
    const nz = nrm.getZ(i);

    const hNorm = clamp((py - minY) / spanY);
    const zNorm = clamp((pz - minZ) / spanZ);
    const xNorm = clamp((px - minX) / spanX);

    // Slight diagonal bias so both left/right and front/back panels have rich sheen
    const tilt = nx * 0.045 - nz * 0.035;
    const v = clamp(0.32 + ny * normalWeight + hNorm * heightWeight + tilt, 0.02, 0.98);
    // Smooth horizontal coordinate along car surface
    const u = clamp(0.06 + (Math.abs(nx) > Math.abs(nz) ? zNorm : xNorm) * 0.88, 0.02, 0.98);

    uv[i * 2] = u;
    uv[i * 2 + 1] = v;
  }

  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

/**
 * Helper: rounded rectangle THREE.Shape centered at (0, 0).
 */
export function makeRoundedRectShape(w, h, r) {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const rad = Math.min(r, hw * 0.9, hh * 0.9);
  const s = new THREE.Shape();
  s.moveTo(-hw + rad, -hh);
  s.lineTo(hw - rad, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + rad);
  s.lineTo(hw, hh - rad);
  s.quadraticCurveTo(hw, hh, hw - rad, hh);
  s.lineTo(-hw + rad, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - rad);
  s.lineTo(-hw, -hh + rad);
  s.quadraticCurveTo(-hw, -hh, -hw + rad, -hh);
  return s;
}

/**
 * Smooth rounded-corner automotive box (ExtrudeGeometry with curved bevels).
 * Dimensions (w, h, d) represent the FINAL outer envelope (including bevels).
 */
export function makeRoundedBoxGeo(w, h, d, radius = 0.08, bevelSegs = 3, uvOpts = {}) {
  const b = Math.min(radius, w * 0.34, h * 0.34, d * 0.34);
  const innerW = Math.max(0.01, w - b * 2);
  const innerH = Math.max(0.01, h - b * 2);
  const innerD = Math.max(0.01, d - b * 2);
  const seg = Math.min(bevelSegs, 2);
  const shape = makeRoundedRectShape(innerW, innerH, Math.max(0.004, b * 0.95));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerD,
    bevelEnabled: true,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: seg,
    curveSegments: Math.max(2, seg + 1),
  });
  geo.center();
  applyBakedCarUVs(geo, uvOpts);
  return geo;
}

/**
 * Smooth sculpted side-profile automotive body shell.
 * `pointsYZ` is an ordered array of `[z, y]` pairs (negative Z = front of car, positive Z = rear)
 * forming a closed rounded silhouette!
 * Extruded across X to exact total `width` including smooth rounded side bevels.
 */
export function makeProfiledBodyGeo(pts,width,t=.1,seg=2,s={}){
/* round the side outline, then loft smooth cross-sections along the length */
const poly=[],n=pts.length;
for(let h=0;h<n;h++){const d=pts[(h-1+n)%n],p=pts[h],f=pts[(h+1)%n],ax=d[0]-p[0],ay=d[1]-p[1],al=Math.hypot(ax,ay)||1,bx=f[0]-p[0],by=f[1]-p[1],bl=Math.hypot(bx,by)||1,r=Math.min(p[2]!==void 0?p[2]:.12,al*.46,bl*.46),a=[p[0]+ax/al*r,p[1]+ay/al*r],c=[p[0]+bx/bl*r,p[1]+by/bl*r];for(let k=0;k<=6;k++){const q=k/6,m=1-q;poly.push([m*m*a[0]+2*m*q*p[0]+q*q*c[0],m*m*a[1]+2*m*q*p[1]+q*q*c[1]])}}
let z0=1e9,z1=-1e9;for(const p of poly)z0=Math.min(z0,p[0]),z1=Math.max(z1,p[0]);
const arches=s.arches||[],cc=s.cabinCut||null,zs=[];
for(let i=0;i<=72;i++)zs.push(z0+(z1-z0)*i/72);
for(const[az,,ar]of arches)for(let i=0;i<=16;i++)zs.push(az-Math.cos(i/16*Math.PI)*ar);
if(cc)zs.push(cc.z0,cc.z0+.06,cc.z1-.06,cc.z1);
zs.push(z0+.015,z0+.05,z1-.05,z1-.015),zs.sort((a,b)=>a-b);
const slice=z=>{let lo=1e9,hi=-1e9;for(let i=0;i<poly.length;i++){const a=poly[i],b=poly[(i+1)%poly.length];if((a[0]-z)*(b[0]-z)<=0){if(Math.abs(b[0]-a[0])<1e-9){lo=Math.min(lo,a[1],b[1]),hi=Math.max(hi,a[1],b[1])}else{const y=a[1]+(b[1]-a[1])*(z-a[0])/(b[0]-a[0]);lo=Math.min(lo,y),hi=Math.max(hi,y)}}}return[lo,hi]};
const rings=[],P=[],half=width*.5+t*.25;
let prev=-1e9;
for(let z of zs){if(z<z0||z>z1||z-prev<.006)continue;prev=z;
let[lo,hi]=slice(Math.max(z0+.004,Math.min(z1-.004,z)));if(hi<lo)continue;
for(const[az,ay,ar]of arches){const d=Math.abs(z-az);d<ar&&(lo=Math.max(lo,Math.min(hi-.14,ay+Math.sqrt(ar*ar-d*d))))}
const end=Math.min(z-z0,z1-z),R=t*1.9,inset=end<R?R-Math.sqrt(Math.max(0,R*R-(R-end)*(R-end))):0,mid=(z-(z0+z1)/2)/((z1-z0)/2),w=half*(1-.075*Math.pow(Math.abs(mid),5))-inset*.9;
const ih=Math.min(inset*.55,(hi-lo)*.2),y0=lo+ih,y1=hi-ih,H=y1-y0,rt=Math.min(t*1.5,H*.34,w*.3),rb=Math.min(t*.7,H*.2),crown=Math.min(.035,H*.06);
let cutT=0;if(cc&&z>=cc.z0&&z<=cc.z1){const fi=Math.min(1,(z-cc.z0)/.06),fo=Math.min(1,(cc.z1-z)/.06);cutT=Math.min(fi,fo);}
const inWallX=Math.max(.08,(w-rt)*.86),inFloorX=Math.max(.04,inWallX-.07),cutFloor=cc?Math.max(y0+.06,Math.min(y1-.08,cc.floorY)):y1;
const half2=[[0,y0],[w-rb,y0]];
for(let k=1;k<=3;k++){const a=-Math.PI/2+k/3*Math.PI/2;half2.push([w-rb+Math.cos(a)*rb,y0+rb+Math.sin(a)*rb])}
half2.push([w+.012,y0+H*.42],[w+.022,y1-rt-H*.12],[w,y1-rt]);
for(let k=1;k<=4;k++){const a=k/4*Math.PI/2;half2.push([w-rt+Math.cos(a)*rt,y1-rt+Math.sin(a)*rt])}
half2.push([inWallX,y1+crown*.25*(1-cutT)],[inFloorX,cutFloor*cutT+(y1+crown*.72)*(1-cutT)],[0,cutFloor*cutT+(y1+crown)*(1-cutT)]);
const ring=half2.slice();for(let i=half2.length-2;i>0;i--)ring.push([-half2[i][0],half2[i][1]]);
rings.push({z,ring})}
const M=rings[0].ring.length,idx=[];
for(const q of rings)for(const[x,y]of q.ring)P.push(x,y,q.z);
for(let i=0;i<rings.length-1;i++)for(let j=0;j<M;j++){const a=i*M+j,b=i*M+(j+1)%M,c=a+M,d=b+M;idx.push(a,b,c,b,d,c)}
for(const[i,flip]of[[0,!0],[rings.length-1,!1]]){const q=rings[i],base=P.length/3;let cy=0;for(const[,y]of q.ring)cy+=y;cy/=M;P.push(0,cy,q.z);for(const[x,y]of q.ring)P.push(x,y,q.z);for(let j=0;j<M;j++){const a=base+1+j,b=base+1+(j+1)%M;flip?idx.push(base,b,a):idx.push(base,a,b)}}
const G=new THREE.BufferGeometry;G.setAttribute("position",new THREE.Float32BufferAttribute(P,3)),G.setIndex(idx);return applyBakedCarUVs(G,s)}

/**
 * Curved flared wheel arch fender lip sitting over each wheel.
 */
export function makeFenderArchGeo(innerR, outerR, depth, arcSpan = Math.PI * 0.96, bevel = 0.03) {
  const half = arcSpan * 0.5;
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outerR, Math.PI * 0.5 - half, Math.PI * 0.5 + half, false);
  shape.absarc(0, 0, innerR, Math.PI * 0.5 + half, Math.PI * 0.5 - half, true);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.02, depth - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: Math.min(bevel, (outerR - innerR) * 0.35),
    bevelSegments: 1,
    curveSegments: 10,
  });
  geo.translate(0, 0, -(depth - bevel * 2) * 0.5);
  geo.rotateY(-Math.PI / 2);
  applyBakedCarUVs(geo);
  return geo;
}

/**
 * Merges direct child meshes of `group` that share the exact same material
 * into a single BufferGeometry per material — cuts vehicle draw calls by ~6–8x
 * while keeping protected/detachable meshes completely untouched.
 */
export function batchDirectMeshesByMaterial(group, skipSet = null) {
  group.updateMatrixWorld(true);
  const buckets = new Map();
  const toRemove = [];

  for (const child of group.children) {
    if (!child.isMesh || !child.material || Array.isArray(child.material)) continue;
    if (skipSet && skipSet.has(child)) continue;
    const g = child.geometry;
    if (!g || !g.attributes.position) continue;
    const mat = child.material;
    if (!buckets.has(mat)) buckets.set(mat, []);
    buckets.get(mat).push(child);
  }

  for (const [mat, meshes] of buckets.entries()) {
    if (meshes.length < 2) continue;
    let totalVerts = 0;
    const prepared = [];
    for (const m of meshes) {
      const clone = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      clone.applyMatrix4(m.matrix);
      if (!clone.attributes.normal) clone.computeVertexNormals();
      const cnt = clone.attributes.position.count;
      if (!clone.attributes.uv) {
        clone.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(cnt * 2), 2));
      }
      prepared.push(clone);
      totalVerts += cnt;
    }
    const posArr = new Float32Array(totalVerts * 3);
    const nrmArr = new Float32Array(totalVerts * 3);
    const uvArr = new Float32Array(totalVerts * 2);
    let offset = 0;
    for (const g of prepared) {
      const cnt = g.attributes.position.count;
      posArr.set(g.attributes.position.array, offset * 3);
      nrmArr.set(g.attributes.normal.array, offset * 3);
      uvArr.set(g.attributes.uv.array, offset * 2);
      offset += cnt;
      g.dispose();
    }
    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    merged.setAttribute('normal', new THREE.BufferAttribute(nrmArr, 3));
    merged.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
    const batchMesh = new THREE.Mesh(merged, mat);
    group.add(batchMesh);
    for (const m of meshes) {
      toRemove.push(m);
    }
  }
  for (const m of toRemove) {
    group.remove(m);
  }
}

/**
 * Adds a rounded mesh with optional baked UV override to `parent`.
 */
export function addRoundedBox(parent, w, h, d, radius, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, segs = 3) {
  const m = new THREE.Mesh(makeRoundedBoxGeo(w, h, d, radius, segs), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

/**
 * Builds a sleek rounded alloy wheel with:
 *   - Rounded torus tire shoulders + tread cylinder
 *   - Deep-dish chrome outer barrel ring
 *   - Sculpted multi-spoke star alloy wheel (`spokeCount`: 5, 6, 8)
 *   - Center hub cap with lug accents
 *   - Inner brake rotor disc + performance brake caliper (non-spinning!)
 */
export function makeSmoothAlloyWheel({ radius = 0.46, width = 0.34, rimMat, chromeMat, hubMat, caliperMat, caliperColor = 0xd9261c, baseY = radius }) {
  return buildWheel(radius, width, rimMat, chromeMat || rimMat, hubMat, caliperMat || createBakedTrimMaterial(caliperColor, 0.4), baseY);
}

/* ---- Tumblehome, detailed wheels and cabin interior ---- */
const linearColor = (hex) => new THREE.Color(hex).convertSRGBToLinear();
const std = (color, metalness, roughness, extra = {}) => {
  const { envMapIntensity: _ign, ...rest } = extra;
  if (metalness >= 0.5) {
    return new THREE.MeshPhongMaterial({
      color: linearColor(color),
      specular: new THREE.Color(0xc8d2de).multiplyScalar(clamp(metalness * 0.85, 0.25, 1.0)),
      shininess: Math.round(clamp((1 - roughness) * 90, 12, 95)),
      ...rest,
    });
  }
  return new THREE.MeshLambertMaterial({ color: linearColor(color), ...rest });
};
/* narrow everything above the waistline so glass, pillars and roof lean inward like a real car */
export function tumblehome(body,belt,amt){
body.parent&&body.parent.updateMatrixWorld(!0),body.updateMatrixWorld(!0);
const inv=body.matrixWorld.clone().invert(),v=new THREE.Vector3();
body.traverse(m=>{if(!m.isMesh||m===body)return;const rel=inv.clone().multiply(m.matrixWorld),back=rel.clone().invert(),g=m.geometry.clone(),p=g.attributes.position;let hit=!1;for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i).applyMatrix4(rel);if(v.y>belt){v.x*=1-amt*Math.min(1,(v.y-belt)/.75),v.applyMatrix4(back),p.setXYZ(i,v.x,v.y,v.z),hit=!0}}hit&&(g.computeBoundingBox(),g.computeBoundingSphere(),m.geometry=g)})}
let rubberMat=null;
const getRubberMat=()=>rubberMat||(rubberMat=std(1710875,0,.86,{envMapIntensity:.45}));
const getDarkRimMat=()=>getDarkRimMat.m||(getDarkRimMat.m=std(2303790,.7,.5));
const getSteelMat=()=>getSteelMat.m||(getSteelMat.m=std(9082265,.95,.38));
function latheWheel(profile,seg=40){return new THREE.LatheGeometry(profile.map(p=>new THREE.Vector2(p[0],p[1])),seg).rotateZ(-Math.PI/2)}
export function buildWheelParts(spin,r,w,rimMat,chrome,hub){
const add=(geo,mat)=>{const m=new THREE.Mesh(geo,mat);return spin.add(m),m},rub=getRubberMat(),rr=r*.66;
/* tyre: bead, bulged sidewall, rounded shoulder, flat crown */
add(latheWheel([[rr,-w*.4],[r*.74,-w*.49],[r*.87,-w*.52],[r*.945,-w*.47],[r*.968,-w*.34],[r*.968,w*.34],[r*.945,w*.47],[r*.87,w*.52],[r*.74,w*.49],[rr,w*.4]]),rub);
for(const side of[-1,1]){const a=add(new THREE.TorusGeometry(r*.8,r*.012,6,40).rotateY(Math.PI/2),rub);a.position.x=side*w*.515}
const N=26,block=new THREE.BoxGeometry(w*.27,r*.05,r*.15),lug=new THREE.BoxGeometry(w*.16,r*.075,r*.12);
for(let i=0;i<N;i++){const a=i/N*Math.PI*2,stag=Math.PI/N;for(const[x,off,geo,rad,yaw]of[[-w*.3,0,block,r*.975,.28],[0,stag,block,r*.975,-.22],[w*.3,0,block,r*.975,-.28],[-w*.455,stag,lug,r*.94,0],[w*.455,stag,lug,r*.94,0]]){const q=a+off,m=add(geo,rub);m.position.set(x,Math.cos(q)*rad,Math.sin(q)*rad),m.rotation.set(q,yaw,0)}}
/* rim: dark barrel, machined lip, six twin spokes, hub and wheel nuts */
add(latheWheel([[rr*1.01,-w*.4],[rr*.9,-w*.36],[rr*.86,w*.36],[rr*1.01,w*.4]],32),getDarkRimMat());
for(const side of[-1,1]){
const lip=add(new THREE.TorusGeometry(rr*.95,rr*.055,8,40).rotateY(Math.PI/2),rimMat);lip.position.x=side*w*.41;
for(let i=0;i<6;i++)for(const d of[-.11,.11]){const a=i/6*Math.PI*2+d,sp=add(new THREE.BoxGeometry(w*.07,rr*.74,rr*.085),rimMat);sp.position.set(side*w*.33,Math.cos(a)*rr*.56,Math.sin(a)*rr*.56),sp.rotation.set(a+d*.35,0,0)}
const boss=add(new THREE.CylinderGeometry(rr*.27,rr*.3,w*.1,24).rotateZ(Math.PI/2),rimMat);boss.position.x=side*w*.33;
const cap=add(new THREE.CylinderGeometry(rr*.13,rr*.15,w*.08,20).rotateZ(Math.PI/2),chrome);cap.position.x=side*w*.4;
for(let i=0;i<6;i++){const a=i/6*Math.PI*2+.52,nut=add(new THREE.CylinderGeometry(rr*.035,rr*.035,w*.08,8).rotateZ(Math.PI/2),hub||chrome);nut.position.set(side*w*.39,Math.cos(a)*rr*.21,Math.sin(a)*rr*.21)}}}
export function buildWheel(r,w,rimMat,chrome,hub,caliper,baseY){
const mount=new THREE.Group,steer=new THREE.Group,spin=new THREE.Group;mount.add(steer),steer.add(spin);
buildWheelParts(spin,r,w,rimMat,chrome,hub);
const disc=new THREE.Mesh(new THREE.CylinderGeometry(r*.46,r*.46,w*.14,32).rotateZ(Math.PI/2),getSteelMat());steer.add(disc);
const cal=new THREE.Mesh(makeRoundedBoxGeo(w*.3,r*.3,r*.22,.03,2),caliper);cal.position.set(0,r*.2,r*.34),steer.add(cal);
return batchDirectMeshesByMaterial(spin),{mount,steerPivot:steer,spinGroup:spin,baseY,radius:r}}
export function addCabinInterior(body,{y,front,rows,half}){
const g=new THREE.Group,seat=std(2763567,0,.8,{envMapIntensity:.4}),trim=std(1316636,.1,.6,{envMapIntensity:.4});
for(const z of rows)for(const x of[-half,half])addRoundedBox(g,.46,.14,.44,.06,seat,x,y+.06,z,0,0,0,2),addRoundedBox(g,.46,.56,.14,.06,seat,x,y+.36,z+.24,-.12,0,0,2),addRoundedBox(g,.24,.16,.1,.045,seat,x,y+.74,z+.29,-.08,0,0,2);
addRoundedBox(g,half*4,.16,.3,.06,trim,0,y+.2,front,0,0,0,2);
const w=new THREE.Mesh(new THREE.TorusGeometry(.15,.022,8,28),trim);w.position.set(-half,y+.3,front+.24),w.rotation.x=-.35,g.add(w),batchDirectMeshesByMaterial(g);for(const m of g.children.slice()){m.userData.exteriorCabinOnly=!0;body.add(m)}}

