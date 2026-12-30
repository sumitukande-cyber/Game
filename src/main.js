import './style.css';
import * as THREE from 'three';
import {
  clamp as nClamp,
  smoothstep as nSmooth,
  fbm2D,
  ridgedNoise2D,
  warpedFbm2D,
  computeHeightFieldAO,
} from './noise.js';
import {
  createTerrainTextures,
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
import { loadExtraVehicles, VEHICLE_CATALOG } from './vehicleLibrary.js';
import { createVehicleState, stepVehiclePhysics, rightVehicleInPlace, WHEEL_OFFSETS, buildObstacleGrid, COM_LOCAL_Y } from './vehiclePhysics.js';
import { createCockpitInterior } from './cockpitInterior.js';
import {
  createCollapseBody,
  stepCollapseBody,
  stepElementRestoreLifecycle,
  shoveCollapseBody,
  computeDamageVisualState,
} from './collapsePhysics.js';
import {
  CRASH_MODES,
  createCrashDirectorState,
  resetCrashDirector,
  stepCrashDirector,
  resolveCrashSimDt,
  applyWreckStopControl,
  computeCrashCameraPose,
  getCrashUiFlags,
  skipWreckToReveal,
} from './crashDirector.js';
import {
  selectPartForCrashZone,
  createDetachedPartBody,
  stepDetachedPartBody,
  deflectPointOutOfVehicleOBB,
  CRASH_PART_THRESHOLD,
} from './crashParts.js';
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
import { WaterFX } from './WaterFX.js';
import { createNavArrow2D } from './navArrow.js';
import {
  applyTerrainPbrEnhancement,
  createWaterfallShaderMaterial,
} from './envShaders.js';
import { createTireTrackSystem } from './tireTracks.js';
import { createMotionParticles } from './particles.js';
import {
  buildRoadsideStoneGeo,
  buildMossyBoulderGeo,
} from './treeBuilder.js';
import {
  loadEnvironmentModels,
  groundTreeTransform,
} from './modelLibrary.js';
import { createMotoGrassField } from './motoGrassSystem.js';
import { createCinematicAtmosphere } from './atmosphere.js';
import { createMotionBlurPost, computeMotionBlurParams } from './motionBlur.js';
import { createAudioEngine } from './audioEngine.js';
import {
  createGpuScalerState,
  getGpuTierSettings,
  stepGpuScaler,
  computeRenderResolution,
} from './androidGpuScaler.js';
import { initAndroidNative, isAndroidRuntime } from './androidNative.js';
import {
  LOD_NEAR,
  LOD_MID,
  computePredictiveFocus,
  groupItemsIntoChunks,
  classifyChunkLod,
  stepStreamingBudget,
} from './worldStreamer.js';
import {
  LEVELS,
  LEVEL_TIERS,
  MAPS,
  getLevelById,
  getLevelsForMap,
  getLevelDifficultyProfile,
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
import {
  createRng,
  roadSculptDelta,
  computeCuratedPlacements,
  buildLevelCourseSpec,
} from './levelCourse.js';
import { resolvePedalKind, resolvePedalInputs } from './pedalInput.js';
import { LARGE_ROCK_MIN_RADIUS } from './materialPhysics.js';
import {
  loadGarageState,
  isVehicleOwned,
  getVehicleVisuals,
  resolveVehicleSpecs,
  getNextUpgradeCost,
  purchaseVehicle,
  purchaseUpgrade,
  purchaseOrEquipVisual,
  formatCoins,
  createMissionState,
  stepMissionState,
  evaluateMissionStatus,
  awardStagePayout,
  UPGRADE_DEFS,
  VISUAL_OPTIONS,
  VEHICLE_BASE_SPECS,
  BUGGY_UNLOCK_PRICE,
  MAX_UPGRADE_LEVEL,
} from './garage.js';
import { applyVehicleVisualTuning } from './vehicleVisuals.js';

const T=THREE,$=id=>document.getElementById(id);
const loadScreenEl=$('loadScreen'),loadBarFillEl=$('loadBarFill'),loadStatusEl=$('loadStatus'),loadPctEl=$('loadPct');
document.body.dataset.state='loading';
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

const isAndroid=isAndroidRuntime();
const isMobile=isAndroid||/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent||'');
const isLowRam=(typeof navigator!=='undefined'&&navigator.deviceMemory&&navigator.deviceMemory<=3);
const isLowCpu=(typeof navigator!=='undefined'&&navigator.hardwareConcurrency&&navigator.hardwareConcurrency<=4);
const isLowEnd=isSoftwareGl||isLowRam||isLowCpu;
const baseDpr=1;
// Crisp permanent bright blue daylight horizon haze (matches cerulean skybox & cloud backdrop)
const FOG_COLOR=0xa8d8f5,FOG_NEAR=isLowEnd?66:80,FOG_FAR=isLowEnd?270:335;
const scene=new T.Scene();scene.background=new T.Color(FOG_COLOR);scene.fog=new T.Fog(FOG_COLOR,FOG_NEAR,FOG_FAR);
const cam=new T.PerspectiveCamera(62,1,.5,isLowEnd?330:400);
const ren=new T.WebGLRenderer({
  antialias:!isLowEnd&&!isMobile,
  powerPreference:'high-performance',
  preserveDrawingBuffer:false,
  stencil:false,
  depth:true,
});
ren.setPixelRatio(1);
ren.shadowMap.enabled=true;
ren.shadowMap.type=T.PCFShadowMap;
ren.shadowMap.autoUpdate=false;
ren.shadowMap.needsUpdate=true;
ren.toneMapping=T.ACESFilmicToneMapping;
ren.toneMappingExposure=1.04;
$('stage').prepend(ren.domElement);
const maxAniso=Math.min(ren.capabilities.getMaxAnisotropy(),isMobile?2:4);
const sharedWindTime={value:0};

(async function boot(){
// Procedural noise texture library + photorealistic GLB vegetation loader
setLoadProgress(22,'Loading photorealistic trees & grasses…');
const envModels=await loadEnvironmentModels(ren,sharedWindTime,{
  maxAniso,isLowEnd,
  onProgress:(p,label)=>setLoadProgress(22+p*20,label),
});
setLoadProgress(44,'Synthesizing PBR terrain textures…');
const terrainTex=createTerrainTextures(maxAniso);
const mudRoadModel=envModels.muddyRoad;
const rockTex=createRockTextures(maxAniso);
const mossyRockTex=createMossyRockTextures(maxAniso);
const foliageTex=createFoliageTextures(maxAniso);
const woodTex=createWoodTextures(maxAniso);
const roofTex=createRoofTextures(maxAniso);
// Crisp permanent daylight sun (~34 deg elevation) for clean bright blue sky & sharp ground shadows
const sunVec=new T.Vector3(-26,18.5,-14);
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
  minDpr:0.72,
  startTier:isLowEnd?0:1,
  maxTier:isMobile?1:(isLowEnd?1:2),
});
const initGpuCfg=getGpuTierSettings(gpuScaler);
let curTargetHeight=initGpuCfg.targetHeight||720;
let curVegDistScale=initGpuCfg.vegDistScale||1.0;
const motionBlur=createMotionBlurPost(ren,1280,720,{maxPixelRatio:1});
motionBlur.setQuality(initGpuCfg);
let tall=false;
let cachedGasRect=null,cachedBrkRect=null,cachedWhRect=null;
const clamp0=(n,a,b)=>Math.max(a,Math.min(b,n));
function fit(){
  tall=innerHeight>innerWidth;
  const W=tall?innerHeight:innerWidth,H=tall?innerWidth:innerHeight,s=$('stage').style;
  s.width=W+'px';s.height=H+'px';
  s.transform=tall?'translateX('+innerWidth+'px) rotate(90deg)':'none';
  const effTargetH=(!isMobile&&!isLowEnd&&gpuScaler.tier===2)?Math.max(curTargetHeight,900):curTargetHeight;
  const res=computeRenderResolution(W,H,{dpr:1,maxHeight:effTargetH,minHeight:360});
  ren.setPixelRatio(1);
  ren.setSize(res.w,res.h,false);
  motionBlur.setSize(res.w,res.h,1);
  $('wheel').style.width=Math.round(clamp0(H*.44,130,210))+'px';
  cam.aspect=W/H;cam.fov=55;cam.updateProjectionMatrix();
  cachedGasRect=cachedBrkRect=cachedWhRect=null;
}
onresize=fit;fit();

// Crisp permanent daylight lighting (bright cerulean sky fill + neutral pure-white sun + cool rim separation)
const hemiLight=new T.HemisphereLight(0x94d6ff,0x365232,1.02);
scene.add(hemiLight);
const sun=new T.DirectionalLight(0xfffdf8,1.42);sun.position.copy(sunVec);sun.castShadow=true;
Object.assign(sun.shadow.camera,{left:-28,right:28,top:28,bottom:-28,near:2,far:88});
const shSize=isLowEnd?512:(isMobile?768:1024);
sun.shadow.mapSize.set(shSize,shSize);sun.shadow.bias=-0.00035;sun.shadow.normalBias=0.025;sun.shadow.radius=1.8;scene.add(sun);
// Zero-shadow sky rim light separating sunlit trees, rock ridges & SUV silhouette from shaded slopes
const rimLight=new T.DirectionalLight(0xaad8ff,0.34);rimLight.position.set(28,16,22);scene.add(rimLight);
const carGlint=new T.PointLight(0xf4faff,0.68,17,1.5);scene.add(carGlint);

const M=c=>new T.MeshLambertMaterial({color:c});
const woodMatCache=new Map();
const woodMat=c=>{if(!woodMatCache.has(c))woodMatCache.set(c,new T.MeshStandardMaterial({color:c,map:woodTex.map,normalMap:woodTex.normalMap,normalScale:new T.Vector2(.62,.62),roughnessMap:woodTex.roughnessMap,aoMap:woodTex.aoMap,aoMapIntensity:.85,roughness:1.0,metalness:0,envMapIntensity:.28}));return woodMatCache.get(c)};
const roofMatCache=new Map();
const roofMat=c=>{if(!roofMatCache.has(c))roofMatCache.set(c,new T.MeshStandardMaterial({color:c,map:roofTex.map,normalMap:roofTex.normalMap,normalScale:new T.Vector2(.95,.95),roughnessMap:roofTex.roughnessMap,aoMap:roofTex.aoMap,aoMapIntensity:.88,roughness:1.0,metalness:.06,envMapIntensity:.34}));return roofMatCache.get(c)};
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
    hill(x,z,-110,-120,28,3100)+
    hill(x,z,120,-260,55,6000)+
    hill(x,z,-335,35,36,4200)+
    hill(x,z,40,-190,22,1800);
  // Sculpt alpine peaks with ridged noise proportional to elevation
  const peakSculpt=Math.max(0,hills-6)*(ridge-0.38)*0.42;
  const dist=Math.hypot(x,z);
  const rim=Math.max(0,dist-330)*(0.26+ridge*0.14);
  return 5+rolling*9.2+detail*2.4+hills+peakSculpt+rim;
};

const roadY=(x,z)=>{
  const dRiver=Math.abs(z-riverZ(x));
  const dStream=Math.abs(x-streamX(z));
  // Smoothly keep the west canyon shelf elevated above riverZ so R5 never plunges into a vertical wall at Waterfall Cliff
  const westFade=sm((-170-x)/55);
  const d=Math.min(dStream,dRiver+westFade*28);
  return mix(-1.9,base(x,z)*.82,sm((d-6)/50))+roadSculptDelta(x,z,'valley');
};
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
const pts=[],cells={},curves=routes.map(r=>new T.CatmullRomCurve3(r.map(p=>new T.Vector3(p[0],0,p[1]))).getSpacedPoints(420));
curves.forEach(c=>c.forEach(p=>{const q=[p.x,p.z,roadY(p.x,p.z)];pts.push(q);const k=Math.floor(p.x/24)+','+Math.floor(p.z/24);(cells[k]=cells[k]||[]).push(q)}));
function near(x,z){let best=576,y=0;const i=Math.floor(x/24),j=Math.floor(z/24);for(let a=-1;a<2;a++)for(let b=-1;b<2;b++)for(const p of cells[(i+a)+','+(j+b)]||[]){const q=(p[0]-x)**2+(p[1]-z)**2;if(q<best){best=q;y=p[2]}}return[Math.sqrt(best),y]}
function H(x,z){const[rd,y]=near(x,z);let h=base(x,z);
 h=mix(h,-3.6,sm(1-Math.abs(z-riverZ(x))/18));h=mix(h,-3.2,sm(1-Math.abs(x-streamX(z))/14));
 for(const[a,b,r]of lakes)h=mix(h,-4,sm((r-Math.hypot(x-a,z-b))/14));
 return mix(h,y,sm((18-rd)/12))}
const N=isLowEnd?148:228,S=840,G=[];for(let j=0;j<=N;j++)for(let i=0;i<=N;i++)G.push(H(i*S/N-S/2,j*S/N-S/2));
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
const cSand=new T.Color(0x7c6d5c),cMud=new T.Color(0x4f4236),cMeadow=new T.Color(0x44753a),
      cDryGrass=new T.Color(0x6d7c46),cForest=new T.Color(0x2d5832),cAlpine=new T.Color(0x52644e),
      cRock=new T.Color(0x646268),cSlate=new T.Color(0x464a56),cSnow=new T.Color(0xf4eef2),cTmp=new T.Color(),C=new T.Color();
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
const landMat=new T.MeshStandardMaterial({
  vertexColors:true,
  map:terrainTex.map,
  normalMap:terrainTex.normalMap,
  normalScale:new T.Vector2(.92,.92),
  roughnessMap:terrainTex.roughnessMap,
  aoMap:terrainTex.aoMap,
  aoMapIntensity:.86,
  roughness:1.0,
  metalness:0.0,
  envMapIntensity:.30,
});
applyTerrainPbrEnhancement(landMat,WATER,{wetHeight:1.25,breakupStrength:0.085});
const land=new T.Mesh(tg,landMat);
land.receiveShadow=true;scene.add(land);

// Photorealistic real-time flowing GLSL water surface (river currents, lake swirls, shallow caustics, cloud reflections)
const valleyFlowAt=(x,z)=>{
  const dRiv=Math.abs(z-riverZ(x));
  const dStr=Math.abs(x-streamX(z));
  let fx=0.14,fz=0.06;
  if(dRiv<24){
    const slope=(30/60)*Math.cos(x/60);
    const inv=1/Math.hypot(1,slope);
    const w=Math.max(0.2,1-dRiv/24);
    fx+=inv*0.92*w;fz+=slope*inv*0.92*w;
  }
  if(dStr<20){
    const slopeX=(25/45)*Math.cos(z/45);
    const inv=1/Math.hypot(slopeX,1);
    const w=Math.max(0.2,1-dStr/20);
    fx+=slopeX*inv*1.05*w;fz+=inv*1.05*w;
  }
  for(const[lx,lz,lr]of lakes){
    const dx=x-lx,dz=z-lz,dist=Math.hypot(dx,dz);
    if(dist<lr+6&&dist>0.5){
      const swirl=0.30*(1-dist/(lr+6));
      fx+=(-dz/dist)*swirl;fz+=(dx/dist)*swirl;
    }
  }
  return[fx,fz];
};
const reactiveWater=createReactiveWater(scene,{
  size:S,waterLevel:WATER,heightAt:hAt,flowAt:valleyFlowAt,sunDir,
  fogColor:FOG_COLOR,fogNear:FOG_NEAR,fogFar:FOG_FAR,
  reflWidth:isLowEnd?192:(isMobile?256:640),
  reflHeight:isLowEnd?108:(isMobile?144:360),
  segments:isLowEnd?52:(isMobile?64:128),
  depthRes:isLowEnd?128:256,
});
if(isMobile&&reactiveWater.uniforms&&reactiveWater.uniforms.uHasReflection){
  reactiveWater.uniforms.uHasReflection.value=0.0;
}
const waterFX=new WaterFX(scene,WATER);
const _jeepVel=new T.Vector3();
// Cinematic volumetric 5:30 PM sun shafts, drifting valley mist banks & low sun corona halo
const atmosphere=createCinematicAtmosphere(scene,{sunDir,heightAt:hAt,waterLevel:WATER});

