import './style.css';
import * as THREE from 'three';
import {
  clamp as nClamp,
  lerp as nLerp,
  smoothstep as nSmooth,
  fbm2D,
  ridgedNoise2D,
  warpedFbm2D,
  computeHeightFieldAO,
} from './noise.js';
import {
  createTerrainTextures,
  createRoadTextures,
  createRockTextures,
  createMossyRockTextures,
  createFoliageTextures,
  createWoodTextures,
  createRoofTextures,
  createHDRISkyTexture,
  createParticleTexture,
  createMetalMaps,
  createTireMaps,
  createVehicleWearMaps,
  createRearGlassMudMap,
  createTireSidewallMap,
  createPuddleTexture,
  createClothMaps,
  createFurrowMaps,
  createContactAOTexture,
} from './textures.js';
import { createRealisticJeep } from './jeepModel.js';
import { createVehicleState, stepVehiclePhysics, WHEEL_OFFSETS } from './vehiclePhysics.js';
import { createCollapseBody, stepCollapseBody, computeDamageVisualState } from './collapsePhysics.js';
import {
  buildDestructibleHut,
  buildDestructibleTemple,
  buildDestructibleTerraceSegment,
  buildDestructibleFence,
  buildDestructibleCrateStack,
  buildDestructibleBarrelStack,
  buildDestructibleCairn,
} from './destructibleStructures.js';
import { createReactiveWater } from './waterSystem.js';
import { createTireTrackSystem } from './tireTracks.js';
import { createMotionParticles } from './particles.js';
import {
  buildPineTreeLayers,
  buildAlpineSpruceLayers,
  buildBroadleafTreeLayers,
  buildGrassTuftGeo,
  buildShrubCardGeo,
  buildWildflowerCardGeo,
  buildRoadsideStoneGeo,
  buildMossyBoulderGeo,
  buildTreeLodGeo,
  createTreeLodTexture,
  createPineNeedleCardTexture,
  createBroadleafCardTexture,
  createGrassTuftTexture,
  createWildflowerTexture,
} from './treeBuilder.js';
import { createCinematicAtmosphere } from './atmosphere.js';
import { createMotionBlurPost, computeMotionBlurParams } from './motionBlur.js';
import { createAudioEngine } from './audioEngine.js';
import { createGpuScalerState, getGpuTierSettings, stepGpuScaler } from './androidGpuScaler.js';
import {
  LOD_NEAR,
  LOD_MID,
  LOD_HIDDEN,
  computePredictiveFocus,
  groupItemsIntoChunks,
  classifyChunkLod,
  stepStreamingBudget,
  computeAtmosphericFog,
} from './worldStreamer.js';
import {
  LEVELS,
  LEVEL_TIERS,
  MAPS,
  getLevelById,
  getLevelsForMap,
  isMapUnlocked,
  isLevelUnlocked,
  getHighestUnlockedLevel,
  sanitizeCheckpointPositions,
  computeStars,
  formatTime,
  loadLevelProgress,
  saveLevelProgress,
} from './levels.js';
import { createDenseForestMap } from './denseForestMap.js';

const T=THREE,$=id=>document.getElementById(id);
const loadScreenEl=$('loadScreen'),loadBarFillEl=$('loadBarFill'),loadStatusEl=$('loadStatus'),loadPctEl=$('loadPct');
function setLoadProgress(pct,text){
  const p=Math.max(0,Math.min(100,Math.round(pct)));
  if(loadBarFillEl)loadBarFillEl.style.width=p+'%';
  if(loadPctEl)loadPctEl.textContent=p+'%';
  if(loadStatusEl&&text)loadStatusEl.textContent=text;
}
setLoadProgress(12,'Initializing WebGL renderer…');

const isSoftwareGl=(()=>{
  try{
    const c=document.createElement('canvas');
    const gl=c.getContext('webgl2')||c.getContext('webgl');
    if(!gl)return true;
    const ext=gl.getExtension('WEBGL_debug_renderer_info');
    const param=ext?ext.UNMASKED_RENDERER_WEBGL:gl.RENDERER;
    const gpu=String(gl.getParameter(param));
    const lose=gl.getExtension('WEBGL_lose_context');
    if(lose)lose.loseContext();
    return/SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  }catch(_){return false}
})();

const isMobile=/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent||'');
const isLowRam=(typeof navigator!=='undefined'&&navigator.deviceMemory&&navigator.deviceMemory<=4)||isMobile;
const baseDpr=isSoftwareGl?1:Math.min(devicePixelRatio||1,isLowRam?1.15:1.75);
// Short-distance misty alpine fog seamlessly blended into the overcast-bright mountain sky (fast on Android!)
const FOG_COLOR=0xd0d8de,FOG_NEAR=isMobile?38:46,FOG_FAR=isMobile?148:192;
const scene=new T.Scene();scene.background=new T.Color(FOG_COLOR);scene.fog=new T.Fog(FOG_COLOR,FOG_NEAR,FOG_FAR);
const cam=new T.PerspectiveCamera(62,1,.5,isMobile?185:230);
const ren=new T.WebGLRenderer({
  antialias:!isSoftwareGl&&!isMobile,
  powerPreference:'high-performance',
  preserveDrawingBuffer:false,
  stencil:false,
  depth:true,
  desynchronized:true,
});
ren.setPixelRatio(baseDpr);
ren.shadowMap.enabled=true;
ren.shadowMap.type=isMobile?T.PCFShadowMap:T.PCFSoftShadowMap;
$('stage').prepend(ren.domElement);
const maxAniso=Math.min(ren.capabilities.getMaxAnisotropy(),isMobile?2:4);

// Procedural noise texture library (all generated in memory, zero external files)
setLoadProgress(28,'Synthesizing PBR terrain & road textures…');
const terrainTex=createTerrainTextures(maxAniso);
const roadTex=createRoadTextures(maxAniso);
const rockTex=createRockTextures(maxAniso);
const mossyRockTex=createMossyRockTextures(maxAniso);
const foliageTex=createFoliageTextures(maxAniso);
const woodTex=createWoodTextures(maxAniso);
const roofTex=createRoofTextures(maxAniso);
// Crisp late-afternoon Himalayan sun (~27 deg elevation) for balanced contrast and natural shadows
const sunVec=new T.Vector3(-24,13.5,-14);
const sunDir=sunVec.clone().normalize();
const hdriSkyMap=createHDRISkyTexture(sunDir,maxAniso);
const particleTex=createParticleTexture();
const metalTex=createMetalMaps(maxAniso);
const tireTex=createTireMaps(maxAniso);
const wearTex=createVehicleWearMaps(maxAniso);
const rearMudMap=createRearGlassMudMap(maxAniso);
const sidewallMap=createTireSidewallMap(maxAniso);
const puddleMap=createPuddleTexture();
const clothTex=createClothMaps(maxAniso);
const furrowTex=createFurrowMaps(maxAniso);
const contactAOMap=createContactAOTexture();
setLoadProgress(50,'Sculpting Himalayan valley & riverbeds…');
const contactAOMat=new T.MeshBasicMaterial({
  map:contactAOMap,
  transparent:true,
  depthWrite:false,
  opacity:0.48,
  polygonOffset:true,
  polygonOffsetFactor:-2,
  polygonOffsetUnits:-2,
});
const contactAOGeo=new T.PlaneGeometry(1,1);contactAOGeo.rotateX(-Math.PI/2);
const ensureUV2=geo=>{if(geo&&geo.attributes.uv&&!geo.attributes.uv2)geo.setAttribute('uv2',geo.attributes.uv);return geo};

// HDRI equirectangular sky background & PMREM environment reflections
scene.background=hdriSkyMap;
try{
  const pmrem=new T.PMREMGenerator(ren);
  pmrem.compileEquirectangularShader();
  const envRT=pmrem.fromEquirectangular(hdriSkyMap);
  scene.environment=envRT.texture;
  pmrem.dispose();
}catch(_){
  // Safe fallback if PMREM shader compilation fails on restricted software WebGL
}

const gpuScaler=createGpuScalerState({
  baseDpr,
  minDpr:isMobile?0.75:1.0,
  startTier:isSoftwareGl?0:(isMobile?1:2),
});
const initGpuCfg=getGpuTierSettings(gpuScaler);
let curRenderDpr=isSoftwareGl?baseDpr:initGpuCfg.dpr;
let curVegDistScale=initGpuCfg.vegDistScale||1.0;
const motionBlur=createMotionBlurPost(ren,innerWidth||1280,innerHeight||720,{maxPixelRatio:curRenderDpr});
motionBlur.setQuality(initGpuCfg);
let tall=false;
const clamp0=(n,a,b)=>Math.max(a,Math.min(b,n));
function fit(){tall=innerHeight>innerWidth;const W=tall?innerHeight:innerWidth,H=tall?innerWidth:innerHeight,s=$('stage').style;s.width=W+'px';s.height=H+'px';s.transform=tall?'translateX('+innerWidth+'px) rotate(90deg)':'none';ren.setPixelRatio(curRenderDpr);ren.setSize(W,H);motionBlur.setSize(W,H,curRenderDpr);$('wheel').style.width=Math.round(clamp0(H*.44,130,210))+'px';cam.aspect=W/H;cam.fov=55;cam.updateProjectionMatrix()}
onresize=fit;fit();

// Soft overcast-bright misty alpine lighting: cool sky bounce vs crisp balanced sunlight
const hemiLight=new T.HemisphereLight(0xa3c0df,0x5c574d,.72);
scene.add(hemiLight);
const sun=new T.DirectionalLight(0xfff4e2,1.34);sun.position.copy(sunVec);sun.castShadow=true;
Object.assign(sun.shadow.camera,{left:-34,right:34,top:34,bottom:-34,near:2,far:105});
const shSize=isSoftwareGl?512:(isMobile?768:2048);
sun.shadow.mapSize.set(shSize,shSize);sun.shadow.bias=-0.0005;sun.shadow.normalBias=0.035;sun.shadow.radius=isMobile?2.0:3.5;scene.add(sun);
// Gentle neutral-warm rim kicker tracking the car for natural clearcoat highlights & orange paint pop
const carGlint=new T.PointLight(0xfff5e6,0.72,16,1.5);scene.add(carGlint);

const M=c=>new T.MeshLambertMaterial({color:c});
const woodMatCache=new Map();
const woodMat=c=>{if(!woodMatCache.has(c))woodMatCache.set(c,new T.MeshStandardMaterial({color:c,map:woodTex.map,normalMap:woodTex.normalMap,normalScale:new T.Vector2(.62,.62),roughnessMap:woodTex.roughnessMap,aoMap:woodTex.aoMap,aoMapIntensity:.85,roughness:1.0,metalness:0,envMapIntensity:.28}));return woodMatCache.get(c)};
const roofMatCache=new Map();
const roofMat=c=>{if(!roofMatCache.has(c))roofMatCache.set(c,new T.MeshStandardMaterial({color:c,map:roofTex.map,normalMap:roofTex.normalMap,normalScale:new T.Vector2(.95,.95),roughnessMap:roofTex.roughnessMap,aoMap:roofTex.aoMap,aoMapIntensity:.88,roughness:1.0,metalness:.06,envMapIntensity:.34}));return roofMatCache.get(c)};
const folMatCache=new Map();
const folMat=c=>{if(!folMatCache.has(c))folMatCache.set(c,new T.MeshStandardMaterial({color:c,map:foliageTex.map,normalMap:foliageTex.normalMap,normalScale:new T.Vector2(.72,.72),roughnessMap:foliageTex.roughnessMap,aoMap:foliageTex.aoMap,aoMapIntensity:.78,roughness:1.0,metalness:0,envMapIntensity:.24}));return folMatCache.get(c)};
const rockMatCache=new Map();
const rockMat=c=>{if(!rockMatCache.has(c))rockMatCache.set(c,new T.MeshStandardMaterial({color:c,map:rockTex.map,normalMap:rockTex.normalMap,normalScale:new T.Vector2(1.25,1.25),roughnessMap:rockTex.roughnessMap,aoMap:rockTex.aoMap,aoMapIntensity:.95,roughness:1.0,metalness:.04,envMapIntensity:.32}));return rockMatCache.get(c)};
const furrowMatCache=new Map();
const furrowMat=c=>{if(!furrowMatCache.has(c))furrowMatCache.set(c,new T.MeshStandardMaterial({color:c,map:foliageTex.map,normalMap:furrowTex.normalMap,normalScale:new T.Vector2(.85,.85),roughnessMap:furrowTex.roughnessMap,aoMap:furrowTex.aoMap,aoMapIntensity:.85,roughness:1.0,metalness:0,envMapIntensity:.24}));return furrowMatCache.get(c)};
const clothMatCache=new Map();
const clothMat=c=>{if(!clothMatCache.has(c))clothMatCache.set(c,new T.MeshStandardMaterial({color:c,normalMap:clothTex.normalMap,normalScale:new T.Vector2(.55,.55),roughnessMap:clothTex.roughnessMap,roughness:1.0,metalness:0,envMapIntensity:.25,side:T.DoubleSide}));return clothMatCache.get(c)};
const brassRoofMat=new T.MeshStandardMaterial({color:0xd59a2b,normalMap:metalTex.normalMap,normalScale:new T.Vector2(.45,.45),roughnessMap:metalTex.brassRoughnessMap,aoMap:metalTex.aoMap,aoMapIntensity:.75,roughness:1.0,metalness:.72,envMapIntensity:1.15});

function add(p,geo,c,x,y,z){ensureUV2(geo);const m=new T.Mesh(geo,c.isMaterial?c:M(c));m.position.set(x,y,z);m.castShadow=true;p.add(m);return m}
const box=(p,w,h,d,c,x,y,z)=>add(p,new T.BoxGeometry(w,h,d),c,x,y,z);
function sign(text,bg,fg,w,h){const c=document.createElement('canvas');c.width=512;c.height=Math.round(512*h/w);const g=c.getContext('2d');g.fillStyle=bg;g.fillRect(0,0,512,c.height);g.fillStyle=fg;g.textAlign='center';g.textBaseline='middle';g.font='900 '+Math.min(c.height*.65,860/text.length*1.1)+'px system-ui';g.fillText(text,256,c.height/2);return new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:new T.CanvasTexture(c)}))}