// Uploaded muddy_road_tile.glb PBR material + authentic rutted cross-section profile
const ROAD_HALF_W=3.2;
const ROAD_COLS=(mudRoadModel&&mudRoadModel.crossProfile)||[[-1.0,0.04],[-0.5,0.12],[0.0,0.18],[0.5,0.12],[1.0,0.04]];
const roadMat=new T.MeshStandardMaterial({
  map:mudRoadModel?mudRoadModel.map:null,
  normalMap:mudRoadModel?mudRoadModel.normalMap:null,
  normalScale:new T.Vector2(1.25,1.25),
  roughnessMap:mudRoadModel?mudRoadModel.roughnessMap:null,
  alphaMap:mudRoadModel?mudRoadModel.alphaMap:null,
  roughness:1.0,
  metalness:0.0,
  envMapIntensity:0.55,
  transparent:true,
  depthWrite:false,
  alphaTest:0.03,
  side:T.DoubleSide,
  polygonOffset:true,
  polygonOffsetFactor:-3,
  polygonOffsetUnits:-3,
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
      uv.push(ci/(cols-1),dist/8.0);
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
  const m=new T.Mesh(g,roadMat);m.receiveShadow=true;m.frustumCulled=false;m.renderOrder=1;scene.add(m);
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
// Pooled 3D snapping tree branches (forked wooden limb + leafy twig cluster pushed & rolled by vehicle OBB)
const BRANCH_POOL_N=isLowRam?20:34;
const branchMainGeo=new T.CylinderGeometry(0.055,0.095,1.45,5).rotateZ(Math.PI/2);
const branchTwigGeo=new T.CylinderGeometry(0.025,0.048,0.68,5).rotateZ(0.85).translate(0.35,0.22,0.08);
const branchBarkMat=new T.MeshStandardMaterial({color:0x4b3420,roughness:0.93,metalness:0.0});
const branchLeafMat=new T.MeshLambertMaterial({color:0x2f6824,side:T.DoubleSide});
const branchTuftGeo=new T.PlaneGeometry(0.62,0.48);
const branchPool=Array.from({length:BRANCH_POOL_N},()=>{
  const g=new T.Group();
  const main=new T.Mesh(branchMainGeo,branchBarkMat);
  const twig=new T.Mesh(branchTwigGeo,branchBarkMat);
  const leafA=new T.Mesh(branchTuftGeo,branchLeafMat);
  leafA.position.set(0.55,0.34,0.08);leafA.rotation.set(0.5,0.3,0.4);
  const leafB=new T.Mesh(branchTuftGeo,branchLeafMat);
  leafB.position.set(-0.48,0.12,-0.08);leafB.rotation.set(-0.4,1.1,0.3);
  g.add(main,twig,leafA,leafB);
  g.visible=false;scene.add(g);
  return{m:g,vx:0,vy:0,vz:0,rx:0,ry:0,rz:0,life:0,active:false};
});
let branchHead=0;
function spawnSnappedBranch(x,y,z,dirX,dirZ,impact,count=2){
  const n=Math.min(count,isLowRam?2:3);
  const sideX=-dirZ,sideZ=dirX;
  for(let i=0;i<n;i++){
    const b=branchPool[branchHead];branchHead=(branchHead+1)%BRANCH_POOL_N;
    b.m.visible=true;
    b.m.position.set(x+rnd(-0.45,0.45),y+rnd(-0.25,0.55),z+rnd(-0.45,0.45));
    b.m.rotation.set(rnd(-0.8,0.8),rnd(0,6.28),rnd(-0.8,0.8));
    b.m.scale.setScalar(rnd(0.75,1.25));
    const pushSpd=clamp(impact*0.85,3.5,16.5)*rnd(0.75,1.2);
    const lat=(i%2===0?1:-1)*rnd(1.4,4.2);
    b.vx=dirX*pushSpd+sideX*lat;
    b.vy=rnd(1.8,4.6);
    b.vz=dirZ*pushSpd+sideZ*lat;
    b.rx=rnd(-7,7);b.ry=rnd(-6,6);b.rz=rnd(-7,7);
    b.life=rnd(4.5,8.0);b.active=true;
  }
}
// Active tree leaf-crown sideways deflection trackers (only ms[1] foliage shifts/sways aside; ms[0] trunk stays rock-solid!)
const activeLeafBends=[];
function pushTreeLeaves(o,dirX,dirZ,impact){
  if(!o||!o.ms||o.ms.length<2||o.idx===undefined)return;
  const spd=clamp(impact,2.0,26.0);
  if(!o._leafBend){
    o._leafBend={o,dx:0,dz:0,vx:0,vz:0,rx:0,rz:0,rvx:0,rvz:0,active:false};
  }
  const lb=o._leafBend;
  const kick=clamp(spd*0.24,0.85,4.2);
  lb.vx+=dirX*kick;
  lb.vz+=dirZ*kick;
  lb.rvx+=dirZ*kick*0.42;
  lb.rvz-=dirX*kick*0.42;
  if(!lb.active){lb.active=true;activeLeafBends.push(lb);}
}
function spawnLeafBurst(x,y,z,dirX,dirZ,impact,count=7){
  const n=Math.min(count,isLowRam?4:9);
  const sideX=-dirZ,sideZ=dirX;
  const spd=clamp(impact*0.65,2.0,12.0);
  for(let i=0;i<n;i++){
    const lat=(Math.random()-0.5)*spd*0.9;
    fxParticles.spawn(
      x+rnd(-0.7,0.7),y+rnd(-0.3,0.9),z+rnd(-0.7,0.7),
      dirX*spd*rnd(0.4,1.1)+sideX*lat,rnd(1.2,4.4),dirZ*spd*rnd(0.4,1.1)+sideZ*lat,
      rnd(0.18,0.34),rnd(0.44,0.62),rnd(0.12,0.22),
      rnd(0.28,0.58),0.95,0.4,2.8,1.8,0.88
    );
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
function restoreSingleObstacle(o){
  o.hp=1;o.broken=false;o.hitCooldown=0;o.cBody=null;o.capV=null;o.capRet=null;
  o.curX=undefined;o.curZ=undefined;o.curGroundY=undefined;
  if(o.struct)return;
  if(o.mesh){
    if(o.origLocal){
      o.mesh.position.set(o.origLocal.x,o.origLocal.y,o.origLocal.z);
      o.mesh.rotation.set(0,0,0);
    }else if(o.type==='post'){
      o.mesh.position.set(o.x,o.py,o.z);o.mesh.rotation.set(0,0,0);
      if(o.cap){o.cap.position.set(o.x,o.py+0.78,o.z);o.cap.rotation.set(0,0,0)}
    }else if(o.type==='terrace'){
      o.mesh.position.set(o.x,o.py,o.z);o.mesh.scale.y=1;o.mesh.rotation.set(0,0,0);
    }else{
      o.mesh.position.set(o.x,o.py,o.z);
      o.mesh.rotation.set(0,o.origRotY||0,0);
      if(o.origScale!==undefined)o.mesh.scale.setScalar(o.origScale);
    }
  }else if(o.ms){
    dm.position.set(o.x,o.h,o.z);
    dm.scale.set(o.sW||o.s,o.sH||o.s,o.sW||o.s);
    dm.rotation.set(o.origRx||0,o.rotY||0,o.origRz||0);
    dm.updateMatrix();
    for(let m=0;m<o.ms.length;m++){
      o.ms[m].setMatrixAt(o.idx,dm.matrix);
      o.ms[m].instanceMatrix.needsUpdate=true;
      if(o.ms[m].instanceColor&&o.origTint){
        tintC.setRGB(o.origTint[0],o.origTint[1],o.origTint[2]);
        o.ms[m].setColorAt(o.idx,tintC);
        o.ms[m].instanceColor.needsUpdate=true;
      }
    }
    if(o.midMesh){
      o.midMesh.setMatrixAt(o.idx,dm.matrix);
      o.midMesh.instanceMatrix.needsUpdate=true;
      if(o.midMesh.instanceColor&&o.origTint){
        tintC.setRGB(o.origTint[0],o.origTint[1],o.origTint[2]);
        o.midMesh.setColorAt(o.idx,tintC);
        o.midMesh.instanceColor.needsUpdate=true;
      }
    }
  }
}
function applyCollapsePose(o){
  const cb=o.cBody;
  if(!cb)return;
  const ease=cb.returnEase!==undefined?cb.returnEase:1.0;
  const fallYaw=Math.atan2(cb.nx,cb.nz);
  const ang=(cb.angle+cb.wobble)*ease;
  const slide=cb.slideDist*ease;
  const curX=o.x+cb.nx*slide;
  const curZ=o.z+cb.nz*slide;
  const g0=activeHAt(o.x,o.z);
  const gNow=activeHAt(curX,curZ);
  const dGround=gNow-g0;
  // Sync live world-space rigid collision center & terrain floor with visual pose
  o.curX=curX;
  o.curZ=curZ;
  o.curGroundY=gNow;
  if(o.mesh){
    if(o.origLocal){
      const cr=Math.cos(o.origLocal.parentRotY),sr=Math.sin(o.origLocal.parentRotY);
      const lx=(cb.nx*cr-cb.nz*sr)*slide,lz=(cb.nx*sr+cb.nz*cr)*slide;
      o.mesh.position.set(o.origLocal.x+lx,o.origLocal.y+Math.sin(ang)*0.08,o.origLocal.z+lz);
      o.mesh.rotation.set(ang*0.5,0,-ang*0.3);
    }else if(o.type==='post'){
      const pyNow=o.py+dGround+Math.sin(ang)*0.12;
      o.mesh.position.set(curX,pyNow,curZ);
      o.mesh.rotation.set(ang,fallYaw,0);
      if(o.cap&&!o.capV)o.cap.position.set(curX,pyNow+0.78,curZ);
    }else if(o.type==='terrace'){
      o.mesh.position.set(curX,o.py+dGround+Math.sin(ang)*0.14,curZ);
      o.mesh.scale.y=1;
      o.mesh.rotation.z=ang*(cb.nx>=0?1:-1);
    }else{
      const baseRy=o.origRotY||0;
      const liftY=(cb.dropY!==undefined&&cb.dropY>0)?cb.dropY*ease:Math.sin(ang)*0.14;
      o.mesh.position.set(curX,o.py+dGround+liftY,curZ);
      o.mesh.rotation.set(ang*0.92*(cb.nz>=0?1:-1),baseRy+ang*0.85,ang*0.88*(cb.nx>=0?-1:1));
    }
  }else if(o.ms){
    const sW=o.sW||o.s,sH=o.sH||o.s;
    if(o.type==='pine'||o.type==='spruce'||o.type==='broadleaf'){
      _bEuler.set(Math.cos(fallYaw)*ang,o.rotY,Math.sin(fallYaw)*ang,'YXZ');
      dm.position.set(curX,o.h+dGround,curZ);
      dm.scale.set(sW,sH,sW);
      dm.rotation.copy(_bEuler);dm.updateMatrix();
    }else{
      _bEuler.set(
        (o.origRx||0)+ang*0.85*(cb.nz>=0?1:-1),
        (o.rotY||0)+ang*0.80,
        (o.origRz||0)+ang*0.72*(cb.nx>=0?-1:1),
        'YXZ'
      );
      dm.position.set(curX,o.h+dGround+Math.sin(ang)*0.14,curZ);
      dm.scale.set(sW,sH,sW);
      dm.rotation.copy(_bEuler);dm.updateMatrix();
    }
    const tintW=cb.broken?ease:0;
    for(let m=0;m<o.ms.length;m++){
      o.ms[m].setMatrixAt(o.idx,dm.matrix);
      o.ms[m].instanceMatrix.needsUpdate=true;
      if(o.ms[m].instanceColor&&o.origTint){
        tintC.setRGB(
          mix(o.origTint[0],0.55,tintW),
          mix(o.origTint[1],0.50,tintW),
          mix(o.origTint[2],0.46,tintW)
        );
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
// Valley roadside timber marker rods removed so small roadside elements never snag or damage vehicles.
const clear=(x,z,r)=>near(x,z)[0]>r;
const terrainNormal=(x,z)=>{const hx=hAt(x+1.5,z)-hAt(x-1.5,z),hz=hAt(x,z+1.5)-hAt(x,z-1.5);return _nrm.set(-hx,3,-hz).normalize()};
function addBuildingAO(x,z,w,d){const m=new T.Mesh(contactAOGeo,contactAOMat);m.position.set(x,hAt(x,z)+0.09,z);m.quaternion.setFromUnitVectors(_up,terrainNormal(x,z));m.scale.set(w,1,d);scene.add(m)}
const lodChunks=[];
const _lodFrustum=new T.Frustum(),_lodProj=new T.Matrix4();
function scatter(n,layers,r,lo,hi,where,tintAmt=0,aoScale=0,bendable=false,castSh=false,matType='rock',opts={}){
 const{aspectSpread=0,yOffset=0,autumnChance=0,minRoadDist=0,slots=null,seed=404}=opts;
 const sRng=createRng(seed);
 const sr=(a,b)=>a+sRng()*(b-a);
 const totalN=slots?slots.length:n;
 // In Three.js r128, InstancedMesh.frustumCulled uses only the base geometry sphere at (0,0,0)
 // so world-spanning scatter batches must keep frustumCulled=false to never vanish off-origin.
 const ms=layers.map(([geo,c,depthMat])=>{ensureUV2(geo);const m=new T.InstancedMesh(geo,c.isMaterial?c:M(c),totalN);m.castShadow=castSh&&!isLowEnd;m.receiveShadow=castSh;if(depthMat)m.customDepthMaterial=depthMat;m.frustumCulled=false;scene.add(m);return m});
 const aoMesh=aoScale>0&&!isLowEnd?new T.InstancedMesh(contactAOGeo,contactAOMat,totalN):null;
 if(aoMesh){aoMesh.frustumCulled=false;scene.add(aoMesh)}
 let count=0;
 const maxTries=slots?slots.length:n*12;
 for(let i=0,t=0;i<totalN&&t<maxTries;t++){
 const sl=slots?slots[t]:null;
 const[x,z]=sl?[sl.x,sl.z]:(where?where():[sr(-350,350),sr(-350,350)]);
 const s=sl?sl.s:sr(lo,hi),h=hAt(x,z);
 if(h<-.6||h>34||!clear(x,z,minRoadDist||(6+s))||Math.hypot(x,z-124)<14)continue;
 const sW=sl?sl.sW:(aspectSpread?s*sr(1-aspectSpread,1+aspectSpread*0.85):s);
 const sH=sl?sl.sH:(aspectSpread?s*sr(1-aspectSpread*0.65,1+aspectSpread*1.15):s);
 const rotY=sl?sl.rotY:sr(0,6.283);
 dm.position.set(x,h+yOffset,z);dm.scale.set(sW,sH,sW);dm.rotation.set(0,rotY,0);dm.updateMatrix();
 const nTint=tintAmt?fbm2D(x*0.04,z*0.04,{octaves:2,seed:613})*tintAmt:0;
 const isAutumn=autumnChance>0&&(sl?sl.tintRoll:sRng())<autumnChance;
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
 if(r*sW>.55){const isTree=matType==='pine'||matType==='spruce'||matType==='broadleaf';solid.push({x,z,r:isTree?Math.min(1.8,r*sW):r*sW,type:matType,permanent:isTree,hp:1,broken:false,ms,idx:i,h:h+yOffset,s:sW,sW,sH,rotY,origTint:[tR,tG,tB]})}i++;count=i}
 ms.forEach(m=>{m.count=count;m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true});
 if(aoMesh){aoMesh.count=count;aoMesh.instanceMatrix.needsUpdate=true}}

// Spatial grid-chunked instanced scatter with real r128 bounding-sphere frustum + distance LOD!
function scatterLodChunks(positions,geo,mat,lo,hi,maxDist,tintAmt=0.14,yOffset=0,gridSize=120,seed=808){
 const sRng=createRng(seed);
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
     const s=it.s!==undefined?it.s:(lo+sRng()*(hi-lo));
     const sY=it.sY!==undefined?it.sY:s*(0.78+sRng()*0.44);
     const ry=sRng()*6.283;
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
// True chunk-based progressive 2-tier LOD streaming using real uploaded GLB trees + exact GLB impostors
function scatterStreamedTrees(n,treeAsset,r,lo,hi,where,tintAmt=0.14,aoScale=4.0,matType='pine',opts={}){
 const{aspectSpread=0.14,autumnChance=0,gridSize=48,slots=null,seed=505,tallMult=1.08,minRoadDist=4.9}=opts;
 const sRng=createRng(seed);
 const sr=(a,b)=>a+sRng()*(b-a);
 const items=[];
 const totalN=slots?slots.length:n;
 const maxTries=slots?slots.length:n*14;
 for(let i=0,t=0;i<totalN&&t<maxTries;t++){
   const sl=slots?slots[t]:null;
   const[x,z]=sl?[sl.x,sl.z]:(where?where():[sr(-345,345),sr(-345,345)]);
   const s=sl?sl.s:sr(lo,hi),h=hAt(x,z);
   if(h<-.6||h>72||!clear(x,z,minRoadDist)||Math.hypot(x,z-124)<13.5)continue;
   const sW=(sl?sl.sW:(aspectSpread?s*sr(1-aspectSpread,1+aspectSpread*0.85):s));
   const sH=(sl?sl.sH:(aspectSpread?s*sr(1-aspectSpread*0.65,1+aspectSpread*1.1):s))*tallMult;
   const rotY=sl?sl.rotY:sr(0,6.283);
   const nTint=tintAmt?fbm2D(x*0.04,z*0.04,{octaves:2,seed:613})*tintAmt:0;
   const isAutumn=autumnChance>0&&(sl?sl.tintRoll:sRng())<autumnChance;
   // Subtle natural daylight tinting preserving photorealistic GLB leaf & bark textures
   const tR=isAutumn?1.18+nTint*0.25:0.96+nTint*0.48;
   const tG=isAutumn?0.94+nTint*0.20:1.00+nTint*0.45;
   const tB=isAutumn?0.68+nTint*0.18:0.93+nTint*0.40;
   items.push({x,z,h,s:sW,sW,sH,rotY,nTint,tR,tG,tB});
   i++;
 }
 const rawChunks=groupItemsIntoChunks(items,gridSize);
 const useNear3D=true;
 const layerList=[[treeAsset.barkGeo,treeAsset.barkMat,null]];
 if(treeAsset.leafGeo&&treeAsset.leafMat)layerList.push([treeAsset.leafGeo,treeAsset.leafMat,treeAsset.depthMat]);
 rawChunks.forEach(rc=>{
   const cnt=rc.items.length;if(!cnt)return;
   const ms=layerList.map(([geo,mat,depthMat])=>{
     const m=new T.InstancedMesh(geo,mat,cnt);
     m.castShadow=false;m.receiveShadow=true;
     if(depthMat)m.customDepthMaterial=depthMat;
     m.frustumCulled=false;
     m.visible=false;
     scene.add(m);
     return m;
   });
   const midMesh=new T.InstancedMesh(treeAsset.lodGeo,treeAsset.lodMat,cnt);
   midMesh.castShadow=false;midMesh.receiveShadow=false;midMesh.frustumCulled=false;
   midMesh.visible=true;
   scene.add(midMesh);
   const aoMesh=aoScale>0&&!isLowEnd?new T.InstancedMesh(contactAOGeo,contactAOMat,cnt):null;
   if(aoMesh){aoMesh.frustumCulled=false;scene.add(aoMesh)}
   for(let i=0;i<cnt;i++){
     const it=rc.items[i];
     // Compulsory downhill-safe trunk grounding so trees never float on slopes
     const gy=groundTreeTransform(dm,it.x,it.z,hAt,treeAsset.trunkR,it.sW,it.sH,it.rotY,0.22);
     it.h=gy;
     ms.forEach((m,li)=>{
       m.setMatrixAt(i,dm.matrix);
       tintC.setRGB(li===0?0.98+it.nTint*0.22:it.tR,li===0?0.98+it.nTint*0.20:it.tG,li===0?0.96+it.nTint*0.18:it.tB);
       m.setColorAt(i,tintC);
     });
     midMesh.setMatrixAt(i,dm.matrix);
     tintC.setRGB(it.tR,it.tG,it.tB);
     midMesh.setColorAt(i,tintC);
     if(aoMesh){
       aoM.position.set(it.x,hAt(it.x,it.z)+0.06,it.z);aoM.quaternion.setFromUnitVectors(_up,terrainNormal(it.x,it.z));
       aoM.scale.set(it.sW*aoScale,1,it.sW*aoScale);aoM.updateMatrix();aoMesh.setMatrixAt(i,aoM.matrix);
     }
     if(r*it.sW>.46){
       solid.push({x:it.x,z:it.z,r:Math.min(1.85,r*it.sW),type:matType,permanent:true,hp:1,broken:false,ms,midMesh,idx:i,h:it.h,s:it.sW,sW:it.sW,sH:it.sH,rotY:it.rotY,origTint:[it.tR,it.tG,it.tB]});
     }
   }
   ms.forEach(m=>{m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true});
   midMesh.instanceMatrix.needsUpdate=true;if(midMesh.instanceColor)midMesh.instanceColor.needsUpdate=true;
   if(aoMesh)aoMesh.instanceMatrix.needsUpdate=true;
   const cy=(rc.minY+rc.maxY)*0.5+8.0;
   const rad=Math.hypot(gridSize*0.74,(rc.maxY-rc.minY)*0.5)+18.0;
   const sphere=new T.Sphere(new T.Vector3(rc.cx,cy,rc.cz),rad);
    streamChunks.push({cx:rc.cx,cz:rc.cz,sphere,nearMeshes:aoMesh?[...ms,aoMesh]:ms,shadowMeshes:!isLowEnd&&!isMobile&&useNear3D?[ms[0]]:[],midMesh,lod:LOD_MID,alwaysMid:false});
  });
}

const mossyRockMat=new T.MeshStandardMaterial({
  color:0xffffff,map:mossyRockTex.map,normalMap:mossyRockTex.normalMap,
  normalScale:new T.Vector2(1.35,1.35),roughnessMap:mossyRockTex.roughnessMap,
  aoMap:mossyRockTex.aoMap,aoMapIntensity:0.92,roughness:1.0,metalness:0.05,envMapIntensity:0.78,
});

const qScale=isLowEnd?0.56:(isMobile?0.84:1.0);
const roadsideStoneGeo=buildRoadsideStoneGeo();
const mossyBoulderGeo=buildMossyBoulderGeo();
const {trees:T_GLB,grasses:G_GLB}=envModels;

// Hyper-dense permanent photorealistic 5-species forest (multiplied across all open valley areas!)
const pineSlots=computeCuratedPlacements({
  count:Math.round(2850*qScale),seed:1409,bounds:[-345,345,-335,335],
  clusters:[
    {x:-62,z:42,r:56},{x:58,z:-22,r:58},{x:126,z:24,r:54},{x:-110,z:-36,r:56},
    {x:-56,z:192,r:54},{x:72,z:198,r:52},{x:210,z:-28,r:56},{x:-210,z:168,r:56},
    {x:-15,z:245,r:52},{x:175,z:220,r:54},{x:-245,z:-95,r:56},{x:245,z:-125,r:56},
    {x:18,z:95,r:48},{x:-18,z:-82,r:48},{x:95,z:85,r:48},{x:-95,z:92,r:48},
  ],
  clusterShare:0.24,lo:1.05,hi:1.72,aspectSpread:0.12,
});
const oakSlots=computeCuratedPlacements({
  count:Math.round(1450*qScale),seed:1523,bounds:[-338,338,-335,325],
  clusters:[
    {x:-110,z:-120,r:62},{x:115,z:-195,r:64},{x:42,z:-180,r:58},{x:-188,z:-145,r:58},
    {x:0,z:-245,r:56},{x:-255,z:-185,r:54},{x:255,z:-195,r:54},{x:-25,z:15,r:48},{x:155,z:65,r:48},
  ],
  clusterShare:0.24,lo:1.02,hi:1.68,aspectSpread:0.12,
});
const birchSlots=computeCuratedPlacements({
  count:Math.round(1450*qScale),seed:1637,bounds:[-338,338,-280,335],
  clusters:[
    {x:-145,z:172,r:54},{x:-175,z:225,r:52},{x:-72,z:155,r:48},{x:46,z:115,r:46},
    {x:165,z:125,r:52},{x:255,z:145,r:52},{x:-245,z:42,r:50},{x:24,z:185,r:48},{x:-125,z:25,r:46},
  ],
  clusterShare:0.24,lo:1.02,hi:1.65,aspectSpread:0.12,
});
const ashSlots=computeCuratedPlacements({
  count:Math.round(1350*qScale),seed:1741,bounds:[-338,338,-335,335],
  clusters:[
    {x:18,z:82,r:44},{x:-110,z:145,r:48},{x:148,z:118,r:48},{x:-180,z:15,r:48},{x:135,z:-110,r:48},
    {x:-48,z:-28,r:46},{x:72,z:-48,r:46},
  ],
  clusterShare:0.24,lo:1.05,hi:1.70,aspectSpread:0.12,
});
// Lush weeping willows gathered right along riverbanks & alpine streams
const willowRng=createRng(1799);
const wr=(a,b)=>a+willowRng()*(b-a);
scatterStreamedTrees(0,T_GLB.pine,.56,1.05,1.72,null,.14,3.8,'pine',{slots:pineSlots,aspectSpread:0.12,autumnChance:0.04,tallMult:1.12,minRoadDist:4.9,gridSize:48});
scatterStreamedTrees(0,T_GLB.oak,.62,1.02,1.68,null,.16,4.2,'broadleaf',{slots:oakSlots,aspectSpread:0.12,autumnChance:0.18,tallMult:1.06,minRoadDist:5.2,gridSize:48});
scatterStreamedTrees(0,T_GLB.birch,.38,1.02,1.65,null,.14,3.2,'broadleaf',{slots:birchSlots,aspectSpread:0.12,autumnChance:0.22,tallMult:1.12,minRoadDist:4.9,gridSize:48});
scatterStreamedTrees(0,T_GLB.ash,.54,1.05,1.70,null,.15,3.8,'broadleaf',{slots:ashSlots,aspectSpread:0.12,autumnChance:0.12,tallMult:1.10,minRoadDist:5.0,gridSize:48});
scatterStreamedTrees(Math.round(440*qScale),T_GLB.willow,.56,0.98,1.52,()=>{
  if(willowRng()<0.70){const x=wr(-320,320);return[x,riverZ(x)+(willowRng()<0.5?-1:1)*wr(9.5,24)]}
  const z=wr(-290,290);return[streamX(z)+(willowRng()<0.5?-1:1)*wr(8.5,20),z];
},.14,4.2,'broadleaf',{aspectSpread:0.10,autumnChance:0.06,tallMult:1.02,minRoadDist:5.2,gridSize:48,seed:1801});

// Ultra-dense 90%-filled towering boundary forest wall using exact uploaded GLB impostors!
{
  const bRng=createRng(8841);
  const br=(a,b)=>a+bRng()*(b-a);
  const bStep=isLowEnd?13.5:(isMobile?10.5:8.8);
  const bList=[T_GLB.pine,T_GLB.oak,T_GLB.birch,T_GLB.ash,T_GLB.willow];
  const bBuckets=bList.map(()=>[]);
  const pushB=(x,z)=>{
    if(Math.max(Math.abs(x),Math.abs(z))<298)return;
    const bh=hAt(x,z);
    if(bh<WATER+0.15)return;
    if(Math.abs(x)<344&&Math.abs(z)<344&&!clear(x,z,5.6))return;
    const edgeD=Math.max(Math.abs(x),Math.abs(z));
    const outerBoost=clamp((edgeD-310)/100,0,1);
    const sW=br(1.45,2.35)+outerBoost*0.68;
    const sH=br(1.75,2.95)+outerBoost*0.95;
    const roll=bRng();
    const pick=roll<0.40?0:(roll<0.60?1:(roll<0.76?2:(roll<0.90?3:4)));
    bBuckets[pick].push({x,z,h:bh-0.5,sW,sH,rotY:br(0,6.283),sh:br(0.86,1.12)});
  };
  for(let gx=-414;gx<=414;gx+=bStep){
    for(let gz=-414;gz<=414;gz+=bStep){
      const x=gx+(bRng()-0.5)*bStep*0.78;
      const z=gz+(bRng()-0.5)*bStep*0.78;
      if(Math.max(Math.abs(x),Math.abs(z))<298)continue;
      if(bRng()<0.92)pushB(x,z);
    }
  }
  for(let k=0;k<Math.round(420*qScale);k++){
    const ang=bRng()*Math.PI*2;
    const rad=br(292,412);
    const x=Math.cos(ang)*rad,z=Math.sin(ang)*rad;
    if(Math.abs(x)<416&&Math.abs(z)<416)pushB(x,z);
  }
  bBuckets.forEach((arr,bi)=>{
    if(!arr.length)return;
    const asset=bList[bi];
    const m=new T.InstancedMesh(asset.lodGeo,asset.lodMat,arr.length);
    m.castShadow=false;m.receiveShadow=false;m.frustumCulled=false;
    for(let i=0;i<arr.length;i++){
      const it=arr[i];
      groundTreeTransform(dm,it.x,it.z,hAt,asset.trunkR,it.sW,it.sH,it.rotY,0.38);
      m.setMatrixAt(i,dm.matrix);
      tintC.setRGB(it.sh*0.95,it.sh*1.02,it.sh*0.94);
      m.setColorAt(i,tintC);
    }
    m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true;
    scene.add(m);
  });
}

// ── Motorola G57 Power 20x strictly grounded still grass blanketing ALL off-road terrain (zero alphaTest!) ──
const stonePts=[];
const edgeRng=createRng(2107);
const er=(a,b)=>a+edgeRng()*(b-a);
const puddleMat=new T.MeshStandardMaterial({
  map:puddleMap,transparent:true,opacity:0.78,roughness:0.06,metalness:0.35,
  envMapIntensity:1.75,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,
});
const puddleGeo=new T.PlaneGeometry(1,1);puddleGeo.rotateX(-Math.PI/2);
const puddlePts=[];
curves.forEach(c=>{
  const step=isLowEnd?4:2;
  for(let i=2;i<c.length-2;i+=step){
    const p=c[i],a=c[i-1],b=c[i+1],l=Math.hypot(b.x-a.x,b.z-a.z)||1;
    const nx=-(b.z-a.z)/l,nz=(b.x-a.x)/l;
    const side=edgeRng()<0.5?-1:1;
    const lat=ROAD_HALF_W+er(-0.35,1.85);
    const sx=p.x+nx*side*lat+er(-0.5,0.5),sz=p.z+nz*side*lat+er(-0.5,0.5),sh=hAt(sx,sz);
    if(sh<WATER+0.15)continue;
    stonePts.push({x:sx,z:sz,h:sh,s:er(0.45,1.45),sY:er(0.45,1.15),rx:er(-0.25,0.25),rz:er(-0.25,0.25)});
    if(i%16===0&&Math.abs(p.z-riverZ(p.x))<68&&sh>WATER+0.25){
      const px=p.x+nx*er(-1.0,1.0),pz=p.z+nz*er(-1.0,1.0);
      puddlePts.push({x:px,z:pz,h:hAt(px,pz)+0.22,s:er(2.1,3.6),sY:1});
    }
  }
});
const valleyGrassField=createMotoGrassField(scene,{
  grassModels:G_GLB,
  bounds:[-344,344,-338,338],
  gridStep:2.65,
  chunkSize:36,
  waterLevel:WATER,
  minAboveWater:0.08,
  maxAlt:36,
  roadHalfW:ROAD_HALF_W,
  curves,
  hAt,
  roadDistAt:(x,z)=>near(x,z)[0],
  skipPoint:(x,z)=>Math.hypot(x,z-124)<7.5,
  nearDist:isLowEnd?34:(isMobile?44:54),
  midDist:isLowEnd?82:(isMobile?102:126),
  seed:1849,
  densityScale:isSoftwareGl?0.65:(isLowRam?0.78:1.0),
});
scatterLodChunks(stonePts,roadsideStoneGeo,rockMat(0x6d6a64),0.5,1.4,isLowEnd?56:(isMobile?72:102),0.16,-0.02,88,839);
scatterLodChunks(puddlePts,puddleGeo,puddleMat,2.2,3.4,isLowEnd?62:(isMobile?75:110),0.0,0.01,96,853);
const valleySmallStones=stonePts
  .filter(st=>st.s*0.58<LARGE_ROCK_MIN_RADIUS)
  .map(st=>({x:st.x,z:st.z,r:Math.max(0.24,st.s*0.52)}));
const rockSlots=computeCuratedPlacements({
  count:Math.round(420*qScale),seed:2213,bounds:[-330,330,-330,330],
  clusters:[{x:-125,z:-115,r:48},{x:165,z:-145,r:52},{x:-240,z:25,r:45},{x:215,z:95,r:42}],
  clusterShare:0.62,lo:0.42,hi:2.4,aspectSpread:0.15,
});
scatter(0,[[noisyGeometry(new T.DodecahedronGeometry(1,1),.24,1.3,701,true).translate(0,.22,0),rockMat(0x66615b)]],.9,.4,2.5,null,.16,3.1,false,true,'rock',{slots:rockSlots,yOffset:-0.12,seed:2214});
const rgSlots=computeCuratedPlacements({
  count:Math.round(280*qScale),seed:2287,bounds:[105,275,-245,-75],
  clusters:[{x:186,z:-150,r:56},{x:148,z:-215,r:44}],
  clusterShare:0.78,lo:0.5,hi:2.6,aspectSpread:0.18,
});
scatter(0,[[noisyGeometry(new T.DodecahedronGeometry(1,1),.28,1.5,733,true).translate(0,.22,0),rockMat(0x746f6a)]],.9,.5,2.7,null,.16,3.2,false,true,'rock',{slots:rgSlots,yOffset:-0.14,seed:2288});
// Wet mossy river boulders framing riverbanks & alpine streams cleanly
const riverBoulderRng=createRng(2347);
const rbr=(a,b)=>a+riverBoulderRng()*(b-a);
scatter(Math.round(330*qScale),[[mossyBoulderGeo,mossyRockMat]],.82,.38,1.48,()=>{
  if(riverBoulderRng()<0.72){const x=rbr(-335,335);return[x,riverZ(x)+rbr(-20,20)]}
  const z=rbr(-315,315);return[streamX(z)+rbr(-15,15),z];
},.14,2.9,false,true,'rock',{yOffset:-0.18,minRoadDist:4.8,seed:2349});

// Realistic Kashmir timber-and-stone alpine chalet cottages
const winLitMat=new T.MeshStandardMaterial({color:0xffe4b3,emissive:0xffb85c,emissiveIntensity:0.62,roughness:0.30,metalness:0.0});
const winFrameMat=woodMat(0x3f291a);
const darkTimberMat=woodMat(0x4b311f);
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
  solid.push({x:rx,z:rz,r:rs*0.82,type:'rock',hp:1,broken:false,mesh:rm,py:ry+rs*0.28});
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
// Photorealistic multi-sheet cascading GLSL waterfall off the western cliff into the stream
const fall=new T.BufferGeometry(),fw=[];for(let i=0;i<(isLowEnd?180:360);i++)fw.push(rnd(-3.6,3.6),rnd(0,1),rnd(-1.6,1.6));fall.setAttribute('position',new T.Float32BufferAttribute(fw,3));
const fx0=streamX(40)-11,cliffGeo=noisyGeometry(new T.DodecahedronGeometry(11,1),.22,0.16,857,true);
const cliff=add(scene,cliffGeo,mossyRockMat,fx0-9,hAt(fx0,40)+6,40);solid.push({x:fx0-9,z:40,r:11,type:'cliff',hp:1,broken:false,mesh:cliff,py:cliff.position.y});
const valleyWfMat=createWaterfallShaderMaterial({fogColor:FOG_COLOR,fogNear:FOG_NEAR,fogFar:FOG_FAR,speed:3.8});
const wfHeight=Math.max(12,cliff.position.y+6-WATER);
for(let wi=0;wi<3;wi++){
  const wSheet=new T.Mesh(new T.PlaneGeometry(5.6+wi*1.6,wfHeight),valleyWfMat);
  wSheet.position.set(fx0+1.6+wi*0.45,WATER+wfHeight*0.5,40+(wi-1)*0.95);
  wSheet.rotation.y=Math.PI/2+(wi-1)*0.11;
  scene.add(wSheet);
}
const drops=new T.Points(fall,new T.PointsMaterial({color:0xeefaff,size:.95,transparent:true,opacity:0.55,depthWrite:false}));drops.position.set(fx0+2.4,WATER,40);drops.rotation.y=Math.PI/2;scene.add(drops);

// Distant Himalayan peaks are now baked into the 5:30 PM HDRI skybox (zero triangle cost & zero fog clipping!)

const places=[['Village',0,128],['River Ford',6,30],['Blue Lake',88,-112],['East Hamlet',232,72],['Deep Jungle',-144,242],['Rock Garden',194,-124],['Snow Temple',132,-248],['Waterfall Cliff',-238,56]].map(([n,x,z])=>{
 const fr=closestRoadFrame(x,z),sx=fr.px+fr.nx*6.5,sz=fr.pz+fr.nz*6.5,y=hAt(sx,sz),g=new T.Group();
 box(g,.25,6.8,.25,woodMat(0x5b3d2a),0,3.4,0);const f=sign(n,'#a82d1c','#ffe9b0',5,1.2);f.position.set(0,6.6,0.135);const fb=new T.Mesh(f.geometry,f.material);fb.rotation.y=Math.PI;fb.position.set(0,6.6,-0.135);g.add(f,fb);
 g.position.set(sx,y,sz);g.rotation.y=fr.yaw;scene.add(g);return{n,x,z,found:false}});

// Per-level Valley dynamic course pool (sharp-turn chevron arrows + escalating stage chicane props)
const vChevCanvas=document.createElement('canvas');vChevCanvas.width=128;vChevCanvas.height=128;
{const cg=vChevCanvas.getContext('2d');cg.fillStyle='#1f1613';cg.fillRect(0,0,128,128);cg.strokeStyle='#ffd54f';cg.lineWidth=6;cg.strokeRect(4,4,120,120);cg.fillStyle='#f2b92e';cg.beginPath();cg.moveTo(32,24);cg.lineTo(96,64);cg.lineTo(32,104);cg.lineTo(52,64);cg.closePath();cg.fill();}
const vChevMat=new T.MeshStandardMaterial({map:new T.CanvasTexture(vChevCanvas),roughness:0.45,metalness:0.1,emissive:new T.Color(0x3a2804),emissiveIntensity:0.35});
const vChevPostGeo=new T.CylinderGeometry(0.06,0.08,1.5,5).translate(0,0.75,0);
const vChevBrdGeo=new T.BoxGeometry(1.15,0.78,0.08);
const valleyChevronPool=Array.from({length:30},()=>{
  const g=new T.Group(),pst=new T.Mesh(vChevPostGeo,postMat),brd=new T.Mesh(vChevBrdGeo,vChevMat);
  brd.position.set(0,1.55,0);g.add(pst,brd);g.visible=false;scene.add(g);
  return{g,brd};
});
const vDynLogGeo=new T.CylinderGeometry(0.32,0.42,2.4,7).rotateZ(Math.PI/2).translate(0,0.32,0);
const vDynCrateGeo=new T.BoxGeometry(1.15,1.05,1.15).translate(0,0.52,0);
const vDynBarrelGeo=new T.CylinderGeometry(0.42,0.42,1.05,8).translate(0,0.52,0);
const valleyDynPool=Array.from({length:26},()=>{
  const g=new T.Group();
  const mBoulder=new T.Mesh(mossyBoulderGeo,rgRockMat);mBoulder.position.y=0.28;
  const mLog=new T.Mesh(vDynLogGeo,propWoodDark);
  const mCrate=new T.Mesh(vDynCrateGeo,propWoodLight);
  const mBarrel=new T.Mesh(vDynBarrelGeo,barrelRedMat);
  g.add(mBoulder,mLog,mCrate,mBarrel);g.visible=false;scene.add(g);
  return{g,mBoulder,mLog,mCrate,mBarrel};
});
const valleyDynSolid=[];
const valleyActiveObstacles=[...solid];
function configureValleyCourse(level){
  valleyDynSolid.length=0;
  const spec=buildLevelCourseSpec(level,curves,hAt,WATER,{roadHalfW:ROAD_HALF_W});
  for(let i=0;i<valleyChevronPool.length;i++){
    const slot=valleyChevronPool[i],ch=spec.chevrons[i];
    if(!ch){slot.g.visible=false;continue;}
    slot.g.visible=true;slot.g.position.set(ch.x,ch.y,ch.z);slot.g.rotation.set(0,ch.yaw,0);
    slot.brd.scale.x=ch.dirSign<0?-1:1;
  }
  for(let i=0;i<valleyDynPool.length;i++){
    const slot=valleyDynPool[i],hz=spec.hazards[i];
    if(!hz){slot.g.visible=false;continue;}
    slot.g.visible=true;slot.g.position.set(hz.x,hz.y,hz.z);slot.g.rotation.set(0,hz.yaw,0);slot.g.scale.setScalar(hz.scale);
    slot.mBoulder.visible=hz.kind==='boulder';
    slot.mLog.visible=hz.kind==='log';
    slot.mCrate.visible=hz.kind==='crate';
    slot.mBarrel.visible=hz.kind==='barrel';
    valleyDynSolid.push({x:hz.x,z:hz.z,r:hz.r,type:hz.physType,hp:1,broken:false,mesh:slot.g,py:hz.y,origRotY:hz.yaw,origScale:hz.scale});
  }
  valleyActiveObstacles.length=0;
  for(let i=0;i<solid.length;i++)valleyActiveObstacles.push(solid[i]);
  for(let i=0;i<valleyDynSolid.length;i++)valleyActiveObstacles.push(valleyDynSolid[i]);
  physQuery.obstacleGrid=buildObstacleGrid(valleyActiveObstacles,18);
  return spec;
}

const flakeGeo=new T.BufferGeometry(),fp=[];for(let i=0;i<(isLowEnd?220:540);i++)fp.push(rnd(-25,25),rnd(0,16),rnd(-25,25));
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
const _sharedSceneSet=new Set([hemiLight,sun,rimLight,carGlint,flakes,...debrisPool.map(d=>d.m),...branchPool.map(b=>b.m)]);
scene.children.slice().forEach(obj=>{
  if(!_sharedSceneSet.has(obj))valleyGroup.add(obj);
});
scene.add(valleyGroup);

setLoadProgress(68,'Growing Dense Forest redwoods & waterfall arch…');
const forestMap=createDenseForestMap(scene,{
  isMobile,isLowRam,isSoftwareGl,maxAniso,sunDir,
  terrainTex,rockTex,mossyRockTex,puddleMap,mossyBoulderGeo,
  envModels,sharedWindTime,
  contactAOGeo,contactAOMat,
  fogNear:FOG_NEAR,fogFar:FOG_FAR,ensureUV2,
});
forestMap.physQuery.activeCollapses=activeCollapses;

setLoadProgress(80,'Assembling expedition vehicles & audio…');
const baseJeep=createRealisticJeep(scene,0xe05a1b,'12',{metalTex,tireTex,wearTex,rearMudMap,sidewallMap,ensureUV2});scene.add(sun.target);
baseJeep.setEnvironmentState(0,0.16);
const extraVehicles=await loadExtraVehicles(scene,{
  maxAniso,isLowEnd,
  onProgress:(p,label)=>setLoadProgress(80+p*10,label),
});
const garageState=loadGarageState();
const vehicles={jeep:baseJeep,...extraVehicles};
Object.entries(vehicles).forEach(([vid,v])=>{
  applyVehicleVisualTuning(v,vid,getVehicleVisuals(garageState,vid));
});
let activeVehicleId='jeep';
try{
  const savedV=localStorage.getItem('kr_vehicle');
  if(savedV&&vehicles[savedV]&&isVehicleOwned(garageState,savedV))activeVehicleId=savedV;
}catch(_){}
let activeVehicleSpecs=resolveVehicleSpecs(activeVehicleId,garageState);
let car=vehicles[activeVehicleId]||baseJeep;
Object.entries(vehicles).forEach(([vid,v])=>{v.root.visible=vid===activeVehicleId});

// Persistent Left-Hand Drive 3D Cockpit Interior mounted directly inside active `car.body`
const cockpitInterior=createCockpitInterior();
let cameraMode='chase';
try{if(localStorage.getItem('kr_cam_mode')==='interior')cameraMode='interior'}catch(_){}
function syncCockpitGlass(veh,isInterior){
  if(!veh)return;
  if(veh.glassMat){
    if(veh._origGlassOp==null)veh._origGlassOp=veh.glassMat.opacity;
    veh.glassMat.opacity=isInterior?0.10:veh._origGlassOp;
  }
  // Hide exterior GLB/jeep body children while inside the dedicated 3D cockpit so zero roofs/pillars clip the view
  if(veh.body){
    const ch=veh.body.children;
    for(let i=0;i<ch.length;i++){
      const c=ch[i];
      if(c===cockpitInterior.root||c.name==='cockpitInterior')continue;
      if(isInterior){
        if(!c.userData._savedForInt){
          c.userData._origVisInt=c.visible;
          c.userData._savedForInt=true;
        }
        c.visible=false;
      }else if(c.userData._savedForInt){
        c.visible=c.userData._origVisInt;
        c.userData._savedForInt=false;
      }
    }
  }
}
function mountCockpitOnActiveCar(){
  if(cockpitInterior.root.parent&&cockpitInterior.root.parent!==car.body){
    cockpitInterior.root.parent.remove(cockpitInterior.root);
  }
  if(car.body&&cockpitInterior.root.parent!==car.body){
    car.body.add(cockpitInterior.root);
  }
  cockpitInterior.applyVehicleCalibration(activeVehicleId);
  const showInt=cameraMode==='interior'&&!inLobby&&run&&!wrecked;
  cockpitInterior.root.visible=showInt;
  Object.values(vehicles).forEach(v=>syncCockpitGlass(v,false));
  syncCockpitGlass(car,showInt);
}
// Persistent lifetime odometer (saved in localStorage)
let baseOdometerKm=0;
try{
  const sOdo=parseFloat(localStorage.getItem('kr_odometer_km')||'0');
  if(Number.isFinite(sOdo)&&sOdo>=0)baseOdometerKm=sOdo;
}catch(_){}
let lastSavedOdoKm=baseOdometerKm;
let lastOdoSaveAt=0;
function persistOdometer(force=false){
  const curKm=baseOdometerKm+(vs?((vs.odometerM||0)/1000):0);
  if(force||curKm-lastSavedOdoKm>=0.02){
    lastSavedOdoKm=curKm;
    try{localStorage.setItem('kr_odometer_km',curKm.toFixed(3))}catch(_){}
  }
}
// Reusable pre-allocated vectors/quaternions for zero-GC 360° flip & cockpit camera
const _intEyeWorld=new THREE.Vector3();
const _intLookLocal=new THREE.Vector3();
const _intBodyQuat=new THREE.Quaternion();
const _intLeanQuat=new THREE.Quaternion();
const _intLeanEuler=new THREE.Euler(0,0,0,'YXZ');

let _headBobY=0,_headLeanPitch=0,_headLeanRoll=0,_prevSpdForG=0,_prevSteerForG=0;
let _lastRollSfxAt=0,_lastDashKmh=-1,_lastDashGear='',_lastDashRpm='',_lastDashOdo='',_lastDashTrip='';
let _wasFlippedPrompt=false;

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
  waterSurfaceAt:(px,pz)=>reactiveWater.surfaceAtWorld(px,pz),
  surfaceAt,
  onRoadAt:(px,pz)=>!clear(px,pz,4.2),
  rockyAt:rocky,
  snowAt:(px,pz,py)=>py>20,
  obstacles:valleyActiveObstacles,
  obstacleGrid:buildObstacleGrid(valleyActiveObstacles,18),
  smallStones:valleySmallStones,
  activeCollapses,
  damageMult:LEVELS[0].damageMult,
  gripScale:LEVELS[0].gripScale||1.0,
  mudDrag:LEVELS[0].mudDrag||1.0,
};
function syncVehicleSpecsToQueries(){
  activeVehicleSpecs=resolveVehicleSpecs(activeVehicleId,garageState);
  const specFields={
    maxSpeedMs:activeVehicleSpecs.maxSpeedMs,
    powerMult:activeVehicleSpecs.powerMult,
    massKg:activeVehicleSpecs.massKg,
    gripMult:activeVehicleSpecs.gripMult,
    mudDragMult:activeVehicleSpecs.mudDragMult,
    armorDamageMult:activeVehicleSpecs.armorDamageMult,
    detachThresholdMult:activeVehicleSpecs.detachThresholdMult,
    suspensionStabilityMult:activeVehicleSpecs.suspensionStabilityMult,
    stoneBumpDampMult:activeVehicleSpecs.stoneBumpDampMult,
    gearThresholds:activeVehicleSpecs.gearThresholds,
    wheelMounts:car&&car.wheelMounts?car.wheelMounts:null,
  };
  Object.assign(physQuery,specFields);
  Object.assign(forestMap.physQuery,specFields);
}
syncVehicleSpecsToQueries();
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
const navCompassEl=$('navCompass');
const navArrow=createNavArrow2D({
  wrapEl:navCompassEl,
  arrowEl:$('navArrowSvg'),
  distEl:$('navDist'),
});

let levelProgress=loadLevelProgress();
let currentLevel=LEVELS[0];
let activeMapId='valley';
let selectedMapTab='valley';
let cpIndex=0,levelTimeLeft=currentLevel.timeLimit,levelComplete=false,timeUp=false;
const cpVisited=new Set();
let missionState=createMissionState(currentLevel);
let missionRecoveredFlag=false;
let prevAirborneForMission=false;
let lastStoneBumpSfxAt=0;
let garageOpen=false;
let activeGarageTab='perf';
let garageMsgTimer=null;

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
  waterFX.waterY=isForest?forestMap.waterLevel:WATER;
  valleyGroup.visible=!isForest;
  forestMap.group.visible=isForest;
  scene.background=isForest?forestMap.skyMap:hdriSkyMap;
  if(isForest){
    hemiLight.color.setHex(0x88ccf8);
    hemiLight.groundColor.setHex(0x2f4d36);
    hemiLight.intensity=0.96;
    sun.intensity=1.34;
    sun.color.setHex(0xfffdf8);
    carGlint.color.setHex(0xf2f9ff);
  }else{
    hemiLight.color.setHex(0x8fd0ff);
    hemiLight.groundColor.setHex(0x3a5438);
    hemiLight.intensity=0.98;
    sun.intensity=1.38;
    sun.color.setHex(0xfffdf8);
    carGlint.color.setHex(0xf4faff);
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
  if(forestMap.water&&forestMap.water.uniforms&&forestMap.water.uniforms.uFogColor){
    forestMap.water.uniforms.uFogColor.value.setHex(baseFogCol);
    forestMap.water.uniforms.uFogNear.value=fn;
    forestMap.water.uniforms.uFogFar.value=ff;
  }
  tracks.mesh.material.uniforms.uFogColor.value.setHex(baseFogCol);
  tracks.mesh.material.uniforms.uFogNear.value=fn;
  tracks.mesh.material.uniforms.uFogFar.value=ff;
  const prof=getLevelDifficultyProfile(lv);
  physQuery.damageMult=prof.damageMult;
  physQuery.gripScale=prof.gripScale;
  physQuery.mudDrag=prof.mudDrag;
  forestMap.physQuery.damageMult=prof.damageMult;
  forestMap.physQuery.gripScale=prof.gripScale;
  forestMap.physQuery.mudDrag=prof.mudDrag;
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
const _want=new T.Vector3();
const _lookTarget=new T.Vector3();
const _chasePose={camX:0,camY:0,camZ:0,lookX:0,lookY:0,lookZ:0,fov:55};
const _crashPose={camX:0,camY:0,camZ:0,lookX:0,lookY:0,lookZ:0,fov:55,active:false,blend:0};
let wrecked=false,wreckTimer=0,smokeAccum=0,hitVigAmt=0,carWetness=0,carMud=0.16;
let inLobby=true,lobbyAngle=0.55,lobbyTargetAngle=0.55,lobbyPitch=0.22,lobbyDrag=null;
const prefersReducedMotion=typeof window!=='undefined'&&window.matchMedia?window.matchMedia('(prefers-reduced-motion: reduce)').matches:false;
const crashDirector=createCrashDirectorState({reducedMotion:prefersReducedMotion});
let _prevCrashMode=CRASH_MODES.NONE,_wasWreckReveal=false;
let _wasCrashCamActive=false,_prevCamCarX=0,_prevCamCarY=0,_prevCamCarZ=0,_prevCamCarValid=false;
const detachedPartsSet=new Set();
const activeDetachedParts=[];
const detachedCloneCache=new Map();
const _detachPos=new T.Vector3();
const _detachQuat=new T.Quaternion();
const _detachScale=new T.Vector3();
const _detachEuler=new T.Euler();
const _obstDeflectPos={x:0,y:0,z:0};
const _obstDeflectVel={vx:0,vy:0,vz:0};
function clearDetachedParts(){
  for(let i=0;i<activeDetachedParts.length;i++){
    activeDetachedParts[i].mesh.visible=false;
  }
  activeDetachedParts.length=0;
  detachedPartsSet.clear();
  if(car&&car.resetDamage)car.resetDamage();
}
function spawnDetachedCrashPart(zone,impactSpeed,dirX,dirZ){
  if(!car||!car.parts||!zone)return null;
  const partKey=selectPartForCrashZone(zone,detachedPartsSet,car.parts);
  if(!partKey)return null;
  const srcPart=car.parts[partKey];
  if(!srcPart)return null;
  car.root.updateMatrixWorld(true);
  srcPart.getWorldPosition(_detachPos);
  srcPart.getWorldQuaternion(_detachQuat);
  srcPart.getWorldScale(_detachScale);
  _detachEuler.setFromQuaternion(_detachQuat,'YXZ');
  srcPart.visible=false;
  detachedPartsSet.add(partKey);

  const cacheKey=activeVehicleId+':'+partKey;
  let cloneMesh=detachedCloneCache.get(cacheKey);
  if(!cloneMesh){
    cloneMesh=srcPart.clone(true);
    cloneMesh.traverse(ch=>{
      if(ch.isMesh){
        ch.castShadow=!isLowEnd;
        ch.receiveShadow=true;
      }
    });
    scene.add(cloneMesh);
    detachedCloneCache.set(cacheKey,cloneMesh);
  }
  cloneMesh.visible=true;
  cloneMesh.position.copy(_detachPos);
  cloneMesh.rotation.copy(_detachEuler);
  cloneMesh.scale.copy(_detachScale);

  const phys=createDetachedPartBody({
    key:partKey,
    zone,
    pos:{x:_detachPos.x,y:_detachPos.y,z:_detachPos.z},
    rot:{x:_detachEuler.x,y:_detachEuler.y,z:_detachEuler.z},
    vs,
    impactSpeed,
    dirX,
    dirZ,
    rand:Math.random(),
  });
  activeDetachedParts.push({key:partKey,mesh:cloneMesh,phys});
  audio.playMetalClank(clamp(impactSpeed*0.12,0.55,1.25));
  for(let s=0;s<6;s++){
    fxParticles.spawn(
      _detachPos.x+rnd(-0.22,0.22),
      _detachPos.y+rnd(-0.15,0.25),
      _detachPos.z+rnd(-0.22,0.22),
      rnd(-4.2,4.2),rnd(1.8,5.2),rnd(-4.2,4.2),
      1.0,rnd(0.55,0.85),0.22,rnd(0.18,0.38),0.45,0.24,9.5,1.0,0.92
    );
  }
  return partKey;
}
const hudEl=$('hud'),lobbyEl=$('lobby'),gasBtn=$('gas'),brkBtn=$('brk'),mapEl=$('map'),wheelEl=$('wheel'),zoneEl=$('zone'),gearEl=$('gear');
const camBtn=$('camBtn'),selfRightBarEl=$('selfRightBar'),selfRightBtn=$('selfRightBtn');
const cockpitDashEl=$('cockpitDash'),spdNeedleEl=$('spdNeedle'),rpmNeedleEl=$('rpmNeedle');
const dashKmhEl=$('dashKmh'),dashRpmEl=$('dashRpm'),dashGearValEl=$('dashGearVal');
const dashOdoEl=$('dashOdo'),dashTripEl=$('dashTrip'),lamp4x4El=$('lamp4x4'),lampBrkEl=$('lampBrk'),lampDmgEl=$('lampDmg');
// Generate crisp radial SVG dial ticks once at startup
(function buildDialTicks(){
  const ns='http://www.w3.org/2000/svg';
  const fill=(gId,count,majorEvery)=>{
    const g=$(gId);if(!g)return;
    for(let i=0;i<=count;i++){
      const deg=-128+(i/count)*256;
      const rad=(deg-90)*Math.PI/180;
      const maj=(i%majorEvery===0);
      const r1=maj?39:42.5,r2=47;
      const ln=document.createElementNS(ns,'line');
      ln.setAttribute('x1',(60+Math.cos(rad)*r1).toFixed(1));
      ln.setAttribute('y1',(60+Math.sin(rad)*r1).toFixed(1));
      ln.setAttribute('x2',(60+Math.cos(rad)*r2).toFixed(1));
      ln.setAttribute('y2',(60+Math.sin(rad)*r2).toFixed(1));
      ln.setAttribute('stroke-width',maj?'2.4':'1.3');
      g.appendChild(ln);
    }
  };
  fill('spdTicks',23,2);
  fill('rpmTicks',16,2);
})();
function syncCameraModeUI(){
  const isInt=cameraMode==='interior'&&!inLobby&&run&&!wrecked;
  if(camBtn)camBtn.classList.toggle('active',cameraMode==='interior');
  document.body.classList.toggle('cockpit-view',isInt);
  // New 3D cockpit has live built-in canvas dials & GPS screen — keep duplicate 2D SVG cluster hidden
  if(cockpitDashEl)cockpitDashEl.classList.toggle('hidden',true);
  if(typeof cockpitInterior!=='undefined'&&cockpitInterior){
    cockpitInterior.root.visible=isInt;
    if(car)syncCockpitGlass(car,isInt);
  }
  const wantNear=isInt?0.15:0.5;
  if(Math.abs(cam.near-wantNear)>0.01){cam.near=wantNear;cam.updateProjectionMatrix();}
}
function toggleCameraMode(){
  cameraMode=cameraMode==='interior'?'chase':'interior';
  try{localStorage.setItem('kr_cam_mode',cameraMode)}catch(_){}
  syncCameraModeUI();
  audio.unlock();
  audio.playSwitchClick();
}
const lobbyTierTag=$('lobbyTierTag'),lobbyStageName=$('lobbyStageName'),lobbyPlayBtn=$('lobbyPlayBtn'),lobbyLevelsBtn=$('lobbyLevelsBtn'),lobbyProgressVal=$('lobbyProgressVal');
const dmgBarEl=$('dmgBar'),hitVigEl=$('hitVig'),overEl=$('over'),overTitle=$('t'),overMsg=$('m'),goBtn=$('go'),replayBtn=$('replayBtn'),allLvBtn=$('allLvBtn'),toLobbyBtn=$('toLobbyBtn'),lvlGridEl=$('lvlGrid'),timerEl=$('timer');
const cinemaBarsEl=$('cinemaBars'),wreckBarEl=$('wreckBar'),wreckTitleEl=$('wreckTitle'),wreckMetaEl=$('wreckMeta'),wreckRestartBtn=$('wreckRestartBtn'),wreckStagesBtn=$('wreckStagesBtn');
function syncCinemaUi(){
  const flags=getCrashUiFlags(crashDirector);
  if(cinemaBarsEl)cinemaBarsEl.classList.toggle('active',flags.showLetterbox);
  if(wreckBarEl)wreckBarEl.classList.toggle('show',flags.showWreckActions);
  if(flags.showWreckActions&&!_wasWreckReveal){
    _wasWreckReveal=true;
    const cps=currentLevel?currentLevel.checkpoints:[];
    if(wreckTitleEl)wreckTitleEl.textContent='VEHICLE WRECKED';
    if(wreckMetaEl)wreckMetaEl.textContent=`Stage ${currentLevel.id} · ${Math.min(cpIndex,cps.length)}/${cps.length} Checkpoints · Peak ${crashDirector.peakSpeedKmh} km/h`;
  }else if(!flags.showWreckActions){
    _wasWreckReveal=false;
  }
}
const lobbyWalletEl=$('lobbyWallet'),overWalletEl=$('overWallet'),lobbyGarageBtn=$('lobbyGarageBtn');
const missionHudEl=$('missionHud'),missionHudNameEl=$('missionHudName'),missionHudProgEl=$('missionHudProg');
const garagePanelEl=$('garagePanel'),garageVehTitleEl=$('garageVehTitle'),garagePowerMetaEl=$('garagePowerMeta');
const garageWalletEl=$('garageWallet'),garageCloseBtn=$('garageCloseBtn'),garageLockBannerEl=$('garageLockBanner');
const garageLockTextEl=$('garageLockText'),garageUnlockBtn=$('garageUnlockBtn');
const garagePerfPaneEl=$('garagePerfPane'),garageVisPaneEl=$('garageVisPane'),garageMsgEl=$('garageMsg');
let _lastMissionName='',_lastMissionProg='',_lastMissionCls='';
function syncWalletDisplays(){
  const txt=formatCoins(garageState.wallet);
  if(lobbyWalletEl)lobbyWalletEl.textContent=txt;
  if(overWalletEl)overWalletEl.textContent=txt;
  if(garageWalletEl)garageWalletEl.textContent=txt;
}
function updateMissionHud(){
  if(!missionHudEl||!currentLevel||!currentLevel.mission)return;
  const evalRes=evaluateMissionStatus(currentLevel,missionState);
  const nameTxt=currentLevel.mission.name||'Challenge';
  const progTxt=evalRes.text||currentLevel.mission.desc||'';
  const cls=evalRes.failedEarly?'failed':evalRes.passed?'passed':'';
  if(nameTxt!==_lastMissionName){_lastMissionName=nameTxt;if(missionHudNameEl)missionHudNameEl.textContent=nameTxt}
  if(progTxt!==_lastMissionProg){_lastMissionProg=progTxt;if(missionHudProgEl)missionHudProgEl.textContent=progTxt}
  if(cls!==_lastMissionCls){
    _lastMissionCls=cls;
    missionHudEl.classList.toggle('passed',cls==='passed');
    missionHudEl.classList.toggle('failed',cls==='failed');
  }
}
function setGarageMsg(text,isErr=false){
  if(!garageMsgEl)return;
  garageMsgEl.textContent=text||'';
  garageMsgEl.classList.toggle('err',Boolean(isErr));
  if(garageMsgTimer)clearTimeout(garageMsgTimer);
  if(text)garageMsgTimer=setTimeout(()=>{if(garageMsgEl)garageMsgEl.textContent=''},3200);
}
function setGarageOpen(open){
  garageOpen=Boolean(open);
  if(garagePanelEl)garagePanelEl.classList.toggle('hidden',!garageOpen);
  if(lobbyGarageBtn)lobbyGarageBtn.classList.toggle('active',garageOpen);
  if(garageOpen){
    renderGarage();
  }else{
    setGarageMsg('');
  }
}
function renderGarage(){
  syncWalletDisplays();
  const base=VEHICLE_BASE_SPECS[activeVehicleId]||VEHICLE_BASE_SPECS.jeep;
  const owned=isVehicleOwned(garageState,activeVehicleId);
  const specs=resolveVehicleSpecs(activeVehicleId,garageState);
  if(garageVehTitleEl)garageVehTitleEl.textContent=base.label;
  if(garagePowerMetaEl)garagePowerMetaEl.textContent=`${specs.maxSpeedKmh} km/h · ${specs.driveLabel} · ${specs.powerMult.toFixed(2)}× PWR`;
  if(garageLockBannerEl)garageLockBannerEl.classList.toggle('hidden',owned);
  if(garageLockTextEl&&!owned){
    garageLockTextEl.textContent=`High-Power ${base.driveLabel} ${base.label} — ${base.baseSpeedKmh} km/h stock (up to ${base.maxSpeedKmh} km/h), ${base.powerMult.toFixed(2)}× power, lighter ${base.massKg} kg chassis.`;
  }
  if(garageUnlockBtn&&!owned){
    garageUnlockBtn.textContent=`Unlock · ${formatCoins(base.unlockPrice)}`;
    garageUnlockBtn.disabled=garageState.wallet<base.unlockPrice;
  }
  if(garagePerfPaneEl)garagePerfPaneEl.classList.toggle('hidden',activeGarageTab!=='perf');
  if(garageVisPaneEl)garageVisPaneEl.classList.toggle('hidden',activeGarageTab!=='vis');
  document.querySelectorAll('.garTab').forEach(btn=>{
    const isAct=btn.getAttribute('data-gartab')===activeGarageTab;
    btn.classList.toggle('active',isAct);
    btn.setAttribute('aria-selected',isAct?'true':'false');
  });

  if(garagePerfPaneEl){
    garagePerfPaneEl.innerHTML='';
    const uState=(garageState.upgrades&&garageState.upgrades[activeVehicleId])||{engine:0,armor:0,suspension:0,tires:0};
    for(const key of ['engine','armor','suspension','tires']){
      const def=UPGRADE_DEFS[key];
      const curLv=uState[key]||0;
      const nextCost=getNextUpgradeCost(key,curLv);
      const isMax=nextCost===null;
      const row=document.createElement('div');
      row.className='upgRow';
      let statSummary=def.shortDesc;
      if(key==='engine'){
        const nextKmh=isMax?specs.maxSpeedKmh:(activeVehicleId==='buggy'?def.speedStepsBuggy[curLv+1]:def.speedStepsStandard[curLv+1]);
        statSummary=isMax?`Top speed maxed at ${specs.maxSpeedKmh} km/h`:`${specs.maxSpeedKmh} → ${nextKmh} km/h & stronger torque`;
      }else if(key==='armor'){
        const pct=Math.round((1-def.damageMults[curLv])*100);
        statSummary=isMax?`-${pct}% rock & cliff damage`:`-${pct}% rock & cliff impact damage`;
      }else if(key==='suspension'){
        const pct=Math.round((def.stabilityMults[curLv]-1)*100);
        statSummary=`+${pct}% stability & stone-bump damping`;
      }else if(key==='tires'){
        const pct=Math.round((def.gripMults[curLv]-1)*100);
        statSummary=`+${pct}% off-road grip & mud clearance`;
      }
      const pips=Array.from({length:MAX_UPGRADE_LEVEL},(_,i)=>`<span class="upgPip${i<curLv?' on':''}"></span>`).join('');
      row.innerHTML=`<div class="upgInfo"><div class="upgTopLine"><span class="upgName">${def.label}</span><span class="upgLv">LV ${curLv}/${MAX_UPGRADE_LEVEL}</span></div><div class="upgDesc">${statSummary}</div><div class="upgBars">${pips}</div></div>`;
      const btn=document.createElement('button');
      btn.type='button';
      btn.className='upgBtn'+(isMax?' maxed':'');
      if(!owned){
        btn.textContent='Locked';
        btn.disabled=true;
      }else if(isMax){
        btn.textContent='MAX';
        btn.disabled=true;
      }else{
        btn.textContent=formatCoins(nextCost);
        btn.disabled=garageState.wallet<nextCost;
        btn.onclick=e=>{
          e.stopPropagation();
          audio.unlock();
          const res=purchaseUpgrade(garageState,activeVehicleId,key);
          if(res.ok){
            audio.playFlagChime();
            syncVehicleSpecsToQueries();
            syncLobbyVehicleUI();
            updateLobbyInfo();
            renderGarage();
            setGarageMsg(`${def.label} upgraded to LV ${res.newLevel}!`);
          }else if(res.reason==='funds'){
            setGarageMsg(`Need ${formatCoins(res.shortfall)} more — complete stage challenges!`,true);
          }
        };
      }
      row.appendChild(btn);
      garagePerfPaneEl.appendChild(row);
    }
  }

  if(garageVisPaneEl){
    garageVisPaneEl.innerHTML='';
    const slotLabels={rims:'Wheel Rims',spoiler:'Rear Spoiler',lift:'Lift Kit'};
    const equipped=(garageState.visuals&&garageState.visuals[activeVehicleId])||{rims:'stock',spoiler:'none',lift:'stock'};
    for(const slot of ['rims','spoiler','lift']){
      const row=document.createElement('div');
      row.className='visRow';
      const lbl=document.createElement('span');
      lbl.className='visLabel';
      lbl.textContent=slotLabels[slot];
      const grp=document.createElement('div');
      grp.className='visBtns';
      const ownedList=(garageState.ownedVisuals&&garageState.ownedVisuals[slot])||[];
      for(const opt of VISUAL_OPTIONS[slot]){
        const btn=document.createElement('button');
        btn.type='button';
        const isOwnedOpt=ownedList.includes(opt.id);
        const isActive=equipped[slot]===opt.id;
        btn.className='visOptBtn'+(isActive?' active':'');
        btn.textContent=isActive?opt.label:(isOwnedOpt?opt.label:`${opt.label} · ${formatCoins(opt.price)}`);
        btn.disabled=!owned||(!isOwnedOpt&&garageState.wallet<opt.price);
        btn.onclick=e=>{
          e.stopPropagation();
          audio.unlock();
          const res=purchaseOrEquipVisual(garageState,activeVehicleId,slot,opt.id);
          if(res.ok){
            audio.playSwitchClick();
            applyVehicleVisualTuning(car,activeVehicleId,getVehicleVisuals(garageState,activeVehicleId));
            syncVehicleSpecsToQueries();
            renderGarage();
            setGarageMsg(res.bought?`Installed ${opt.label}!`:`Equipped ${opt.label}.`);
          }else if(res.reason==='funds'){
            setGarageMsg(`Need ${formatCoins(res.shortfall)} more.`,true);
          }
        };
        grp.appendChild(btn);
      }
      row.appendChild(lbl);
      row.appendChild(grp);
      garageVisPaneEl.appendChild(row);
    }
  }
}
if(lobbyGarageBtn){
  lobbyGarageBtn.onclick=e=>{
    e.stopPropagation();
    audio.unlock();
    audio.playSwitchClick();
    setGarageOpen(!garageOpen);
  };
}
if(garageCloseBtn){
  garageCloseBtn.onclick=e=>{
    e.stopPropagation();
    audio.unlock();
    audio.playSwitchClick();
    setGarageOpen(false);
  };
}
if(garageUnlockBtn){
  garageUnlockBtn.onclick=e=>{
    e.stopPropagation();
    audio.unlock();
    const res=purchaseVehicle(garageState,activeVehicleId);
    if(res.ok){
      audio.playLevelCompleteFanfare(true);
      try{localStorage.setItem('kr_vehicle',activeVehicleId)}catch(_){}
      syncVehicleSpecsToQueries();
      syncLobbyVehicleUI();
      updateLobbyInfo();
      renderGarage();
      setGarageMsg(`${(VEHICLE_BASE_SPECS[activeVehicleId]||{}).label||'Vehicle'} unlocked! Ready to race.`);
    }else if(res.reason==='funds'){
      setGarageMsg(`Need ${formatCoins(res.shortfall)} more — clear clean stage missions!`,true);
    }
  };
}
document.querySelectorAll('.garTab').forEach(btn=>{
  btn.addEventListener('click',e=>{
    e.stopPropagation();
    audio.unlock();
    audio.playSwitchClick();
    activeGarageTab=btn.getAttribute('data-gartab')||'perf';
    renderGarage();
  });
});

function setRaceUiVisible(visible){
  if(hudEl)hudEl.classList.toggle('hidden',!visible);
  if(missionHudEl)missionHudEl.classList.toggle('hidden',!visible);
  if(gasBtn)gasBtn.style.display=visible?'':'none';
  if(brkBtn)brkBtn.style.display=visible?'':'none';
  if(mapEl)mapEl.style.display=visible?'':'none';
  if(wheelEl)wheelEl.style.display=visible?'':'none';
  if(zoneEl)zoneEl.style.display=visible?'':'none';
  if(!visible&&navCompassEl)navCompassEl.classList.add('hidden');
  if(!visible&&selfRightBarEl){selfRightBarEl.classList.add('hidden');_wasFlippedPrompt=false;}
  syncCameraModeUI();
}
function updateLobbyInfo(){
  const tier=LEVEL_TIERS[currentLevel.tier];
  const owned=isVehicleOwned(garageState,activeVehicleId);
  const spec=VEHICLE_BASE_SPECS[activeVehicleId]||VEHICLE_BASE_SPECS.jeep;
  if(lobbyTierTag){lobbyTierTag.textContent=tier.label;lobbyTierTag.style.background=tier.color}
  if(lobbyStageName)lobbyStageName.textContent=`Stage ${currentLevel.id} · ${currentLevel.name} · ${currentLevel.courseStyle||''}`;
  if(lobbyPlayBtn){
    lobbyPlayBtn.textContent=owned?`Play Stage ${currentLevel.id}`:`Unlock · ${formatCoins(spec.unlockPrice||BUGGY_UNLOCK_PRICE)}`;
  }
  if(lobbyProgressVal)lobbyProgressVal.textContent=`${getHighestUnlockedLevel(levelProgress)}/${LEVELS.length}`;
  syncWalletDisplays();
}
let _lastDmgPct=-1,_lastDmgCol='';
function updateDamageHud(dmg){
  const integrity=Math.max(0,1-dmg);
  if(dmgBarEl){
    const pct=Math.round(integrity*100);
    if(pct!==_lastDmgPct){_lastDmgPct=pct;dmgBarEl.style.width=pct+'%'}
    const col=integrity>0.55?'#35d07f':integrity>0.26?'#f2b92e':'#e03e2d';
    if(col!==_lastDmgCol){_lastDmgCol=col;dmgBarEl.style.background=col}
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
    const claimed=Boolean(garageState.claimedMissions&&garageState.claimedMissions[String(lv.id)]);
    const mName=lv.mission?lv.mission.name:'Stage Challenge';
    const mDesc=lv.mission?lv.mission.desc:'';
    const mLine=claimed?`✓ ${mName}`:`${mName}${mDesc?' · '+mDesc:''}`;
    btn.innerHTML=`<div class="lvlTop"><span class="lvlNum">${unlocked?lv.id:'🔒 '+lv.id}</span><span class="lvlTier" style="background:${tier.color}">${tier.label}</span></div><div class="lvlName">${lv.name}</div><div class="lvlStyle">${lv.courseStyle||''}</div><div class="lvlMission${claimed?' claimed':''}">${mLine}</div><div class="lvlFoot"><span class="lvlStars">${starTxt}</span><span class="lvlBounty">${unlocked?formatCoins(lv.bounty||0):`Beat Lv ${lv.id-1}`}</span></div>`;
    btn.onclick=e=>{
      e.stopPropagation();
      if(!isLevelUnlocked(lv.id,levelProgress))return;
      audio.unlock();
      startLevel(lv.id);
    };
    lvlGridEl.appendChild(btn);
  }
}
let _lastPosTxt='',_lastTimerTxt='',_lastTimerLow=false,_lastDistTxt='',_lastSpdTxt='',_lastGearTxt='';
function updateHudLevelText(){
  const cps=currentLevel.checkpoints;
  const pTxt=`Lv ${currentLevel.id} · ${Math.min(cpIndex,cps.length)}/${cps.length}`;
  if(pTxt!==_lastPosTxt){_lastPosTxt=pTxt;$('pos').textContent=pTxt}
  if(timerEl){
    const tTxt=formatTime(levelTimeLeft);
    if(tTxt!==_lastTimerTxt){_lastTimerTxt=tTxt;timerEl.textContent=tTxt}
    const tLow=levelTimeLeft<=15;
    if(tLow!==_lastTimerLow){_lastTimerLow=tLow;timerEl.classList.toggle('low',tLow)}
  }
  if(msg<0){
    const next=cps[cpIndex];
    const dTxt=levelComplete?'Stage Complete!':timeUp?'Time Up':next?next.label:'Finish';
    if(dTxt!==_lastDistTxt){_lastDistTxt=dTxt;$('dist').textContent=dTxt}
  }
}
let touchGas=0,touchBrk=0,keyGas=0,keyBrk=0;
function reset(){
  persistOdometer(true);
  if(vs&&vs.odometerM>0){baseOdometerKm+=vs.odometerM/1000;lastSavedOdoKm=baseOdometerKm;try{localStorage.setItem('kr_odometer_km',baseOdometerKm.toFixed(3))}catch(_){}}
  applyLevelMood(currentLevel);
  const sp=currentLevel.spawn;
  Object.assign(vs,createVehicleState(sp.x,sp.z,activeGnd(sp.x,sp.z),sp.h));
  mountCockpitOnActiveCar();
  _headBobY=_headLeanPitch=_headLeanRoll=_prevSpdForG=_prevSteerForG=0;
  _wasFlippedPrompt=false;
  if(selfRightBarEl)selfRightBarEl.classList.add('hidden');
  const fx0s=Math.sin(sp.h),fz0s=-Math.cos(sp.h);
  camPos.set(sp.x-fx0s*10.5,vs.y+5.2,sp.z-fz0s*10.5);
  _lookTarget.set(sp.x+fx0s*5.2,vs.y+1.55,sp.z+fz0s*5.2);
  camShake=0;camFov=55;cam.fov=55;cam.updateProjectionMatrix();
  tracks.clear();fxParticles.clear();waterFX.reset();navArrow.reset();wasWet=false;prevYaw=vs.a;impactFlash=0;carWetness=0;carMud=activeMapId==='forest'?0.34:0.16;
  wrecked=false;wreckTimer=0;smokeAccum=0;hitVigAmt=0;
  resetCrashDirector(crashDirector,{reducedMotion:prefersReducedMotion});
  _prevCrashMode=CRASH_MODES.NONE;
  _wasCrashCamActive=false;_prevCamCarValid=false;
  syncCinemaUi();
  cpIndex=0;cpVisited.clear();levelTimeLeft=currentLevel.timeLimit;levelComplete=false;timeUp=false;
  missionState=createMissionState(currentLevel);
  missionRecoveredFlag=false;
  prevAirborneForMission=false;
  _lastMissionName=_lastMissionProg=_lastMissionCls='';
  syncVehicleSpecsToQueries();
  applyVehicleVisualTuning(car,activeVehicleId,getVehicleVisuals(garageState,activeVehicleId));
  updateMissionHud();
  touchGas=touchBrk=keyGas=keyBrk=gas=brk=L=R=0;drag=null;fingers.clear();
  if(gasBtn)gasBtn.classList.remove('on');
  if(brkBtn)brkBtn.classList.remove('on');
  updateBeacon();
  if(hitVigEl)hitVigEl.style.opacity='0';
  clearDetachedParts();
  updateDamageHud(0);
  places.forEach(p=>p.found=false);
  // Restore every multi-part destructible cottage & temple
  for(const st of destructibleStructures)st.reset();
  // Restore every animated/damaged single obstacle & flying debris chunk back to pristine state
  for(const o of damagedObjects)restoreSingleObstacle(o);
  damagedObjects.length=0;
  activeCollapses.length=0;
  if(activeMapId==='forest')forestMap.configureLevel(currentLevel);
  else configureValleyCourse(currentLevel);
  for(const d of debrisPool){d.active=false;d.m.visible=false}
  for(const b of branchPool){b.active=false;b.m.visible=false}
  for(let i=activeLeafBends.length-1;i>=0;i--){
    const lb=activeLeafBends[i],o=lb.o;
    lb.dx=lb.dz=lb.vx=lb.vz=lb.rx=lb.rz=lb.rvx=lb.rvz=0;lb.active=false;
    if(o&&o.ms&&o.ms[1]){
      dm.position.set(o.x,o.h,o.z);dm.scale.set(o.sW||o.s,o.sH||o.s,o.sW||o.s);dm.rotation.set(0,o.rotY||0,0);dm.updateMatrix();
      o.ms[1].setMatrixAt(o.idx,dm.matrix);o.ms[1].instanceMatrix.needsUpdate=true;
    }
  }
  activeLeafBends.length=0;
  bendCells.forEach(arr=>arr.forEach(it=>{
    if(it.crushed){it.crushed=false;it.rx=it.rz=it.rvx=it.rvz=0;it.active=false;dm.position.set(it.x,it.h,it.z);dm.scale.setScalar(it.s);dm.rotation.set(0,it.rotY,0);dm.updateMatrix();for(let m=0;m<it.ms.length;m++){it.ms[m].setMatrixAt(it.idx,dm.matrix);it.ms[m].instanceMatrix.needsUpdate=true}}
  }));
  updateHudLevelText();
  drawMap(true,performance.now());
}
function recoverVehicle(){
  if(!run||wrecked||levelComplete||timeUp)return;
  if(vs.flipped){
    const ry=activeGnd(vs.x,vs.z);
    rightVehicleInPlace(vs,ry);
    missionRecoveredFlag=true;
    _wasFlippedPrompt=false;
    if(selfRightBarEl)selfRightBarEl.classList.add('hidden');
    msg=1.8;$('dist').textContent='Vehicle righted';
    audio.playSuspensionCreak(0.65);
    return;
  }
  const rp=findNearestRoadPoint(vs.x,vs.z);
  const cp=currentLevel.checkpoints[cpIndex];
  const heading=cp?Math.atan2(cp.x-rp[0],-(cp.z-rp[1])):vs.a;
  const ry=activeGnd(rp[0],rp[1]);
  vs.x=rp[0];vs.z=rp[1];vs.y=ry+0.45;vs.a=heading;
  vs.pos.x=rp[0];vs.pos.y=vs.y+COM_LOCAL_Y;vs.pos.z=rp[1];
  vs.vel.x=0;vs.vel.y=0;vs.vel.z=0;
  vs.quat.x=0;vs.quat.y=Math.sin(-heading*0.5);vs.quat.z=0;vs.quat.w=Math.cos(-heading*0.5);
  vs.angVel.x=0;vs.angVel.y=0;vs.angVel.z=0;
  vs.vx=0;vs.vz=0;vs.vy=0;vs.v=0;vs.roll=0;vs.pitch=0;vs.rollVel=0;vs.pitchVel=0;
  vs.airPitchVel=0;vs.airRollVel=0;vs.airYawVel=0;vs.flipped=false;vs.flipRestTimer=0;vs.airborne=false;
  missionRecoveredFlag=true;
  waterFX.reset();navArrow.reset();wasWet=false;
  msg=2;$('dist').textContent='Recovered to road';
  camPos.set(vs.x-Math.sin(heading)*10,vs.y+5,vs.z+Math.cos(heading)*10);
  _lookTarget.set(vs.x+Math.sin(heading)*5.2,vs.y+1.55,vs.z-Math.cos(heading)*5.2);
  _wasCrashCamActive=false;_prevCamCarValid=false;
  drawMap(true,performance.now());
}
function openLobby(){
  run=false;
  inLobby=true;
  document.body.dataset.state='lobby';
  touchGas=touchBrk=keyGas=keyBrk=gas=brk=L=R=0;drag=null;fingers.clear();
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
  syncCinemaUi();
}
function startLevel(id,opts={}){
  if(!isVehicleOwned(garageState,activeVehicleId)){
    openLobby();
    setGarageOpen(true);
    setGarageMsg(`Unlock ${(VEHICLE_BASE_SPECS[activeVehicleId]||{}).label||'this car'} (${formatCoins(BUGGY_UNLOCK_PRICE)}) or switch to Jeep/Pickup.`,true);
    return;
  }
  const targetId=(opts.forceUnlock||isLevelUnlocked(id,levelProgress))?id:getHighestUnlockedLevel(levelProgress);
  currentLevel=getLevelById(targetId);
  selectedMapTab=currentLevel.map||'valley';
  if(!opts.skipFullscreen){
    try{document.documentElement.requestFullscreen().then(()=>screen.orientation.lock('landscape')).catch(()=>{})}catch(e){}
  }
  inLobby=false;
  setGarageOpen(false);
  if(lobbyEl)lobbyEl.classList.add('hidden');
  setRaceUiVisible(true);
  cachedGasRect=cachedBrkRect=cachedWhRect=null;
  reset();
  run=true;
  document.body.dataset.state='playing';
  audio.setEngineOn(true,{playSound:true});
  overEl.style.display='none';
  if(lvlGridEl)lvlGridEl.style.display='grid';
  if(mapTabsEl)mapTabsEl.style.display='flex';
  if(replayBtn)replayBtn.style.display='none';
  if(allLvBtn)allLvBtn.style.display='none';
  msg=2.8;
  $('dist').textContent=`Lv ${currentLevel.id}: ${currentLevel.name} · ${currentLevel.courseStyle||''}`;
  updateLobbyInfo();
}
function openLevelMenu(){
  run=false;
  inLobby=false;
  setGarageOpen(false);
  document.body.dataset.state='menu';
  if(lobbyEl)lobbyEl.classList.add('hidden');
  setRaceUiVisible(false);
  syncWalletDisplays();
  touchGas=touchBrk=keyGas=keyBrk=gas=brk=L=R=0;drag=null;fingers.clear();update();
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
  resetCrashDirector(crashDirector,{reducedMotion:prefersReducedMotion});
  _prevCrashMode=CRASH_MODES.NONE;
  syncCinemaUi();
  overEl.style.display='flex';
}
const fingers=new Map(),stage=$('stage');
const urlParams=new URLSearchParams(location.search);
const reqLevel=parseInt(urlParams.get('level')||'',10);
const autoStart=urlParams.get('autostart')==='1';
if(Number.isFinite(reqLevel)&&reqLevel>=1&&reqLevel<=LEVELS.length){
  currentLevel=getLevelById(reqLevel);
  selectedMapTab=currentLevel.map||'valley';
}
reset();
renderLevelGrid();
updateLobbyInfo();
if(autoStart){
  startLevel(currentLevel.id,{forceUnlock:true,skipFullscreen:true});
}else{
  setRaceUiVisible(false);
  if(lobbyEl)lobbyEl.classList.remove('hidden');
  if(overEl)overEl.style.display='none';
}

const recBtn=$('recBtn'),lvBtn=$('lvBtn'),lobbyHudBtn=$('lobbyHudBtn');
if(recBtn)recBtn.onclick=e=>{e.stopPropagation();audio.unlock();audio.playSwitchClick();recoverVehicle()};
if(camBtn)camBtn.onclick=e=>{e.stopPropagation();toggleCameraMode()};
if(selfRightBtn)selfRightBtn.onclick=e=>{e.stopPropagation();audio.unlock();audio.playSwitchClick();recoverVehicle()};
if(lvBtn)lvBtn.onclick=e=>{e.stopPropagation();audio.unlock();audio.playSwitchClick();openLevelMenu()};
if(lobbyHudBtn)lobbyHudBtn.onclick=e=>{e.stopPropagation();audio.unlock();audio.playSwitchClick();openLobby()};
if(toLobbyBtn)toLobbyBtn.onclick=e=>{e.stopPropagation();audio.unlock();audio.playSwitchClick();openLobby()};
const androidNative=initAndroidNative({
  onPause:()=>{audio.setPaused(true)},
  onResume:()=>{last=performance.now();audio.setPaused(false)},
  getNavState:()=>({
    overlayOpen:Boolean((overEl&&overEl.style.display==='flex')||(wreckBarEl&&wreckBarEl.classList.contains('show'))),
    inRace:Boolean(run&&!inLobby),
  }),
  onCloseOverlay:()=>{if(overEl)overEl.style.display='none';if(!run)openLobby()},
  onExitRace:()=>openLobby(),
});
if(lobbyPlayBtn)lobbyPlayBtn.onclick=e=>{e.stopPropagation();audio.unlock();audio.playSwitchClick();startLevel(currentLevel.id)};
if(lobbyLevelsBtn)lobbyLevelsBtn.onclick=e=>{e.stopPropagation();audio.unlock();audio.playSwitchClick();openLevelMenu()};
if(replayBtn)replayBtn.onclick=e=>{e.stopPropagation();audio.unlock();audio.playSwitchClick();startLevel(currentLevel.id)};
if(allLvBtn)allLvBtn.onclick=e=>{e.stopPropagation();audio.unlock();audio.playSwitchClick();openLevelMenu()};
if(wreckRestartBtn)wreckRestartBtn.onclick=e=>{e.stopPropagation();audio.unlock();audio.playSwitchClick();startLevel(currentLevel.id)};
if(wreckStagesBtn)wreckStagesBtn.onclick=e=>{e.stopPropagation();audio.unlock();audio.playSwitchClick();openLevelMenu()};

// First-play ambient unlock: first tap/click/key anywhere wakes up peaceful birds, breeze & soft idle purr!
let lastCountdownSec=-1;
const unlockFirstAudio=()=>{
  audio.unlock();
  document.removeEventListener('pointerdown',unlockFirstAudio);
  document.removeEventListener('keydown',unlockFirstAudio);
};
document.addEventListener('pointerdown',unlockFirstAudio,{passive:true});
document.addEventListener('keydown',unlockFirstAudio,{passive:true});

// Live 3D lobby vehicle switcher (Classic Jeep, Expedition Pickup, Locked High-Power Buggy)
const syncLobbyVehicleUI=()=>{
  const spec=resolveVehicleSpecs(activeVehicleId,garageState);
  document.querySelectorAll('.vehBtn').forEach(b=>{
    const vid=b.getAttribute('data-veh');
    const isAct=vid===activeVehicleId;
    const locked=!isVehicleOwned(garageState,vid);
    b.classList.toggle('active',isAct);
    b.classList.toggle('locked',locked);
    if(vid==='buggy'){
      b.textContent=locked?`Buggy · 18.5k`:'Buggy';
    }
  });
  const drvEl=$('lobbyDriveVal'),kmhEl=$('lobbyKmhVal');
  if(drvEl)drvEl.textContent=spec.driveLabel;
  if(kmhEl)kmhEl.textContent=String(spec.maxSpeedKmh);
  const curHex='#'+(car.baseColorHex>>>0).toString(16).padStart(6,'0');
  document.querySelectorAll('.swatch').forEach(s=>s.classList.toggle('active',(s.getAttribute('data-color')||'').toLowerCase()===curHex));
  syncWalletDisplays();
};
const selectVehicle=(id,playSfx=true)=>{
  if(!vehicles[id]||id===activeVehicleId){syncLobbyVehicleUI();if(garageOpen)renderGarage();return;}
  clearDetachedParts();
  const prevRoot=car.root;
  prevRoot.visible=false;
  activeVehicleId=id;
  car=vehicles[id];
  car.resetDamage();
  car.root.position.copy(prevRoot.position);
  car.root.quaternion.copy(prevRoot.quaternion);
  car.root.visible=true;
  car.setEnvironmentState(carWetness,carMud);
  applyVehicleVisualTuning(car,activeVehicleId,getVehicleVisuals(garageState,activeVehicleId));
  mountCockpitOnActiveCar();
  syncVehicleSpecsToQueries();
  if(isVehicleOwned(garageState,id)){
    try{localStorage.setItem('kr_vehicle',id)}catch(_){}
  }
  if(playSfx){audio.unlock();audio.playSwitchClick();}
  syncLobbyVehicleUI();
  updateLobbyInfo();
  if(garageOpen)renderGarage();
};
document.querySelectorAll('.vehBtn').forEach(btn=>{
  btn.addEventListener('click',e=>{
    e.stopPropagation();
    const id=btn.getAttribute('data-veh');
    if(id)selectVehicle(id,true);
  });
});
syncLobbyVehicleUI();

// Live 3D lobby paint swatch customization (works on Jeep, Pickup & Buggy!)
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
function ensurePedalRects(){
  if(!cachedGasRect||cachedGasRect.width<=0)cachedGasRect=gasBtn?gasBtn.getBoundingClientRect():null;
  if(!cachedBrkRect||cachedBrkRect.width<=0)cachedBrkRect=brkBtn?brkBtn.getBoundingClientRect():null;
}
function hitPedalKind(cx,cy,pad=26){
  ensurePedalRects();
  return resolvePedalKind(cachedGasRect,cachedBrkRect,cx,cy,pad);
}
function update(){
  const res=resolvePedalInputs(fingers.values(),keyGas,keyBrk);
  touchGas=res.touchGas;touchBrk=res.touchBrk;
  drag=res.steerDrag;
  brk=res.brk;
  gas=res.gas;
  if(gasBtn)gasBtn.classList.toggle('on',!!gas);
  if(brkBtn)brkBtn.classList.toggle('on',!!brk);
}
const angle=t=>{
  if(!cachedWhRect||cachedWhRect.width<=0)cachedWhRect=wh.getBoundingClientRect();
  return Math.atan2(t.clientY-cachedWhRect.top-cachedWhRect.height/2,t.clientX-cachedWhRect.left-cachedWhRect.width/2)*180/Math.PI;
};
const down=(id,t,forcedKind=null)=>{
  if(inLobby){
    lobbyDrag={id,lastX:sx(t),lastY:sy(t)};
    audio.unlock();
    return;
  }
  if(wrecked&&getCrashUiFlags(crashDirector).allowEarlyReveal){
    if(skipWreckToReveal(crashDirector))syncCinemaUi();
    return;
  }
  if(!run||wrecked)return;
  const x=sx(t);
  let kind=forcedKind||hitPedalKind(t.clientX,t.clientY,26);
  if(kind==='none'&&x<width()*0.52)kind='steer';
  if(kind==='none')return;
  // Commit control + visual state synchronously FIRST before touching audio/fullscreen
  fingers.set(id,{kind,x,cx:t.clientX,cy:t.clientY,turn:vs.st*180,ang:kind==='steer'?angle(t):0});
  update();
  audio.unlock();
};
const move=(id,t)=>{
  if(inLobby&&lobbyDrag&&lobbyDrag.id===id){
    const cx=sx(t),cy=sy(t);
    lobbyTargetAngle-=(cx-lobbyDrag.lastX)*0.0085;
    lobbyPitch=clamp(lobbyPitch+(cy-lobbyDrag.lastY)*0.0035,0.08,0.52);
    lobbyDrag.lastX=cx;lobbyDrag.lastY=cy;
    return;
  }
  if(!run)return;
  let f=fingers.get(id);
  if(!f){
    const pk=hitPedalKind(t.clientX,t.clientY,16);
    if(pk==='none')return;
    f={kind:pk,x:sx(t),cx:t.clientX,cy:t.clientY,turn:vs.st*180,ang:0};
    fingers.set(id,f);
    update();
    return;
  }
  f.x=sx(t);f.cx=t.clientX;f.cy=t.clientY;
  if(f.kind==='steer'){
    const n=angle(t),d=((n-f.ang+540)%360)-180;f.ang=n;f.turn=clamp(f.turn+d,-180,180);
  }else if(f.kind==='gas'||f.kind==='brk'){
    const pk=hitPedalKind(t.clientX,t.clientY,24);
    if(pk==='gas'||pk==='brk')f.kind=pk;
  }
  update();
};
const up=id=>{
  if(lobbyDrag&&lobbyDrag.id===id)lobbyDrag=null;
  if(fingers.delete(id))update();
};
const ignoreTarget=t=>!t||!t.closest||t.closest('#over')||t.closest('#wreckBar')||t.closest('.hBtn')||t.closest('#hud')||t.closest('#lobbyDock')||t.closest('#lobbyBrand')||t.closest('#lobbyTopRight')||t.closest('#loadScreen');
const touchKey=t=>'t:'+t.identifier;
const onPedalTouchStart=forcedKind=>e=>{
  if(e.cancelable)e.preventDefault();
  e.stopPropagation();
  for(const t of e.changedTouches)down(touchKey(t),t,forcedKind);
};
if(gasBtn)gasBtn.addEventListener('touchstart',onPedalTouchStart('gas'),{passive:false});
if(brkBtn)brkBtn.addEventListener('touchstart',onPedalTouchStart('brk'),{passive:false});
const eachDown=fn=>e=>{
  if(ignoreTarget(e.target))return;
  if(e.cancelable)e.preventDefault();
  for(const t of e.changedTouches){
    const k=touchKey(t);
    if(!fingers.has(k))fn(k,t,null);
  }
};
const eachEnd=fn=>e=>{
  let any=false;
  for(const t of e.changedTouches){
    const k=touchKey(t);
    if(fingers.has(k)||(lobbyDrag&&lobbyDrag.id===k)){any=true;fn(k,t)}
  }
  if(any&&e.cancelable)e.preventDefault();
};
const eachMove=fn=>e=>{
  if(!inLobby&&!run)return;
  let any=false;
  for(const t of e.changedTouches){
    const k=touchKey(t);
    if(fingers.has(k)||(lobbyDrag&&lobbyDrag.id===k)||hitPedalKind(t.clientX,t.clientY,16)!=='none'){
      any=true;fn(k,t);
    }
  }
  if(any&&e.cancelable)e.preventDefault();
};
stage.addEventListener('touchstart',eachDown(down),{passive:false});
window.addEventListener('touchmove',eachMove(move),{passive:false});
for(const n of['touchend','touchcancel'])window.addEventListener(n,eachEnd(up),{passive:false});
// Unified pointer support for mouse / stylus / external controllers (non-touch pointers never duplicate TouchEvents)
const ptrKey=e=>'p:'+e.pointerId;
const onPedalPointerDown=forcedKind=>e=>{
  if(e.pointerType==='touch')return;
  if(e.cancelable)e.preventDefault();
  e.stopPropagation();
  down(ptrKey(e),e,forcedKind);
};
if(gasBtn)gasBtn.addEventListener('pointerdown',onPedalPointerDown('gas'));
if(brkBtn)brkBtn.addEventListener('pointerdown',onPedalPointerDown('brk'));
stage.addEventListener('pointerdown',e=>{
  if(e.pointerType==='touch'||ignoreTarget(e.target))return;
  down(ptrKey(e),e,null);
});
window.addEventListener('pointermove',e=>{
  if(e.pointerType==='touch')return;
  move(ptrKey(e),e);
});
for(const n of['pointerup','pointercancel']){
  window.addEventListener(n,e=>{if(e.pointerType!=='touch')up(ptrKey(e))});
}
addEventListener('blur',()=>{lobbyDrag=null;fingers.clear();touchGas=touchBrk=keyGas=keyBrk=gas=brk=L=R=0;update()});
stage.oncontextmenu=e=>e.preventDefault();
const key=on=>e=>{
  const k=e.key;
  if(k==='ArrowUp'||k==='ArrowDown'||k==='ArrowLeft'||k==='ArrowRight'||k===' ')e.preventDefault();
  if(on)audio.unlock();
  if(!run&&!inLobby)return;
  if(inLobby){if(on&&(k==='Enter'||k===' '))startLevel(currentLevel.id);return;}
  if(wrecked){
    if(on&&(k==='Enter'||k===' ')&&getCrashUiFlags(crashDirector).allowEarlyReveal){
      if(skipWreckToReveal(crashDirector))syncCinemaUi();
    }
    return;
  }
  if(k==='ArrowUp'||k==='w'||k==='W'){keyGas=on;update()}
  if(k==='ArrowDown'||k==='s'||k==='S'||k===' '){keyBrk=on;update()}
  if(k==='ArrowLeft'||k==='a'||k==='A')L=on;
  if(k==='ArrowRight'||k==='d'||k==='D')R=on;
  if(on&&(k==='h'||k==='H'))audio.playHorn();
  if(on&&(k==='c'||k==='C')&&run)toggleCameraMode();
  if(on&&(k==='r'||k==='R')&&run)recoverVehicle();
};onkeydown=key(1);onkeyup=key(0);

// Pre-compile WebGL shaders before first race frame so exploring new areas never hitches
try{ren.compile(scene,cam)}catch(_){}
// Finish loading screen transition once scene & shaders initialize
setLoadProgress(100,'Ready for the valley');
if(!autoStart)document.body.dataset.state='lobby';
setTimeout(()=>{if(loadScreenEl)loadScreenEl.classList.add('hide')},autoStart?60:320);

// Pre-allocated streaming target buffer for zero GC in 120-144 FPS loop
const _treeTargets=streamChunks.map(()=>({lod:LOD_NEAR,dist:0}));
let last=performance.now();
let lastShX=1e9,lastShZ=1e9;
let frameId=0;
let frameTick=0;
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
 frameTick++;
 const rawMs=now-last;
 const realDt=Math.min(Math.max(rawMs,1)/1000,.05);last=now;
 const simDt=(!inLobby&&run)?resolveCrashSimDt(realDt,crashDirector):realDt;
 const tSecNow=now*0.001;
 const steerTarget=run&&!wrecked?(drag!==null?drag:R-L):0;
 msg-=realDt;
 if(run&&!wrecked&&!levelComplete&&!timeUp){
   levelTimeLeft=Math.max(0,levelTimeLeft-simDt);
   const secLeft=Math.ceil(levelTimeLeft);
   if(secLeft<=10&&secLeft>0&&secLeft!==lastCountdownSec){
     lastCountdownSec=secLeft;
     audio.playCountdownTick(secLeft<=3);
   }else if(secLeft>10){
     lastCountdownSec=-1;
   }
   if(levelTimeLeft<=0){
     timeUp=true;document.body.dataset.state='gameover';vs.v=0;vs.vx=0;vs.vz=0;
     if(lvlGridEl)lvlGridEl.style.display='none';
     if(mapTabsEl)mapTabsEl.style.display='none';
     overTitle.textContent='TIME UP';
     overMsg.textContent=`Stage ${currentLevel.id} (${currentLevel.name}) · Reached ${cpIndex}/${currentLevel.checkpoints.length} checkpoints · Payout 0 CR`;
     syncWalletDisplays();
     goBtn.textContent=`Retry Level ${currentLevel.id}`;
     if(replayBtn)replayBtn.style.display='none';
     if(allLvBtn)allLvBtn.style.display='inline-block';
     overEl.style.display='flex';
   }
   stepVehiclePhysics(vs,{gas,brk,steerTarget},activePhysQuery(),simDt);
   const jumpLandedNow=prevAirborneForMission&&!vs.airborne;
   prevAirborneForMission=Boolean(vs.airborne);
   const rockHitNow=(vs.rockHitCountFrame||0)>0;
   const recNow=missionRecoveredFlag;
   missionRecoveredFlag=false;
   stepMissionState(missionState,{
     speedKmh:Math.abs(vs.v||0)*3.6,
     braking:Boolean(vs.braking),
     gas:gas>0.1,
     inMud:vs.surface==='mud',
     rockHitNow,
     jumpLandedNow,
     recoveredNow:recNow,
     carDamage:vs.carDamage||0,
     timeLeft:levelTimeLeft,
   },simDt);
   updateMissionHud();
   if((vs.stoneBumpImpact||0)>0.14&&now-lastStoneBumpSfxAt>220){
     lastStoneBumpSfxAt=now;
     camShake=Math.max(camShake,Math.min(0.10,(vs.stoneBumpImpact||0)*0.18));
     audio.playStoneClatter(clamp((vs.stoneBumpImpact||0)*0.7,0.18,0.45));
   }
   if(vs.landingImpact>0.05){
     camShake=Math.max(camShake,vs.landingImpact*0.32);
     if(vs.landingImpact>0.18)audio.playLanding(vs.landingImpact);
     if(vs.landingImpact>0.34)audio.playSuspensionCreak(clamp(vs.landingImpact*0.8,0.3,1.0));
   }
   if((vs.rolloverImpact||0)>0.28&&now-_lastRollSfxAt>210){
     _lastRollSfxAt=now;
     const rAmp=clamp(vs.rolloverImpact,0.35,1.65);
     camShake=Math.max(camShake,Math.min(0.65,rAmp*0.38));
     hitVigAmt=Math.max(hitVigAmt,clamp(rAmp*0.42,0.22,0.92));
     audio.playMetalClank(clamp(rAmp*0.85,0.4,1.3));
     for(let i=0;i<10;i++){
       fxParticles.spawn(vs.x+rnd(-.9,.9),vs.y+0.6+rnd(0,.8),vs.z+rnd(-.9,.9),rnd(-4.8,4.8),rnd(1.5,5.2),rnd(-4.8,4.8),1.0,rnd(0.55,0.88),0.22,rnd(.20,.42),0.48,0.22,11.0,1.0,0.88);
     }
   }
   if(now-lastOdoSaveAt>5000){lastOdoSaveAt=now;persistOdometer(false);}
   const showSelfRight=Boolean(run&&!wrecked&&!levelComplete&&!timeUp&&vs.flipped&&(vs.flipRestTimer||0)>0.6);
   if(showSelfRight!==_wasFlippedPrompt){
     _wasFlippedPrompt=showSelfRight;
     if(selfRightBarEl)selfRightBarEl.classList.toggle('hidden',!showSelfRight);
   }
   if(vs.collisionImpact>1.2){
     camShake=Math.max(camShake,Math.min(0.62,vs.collisionImpact*0.068));
     impactFlash=Math.max(impactFlash,clamp(vs.collisionImpact*0.095,0.16,0.92));
     hitVigAmt=Math.max(hitVigAmt,clamp(vs.collisionImpact*0.08,0.28,0.95));
     for(let i=0;i<10;i++){
       fxParticles.spawn(vs.collisionX+rnd(-.3,.3),vs.y+0.8+rnd(-.2,.4),vs.collisionZ+rnd(-.3,.3),rnd(-5.2,5.2),rnd(1.8,6.2),rnd(-5.2,5.2),1.0,0.74,0.28,rnd(.22,.48),0.45,0.2,10.5,1.2,0.92);
     }
   }
   // Per-element authentic crash SFX & physical response (leaves push aside, branches snap & fly, trunks stay hard!)
   if(vs.hitEvents&&vs.hitEvents.length){
     const ev0=vs.hitEvents[0];
     const hitT=ev0.type||(ev0.obstacle?ev0.obstacle.type:'');
     const sfxAmp=clamp(ev0.impact*0.14,0.28,1.35);
     if(hitT==='barrel')audio.playMetalClank(clamp(ev0.impact*0.09,0.24,0.9));
     else if(hitT==='cairn')audio.playStoneClatter(sfxAmp);
     else if(hitT==='foliage'||hitT==='treeLeaf')audio.playBrushRustle(clamp(ev0.impact*0.09,0.25,0.85));
     else if(hitT==='treeBranch'){audio.playWoodBreak(clamp(ev0.impact*0.09,0.24,0.72));audio.playBrushRustle(0.45);}
     else if(hitT==='pine'||hitT==='spruce'||hitT==='broadleaf')audio.playTreeCrash(sfxAmp);
     else if(hitT==='fence'||hitT==='crate'||hitT==='post'||hitT==='hut')audio.playWoodBreak(clamp(ev0.impact*0.10,0.22,0.88));
     else audio.playCrash(sfxAmp);

     for(let i=0;i<vs.hitEvents.length;i++){
       const ev=vs.hitEvents[i];
       if(ev.leafPush){
         pushTreeLeaves(ev.obstacle,ev.dirX,ev.dirZ,ev.impact);
         spawnLeafBurst(ev.hitX,ev.hitY||vs.y+1.1,ev.hitZ,ev.dirX,ev.dirZ,ev.impact,ev.debrisCount);
         continue;
       }
       if(ev.branchSnap){
         pushTreeLeaves(ev.obstacle,ev.dirX,ev.dirZ,ev.impact*1.15);
         spawnSnappedBranch(ev.hitX,ev.hitY||vs.y+1.4,ev.hitZ,ev.dirX,ev.dirZ,ev.impact,2);
         spawnLeafBurst(ev.hitX,ev.hitY||vs.y+1.4,ev.hitZ,ev.dirX,ev.dirZ,ev.impact,6);
         spawnDebris(ev.hitX,ev.hitY||vs.y+1.2,ev.hitZ,ev.dirX,ev.dirZ,ev.debrisColor,3,ev.impact);
         continue;
       }
       const isPerm=!!(ev.permanent||(ev.obstacle&&ev.obstacle.permanent));
       if(ev.shove&&ev.obstacle&&ev.obstacle.cBody){
         shoveCollapseBody(ev.obstacle.cBody,ev.dirX,ev.dirZ,ev.impact);
       }else if(!isPerm){
         if(damagedObjects.indexOf(ev.obstacle)===-1)damagedObjects.push(ev.obstacle);
         startObstacleCollapse(ev.obstacle,ev.dirX,ev.dirZ,ev.impact,ev.broken);
       }
       spawnDebris(ev.hitX,vs.y+0.7,ev.hitZ,ev.dirX,ev.dirZ,ev.debrisColor,isPerm?Math.min(4,ev.debrisCount):ev.debrisCount,ev.impact);
       spawnGroundDust(ev.hitX,vs.y+0.7,ev.hitZ,ev.debrisColor,isPerm?5:(ev.broken?10:6),ev.obstacle.type==='hut'?4.2:2.2);
     }
   }else if(vs.collisionImpact>1.2){
     audio.playCrash(clamp(vs.collisionImpact*0.14,0.28,1.4));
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
       document.body.dataset.state='gameover';
       touchGas=touchBrk=keyGas=keyBrk=gas=brk=L=R=0;drag=null;fingers.clear();update();
       const wasForestLocked=!isMapUnlocked('forest',levelProgress);
       const timeUsed=Math.max(1,currentLevel.timeLimit-levelTimeLeft);
       const stars=computeStars(currentLevel,levelTimeLeft,vs.carDamage||0);
       const payout=awardStagePayout(garageState,currentLevel,missionState,true);
       levelProgress=saveLevelProgress(currentLevel.id,stars,timeUsed);
       const unlockedForestNow=wasForestLocked&&isMapUnlocked('forest',levelProgress);
       audio.playLevelCompleteFanfare(unlockedForestNow);
       if(unlockedForestNow)selectedMapTab='forest';
       renderLevelGrid();
       updateLobbyInfo();
       syncWalletDisplays();
       const mTag=payout.mode==='clean-first'
         ?`Challenge Cleared! +${formatCoins(payout.earned)}`
         :payout.mode==='replay'
           ?`Replay Cleared · +${formatCoins(payout.earned)} (10%)`
           :`Challenge Missed · +${formatCoins(payout.earned)} stipend`;
       if(lvlGridEl)lvlGridEl.style.display='none';
       if(mapTabsEl)mapTabsEl.style.display='none';
       if(unlockedForestNow){
         overTitle.textContent='NEW MAP UNLOCKED: DENSE FOREST!';
         overMsg.textContent=`Level 10 Cleared in ${formatTime(timeUsed)} · ${'★'.repeat(stars)}${'☆'.repeat(3-stars)} · ${mTag} · Dense Forest (11–20) open!`;
         goBtn.textContent='Enter Dense Forest (Lv 11)';
       }else{
         overTitle.textContent=currentLevel.id===LEVELS.length?'CHAMPIONSHIP COMPLETE!':`LEVEL ${currentLevel.id} COMPLETE!`;
         overMsg.textContent=`${currentLevel.name} · ${'★'.repeat(stars)}${'☆'.repeat(3-stars)} · ${formatTime(timeUsed)} · Integrity ${Math.round(Math.max(0,1-(vs.carDamage||0))*100)}% · ${mTag}`;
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
   // Decelerate and come to a complete halt at the crash spot within <= 10.0 seconds even on steep slopes
   const wreckStopped=applyWreckStopControl(vs,crashDirector.totalWreckElapsed,realDt);
   if(!wreckStopped||vs.airborne){
     stepVehiclePhysics(vs,{gas:0,brk:1,steerTarget:0},activePhysQuery(),simDt);
     applyWreckStopControl(vs,crashDirector.totalWreckElapsed,realDt);
   }
 }
 let detachedThisFrame=0;
 if(!inLobby&&run&&!levelComplete&&!timeUp&&vs.crashEvents&&vs.crashEvents.length){
   for(let i=0;i<vs.crashEvents.length;i++){
     const ce=vs.crashEvents[i];
     if(ce.impact>=CRASH_PART_THRESHOLD||(vs.carDamage||0)>=0.999){
       if(spawnDetachedCrashPart(ce.zone,ce.impact,ce.dirX,ce.dirZ))detachedThisFrame++;
     }
   }
 }
 if(!inLobby&&run&&!levelComplete&&!timeUp){
   stepCrashDirector(crashDirector,realDt,{
     inPlay:true,
     carDamage:vs.carDamage||0,
     collisionImpact:vs.collisionImpact||0,
     collisionX:vs.collisionX,
     collisionZ:vs.collisionZ,
     collisionZone:vs.collisionZone||vs.lastHitZone,
     vehicleState:vs,
     speedKmh:Math.abs(vs.v||0)*3.6,
   });
   if(crashDirector.mode!==_prevCrashMode){
     if(crashDirector.mode===CRASH_MODES.HEAVY_CUT){
       // Highlight non-fatal heavy crash beat with sparks (zero restart buttons, auto-resumes)
       for(let i=0;i<14;i++){
         fxParticles.spawn(vs.collisionX+rnd(-.4,.4),vs.y+0.9+rnd(-.2,.5),vs.collisionZ+rnd(-.4,.4),rnd(-6.2,6.2),rnd(2.4,7.4),rnd(-6.2,6.2),1.0,rnd(0.45,0.82),0.16,rnd(.28,.62),0.55,0.28,9.5,1.1,0.95);
       }
     }else if(crashDirector.mode===CRASH_MODES.WRECK_IMPACT&&!wrecked){
       wrecked=true;
       document.body.dataset.state='gameover';
       touchGas=touchBrk=keyGas=keyBrk=gas=brk=L=R=0;drag=null;fingers.clear();update();
       setRaceUiVisible(false);
       camShake=prefersReducedMotion?0:0.78;
       hitVigAmt=1.0;
       if(detachedThisFrame===0){
         spawnDetachedCrashPart(vs.lastHitZone||vs.collisionZone||'front',Math.max(8,vs.collisionImpact||8),vs.lastHitDirX||0,vs.lastHitDirZ||-1);
       }
       audio.playCrash(1.65);
       audio.playMetalClank(1.1);
       audio.setEngineOn(false,{playSound:true});
       const fxW=Math.sin(vs.a),fzW=-Math.cos(vs.a);
       for(let i=0;i<28;i++){
         fxParticles.spawn(vs.x+fxW*0.9+rnd(-.8,.8),vs.y+1.15+rnd(-.2,.55),vs.z+fzW*0.9+rnd(-.8,.8),rnd(-4.6,4.6),rnd(2.2,7.2),rnd(-4.6,4.6),i%3===0?1.0:0.16,i%3===0?0.48:0.14,0.10,rnd(.65,1.45),0.95,1.9,i%3===0?5.5:-1.5,1.4,0.94);
       }
     }
     _prevCrashMode=crashDirector.mode;
     syncCinemaUi();
   }
 }
 // Gentle pulsing animation on the glowing 3D checkpoint beacon
 if(cpBeaconGroup.visible){
   const pulse=1+Math.sin(tSecNow*4.2)*0.12;
   cpRing.scale.set(pulse,pulse,1);
   cpOuterRing.scale.set(1+Math.cos(tSecNow*3.1)*0.18,1+Math.cos(tSecNow*3.1)*0.18,1);
   cpPillarMat.opacity=0.22+Math.sin(tSecNow*3.8)*0.08;
 }
 // Animate active single-object rigid impacts (10-20s displaced hold -> smooth auto-return to original spot)
 for(let i=activeCollapses.length-1;i>=0;i--){
   const o=activeCollapses[i];
   if(o.cBody){
     if(!o.cBody.settled){
       stepCollapseBody(o.cBody,simDt);
       if(o.cBody.broken){
         const cb=o.cBody;
         _obstDeflectPos.x=o.x+cb.nx*cb.slideDist;
         _obstDeflectPos.y=(o.py!==undefined?o.py:vs.y)+(cb.dropY||0.45);
         _obstDeflectPos.z=o.z+cb.nz*cb.slideDist;
         _obstDeflectVel.vx=cb.nx*cb.slideVel;
         _obstDeflectVel.vy=cb.dropVel||0;
         _obstDeflectVel.vz=cb.nz*cb.slideVel;
         const obMargin=Math.min(0.65,(o.r||0.45)*0.42)+0.25;
         if(deflectPointOutOfVehicleOBB(_obstDeflectPos,_obstDeflectVel,vs,obMargin)){
           const odx=_obstDeflectPos.x-o.x,odz=_obstDeflectPos.z-o.z;
           const odLen=Math.hypot(odx,odz);
           if(odLen>0.01){
             cb.nx=odx/odLen;
             cb.nz=odz/odLen;
             cb.slideDist=odLen;
           }
           cb.slideVel=Math.max(cb.slideVel,Math.hypot(_obstDeflectVel.vx,_obstDeflectVel.vz));
           if(o.type==='crate'||o.type==='barrel'){
             cb.dropY=Math.max(cb.dropY||0,_obstDeflectPos.y-(o.py!==undefined?o.py:vs.y));
             cb.dropVel=Math.max(cb.dropVel||0,_obstDeflectVel.vy);
           }
         }
       }
       if(o.cBody.justHitGround){
         const dustCol=o.type==='rock'||o.type==='cliff'?[0.48,0.45,0.42]:o.type==='terrace'?[0.52,0.44,0.30]:[0.38,0.32,0.22];
         spawnGroundDust(o.x+o.cBody.nx*2.2,activeHAt(o.x,o.z)+0.25,o.z+o.cBody.nz*2.2,dustCol,o.type==='pine'||o.type==='broadleaf'?12:7,o.type==='pine'?3.6:1.8);
         audio.playLanding(o.type==='pine'||o.type==='broadleaf'?0.75:0.42);
       }
     }
     if(o.cap&&o.capV&&o.capV.active){
       o.capV.vy-=18.0*simDt;
       o.cap.position.x+=o.capV.vx*simDt;o.cap.position.y+=o.capV.vy*simDt;o.cap.position.z+=o.capV.vz*simDt;
       deflectPointOutOfVehicleOBB(o.cap.position,o.capV,vs,0.26);
       const gy=activeHAt(o.cap.position.x,o.cap.position.z)+0.09;
       if(o.cap.position.y<gy){o.cap.position.y=gy;o.capV.vy=-o.capV.vy*0.24;o.capV.vx*=0.58;o.capV.vz*=0.58;o.capV.rx*=0.5;o.capV.ry*=0.5;if(Math.hypot(o.capV.vx,o.capV.vz)<0.22&&Math.abs(o.capV.vy)<0.5)o.capV.active=false}
       o.cap.rotation.x+=o.capV.rx*simDt;o.cap.rotation.y+=o.capV.ry*simDt;
     }
     const spotBlocked=Math.hypot(vs.x-o.x,vs.z-o.z)<(o.r||0.8)+2.5;
     const doneRestore=stepElementRestoreLifecycle(o.cBody,realDt,spotBlocked);
     if(o.cap&&o.cBody.returning){
       if(!o.capRet){
         o.capRet={x:o.cap.position.x,y:o.cap.position.y,z:o.cap.position.z};
       }
       const re=1-(o.cBody.returnEase||0);
       o.cap.position.set(
         mix(o.capRet.x,o.x,re),
         mix(o.capRet.y,o.py+0.78,re),
         mix(o.capRet.z,o.z,re)
       );
       o.cap.rotation.set(o.cap.rotation.x*(1-re),o.cap.rotation.y*(1-re),0);
     }
     applyCollapsePose(o);
     if(doneRestore){
       restoreSingleObstacle(o);
       const dIdx=damagedObjects.indexOf(o);
       if(dIdx!==-1)damagedObjects.splice(dIdx,1);
       activeCollapses.splice(i,1);
     }
   }else{
     activeCollapses.splice(i,1);
   }
 }
 // Animate multi-part destructible timber cottages & stone temple piece-by-piece (including 10-20s auto-return)!
 if(activeMapId!=='forest'){
   for(let i=0;i<destructibleStructures.length;i++){
     destructibleStructures[i].step(simDt,(tx,ty,tz,role)=>{
       const rgb=role==='chimney'||role==='tier'?[0.52,0.48,0.44]:role==='roof'?[0.52,0.28,0.22]:[0.58,0.42,0.28];
       spawnGroundDust(tx,ty,tz,rgb,role==='roof'?10:4,role==='roof'?3.2:1.6);
       if(role==='roof'||role==='tier')audio.playLanding(0.62);
     },vs,realDt,activeHAt);
   }
 }
 // Step pooled physical debris chunks (gravity, ground bounce, OBB car deflection, settle)
 for(let i=0;i<debrisPool.length;i++){
   const d=debrisPool[i];if(!d.active)continue;
   d.life-=simDt;
   if(d.life<=0){d.active=false;d.m.visible=false;continue}
   d.vy-=18.0*simDt;
   d.m.position.x+=d.vx*simDt;d.m.position.y+=d.vy*simDt;d.m.position.z+=d.vz*simDt;
   deflectPointOutOfVehicleOBB(d.m.position,d,vs,0.26);
   const gy=activeHAt(d.m.position.x,d.m.position.z)+0.1;
   if(d.m.position.y<gy){d.m.position.y=gy;d.vy=-d.vy*0.18;d.vx*=0.62;d.vz*=0.62;d.rx*=0.5;d.ry*=0.5}
   d.m.rotation.x+=d.rx*simDt;d.m.rotation.y+=d.ry*simDt;
 }
 // Step pooled 3D snapped tree branches (gravity, tumble, continuous car OBB push, settle)
 for(let i=0;i<branchPool.length;i++){
   const b=branchPool[i];if(!b.active)continue;
   b.life-=simDt;
   if(b.life<=0){b.active=false;b.m.visible=false;continue}
   b.vy-=18.0*simDt;
   b.m.position.x+=b.vx*simDt;b.m.position.y+=b.vy*simDt;b.m.position.z+=b.vz*simDt;
   deflectPointOutOfVehicleOBB(b.m.position,b,vs,0.32);
   const gy=activeHAt(b.m.position.x,b.m.position.z)+0.12;
   if(b.m.position.y<gy){
     b.m.position.y=gy;
     b.vy=Math.abs(b.vy)>1.5?-b.vy*0.24:0;
     b.vx*=0.68;b.vz*=0.68;b.rx*=0.52;b.ry*=0.52;b.rz*=0.52;
   }
   b.m.rotation.x+=b.rx*simDt;b.m.rotation.y+=b.ry*simDt;b.m.rotation.z+=b.rz*simDt;
 }
 // Spring-back animation for pushed tree leaf canopies (leaves move aside independently of solid trunks)
 if(activeLeafBends.length){
   const leafTouched=new Set();
   for(let i=activeLeafBends.length-1;i>=0;i--){
     const lb=activeLeafBends[i],o=lb.o;
     lb.vx+=(-24*lb.dx-4.8*lb.vx)*simDt;
     lb.vz+=(-24*lb.dz-4.8*lb.vz)*simDt;
     lb.rvx+=(-26*lb.rx-5.0*lb.rvx)*simDt;
     lb.rvz+=(-26*lb.rz-5.0*lb.rvz)*simDt;
     lb.dx=clamp(lb.dx+lb.vx*simDt,-0.75,0.75);
     lb.dz=clamp(lb.dz+lb.vz*simDt,-0.75,0.75);
     lb.rx=clamp(lb.rx+lb.rvx*simDt,-0.34,0.34);
     lb.rz=clamp(lb.rz+lb.rvz*simDt,-0.34,0.34);
     if(o&&o.ms&&o.ms[1]){
       _bEuler.set(lb.rx,o.rotY||0,lb.rz,'YXZ');
       dm.position.set(o.x+lb.dx,o.h,o.z+lb.dz);
       dm.scale.set(o.sW||o.s,o.sH||o.s,o.sW||o.s);
       dm.rotation.copy(_bEuler);dm.updateMatrix();
       o.ms[1].setMatrixAt(o.idx,dm.matrix);
       leafTouched.add(o.ms[1]);
     }
     if(Math.abs(lb.dx)<0.008&&Math.abs(lb.dz)<0.008&&Math.abs(lb.rx)<0.005&&Math.abs(lb.rz)<0.005&&Math.abs(lb.vx)<0.02&&Math.abs(lb.vz)<0.02){
       lb.dx=lb.dz=lb.vx=lb.vz=lb.rx=lb.rz=lb.rvx=lb.rvz=0;lb.active=false;
       if(o&&o.ms&&o.ms[1]){
         dm.position.set(o.x,o.h,o.z);dm.scale.set(o.sW||o.s,o.sH||o.s,o.sW||o.s);dm.rotation.set(0,o.rotY||0,0);dm.updateMatrix();
         o.ms[1].setMatrixAt(o.idx,dm.matrix);leafTouched.add(o.ms[1]);
       }
       activeLeafBends.splice(i,1);
     }
   }
   leafTouched.forEach(m=>{m.instanceMatrix.needsUpdate=true});
 }
 // Step directional detached car parts (fly outward from struck zone, deflect off OBB, bounce & settle)
 for(let i=0;i<activeDetachedParts.length;i++){
   const dp=activeDetachedParts[i];
   if(!dp.phys.settled){
     const gy=activeHAt(dp.phys.pos.x,dp.phys.pos.z);
     stepDetachedPartBody(dp.phys,gy,vs,simDt,0.14);
     dp.mesh.position.set(dp.phys.pos.x,dp.phys.pos.y,dp.phys.pos.z);
     dp.mesh.rotation.set(dp.phys.rot.x,dp.phys.rot.y,dp.phys.rot.z);
     if(dp.phys.justHitGround){
       spawnGroundDust(dp.phys.pos.x,gy+0.15,dp.phys.pos.z,[0.45,0.42,0.38],4,1.2);
       audio.playLanding(0.32);
     }
   }
 }
 wh.style.transform='rotate('+(drag!==null?drag:vs.st)*180+'deg)';
 const fx=Math.sin(vs.a),fz=-Math.cos(vs.a),rx=-fz,rz=fx;

 // Sync realistic composite 4x4 jeep, articulated damage panels, windshield cracks & smoke/fire!
 const dv=computeDamageVisualState(vs.carDamage||0,vs.damageSide||0,tSecNow,vs.zoneDamage);
 updateDamageHud(dv.dmg);
 if(hitVigEl){
   hitVigAmt*=Math.exp(-realDt*3.2);
   const baseVig=!wrecked&&dv.dmg>0.72?(dv.dmg-0.72)*0.75*(0.7+0.3*Math.sin(tSecNow*6.5)):0;
   hitVigEl.style.opacity=Math.min(0.95,Math.max(hitVigAmt,baseVig)).toFixed(3);
 }
 car.root.position.set(vs.pos.x,vs.pos.y,vs.pos.z);
 car.root.quaternion.set(vs.quat.x,vs.quat.y,vs.quat.z,vs.quat.w);
 car.body.position.y=car.bodyRestY-COM_LOCAL_Y+(car.liftOffsetY||0)-dv.chassisDropY;
 car.body.rotation.set(-dv.dmg*0.055,0,dv.side*dv.dmg*0.11);
 car.body.scale.set(1+dv.dmg*0.025,1-dv.dmg*0.045,dv.chassisSquashZ);
 car.hoodPivot.rotation.set(dv.hoodPop,dv.hoodTwist*0.5,dv.hoodTwist);
 const fbpRest=car.frontBumperRestPos||{x:0,y:0.66,z:-1.78};
 car.frontBumperPivot.position.set(fbpRest.x+dv.side*dv.dmg*0.08,fbpRest.y-dv.bumperDrop,fbpRest.z+dv.bumperShiftZ);
 car.frontBumperPivot.rotation.set(dv.dmg*0.12,dv.bumperTilt*0.6,dv.bumperTilt);
 car.cargoGroup.position.set(dv.side*dv.dmg*0.14,-dv.dmg*0.04,dv.dmg*0.10);
 car.cargoGroup.rotation.set(dv.dmg*0.08,dv.side*dv.dmg*0.16,dv.cargoTilt);
 car.spareGroup.rotation.set(dv.dmg*0.14+(dv.rearTwist||0)*0.4,dv.side*dv.dmg*0.12,dv.side*dv.dmg*0.18+(dv.rearTwist||0));
 car.setCrackStage(dv.crackStage);
 car.headlightLMat.emissiveIntensity=dv.headLightL;
 car.headlightRMat.emissiveIntensity=dv.headLightR;
 car.headlightMat.emissiveIntensity=dv.isWrecked?0.0:Math.max(0.25,1.65-dv.dmg*1.1);
 if(dv.dmg>0.20){
   const sc=1-dv.dmg*0.34;
   if(car.setDamageTint)car.setDamageTint(sc);
   else car.paintMat.color.setHex(car.baseColorHex).multiplyScalar(sc);
 }
 // Progressive engine hood smoke & critical orange sparks/fire (runs briskly during slow-mo!)
 if(dv.smokeRate>0){
   const smokeDt=wrecked?Math.max(simDt,realDt*0.75):simDt;
   smokeAccum+=smokeDt*(3.5+dv.smokeRate*14.0);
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
   w.mount.position.y=(w.baseY-COM_LOCAL_Y)+vs.wheelY[key];
   w.mount.rotation.z=(key==='FL'||key==='RL'?-1:1)*dv.wheelCamber*(key==='FL'||key==='FR'?1:0.55);
   w.spinGroup.rotation.x=-vs.wheelSpin;
   if(key==='FL'||key==='FR')w.steerPivot.rotation.y=vs.wheelSteerRad;
 }
 if(car.axles){
   const fY=(vs.wheelY.FL+vs.wheelY.FR)*0.5,rY=(vs.wheelY.RL+vs.wheelY.RR)*0.5;
   car.axles.front.position.y=0.52-COM_LOCAL_Y+fY;
   car.axles.front.rotation.z=Math.atan2(vs.wheelY.FR-vs.wheelY.FL,1.96);
   car.axles.rear.position.y=0.52-COM_LOCAL_Y+rY;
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

 // Live 2D top navigation arrow pointing toward next checkpoint with live metre distance
 const navCp=currentLevel&&currentLevel.checkpoints[cpIndex];
 const showNavArrow=run&&!inLobby&&!levelComplete&&!timeUp&&!wrecked&&Boolean(navCp);
 navArrow.update({
   dt:realDt,
   visible:showNavArrow,
   carX:vs.x,
   carZ:vs.z,
   fwdX:fx,
   fwdZ:fz,
   targetX:navCp?navCp.x:0,
   targetZ:navCp?navCp.z:0,
   isFinal:Boolean(navCp&&cpIndex===currentLevel.checkpoints.length-1),
 });

 // Persistent 4-wheel tire scratching & skid marks across road, grass, mud, and snow
 if(run)tracks.update(vs,fx,fz,rx,rz,activePhysQuery());

 // Water splashes, circular entry waves & spreading V-wake via WaterFX + water audio
 const curDepth=activeWaterDepth(vs.x,vs.z);
 const curWaterY=activeWaterY();
 const curWaterObj=activeWaterRef();
 const isWet=curDepth>0.04;
 const isInWater=isWet&&(!vs.airborne||vs.y<=curWaterY+0.15);
 const absSpd=Math.abs(vs.v);
 waterFX.waterY=curWaterY;
 _jeepVel.set(vs.vx,vs.vy,vs.vz);
 waterFX.update(simDt,car.root,_jeepVel,isInWater);
 if(run&&vs.waterEntryImpact>0.08){
   const imp=clamp(vs.waterEntryImpact,0.18,1.7);
   camShake=Math.max(camShake,Math.min(0.45,imp*0.24));
   audio.playDeepWaterEntry(imp);
 }else if(run&&isInWater&&!wasWet&&absSpd>2.0){
   const splashF=clamp(absSpd*0.12+curDepth*0.28,0.45,1.65);
   audio.playSplash(splashF);
 }
 wasWet=isInWater;
 // Smooth purely-visual wetness sheen (rivers/lakes) & organic mud splatter accumulation on SUV panels & rear glass
 const targetWet=isWet?1.0:0.0;
 carWetness+=(targetWet-carWetness)*(1-Math.exp(-simDt*(isWet?3.5:0.18)));
 if(vs.surface==='mud'&&absSpd>0.5)carMud=Math.min(1.0,carMud+simDt*(activeMapId==='forest'?0.52:0.35));
 else if(isWet&&absSpd>0.8)carMud=Math.max(0.10,carMud-simDt*0.42);
 else if(run&&absSpd>4.0)carMud=Math.min(0.68,carMud+simDt*(activeMapId==='forest'?0.032:0.015));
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
 exhaustAcc+=simDt*(vs.throttle?13:3);
 if(exhaustAcc>=1){
   exhaustAcc-=1;
   const px=vs.x+rx*0.62-fx*1.85,pz=vs.z+rz*0.62-fz*1.85;
   fxParticles.spawn(px,vs.y+car.bodyRestY+0.52+vs.sus,pz,-fx*(1.4+Math.abs(vs.v)*0.12)+rnd(-.22,.22),rnd(0.35,0.95),-fz*(1.4+Math.abs(vs.v)*0.12)+rnd(-.22,.22),0.72,0.70,0.67,rnd(0.42,0.78),0.36,1.2,-0.55,1.7,0.34);
 }
 fxParticles.update(simDt);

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
         it.rx+=(dz/d)*push*6.0*simDt;
         it.rz-=(dx/d)*push*6.0*simDt;
         if(!it.active){it.active=true;activeBent.push(it)}
       }
     }
   }
 }
 for(let i=activeBent.length-1;i>=0;i--){
   const it=activeBent[i];
   it.rvx+=(-36*it.rx-5.2*it.rvx)*simDt;
   it.rvz+=(-36*it.rz-5.2*it.rvz)*simDt;
   it.rx=clamp(it.rx+it.rvx*simDt,-0.95,0.95);
   it.rz=clamp(it.rz+it.rvz*simDt,-0.95,0.95);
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

 // Live 3D Lobby orbit camera OR Chase Cam / CrashDirector Cinematic Camera with multi-point terrain clearance
 if(inLobby){
   _wasCrashCamActive=false;_prevCamCarValid=false;
   if(!lobbyDrag)lobbyTargetAngle+=realDt*0.22;
   lobbyAngle+=(lobbyTargetAngle-lobbyAngle)*(1-Math.exp(-realDt*7));
   const orbitR=garageOpen?7.4:8.4;
   const cx=vs.x+Math.sin(lobbyAngle)*Math.cos(lobbyPitch)*orbitR;
   const cz=vs.z+Math.cos(lobbyAngle)*Math.cos(lobbyPitch)*orbitR;
   const cy=Math.max(vs.y+1.8+Math.sin(lobbyPitch)*orbitR,activeHAt(cx,cz)+1.9);
   _want.set(cx,cy,cz);
   camPos.lerp(_want,1-Math.exp(-realDt*5.5));
   cam.position.copy(camPos);
   cam.lookAt(vs.x,vs.y+(garageOpen?0.52:1.32),vs.z);
   if(Math.abs(cam.fov-50)>0.1){cam.fov+=(50-cam.fov)*(1-Math.exp(-realDt*4));cam.updateProjectionMatrix()}
 }else{
   const chaseWantFov=55+Math.min(7.5,Math.abs(vs.v)*0.22);
   const pullback=9.8+Math.min(2.2,Math.abs(vs.v)*0.065)+(vs.airborne?1.0:0);
   _chasePose.camX=vs.x-fx*pullback;
   _chasePose.camY=vs.y+4.65+vs.sus*0.32+(vs.airborne?0.55:0);
   _chasePose.camZ=vs.z-fz*pullback;
   // Multi-point ray clearance keeps chase camera from EVER clipping through hills/crests
   const midG1=activeHAt(mix(vs.x,_chasePose.camX,0.4),mix(vs.z,_chasePose.camZ,0.4))+2.0;
   const midG2=activeHAt(mix(vs.x,_chasePose.camX,0.75),mix(vs.z,_chasePose.camZ,0.75))+2.2;
   _chasePose.camY=Math.max(_chasePose.camY,activeHAt(_chasePose.camX,_chasePose.camZ)+2.45,midG1,midG2);
   _chasePose.lookX=vs.x+fx*5.2;
   _chasePose.lookY=vs.y+1.55+vs.sus*0.45;
   _chasePose.lookZ=vs.z+fz*5.2;
   _chasePose.fov=chaseWantFov;

   computeCrashCameraPose(crashDirector,vs,_chasePose,_crashPose);
   let targetCamX=_chasePose.camX,targetCamY=_chasePose.camY,targetCamZ=_chasePose.camZ;
   let targetLookX=_chasePose.lookX,targetLookY=_chasePose.lookY,targetLookZ=_chasePose.lookZ;
   let wantFov=_chasePose.fov;
   let camRate=5.8;

   const isInteriorNow=cameraMode==='interior'&&!wrecked&&!_crashPose.active;
   cockpitInterior.root.visible=isInteriorNow;
   syncCockpitGlass(car,isInteriorNow);
   if(isInteriorNow){
     // Ensure world transform of car.body is strictly up-to-date before anchoring driver eye
     car.root.updateMatrixWorld(true);
     const intKmh=Math.abs(vs.v||0)*3.6;
     const intMaxK=activeVehicleSpecs.maxSpeedKmh||230;
     const intGNum=Math.max(1,Math.abs(vs.gear||1));
     const intGSpan=intMaxK/5;
     const intGearFrac=vs.reversing?Math.min(1,intKmh/38):clamp((intKmh-(intGNum-1)*intGSpan)/Math.max(14,intGSpan),0,1.08);
     const intRpmK=clamp(0.85+intGearFrac*5.9+(vs.throttle||0)*0.75,0.85,7.8);
     const intGearTxt=vs.reversing||vs.gear<0?'R':String(vs.gear||1);
     const intOdoKm=baseOdometerKm+((vs.odometerM||0)/1000);
     const intTripKm=(vs.tripM||0)/1000;
     const intCp=currentLevel&&currentLevel.checkpoints[cpIndex];
     const intDistM=intCp?Math.hypot(intCp.x-vs.x,intCp.z-vs.z):-1;
     const intIsFinal=Boolean(intCp&&cpIndex===currentLevel.checkpoints.length-1);
     cockpitInterior.update(realDt,steerTarget,vs,activeMapId==='forest',{
       kmh:intKmh,rpmK:intRpmK,gearTxt:intGearTxt,
       odoKm:intOdoKm,tripKm:intTripKm,
       nextLabel:intIsFinal?'Finish':'Gate',nextDistM:intDistM,
       damage:vs.carDamage||0,braking:Boolean(vs.braking),
     });
     const cal=cockpitInterior.getCalibration();
     // Longitudinal acceleration & lateral cornering G-force head feel + suspension bounce
     const accelG=clamp((vs.v-_prevSpdForG)/Math.max(realDt,0.016),-18,18);
     const steerRate=clamp((vs.st-_prevSteerForG)/Math.max(realDt,0.016),-8,8);
     _prevSpdForG=vs.v;_prevSteerForG=vs.st;
     const wantBob=clamp((vs.sus||0)*0.24, -0.045, 0.045);
     const wantPitchG=clamp(-accelG*0.0038, -0.05, 0.05);
     const wantRollG=clamp(-(vs.v*vs.st*0.0020+steerRate*0.005), -0.065, 0.065);
     const hLerp=1-Math.exp(-realDt*11.0);
     _headBobY+=(wantBob-_headBobY)*hLerp;
     _headLeanPitch+=(wantPitchG-_headLeanPitch)*hLerp;
     _headLeanRoll+=(wantRollG-_headLeanRoll)*hLerp;

     const engShake=prefersReducedMotion?0:(cockpitInterior.getShakeAmount?cockpitInterior.getShakeAmount():0);
     const tNowMs=performance.now();
     _intEyeWorld.set(
       cal.eye.x+Math.sin(tNowMs*0.09)*engShake,
       cal.eye.y+_headBobY+Math.sin(tNowMs*0.07)*engShake,
       cal.eye.z
     );
     car.body.localToWorld(_intEyeWorld);
     // Keep eye above terrain if car clips deep during wild tumble
     const intGnd=activeHAt(_intEyeWorld.x,_intEyeWorld.z)+0.22;
     if(_intEyeWorld.y<intGnd)_intEyeWorld.y=intGnd;

     car.body.getWorldQuaternion(_intBodyQuat);
     _intLeanEuler.set(_headLeanPitch+(cal.pitchOffset||-0.14),-vs.st*0.07,_headLeanRoll,'YXZ');
     _intLeanQuat.setFromEuler(_intLeanEuler);
     _intBodyQuat.multiply(_intLeanQuat);

     camShake*=Math.exp(-realDt*8.5);
     const shakeAmt=prefersReducedMotion?0:camShake*0.18;
     cam.position.set(
       _intEyeWorld.x+(Math.random()-.5)*shakeAmt,
       _intEyeWorld.y+(Math.random()-.5)*shakeAmt,
       _intEyeWorld.z+(Math.random()-.5)*shakeAmt
     );
     cam.quaternion.copy(_intBodyQuat);
     const baseIntFov=cam.aspect<1?76:60;
     const intFov=baseIntFov+Math.min(7,Math.abs(vs.v)*0.15);
     camFov+=(intFov-camFov)*(1-Math.exp(-realDt*6.5));
     if(Math.abs(cam.fov-camFov)>0.05){cam.fov=camFov;cam.updateProjectionMatrix();}
     if(Math.abs(cam.near-0.15)>0.01){cam.near=0.15;cam.updateProjectionMatrix();}
     _wasCrashCamActive=false;
     _prevCamCarX=vs.x;_prevCamCarY=vs.y;_prevCamCarZ=vs.z;_prevCamCarValid=true;
   }else{
     if(Math.abs(cam.near-0.5)>0.01){cam.near=0.5;cam.updateProjectionMatrix();}
     _prevSpdForG=vs.v;_prevSteerForG=vs.st;
     if(_crashPose.active){
       // Multi-point terrain & embankment clearance for low cinematic crash & orbit angles
       const cMid1=activeHAt(mix(vs.x,_crashPose.camX,0.45),mix(vs.z,_crashPose.camZ,0.45))+1.25;
       const cMid2=activeHAt(mix(vs.x,_crashPose.camX,0.80),mix(vs.z,_crashPose.camZ,0.80))+1.35;
       targetCamX=_crashPose.camX;
       targetCamY=Math.max(_crashPose.camY,activeHAt(_crashPose.camX,_crashPose.camZ)+1.35,cMid1,cMid2);
       targetCamZ=_crashPose.camZ;
       targetLookX=_crashPose.lookX;
       targetLookY=_crashPose.lookY;
       targetLookZ=_crashPose.lookZ;
       wantFov=_crashPose.fov;
       if(cam.aspect<1.35){
         const minVfov=2*Math.atan(Math.tan(31*Math.PI/180)/Math.max(0.55,cam.aspect))*180/Math.PI;
         wantFov=Math.max(wantFov,Math.min(72,minVfov));
       }
       camRate=18.0;

       if(!_wasCrashCamActive){
         // Clean impact cut onto exterior crash angle so camera never chords across the car
         camPos.set(targetCamX,targetCamY,targetCamZ);
         _lookTarget.set(targetLookX,targetLookY,targetLookZ);
         camFov=wantFov;
         cam.fov=camFov;
         cam.updateProjectionMatrix();
       }else if(_prevCamCarValid){
         // Carry camera & look target 1:1 with vehicle motion so sliding/driving never lags car out of frame
         const dvx=vs.x-_prevCamCarX,dvy=vs.y-_prevCamCarY,dvz=vs.z-_prevCamCarZ;
         camPos.x+=dvx;camPos.y+=dvy;camPos.z+=dvz;
         _lookTarget.x+=dvx;_lookTarget.y+=dvy;_lookTarget.z+=dvz;
       }
     }
     _wasCrashCamActive=_crashPose.active;
     _prevCamCarX=vs.x;_prevCamCarY=vs.y;_prevCamCarZ=vs.z;_prevCamCarValid=true;

     camFov+=(wantFov-camFov)*(1-Math.exp(-realDt*7.2));
     if(Math.abs(cam.fov-camFov)>0.05){cam.fov=camFov;cam.updateProjectionMatrix()}

     _want.set(targetCamX,targetCamY,targetCamZ);
     camPos.lerp(_want,1-Math.exp(-realDt*camRate));
     camPos.y=Math.max(camPos.y,activeHAt(camPos.x,camPos.z)+(_crashPose.active?1.25:1.85));

     const lookLerp=1-Math.exp(-realDt*(_crashPose.active?24.0:9.0));
     _lookTarget.x+=(targetLookX-_lookTarget.x)*lookLerp;
     _lookTarget.y+=(targetLookY-_lookTarget.y)*lookLerp;
     _lookTarget.z+=(targetLookZ-_lookTarget.z)*lookLerp;

     camShake*=Math.exp(-realDt*7.5);
     const shakeAmt=prefersReducedMotion?0:camShake;
     const shX=(Math.random()-.5)*shakeAmt*0.85,shY=(Math.random()-.5)*shakeAmt*0.7;
     cam.position.set(camPos.x+shX,camPos.y+shY,camPos.z);
     cam.lookAt(_lookTarget);
   }
 }

 // Bright daylight sun snapped to shadow texel grid + strict throttle so driving at speed never re-renders shadows every frame
 const shSnapGrid=isMobile?Math.max(4.0,56/shSize*6):Math.max(2.0,56/shSize*3);
 const shSnapX=Math.round(vs.x/shSnapGrid)*shSnapGrid;
 const shSnapZ=Math.round(vs.z/shSnapGrid)*shSnapGrid;
 sun.position.set(shSnapX+sunVec.x,vs.y+sunVec.y+4,shSnapZ+sunVec.z);
 sun.target.position.set(shSnapX,vs.y,shSnapZ);
 carGlint.position.set(vs.x+sunDir.x*6.2,vs.y+3.3,vs.z+sunDir.z*6.2);
 if(Math.hypot(shSnapX-lastShX,shSnapZ-lastShZ)>4.5||(frameTick%(isMobile?6:3))===0){
   lastShX=shSnapX;lastShZ=shSnapZ;ren.shadowMap.needsUpdate=true;
 }
 // Update ONLY the active map's weather, water, fog & LOD streaming (huge performance win!)
 const isForestNow=activeMapId==='forest';
 const nearestRiverDist=isForestNow
   ?forestMap.riverDistAt(vs.x,vs.z)
   :Math.min(Math.abs(vs.z-riverZ(vs.x)),Math.abs(vs.x-streamX(vs.z)),...lakes.map(([a,b,r])=>Math.max(0,Math.hypot(vs.x-a,vs.z-b)-r)));
 if(!isForestNow){
   sharedWindTime.value=tSecNow;
   valleyWfMat.uniforms.uTime.value=tSecNow;
   if(Math.hypot(vs.x-fx0,vs.z-40)<FOG_FAR+18&&(frameTick%(isMobile?3:2))===0){
     const fallStep=simDt*(isMobile?3.6:2.4);
     const q2=fall.attributes.position;for(let i=0;i<q2.count;i++){const h=q2.getY(i)-fallStep;q2.setY(i,h<0?1:h)}q2.needsUpdate=true;drops.scale.y=cliff.position.y+6;
   }
   reactiveWater.update(tSecNow,vs.x,vs.z,fx,fz,vs.v,isWet,curDepth,vs.st,simDt,gnd,WHEEL_OFFSETS);
   atmosphere.update(tSecNow,vs.x,vs.y,vs.z);
 }else{
   sharedWindTime.value=tSecNow;
 }
 const curPhysQ=activePhysQuery();
 const curSurf=curPhysQ.surfaceAt(vs.x,vs.z,vs.y);
 const curWaterfallDist=isForestNow?Math.hypot(vs.x+10,vs.z+42):Math.hypot(vs.x-fx0,vs.z-40);
 audio.update(realDt,{
   engineOn:!wrecked,
   inLobby:inLobby||!run,
   timeScale:(!inLobby&&run)?crashDirector.timeScale:1.0,
   surf:curSurf,
   speed:vs.v,throttle:vs.throttle,braking:vs.braking,reversing:vs.reversing,
   slip:vs.slip,inWater:isWet,waterDepth:curDepth,
   onRoad:curPhysQ.onRoadAt(vs.x,vs.z),inSnow:!isForestNow&&vs.y>20,
   inMud:curSurf==='mud',inForest:isForestNow,
   altitude:vs.y,riverDist:nearestRiverDist,waterfallDist:curWaterfallDist,
   rainLevel:isForestNow?0.52:0,
 });
 // Rock-steady evening orange horizon fog (zero color-shifting or brightness flicker while driving!)
 const targetFogNear=(isForestNow?forestMap.fogNear:FOG_NEAR)*(currentLevel.fogScale||1.0)*Math.max(0.85,curVegDistScale);
 const targetFogFar=(isForestNow?forestMap.fogFar:FOG_FAR)*(currentLevel.fogScale||1.0)*Math.max(0.85,curVegDistScale);
 scene.fog.near+=(targetFogNear-scene.fog.near)*(1-Math.exp(-realDt*2.5));
 scene.fog.far+=(targetFogFar-scene.fog.far)*(1-Math.exp(-realDt*2.5));
 tracks.mesh.material.uniforms.uFogColor.value.copy(scene.fog.color);
 tracks.mesh.material.uniforms.uFogNear.value=scene.fog.near;
 tracks.mesh.material.uniforms.uFogFar.value=scene.fog.far;
 if(isForestNow){
   forestMap.update(simDt,tSecNow,cam,vs,curVegDistScale,scene.fog.color,scene.fog.near,scene.fog.far);
 }else{
   reactiveWater.uniforms.uFogColor.value.copy(scene.fog.color);
   reactiveWater.uniforms.uFogNear.value=scene.fog.near;
   reactiveWater.uniforms.uFogFar.value=scene.fog.far;
   valleyWfMat.uniforms.uFogColor.value.copy(scene.fog.color);
   valleyWfMat.uniforms.uFogNear.value=scene.fog.near;
   valleyWfMat.uniforms.uFogFar.value=scene.fog.far;
 }
 // High-altitude snow OR soft misty drizzle droplets (humid forest mist stays active in Dense Forest!)
 flakes.visible=isForestNow||vs.y>18||nearestRiverDist<28;
 if(flakes.visible){
   flakes.position.set(vs.x,vs.y-4,vs.z);
   flakes.material.size=!isForestNow&&vs.y>18?0.12:0.075;
   if((frameTick%(isMobile?3:2))===0){
     const fallRate=(!isForestNow&&vs.y>18?2.0:5.8)*(isMobile?3.0:2.0);
     const q=flakeGeo.attributes.position;for(let i=0;i<q.count;i++){const h=q.getY(i)-simDt*fallRate;q.setY(i,h<0?16:h)}q.needsUpdate=true;
   }
 }
 updateHudLevelText();
 const kmhNum=Math.min(activeVehicleSpecs.maxSpeedKmh||230,Math.round(Math.abs(vs.v)*3.6));
 const spdTxt=kmhNum+' km/h';
 if(spdTxt!==_lastSpdTxt){_lastSpdTxt=spdTxt;$('spd').textContent=spdTxt}
 const gTxt=vs.reversing||vs.gear<0?'R':String(vs.gear||1);
 if(gearEl){
   if(gTxt!==_lastGearTxt){_lastGearTxt=gTxt;gearEl.textContent=gTxt}
 }
 // Live Interior Cockpit Instrument Cluster updates (zero DOM thrash when in chase cam)
 if(cameraMode==='interior'&&!inLobby&&run&&!wrecked){
   if(kmhNum!==_lastDashKmh){
     _lastDashKmh=kmhNum;
     if(dashKmhEl)dashKmhEl.textContent=String(kmhNum);
     if(spdNeedleEl)spdNeedleEl.setAttribute('transform',`rotate(${(-128+(Math.min(230,kmhNum)/230)*256).toFixed(1)} 60 60)`);
   }
   const maxK=activeVehicleSpecs.maxSpeedKmh||230;
   const gNum=Math.max(1,Math.abs(vs.gear||1));
   const gSpan=maxK/5;
   const inGearFrac=vs.reversing?Math.min(1,kmhNum/38):clamp((kmhNum-(gNum-1)*gSpan)/Math.max(14,gSpan),0,1.08);
   const rpmVal=clamp(0.85+inGearFrac*5.9+(vs.throttle||0)*0.75,0.85,7.8);
   const rpmStr=rpmVal.toFixed(1);
   if(rpmStr!==_lastDashRpm){
     _lastDashRpm=rpmStr;
     if(dashRpmEl)dashRpmEl.textContent=rpmStr;
     if(rpmNeedleEl)rpmNeedleEl.setAttribute('transform',`rotate(${(-128+(rpmVal/8.0)*256).toFixed(1)} 60 60)`);
   }
   if(gTxt!==_lastDashGear){
     _lastDashGear=gTxt;
     if(dashGearValEl)dashGearValEl.textContent=gTxt;
   }
   const totalOdoKm=baseOdometerKm+((vs.odometerM||0)/1000);
   const odoStr=totalOdoKm.toFixed(1).padStart(7,'0');
   if(odoStr!==_lastDashOdo){_lastDashOdo=odoStr;if(dashOdoEl)dashOdoEl.textContent=odoStr;}
   const tripStr=((vs.tripM||0)/1000).toFixed(2);
   if(tripStr!==_lastDashTrip){_lastDashTrip=tripStr;if(dashTripEl)dashTripEl.textContent=tripStr;}
   if(lamp4x4El){
     const low=activeVehicleSpecs.driveLabel==='4×4'||activeVehicleSpecs.driveLabel==='AWD';
     lamp4x4El.classList.toggle('on-green',low);
   }
   if(lampBrkEl)lampBrkEl.classList.toggle('on-red',Boolean(vs.braking));
   if(lampDmgEl){
     const cd=vs.carDamage||0;
     lampDmgEl.classList.toggle('on-red',cd>=0.65);
     lampDmgEl.classList.toggle('on-amber',cd>=0.28&&cd<0.65);
   }
 }
 impactFlash*=Math.exp(-realDt*4.5);
 const turnRate=(vs.a-prevYaw)/Math.max(simDt,0.008);prevYaw=vs.a;
 const blurParams=computeMotionBlurParams({speed:inLobby||wrecked?0:vs.v,turnRate:run&&!wrecked?turnRate:0,slip:inLobby?0:vs.slip,impact:vs.landingImpact+Math.min(1,vs.collisionImpact*0.14)});
 // Predictive road-ahead chunk streaming (every 2nd frame for smooth 60/120/144Hz exploration!)
 if(!isForestNow&&((frameTick&1)===0||frameTick<4)){
   cam.updateMatrixWorld();
   _lodProj.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
   _lodFrustum.setFromProjectionMatrix(_lodProj);
   const predFocus=computePredictiveFocus(vs.x,vs.z,vs.vx,vs.vz,vs.a,2.05,56);
   const shDistSq=54*54;
   for(let i=0;i<streamChunks.length;i++){
     const ch=streamChunks[i];
     const inF=_lodFrustum.intersectsSphere(ch.sphere);
     const lod=classifyChunkLod({
       cx:ch.cx,cz:ch.cz,camX:cam.position.x,camZ:cam.position.z,
       focusX:predFocus.x,focusZ:predFocus.z,
       nearDist:isLowEnd?28:(isMobile?36:50),
       midDist:isLowEnd?215:(isMobile?255:305),
       prevLod:ch.lod,hysteresis:14,distScale:curVegDistScale,inFrustum:inF,
     });
     const dist=Math.min(Math.hypot(ch.cx-cam.position.x,ch.cz-cam.position.z),Math.hypot(ch.cx-predFocus.x,ch.cz-predFocus.z));
     _treeTargets[i].lod=lod;
     _treeTargets[i].dist=dist;
   }
   stepStreamingBudget(streamChunks,_treeTargets,isMobile?6:8);
   for(let i=0;i<streamChunks.length;i++){
     const ch=streamChunks[i];
     const showNear=!ch.alwaysMid&&ch.lod===LOD_NEAR;
     const showMid=ch.alwaysMid?(ch.lod===LOD_NEAR||ch.lod===LOD_MID):(ch.lod===LOD_MID);
     for(let m=0;m<ch.nearMeshes.length;m++)ch.nearMeshes[m].visible=ch.alwaysMid?showMid:showNear;
     ch.midMesh.visible=showMid;
     if(ch.shadowMeshes&&ch.shadowMeshes.length){
       const dx=ch.cx-vs.x,dz=ch.cz-vs.z;
       const castSh=showNear&&(dx*dx+dz*dz<shDistSq);
       for(let m=0;m<ch.shadowMeshes.length;m++)ch.shadowMeshes[m].castShadow=castSh;
     }
   }
   for(let i=0;i<lodChunks.length;i++){
     const ch=lodChunks[i];
     const limit=ch.maxDist*1.38*curVegDistScale;
     const dx=ch.cx-cam.position.x,dz=ch.cz-cam.position.z;
     ch.mesh.visible=dx*dx+dz*dz<=limit*limit&&_lodFrustum.intersectsSphere(ch.sphere);
   }
   valleyGrassField.update(cam,_lodFrustum,predFocus,curVegDistScale);
 }
 // Adaptive GPU performance governor keeps native mobile GPUs running smoothly at 60/120/144Hz
 let doRefl=!isMobile;
 if(!isSoftwareGl){
   const gRes=stepGpuScaler(gpuScaler,rawMs);
   doRefl=!isMobile&&gRes.renderWaterRefl;
   if(gRes.changed){
     motionBlur.setQuality(gRes.settings);
     curVegDistScale=gRes.settings.vegDistScale||1.0;
     if(gRes.settings.targetHeight!==curTargetHeight&&absSpd<=6){
       curTargetHeight=gRes.settings.targetHeight||720;
       fit();
     }
   }
 }
 // Render planar water reflection only on desktop GPUs (mobile uses single-pass Fresnel sky reflection!)
 if(doRefl&&nearestRiverDist<80){
   curWaterObj.renderReflection(ren,scene,cam);
 }
 drawMap(false,now);
 // Pass car.root so motion blur masks ONLY the background while keeping the jeep 100% razor sharp!
 motionBlur.render(scene,cam,blurParams,impactFlash,car.root);
 if(isSoftwareGl)afterDraw(()=>loop(performance.now()));
 else frameId=requestAnimationFrame(loop)}
if(isSoftwareGl)frameId=setTimeout(()=>loop(performance.now()),0);
else frameId=requestAnimationFrame(loop);
})().catch(err=>{
  console.error('Failed to boot Kashmir Rally:',err);
  setLoadProgress(100,'Failed to load 3D models');
});