// Helper to perturb rock/mountain geometries with deterministic procedural noise
function noisyGeometry(geo,amp,freq,seed,keepRadius=false){
  const pos=geo.attributes.position;
  for(let i=0;i<pos.count;i++){
    const vx=pos.getX(i),vy=pos.getY(i),vz=pos.getZ(i);
    const n=fbm2D(vx*freq+vy*freq*0.7,vz*freq-vy*freq*0.5,{octaves:3,seed});
    const r=ridgedNoise2D(vx*freq*1.1,vz*freq*1.1+vy*freq*0.6,{octaves:2,seed:seed+19});
    const disp=1+(n*0.7+(r-0.5)*0.6)*amp;
    if(keepRadius){
      const s=nClamp(disp,1-amp*0.65,1+amp*0.55);
      pos.setXYZ(i,vx*s,vy*s,vz*s);
    }else{
      pos.setXYZ(i,vx*disp,vy*(1+(n*0.35)*amp),vz*disp);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

// Vehicle is built via createRealisticJeep() from ./jeepModel.js

const rnd=(a,b)=>a+Math.random()*(b-a),clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),mix=(a,b,t)=>a+(b-a)*t,sm=t=>{t=clamp(t,0,1);return t*t*(3-2*t)};
const WATER=-1.3,riverZ=x=>35+30*Math.sin(x/60),streamX=z=>-190+25*Math.sin(z/45);
const lakes=[[75,-48,34],[200,170,45],[-60,230,30]];
const hill=(x,z,cx,cz,h,r)=>h*Math.exp(-((x-cx)**2+(z-cz)**2)/r);
const rocky=(x,z)=>sm(1-Math.hypot(x-190,z+150)/90);

// Domain-warped fBm + ridged multifractal terrain (replaces repetitive sine grid)
const base=(x,z)=>{
  const rolling=warpedFbm2D(x*0.0085,z*0.0085,{octaves:4,lacunarity:2.05,gain:0.5,warpStrength:0.75,warpFreq:0.9,seed:13});
  const detail=fbm2D(x*0.028,z*0.028,{octaves:3,lacunarity:2.1,gain:0.48,seed:71});
  const ridge=ridgedNoise2D(x*0.011,z*0.011,{octaves:3,lacunarity:2.0,gain:0.5,seed:149});
  const hills=
    hill(x,z,-110,-120,34,2600)+
    hill(x,z,120,-260,55,6000)+
    hill(x,z,-270,60,40,4000)+
    hill(x,z,40,-190,22,1800);
  // Sculpt alpine peaks with ridged noise proportional to elevation
  const peakSculpt=Math.max(0,hills-6)*(ridge-0.38)*0.42;
  const dist=Math.hypot(x,z);
  const rim=Math.max(0,dist-330)*(0.26+ridge*0.14);
  return 5+rolling*9.2+detail*2.4+hills+peakSculpt+rim;
};

const roadY=(x,z)=>{const d=Math.min(Math.abs(z-riverZ(x)),Math.abs(x-streamX(z)));return mix(-1.9,base(x,z)*.85,sm((d-7)/35))};
// Logical, connected Valley Rally Road Network (R0–R5) aligned 1:1 with Levels 1–10
const routes=[
 // R0 Main Valley Ring
 [[0,128],[72,122],[148,86],[182,12],[158,-74],[88,-112],[0,-138],[-86,-104],[-158,-24],[-152,74],[-86,124],[0,128]],
 // R1 Central River-Ford Spine
 [[0,128],[4,78],[6,30],[10,-28],[18,-88],[0,-138]],
 // R2 East Terrace & Hamlet Spur
 [[0,128],[44,146],[102,166],[198,136],[232,72],[148,86]],
 // R3 NE Rock Garden & Snow Temple Ascent
 [[158,-74],[194,-124],[186,-184],[132,-248],[72,-238],[18,-196],[0,-138]],
 // R4 SW Deep Jungle Loop
 [[-86,124],[-134,178],[-144,242],[-206,206],[-224,128],[-152,74]],
 // R5 West Waterfall Cliff & High Pass
 [[-152,74],[-238,56],[-250,-18],[-212,-108],[-124,-148],[-86,-104]],
];
const pts=[],cells={},curves=routes.map(r=>new T.CatmullRomCurve3(r.map(p=>new T.Vector3(p[0],0,p[1]))).getSpacedPoints(220));
curves.forEach(c=>c.forEach(p=>{const q=[p.x,p.z,roadY(p.x,p.z)];pts.push(q);const k=Math.floor(p.x/24)+','+Math.floor(p.z/24);(cells[k]=cells[k]||[]).push(q)}));
function near(x,z){let best=576,y=0;const i=Math.floor(x/24),j=Math.floor(z/24);for(let a=-1;a<2;a++)for(let b=-1;b<2;b++)for(const p of cells[(i+a)+','+(j+b)]||[]){const q=(p[0]-x)**2+(p[1]-z)**2;if(q<best){best=q;y=p[2]}}return[Math.sqrt(best),y]}
function H(x,z){const[rd,y]=near(x,z);let h=base(x,z);
 h=mix(h,-3.6,sm(1-Math.abs(z-riverZ(x))/18));h=mix(h,-3.2,sm(1-Math.abs(x-streamX(z))/14));
 for(const[a,b,r]of lakes)h=mix(h,-4,sm((r-Math.hypot(x-a,z-b))/14));
 return mix(h,y,sm((14-rd)/10))}
const N=260,S=840,G=[];for(let j=0;j<=N;j++)for(let i=0;i<=N;i++)G.push(H(i*S/N-S/2,j*S/N-S/2));
// Exact Three.js PlaneGeometry triangle height interpolation (diagonal from (i,j+1) to (i+1,j))
// Eliminates bilinear-vs-triangle mismatch across steep slopes and mountain ridges!
function hAt(x,z){
  const u=clamp((x+S/2)/S*N,0,N-.001),w=clamp((z+S/2)/S*N,0,N-.001);
  const i=u|0,j=w|0,fx=u-i,fz=w-j,k=j*(N+1)+i;
  const hA=G[k],hB=G[k+1],hC=G[k+N+1],hD=G[k+N+2];
  if(fx+fz<=1)return hA+(hB-hA)*fx+(hC-hA)*fz;
  return hD+(hC-hD)*(1-fx)+(hB-hD)*(1-fz);
}

// Natural Kashmir Himalayan biome palette (muted alpine moss, dry straw grass, rich loam, granite & crisp snowline)
const tg=new T.PlaneGeometry(S,S,N,N);tg.rotateX(-Math.PI/2);
const P=tg.attributes.position,col=[];
const cSand=new T.Color(0x706351),cMud=new T.Color(0x473d31),cMeadow=new T.Color(0x4c6137),
      cDryGrass=new T.Color(0x6d6142),cForest=new T.Color(0x2f4328),cAlpine=new T.Color(0x575641),
      cRock=new T.Color(0x605e5b),cSlate=new T.Color(0x43464b),cSnow=new T.Color(0xebeef2),cTmp=new T.Color(),C=new T.Color();
const terrainAO=computeHeightFieldAO(G,N,S/N,1.05,0.48);
for(let i=0;i<P.count;i++){
  const x=P.getX(i),z=P.getZ(i),h=G[i];
  P.setY(i,h);
  const slope=Math.hypot(hAt(x+3,z)-hAt(x-3,z),hAt(x,z+3)-hAt(x,z-3))/6;
  const biomeWarp=warpedFbm2D(x*0.014,z*0.014,{octaves:3,warpStrength:0.8,seed:307});
  const micro=fbm2D(x*0.085,z*0.085,{octaves:3,seed:419});
  const strata=ridgedNoise2D(x*0.032,z*0.032+h*0.08,{octaves:2,seed:503});

  // Natural dry-grass patches breaking up olive meadow -> deep deodar forest -> muted alpine tundra
  const hWarp=h+biomeWarp*3.2+micro*1.1;
  C.copy(cMeadow);
  C.lerp(cDryGrass,nSmooth((biomeWarp+0.12)*1.35)*0.62);
  C.lerp(cForest,nSmooth((hWarp-5.2)/6.5));
  C.lerp(cAlpine,nSmooth((hWarp-14.5)/7.5));

  // Damp earthy dirt shoulder beside roads for grounded real-world transition
  const rdDist=near(x,z)[0];
  C.lerp(cMud,nSmooth((7.2-rdDist)/4.0)*0.48);

  // Rocky outcrops & steep weathered slate cliffs
  const rockMix=nClamp(nSmooth((slope-0.34+strata*0.18-0.08)/0.34)+rocky(x,z)*nSmooth((strata-0.35)/0.4)*0.68,0,1);
  cTmp.copy(cRock).lerp(cSlate,nSmooth((strata-0.35)/0.5)*0.65);
  C.lerp(cTmp,rockMix);

  // Wet riverbank silt/sand near WATER
  const shoreMix=1-nSmooth((h-WATER-0.15+micro*0.45)/1.7);
  cTmp.copy(cSand).lerp(cMud,nSmooth((WATER+0.1-h)/1.0));
  C.lerp(cTmp,shoreMix);

  // Natural warm-tinted evening snowline
  const snowMix=nSmooth((hWarp-25.5-slope*8.5)/5.5);
  C.lerp(cSnow,snowMix);

  // Subtle organic brightness variation + horizon-based macro terrain AO
  C.offsetHSL(biomeWarp*0.015,micro*0.04,micro*0.048+(strata-0.5)*0.035);
  const aoFactor=terrainAO[i];
  col.push(C.r*aoFactor,C.g*aoFactor,C.b*aoFactor);
}
tg.setAttribute('color',new T.Float32BufferAttribute(col,3));ensureUV2(tg);tg.computeVertexNormals();
const land=new T.Mesh(tg,new T.MeshStandardMaterial({
  vertexColors:true,
  map:terrainTex.map,
  normalMap:terrainTex.normalMap,
  normalScale:new T.Vector2(.84,.84),
  roughnessMap:terrainTex.roughnessMap,
  aoMap:terrainTex.aoMap,
  aoMapIntensity:.82,
  roughness:1.0,
  metalness:0.0,
  envMapIntensity:.24,
}));
land.receiveShadow=true;scene.add(land);

// Real-time interactive GLSL water surface with TRUE planar mirror reflections & kinetic car-force wake
const reactiveWater=createReactiveWater(scene,{
  size:S,waterLevel:WATER,heightAt:hAt,sunDir,
  fogColor:FOG_COLOR,fogNear:FOG_NEAR,fogFar:FOG_FAR,
  reflWidth:isSoftwareGl||isMobile?320:640,
  reflHeight:isSoftwareGl||isMobile?180:360,
  segments:isMobile?88:128,
});
// Cinematic volumetric 5:30 PM sun shafts, drifting valley mist banks & low sun corona halo
const atmosphere=createCinematicAtmosphere(scene,{sunDir,heightAt:hAt,waterLevel:WATER});

// Realistic crowned Himalayan gravel roads with 5 lateral segments, damp twin tire ruts & dry verge shoulders
const ROAD_HALF_W=3.2;
const ROAD_COLS=[[-1.0,0.05],[-0.5,0.16],[0.0,0.21],[0.5,0.16],[1.0,0.05]];
const roadMat=new T.MeshStandardMaterial({
  map:roadTex.map,
  normalMap:roadTex.normalMap,
  normalScale:new T.Vector2(1.05,1.05),
  roughnessMap:roadTex.roughnessMap,
  aoMap:roadTex.aoMap,
  aoMapIntensity:.88,
  roughness:1.0,
  metalness:0.0,
  envMapIntensity:.28,
  transparent:true,
  depthWrite:false,
  alphaTest:0.03,
  side:T.DoubleSide,
  polygonOffset:true,
  polygonOffsetFactor:-1,
  polygonOffsetUnits:-1,
});
curves.forEach((c,n)=>{
  const cols=ROAD_COLS.length,v=[],uv=[],ix=[];let dist=0;
  c.forEach((p,i)=>{
    if(i)dist+=Math.hypot(p.x-c[i-1].x,p.z-c[i-1].z);
    const a=c[Math.max(0,i-1)],b=c[Math.min(c.length-1,i+1)],l=Math.hypot(b.x-a.x,b.z-a.z)||1;
    const nx=-(b.z-a.z)/l,nz=(b.x-a.x)/l;
    for(let ci=0;ci<cols;ci++){
      const[lat,lift]=ROAD_COLS[ci];
      const x=p.x+nx*lat*ROAD_HALF_W,z=p.z+nz*lat*ROAD_HALF_W;
      v.push(x,hAt(x,z)+lift+n*.004,z);
      uv.push(ci/(cols-1),dist/6.8);
    }
    if(i){
      const row=i*cols,prev=(i-1)*cols;
      for(let ci=0;ci<cols-1;ci++){
        const p0=prev+ci,p1=p0+1,c0=row+ci,c1=c0+1;
        ix.push(p0,p1,c0,p1,c1,c0);
      }
    }
  });
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(v,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));ensureUV2(g);g.setIndex(ix);g.computeVertexNormals();
  const m=new T.Mesh(g,roadMat);m.receiveShadow=true;scene.add(m);
});
// Non-blocking roadside timber trail markers along outer shoulders of main loop & valley spur
const postGeo=new T.CylinderGeometry(0.055,0.075,0.92,6).translate(0,0.46,0);
const postMat=woodMat(0x6b4b32);
const reflMat=new T.MeshStandardMaterial({color:0xf2f0ea,emissive:0xf2a830,emissiveIntensity:0.25,roughness:0.3});
const reflGeo=new T.BoxGeometry(0.08,0.14,0.08);
const solid=[],bendCells=new Map(),activeBent=[],prayerFlags=[],dm=new T.Object3D(),aoM=new T.Object3D(),tintC=new T.Color(),_up=new T.Vector3(0,1,0),_nrm=new T.Vector3(),_bEuler=new T.Euler();
const damagedObjects=[];
const activeCollapses=[];
const destructibleStructures=[];
// Zero-allocation pooled flying debris chunks (wood splinters, stone chips, planks) — friendly to low-RAM Android!
const DEBRIS_POOL_N=isLowRam?28:48;
const debrisGeo=new T.DodecahedronGeometry(0.24,0);
const debrisPool=Array.from({length:DEBRIS_POOL_N},()=>{
  const m=new T.Mesh(debrisGeo,new T.MeshStandardMaterial({color:0x665544,roughness:0.9,metalness:0.0}));
  m.visible=false;m.castShadow=false;m.receiveShadow=false;
  scene.add(m);
  return{m,vx:0,vy:0,vz:0,rx:0,ry:0,life:0,active:false};
});
let debrisHead=0;
function spawnDebris(x,y,z,dirX,dirZ,rgb,count,impact){
  const n=Math.min(count,isLowRam?6:10);
  for(let i=0;i<n;i++){
    const d=debrisPool[debrisHead];debrisHead=(debrisHead+1)%DEBRIS_POOL_N;
    d.m.visible=true;d.m.position.set(x+rnd(-.35,.35),y+rnd(0.2,1.1),z+rnd(-.35,.35));
    d.m.scale.set(rnd(0.45,1.25),rnd(0.35,0.9),rnd(0.55,1.4));
    d.m.material.color.setRGB(rgb[0]*rnd(0.78,1.12),rgb[1]*rnd(0.78,1.12),rgb[2]*rnd(0.78,1.12));
    const spd=Math.min(12,2.2+impact*0.48)*rnd(0.5,1.25);
    d.vx=dirX*spd+rnd(-3.5,3.5);
    d.vy=rnd(2.6,6.8);
    d.vz=dirZ*spd+rnd(-3.5,3.5);
    d.rx=rnd(-8,8);d.ry=rnd(-8,8);
    d.life=rnd(2.5,5.0);d.active=true;
  }
}
function spawnGroundDust(x,y,z,rgb,count=8,spread=2.8){
  for(let i=0;i<count;i++){
    fxParticles.spawn(
      x+rnd(-spread*.5,spread*.5),y+rnd(0.1,0.5),z+rnd(-spread*.5,spread*.5),
      rnd(-2.4,2.4),rnd(0.8,3.2),rnd(-2.4,2.4),
      rgb[0],rgb[1],rgb[2],rnd(0.6,1.35),0.68,2.2,2.4,1.6,0.92
    );
  }
}
function startObstacleCollapse(o,dirX,dirZ,impactSpeed,broken){
  if(o.struct){
    o.struct.triggerImpact(dirX,dirZ,impactSpeed,broken);
    return;
  }
  const dmg=1-o.hp;
  o.cBody=createCollapseBody({type:o.type,impactSpeed,dirX,dirZ,broken,dmgRatio:dmg});
  if(o.type==='post'&&broken&&o.cap){
    o.capV={vx:dirX*clamp(impactSpeed*0.55,2,9)+rnd(-1.5,1.5),vy:rnd(2.5,5.2),vz:dirZ*clamp(impactSpeed*0.55,2,9)+rnd(-1.5,1.5),rx:rnd(-9,9),ry:rnd(-9,9),active:true};
  }
  if(activeCollapses.indexOf(o)===-1)activeCollapses.push(o);
}
function applyCollapsePose(o){
  const cb=o.cBody;
  if(!cb)return;
  const fallYaw=Math.atan2(cb.nx,cb.nz);
  const ang=cb.angle+cb.wobble;
  if(o.mesh){
    if(o.type==='post'){
      o.mesh.position.set(o.x+cb.nx*cb.slideDist,o.py+Math.sin(ang)*0.12,o.z+cb.nz*cb.slideDist);
      o.mesh.rotation.set(ang,fallYaw,0);
    }else if(o.type==='terrace'){
      const p=clamp(ang/Math.max(cb.targetAngle,0.05),0,1);
      o.mesh.position.y=o.py-p*(cb.broken?0.48:0.16);
      o.mesh.scale.y=1-p*(cb.broken?0.52:0.22);
      o.mesh.rotation.z=ang*(cb.nx>=0?1:-1);
    }
  }else if(o.ms){
    const sW=o.sW||o.s,sH=o.sH||o.s;
    if(o.type==='pine'||o.type==='spruce'||o.type==='broadleaf'){
      _bEuler.set(Math.cos(fallYaw)*ang,o.rotY,Math.sin(fallYaw)*ang,'YXZ');
      dm.position.set(o.x+cb.nx*cb.slideDist,o.h-(cb.broken?Math.sin(ang)*0.22:0),o.z+cb.nz*cb.slideDist);
      const bm=cb.broken?0.95:1;
      dm.scale.set(sW*bm,sH*bm,sW*bm);
      dm.rotation.copy(_bEuler);dm.updateMatrix();
    }else{
      const p=clamp(ang/Math.max(cb.targetAngle,0.05),0,1);
      const shrink=cb.broken?1-p*0.44:1-p*0.18;
      _bEuler.set(ang*0.55*(cb.nz>=0?1:-1),o.rotY+ang*0.75,ang*0.45*(cb.nx>=0?1:-1),'YXZ');
      dm.position.set(o.x+cb.nx*cb.slideDist,o.h-p*(cb.broken?o.s*0.30:0.14),o.z+cb.nz*cb.slideDist);
      dm.scale.set(o.s*shrink,o.s*shrink*(cb.broken?0.58:0.9),o.s*shrink);
      dm.rotation.copy(_bEuler);dm.updateMatrix();
    }
    for(let m=0;m<o.ms.length;m++){
      o.ms[m].setMatrixAt(o.idx,dm.matrix);
      o.ms[m].instanceMatrix.needsUpdate=true;
      if(o.ms[m].instanceColor&&cb.broken&&cb.settled){
        tintC.setRGB(0.55,0.50,0.46);
        o.ms[m].setColorAt(o.idx,tintC);
        o.ms[m].instanceColor.needsUpdate=true;
      }
    }
    if(o.midMesh){
      o.midMesh.setMatrixAt(o.idx,dm.matrix);
      o.midMesh.instanceMatrix.needsUpdate=true;
    }
  }
}
[curves[0],curves[1]].forEach(c=>{
  for(let i=8;i<c.length-4;i+=14){
    const p=c[i],a=c[i-1],b=c[i+1],l=Math.hypot(b.x-a.x,b.z-a.z)||1;
    const nx=-(b.z-a.z)/l,nz=(b.x-a.x)/l,side=(i/14)%2===0?1:-1;
    const px=p.x+nx*side*(ROAD_HALF_W+0.58),pz=p.z+nz*side*(ROAD_HALF_W+0.58),py=hAt(px,pz);
    if(py<WATER+0.25)continue;
    const post=add(scene,postGeo,postMat,px,py,pz);post.castShadow=!isLowRam;post.receiveShadow=true;
    const cap=add(scene,reflGeo,reflMat,px,py+0.78,pz);cap.castShadow=false;
    solid.push({x:px,z:pz,r:0.22,type:'post',hp:1,broken:false,mesh:post,cap,py});
  }
});
const clear=(x,z,r)=>near(x,z)[0]>r;
const terrainNormal=(x,z)=>{const hx=hAt(x+1.5,z)-hAt(x-1.5,z),hz=hAt(x,z+1.5)-hAt(x,z-1.5);return _nrm.set(-hx,3,-hz).normalize()};
function addBuildingAO(x,z,w,d){const m=new T.Mesh(contactAOGeo,contactAOMat);m.position.set(x,hAt(x,z)+0.09,z);m.quaternion.setFromUnitVectors(_up,terrainNormal(x,z));m.scale.set(w,1,d);scene.add(m)}
const lodChunks=[];
const _lodFrustum=new T.Frustum(),_lodProj=new T.Matrix4();
function scatter(n,layers,r,lo,hi,where,tintAmt=0,aoScale=0,bendable=false,castSh=false,matType='rock',opts={}){
 const{aspectSpread=0,yOffset=0,autumnChance=0,minRoadDist=0}=opts;
 // In Three.js r128, InstancedMesh.frustumCulled uses only the base geometry sphere at (0,0,0)
 // so world-spanning scatter batches must keep frustumCulled=false to never vanish off-origin.
 const ms=layers.map(([geo,c,depthMat])=>{ensureUV2(geo);const m=new T.InstancedMesh(geo,c.isMaterial?c:M(c),n);m.castShadow=castSh&&!isLowRam;m.receiveShadow=castSh;if(depthMat)m.customDepthMaterial=depthMat;m.frustumCulled=false;scene.add(m);return m});
 const aoMesh=aoScale>0?new T.InstancedMesh(contactAOGeo,contactAOMat,n):null;
 if(aoMesh){aoMesh.frustumCulled=false;scene.add(aoMesh)}
 let count=0;
 for(let i=0,t=0;i<n&&t<n*12;t++){const[x,z]=where?where():[rnd(-350,350),rnd(-350,350)],s=rnd(lo,hi),h=hAt(x,z);
 if(h<-.6||h>34||!clear(x,z,minRoadDist||(6+s))||Math.hypot(x,z-124)<14)continue;
 const sW=aspectSpread?s*rnd(1-aspectSpread,1+aspectSpread*0.85):s;
 const sH=aspectSpread?s*rnd(1-aspectSpread*0.65,1+aspectSpread*1.15):s;
 const rotY=rnd(0,6.283);
 dm.position.set(x,h+yOffset,z);dm.scale.set(sW,sH,sW);dm.rotation.set(0,rotY,0);dm.updateMatrix();
 const nTint=tintAmt?fbm2D(x*0.04,z*0.04,{octaves:2,seed:613})*tintAmt:0;
 const isAutumn=autumnChance>0&&Math.random()<autumnChance;
 const tR=isAutumn?1.24+nTint*0.35:1+nTint*0.82;
 const tG=isAutumn?0.96+nTint*0.25:1+nTint*0.82;
 const tB=isAutumn?0.58+nTint*0.18:1+nTint*0.62;
 ms.forEach((m,li)=>{
   m.setMatrixAt(i,dm.matrix);
   if(tintAmt||autumnChance){tintC.setRGB(li===0?1+nTint*0.28:tR,li===0?1+nTint*0.25:tG,li===0?1+nTint*0.22:tB);m.setColorAt(i,tintC)}
 });
 if(aoMesh){aoM.position.set(x,h+0.07,z);aoM.quaternion.setFromUnitVectors(_up,terrainNormal(x,z));aoM.scale.set(sW*aoScale,1,sW*aoScale);aoM.updateMatrix();aoMesh.setMatrixAt(i,aoM.matrix)}
 if(bendable){
   const k=Math.floor(x/12)+','+Math.floor(z/12);
   let arr=bendCells.get(k);if(!arr){arr=[];bendCells.set(k,arr)}
   arr.push({x,z,h,s:sW,sH,rotY,rx:0,rz:0,rvx:0,rvz:0,active:false,crushed:false,ms,idx:i});
 }
 if(r*sW>.55)solid.push({x,z,r:r*sW,type:matType,hp:1,broken:false,ms,idx:i,h:h+yOffset,s:sW,sW,sH,rotY,origTint:[tR,tG,tB]});i++;count=i}
 ms.forEach(m=>{m.count=count;m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true});
 if(aoMesh){aoMesh.count=count;aoMesh.instanceMatrix.needsUpdate=true}}

// Spatial grid-chunked instanced scatter with real r128 bounding-sphere frustum + distance LOD!
function scatterLodChunks(positions,geo,mat,lo,hi,maxDist,tintAmt=0.14,yOffset=0,gridSize=120){
 const buckets=new Map();
 for(let i=0;i<positions.length;i++){
   const p=positions[i];
   const cx=Math.floor(p.x/gridSize),cz=Math.floor(p.z/gridSize);
   const k=cx+','+cz;
   let b=buckets.get(k);if(!b){b={cx:(cx+0.5)*gridSize,cz:(cz+0.5)*gridSize,items:[]};buckets.set(k,b)}
   b.items.push(p);
 }
 buckets.forEach(b=>{
   const n=b.items.length;if(!n)return;
   const mesh=new T.InstancedMesh(geo,mat,n);
   mesh.castShadow=false;mesh.receiveShadow=false;mesh.frustumCulled=false;
   let minY=Infinity,maxY=-Infinity;
   for(let i=0;i<n;i++){
     const it=b.items[i];
     if(it.h<minY)minY=it.h;
     if(it.h>maxY)maxY=it.h;
     const s=it.s!==undefined?it.s:rnd(lo,hi);
     const sY=it.sY!==undefined?it.sY:s*rnd(0.78,1.22);
     const ry=rnd(0,6.283);
     dm.position.set(it.x,it.h+yOffset,it.z);dm.scale.set(s,sY,s);dm.rotation.set(it.rx||0,ry,it.rz||0);dm.updateMatrix();
     mesh.setMatrixAt(i,dm.matrix);
     if(tintAmt){
       const nt=fbm2D(it.x*0.05,it.z*0.05,{octaves:2,seed:619})*tintAmt;
       tintC.setRGB(1+nt*0.85,1+nt*0.85,1+nt*0.7);
       mesh.setColorAt(i,tintC);
     }
   }
   mesh.instanceMatrix.needsUpdate=true;
   if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
   const cy=(minY+maxY)*0.5;
   const rad=Math.hypot(gridSize*0.72,(maxY-minY)*0.5)+2.5;
   const sphere=new T.Sphere(new T.Vector3(b.cx,cy,b.cz),rad);
   scene.add(mesh);
   lodChunks.push({mesh,cx:b.cx,cz:b.cz,sphere,maxDist:maxDist+gridSize*0.5});
 });
}

const streamChunks=[];
// True chunk-based progressive 2-tier LOD streaming (NEAR=full alpha-cards+shadows, MID=4-tri silhouette, HIDDEN=fog-culled)
function scatterStreamedTrees(n,layers,lodGeo,lodMat,r,lo,hi,where,tintAmt=0.20,aoScale=4.0,matType='pine',opts={}){
 const{aspectSpread=0.20,autumnChance=0,gridSize=82}=opts;
 const items=[];
 for(let i=0,t=0;i<n&&t<n*14;t++){
   const[x,z]=where?where():[rnd(-345,345),rnd(-345,345)];
   const s=rnd(lo,hi),h=hAt(x,z);
   if(h<-.6||h>34||!clear(x,z,6+s)||Math.hypot(x,z-124)<14)continue;
   const sW=aspectSpread?s*rnd(1-aspectSpread,1+aspectSpread*0.85):s;
   const sH=aspectSpread?s*rnd(1-aspectSpread*0.65,1+aspectSpread*1.15):s;
   const rotY=rnd(0,6.283);
   const nTint=tintAmt?fbm2D(x*0.04,z*0.04,{octaves:2,seed:613})*tintAmt:0;
   const isAutumn=autumnChance>0&&Math.random()<autumnChance;
   const tR=isAutumn?1.30+nTint*0.32:1+nTint*0.82;
   const tG=isAutumn?0.98+nTint*0.24:1+nTint*0.82;
   const tB=isAutumn?0.52+nTint*0.18:1+nTint*0.62;
   items.push({x,z,h,s:sW,sW,sH,rotY,nTint,tR,tG,tB});
   i++;
 }
 const rawChunks=groupItemsIntoChunks(items,gridSize);
 rawChunks.forEach(rc=>{
   const cnt=rc.items.length;if(!cnt)return;
   const ms=layers.map(([geo,c,depthMat])=>{
     ensureUV2(geo);
     const m=new T.InstancedMesh(geo,c.isMaterial?c:M(c),cnt);
     m.castShadow=!isLowRam;m.receiveShadow=true;
     if(depthMat)m.customDepthMaterial=depthMat;
     m.frustumCulled=false;
     scene.add(m);
     return m;
   });
   const midMesh=new T.InstancedMesh(lodGeo,lodMat,cnt);
   midMesh.castShadow=false;midMesh.receiveShadow=false;midMesh.frustumCulled=false;
   midMesh.visible=false;
   scene.add(midMesh);
   const aoMesh=aoScale>0?new T.InstancedMesh(contactAOGeo,contactAOMat,cnt):null;
   if(aoMesh){aoMesh.frustumCulled=false;scene.add(aoMesh)}
   for(let i=0;i<cnt;i++){
     const it=rc.items[i];
     dm.position.set(it.x,it.h,it.z);dm.scale.set(it.sW,it.sH,it.sW);dm.rotation.set(0,it.rotY,0);dm.updateMatrix();
     ms.forEach((m,li)=>{
       m.setMatrixAt(i,dm.matrix);
       tintC.setRGB(li===0?1+it.nTint*0.28:it.tR,li===0?1+it.nTint*0.25:it.tG,li===0?1+it.nTint*0.22:it.tB);
       m.setColorAt(i,tintC);
     });
     midMesh.setMatrixAt(i,dm.matrix);
     tintC.setRGB(it.tR,it.tG,it.tB);
     midMesh.setColorAt(i,tintC);
     if(aoMesh){
       aoM.position.set(it.x,it.h+0.07,it.z);aoM.quaternion.setFromUnitVectors(_up,terrainNormal(it.x,it.z));
       aoM.scale.set(it.sW*aoScale,1,it.sW*aoScale);aoM.updateMatrix();aoMesh.setMatrixAt(i,aoM.matrix);
     }
     if(r*it.sW>.55){
       solid.push({x:it.x,z:it.z,r:r*it.sW,type:matType,hp:1,broken:false,ms,midMesh,idx:i,h:it.h,s:it.sW,sW:it.sW,sH:it.sH,rotY:it.rotY,origTint:[it.tR,it.tG,it.tB]});
     }
   }
   ms.forEach(m=>{m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true});
   midMesh.instanceMatrix.needsUpdate=true;if(midMesh.instanceColor)midMesh.instanceColor.needsUpdate=true;
   if(aoMesh)aoMesh.instanceMatrix.needsUpdate=true;
   const cy=(rc.minY+rc.maxY)*0.5+4.0;
   const rad=Math.hypot(gridSize*0.74,(rc.maxY-rc.minY)*0.5)+9.0;
   const sphere=new T.Sphere(new T.Vector3(rc.cx,cy,rc.cz),rad);
   streamChunks.push({cx:rc.cx,cz:rc.cz,sphere,nearMeshes:aoMesh?[...ms,aoMesh]:ms,midMesh,lod:LOD_NEAR});
 });
}

// Hyper-realistic alpha-cutout botanical foliage cards & matching dappled shadow depth materials
const pineCardTex=createPineNeedleCardTexture(maxAniso);
const broadCardTex=createBroadleafCardTexture(maxAniso);
const grassCardTex=createGrassTuftTexture(maxAniso);
const flowerCardTex=createWildflowerTexture(maxAniso);
const makeFoliageCardMat=(tex,tint=0xffffff,alphaTest=0.28,emb=0x162311,embI=0.20)=>new T.MeshStandardMaterial({
  map:tex,color:tint,alphaTest,side:T.DoubleSide,roughness:0.86,metalness:0.0,envMapIntensity:0.24,
  emissive:new T.Color(emb),emissiveIntensity:embI,
});
const makeAlphaDepthMat=(tex,alphaTest=0.30)=>new T.MeshDepthMaterial({
  depthPacking:T.RGBADepthPacking,map:tex,alphaTest,
});
const pineCardMat=makeFoliageCardMat(pineCardTex,0xd5dfd0,0.28,0x0c170f,0.12);
const spruceCardMat=makeFoliageCardMat(pineCardTex,0xc3d4cb,0.28,0x0a1412,0.12);
const pineDepthMat=makeAlphaDepthMat(pineCardTex,0.28);
const broadCardMat=makeFoliageCardMat(broadCardTex,0xdfd8ba,0.30,0x191d10,0.14);
const broadDepthMat=makeAlphaDepthMat(broadCardTex,0.30);
const shrubCardMat=makeFoliageCardMat(broadCardTex,0xb3be9a,0.24,0x1a2313,0.18);
const grassCardMat=makeFoliageCardMat(grassCardTex,0xcfcda8,0.22,0x1e2b14,0.18);
const flowerCardMat=makeFoliageCardMat(flowerCardTex,0xe7dec9,0.26,0x202314,0.16);
// Lightweight LOD1 full-tree silhouette card materials matching hero foliage hues
const pineLodTex=createTreeLodTexture('pine',maxAniso);
const spruceLodTex=createTreeLodTexture('spruce',maxAniso);
const broadLodTex=createTreeLodTexture('broadleaf',maxAniso);
const pineLodMat=makeFoliageCardMat(pineLodTex,0xd2dcd0,0.28,0x0d1812,0.14);
const spruceLodMat=makeFoliageCardMat(spruceLodTex,0xc2d3ca,0.28,0x0c1512,0.14);
const broadLodMat=makeFoliageCardMat(broadLodTex,0xddd5b5,0.28,0x1a1e10,0.14);
const barkMat=new T.MeshStandardMaterial({
  color:0x423024,roughness:0.94,metalness:0.0,
  normalMap:rockTex.normalMap,normalScale:new T.Vector2(0.52,0.24),envMapIntensity:0.14,
});
const mossyRockMat=new T.MeshStandardMaterial({
  color:0xffffff,map:mossyRockTex.map,normalMap:mossyRockTex.normalMap,
  normalScale:new T.Vector2(1.35,1.35),roughnessMap:mossyRockTex.roughnessMap,
  aoMap:mossyRockTex.aoMap,aoMapIntensity:0.92,roughness:1.0,metalness:0.05,envMapIntensity:0.78,
});

const qScale=isLowRam?0.48:1.0;
const pineLayers=buildPineTreeLayers();
const spruceLayers=buildAlpineSpruceLayers();
const broadLayers=buildBroadleafTreeLayers();
const pineLodGeo=buildTreeLodGeo('pine');
const spruceLodGeo=buildTreeLodGeo('spruce');
const broadLodGeo=buildTreeLodGeo('broadleaf');
const grassTuftGeo=buildGrassTuftGeo();
const shrubCardGeo=buildShrubCardGeo();
const flowerCardGeo=buildWildflowerCardGeo();
const roadsideStoneGeo=buildRoadsideStoneGeo();
const mossyBoulderGeo=buildMossyBoulderGeo();
const jungle=()=>[rnd(-185,-30),rnd(60,320)];
const highSlope=()=>[rnd(-320,320),rnd(-320,130)];
// 3 distinct streamed tree species with progressive 2-tier LOD & golden-autumn birch/Chinar accents
scatterStreamedTrees(Math.round(800*qScale),[[pineLayers.trunk,barkMat],[pineLayers.foliage,pineCardMat,pineDepthMat]],pineLodGeo,pineLodMat,.6,.88,1.72,null,.20,4.0,'pine',{aspectSpread:0.22,autumnChance:0.05});
scatterStreamedTrees(Math.round(420*qScale),[[spruceLayers.trunk,barkMat],[spruceLayers.foliage,spruceCardMat,pineDepthMat]],spruceLodGeo,spruceLodMat,.52,.88,1.62,highSlope,.22,3.4,'spruce',{aspectSpread:0.20,autumnChance:0.06});
scatterStreamedTrees(Math.round(640*qScale),[[broadLayers.trunk,barkMat],[broadLayers.foliage,broadCardMat,broadDepthMat]],broadLodGeo,broadLodMat,.45,.88,1.66,jungle,.22,4.4,'broadleaf',{aspectSpread:0.20,autumnChance:0.28});
// Interactive near-road bendable shrubs + chunked distance-LOD micro-vegetation (grass, wildflowers, roadside pebbles!)
scatter(Math.round(920*qScale),[[shrubCardGeo,shrubCardMat]],0,.68,1.42,null,.18,1.8,true,false,'foliage',{aspectSpread:0.18});
const grassPts=[],flowerPts=[],stonePts=[];
for(let i=0,t=0;i<Math.round(1650*qScale)&&t<6000;t++){
  const x=rnd(-320,320),z=rnd(-320,320),h=hAt(x,z);
  if(h<-.5||h>26||!clear(x,z,4.8)||Math.hypot(x,z-124)<10)continue;
  grassPts.push({x,z,h});i++;
}
for(let i=0,t=0;i<Math.round(480*qScale)&&t<2600;t++){
  const x=rnd(-280,280),z=rnd(-280,280),h=hAt(x,z);
  if(h<-.2||h>20||!clear(x,z,5.4))continue;
  flowerPts.push({x,z,h});i++;
}
// Grounded roadside gravel cobbles & small pebbles along road edges for rich close-range scale
const puddleMat=new T.MeshStandardMaterial({
  map:puddleMap,transparent:true,opacity:0.78,roughness:0.06,metalness:0.35,
  envMapIntensity:1.75,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,
});
const puddleGeo=new T.PlaneGeometry(1,1);puddleGeo.rotateX(-Math.PI/2);
const puddlePts=[];
curves.forEach(c=>{
  const step=isLowRam?4:2;
  for(let i=2;i<c.length-2;i+=step){
    const p=c[i],a=c[i-1],b=c[i+1],l=Math.hypot(b.x-a.x,b.z-a.z)||1;
    const nx=-(b.z-a.z)/l,nz=(b.x-a.x)/l;
    const side=Math.random()<0.5?-1:1;
    const lat=ROAD_HALF_W+rnd(-0.35,1.85);
    const sx=p.x+nx*side*lat+rnd(-0.6,0.6),sz=p.z+nz*side*lat+rnd(-0.6,0.6),sh=hAt(sx,sz);
    if(sh<WATER+0.15)continue;
    stonePts.push({x:sx,z:sz,h:sh,s:rnd(0.45,1.45),sY:rnd(0.45,1.15),rx:rnd(-0.25,0.25),rz:rnd(-0.25,0.25)});
    // Glossy shallow mud puddles tucked in low damp road ruts near rivers/streams (purely visual)
    if(i%16===0&&Math.abs(p.z-riverZ(p.x))<68&&sh>WATER+0.25){
      const px=p.x+nx*rnd(-1.0,1.0),pz=p.z+nz*rnd(-1.0,1.0);
      puddlePts.push({x:px,z:pz,h:hAt(px,pz)+0.22,s:rnd(2.1,3.6),sY:1});
    }
  }
});
scatterLodChunks(grassPts,grassTuftGeo,grassCardMat,0.68,1.52,isMobile?68:96,0.18,-0.04,96);
scatterLodChunks(flowerPts,flowerCardGeo,flowerCardMat,0.82,1.42,isMobile?62:88,0.14,-0.03,96);
scatterLodChunks(stonePts,roadsideStoneGeo,rockMat(0x6d6a64),0.5,1.4,isMobile?64:92,0.16,-0.02,88);
scatterLodChunks(puddlePts,puddleGeo,puddleMat,2.2,3.4,isMobile?75:110,0.0,0.01,96);
scatter(Math.round(460*qScale),[[noisyGeometry(new T.DodecahedronGeometry(1,1),.24,1.3,701,true).translate(0,.22,0),rockMat(0x66615b)]],.9,.4,2.5,null,.16,3.1,false,true,'rock',{yOffset:-0.12});
scatter(Math.round(320*qScale),[[noisyGeometry(new T.DodecahedronGeometry(1,1),.28,1.5,733,true).translate(0,.22,0),rockMat(0x746f6a)]],.9,.5,2.7,()=>[rnd(110,270),rnd(-220,-80)],.16,3.2,false,true,'rock',{yOffset:-0.14});
// Wet mossy river boulders framing riverbanks & alpine streams (echoing the muddy river reference!)
scatter(Math.round(360*qScale),[[mossyBoulderGeo,mossyRockMat]],.82,.38,1.48,()=>{
  if(Math.random()<0.72){const x=rnd(-340,340);return[x,riverZ(x)+rnd(-21,21)]}
  const z=rnd(-320,320);return[streamX(z)+rnd(-16,16),z];
},.14,2.9,false,true,'rock',{yOffset:-0.18,minRoadDist:4.8});

// Realistic Kashmir timber-and-stone alpine chalet cottages
const winLitMat=new T.MeshStandardMaterial({color:0xffe4b3,emissive:0xffb85c,emissiveIntensity:0.62,roughness:0.30,metalness:0.0});
const winFrameMat=woodMat(0x3f291a);
const darkTimberMat=woodMat(0x4b311f);
const cottageRoofMat=roofMat(0x7c2f24);
function hut(x,z,rotY){
  const y=hAt(x,z);
  const ry=rotY!==undefined?rotY:Math.atan2(-x,128-z);
  addBuildingAO(x,z,12.5,11);
  const st=buildDestructibleHut(scene,x,z,y,ry,{
    woodMat,rockMat,roofMat,winLitMat,darkTimberMat,winFrameMat,ensureUV2,castSh:!isLowRam
  });
  st.record.struct=st;
  destructibleStructures.push(st);
  solid.push(st.record);
}
// Helper to find closest road spline sample & tangent for clean real-world roadside placement
function closestRoadFrame(tx,tz){
  let bestD=1e9,px=tx,pz=tz,ux=0,uz=-1;
  for(const c of curves){
    for(let i=2;i<c.length-2;i+=2){
      const d=(c[i].x-tx)**2+(c[i].z-tz)**2;
      if(d<bestD){
        bestD=d;px=c[i].x;pz=c[i].z;
        const dx=c[i+2].x-c[i-2].x,dz=c[i+2].z-c[i-2].z,l=Math.hypot(dx,dz)||1;
        ux=dx/l;uz=dz/l;
      }
    }
  }
  return{px,pz,ux,uz,nx:-uz,nz:ux,yaw:Math.atan2(ux,uz),dist:Math.sqrt(bestD)};
}
// Village Square flanking cottages, East Hamlet depot & SW Log Outpost (all facing the road & clear of lanes)
[[18,108,Math.PI*0.52],[-18,108,-Math.PI*0.52],[22,158,Math.PI*0.75],[-24,148,-Math.PI*0.75],
 [252,78,-Math.PI*0.52],[214,62,Math.PI*0.55],[-244,132,Math.PI*0.5],[-204,142,-Math.PI*0.48],
 [-138,-172,Math.PI*0.18]].forEach(([hx,hz,hr])=>hut(hx,hz,hr));
// Multi-part destructible terraced crop fields neatly tucked inside the East Terrace loop (R2)
const terraceStoneMat=rockMat(0x6e665c);
for(let i=0;i<5;i++){
  const z=108+i*7;
  const fMat=furrowMat(i%2?0x9dbb45:0xc7b450);
  const segH=1+i*0.65;
  for(let k=-12.5;k<=12.5;k+=5.0){
    const sx=98+k,sy=hAt(sx,z);
    if(near(sx,z)[0]<9.5)continue;
    const ts=buildDestructibleTerraceSegment(scene,sx,z,sy,segH,fMat,terraceStoneMat,!isLowRam&&i===0);
    ts.record.struct=ts;
    destructibleStructures.push(ts);
    solid.push(ts.record);
  }
}
// Multiple rich destructible roadside props aligned mathematically to actual road curves & pull-offs!
const propWoodLight=woodMat(0x9a6d42),propWoodDark=woodMat(0x5b3b24);
const barrelRedMat=new T.MeshStandardMaterial({color:0xb83222,roughness:0.46,metalness:0.48});
const barrelMetalMat=new T.MeshStandardMaterial({color:0x4b5862,roughness:0.42,metalness:0.62});
const cairnStoneMat=rockMat(0x767069);
const valleyHubs=[[0,128],[148,86],[158,-74],[0,-138],[-152,74],[-86,124],[-86,-104]];
const nearValleyHub=(x,z,d)=>valleyHubs.some(([hx,hz])=>Math.hypot(x-hx,z-hz)<d);

// Split-rail wooden guardrails placed parallel to OUTER curve edges (real rally road design!)
curves.forEach((c)=>{
  for(let i=12;i<c.length-12;i+=16){
    const p=c[i],a=c[i-6],b=c[i+6];
    if(nearValleyHub(p.x,p.z,18))continue;
    const dx1=p.x-a.x,dz1=p.z-a.z,dx2=b.x-p.x,dz2=b.z-p.z;
    const cross=dx1*dz2-dz1*dx2;
    const curv=Math.abs(cross)/((Math.hypot(dx1,dz1)*Math.hypot(dx2,dz2))||1);
    if(curv<0.10)continue;
    const tx=b.x-a.x,tz=b.z-a.z,tl=Math.hypot(tx,tz)||1;
    const ux=tx/tl,uz=tz/tl,nx=-uz,nz=ux;
    const side=cross>0?-1:1;
    const fx=p.x+nx*side*6.4,fz=p.z+nz*side*6.4;
    if(near(fx,fz)[0]<5.0)continue;
    const fy=hAt(fx,fz);if(fy<WATER+0.25)continue;
    const fs=buildDestructibleFence(scene,fx,fz,fy,Math.atan2(ux,uz),propWoodDark,false);
    fs.record.struct=fs;destructibleStructures.push(fs);solid.push(fs.record);
  }
});

// Crates & fuel barrels staged neatly at Village, East Hamlet & Log Outpost depot pull-offs
[[12,112],[-12,112],[14,152],[-16,144],[244,72],[220,66],[-234,126],[-212,134]].forEach(([cx,cz])=>{
  if(near(cx,cz)[0]<4.8)return;
  const cy=hAt(cx,cz);if(cy<WATER+0.2)return;
  const cs=buildDestructibleCrateStack(scene,cx,cz,cy,propWoodLight,propWoodDark,false);
  cs.record.struct=cs;destructibleStructures.push(cs);solid.push(cs.record);
});
[[11,105],[-11,105],[240,84],[224,78],[-236,136],[-132,-164],[14,72]].forEach(([bx,bz])=>{
  if(near(bx,bz)[0]<4.8)return;
  const by=hAt(bx,bz);if(by<WATER+0.2)return;
  const bs=buildDestructibleBarrelStack(scene,bx,bz,by,barrelRedMat,barrelMetalMat,false);
  bs.record.struct=bs;destructibleStructures.push(bs);solid.push(bs.record);
});

// Stone cairns marking key apexes & landmark entrances (clear of center lane)
[[13,30],[-8,30],[186,-122],[202,-128],[124,-256],[142,-256],[-248,58],[-230,68],[86,-102],[0,-128]].forEach(([kx,kz])=>{
  if(near(kx,kz)[0]<4.6)return;
  const ky=hAt(kx,kz);if(ky<WATER+0.2)return;
  const ks=buildDestructibleCairn(scene,kx,kz,ky,cairnStoneMat,false);
  ks.record.struct=ks;destructibleStructures.push(ks);solid.push(ks.record);
});

// Intentional Rock Garden boulders flanking R3 NE switchback shoulders (fair rally weaving line!)
const rgRockMat=rockMat(0x6e6962);
[[172,-96,2.1],[184,-108,1.8],[204,-136,2.3],[178,-156,1.9],[198,-172,2.1],[168,-212,2.0],[150,-234,1.8]].forEach(([rx,rz,rs])=>{
  if(near(rx,rz)[0]<4.2)return;
  const ry=hAt(rx,rz);if(ry<WATER+0.2)return;
  const rm=add(scene,noisyGeometry(new T.DodecahedronGeometry(rs,1),0.26,0.16,Math.abs(rx+rz)|0,true),rgRockMat,rx,ry+rs*0.28,rz);
  rm.castShadow=!isLowRam;rm.receiveShadow=true;
  solid.push({x:rx,z:rz,r:rs*0.82,type:'rock',hp:1,broken:false});
});

// multi-tier destructible mountain temple flanking the Snow Temple crest on R3
{
  const x=132,z=-268,y=hAt(x,z);
  addBuildingAO(x,z,14,14);
  const ts=buildDestructibleTemple(scene,x,z,y,{rockMat,brassRoofMat,castSh:!isLowRam});
  ts.record.struct=ts;
  destructibleStructures.push(ts);
  solid.push(ts.record);
}
// Prayer-flag arches oriented strictly PERPENDICULAR to the actual road tangent!
const ropeMat=new T.LineBasicMaterial({color:0x362a21});
for(const[ax,az]of[[0,128],[0,-138],[132,-248],[-124,-148]]){
  const fr=closestRoadFrame(ax,az);
  const y=hAt(fr.px,fr.pz)+6.2,ropePts=[];
  const px=fr.nx,pz=fr.nz;
  for(let i=-9;i<=9;i++)ropePts.push(new T.Vector3(fr.px+px*i,y+i*i*.025+0.42,fr.pz+pz*i));
  scene.add(new T.Line(new T.BufferGeometry().setFromPoints(ropePts),ropeMat));
  for(let i=-8;i<=8;i++){
    const fm=box(scene,.6,.8,.045,clothMat([0x2a6fd1,0xffffff,0xd1372a,0x2a9a4a,0xf2c12e][(i+10)%5]),fr.px+px*i,y+i*i*.025,fr.pz+pz*i);
    fm.rotation.y=fr.yaw;
    prayerFlags.push({m:fm,ph:(ax+az)*0.07+i*0.45});
  }
  for(const s of[-9,9])box(scene,.24,9,.24,woodMat(0x523726),fr.px+px*s,y-2,fr.pz+pz*s);
}
// waterfall off the western cliff into the stream
const fall=new T.BufferGeometry(),fw=[];for(let i=0;i<500;i++)fw.push(rnd(-3,3),rnd(0,1),rnd(-1,1));fall.setAttribute('position',new T.Float32BufferAttribute(fw,3));
const fx0=streamX(60)-9,cliffGeo=noisyGeometry(new T.DodecahedronGeometry(11,1),.22,0.16,857,true);
const cliff=add(scene,cliffGeo,rockMat(0x6f6a66),fx0-9,hAt(fx0,60)+6,60);solid.push({x:fx0-9,z:60,r:11,type:'cliff',hp:1,broken:false});
const drops=new T.Points(fall,new T.PointsMaterial({color:0xdff6ff,size:.6}));drops.position.set(fx0+2,WATER,60);drops.rotation.y=Math.PI/2;scene.add(drops);

// Distant Himalayan peaks are now baked into the 5:30 PM HDRI skybox (zero triangle cost & zero fog clipping!)

const places=[['Village',0,128],['River Ford',6,30],['Blue Lake',88,-112],['East Hamlet',232,72],['Deep Jungle',-144,242],['Rock Garden',194,-124],['Snow Temple',132,-248],['Waterfall Cliff',-238,56]].map(([n,x,z])=>{
 const fr=closestRoadFrame(x,z),sx=fr.px+fr.nx*6.5,sz=fr.pz+fr.nz*6.5,y=hAt(sx,sz),g=new T.Group();
 box(g,.25,6.8,.25,woodMat(0x5b3d2a),0,3.4,0);const f=sign(n,'#a82d1c','#ffe9b0',5,1.2);f.material.side=T.DoubleSide;f.position.set(0,6.6,0);g.add(f);
 g.position.set(sx,y,sz);g.rotation.y=fr.yaw;scene.add(g);return{n,x,z,found:false}});
const flakeGeo=new T.BufferGeometry(),fp=[];for(let i=0;i<600;i++)fp.push(rnd(-25,25),rnd(0,16),rnd(-25,25));
flakeGeo.setAttribute('position',new T.Float32BufferAttribute(fp,3));const flakes=new T.Points(flakeGeo,new T.PointsMaterial({color:0xffffff,size:.12}));scene.add(flakes);

// Exact surface height query matching rendered PlaneGeometry triangles, piecewise-linear road crown & non-negative bumps
const waterDepthAt=(px,pz)=>Math.max(0,WATER-Math.max(hAt(px,pz),WATER-1.25));
function surfaceAt(px,pz,py){
  if(py>20)return'snow';
  const th=hAt(px,pz);
  const rd=near(px,pz)[0];
  if(rd<=ROAD_HALF_W+0.55)return'road';
  if(th<WATER+0.82&&th>=WATER-0.25)return'mud';
  if(rd<=ROAD_HALF_W+2.8)return'gravel';
  if(rocky(px,pz)>0.38)return'rocky';
  return'grass';
}
function roadCrownLift(rd){
  const lat=clamp(rd/ROAD_HALF_W,0,1);
  // Matches ROAD_COLS: [0.0 -> 0.21], [0.5 -> 0.16], [1.0 -> 0.05] piecewise linearly
  if(lat<=0.5)return mix(0.21,0.16,lat/0.5);
  return mix(0.16,0.05,(lat-0.5)/0.5);
}
const gnd=(px,pz)=>{
  const th=Math.max(hAt(px,pz),WATER-1.15);
  const rd=near(px,pz)[0];
  const rough=rocky(px,pz);
  const bump=Math.max(0,fbm2D(px*0.38,pz*0.38,{octaves:3,lacunarity:2.1,gain:0.5,seed:404}));
  const grit=Math.max(0,ridgedNoise2D(px*0.75,pz*0.75,{octaves:2,seed:509})-0.45);
  // Non-negative off-road micro bumps guarantee tires NEVER sink below the visible terrain mesh!
  const offRoadBump=(bump*0.65+grit*0.35)*(.02+.09*rough);
  if(rd<=ROAD_HALF_W+0.65){
    // Smoothly taper road crown + layer offset across the outer shoulder to eliminate any edge step cliff
    const shoulderBlend=rd<=ROAD_HALF_W?1:1-sm((rd-ROAD_HALF_W)/0.65);
    const roadLift=(roadCrownLift(rd)+0.028)*shoulderBlend;
    return th+Math.max(roadLift,offRoadBump*(1-shoulderBlend));
  }
  return th+offRoadBump;
};

// Isolate Era 1 Himalayan Valley objects into valleyGroup so Era 2 Dense Forest toggles cleanly in 1 draw-call check!
const valleyGroup=new T.Group();
const _sharedSceneSet=new Set([hemiLight,sun,carGlint,flakes,...debrisPool.map(d=>d.m)]);
scene.children.slice().forEach(obj=>{
  if(!_sharedSceneSet.has(obj))valleyGroup.add(obj);
});
scene.add(valleyGroup);

setLoadProgress(68,'Growing Dense Forest redwoods & waterfall arch…');
const forestMap=createDenseForestMap(scene,{
  isMobile,isLowRam,isSoftwareGl,maxAniso,sunDir,
  terrainTex,rockTex,mossyRockTex,puddleMap,
  pineCardTex,broadCardTex,mossyBoulderGeo,
  pineLodGeo,pineLodMat,spruceLodGeo,spruceLodMat,broadLodGeo,broadLodMat,
  pineDepthMat,broadDepthMat,
  grassTuftGeo,grassCardMat,shrubCardGeo,shrubCardMat,
  contactAOGeo,contactAOMat,
  fogNear:FOG_NEAR,fogFar:FOG_FAR,ensureUV2,
});

setLoadProgress(82,'Assembling expedition 4x4 SUV & audio…');
const car=createRealisticJeep(scene,0xe05a1b,'12',{metalTex,tireTex,wearTex,rearMudMap,sidewallMap,ensureUV2});scene.add(sun.target);
car.setEnvironmentState(0,0.16);
const jeepAOMat=contactAOMat.clone();
const jeepAO=new T.Mesh(contactAOGeo,jeepAOMat);jeepAO.scale.set(4.1,1,5.6);scene.add(jeepAO);

// Persistent 4-wheel surface-scratching tire tracks / skid marks & motion-reactive soft GLSL particles
const tracks=createTireTrackSystem(scene,{wheelOffsets:WHEEL_OFFSETS,maxSegments:isLowRam?950:2200});
const fxParticles=createMotionParticles(scene,particleTex,{maxParticles:isLowRam?260:640});
const audio=createAudioEngine();
const sndBtn=$('snd'),lobbySndBtn=$('lobbySndBtn'),hornBtn=$('hornBtn');
const toggleSound=e=>{
  if(e)e.stopPropagation();
  audio.unlock();
  const muted=audio.setMuted(!audio.isMuted());
  if(sndBtn)sndBtn.classList.toggle('off',muted);
  if(lobbySndBtn)lobbySndBtn.classList.toggle('off',muted);
};
if(sndBtn)sndBtn.onclick=toggleSound;
if(lobbySndBtn)lobbySndBtn.onclick=toggleSound;
if(hornBtn)hornBtn.onclick=e=>{e.stopPropagation();audio.unlock();audio.playHorn();};
document.addEventListener('visibilitychange',()=>{
  const hidden=document.hidden;
  audio.setPaused(hidden);
  if(hidden){
    if(frameId){cancelAnimationFrame(frameId);clearTimeout(frameId);frameId=0}
  }else if(!frameId){
    last=performance.now();
    frameId=isSoftwareGl?setTimeout(()=>loop(performance.now()),80):requestAnimationFrame(loop);
  }
});

const physQuery={
  groundAt:gnd,
  waterAt:(px,pz)=>hAt(px,pz)<WATER,
  waterDepthAt,
  surfaceAt,
  onRoadAt:(px,pz)=>!clear(px,pz,4.2),
  rockyAt:rocky,
  snowAt:(px,pz,py)=>py>20,
  obstacles:solid,
  damageMult:LEVELS[0].damageMult,
};
// Lightweight glowing 3D checkpoint beacon (reused across all 10 levels, zero extra textures/RAM)
const cpBeaconGroup=new T.Group();
const cpPillarMat=new T.MeshBasicMaterial({color:0xf2b92e,transparent:true,opacity:0.28,depthWrite:false,side:T.DoubleSide});
const cpRingMat=new T.MeshBasicMaterial({color:0xffd56a,transparent:true,opacity:0.85,depthWrite:false});
const cpPillar=new T.Mesh(new T.CylinderGeometry(2.1,3.2,48,14,1,true),cpPillarMat);
cpPillar.position.y=24;
const cpRing=new T.Mesh(new T.TorusGeometry(6.8,0.42,8,28),cpRingMat);
cpRing.rotation.x=Math.PI/2;cpRing.position.y=0.95;
const cpOuterRing=new T.Mesh(new T.TorusGeometry(9.2,0.22,6,28),new T.MeshBasicMaterial({color:0xff9a2e,transparent:true,opacity:0.55,depthWrite:false}));
cpOuterRing.rotation.x=Math.PI/2;cpOuterRing.position.y=0.72;
cpBeaconGroup.add(cpPillar,cpRing,cpOuterRing);
scene.add(cpBeaconGroup);

let levelProgress=loadLevelProgress();
let currentLevel=LEVELS[0];
let activeMapId='valley';
let selectedMapTab='valley';
let cpIndex=0,levelTimeLeft=currentLevel.timeLimit,levelComplete=false,timeUp=false;
const cpVisited=new Set();

const activeHAt=(px,pz)=>activeMapId==='forest'?forestMap.hAt(px,pz):hAt(px,pz);
const activeGnd=(px,pz)=>activeMapId==='forest'?forestMap.physQuery.groundAt(px,pz):gnd(px,pz);
const activeWaterDepth=(px,pz)=>activeMapId==='forest'?forestMap.physQuery.waterDepthAt(px,pz):waterDepthAt(px,pz);
const activeWaterY=()=>activeMapId==='forest'?forestMap.waterLevel:WATER;
const activePhysQuery=()=>activeMapId==='forest'?forestMap.physQuery:physQuery;
const activeWaterRef=()=>activeMapId==='forest'?forestMap.water:reactiveWater;
const activeMapCoord=(px,pz)=>activeMapId==='forest'?forestMap.mapCoord(px,pz):mp(px,pz);

const updateBeacon=()=>{
  const cp=currentLevel&&currentLevel.checkpoints[cpIndex];
  if(!cp||levelComplete){cpBeaconGroup.visible=false;return}
  cpBeaconGroup.visible=true;
  cpBeaconGroup.position.set(cp.x,activeGnd(cp.x,cp.z),cp.z);
  const isFinal=cpIndex===currentLevel.checkpoints.length-1;
  cpPillarMat.color.setHex(isFinal?0x35d07f:0xf2b92e);
  cpRingMat.color.setHex(isFinal?0x6cffad:0xffd56a);
};
const applyActiveMap=lv=>{
  const nextMap=lv.map||'valley';
  activeMapId=nextMap;
  const isForest=nextMap==='forest';
  valleyGroup.visible=!isForest;
  forestMap.group.visible=isForest;
  scene.background=isForest?forestMap.skyMap:hdriSkyMap;
  if(isForest){
    hemiLight.color.setHex(0x88a876);
    hemiLight.groundColor.setHex(0x2a2417);
    hemiLight.intensity=0.86;
    sun.intensity=1.22;
    carGlint.color.setHex(0xf2e4b8);
  }else{
    hemiLight.color.setHex(0xa3c0df);
    hemiLight.groundColor.setHex(0x5c574d);
    hemiLight.intensity=0.72;
    sun.intensity=1.34;
    carGlint.color.setHex(0xfff5e6);
  }
  const baseFogCol=isForest?forestMap.fogColor:FOG_COLOR;
  const baseNear=isForest?forestMap.fogNear:FOG_NEAR;
  const baseFar=isForest?forestMap.fogFar:FOG_FAR;
  const fn=baseNear*lv.fogScale;
  const ff=baseFar*lv.fogScale;
  scene.fog.color.setHex(baseFogCol);
  scene.fog.near=fn;
  scene.fog.far=ff;
  reactiveWater.uniforms.uFogColor.value.setHex(baseFogCol);
  reactiveWater.uniforms.uFogNear.value=fn;
  reactiveWater.uniforms.uFogFar.value=ff;
  tracks.mesh.material.uniforms.uFogColor.value.setHex(baseFogCol);
  tracks.mesh.material.uniforms.uFogNear.value=fn;
  tracks.mesh.material.uniforms.uFogFar.value=ff;
  sun.color.setHex(lv.sunTint);
  physQuery.damageMult=lv.damageMult;
  forestMap.physQuery.damageMult=lv.damageMult;
};
const applyLevelMood=lv=>applyActiveMap(lv);
// Guarantee ZERO checkpoints sit on top of ANY obstacle in either Era 1 (Valley) or Era 2 (Dense Forest)!
sanitizeCheckpointPositions(getLevelsForMap('valley'), solid, {
  margin: 6.8,
  roadDistAt: (px, pz) => near(px, pz)[0],
});
sanitizeCheckpointPositions(getLevelsForMap('forest'), forestMap.solid, {
  margin: 6.2,
  roadDistAt: forestMap.roadDistAt,
  maxBound: 265,
});
const findNearestRoadPoint=(px,pz)=>{
  if(activeMapId==='forest')return forestMap.findNearestRoadPoint(px,pz);
  let best=null,bestD2=Infinity;
  for(let i=0;i<pts.length;i++){
    const p=pts[i];
    const d2=(p[0]-px)**2+(p[1]-pz)**2;
    if(d2<bestD2){bestD2=d2;best=p}
  }
  return best||[currentLevel.spawn.x,currentLevel.spawn.z,gnd(currentLevel.spawn.x,currentLevel.spawn.z)];
};

const vs=createVehicleState(0,124,gnd(0,124),0);
const mini=$('map'),mg=mini.getContext('2d');const mp=(px,pz)=>[(px+350)/700*130,(pz+350)/700*130];
// Pre-render static minimap terrain/rivers/roads once into an offscreen bitmap (eliminates 1,500+ vector strokes/frame on Android!)
const mapBg=document.createElement('canvas');mapBg.width=130;mapBg.height=130;
{
  const bg=mapBg.getContext('2d');
  bg.fillStyle='#b9d39ae6';bg.fillRect(0,0,130,130);
  const bgLine=(a,c,w)=>{bg.strokeStyle=c;bg.lineWidth=w;bg.beginPath();a.forEach((p,i)=>bg[i?'lineTo':'moveTo'](...mp(...p)));bg.stroke()};
  const span=[...Array(36)].map((_,i)=>i*20-350);
  bgLine(span.map(i=>[i,riverZ(i)]),'#2f7f95',4);
  bgLine(span.map(i=>[streamX(i),i]),'#2f7f95',3);
  curves.forEach(c=>bgLine(c.map(p=>[p.x,p.z]),'#7a5c44',1.5));
  lakes.forEach(([a,b,r])=>{bg.fillStyle='#2f7f95';bg.beginPath();bg.arc(...mp(a,b),r*130/700,0,7);bg.fill()});
}
let lastMapDraw=0;
function drawMap(force=false,nowMs=0){
  if(!force&&nowMs-lastMapDraw<100)return;
  lastMapDraw=nowMs;
  mg.clearRect(0,0,130,130);
  mg.drawImage(activeMapId==='forest'?forestMap.mapBg:mapBg,0,0);
  const dot=(px,pz,c,r)=>{mg.fillStyle=c;mg.beginPath();mg.arc(...activeMapCoord(px,pz),r,0,7);mg.fill()};
  // Draw active level route & checkpoints
  const cps=currentLevel.checkpoints;
  if(cps&&cps.length){
    mg.strokeStyle=activeMapId==='forest'?'#a8f5aa':'#ffe28a';mg.lineWidth=1.6;mg.setLineDash([3,3]);mg.beginPath();
    cps.forEach((c,i)=>mg[i?'lineTo':'moveTo'](...activeMapCoord(c.x,c.z)));
    mg.stroke();mg.setLineDash([]);
    cps.forEach((c,i)=>{
      if(i<cpIndex)dot(c.x,c.z,'#1f9d4c',3.2);
      else if(i===cpIndex&&!levelComplete){
        const pulse=4.6+Math.sin(nowMs*0.008)*1.4;
        mg.strokeStyle='#fff';mg.lineWidth=1.5;mg.beginPath();mg.arc(...activeMapCoord(c.x,c.z),pulse,0,7);mg.stroke();
        dot(c.x,c.z,i===cps.length-1?'#35d07f':'#ffcf33',3.8);
      }else dot(c.x,c.z,'#e0a020aa',2.6);
    });
  }
  dot(vs.x,vs.z,'#e05a1b',4);
  mg.strokeStyle='#e05a1b';mg.lineWidth=2;mg.beginPath();
  mg.moveTo(...activeMapCoord(vs.x,vs.z));
  mg.lineTo(...activeMapCoord(vs.x+Math.sin(vs.a)*30,vs.z-Math.cos(vs.a)*30));
  mg.stroke();
}

let run=false,drag=null,gas=0,brk=0,L=0,R=0,msg=0,camPos=new T.Vector3(0,12,145),camShake=0,camFov=55,exhaustAcc=0,wasWet=false,prevYaw=0,impactFlash=0;
let wrecked=false,wreckTimer=0,smokeAccum=0,hitVigAmt=0,carWetness=0,carMud=0.16;
let inLobby=true,lobbyAngle=0.55,lobbyTargetAngle=0.55,lobbyPitch=0.22,lobbyDrag=null;
const hudEl=$('hud'),lobbyEl=$('lobby'),gasBtn=$('gas'),brkBtn=$('brk'),mapEl=$('map'),wheelEl=$('wheel'),zoneEl=$('zone'),gearEl=$('gear');
const lobbyTierTag=$('lobbyTierTag'),lobbyStageName=$('lobbyStageName'),lobbyPlayBtn=$('lobbyPlayBtn'),lobbyLevelsBtn=$('lobbyLevelsBtn'),lobbyProgressVal=$('lobbyProgressVal');
const dmgBarEl=$('dmgBar'),hitVigEl=$('hitVig'),overEl=$('over'),overTitle=$('t'),overMsg=$('m'),goBtn=$('go'),replayBtn=$('replayBtn'),allLvBtn=$('allLvBtn'),toLobbyBtn=$('toLobbyBtn'),lvlGridEl=$('lvlGrid'),timerEl=$('timer');
function setRaceUiVisible(visible){
  if(hudEl)hudEl.classList.toggle('hidden',!visible);
  if(gasBtn)gasBtn.style.display=visible?'':'none';
  if(brkBtn)brkBtn.style.display=visible?'':'none';
  if(mapEl)mapEl.style.display=visible?'':'none';
  if(wheelEl)wheelEl.style.display=visible?'':'none';
  if(zoneEl)zoneEl.style.display=visible?'':'none';
}
function updateLobbyInfo(){
  const tier=LEVEL_TIERS[currentLevel.tier];
  if(lobbyTierTag){lobbyTierTag.textContent=tier.label;lobbyTierTag.style.background=tier.color}
  if(lobbyStageName)lobbyStageName.textContent=`Stage ${currentLevel.id} · ${currentLevel.name}`;
  if(lobbyPlayBtn)lobbyPlayBtn.textContent=`Play Stage ${currentLevel.id}`;
  if(lobbyProgressVal)lobbyProgressVal.textContent=`${getHighestUnlockedLevel(levelProgress)}/${LEVELS.length}`;
}
function updateDamageHud(dmg){
  const integrity=Math.max(0,1-dmg);
  if(dmgBarEl){
    dmgBarEl.style.width=Math.round(integrity*100)+'%';
    dmgBarEl.style.background=integrity>0.55?'#35d07f':integrity>0.26?'#f2b92e':'#e03e2d';
  }
}
const mapTabsEl=$('mapTabs');
function updateMapTabs(){
  if(!mapTabsEl)return;
  const forestOpen=isMapUnlocked('forest',levelProgress);
  mapTabsEl.querySelectorAll('.mapTab').forEach(btn=>{
    const mId=btn.getAttribute('data-map');
    const unlocked=isMapUnlocked(mId,levelProgress);
    btn.classList.toggle('locked',!unlocked);
    btn.classList.toggle('active',mId===selectedMapTab);
    btn.setAttribute('aria-selected',mId===selectedMapTab?'true':'false');
    btn.disabled=!unlocked;
    if(mId==='forest'){
      btn.textContent=unlocked?'Dense Forest (11–20)':'🔒 Dense Forest (11–20) · Beat Lv 10';
    }else{
      btn.textContent='Himalayan Valley (1–10)';
    }
  });
  if(!forestOpen&&selectedMapTab==='forest')selectedMapTab='valley';
}
if(mapTabsEl){
  mapTabsEl.querySelectorAll('.mapTab').forEach(btn=>{
    btn.addEventListener('click',e=>{
      e.stopPropagation();
      const mId=btn.getAttribute('data-map');
      if(!isMapUnlocked(mId,levelProgress))return;
      audio.unlock();
      selectedMapTab=mId;
      updateMapTabs();
      renderLevelGrid();
      const mInfo=MAPS[mId];
      if(overTitle)overTitle.textContent=`${mInfo.name.toUpperCase()} (${mInfo.levelRange})`;
    });
  });
}
function renderLevelGrid(){
  if(!lvlGridEl)return;
  updateMapTabs();
  lvlGridEl.innerHTML='';
  const mapLevels=getLevelsForMap(selectedMapTab);
  for(const lv of mapLevels){
    const tier=LEVEL_TIERS[lv.tier];
    const unlocked=isLevelUnlocked(lv.id,levelProgress);
    const rec=levelProgress[lv.id];
    const stars=rec?rec.stars:0;
    const starTxt=unlocked?'★'.repeat(stars)+'☆'.repeat(3-stars):'LOCKED';
    const btn=document.createElement('button');
    btn.type='button';
    btn.className='lvlCard'+(lv.id===currentLevel.id?' active':'')+(unlocked?'':' locked');
    btn.setAttribute('data-level-id',String(lv.id));
    btn.setAttribute('data-unlocked',unlocked?'1':'0');
    btn.disabled=!unlocked;
    btn.innerHTML=`<div class="lvlTop"><span class="lvlNum">${unlocked?lv.id:'🔒 '+lv.id}</span><span class="lvlTier" style="background:${tier.color}">${tier.label}</span></div><div class="lvlName">${lv.name}</div><div class="lvlFoot"><span class="lvlStars">${starTxt}</span><span>${unlocked?(rec?formatTime(rec.bestTime):formatTime(lv.timeLimit)):`Beat Lv ${lv.id-1}`}</span></div>`;
    btn.onclick=e=>{
      e.stopPropagation();
      if(!isLevelUnlocked(lv.id,levelProgress))return;
      audio.unlock();
      startLevel(lv.id);
    };
    lvlGridEl.appendChild(btn);
  }
}
function updateHudLevelText(){
  const cps=currentLevel.checkpoints;
  $('pos').textContent=`Lv ${currentLevel.id} · ${Math.min(cpIndex,cps.length)}/${cps.length}`;
  if(timerEl){
    timerEl.textContent=formatTime(levelTimeLeft);
    timerEl.classList.toggle('low',levelTimeLeft<=15);
  }
  if(msg<0){
    const next=cps[cpIndex];
    $('dist').textContent=levelComplete?'Stage Complete!':timeUp?'Time Up':next?next.label:'Finish';
  }
}
function reset(){
  applyLevelMood(currentLevel);
  const sp=currentLevel.spawn;
  Object.assign(vs,createVehicleState(sp.x,sp.z,activeGnd(sp.x,sp.z),sp.h));
  const fx0s=Math.sin(sp.h),fz0s=-Math.cos(sp.h);
  camPos.set(sp.x-fx0s*10.5,vs.y+5.2,sp.z-fz0s*10.5);
  camShake=0;camFov=55;cam.fov=55;cam.updateProjectionMatrix();
  tracks.clear();fxParticles.clear();wasWet=false;prevYaw=vs.a;impactFlash=0;carWetness=0;carMud=activeMapId==='forest'?0.34:0.16;
  wrecked=false;wreckTimer=0;smokeAccum=0;hitVigAmt=0;
  cpIndex=0;cpVisited.clear();levelTimeLeft=currentLevel.timeLimit;levelComplete=false;timeUp=false;
  gas=0;brk=0;L=0;R=0;drag=null;fingers.clear();
  if(gasBtn)gasBtn.classList.remove('on');
  if(brkBtn)brkBtn.classList.remove('on');
  updateBeacon();
  if(hitVigEl)hitVigEl.style.opacity='0';
  car.resetDamage();
  updateDamageHud(0);
  places.forEach(p=>p.found=false);
  // Restore every multi-part destructible cottage & temple
  for(const st of destructibleStructures)st.reset();
  // Restore every animated/damaged single obstacle & flying debris chunk back to pristine state
  for(const o of damagedObjects){
    o.hp=1;o.broken=false;o.hitCooldown=0;o.cBody=null;o.capV=null;
    if(o.struct)continue;
    if(o.mesh){
      if(o.type==='post'){o.mesh.position.set(o.x,o.py,o.z);o.mesh.rotation.set(0,0,0);if(o.cap){o.cap.position.set(o.x,o.py+0.78,o.z);o.cap.rotation.set(0,0,0)}}
      else if(o.type==='terrace'){o.mesh.position.y=o.py;o.mesh.scale.y=1;o.mesh.rotation.z=0}
    }else if(o.ms){
      dm.position.set(o.x,o.h,o.z);dm.scale.set(o.sW||o.s,o.sH||o.s,o.sW||o.s);dm.rotation.set(0,o.rotY,0);dm.updateMatrix();
      for(let m=0;m<o.ms.length;m++){
        o.ms[m].setMatrixAt(o.idx,dm.matrix);o.ms[m].instanceMatrix.needsUpdate=true;
        if(o.ms[m].instanceColor&&o.origTint){tintC.setRGB(o.origTint[0],o.origTint[1],o.origTint[2]);o.ms[m].setColorAt(o.idx,tintC);o.ms[m].instanceColor.needsUpdate=true}
      }
      if(o.midMesh){
        o.midMesh.setMatrixAt(o.idx,dm.matrix);o.midMesh.instanceMatrix.needsUpdate=true;
      }
    }
  }
  damagedObjects.length=0;
  activeCollapses.length=0;
  for(const d of debrisPool){d.active=false;d.m.visible=false}
  bendCells.forEach(arr=>arr.forEach(it=>{
    if(it.crushed){it.crushed=false;it.rx=it.rz=it.rvx=it.rvz=0;it.active=false;dm.position.set(it.x,it.h,it.z);dm.scale.setScalar(it.s);dm.rotation.set(0,it.rotY,0);dm.updateMatrix();for(let m=0;m<it.ms.length;m++){it.ms[m].setMatrixAt(it.idx,dm.matrix);it.ms[m].instanceMatrix.needsUpdate=true}}
  }));
  updateHudLevelText();
  drawMap(true,performance.now());
}
function recoverVehicle(){
  if(!run||wrecked||levelComplete||timeUp)return;
  const rp=findNearestRoadPoint(vs.x,vs.z);
  const cp=currentLevel.checkpoints[cpIndex];
  const heading=cp?Math.atan2(cp.x-rp[0],-(cp.z-rp[1])):vs.a;
  const ry=activeGnd(rp[0],rp[1]);
  vs.x=rp[0];vs.z=rp[1];vs.y=ry+0.45;vs.a=heading;
  vs.vx=0;vs.vz=0;vs.vy=0;vs.v=0;vs.roll=0;vs.pitch=0;vs.rollV=0;vs.pitchV=0;vs.airborne=false;
  msg=2;$('dist').textContent='Recovered to road';
  camPos.set(vs.x-Math.sin(heading)*10,vs.y+5,vs.z+Math.cos(heading)*10);
  drawMap(true,performance.now());
}
function openLobby(){
  run=false;
  inLobby=true;
  gas=brk=L=R=0;drag=null;fingers.clear();
  if(gasBtn)gasBtn.classList.remove('on');
  if(brkBtn)brkBtn.classList.remove('on');
  reset();
  lobbyAngle=vs.a+0.68;
  lobbyTargetAngle=lobbyAngle;
  lobbyPitch=0.20;
  updateLobbyInfo();
  if(overEl)overEl.style.display='none';
  if(lobbyEl)lobbyEl.classList.remove('hidden');
  setRaceUiVisible(false);
}
function startLevel(id){
  const targetId=isLevelUnlocked(id,levelProgress)?id:getHighestUnlockedLevel(levelProgress);
  currentLevel=getLevelById(targetId);
  selectedMapTab=currentLevel.map||'valley';
  try{document.documentElement.requestFullscreen().then(()=>screen.orientation.lock('landscape')).catch(()=>{})}catch(e){}
  inLobby=false;
  if(lobbyEl)lobbyEl.classList.add('hidden');
  setRaceUiVisible(true);
  reset();
  run=true;
  audio.setEngineOn(true,{playSound:true});
  overEl.style.display='none';
  if(lvlGridEl)lvlGridEl.style.display='grid';
  if(mapTabsEl)mapTabsEl.style.display='flex';
  if(replayBtn)replayBtn.style.display='none';
  if(allLvBtn)allLvBtn.style.display='none';
  msg=2.8;
  $('dist').textContent=`Lv ${currentLevel.id}: ${currentLevel.name}`;
  updateLobbyInfo();
}
function openLevelMenu(){
  run=false;
  inLobby=false;
  if(lobbyEl)lobbyEl.classList.add('hidden');
  setRaceUiVisible(false);
  gas=brk=L=R=0;drag=null;fingers.clear();update();
  selectedMapTab=isMapUnlocked(selectedMapTab,levelProgress)?selectedMapTab:'valley';
  if(mapTabsEl)mapTabsEl.style.display='flex';
  renderLevelGrid();
  if(lvlGridEl)lvlGridEl.style.display='grid';
  const mInfo=MAPS[selectedMapTab];
  overTitle.textContent=`${mInfo.name.toUpperCase()} (${mInfo.levelRange})`;
  const unlockedMax=getHighestUnlockedLevel(levelProgress);
  overMsg.textContent=`Unlocked: ${unlockedMax}/${LEVELS.length} · Beat Level 10 (3:20) to unlock Dense Forest (11–20).`;
  goBtn.textContent=`Play Level ${currentLevel.id}`;
  if(replayBtn)replayBtn.style.display='none';
  if(allLvBtn)allLvBtn.style.display='none';
  overEl.style.display='flex';
}
const fingers=new Map(),stage=$('stage');
reset();
renderLevelGrid();
updateLobbyInfo();
setRaceUiVisible(false);
if(lobbyEl)lobbyEl.classList.remove('hidden');
if(overEl)overEl.style.display='none';

const recBtn=$('recBtn'),lvBtn=$('lvBtn'),lobbyHudBtn=$('lobbyHudBtn');
if(recBtn)recBtn.onclick=e=>{e.stopPropagation();audio.unlock();audio.playSwitchClick();recoverVehicle()};
if(lvBtn)lvBtn.onclick=e=>{e.stopPropagation();audio.unlock();audio.playSwitchClick();openLevelMenu()};
if(lobbyHudBtn)lobbyHudBtn.onclick=e=>{e.stopPropagation();audio.unlock();audio.playSwitchClick();openLobby()};
if(toLobbyBtn)toLobbyBtn.onclick=e=>{e.stopPropagation();audio.unlock();audio.playSwitchClick();openLobby()};
if(lobbyPlayBtn)lobbyPlayBtn.onclick=e=>{e.stopPropagation();audio.unlock();audio.playSwitchClick();startLevel(currentLevel.id)};
if(lobbyLevelsBtn)lobbyLevelsBtn.onclick=e=>{e.stopPropagation();audio.unlock();audio.playSwitchClick();openLevelMenu()};
if(replayBtn)replayBtn.onclick=e=>{e.stopPropagation();audio.unlock();audio.playSwitchClick();startLevel(currentLevel.id)};
if(allLvBtn)allLvBtn.onclick=e=>{e.stopPropagation();audio.unlock();audio.playSwitchClick();openLevelMenu()};

// First-play ambient unlock: first tap/click/key anywhere wakes up peaceful birds, breeze & soft idle purr!
let lastCountdownSec=-1;
const unlockFirstAudio=()=>{
  audio.unlock();
  document.removeEventListener('pointerdown',unlockFirstAudio);
  document.removeEventListener('keydown',unlockFirstAudio);
};
document.addEventListener('pointerdown',unlockFirstAudio,{passive:true});
document.addEventListener('keydown',unlockFirstAudio,{passive:true});

// Live 3D lobby paint swatch customization
document.querySelectorAll('.swatch').forEach(btn=>{
  btn.addEventListener('click',e=>{
    e.stopPropagation();
    const hexStr=btn.getAttribute('data-color');
    const hex=parseInt(hexStr.replace('#',''),16);
    if(Number.isFinite(hex)){
      car.setPaintColor(hex);
      document.querySelectorAll('.swatch').forEach(s=>s.classList.toggle('active',s===btn));
    }
  });
});

goBtn.onclick=()=>{
  audio.unlock();
  if(levelComplete){
    const nextId=currentLevel.id<LEVELS.length?currentLevel.id+1:1;
    startLevel(nextId);
  }else if(wrecked||timeUp){
    startLevel(currentLevel.id);
  }else{
    startLevel(currentLevel.id);
  }
};
const wh=$('wheel');
const sx=t=>tall?t.clientY:t.clientX,sy=t=>tall?innerWidth-t.clientX:t.clientY,width=()=>tall?innerHeight:innerWidth;
function hitRect(el,cx,cy,pad=16){
  if(!el)return false;
  const r=el.getBoundingClientRect();
  return cx>=r.left-pad&&cx<=r.right+pad&&cy>=r.top-pad&&cy<=r.bottom+pad;
}
function update(){
  let s=null;gas=brk=0;
  for(const f of fingers.values()){
    if(f.kind==='steer')s=f.turn/180;
    else if(f.kind==='gas')gas=1;
    else if(f.kind==='brk')brk=1;
  }
  drag=s;
  if(gasBtn)gasBtn.classList.toggle('on',!!gas);
  if(brkBtn)brkBtn.classList.toggle('on',!!brk);
}
const angle=t=>{const r=wh.getBoundingClientRect();return Math.atan2(t.clientY-r.top-r.height/2,t.clientX-r.left-r.width/2)*180/Math.PI};
const down=(id,t)=>{
  audio.unlock();
  if(inLobby){
    lobbyDrag={id,lastX:sx(t),lastY:sy(t)};
    return;
  }
  if(!run)return;
  const x=sx(t);
  let kind='none';
  if(hitRect(gasBtn,t.clientX,t.clientY,22))kind='gas';
  else if(hitRect(brkBtn,t.clientX,t.clientY,20))kind='brk';
  else if(x<width()*0.52)kind='steer';
  if(kind==='none')return;
  fingers.set(id,{kind,x,cx:t.clientX,cy:t.clientY,turn:vs.st*180,ang:kind==='steer'?angle(t):0});
  update();
};
const move=(id,t)=>{
  if(inLobby&&lobbyDrag&&lobbyDrag.id===id){
    const cx=sx(t),cy=sy(t);
    lobbyTargetAngle-=(cx-lobbyDrag.lastX)*0.0085;
    lobbyPitch=clamp(lobbyPitch+(cy-lobbyDrag.lastY)*0.0035,0.08,0.52);
    lobbyDrag.lastX=cx;lobbyDrag.lastY=cy;
    return;
  }
  const f=fingers.get(id);if(!f)return;
  f.x=sx(t);f.cx=t.clientX;f.cy=t.clientY;
  if(f.kind==='steer'){
    const n=angle(t),d=((n-f.ang+540)%360)-180;f.ang=n;f.turn=clamp(f.turn+d,-180,180);
  }else if(f.kind==='gas'||f.kind==='brk'){
    // Switching finger cleanly between RACE and BRAKE without lifting
    if(hitRect(gasBtn,t.clientX,t.clientY,18))f.kind='gas';
    else if(hitRect(brkBtn,t.clientX,t.clientY,18))f.kind='brk';
  }
  update();
};
const up=id=>{
  if(lobbyDrag&&lobbyDrag.id===id)lobbyDrag=null;
  if(fingers.delete(id))update();
};
const ignoreTarget=t=>t.closest('#over')||t.closest('.hBtn')||t.closest('#hud')||t.closest('#lobbyDock')||t.closest('#lobbyBrand')||t.closest('#lobbyTopRight')||t.closest('#loadScreen');
const each=fn=>e=>{if(ignoreTarget(e.target))return;e.preventDefault();for(const t of e.changedTouches)fn(t.identifier,t)};
stage.addEventListener('touchstart',each(down),{passive:false});
stage.addEventListener('touchmove',each(move),{passive:false});
for(const n of['touchend','touchcancel'])stage.addEventListener(n,each(up),{passive:false});
stage.addEventListener('mousedown',e=>{if(!ignoreTarget(e.target))down('m',e)});
addEventListener('mousemove',e=>move('m',e));
addEventListener('mouseup',()=>up('m'));
addEventListener('blur',()=>{lobbyDrag=null;fingers.clear();gas=brk=L=R=0;update()});
stage.oncontextmenu=e=>e.preventDefault();
const key=on=>e=>{
  const k=e.key;
  if(k==='ArrowUp'||k==='ArrowDown'||k==='ArrowLeft'||k==='ArrowRight'||k===' ')e.preventDefault();
  if(on)audio.unlock();
  if(!run&&!inLobby)return;
  if(inLobby){if(on&&(k==='Enter'||k===' '))startLevel(currentLevel.id);return;}
  if(k==='ArrowUp'||k==='w'||k==='W'){gas=on;if(gasBtn)gasBtn.classList.toggle('on',!!gas)}
  if(k==='ArrowDown'||k==='s'||k==='S'||k===' '){brk=on;if(brkBtn)brkBtn.classList.toggle('on',!!brk)}
  if(k==='ArrowLeft'||k==='a'||k==='A')L=on;
  if(k==='ArrowRight'||k==='d'||k==='D')R=on;
  if(on&&(k==='h'||k==='H'))audio.playHorn();
  if(on&&(k==='r'||k==='R')&&run)recoverVehicle();
};onkeydown=key(1);onkeyup=key(0);

// Pre-compile WebGL shaders before first race frame on hardware GPUs to prevent hitches
if(!isSoftwareGl){try{ren.compile(scene,cam)}catch(_){}}
// Finish loading screen transition once scene & shaders initialize
setLoadProgress(100,'Ready for the valley');
setTimeout(()=>{if(loadScreenEl)loadScreenEl.classList.add('hide')},260);

// Pre-allocated temp vector for zero GC in loop
const _want=new T.Vector3();
let last=performance.now();
let frameId=0;
function afterDraw(cb){
  const gl=ren.getContext();
  if(gl&&gl.fenceSync){
    const sync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
    gl.flush();
    const poll=()=>{
      const state=sync&&gl.getSyncParameter(sync,gl.SYNC_STATUS);
      if(state===gl.UNSIGNALED){frameId=setTimeout(poll,5)}
      else{if(sync)gl.deleteSync(sync);frameId=setTimeout(cb,80)}
    };
    frameId=setTimeout(poll,5);
  }else{
    frameId=setTimeout(cb,80);
  }
}

function loop(now=performance.now()){
 if(document.hidden){frameId=0;return}
 const rawMs=now-last;
 const dt=Math.min(Math.max(rawMs,1)/1000,.05);last=now;
 const tSecNow=now*0.001;
 const steerTarget=run?(drag!==null?drag:R-L):0;
 msg-=dt;
 if(run&&!wrecked&&!levelComplete&&!timeUp){
   levelTimeLeft=Math.max(0,levelTimeLeft-dt);
   const secLeft=Math.ceil(levelTimeLeft);
   if(secLeft<=10&&secLeft>0&&secLeft!==lastCountdownSec){
     lastCountdownSec=secLeft;
     audio.playCountdownTick(secLeft<=3);
   }else if(secLeft>10){
     lastCountdownSec=-1;
   }
   if(levelTimeLeft<=0){
     timeUp=true;vs.v=0;vs.vx=0;vs.vz=0;
     if(lvlGridEl)lvlGridEl.style.display='none';
     if(mapTabsEl)mapTabsEl.style.display='none';
     overTitle.textContent='TIME UP';
     overMsg.textContent=`Stage ${currentLevel.id} (${currentLevel.name}) · Reached ${cpIndex}/${currentLevel.checkpoints.length} checkpoints.`;
     goBtn.textContent=`Retry Level ${currentLevel.id}`;
     if(replayBtn)replayBtn.style.display='none';
     if(allLvBtn)allLvBtn.style.display='inline-block';
     overEl.style.display='flex';
   }
   stepVehiclePhysics(vs,{gas,brk,steerTarget},activePhysQuery(),dt);
   if(vs.landingImpact>0.05){
     camShake=Math.max(camShake,vs.landingImpact*0.32);
     if(vs.landingImpact>0.18)audio.playLanding(vs.landingImpact);
     if(vs.landingImpact>0.34)audio.playSuspensionCreak(clamp(vs.landingImpact*0.8,0.3,1.0));
   }
   if(vs.collisionImpact>1.2){
     camShake=Math.max(camShake,Math.min(0.62,vs.collisionImpact*0.068));
     impactFlash=Math.max(impactFlash,clamp(vs.collisionImpact*0.095,0.16,0.92));
     hitVigAmt=Math.max(hitVigAmt,clamp(vs.collisionImpact*0.08,0.28,0.95));
     const firstHitType=vs.hitEvents&&vs.hitEvents[0]&&vs.hitEvents[0].obstacle?vs.hitEvents[0].obstacle.type:'';
     if(firstHitType==='fence'||firstHitType==='crate'||firstHitType==='post'||firstHitType==='hut'){
       audio.playWoodBreak(clamp(vs.collisionImpact*0.14,0.35,1.25));
     }else{
       audio.playCrash(clamp(vs.collisionImpact*0.14,0.28,1.4));
     }
     for(let i=0;i<10;i++){
       fxParticles.spawn(vs.collisionX+rnd(-.3,.3),vs.y+0.8+rnd(-.2,.4),vs.collisionZ+rnd(-.3,.3),rnd(-5.2,5.2),rnd(1.8,6.2),rnd(-5.2,5.2),1.0,0.74,0.28,rnd(.22,.48),0.45,0.2,10.5,1.2,0.92);
     }
   }
   // Trigger physics-driven animated collapse (NO instant teleporting!) + pooled splinters/chips!
   if(vs.hitEvents&&vs.hitEvents.length){
     for(let i=0;i<vs.hitEvents.length;i++){
       const ev=vs.hitEvents[i];
       if(damagedObjects.indexOf(ev.obstacle)===-1)damagedObjects.push(ev.obstacle);
       startObstacleCollapse(ev.obstacle,ev.dirX,ev.dirZ,ev.impact,ev.broken);
       spawnDebris(ev.hitX,vs.y+0.7,ev.hitZ,ev.dirX,ev.dirZ,ev.debrisColor,ev.debrisCount,ev.impact);
       spawnGroundDust(ev.hitX,vs.y+0.7,ev.hitZ,ev.debrisColor,ev.broken?10:6,ev.obstacle.type==='hut'?4.2:2.2);
     }
   }
   // Maximum vehicle damage reached -> dramatic wreck & auto-restart countdown!
   if(vs.carDamage>=0.999&&!wrecked){
     wrecked=true;wreckTimer=3.0;vs.v=0;vs.vx=0;vs.vz=0;
     camShake=0.72;hitVigAmt=1.0;
     audio.playCrash(1.65);
     for(let i=0;i<22;i++){
       fxParticles.spawn(vs.x+rnd(-.9,.9),vs.y+1.1+rnd(-.2,.5),vs.z+rnd(-.9,.9),rnd(-4.2,4.2),rnd(2.2,6.8),rnd(-4.2,4.2),i%3===0?1.0:0.18,i%3===0?0.45:0.16,0.12,rnd(.55,1.25),0.88,1.8,i%3===0?6.5:-1.5,1.5,0.92);
     }
     if(lvlGridEl)lvlGridEl.style.display='none';
     if(mapTabsEl)mapTabsEl.style.display='none';
     overTitle.textContent='VEHICLE WRECKED';
     overMsg.textContent=`Stage ${currentLevel.id} damage maxed out. Restarting in 3...`;
     goBtn.textContent='Restart Now';
     if(replayBtn)replayBtn.style.display='none';
     if(allLvBtn)allLvBtn.style.display='inline-block';
     overEl.style.display='flex';
   }
   // Active level checkpoint progression (strict duplicate-trigger guard via cpVisited Set)
   const activeCp=currentLevel.checkpoints[cpIndex];
   if(activeCp&&!cpVisited.has(cpIndex)&&Math.hypot(activeCp.x-vs.x,activeCp.z-vs.z)<12.5){
     cpVisited.add(cpIndex);
     audio.playFlagChime();
     for(let i=0;i<20;i++)fxParticles.spawn(activeCp.x,activeGnd(activeCp.x,activeCp.z)+4.5,activeCp.z,rnd(-5.2,5.2),rnd(2.2,6.8),rnd(-5.2,5.2),1.0,0.85,0.28,rnd(.5,1.0),0.72,1.2,4.0,1.4,0.92);
     cpIndex++;
     updateBeacon();
     if(cpIndex>=currentLevel.checkpoints.length){
       levelComplete=true;
       gas=brk=L=R=0;drag=null;fingers.clear();update();
       const wasForestLocked=!isMapUnlocked('forest',levelProgress);
       const timeUsed=Math.max(1,currentLevel.timeLimit-levelTimeLeft);
       const stars=computeStars(currentLevel,levelTimeLeft,vs.carDamage||0);
       levelProgress=saveLevelProgress(currentLevel.id,stars,timeUsed);
       const unlockedForestNow=wasForestLocked&&isMapUnlocked('forest',levelProgress);
       audio.playLevelCompleteFanfare(unlockedForestNow);
       if(unlockedForestNow)selectedMapTab='forest';
       renderLevelGrid();
       updateLobbyInfo();
       if(lvlGridEl)lvlGridEl.style.display='none';
       if(mapTabsEl)mapTabsEl.style.display='none';
       if(unlockedForestNow){
         overTitle.textContent='NEW MAP UNLOCKED: DENSE FOREST!';
         overMsg.textContent=`Level 10 Cleared in ${formatTime(timeUsed)} · ${'★'.repeat(stars)}${'☆'.repeat(3-stars)} · Levels 11–20 Dense Forest Expedition are now open!`;
         goBtn.textContent='Enter Dense Forest (Lv 11)';
       }else{
         overTitle.textContent=currentLevel.id===LEVELS.length?'CHAMPIONSHIP COMPLETE!':`LEVEL ${currentLevel.id} COMPLETE!`;
         overMsg.textContent=`${currentLevel.name} · ${'★'.repeat(stars)}${'☆'.repeat(3-stars)} · Time ${formatTime(timeUsed)} · Integrity ${Math.round(Math.max(0,1-(vs.carDamage||0))*100)}%`;
         goBtn.textContent=currentLevel.id<LEVELS.length?`Next: Level ${currentLevel.id+1}`:'Play Level 1 Again';
       }
       if(replayBtn)replayBtn.style.display='inline-block';
       if(allLvBtn)allLvBtn.style.display='inline-block';
       overEl.style.display='flex';
     }else{
       msg=2.2;$('dist').textContent=`Checkpoint! Next: ${currentLevel.checkpoints[cpIndex].label}`;
     }
     drawMap(true,now);
   }
 }else if(wrecked){
   wreckTimer-=dt;
   overMsg.textContent=`Stage ${currentLevel.id} damage maxed out. Restarting in ${Math.max(1,Math.ceil(wreckTimer))}...`;
   if(wreckTimer<=0){
     reset();
     L=R=0;fingers.clear();update();
     overEl.style.display='none';
     if(replayBtn)replayBtn.style.display='none';
     if(allLvBtn)allLvBtn.style.display='none';
   }
 }
 // Gentle pulsing animation on the glowing 3D checkpoint beacon
 if(cpBeaconGroup.visible){
   const pulse=1+Math.sin(tSecNow*4.2)*0.12;
   cpRing.scale.set(pulse,pulse,1);
   cpOuterRing.scale.set(1+Math.cos(tSecNow*3.1)*0.18,1+Math.cos(tSecNow*3.1)*0.18,1);
   cpPillarMat.opacity=0.22+Math.sin(tSecNow*3.8)*0.08;
 }
 // Animate active single-object collapses (posts, trees, rocks, terraces) with real gravity & bounce
 for(let i=activeCollapses.length-1;i>=0;i--){
   const o=activeCollapses[i];
   if(o.cBody&&!o.cBody.settled){
     stepCollapseBody(o.cBody,dt);
     applyCollapsePose(o);
     if(o.cBody.justHitGround){
       const dustCol=o.type==='rock'?[0.48,0.45,0.42]:o.type==='terrace'?[0.52,0.44,0.30]:[0.38,0.32,0.22];
       spawnGroundDust(o.x+o.cBody.nx*2.2,activeHAt(o.x,o.z)+0.25,o.z+o.cBody.nz*2.2,dustCol,o.type==='pine'||o.type==='broadleaf'?12:7,o.type==='pine'?3.6:1.8);
       audio.playLanding(o.type==='pine'||o.type==='broadleaf'?0.75:0.42);
     }
   }
   let capActive=false;
   if(o.cap&&o.capV&&o.capV.active){
     capActive=true;
     o.capV.vy-=18.0*dt;
     o.cap.position.x+=o.capV.vx*dt;o.cap.position.y+=o.capV.vy*dt;o.cap.position.z+=o.capV.vz*dt;
     const gy=activeHAt(o.cap.position.x,o.cap.position.z)+0.09;
     if(o.cap.position.y<gy){o.cap.position.y=gy;o.capV.vy=-o.capV.vy*0.24;o.capV.vx*=0.58;o.capV.vz*=0.58;o.capV.rx*=0.5;o.capV.ry*=0.5;if(Math.hypot(o.capV.vx,o.capV.vz)<0.22&&Math.abs(o.capV.vy)<0.5)o.capV.active=false}
     o.cap.rotation.x+=o.capV.rx*dt;o.cap.rotation.y+=o.capV.ry*dt;
   }
   if((!o.cBody||o.cBody.settled)&&!capActive)activeCollapses.splice(i,1);
 }
 // Animate multi-part destructible timber cottages & stone temple piece-by-piece!
 for(let i=0;i<destructibleStructures.length;i++){
   destructibleStructures[i].step(dt,(tx,ty,tz,role)=>{
     const rgb=role==='chimney'||role==='tier'?[0.52,0.48,0.44]:role==='roof'?[0.52,0.28,0.22]:[0.58,0.42,0.28];
     spawnGroundDust(tx,ty,tz,rgb,role==='roof'?10:4,role==='roof'?3.2:1.6);
     if(role==='roof'||role==='tier')audio.playLanding(0.62);
   });
 }
 // Step pooled physical debris chunks (gravity, ground bounce, settle)
 for(let i=0;i<debrisPool.length;i++){
   const d=debrisPool[i];if(!d.active)continue;
   d.life-=dt;
   if(d.life<=0){d.active=false;d.m.visible=false;continue}
   d.vy-=18.0*dt;
   d.m.position.x+=d.vx*dt;d.m.position.y+=d.vy*dt;d.m.position.z+=d.vz*dt;
   const gy=activeHAt(d.m.position.x,d.m.position.z)+0.1;
   if(d.m.position.y<gy){d.m.position.y=gy;d.vy=-d.vy*0.18;d.vx*=0.62;d.vz*=0.62;d.rx*=0.5;d.ry*=0.5}
   d.m.rotation.x+=d.rx*dt;d.m.rotation.y+=d.ry*dt;
 }
 wh.style.transform='rotate('+(drag!==null?drag:vs.st)*180+'deg)';
 const fx=Math.sin(vs.a),fz=-Math.cos(vs.a),rx=-fz,rz=fx;

 // Sync realistic composite 4x4 jeep, articulated damage panels, windshield cracks & smoke/fire!
 const dv=computeDamageVisualState(vs.carDamage||0,vs.damageSide||0,tSecNow);
 updateDamageHud(dv.dmg);
 if(hitVigEl){
   hitVigAmt*=Math.exp(-dt*3.2);
   const baseVig=dv.dmg>0.72?(dv.dmg-0.72)*0.75*(0.7+0.3*Math.sin(tSecNow*6.5)):0;
   hitVigEl.style.opacity=Math.min(0.95,Math.max(hitVigAmt,baseVig)).toFixed(3);
 }
 car.root.position.set(vs.x,vs.y,vs.z);
 car.root.rotation.set(0,-vs.a,0);
 car.body.position.y=car.bodyRestY+vs.sus-dv.chassisDropY;
 car.body.rotation.set(vs.pitch-dv.dmg*0.055,0,vs.roll+dv.side*dv.dmg*0.11);
 car.body.scale.set(1+dv.dmg*0.025,1-dv.dmg*0.045,dv.chassisSquashZ);
 car.hoodPivot.rotation.set(-dv.hoodPop,dv.hoodTwist*0.5,dv.hoodTwist);
 car.frontBumperPivot.position.set(dv.side*dv.dmg*0.08,0.66-dv.bumperDrop,-1.78+dv.bumperShiftZ);
 car.frontBumperPivot.rotation.set(dv.dmg*0.12,dv.bumperTilt*0.6,dv.bumperTilt);
 car.cargoGroup.position.set(dv.side*dv.dmg*0.14,-dv.dmg*0.04,dv.dmg*0.10);
 car.cargoGroup.rotation.set(dv.dmg*0.08,dv.side*dv.dmg*0.16,dv.cargoTilt);
 car.spareGroup.rotation.set(dv.dmg*0.14,dv.side*dv.dmg*0.12,dv.side*dv.dmg*0.18);
 car.setCrackStage(dv.crackStage);
 car.headlightLMat.emissiveIntensity=dv.headLightL;
 car.headlightRMat.emissiveIntensity=dv.headLightR;
 car.headlightMat.emissiveIntensity=dv.isWrecked?0.0:Math.max(0.25,1.65-dv.dmg*1.1);
 if(dv.dmg>0.25){
   const sc=1-dv.dmg*0.32;
   car.paintMat.color.setHex(car.baseColorHex).multiplyScalar(sc);
 }
 // Progressive engine hood smoke & critical orange sparks/fire!
 if(dv.smokeRate>0){
   smokeAccum+=dt*(3.5+dv.smokeRate*14.0);
   while(smokeAccum>=1){
     smokeAccum-=1;
     const hx=vs.x+fx*1.15+rnd(-.25,.25),hz=vs.z+fz*1.15+rnd(-.25,.25),hy=vs.y+1.45;
     const dark=dv.dmg>0.65?0.18:0.52;
     fxParticles.spawn(hx,hy,hz,rnd(-0.8,0.8)-vs.vx*0.15,rnd(1.5,3.2),rnd(-0.8,0.8)-vs.vz*0.15,dark,dark*0.95,dark*0.92,rnd(0.45,0.95),0.55+dv.smokeRate*0.28,1.5,-1.2,1.6,0.95);
     if(dv.fireRate>0&&Math.random()<dv.fireRate*0.75){
       fxParticles.spawn(hx,hy+0.1,hz,rnd(-1.2,1.2),rnd(1.8,4.0),rnd(-1.2,1.2),1.0,rnd(0.32,0.68),0.10,rnd(0.22,0.48),0.88,0.35,2.5,1.1,0.85);
     }
   }
 }
 for(const key of['FL','FR','RL','RR']){
   const w=car.wheels[key];
   w.mount.position.y=w.baseY+vs.wheelY[key];
   w.mount.rotation.z=(key==='FL'||key==='RL'?-1:1)*dv.wheelCamber*(key==='FL'||key==='FR'?1:0.55);
   w.spinGroup.rotation.x=-vs.wheelSpin;
   if(key==='FL'||key==='FR')w.steerPivot.rotation.y=-vs.st*0.55;
 }
 if(car.axles){
   const fY=(vs.wheelY.FL+vs.wheelY.FR)*0.5,rY=(vs.wheelY.RL+vs.wheelY.RR)*0.5;
   car.axles.front.position.y=0.52+fY;
   car.axles.front.rotation.z=Math.atan2(vs.wheelY.FR-vs.wheelY.FL,1.96);
   car.axles.rear.position.y=0.52+rY;
   car.axles.rear.rotation.z=Math.atan2(vs.wheelY.RR-vs.wheelY.RL,1.96);
 }
 car.antennaPivot.rotation.x=-vs.antZ;
 car.antennaPivot.rotation.z=-vs.antX;
 car.brakeLightMat.emissiveIntensity=dv.isWrecked?0.0:vs.braking?2.6:0.45;
 car.reverseLightMat.emissiveIntensity=dv.isWrecked?0.0:vs.reversing?2.2:0.0;

 // Dynamic ground contact AO shadow softens and expands when airborne
 const groundUnder=activeGnd(vs.x,vs.z);
 const airH=Math.max(0,vs.y-groundUnder);
 jeepAO.position.set(vs.x,groundUnder+0.07,vs.z);
 jeepAO.rotation.set(vs.pitch*0.4,-vs.a,vs.roll*0.4);
 const aoScale=1+Math.min(0.65,airH*0.2);
 jeepAO.scale.set(4.1*aoScale,1,5.6*aoScale);
 jeepAOMat.opacity=Math.max(0.14,0.48-airH*0.12);

 // Persistent 4-wheel tire scratching & skid marks across road, grass, mud, and snow
 if(run)tracks.update(vs,fx,fz,rx,rz,activePhysQuery());

 // Motion-reactive particles: dust roostertails, dark gravel flecks, tire smoke, snow powder, water spray, CGI mud fans!
 const curDepth=activeWaterDepth(vs.x,vs.z);
 const curWaterY=activeWaterY();
 const curWaterObj=activeWaterRef();
 const isWet=curDepth>0.04;
 const absSpd=Math.abs(vs.v);
 if(run&&isWet&&!wasWet&&absSpd>2.0){
   const splashF=clamp(absSpd*0.12+curDepth*0.28,0.45,1.65);
   curWaterObj.addRipple(vs.x+fx*1.1,vs.z+fz*1.1,splashF);
   curWaterObj.addRipple(vs.x-rx*1.0,vs.z-rz*1.0,splashF*0.85);
   curWaterObj.addRipple(vs.x+rx*1.0,vs.z+rz*1.0,splashF*0.85);
   audio.playSplash(splashF);
   // Explosive entry fan wall shooting water sheets & sunlit droplets UP and OUT sideways!
   const dropCount=Math.round((isMobile?16:28)*clamp(0.75+absSpd/16,0.75,1.55));
   for(let i=0;i<dropCount;i++){
     const side=i%2===0?-1:1;
     const spread=rnd(0.35,1.0);
     const outSpd=rnd(2.6,6.8)*(0.7+absSpd*0.065)*spread;
     const upSpd=rnd(2.8,6.8)*(0.75+absSpd*0.055);
     const fwdCarry=vs.v*rnd(0.05,0.28);
     const isMist=i%3===0;
     fxParticles.spawn(
       vs.x+rx*side*rnd(0.85,1.35)+fx*rnd(-0.4,1.5),
       curWaterY+0.22,
       vs.z+rz*side*rnd(0.85,1.35)+fz*rnd(-0.4,1.5),
       rx*side*outSpd+fx*fwdCarry,
       isMist?upSpd*0.58:upSpd,
       rz*side*outSpd+fz*fwdCarry,
       isMist?0.93:0.97,isMist?0.96:0.98,isMist?0.99:1.0,
       isMist?rnd(0.65,1.1):rnd(0.45,0.85),
       isMist?1.15:rnd(0.42,0.78),
       isMist?2.4:1.15,
       isMist?3.6:9.8,
       isMist?1.5:0.75,
       isMist?0.58:0.84
     );
   }
 }
 wasWet=isWet;
 // Smooth purely-visual wetness sheen (rivers/lakes) & organic mud splatter accumulation on SUV panels & rear glass
 const targetWet=isWet?1.0:0.0;
 carWetness+=(targetWet-carWetness)*(1-Math.exp(-dt*(isWet?3.5:0.18)));
 if(vs.surface==='mud'&&absSpd>0.5)carMud=Math.min(1.0,carMud+dt*(activeMapId==='forest'?0.52:0.35));
 else if(isWet&&absSpd>0.8)carMud=Math.max(0.10,carMud-dt*0.42);
 else if(run&&absSpd>4.0)carMud=Math.min(0.68,carMud+dt*(activeMapId==='forest'?0.032:0.015));
 if(car.setEnvironmentState)car.setEnvironmentState(carWetness,carMud);

 if(run&&vs.dustAmount>0.05){
   const sName=vs.surface||'grass';
   const isSnow=sName==='snow';
   const isMud=sName==='mud';
   const isGravel=sName==='gravel';
   const isRocky=sName==='rocky';
   const isRoad=sName==='road';
   const isSkid=vs.braking||vs.slip>0.28||vs.drifting;
   const emitN=isMud&&activeMapId==='forest'?(isMobile?3:5):vs.dustAmount>0.55?2:Math.random()<vs.dustAmount*1.2?1:0;
   for(let k=0;k<emitN;k++){
     const side=k%2===0?-0.98:0.98;
     const px=vs.x+rx*side-fx*(isMud&&k<2?0.15:1.18)+rnd(-.2,.2),pz=vs.z+rz*side-fz*(isMud&&k<2?0.15:1.18)+rnd(-.2,.2);
     const kickSpd=Math.max(1.4,absSpd*0.36+(vs.wheelSlip||0)*3.8);
     if(isSnow){
       fxParticles.spawn(px,vs.y+0.22,pz,-fx*kickSpd+rx*side*rnd(-0.4,1.2),rnd(0.9,2.6)+vs.landingImpact*1.4,-fz*kickSpd+rz*side*rnd(-0.4,1.2),0.93,0.95,0.99,rnd(0.55,1.05),0.9,2.4,2.4,1.7,0.58);
     }else if(isMud){
       // Hyper-CGI golden-amber mud splash fans & ballistic dark clods (matching Dense Forest references!)
       const isAmberFan=activeMapId==='forest'&&k%2===0;
       const outF=isAmberFan?rnd(2.6,6.4)+absSpd*0.24:rnd(0.8,2.2);
       fxParticles.spawn(
         px,vs.y+0.22,pz,
         rx*side*outF-fx*kickSpd*0.65,
         (isAmberFan?rnd(2.2,5.0):rnd(1.8,4.6))+vs.landingImpact*1.8,
         rz*side*outF-fz*kickSpd*0.65,
         isAmberFan?0.74:0.34,isAmberFan?0.48:0.22,isAmberFan?0.18:0.12,
         isAmberFan?rnd(0.65,1.25):rnd(0.36,0.68),
         isAmberFan?0.62:0.46,
         isAmberFan?2.1:0.95,
         isAmberFan?8.4:11.8,
         isAmberFan?1.35:0.85,
         isAmberFan?0.66:0.92
       );
     }else{
       const r=isRoad?0.76:isGravel?(activeMapId==='forest'?0.52:0.68):isRocky?0.52:0.56;
       const g=isRoad?0.67:isGravel?(activeMapId==='forest'?0.38:0.63):isRocky?0.50:0.53;
       const b=isRoad?0.52:isGravel?(activeMapId==='forest'?0.22:0.56):isRocky?0.48:0.37;
       fxParticles.spawn(px,vs.y+0.20,pz,-fx*kickSpd*0.7+rx*side*rnd(-0.3,0.9)+rnd(-.6,.6),rnd(0.8,2.2)+vs.landingImpact*1.5,-fz*kickSpd*0.7+rz*side*rnd(-0.3,0.9)+rnd(-.6,.6),r,g,b,rnd(0.55,1.15),0.85,2.7,1.4,1.9,0.54);
       // Surface-dependent kicked-up gravel/dirt flecks reacting to wheel spin
       if(Math.random()<(isGravel?0.92:0.65)+vs.slip*0.3){
         const fr=isRocky?0.40:isGravel?(activeMapId==='forest'?0.34:0.44):0.32,fg=isRocky?0.39:isGravel?(activeMapId==='forest'?0.24:0.40):0.25,fb=isRocky?0.38:isGravel?(activeMapId==='forest'?0.14:0.36):0.18;
         fxParticles.spawn(px,vs.y+0.16,pz,-fx*kickSpd*1.15+rnd(-1.1,1.1),rnd(1.5,3.8),-fz*kickSpd*1.15+rnd(-1.1,1.1),fr,fg,fb,rnd(0.28,0.52),0.32,0.15,10.5,0.9,0.86);
       }
       // White rubber tire smoke on hard braking or drifting slides
       if(isSkid&&Math.random()<0.85){
         fxParticles.spawn(px,vs.y+0.25,pz,-fx*0.6+rnd(-0.8,0.8),rnd(0.7,1.6),-fz*0.6+rnd(-0.8,0.8),0.88,0.86,0.83,rnd(0.65,1.25),0.75,2.8,0.4,1.6,0.46);
       }
     }
   }
 }
 // Hyper-realistic 4-layer continuous water spray sheets, droplets & sunlit mist (scales sharply with speed^2!)
 if(run&&vs.waterSplash>0.06){
   const spPow=clamp(vs.waterSplash,0,2.4);
   const spdF=clamp(absSpd/10.0,0.22,2.2);
   const layers=isMobile?2:3;
   for(let side of[-1,1]){
     const steerBias=1.0+clamp(-side*vs.st*0.55,-0.25,0.65);
     // 1. Front wheel V-curtain spray sheets erupting dramatically outward & upward
     const fxW=vs.x+rx*side*1.04+fx*1.18+rnd(-.18,.18),fzW=vs.z+rz*side*1.04+fz*1.18+rnd(-.18,.18);
     const fanOut=(rnd(2.4,5.2)+absSpd*0.32)*steerBias;
     const lift=(rnd(2.2,4.8)+absSpd*0.18)*clamp(0.7+spPow*0.35,0.7,1.45);
     fxParticles.spawn(
       fxW,WATER+0.22,fzW,
       rx*side*fanOut-fx*vs.v*0.08,lift,rz*side*fanOut-fz*vs.v*0.08,
       0.92,0.96,0.99,rnd(0.42,0.78),0.72+spdF*0.24,1.85,8.2,1.0,clamp(0.55+spPow*0.14,0.55,0.82)
     );
     // 2. Crisp ballistic droplets catching 5:30 PM golden sunlight arcing high over the fenders
     for(let d=0;d<(absSpd>9?layers:1);d++){
       const dOut=(rnd(3.2,7.8)+absSpd*0.36)*steerBias;
       const dUp=(rnd(3.0,6.8)+absSpd*0.22);
       fxParticles.spawn(
         fxW+rnd(-.2,.2),WATER+0.25,fzW+rnd(-.2,.2),
         rx*side*dOut+fx*rnd(-0.8,1.8),dUp,rz*side*dOut+fz*rnd(-0.8,1.8),
         0.95,0.97,0.99,rnd(0.42,0.75),rnd(0.24,0.44),0.32,12.2,0.45,0.86
       );
     }
     // 3. Rear wheel churning roostertail plume trailing behind the jeep
     const bxW=vs.x+rx*side*0.98-fx*1.16+rnd(-.2,.2),bzW=vs.z+rz*side*0.98-fz*1.16+rnd(-.2,.2);
     fxParticles.spawn(
       bxW,WATER+0.20,bzW,
       rx*side*rnd(1.0,2.8)*steerBias-fx*(1.4+absSpd*0.24),
       rnd(1.2,2.9)+absSpd*0.12,
       rz*side*rnd(1.0,2.8)*steerBias-fz*(1.4+absSpd*0.24),
       0.88,0.94,0.98,rnd(0.52,0.95),0.88+spdF*0.22,2.55,3.2,1.55,0.52
     );
     // 4. Wide lingering backlit spray mist (fills the golden wake behind high-speed shallow splash!)
     if(absSpd>5.5&&(!isMobile||Math.random()<0.65)){
       fxParticles.spawn(
         bxW+rx*side*rnd(0.2,0.9),WATER+0.42,bzW+rz*side*rnd(0.2,0.9),
         rx*side*rnd(0.8,2.2)-fx*0.9,rnd(0.8,1.8),rz*side*rnd(0.8,2.2)-fz*0.9,
         0.93,0.96,0.98,rnd(0.75,1.25),1.15+spdF*0.28,3.1,1.1,1.9,0.34
       );
     }
   }
 }
 exhaustAcc+=dt*(vs.throttle?13:3);
 if(exhaustAcc>=1){
   exhaustAcc-=1;
   const px=vs.x+rx*0.62-fx*1.85,pz=vs.z+rz*0.62-fz*1.85;
   fxParticles.spawn(px,vs.y+car.bodyRestY+0.52+vs.sus,pz,-fx*(1.4+Math.abs(vs.v)*0.12)+rnd(-.22,.22),rnd(0.35,0.95),-fz*(1.4+Math.abs(vs.v)*0.12)+rnd(-.22,.22),0.72,0.70,0.67,rnd(0.42,0.78),0.36,1.2,-0.55,1.7,0.34);
 }
 fxParticles.update(dt);

 // Reactive vegetation: bend nearby grass/bushes/flowers away from the jeep and spring back
 const ci=Math.floor(vs.x/12),cj=Math.floor(vs.z/12);
 const touchedMeshes=new Set();
 for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){
   const arr=bendCells.get((ci+a)+','+(cj+b));if(!arr)continue;
   for(let j=0;j<arr.length;j++){
     const it=arr[j];if(it.crushed)continue;
     const dx=it.x-vs.x,dz=it.z-vs.z,rad=2.25+it.s*0.45;
     const d2=dx*dx+dz*dz;
     if(d2<rad*rad){
       const d=Math.sqrt(d2)||0.001,push=(1-d/rad)*0.88;
       if(d<1.38&&absSpd>3.2){
         // Driven directly over at speed: permanently crush flat under tires!
         it.crushed=true;it.active=false;
         _bEuler.set((dz/d)*1.18,it.rotY,-(dx/d)*1.18,'YXZ');
         dm.position.set(it.x,it.h+0.02,it.z);dm.scale.set(it.s,it.s*0.24,it.s);dm.rotation.copy(_bEuler);dm.updateMatrix();
         for(let m=0;m<it.ms.length;m++){it.ms[m].setMatrixAt(it.idx,dm.matrix);touchedMeshes.add(it.ms[m])}
       }else{
         it.rx+=(dz/d)*push*6.0*dt;
         it.rz-=(dx/d)*push*6.0*dt;
         if(!it.active){it.active=true;activeBent.push(it)}
       }
     }
   }
 }
 for(let i=activeBent.length-1;i>=0;i--){
   const it=activeBent[i];
   it.rvx+=(-36*it.rx-5.2*it.rvx)*dt;
   it.rvz+=(-36*it.rz-5.2*it.rvz)*dt;
   it.rx=clamp(it.rx+it.rvx*dt,-0.95,0.95);
   it.rz=clamp(it.rz+it.rvz*dt,-0.95,0.95);
   _bEuler.set(it.rx,it.rotY,it.rz,'YXZ');
   dm.position.set(it.x,it.h,it.z);dm.scale.set(it.s,it.sH||it.s,it.s);dm.rotation.copy(_bEuler);dm.updateMatrix();
   for(let m=0;m<it.ms.length;m++){it.ms[m].setMatrixAt(it.idx,dm.matrix);touchedMeshes.add(it.ms[m])}
   if(Math.abs(it.rx)<0.008&&Math.abs(it.rz)<0.008&&Math.abs(it.rvx)<0.02&&Math.abs(it.rvz)<0.02){
     it.rx=it.rz=it.rvx=it.rvz=0;it.active=false;activeBent.splice(i,1);
   }
 }
 touchedMeshes.forEach(m=>{m.instanceMatrix.needsUpdate=true});

 // Flutter prayer flags in the mountain wind
 const tSec=now*0.0038;
 for(let i=0;i<prayerFlags.length;i++){
   const pf=prayerFlags[i];
   pf.m.rotation.x=Math.sin(tSec+pf.ph)*0.22+Math.sin(tSec*2.1+pf.ph*1.7)*0.08;
 }

 // Live 3D Lobby orbit camera OR dynamic chase camera with multi-point terrain clearance
 if(inLobby){
   if(!lobbyDrag)lobbyTargetAngle+=dt*0.22;
   lobbyAngle+=(lobbyTargetAngle-lobbyAngle)*(1-Math.exp(-dt*7));
   const orbitR=8.4;
   const cx=vs.x+Math.sin(lobbyAngle)*Math.cos(lobbyPitch)*orbitR;
   const cz=vs.z+Math.cos(lobbyAngle)*Math.cos(lobbyPitch)*orbitR;
   const cy=Math.max(vs.y+1.8+Math.sin(lobbyPitch)*orbitR,activeHAt(cx,cz)+1.9);
   _want.set(cx,cy,cz);
   camPos.lerp(_want,1-Math.exp(-dt*5.5));
   cam.position.copy(camPos);
   cam.lookAt(vs.x,vs.y+1.32,vs.z);
   if(Math.abs(cam.fov-50)>0.1){cam.fov+=(50-cam.fov)*(1-Math.exp(-dt*4));cam.updateProjectionMatrix()}
 }else{
   const wantFov=55+Math.min(7.5,Math.abs(vs.v)*0.22);
   camFov+=(wantFov-camFov)*(1-Math.exp(-dt*6));
   if(Math.abs(cam.fov-camFov)>0.05){cam.fov=camFov;cam.updateProjectionMatrix()}
   const pullback=9.8+Math.min(2.2,Math.abs(vs.v)*0.065)+(vs.airborne?1.0:0);
   _want.set(vs.x-fx*pullback,vs.y+4.65+vs.sus*0.32+(vs.airborne?0.55:0),vs.z-fz*pullback);
   // Multi-point ray clearance keeps camera from EVER clipping through hills/crests
   const midG1=activeHAt(mix(vs.x,_want.x,0.4),mix(vs.z,_want.z,0.4))+2.0;
   const midG2=activeHAt(mix(vs.x,_want.x,0.75),mix(vs.z,_want.z,0.75))+2.2;
   _want.y=Math.max(_want.y,activeHAt(_want.x,_want.z)+2.45,midG1,midG2);
   camPos.lerp(_want,1-Math.exp(-dt*5.8));
   camPos.y=Math.max(camPos.y,activeHAt(camPos.x,camPos.z)+1.85);
   camShake*=Math.exp(-dt*7.5);
   const shX=(Math.random()-.5)*camShake*0.85,shY=(Math.random()-.5)*camShake*0.7;
   cam.position.set(camPos.x+shX,camPos.y+shY,camPos.z);
   cam.lookAt(vs.x+fx*5.2,vs.y+1.55+vs.sus*0.45,vs.z+fz*5.2);
 }

 // 5:30 PM low golden evening sun & rim glint hugging the sunlit side of the jeep
 sun.position.set(vs.x+sunVec.x,vs.y+sunVec.y+4,vs.z+sunVec.z);sun.target.position.set(vs.x,vs.y,vs.z);
 carGlint.position.set(vs.x+sunDir.x*6.2,vs.y+3.3,vs.z+sunDir.z*6.2);
 // Update ONLY the active map's weather, water, fog & LOD streaming (huge performance win!)
 const isForestNow=activeMapId==='forest';
 const nearestRiverDist=isForestNow
   ?forestMap.riverDistAt(vs.x,vs.z)
   :Math.min(Math.abs(vs.z-riverZ(vs.x)),Math.abs(vs.x-streamX(vs.z)),...lakes.map(([a,b,r])=>Math.max(0,Math.hypot(vs.x-a,vs.z-b)-r)));
 if(!isForestNow){
   if(Math.hypot(vs.x-fx0,vs.z-60)<FOG_FAR+18){
     const q2=fall.attributes.position;for(let i=0;i<q2.count;i++){const h=q2.getY(i)-dt*1.2;q2.setY(i,h<0?1:h)}q2.needsUpdate=true;drops.scale.y=cliff.position.y+6;
   }
   reactiveWater.update(tSecNow,vs.x,vs.z,fx,fz,vs.v,isWet,curDepth,vs.st);
   atmosphere.update(tSecNow,vs.x,vs.y,vs.z);
 }
 const curPhysQ=activePhysQuery();
 const curSurf=curPhysQ.surfaceAt(vs.x,vs.z,vs.y);
 const curWaterfallDist=isForestNow?Math.hypot(vs.x+10,vs.z+42):Math.hypot(vs.x-fx0,vs.z-60);
 audio.update(dt,{
   engineOn:true,
   inLobby:inLobby||!run,
   surf:curSurf,
   speed:vs.v,throttle:vs.throttle,braking:vs.braking,reversing:vs.reversing,
   slip:vs.slip,inWater:isWet,waterDepth:curDepth,
   onRoad:curPhysQ.onRoadAt(vs.x,vs.z),inSnow:!isForestNow&&vs.y>20,
   inMud:curSurf==='mud',inForest:isForestNow,
   altitude:vs.y,riverDist:nearestRiverDist,waterfallDist:curWaterfallDist,
   rainLevel:isForestNow?0.52:0,
 });
 // Dynamic elevation- & river-proximity-aware atmospheric fog synced seamlessly across active map!
 const dynFog=isForestNow
   ?{r:0.361,g:0.431,b:0.322,near:forestMap.fogNear*(currentLevel.fogScale||1.0)*curVegDistScale,far:forestMap.fogFar*(currentLevel.fogScale||1.0)*curVegDistScale,mistOpacity:0.38}
   :computeAtmosphericFog({
     baseR:0.816,baseG:0.847,baseB:0.871,
     baseNear:FOG_NEAR,baseFar:FOG_FAR,
     altitude:vs.y,riverDist:nearestRiverDist,
     fogScale:currentLevel.fogScale||1.0,distScale:curVegDistScale,
   });
 const fLerp=1-Math.exp(-dt*1.8);
 scene.fog.color.r+=(dynFog.r-scene.fog.color.r)*fLerp;
 scene.fog.color.g+=(dynFog.g-scene.fog.color.g)*fLerp;
 scene.fog.color.b+=(dynFog.b-scene.fog.color.b)*fLerp;
 scene.fog.near+=(dynFog.near-scene.fog.near)*fLerp;
 scene.fog.far+=(dynFog.far-scene.fog.far)*fLerp;
 tracks.mesh.material.uniforms.uFogColor.value.copy(scene.fog.color);
 tracks.mesh.material.uniforms.uFogNear.value=scene.fog.near;
 tracks.mesh.material.uniforms.uFogFar.value=scene.fog.far;
 if(isForestNow){
   forestMap.update(dt,tSecNow,cam,vs,curVegDistScale,scene.fog.color,scene.fog.near,scene.fog.far);
 }else{
   reactiveWater.uniforms.uFogColor.value.copy(scene.fog.color);
   reactiveWater.uniforms.uFogNear.value=scene.fog.near;
   reactiveWater.uniforms.uFogFar.value=scene.fog.far;
   if(atmosphere.setMood)atmosphere.setMood(scene.fog.color.r,scene.fog.color.g,scene.fog.color.b,dynFog.mistOpacity,0.068);
 }
 // High-altitude snow OR soft misty drizzle droplets (humid forest mist stays active in Dense Forest!)
 flakes.visible=isForestNow||vs.y>18||nearestRiverDist<28;
 if(flakes.visible){
   flakes.position.set(vs.x,vs.y-4,vs.z);
   flakes.material.size=!isForestNow&&vs.y>18?0.12:0.075;
   const fallRate=!isForestNow&&vs.y>18?2.0:5.8;
   const q=flakeGeo.attributes.position;for(let i=0;i<q.count;i++){const h=q.getY(i)-dt*fallRate;q.setY(i,h<0?16:h)}q.needsUpdate=true;
 }
 updateHudLevelText();
 $('spd').textContent=Math.min(119,Math.round(Math.abs(vs.v)*3.6))+' km/h';
 if(gearEl)gearEl.textContent=vs.reversing||vs.gear<0?'R':String(vs.gear||1);
 impactFlash*=Math.exp(-dt*4.5);
 const turnRate=(vs.a-prevYaw)/Math.max(dt,0.008);prevYaw=vs.a;
 const blurParams=computeMotionBlurParams({speed:inLobby?0:vs.v,turnRate:run?turnRate:0,slip:inLobby?0:vs.slip,impact:vs.landingImpact+Math.min(1,vs.collisionImpact*0.14)});
 // Predictive road-ahead chunk streaming & real Three.js r128 Frustum + 2-tier LOD culling (Era 1 Valley only)
 if(!isForestNow){
   cam.updateMatrixWorld();
   _lodProj.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
   _lodFrustum.setFromProjectionMatrix(_lodProj);
   const predFocus=computePredictiveFocus(vs.x,vs.z,vs.vx,vs.vz,vs.a,1.65,46);
   const treeTargets=new Array(streamChunks.length);
   for(let i=0;i<streamChunks.length;i++){
     const ch=streamChunks[i];
     const inF=_lodFrustum.intersectsSphere(ch.sphere);
     const lod=classifyChunkLod({
       cx:ch.cx,cz:ch.cz,camX:cam.position.x,camZ:cam.position.z,
       focusX:predFocus.x,focusZ:predFocus.z,
       nearDist:isMobile?74:102,midDist:isMobile?146:194,
       prevLod:ch.lod,hysteresis:12,distScale:curVegDistScale,inFrustum:inF,
     });
     const dist=Math.min(Math.hypot(ch.cx-cam.position.x,ch.cz-cam.position.z),Math.hypot(ch.cx-predFocus.x,ch.cz-predFocus.z));
     treeTargets[i]={lod,dist};
   }
   stepStreamingBudget(streamChunks,treeTargets,isMobile?5:9);
   for(let i=0;i<streamChunks.length;i++){
     const ch=streamChunks[i];
     const showNear=ch.lod===LOD_NEAR;
     const showMid=ch.lod===LOD_MID;
     for(let m=0;m<ch.nearMeshes.length;m++)ch.nearMeshes[m].visible=showNear;
     ch.midMesh.visible=showMid;
   }
   for(let i=0;i<lodChunks.length;i++){
     const ch=lodChunks[i];
     const limit=ch.maxDist*curVegDistScale;
     const dx=ch.cx-cam.position.x,dz=ch.cz-cam.position.z;
     ch.mesh.visible=dx*dx+dz*dz<=limit*limit&&_lodFrustum.intersectsSphere(ch.sphere);
   }
 }
 // Adaptive GPU performance governor keeps Android FPS smooth across thermal throttling
 let doRefl=true;
 if(!isSoftwareGl){
   const gRes=stepGpuScaler(gpuScaler,rawMs);
   doRefl=gRes.renderWaterRefl;
   if(gRes.changed){
     motionBlur.setQuality(gRes.settings);
     curVegDistScale=gRes.settings.vegDistScale||1.0;
     if(Math.abs(gRes.settings.dpr-curRenderDpr)>0.02){
       curRenderDpr=gRes.settings.dpr;
       fit();
     }
   }
 }
 // Skip costly planar reflection render pass when far from water or when eco GPU tier throttles it
 if(doRefl&&(!isMobile||nearestRiverDist<85)){
   curWaterObj.renderReflection(ren,scene,cam);
 }
 drawMap(false,now);
 // Pass car.root so motion blur masks ONLY the background while keeping the jeep 100% razor sharp!
 motionBlur.render(scene,cam,blurParams,impactFlash,car.root);
 if(isSoftwareGl)afterDraw(()=>loop(performance.now()));
 else frameId=requestAnimationFrame(loop)}
if(isSoftwareGl)frameId=setTimeout(()=>loop(performance.now()),0);
else frameId=requestAnimationFrame(loop);
