import './style.css';
import { applyGroundDetail, mountMeadowGrass } from './natureDetail.js';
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
  createParticleTexture,
  createPuddleTexture,
  createContactAOTexture,
  createHDRISkyTexture,
} from './textures.js';
import { createRealisticJeep } from './jeepModel.js';
import { loadExtraVehicles } from './vehicleLibrary.js';
import {
  createVehicleState,
  stepVehiclePhysics,
  rightVehicleInPlace,
  createVehiclePose,
  captureVehiclePose,
  interpolateVehiclePose,
  WHEEL_OFFSETS,
  buildObstacleGrid,
  COM_LOCAL_Y,
} from './vehiclePhysics.js';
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
  applyStableLambertFoliageShader,
  createWaterfallShaderMaterial,
} from './envShaders.js';
import { createStaticEnvProps } from './staticEnvProps.js';
import { createChunkedTerrain, bakeTreeShadowAOIntoGrid, bakeContactAOIntoGrid } from './terrainChunks.js';
import { createTireTrackSystem } from './tireTracks.js';
import { createMotionParticles } from './particles.js';
import { createRoadParticleEmitterState, resetRoadParticleEmitterState, emitRoadParticles } from './roadParticles.js';
import { mountEqualCountFixedStones } from './stonePlacer.js';
import {
  loadEnvironmentModels,
  groundTreeTransform,
} from './modelLibrary.js';
import {
  FOG_HAZE_COLOR,
  FOG_HAZE_DENSITY,
  FOREST_GRADE,
  DENSE_HEMI_SKY,
  DENSE_HEMI_GROUND,
  DENSE_SUN_COLOR,
  DENSE_SUN_POS,
  CINEMATIC_HEMI_SKY,
  CINEMATIC_HEMI_GROUND,
  CINEMATIC_SUN_COLOR,
  CINEMATIC_SUN_POS,
  VALLEY_FOG_COLOR,
  VALLEY_FOG_DENSITY,
  FOREST_SKY_FOG_COLOR,
  FOREST_SKY_FOG_DENSITY,
  computeTerrainTrailColor,
  generateDenseForestScatterSpecs,
  mountDenseForestChunkedWorld,
  createMistyEnvTexture,
} from './denseForestTerrain.js';
import { createAudioEngine } from './audioEngine.js';
import {
  createGpuScalerState,
  getGpuTierSettings,
  stepGpuScaler,
  resetGpuScaler,
  FPS_CAPS,
  normalizeFpsCap,
  resolveTargetFrameMs,
  checkFramePacing,
  computeRenderResolution,
} from './androidGpuScaler.js';
import { initAndroidNative, isAndroidRuntime } from './androidNative.js';
import { computeMotionBlurParams, createMotionBlurPost } from './motionBlur.js';
import { createShowroomScene } from './showroom.js';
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
import {
  resolvePedalKind,
  resolvePedalInputs,
  updateDragAnchor,
  computePointerSteerTarget,
  stepRadialWheelDrag,
  smoothSteerAsymmetric,
} from './pedalInput.js';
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
import { createAdManager } from './adManager.js';
import {
  createStageDirectorState,
  onCheckpointReached,
  restoreSectorCheckpoint,
  stepStageDirector,
  getActiveTwistSummary,
  checkLevelFailure,
} from './stageDirector.js';
import { createAnomalyFX } from './anomalyFX.js';

const T=THREE,$=id=>document.getElementById(id);
const splashScreenEl=$('splashScreen');
const splashStartMs=performance.now();
let bootReady=false,splashHidden=false;
document.body.dataset.state='loading';
function hideSplash(immediate=false){
  if(document.body.dataset.state==='loading')document.body.dataset.state='lobby';
  if(splashHidden||!splashScreenEl)return;
  splashHidden=true;
  if(immediate){
    splashScreenEl.style.transition='none';
    splashScreenEl.classList.add('hide');
  }else{
    splashScreenEl.classList.add('hide');
  }
}
const skipSplashOnInteract=()=>{if(bootReady)hideSplash(false)};
if(splashScreenEl){
  splashScreenEl.addEventListener('pointerdown',skipSplashOnInteract,{passive:true});
  splashScreenEl.addEventListener('touchstart',skipSplashOnInteract,{passive:true});
}
window.addEventListener('keydown',skipSplashOnInteract,{passive:true});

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

const isAndroid=isAndroidRuntime();if(isAndroid&&document.body)document.body.classList.add('is-android');
const isMobile=isAndroid||/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent||'');
const isLowRam=(typeof navigator!=='undefined'&&navigator.deviceMemory&&navigator.deviceMemory<=3);
const isLowCpu=(typeof navigator!=='undefined'&&navigator.hardwareConcurrency&&navigator.hardwareConcurrency<=4);
const isLowEnd=isSoftwareGl||isLowRam||isLowCpu;
const baseDpr=1;
// Sunlit alpine atmospheric exponential fog matched 1:1 to clouded sky dome horizon
const FOG_COLOR=VALLEY_FOG_COLOR,FOG_DENSITY=VALLEY_FOG_DENSITY;
const scene=new T.Scene();scene.background=new T.Color(FOG_COLOR);scene.fog=new T.FogExp2(FOG_COLOR,FOG_DENSITY);
const cam=new T.PerspectiveCamera(65,1,.5,isLowEnd?820:960);
const ren=new T.WebGLRenderer({
  antialias:!isLowEnd&&!isMobile,
  powerPreference:'high-performance',
  preserveDrawingBuffer:false,
  stencil:false,
  depth:true,
});
ren.setPixelRatio(1);
ren.shadowMap.enabled=false;
ren.shadowMap.autoUpdate=false;
ren.outputEncoding=T.sRGBEncoding;
ren.toneMapping=T.ACESFilmicToneMapping;
ren.toneMappingExposure=0.78;
$('stage').prepend(ren.domElement);
const maxAniso=Math.min(ren.capabilities.getMaxAnisotropy(),isLowEnd?2:(isMobile?4:8));
const showroom=createShowroomScene({isLowEnd});
const _zeroMbParams={strength:0,panX:0,chroma:0,focalRadius:1.0};

(async function boot(){
// Procedural noise texture library + photorealistic GLB terrain/tree loader
const envModels=await loadEnvironmentModels(ren,{
  maxAniso,isLowEnd,isMobile,
});
const sunVec=new T.Vector3(...CINEMATIC_SUN_POS);
const sunDir=sunVec.clone().normalize();
const particleTex=createParticleTexture();
const puddleMap=createPuddleTexture();
const contactAOMap=createContactAOTexture();
const contactAOMat=new T.MeshBasicMaterial({
  map:contactAOMap,
  transparent:true,
  depthWrite:false,
  opacity:0.42,
  polygonOffset:true,
  polygonOffsetFactor:-2,
  polygonOffsetUnits:-2,
});
const contactAOGeo=new T.PlaneGeometry(1,1);contactAOGeo.rotateX(-Math.PI/2);
const ensureUV2=geo=>{if(geo&&geo.attributes.uv&&!geo.attributes.uv2)geo.setAttribute('uv2',geo.attributes.uv);return geo};

// Full HDRI sky dome + PMREM environment IBL for crisp car clearcoat, glass, and wet reflections
scene.background=new T.Color(FOG_COLOR);
let hdrSkyTex=null;
let forestSkyTex=null;
try{
  hdrSkyTex=createHDRISkyTexture(sunDir,maxAniso,{
    horRGB:[0.60,0.70,0.78],
    midRGB:[0.32,0.50,0.71],
    zenRGB:[0.16,0.31,0.54],
    clearBlue:true,
    cloudCoverage:0.34,
    compact:isLowEnd||isMobile,
  });
  forestSkyTex=createHDRISkyTexture(sunDir,maxAniso,{
    horRGB:[0.54,0.64,0.70],
    midRGB:[0.28,0.44,0.62],
    zenRGB:[0.14,0.27,0.48],
    clearBlue:true,
    cloudCoverage:0.30,
    compact:isLowEnd||isMobile,
  });
  const pmrem=new T.PMREMGenerator(ren);
  pmrem.compileEquirectangularShader();
  const envRT=pmrem.fromEquirectangular(hdrSkyTex);
  scene.environment=envRT.texture;
  pmrem.dispose();
}catch(_){
  try{
    const mistyEnvTex=createMistyEnvTexture();
    const pmrem=new T.PMREMGenerator(ren);
    pmrem.compileEquirectangularShader();
    const envRT=pmrem.fromEquirectangular(mistyEnvTex);
    scene.environment=envRT.texture;
    mistyEnvTex.dispose();
    pmrem.dispose();
  }catch(__){}
}
const skyDomeMat=new T.MeshBasicMaterial({
  map:hdrSkyTex||null,
  color:hdrSkyTex?0xffffff:FOG_COLOR,
  side:T.BackSide,
  fog:false,
  depthWrite:false,
});
const skyDome=new T.Mesh(new T.SphereGeometry(760,isMobile?24:32,isMobile?14:20),skyDomeMat);
skyDome.renderOrder=-1;
skyDome.frustumCulled=false;
scene.add(skyDome);

const gpuScaler=createGpuScalerState({
  baseDpr,
  minDpr:0.72,
  startTier:isLowEnd?0:1,
  maxTier:isMobile?1:(isLowEnd?1:2),
});
const QUALITY_PRESETS={
  low:{label:'GFX: LOW',shadows:false,shadowRes:384,shadowRange:12,shadowStep:1,postBypass:true,bloom:false,blurSamples:4,maxHeight:480,vegScale:0.55},
  medium:{label:'GFX: MED',shadows:false,shadowRes:512,shadowRange:16,shadowStep:2,postBypass:true,bloom:false,blurSamples:4,maxHeight:isMobile?540:640,vegScale:0.75},
  high:{label:'GFX: HIGH',shadows:!isMobile,shadowRes:768,shadowRange:20,shadowStep:1,postBypass:true,bloom:false,blurSamples:4,maxHeight:isMobile?600:720,vegScale:0.95},
};
let qualityPreset=isLowEnd?'low':(isMobile?'medium':'high');
try{
  const savedQ=localStorage.getItem('kr_quality');
  if(savedQ&&QUALITY_PRESETS[savedQ])qualityPreset=savedQ;
}catch(_){}
const initGpuCfg=getGpuTierSettings(gpuScaler);
let curTargetHeight=Math.min(QUALITY_PRESETS[qualityPreset].maxHeight,initGpuCfg.targetHeight||720);
let pendingTargetHeight=null;
let curVegDistScale=QUALITY_PRESETS[qualityPreset].vegScale;
let curShadowRange=QUALITY_PRESETS[qualityPreset].shadowRange;
let curShadowStep=QUALITY_PRESETS[qualityPreset].shadowStep||1;
let shadowDirty=true,lastShadowX=1e9,lastShadowZ=1e9;
let nextFrameDueMs=0,prevFrameWorkMs=0;
let post=null;
let roadParticles=null;
let tall=false;
let cachedGasRect=null,cachedBrkRect=null,cachedWhRect=null;
const clamp0=(n,a,b)=>Math.max(a,Math.min(b,n));
function fit(){
  tall=innerHeight>innerWidth;
  document.body.classList.toggle('is-tall',tall);
  const W=tall?innerHeight:innerWidth,H=tall?innerWidth:innerHeight,s=$('stage').style;
  s.width=W+'px';s.height=H+'px';
  s.setProperty('--stage-w',W+'px');
  s.setProperty('--stage-h',H+'px');
  s.transform=tall?'translateX('+innerWidth+'px) rotate(90deg)':'none';
  const presetMaxH=QUALITY_PRESETS[qualityPreset]?QUALITY_PRESETS[qualityPreset].maxHeight:900;
  const tierMaxH=(!isMobile&&!isLowEnd&&gpuScaler.tier===2)?Math.max(curTargetHeight,900):curTargetHeight;
  const effTargetH=Math.min(presetMaxH,tierMaxH);
  const res=computeRenderResolution(W,H,{dpr:1,maxHeight:effTargetH,minHeight:360});
  ren.setPixelRatio(1);
  ren.setSize(res.w,res.h,false);
  if(post)post.setSize(res.w,res.h,1);
  if(roadParticles)roadParticles.setDrawingHeight(res.h);
  $('wheel').style.width=Math.round(clamp0(H*.44,130,210))+'px';
  cam.aspect=W/H;cam.fov=55;cam.updateProjectionMatrix();
  cachedGasRect=cachedBrkRect=cachedWhRect=null;
}
post=createMotionBlurPost(ren,Math.max(1,innerWidth),Math.max(1,innerHeight),{maxPixelRatio:1,initialBypass:QUALITY_PRESETS[qualityPreset].postBypass});
onresize=fit;fit();

// Warm low-angle key sun + cool azure sky fill + warm earth ground bounce
const hemiLight=new T.HemisphereLight(CINEMATIC_HEMI_SKY,CINEMATIC_HEMI_GROUND,0.44);
scene.add(hemiLight);
const sun=new T.DirectionalLight(CINEMATIC_SUN_COLOR,1.14);sun.position.copy(sunVec);
const shadowRange=curShadowRange;
const shadowMapRes=QUALITY_PRESETS[qualityPreset].shadowRes;
sun.castShadow=false;
ren.shadowMap.enabled=false;
ren.shadowMap.autoUpdate=false;
sun.shadow.mapSize.set(shadowMapRes,shadowMapRes);
sun.shadow.camera.left=-shadowRange;
sun.shadow.camera.right=shadowRange;
sun.shadow.camera.top=shadowRange;
sun.shadow.camera.bottom=-shadowRange;
sun.shadow.camera.near=4;
sun.shadow.camera.far=230;
sun.shadow.bias=-0.0004;
sun.shadow.normalBias=0.055;
sun.shadow.camera.updateProjectionMatrix();
scene.add(sun);
const qualityBtnEl=$('qualityBtn');
const fpsBtnEl=$('fpsBtn');
let fpsCap=60;
try{
  const savedFps=localStorage.getItem('kr_fps_cap');
  if(savedFps)fpsCap=normalizeFpsCap(savedFps);
}catch(_){}
function applyFpsCap(nextFps,save=true){
  fpsCap=normalizeFpsCap(nextFps);
  nextFrameDueMs=0;
  if(fpsBtnEl)fpsBtnEl.textContent=fpsCap+' FPS';
  if(save){try{localStorage.setItem('kr_fps_cap',String(fpsCap))}catch(_){}}
}
applyFpsCap(fpsCap,false);
const optVigEl=$('optVig');
let _lastOptVig='';
function applyQualityPreset(mode,save=true){
  if(!QUALITY_PRESETS[mode])return;
  qualityPreset=mode;
  const cfg=QUALITY_PRESETS[mode];
  ren.shadowMap.enabled=cfg.shadows&&!isLowEnd;
  sun.castShadow=ren.shadowMap.enabled;
  scene.traverse(o=>{if(o.material)[].concat(o.material).forEach(m=>m.needsUpdate=true)});
  curShadowStep=cfg.shadowStep||1;
  shadowDirty=false;
  ren.shadowMap.autoUpdate=false;
  curShadowRange=cfg.shadowRange;
  sun.shadow.camera.left=-curShadowRange;
  sun.shadow.camera.right=curShadowRange;
  sun.shadow.camera.top=curShadowRange;
  sun.shadow.camera.bottom=-curShadowRange;
  sun.shadow.camera.updateProjectionMatrix();
  if(sun.shadow.mapSize.width!==cfg.shadowRes){
    sun.shadow.mapSize.set(cfg.shadowRes,cfg.shadowRes);
    if(sun.shadow.map){sun.shadow.map.dispose();sun.shadow.map=null;}
  }
  if(post){
    post.setQuality({blurSamples:cfg.blurSamples,bloomEnabled:cfg.bloom,postBypass:cfg.postBypass});
    if(optVigEl&&!cfg.postBypass&&_lastOptVig!=='0'){_lastOptVig='0';optVigEl.style.opacity='0';}
  }
  curTargetHeight=cfg.maxHeight;
  pendingTargetHeight=null;
  curVegDistScale=cfg.vegScale;
  resetGpuScaler(gpuScaler,2.0);
  fit();
  if(qualityBtnEl)qualityBtnEl.textContent=cfg.label;
  if(save){try{localStorage.setItem('kr_quality',mode)}catch(_){}}
}
applyQualityPreset(qualityPreset,false);

const M=c=>new T.MeshLambertMaterial({color:new T.Color(c).multiplyScalar(0.88)});
const woodMatCache=new Map();
const woodMat=c=>{if(!woodMatCache.has(c))woodMatCache.set(c,new T.MeshLambertMaterial({color:c}));return woodMatCache.get(c)};
const roofMatCache=new Map();
const roofMat=c=>{if(!roofMatCache.has(c))roofMatCache.set(c,new T.MeshLambertMaterial({color:c}));return roofMatCache.get(c)};
const rockMatCache=new Map();
const rockMat=c=>{if(!rockMatCache.has(c))rockMatCache.set(c,new T.MeshLambertMaterial({color:c}));return rockMatCache.get(c)};
const furrowMatCache=new Map();
const furrowMat=c=>{if(!furrowMatCache.has(c))furrowMatCache.set(c,new T.MeshLambertMaterial({color:c}));return furrowMatCache.get(c)};
const clothMatCache=new Map();
const clothMat=c=>{if(!clothMatCache.has(c))clothMatCache.set(c,new T.MeshLambertMaterial({color:c,side:T.DoubleSide}));return clothMatCache.get(c)};
const brassRoofMat=new T.MeshLambertMaterial({color:0xd59a2b});

function add(p,geo,c,x,y,z){ensureUV2(geo);const m=new T.Mesh(geo,c.isMaterial?c:M(c));m.position.set(x,y,z);m.castShadow=!isLowEnd&&(!m.material||!m.material.transparent);m.receiveShadow=true;p.add(m);return m}
const box=(p,w,h,d,c,x,y,z)=>add(p,new T.BoxGeometry(w,h,d),c,x,y,z);
function sign(text,bg,fg,w,h){const c=document.createElement('canvas');c.width=512;c.height=Math.round(512*h/w);const g=c.getContext('2d');g.fillStyle=bg;g.fillRect(0,0,512,c.height);g.fillStyle=fg;g.textAlign='center';g.textBaseline='middle';g.font='900 '+Math.min(c.height*.65,860/text.length*1.1)+'px system-ui';g.fillText(text,256,c.height/2);const tex=new T.CanvasTexture(c);tex.encoding=T.sRGBEncoding;return new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshLambertMaterial({map:tex}))}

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

// Smooth domain-warped Himalayan valley terrain (reduced harsh bumps & steep off-road ruts)
const base=(x,z)=>{
  const rolling=warpedFbm2D(x*0.0075,z*0.0075,{octaves:3,lacunarity:2.0,gain:0.46,warpStrength:0.52,warpFreq:0.85,seed:13});
  const detail=fbm2D(x*0.020,z*0.020,{octaves:2,lacunarity:2.0,gain:0.42,seed:71});
  const ridge=ridgedNoise2D(x*0.010,z*0.010,{octaves:2,lacunarity:2.0,gain:0.45,seed:149});
  const hills=
    hill(x,z,-110,-120,26,3400)+
    hill(x,z,120,-260,52,6400)+
    hill(x,z,-335,35,34,4600)+
    hill(x,z,40,-190,20,2100);
  const peakSculpt=Math.max(0,hills-8)*(ridge-0.42)*0.26;
  const dist=Math.hypot(x,z);
  const rim=Math.max(0,dist-330)*(0.25+ridge*0.12);
  return 5+rolling*6.2+detail*0.72+hills+peakSculpt+rim;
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
 return mix(h,y,sm((28-rd)/18))}
const N=isLowEnd?96:(isMobile?112:128),S=840,G=[];for(let j=0;j<=N;j++)for(let i=0;i<=N;i++)G.push(H(i*S/N-S/2,j*S/N-S/2));
// Exact Three.js PlaneGeometry triangle height interpolation (diagonal from (i,j+1) to (i+1,j))
// Eliminates bilinear-vs-triangle mismatch across steep slopes and mountain ridges!
function hAt(x,z){
  const u=clamp((x+S/2)/S*N,0,N-.001),w=clamp((z+S/2)/S*N,0,N-.001);
  const i=u|0,j=w|0,fx=u-i,fz=w-j,k=j*(N+1)+i;
  const hA=G[k],hB=G[k+1],hC=G[k+N+1],hD=G[k+N+2];
  if(fx+fz<=1)return hA+(hB-hA)*fx+(hC-hA)*fz;
  return hD+(hC-hD)*(1-fx)+(hB-hD)*(1-fz);
}

const ROAD_HALF_W=5.6;
// Dense forest speckled soil terrain smoothly blended into warm packed dirt trails (matching dense-forest-terrain.glb)
const tg=new T.PlaneGeometry(S,S,N,N);tg.rotateX(-Math.PI/2);
const P=tg.attributes.position,col=[];
const terrainAO=computeHeightFieldAO(G,N,S/N,1.45,0.68);
for(let i=0;i<P.count;i++){
  const x=P.getX(i),z=P.getZ(i),h=G[i];
  P.setY(i,h);
  const slope=Math.hypot(hAt(x+3,z)-hAt(x-3,z),hAt(x,z+3)-hAt(x,z-3))/6;
  const micro=fbm2D(x*0.07,z*0.07,{octaves:2,seed:419});
  const rdDist=near(x,z)[0];
  const trail=computeTerrainTrailColor(rdDist,ROAD_HALF_W);
  // Multi-tone lush vegetated ground palette (zero extra triangles: grass mottling, sunlit olive meadow, cool fern shade & warm shoulder soil)
  const macro=fbm2D(x*0.017+micro*0.14,z*0.017-micro*0.12,{octaves:2,seed:613});
  const turfPatch=fbm2D(x*0.095-micro*0.2,z*0.095+micro*0.18,{octaves:2,seed:911});
  const meadowMask=nSmooth((rdDist-ROAD_HALF_W+0.35)/2.4)*(1-nSmooth((slope-0.44)/0.28))*nSmooth((h-WATER-0.3)/1.4)*(1-nSmooth((h-14.5)/4.8))*(0.80+micro*0.20);
  const mWarm=nClamp(macro*0.5+0.5,0,1);
  const mMoss=nSmooth((micro-0.12)/0.55);
  const mBlade=nClamp(turfPatch*0.5+0.5,0,1);
  const vegR=mix(mix(0.055,0.165,mWarm),0.21,mMoss*0.36)*(0.90+mBlade*0.22);
  const vegG=mix(mix(0.38,0.58,mWarm),0.54,mMoss*0.30)*(0.88+mBlade*0.24);
  const vegB=mix(mix(0.055,0.115,mWarm),0.10,mMoss*0.28)*(0.90+mBlade*0.16);
  const trR=mix(trail.r,trail.r*0.88,1-meadowMask)*(0.95+mBlade*0.10),trG=mix(trail.g,trail.g*0.76,1-meadowMask)*(0.95+mBlade*0.10),trB=mix(trail.b,trail.b*0.58,1-meadowMask)*(0.95+mBlade*0.08);
  const rGrass=mix(trR,vegR,meadowMask*0.94),gGrass=mix(trG,vegG,meadowMask*0.94),bGrass=mix(trB,vegB,meadowMask*0.94);
  const shoreDark=1-nSmooth((h-WATER-0.1+micro*0.35)/1.5);
  const slopeDark=nSmooth((slope-0.55)/0.38)*0.24;
  const canopyShade=1-nSmooth((0.18-macro)/0.45)*meadowMask*0.24;
  const shade=(1+micro*0.09)*canopyShade*(1-shoreDark*0.26)*(1-slopeDark*0.85)*(0.18+terrainAO[i]*0.82);
  const snowAlt=nSmooth((h-15.5+micro*1.8)/5.5);
  const snowSlope=1-nSmooth((slope-0.52)/0.30)*0.78;
  const snowVert=snowAlt*snowSlope;
  const vr=mix(rGrass,0.82,snowVert),vg=mix(gGrass,0.86,snowVert),vb=mix(bGrass,0.90,snowVert);
  const ny=1.0/Math.hypot(slope,1.0);
  const cliffRock=nSmooth((0.86-ny+macro*0.09)/0.16)*(1-snowVert)*0.82;
  const rockShade=(0.82+micro*0.18)*(0.20+terrainAO[i]*0.80);
  col.push(mix(vr*shade,0.27*rockShade,cliffRock),mix(vg*shade,0.25*rockShade,cliffRock),mix(vb*shade,0.22*rockShade,cliffRock));
}
const valleyTerrainColArr=new Float32Array(col);tg.setAttribute('color',new T.BufferAttribute(valleyTerrainColArr,3));ensureUV2(tg);tg.computeVertexNormals();
const landMat=new T.MeshLambertMaterial({
  color:0xffffff,
  vertexColors:true,
});
applyGroundDetail(landMat);
const valleyTerrain=createChunkedTerrain(scene,tg,landMat,{
  N,S,tiles:8,receiveShadow:false,maxDist:860,
});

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
  fogColor:FOG_COLOR,fogDensity:FOG_DENSITY,
  reflWidth:isLowEnd?64:(isMobile?96:192),
  reflHeight:isLowEnd?36:(isMobile?54:108),
  segments:isLowEnd?24:(isMobile?32:96),
  depthRes:isLowEnd?128:256,
  mobileFast:isMobile||isLowEnd,
});
const waterFX=new WaterFX(scene,WATER);
const _jeepVel=new T.Vector3();

const postMat=woodMat(FOREST_GRADE.base);
const solid=[],dm=new T.Object3D(),tintC=new T.Color(),_up=new T.Vector3(0,1,0),_nrm=new T.Vector3(),_bEuler=new T.Euler();
const damagedObjects=[];
const activeCollapses=[];
const destructibleStructures=[];
// Pooled 3D snapping tree branches (forked wooden limb + leafy twig cluster pushed & rolled by vehicle OBB)
const BRANCH_POOL_N=isLowRam?20:34;
const branchMainGeo=new T.CylinderGeometry(0.055,0.095,1.45,5).rotateZ(Math.PI/2);
const branchTwigGeo=new T.CylinderGeometry(0.025,0.048,0.68,5).rotateZ(0.85).translate(0.35,0.22,0.08);
const branchBarkMat=new T.MeshLambertMaterial({color:0x4b3420});
const branchLeafMat=new T.MeshLambertMaterial({color:0x3c762b,side:T.DoubleSide});
applyStableLambertFoliageShader(branchLeafMat,{backDiffuse:0.74,backIndirect:0.84});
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
function startObstacleCollapse(o,dirX,dirZ,impactSpeed,broken){
  if(!o||o.type==='rock'||o.type==='cairn')return;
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
  o.hp=1;o.broken=false;o.hitCooldown=0;o.branchesBroken=0;o.branchCooldown=0;o.leafCooldown=0;o.cBody=null;o.capV=null;o.capRet=null;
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
  if(!o||o.type==='rock'||o.type==='cairn')return;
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
 if(!treeAsset||!treeAsset.barkGeo)return;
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
   if(h<-.6||h>23||!clear(x,z,minRoadDist)||Math.hypot(x,z-124)<13.5)continue;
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
 const layerList=[[treeAsset.barkGeo,treeAsset.barkMat]];
 if(treeAsset.leafGeo&&treeAsset.leafMat)layerList.push([treeAsset.leafGeo,treeAsset.leafMat]);
 rawChunks.forEach(rc=>{
   const cnt=rc.items.length;if(!cnt)return;
   const ms=layerList.map(([geo,mat],li)=>{
     const m=new T.InstancedMesh(geo,mat,cnt);
     m.castShadow=false;m.receiveShadow=(li===0);
     if(li===1&&treeAsset.depthMat)m.customDepthMaterial=treeAsset.depthMat;
     m.frustumCulled=false;
     m.visible=false;
     scene.add(m);
     return m;
   });
   const midMesh=new T.InstancedMesh(treeAsset.lodGeo,treeAsset.lodMat,cnt);
   midMesh.castShadow=false;midMesh.receiveShadow=false;midMesh.frustumCulled=false;
   midMesh.visible=true;
   scene.add(midMesh);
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
     if(r*it.sW>.46){
       solid.push({x:it.x,z:it.z,r:Math.min(1.85,r*it.sW),canopyBaseY:it.h+Math.max(2.6,it.sH*2.9),maxBranches:2,branchesBroken:0,type:matType,permanent:true,hp:1,broken:false,ms,midMesh,idx:i,h:it.h,s:it.sW,sW:it.sW,sH:it.sH,rotY:it.rotY,origTint:[it.tR,it.tG,it.tB]});
     }
   }
   ms.forEach(m=>{m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true});
   midMesh.instanceMatrix.needsUpdate=true;if(midMesh.instanceColor)midMesh.instanceColor.needsUpdate=true;
   const cy=(rc.minY+rc.maxY)*0.5+8.0;
   const rad=Math.hypot(gridSize*0.74,(rc.maxY-rc.minY)*0.5)+18.0;
   const sphere=new T.Sphere(new T.Vector3(rc.cx,cy,rc.cz),rad);
   streamChunks.push({cx:rc.cx,cz:rc.cz,sphere,nearMeshes:ms,shadowMeshes:[],midMesh,lod:LOD_MID,alwaysMid:false});
 });
}

const mossyRockMat=new T.MeshLambertMaterial({color:0x7c7e74});

const qScale=isLowEnd?0.56:(isMobile?0.84:1.0);
const stoneModels=envModels.stones||[];
// Legacy GLB cutout/impostor trees removed so driving surroundings never morph or flicker between
// mismatched tree models — all trees render via the unified opaque scalloped pine field below.

// ── Dense-forest tall layered pines, crossed low & 3/4-car-height ferns, rocks & fallen logs ──
const stonePts=[];
const edgeRng=createRng(2107);
const er=(a,b)=>a+edgeRng()*(b-a);
const puddleMat=new T.MeshPhongMaterial({
  map:puddleMap,color:0x3b2f24,specular:0x99aabb,shininess:104,
  transparent:true,opacity:0.78,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,
});
const puddleGeo=new T.CircleGeometry(0.5,18);puddleGeo.rotateX(-Math.PI/2);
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
    if(i%10===0&&(Math.abs(p.z-riverZ(p.x))<82||Math.abs(p.x-streamX(p.z))<56||sh<WATER+2.10)&&sh>WATER+0.12){
      const px=p.x+nx*er(-1.5,1.5),pz=p.z+nz*er(-1.5,1.5);
      puddlePts.push({x:px,z:pz,h:hAt(px,pz)+0.028,s:er(2.4,4.2),sY:1});
    }
  }
});
const valleyDenseSpec=generateDenseForestScatterSpecs({
  bounds:[-385,385,-385,385],
  waterLevel:WATER,
  minAboveWater:0.12,
  maxAlt:21,
  roadHalfW:ROAD_HALF_W,
  hAt,
  roadDistAt:(x,z)=>near(x,z)[0],
  skipPoint:(x,z)=>Math.hypot(x,z-124)<8.5,
  densityScale:isLowEnd?0.84:(isMobile?0.94:1.0),
  pineStep:isLowEnd?8.2:(isMobile?7.5:6.8),
  fernSmallStep:isLowEnd?3.6:(isMobile?3.2:2.6),
  fernTallStep:isLowEnd?6.4:(isMobile?5.6:4.8),
  rockStep:13.0,
  logStep:19.5,
  maxPines:isLowEnd?820:(isMobile?1050:1350),
  maxFernsSmall:isLowEnd?220:(isMobile?320:460),
  maxFernsTall:isLowEnd?140:(isMobile?200:280),
  maxGrassTufts:isLowEnd?180:(isMobile?280:420),
  maxShrubs:isLowEnd?260:(isMobile?360:520),
  maxRocks:isLowEnd?180:(isMobile?240:300),
  maxLogs:isLowEnd?70:(isMobile?95:125),
  roadsideDensity:0.72,
  seed:7103,
});
// Bake directional tree canopy shadows + shrub/rock contact AO directly into terrain vertex colors (0 ms runtime GPU cost!)
bakeTreeShadowAOIntoGrid(valleyTerrainColArr,{
  N,S,
  trees:[...valleyDenseSpec.pines,...solid.filter(o=>o.type==='pine'||o.type==='broadleaf')],
  sunDir,
  baseShadowRadius:5.8,
  shadowStrength:0.56,
  contactRadius:2.6,
  contactStrength:0.48,
  minFactor:0.26,
});
bakeContactAOIntoGrid(valleyTerrainColArr,{
  N,S,
  items:[...(valleyDenseSpec.shrubs||[]),...(valleyDenseSpec.rocks||[])],
  baseRadius:2.1,
  strength:0.30,
  minFactor:0.44,
});
valleyTerrain.applyBakedColors(valleyTerrainColArr);
mountMeadowGrass(scene,{h:hAt,road:(x,z)=>near(x,z)[0],half:ROAD_HALF_W,water:WATER,lo:isLowEnd,mob:isMobile});
const valleyDenseField=mountDenseForestChunkedWorld(scene,{
  denseAssets:envModels.denseTerrain,
  spec:valleyDenseSpec,
  hAt,
  solid,
  chunkSize:72,
  pineLodDist:isLowEnd?68:(isMobile?84:115),
  pineDist:isLowEnd?640:(isMobile?760:850),
  fernSmallDist:isLowEnd?58:(isMobile?76:118),
  fernTallDist:isLowEnd?80:(isMobile?106:156),
  grassDist:isLowEnd?48:(isMobile?64:102),
  shrubDist:isLowEnd?88:(isMobile?120:190),
  propDist:isLowEnd?100:(isMobile?130:200),
  registerSolidLogs:true,
  stoneModels,
  castSh:false,
  isMobile:isMobile||isLowEnd,
  singleBatch:false,
});
if(puddlePts.length){
  const pInst=new T.InstancedMesh(puddleGeo,puddleMat,puddlePts.length);
  const _pdm=new T.Object3D();
  for(let i=0;i<puddlePts.length;i++){
    const pt=puddlePts[i];
    _pdm.position.set(pt.x,pt.h+0.01,pt.z);
    _pdm.rotation.set(0,i*1.7,0);
    _pdm.scale.set(pt.s,1,pt.s);
    _pdm.updateMatrix();
    pInst.setMatrixAt(i,_pdm.matrix);
  }
  pInst.instanceMatrix.needsUpdate=true;
  pInst.matrixAutoUpdate=false;
  pInst.frustumCulled=false;
  scene.add(pInst);
}
// Single-batch static instanced props across the whole map
const valleyProps=createStaticEnvProps(scene,{
  curves,
  hAt,
  roadDistAt:(x,z)=>near(x,z)[0],
  roadHalfW:ROAD_HALF_W,
  waterLevel:WATER,
  waterDistAt:(x,z)=>Math.min(Math.abs(z-riverZ(x)),Math.abs(x-streamX(z)),...lakes.map(([a,b,r])=>Math.max(0,Math.hypot(x-a,z-b)-r))),
  waterCenters:lakes,
  worldHalf:330,
  stoneModels,
  solid,
  isLowEnd,
  isMobile,
  seed:9013,
  singleBatch:false,
});
const rockSlots=computeCuratedPlacements({
  count:Math.round(420*qScale),seed:2213,bounds:[-330,330,-330,330],
  clusters:[{x:-125,z:-115,r:48},{x:165,z:-145,r:52},{x:-240,z:25,r:45},{x:215,z:95,r:42}],
  clusterShare:0.62,lo:0.42,hi:2.4,aspectSpread:0.15,
});
const rgSlots=computeCuratedPlacements({
  count:Math.round(280*qScale),seed:2287,bounds:[105,275,-245,-75],
  clusters:[{x:186,z:-150,r:56},{x:148,z:-215,r:44}],
  clusterShare:0.78,lo:0.5,hi:2.6,aspectSpread:0.18,
});
const riverBoulderRng=createRng(2347);
const rbr=(a,b)=>a+riverBoulderRng()*(b-a);
const allValleyStoneItems=[];
for(let i=0;i<stonePts.length;i++){
  const st=stonePts[i];
  allValleyStoneItems.push({x:st.x,z:st.z,tone:0.96,isTall:false});
}
for(let i=0;i<rockSlots.length;i++){
  const s=rockSlots[i];
  if(hAt(s.x,s.z)<WATER+0.12||near(s.x,s.z)[0]<4.6)continue;
  allValleyStoneItems.push({x:s.x,z:s.z,tone:0.94,isTall:(i%14===0)});
}
for(let i=0;i<rgSlots.length;i++){
  const s=rgSlots[i];
  if(hAt(s.x,s.z)<WATER+0.12||near(s.x,s.z)[0]<4.6)continue;
  allValleyStoneItems.push({x:s.x,z:s.z,tone:0.95,isTall:(i%11===0)});
}
const riverStoneTarget=Math.round(330*qScale);
for(let i=0;i<riverStoneTarget*5&&allValleyStoneItems.length<stonePts.length+rockSlots.length+rgSlots.length+riverStoneTarget;i++){
  const rx=riverBoulderRng()<0.72?rbr(-335,335):null;
  const x=rx!==null?rx:streamX(rbr(-315,315))+rbr(-15,15);
  const z=rx!==null?riverZ(rx)+rbr(-20,20):rbr(-315,315);
  if(near(x,z)[0]<4.8||hAt(x,z)<WATER-0.15)continue;
  allValleyStoneItems.push({x,z,tone:0.88,isTall:(i%18===0)});
}
// Apex marker spots (formerly stacked cairns) & R3 NE switchback spots (formerly procedural boulders)
[[13,30],[-8,30],[186,-122],[202,-128],[124,-256],[142,-256],[-248,58],[-230,68],[86,-102],[0,-128],
 [172,-96],[184,-108],[204,-136],[178,-156],[198,-172],[168,-212],[150,-234]].forEach(([kx,kz])=>{
  if(near(kx,kz)[0]<4.4||hAt(kx,kz)<WATER+0.2)return;
  allValleyStoneItems.push({x:kx,z:kz,tone:0.96,isTall:true,targetH:0.85});
});
const valleyFixedStones=mountEqualCountFixedStones(scene,{
  stoneModels,
  items:allValleyStoneItems,
  hAt,
  seed:2401,
  vehicleClearance:0.44,
  lowMinH:0.12,
  lowMaxH:0.32,
  tallMinH:0.56,
  tallMaxH:1.25,
  embedRatio:0.24,
  maxFootprint:2.6,
  castShadow:false,
  receiveShadow:false,
  tintSpread:0.12,
  solid,
  singleBatch:false,
});

// Realistic Kashmir timber-and-stone alpine chalet cottages
const winLitMat=new T.MeshLambertMaterial({color:0xffe4b3,emissive:0xffb85c,emissiveIntensity:1.18});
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
  const fMat=furrowMat(i%2?0x594530:0x4b3b29);
  const segH=0.68+i*0.34;
  for(let k=-12.5;k<=12.5;k+=5.0){
    const sx=98+k,sy=hAt(sx,z);
    if(near(sx,z)[0]<11.5)continue;
    const ts=buildDestructibleTerraceSegment(scene,sx,z,sy,segH,fMat,terraceStoneMat,!isLowRam&&i===0);
    ts.record.struct=ts;
    destructibleStructures.push(ts);
    solid.push(ts.record);
  }
}
// Multiple rich destructible roadside props aligned mathematically to actual road curves & pull-offs!
const propWoodLight=woodMat(FOREST_GRADE.light),propWoodDark=woodMat(FOREST_GRADE.dark);
const barrelRedMat=new T.MeshLambertMaterial({color:0xb83222});
const barrelMetalMat=new T.MeshPhongMaterial({color:0x4b5862,specular:0x8899aa,shininess:64});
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

const rgRockMat=rockMat(0x6e6962); // Legacy cairns & rock-garden boulders replaced above by fixed equal-count stone-collection.glb

// multi-tier destructible mountain temple flanking the Snow Temple crest on R3
{
  const x=132,z=-268,y=hAt(x,z);
  addBuildingAO(x,z,14,14);
  const ts=buildDestructibleTemple(scene,x,z,y,{rockMat,brassRoofMat,castSh:!isLowRam});
  ts.record.struct=ts;
  destructibleStructures.push(ts);
  solid.push(ts.record);
}
// Prayer-flag arches oriented strictly PERPENDICULAR to the actual road tangent (batched into 2 InstancedMeshes!)
const ropeMat=new T.LineBasicMaterial({color:0x362a21});
const archFlagPalette=[0x2a6fd1,0xffffff,0xd1372a,0x2a9a4a,0xf2c12e];
const archFlagSpecs=[],archPostSpecs=[];
for(const[ax,az]of[[0,128],[0,-138],[132,-248],[-124,-148]]){
  const fr=closestRoadFrame(ax,az);
  const y=hAt(fr.px,fr.pz)+6.2,ropePts=[];
  const px=fr.nx,pz=fr.nz;
  for(let i=-9;i<=9;i++)ropePts.push(new T.Vector3(fr.px+px*i,y+i*i*.025+0.42,fr.pz+pz*i));
  scene.add(new T.Line(new T.BufferGeometry().setFromPoints(ropePts),ropeMat));
  for(let i=-8;i<=8;i++){
    archFlagSpecs.push({x:fr.px+px*i,y:y+i*i*.025,z:fr.pz+pz*i,yaw:fr.yaw,col:archFlagPalette[(i+10)%5]});
  }
  for(const s of[-9,9])archPostSpecs.push({x:fr.px+px*s,y:y-2,z:fr.pz+pz*s});
}
if(archFlagSpecs.length){
  const flagInst=new T.InstancedMesh(new T.BoxGeometry(.6,.8,.045),clothMat(0xffffff),archFlagSpecs.length);
  for(let i=0;i<archFlagSpecs.length;i++){
    const f=archFlagSpecs[i];
    dm.position.set(f.x,f.y,f.z);dm.rotation.set(0,f.yaw,0);dm.scale.set(1,1,1);dm.updateMatrix();
    flagInst.setMatrixAt(i,dm.matrix);
    flagInst.setColorAt(i,tintC.setHex(f.col));
  }
  flagInst.instanceMatrix.needsUpdate=true;
  if(flagInst.instanceColor)flagInst.instanceColor.needsUpdate=true;
  flagInst.matrixAutoUpdate=false;
  scene.add(flagInst);
}
if(archPostSpecs.length){
  const archPostInst=new T.InstancedMesh(new T.BoxGeometry(.24,9,.24),woodMat(0x523726),archPostSpecs.length);
  for(let i=0;i<archPostSpecs.length;i++){
    const p=archPostSpecs[i];
    dm.position.set(p.x,p.y,p.z);dm.rotation.set(0,0,0);dm.scale.set(1,1,1);dm.updateMatrix();
    archPostInst.setMatrixAt(i,dm.matrix);
  }
  archPostInst.instanceMatrix.needsUpdate=true;
  archPostInst.matrixAutoUpdate=false;
  scene.add(archPostInst);
}
// Photorealistic multi-sheet cascading GLSL waterfall off the western cliff into the stream
const fall=new T.BufferGeometry(),fw=[];for(let i=0;i<(isLowEnd?180:360);i++)fw.push(rnd(-3.6,3.6),rnd(0,1),rnd(-1.6,1.6));fall.setAttribute('position',new T.Float32BufferAttribute(fw,3));
const fx0=streamX(40)-11,cliffGeo=new T.DodecahedronGeometry(11,0);
const cliff=add(scene,cliffGeo,mossyRockMat,fx0-9,hAt(fx0,40)+6,40);solid.push({x:fx0-9,z:40,r:11,type:'cliff',hp:1,broken:false,mesh:cliff,py:cliff.position.y});
const valleyWfMat=createWaterfallShaderMaterial({fogColor:FOG_COLOR,fogDensity:FOG_DENSITY,speed:3.8});
const wfHeight=Math.max(12,cliff.position.y+6-WATER);
for(let wi=0;wi<3;wi++){
  const wSheet=new T.Mesh(new T.PlaneGeometry(5.6+wi*1.6,wfHeight),valleyWfMat);
  wSheet.position.set(fx0+1.6+wi*0.45,WATER+wfHeight*0.5,40+(wi-1)*0.95);
  wSheet.rotation.y=Math.PI/2+(wi-1)*0.11;
  scene.add(wSheet);
}
const valleyDropMat=new T.ShaderMaterial({
  uniforms:{uTime:valleyWfMat.uniforms.uTime},
  vertexShader:`uniform float uTime;void main(){vec3 p=position;p.y=mod(p.y-uTime*2.8,1.0);vec4 mv=modelViewMatrix*vec4(p,1.0);gl_PointSize=clamp(200.0/max(-mv.z,0.5),1.5,16.0);gl_Position=projectionMatrix*mv;}`,
  fragmentShader:`void main(){float d=length(gl_PointCoord-0.5);if(d>0.5)discard;gl_FragColor=vec4(0.933,0.980,1.0,(1.0-d*2.0)*0.55);}`,
  transparent:true,depthWrite:false,
});
const drops=new T.Points(fall,valleyDropMat);drops.position.set(fx0+2.4,WATER,40);drops.scale.y=cliff.position.y+6;drops.rotation.y=Math.PI/2;scene.add(drops);

// Distant Himalayan peaks are now baked into the 5:30 PM HDRI skybox (zero triangle cost & zero fog clipping!)
const valleySignposts=[];
[['Village',0,128],['River Ford',6,30],['Blue Lake',88,-112],['East Hamlet',232,72],['Deep Jungle',-144,242],['Rock Garden',194,-124],['Snow Temple',132,-248],['Waterfall Cliff',-238,56]].forEach(([n,x,z])=>{
 const fr=closestRoadFrame(x,z),sx=fr.px+fr.nx*6.5,sz=fr.pz+fr.nz*6.5,y=hAt(sx,sz),g=new T.Group();
 box(g,.25,6.8,.25,woodMat(0x5b3d2a),0,3.4,0);const f=sign(n,'#5e1a12','#dfc38c',5,1.2);f.position.set(0,6.6,0.135);const fb=new T.Mesh(f.geometry,f.material);fb.rotation.y=Math.PI;fb.position.set(0,6.6,-0.135);g.add(f,fb);
 g.position.set(sx,y,sz);g.rotation.y=fr.yaw;scene.add(g);
 valleySignposts.push({g,sphere:new T.Sphere(new T.Vector3(sx,y+3.5,sz),4.5)});
});

// Per-level Valley dynamic course pool (sharp-turn chevron arrows + escalating stage chicane props)
const vChevCanvas=document.createElement('canvas');vChevCanvas.width=128;vChevCanvas.height=128;
{const cg=vChevCanvas.getContext('2d');cg.fillStyle='#1f1613';cg.fillRect(0,0,128,128);cg.strokeStyle='#ffd54f';cg.lineWidth=6;cg.strokeRect(4,4,120,120);cg.fillStyle='#f2b92e';cg.beginPath();cg.moveTo(32,24);cg.lineTo(96,64);cg.lineTo(32,104);cg.lineTo(52,64);cg.closePath();cg.fill();}
const vChevTex=new T.CanvasTexture(vChevCanvas);vChevTex.encoding=T.sRGBEncoding;
const vChevMat=new T.MeshLambertMaterial({map:vChevTex,emissive:new T.Color(0x3a2804),emissiveIntensity:0.35});
const vChevPostGeo=new T.CylinderGeometry(0.06,0.08,1.5,5).translate(0,0.75,0);
const vChevBrdGeo=new T.BoxGeometry(1.15,0.78,0.08);
const valleyChevronPool=Array.from({length:30},()=>{
  const g=new T.Group(),pst=new T.Mesh(vChevPostGeo,postMat),brd=new T.Mesh(vChevBrdGeo,vChevMat);
  brd.position.set(0,1.55,0);g.add(pst,brd);g.visible=false;scene.add(g);
  return{g,brd,active:false,sphere:new T.Sphere(new T.Vector3(),2.2)};
});
const vDynLogGeo=new T.CylinderGeometry(0.32,0.42,2.4,7).rotateZ(Math.PI/2).translate(0,0.32,0);
const vDynCrateGeo=new T.BoxGeometry(1.15,1.05,1.15).translate(0,0.52,0);
const vDynBarrelGeo=new T.CylinderGeometry(0.42,0.42,1.05,8).translate(0,0.52,0);
const valleyDynPool=Array.from({length:26},(_,di)=>{
  const g=new T.Group();
  const sm=stoneModels.length?stoneModels[di%stoneModels.length]:null;
  const mBoulder=sm?new T.Mesh(sm.geometry,sm.material):new T.Group();
  if(sm){const sc=0.32/Math.max(0.18,sm.height||1.0);mBoulder.scale.setScalar(sc);mBoulder.position.y=-0.06;}
  const mLog=new T.Mesh(vDynLogGeo,propWoodDark);
  const mCrate=new T.Mesh(vDynCrateGeo,propWoodLight);
  const mBarrel=new T.Mesh(vDynBarrelGeo,barrelRedMat);
  g.add(mBoulder,mLog,mCrate,mBarrel);g.visible=false;scene.add(g);
  return{g,mBoulder,mLog,mCrate,mBarrel,active:false,sphere:new T.Sphere(new T.Vector3(),2.4)};
});
const valleyDynSolid=[];
const valleyActiveObstacles=[...solid];
function configureValleyCourse(level){
  valleyDynSolid.length=0;
  const spec=buildLevelCourseSpec(level,curves,hAt,WATER,{roadHalfW:ROAD_HALF_W});
  for(let i=0;i<valleyChevronPool.length;i++){
    const slot=valleyChevronPool[i],ch=spec.chevrons[i];
    if(!ch){slot.active=false;slot.g.visible=false;continue;}
    slot.active=true;slot.g.visible=true;slot.g.position.set(ch.x,ch.y,ch.z);slot.g.rotation.set(0,ch.yaw,0);
    slot.brd.scale.x=ch.dirSign<0?-1:1;
    slot.sphere.center.set(ch.x,ch.y+1.0,ch.z);
  }
  for(let i=0;i<valleyDynPool.length;i++){
    const slot=valleyDynPool[i],hz=spec.hazards[i];
    if(!hz){slot.active=false;slot.g.visible=false;continue;}
    slot.active=true;slot.g.visible=true;slot.g.position.set(hz.x,hz.y,hz.z);slot.g.rotation.set(0,hz.yaw,0);slot.g.scale.setScalar(hz.scale);
    slot.sphere.center.set(hz.x,hz.y+0.8,hz.z);
    slot.mBoulder.visible=hz.kind==='boulder';
    slot.mLog.visible=hz.kind==='log';
    slot.mCrate.visible=hz.kind==='crate';
    slot.mBarrel.visible=hz.kind==='barrel';
    if(hz.kind!=='boulder')valleyDynSolid.push({x:hz.x,z:hz.z,r:hz.r,type:hz.physType,hp:1,broken:false,mesh:slot.g,py:hz.y,origRotY:hz.yaw,origScale:hz.scale});else valleyDynSolid.push({x:hz.x,z:hz.z,r:Math.max(0.28,hz.r*0.72),height:Math.max(0.20,0.34*hz.scale),type:'rock',permanent:true,fixedTerrain:true,hp:1,broken:false,mesh:slot.g,py:hz.y,origRotY:hz.yaw,origScale:hz.scale});
  }
  valleyActiveObstacles.length=0;
  for(let i=0;i<solid.length;i++)valleyActiveObstacles.push(solid[i]);
  for(let i=0;i<valleyDynSolid.length;i++)valleyActiveObstacles.push(valleyDynSolid[i]);
  physQuery.obstacleGrid=buildObstacleGrid(valleyActiveObstacles,18);
  return spec;
}

// Exact surface height query matching rendered PlaneGeometry triangles, piecewise-linear road crown & non-negative bumps
const waterDepthAt=(px,pz)=>Math.max(0,WATER-Math.max(hAt(px,pz),WATER-1.25));
function isValleyMudAt(px,pz,th){
  if(th>=WATER-0.25&&th<WATER+0.92)return true;
  for(let i=0;i<puddlePts.length;i++){
    const p=puddlePts[i];
    const r=p.s*0.58;
    const dx=px-p.x,dz=pz-p.z;
    if(dx*dx+dz*dz<r*r)return true;
  }
  return false;
}
function surfaceAt(px,pz,py){
  if(py>20)return'snow';
  const th=hAt(px,pz);
  if(isValleyMudAt(px,pz,th))return'mud';
  const rd=near(px,pz)[0];
  if(rd<=ROAD_HALF_W+1.2)return'road';
  if(rd<=ROAD_HALF_W+6.5)return'gravel';
  if(rocky(px,pz)>0.62)return'rocky';
  return'grass';
}
const gnd=(px,pz)=>{
  const th=Math.max(hAt(px,pz),WATER-1.15);
  const rd=near(px,pz)[0];
  const rough=rocky(px,pz);
  const bump=Math.max(0,fbm2D(px*0.32,pz*0.32,{octaves:2,lacunarity:2.0,gain:0.45,seed:404}));
  // Smooth micro-relief so driving anywhere feels planted & silky smooth with zero jitter
  const offRoadBump=bump*(.004+.016*rough);
  if(rd<=ROAD_HALF_W+1.2){
    const shoulderBlend=rd<=ROAD_HALF_W?1:1-sm((rd-ROAD_HALF_W)/1.2);
    return th+Math.max(0.014*shoulderBlend,offRoadBump*(1-shoulderBlend));
  }
  return th+offRoadBump;
};

// Isolate Era 1 Himalayan Valley objects into valleyGroup so Era 2 Dense Forest toggles cleanly in 1 draw-call check!
const valleyGroup=new T.Group();
const _sharedSceneSet=new Set([hemiLight,sun,skyDome,...branchPool.map(b=>b.m)]);
scene.children.slice().forEach(obj=>{
  if(!_sharedSceneSet.has(obj))valleyGroup.add(obj);
});
scene.add(valleyGroup);

const forestMap=createDenseForestMap(scene,{
  isMobile,isLowRam,isSoftwareGl,maxAniso,sunDir,
  puddleMap,stoneModels,
  envModels,
  fogDensity:FOG_DENSITY,ensureUV2,
});
forestMap.physQuery.activeCollapses=activeCollapses;

const baseJeep=createRealisticJeep(scene,0xe05a1b,'12');scene.add(sun.target);
baseJeep.setEnvironmentState(0,0.16);
const cockpitInterior=createCockpitInterior();
const [extraVehicles]=await Promise.all([
  loadExtraVehicles(scene,{maxAniso,isLowEnd,isMobile}),
  cockpitInterior.loadSuvCockpit(),
]);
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
let cameraMode='chase';
try{if(localStorage.getItem('kr_cam_mode')==='interior')cameraMode='interior'}catch(_){}
function syncCockpitGlass(veh,isInterior){
  if(!veh)return;
  if(veh.glassMat){
    if(veh._origGlassOp==null)veh._origGlassOp=veh.glassMat.opacity;
    if(veh._origGlassSide==null)veh._origGlassSide=veh.glassMat.side;
    veh.glassMat.opacity=isInterior?0.08:veh._origGlassOp;
    veh.glassMat.side=isInterior?THREE.FrontSide:veh._origGlassSide;
  }
  // Keep the real car hood, fenders, A-pillars & mirrors visible! Only hide static placeholder cabin seats/wheel (and buggy canopy shell)
  if(veh.body){
    const hidePartsForBuggy=veh.id==='buggy'&&veh.parts?new Set([veh.parts.roof,veh.parts.cabin,veh.parts.hood]):null;
    const ch=veh.body.children;
    for(let i=0;i<ch.length;i++){
      const c=ch[i];
      if(c===cockpitInterior.root||c.name==='cockpitInterior'||c.name==='shadowProxy')continue;
      const shouldHide=Boolean((c.userData&&c.userData.exteriorCabinOnly)||(hidePartsForBuggy&&hidePartsForBuggy.has(c)));
      if(isInterior&&shouldHide){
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
  const isFlagshipVisible=activeVehicleId==='flagship';
  cockpitInterior.root.visible=showInt||isFlagshipVisible;
  if(cockpitInterior.setInteriorView)cockpitInterior.setInteriorView(showInt);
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
const _intBodyQuat=new THREE.Quaternion();
const _intLeanQuat=new THREE.Quaternion();
const _intLeanEuler=new THREE.Euler(0,0,0,'YXZ');

let _headBobY=0,_headLeanPitch=0,_headLeanRoll=0,_prevSpdForG=0,_prevSteerForG=0;
let _lastRollSfxAt=0,_lastDashKmh=-1,_lastDashGear='',_lastDashRpm='',_lastDashOdo='',_lastDashTrip='';
let _wasFlippedPrompt=false;

const jeepAOMat=contactAOMat.clone();
jeepAOMat.opacity=0.56;
const jeepAO=new T.Mesh(contactAOGeo,jeepAOMat);jeepAO.visible=true;jeepAO.scale.set(3.2,1,5.2);scene.add(jeepAO);
const wheelAOs=['FL','FR','RL','RR'].map(()=>{
  const wm=contactAOMat.clone();wm.opacity=0.68;
  const m=new T.Mesh(contactAOGeo,wm);m.scale.set(0.78,1,1.12);scene.add(m);
  return{m,mat:wm};
});
const _aoQuat=new T.Quaternion();
const _aoYawQuat=new T.Quaternion();
const _aoUp=new T.Vector3(0,1,0);
const _aoNrm=new T.Vector3();

// Persistent 4-wheel surface-scratching tire tracks / skid marks & motion-reactive soft GLSL particles
const tracks=createTireTrackSystem(scene,{wheelOffsets:WHEEL_OFFSETS,maxSegments:isLowRam?950:(isMobile?1300:2200)});
roadParticles=createMotionParticles(scene,particleTex,{maxParticles:isLowEnd?180:(isMobile?240:720),maxPointSize:isMobile?96.0:210.0});
roadParticles.setDrawingHeight(ren.domElement.height||curTargetHeight||720);
const roadParticleState=createRoadParticleEmitterState();
const _roadWheels=[{x:0,y:0,z:0},{x:0,y:0,z:0},{x:0,y:0,z:0},{x:0,y:0,z:0}];
const _roadWheelKeys=['FL','FR','RL','RR'];
const _roadQualityMult={low:0.50,medium:isMobile?0.68:0.95,high:isMobile?0.90:1.30};
const audio=createAudioEngine();
const ads=createAdManager({
  onPauseAudio:()=>audio.setPaused(true),
  onResumeAudio:()=>{last=performance.now();audio.setPaused(false);},
});
void ads.init();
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
if(qualityBtnEl){
  qualityBtnEl.onclick=e=>{
    e.stopPropagation();
    audio.unlock();
    audio.playSwitchClick();
    const order=['low','medium','high'];
    const next=order[(order.indexOf(qualityPreset)+1)%order.length];
    applyQualityPreset(next,true);
  };
}
if(fpsBtnEl){
  fpsBtnEl.onclick=e=>{
    e.stopPropagation();
    audio.unlock();
    audio.playSwitchClick();
    const next=FPS_CAPS[(FPS_CAPS.indexOf(fpsCap)+1)%FPS_CAPS.length];
    applyFpsCap(next,true);
  };
}
document.addEventListener('visibilitychange',()=>{
  const hidden=document.hidden;
  audio.setPaused(hidden);
  if(hidden){
    if(frameId){cancelAnimationFrame(frameId);clearTimeout(frameId);frameId=0}
  }else if(!frameId){
    last=performance.now();
    nextFrameDueMs=0;
    frameId=isSoftwareGl?setTimeout(()=>loop(performance.now()),80):requestAnimationFrame(loop);
  }
});

const physQuery={
  groundAt:gnd,
  fastGroundAt:hAt,
  waterAt:(px,pz)=>hAt(px,pz)<WATER,
  waterDepthAt,
  waterSurfaceAt:(px,pz)=>reactiveWater.surfaceAtWorld(px,pz),
  surfaceAt,
  onRoadAt:(px,pz)=>!clear(px,pz,4.2),
  rockyAt:rocky,
  snowAt:(px,pz,py)=>py>20,
  obstacles:valleyActiveObstacles,
  obstacleGrid:buildObstacleGrid(valleyActiveObstacles,18),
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
    obbHalfW:car&&car.obbHalfW!==undefined?car.obbHalfW:undefined,
    obbHalfL:car&&car.obbHalfL!==undefined?car.obbHalfL:undefined,
    groundClearance:car&&car.groundClearance!==undefined?car.groundClearance:undefined,
    substeps:isMobile?4:8,
    turnRateMax:1.85,
    slideGripMin:5.2,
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
cpRing.scale.set(1,1,1);
cpOuterRing.scale.set(1,1,1);
cpPillarMat.opacity=0.22;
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
let activeGarageTab='veh';
let garageMsgTimer=null;
const anomalyFX=createAnomalyFX(T,scene);
let stageState=createStageDirectorState(currentLevel);
let stageFailReason=null;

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
  cpBeaconGroup.visible=!(stageState&&stageState.modifiers&&stageState.modifiers.beaconHidden);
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
  const baseFogCol=isForest?forestMap.fogColor:FOG_COLOR;
  const baseDensity=isForest?forestMap.fogDensity:FOG_DENSITY;
  const targetDensity=baseDensity/Math.max(0.84,lv.fogScale||1.0);
  scene.background=new T.Color(baseFogCol);
  if(skyDomeMat){
    const targetSkyTex=isForest&&forestSkyTex?forestSkyTex:hdrSkyTex;
    if(targetSkyTex&&skyDomeMat.map!==targetSkyTex){skyDomeMat.map=targetSkyTex;skyDomeMat.needsUpdate=true;}
    if(!targetSkyTex)skyDomeMat.color.setHex(baseFogCol);
  }
  hemiLight.color.setHex(CINEMATIC_HEMI_SKY);
  hemiLight.groundColor.setHex(CINEMATIC_HEMI_GROUND);
  hemiLight.intensity=isForest?0.42:0.44;
  sun.intensity=isForest?1.02:1.14;
  sun.color.setHex(CINEMATIC_SUN_COLOR);
  scene.fog.color.setHex(baseFogCol);
  scene.fog.density=targetDensity;
  reactiveWater.uniforms.uFogColor.value.setHex(baseFogCol);
  reactiveWater.uniforms.uFogDensity.value=targetDensity;
  if(forestMap.water&&forestMap.water.uniforms&&forestMap.water.uniforms.uFogColor){
    forestMap.water.uniforms.uFogColor.value.setHex(baseFogCol);
    forestMap.water.uniforms.uFogDensity.value=targetDensity;
  }
  tracks.mesh.material.uniforms.uFogColor.value.setHex(baseFogCol);
  tracks.mesh.material.uniforms.uFogDensity.value=targetDensity;
  valleyWfMat.uniforms.uFogColor.value.setHex(baseFogCol);
  valleyWfMat.uniforms.uFogDensity.value=targetDensity;
  const prof=getLevelDifficultyProfile(lv);
  physQuery.damageMult=prof.damageMult;
  physQuery.gripScale=prof.gripScale;
  physQuery.mudDrag=prof.mudDrag;
  physQuery.gravityScale=1.0;physQuery.windForceX=0;physQuery.windForceZ=0;physQuery.steerInvert=false;physQuery.speedBoostMult=1.0;
  forestMap.physQuery.damageMult=prof.damageMult;
  forestMap.physQuery.gripScale=prof.gripScale;
  forestMap.physQuery.mudDrag=prof.mudDrag;
  forestMap.physQuery.gravityScale=1.0;forestMap.physQuery.windForceX=0;forestMap.physQuery.windForceZ=0;forestMap.physQuery.steerInvert=false;forestMap.physQuery.speedBoostMult=1.0;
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
const FIXED_DT=1/60;
const _prevPose=createVehiclePose();
const _currPose=createVehiclePose();
const _renderPose=createVehiclePose();
const _physInput={gas:0,brk:0,steerTarget:0};
const _roadParticleInput={
  active:true,airborne:false,speed:0,throttle:0,braking:false,
  slip:0,slipAngle:0,surface:'road',inWater:false,
  carX:0,carY:0,carZ:0,fx:0,fz:-1,rx:1,rz:0,
  wheels:_roadWheels,groundAt:null,qualityMult:1.0,
};
const _mbRawInput={speed:0,turnRate:0,slip:0,impact:0};
const _mbParams={strength:0,panX:0,chroma:0,focalRadius:1.0};
const _navInput={dt:0,visible:false,carX:0,carZ:0,fwdX:0,fwdZ:-1,targetX:0,targetZ:0,isFinal:false};
const _trackPose={x:0,y:0,z:0,v:0,airborne:false,slip:0,slipAngle:0,braking:false,throttle:false,surface:'road'};
let _physAcc=0,_smoothSteer=0;
function snapPoseBuffers(){
  _physAcc=0;
  captureVehiclePose(_prevPose,vs);
  captureVehiclePose(_currPose,vs);
  captureVehiclePose(_renderPose,vs);
}
snapPoseBuffers();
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
let lastMapDraw=0,_lastMapX=1e9,_lastMapZ=1e9,_lastMapA=1e9,_lastMapCp=-1,_lastMapWorld='';
function drawMap(force=false,nowMs=0){
  const elapsed=nowMs-lastMapDraw;
  if(!force){
    if(elapsed<150)return;
    const still=Math.abs(vs.x-_lastMapX)<0.35&&Math.abs(vs.z-_lastMapZ)<0.35&&Math.abs(vs.a-_lastMapA)<0.04&&cpIndex===_lastMapCp&&activeMapId===_lastMapWorld;
    if(still&&elapsed<420)return;
  }
  lastMapDraw=nowMs;_lastMapX=vs.x;_lastMapZ=vs.z;_lastMapA=vs.a;_lastMapCp=cpIndex;_lastMapWorld=activeMapId;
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

let run=false,drag=null,gas=0,brk=0,L=0,R=0,msg=0,camPos=new T.Vector3(0,12,145),camShake=0,camFov=55,_smoothCamSpd=0,wasWet=false,prevYaw=0,impactFlash=0;
const _want=new T.Vector3();
const _lookTarget=new T.Vector3();
const _chasePose={camX:0,camY:0,camZ:0,lookX:0,lookY:0,lookZ:0,fov:55};
let _driftCamDirX=0,_driftCamDirZ=-1,_driftCamDirValid=false;
let _visBodyRoll=0,_visBodyPitch=0,_visDriftFactor=0;
const _crashPose={camX:0,camY:0,camZ:0,lookX:0,lookY:0,lookZ:0,fov:55,active:false,blend:0};
let wrecked=false,wreckTimer=0,hitVigAmt=0,carWetness=0,carMud=0.16,_lastCarWet=-1,_lastCarMud=-1;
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
  return partKey;
}
const hudEl=$('hud'),lobbyEl=$('lobby'),gasBtn=$('gas'),brkBtn=$('brk'),mapEl=$('map'),wheelEl=$('wheel'),zoneEl=$('zone'),gearEl=$('gear'),hudRpmFillEl=$('hudRpmFill');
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
    const isFlagshipVisible=activeVehicleId==='flagship';
    cockpitInterior.root.visible=isInt||isFlagshipVisible;
    if(cockpitInterior.setInteriorView)cockpitInterior.setInteriorView(isInt);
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
const twistStatusEl=$('twistStatus'),radioBarEl=$('radioBar'),radioTextEl=$('radioText'),twistBannerEl=$('twistBanner'),stormFlashEl=$('stormFlash'),sectorBtn=$('sectorBtn'),wreckSectorBtn=$('wreckSectorBtn');
let _lastHitVigOp='',_lastStormOp='',_lastLamp4x4=null,_lastLampBrk=null,_lastLampDmg='';
if(radioBarEl)radioBarEl.onclick=e=>{e.stopPropagation();if(stageState&&stageState.radio)stageState.radio.ttl=0;radioBarEl.classList.add('hidden')};
const cinemaBarsEl=$('cinemaBars'),wreckBarEl=$('wreckBar'),wreckTitleEl=$('wreckTitle'),wreckMetaEl=$('wreckMeta'),wreckRestartBtn=$('wreckRestartBtn'),wreckStagesBtn=$('wreckStagesBtn');
function triggerGameOver(title,detail,cue='timeUp'){
  if(timeUp||levelComplete||wrecked)return;
  timeUp=true;
  stageFailReason={title,detail};
  document.body.dataset.state='gameover';
  vs.v=0;vs.vx=0;vs.vz=0;
  touchGas=touchBrk=keyGas=keyBrk=gas=brk=L=R=0;drag=null;fingers.clear();update();
  setRaceUiVisible(false);
  audio.silenceRaceAudio({keepAmbience:true});
  audio.setEngineOn(false,{playSound:false});
  audio.playGameOverCue(cue);
  if(lvlGridEl)lvlGridEl.style.display='none';
  if(mapTabsEl)mapTabsEl.style.display='none';
  if(overEl){overEl.classList.remove('is-win');overEl.classList.add('is-gameover')}
  if(overTitle)overTitle.textContent=`GAME OVER · ${title}`;
  const cps=currentLevel?currentLevel.checkpoints:[];
  if(overMsg)overMsg.textContent=`${detail} · Stage ${currentLevel.id} (${currentLevel.name}) · ${cpIndex}/${cps.length} Checkpoints · 0 CR`;
  syncWalletDisplays();
  const canSector=Boolean(currentLevel&&!currentLevel.hardcore&&stageState&&stageState.sectorSave);
  if(sectorBtn)sectorBtn.style.display=canSector?'inline-block':'none';
  goBtn.textContent=`Retry Level ${currentLevel.id}`;
  if(replayBtn)replayBtn.style.display='none';
  if(allLvBtn)allLvBtn.style.display='inline-block';
  overEl.style.display='flex';
  ads.recordRaceEnded();
  ads.showMenuBanner();
}
function restoreFromSavedSector(){
  const res=restoreSectorCheckpoint(stageState);
  if(!res)return;
  const ry=activeGnd(res.x,res.z);
  Object.assign(vs,createVehicleState(res.x,res.z,ry,res.heading));
  vs.carDamage=stageState.sectorSave?(stageState.sectorSave.carDamage||0):0;
  cpIndex=res.cpIndex;
  levelTimeLeft=res.timeLeft;
  timeUp=false;wrecked=false;levelComplete=false;stageFailReason=null;
  resetCrashDirector(crashDirector,{reducedMotion:prefersReducedMotion});
  _prevCrashMode=CRASH_MODES.NONE;
  syncCinemaUi();
  clearDetachedParts();
  snapPoseBuffers();
  _smoothSteer=0;
  _wasCrashCamActive=false;_prevCamCarValid=false;_driftCamDirValid=false;_visBodyRoll=0;_visBodyPitch=0;_visDriftFactor=0;
  updateDamageHud(vs.carDamage);
  if(overEl){overEl.style.display='none';overEl.classList.remove('is-gameover','is-win')}
  if(sectorBtn)sectorBtn.style.display='none';
  if(wreckSectorBtn)wreckSectorBtn.style.display='none';
  ads.hideMenuBanner();
  document.body.dataset.state='playing';
  run=true;inLobby=false;
  setRaceUiVisible(true);
  audio.setEngineOn(true,{playSound:true});
  updateBeacon();
  updateHudLevelText();
  drawMap(true,performance.now());
}
function syncCinemaUi(){
  const flags=getCrashUiFlags(crashDirector);
  if(cinemaBarsEl)cinemaBarsEl.classList.toggle('active',flags.showLetterbox);
  if(wreckBarEl)wreckBarEl.classList.toggle('show',flags.showWreckActions);
  if(flags.showWreckActions&&!_wasWreckReveal){
    _wasWreckReveal=true;
    const cps=currentLevel?currentLevel.checkpoints:[];
    const canSector=Boolean(currentLevel&&!currentLevel.hardcore&&stageState&&stageState.sectorSave);
    if(wreckSectorBtn)wreckSectorBtn.style.display=canSector?'inline-block':'none';
    if(wreckTitleEl)wreckTitleEl.textContent='GAME OVER · VEHICLE WRECKED';
    if(wreckMetaEl)wreckMetaEl.textContent=`Stage ${currentLevel.id} (${currentLevel.name}) · ${Math.min(cpIndex,cps.length)}/${cps.length} Checkpoints · Peak ${crashDirector.peakSpeedKmh} km/h · 0 CR`;
  }else if(!flags.showWreckActions){
    _wasWreckReveal=false;
  }
}
const lobbyWalletEl=$('lobbyWallet'),overWalletEl=$('overWallet'),lobbyGarageBtn=$('lobbyGarageBtn'),lobbyVehBadgeEl=$('lobbyVehBadge');
const missionHudEl=$('missionHud'),missionHudNameEl=$('missionHudName'),missionHudProgEl=$('missionHudProg');
const garageTopBarEl=$('garageTopBar'),garagePlayBtn=$('garagePlayBtn');
const garagePanelEl=$('garagePanel'),garageVehTitleEl=$('garageVehTitle'),garagePowerMetaEl=$('garagePowerMeta');
const garageWalletEl=$('garageWallet'),garageCloseBtn=$('garageCloseBtn'),garageLockBannerEl=$('garageLockBanner');
const garageLockTextEl=$('garageLockText'),garageUnlockBtn=$('garageUnlockBtn');
const garageVehPaneEl=$('garageVehPane'),garagePaintPaneEl=$('garagePaintPane');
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
function triggerBtnShake(btn){
  if(!btn)return;
  btn.classList.remove('shake');
  void btn.offsetWidth;
  btn.classList.add('shake');
}
function setGarageMsg(text,isErr=false){
  if(!garageMsgEl)return;
  garageMsgEl.textContent=text||'';
  garageMsgEl.classList.toggle('err',Boolean(isErr));
  if(garageMsgTimer)clearTimeout(garageMsgTimer);
  if(text)garageMsgTimer=setTimeout(()=>{if(garageMsgEl)garageMsgEl.textContent=''},3600);
}
function setGarageOpen(open){
  garageOpen=Boolean(open);
  if(lobbyEl)lobbyEl.classList.toggle('in-garage',garageOpen);
  if(garageTopBarEl)garageTopBarEl.classList.toggle('hidden',!garageOpen);
  if(garagePanelEl)garagePanelEl.classList.toggle('hidden',!garageOpen);
  if(lobbyGarageBtn)lobbyGarageBtn.classList.toggle('active',garageOpen);
  if(garageOpen){
    lobbyPitch=0.16;
    renderGarage();
    if(ownedOrTipCheck()){
      setGarageMsg('Win stages & clean bonuses to earn CR for upgrades.');
    }
  }else{
    lobbyPitch=0.22;
    setGarageMsg('');
  }
}
function ownedOrTipCheck(){
  if(!isVehicleOwned(garageState,activeVehicleId))return false;
  return garageState.wallet<750;
}
function renderGarage(){
  syncWalletDisplays();
  const base=VEHICLE_BASE_SPECS[activeVehicleId]||VEHICLE_BASE_SPECS.jeep;
  const owned=isVehicleOwned(garageState,activeVehicleId);
  const specs=resolveVehicleSpecs(activeVehicleId,garageState);
  if(garageVehTitleEl)garageVehTitleEl.textContent=base.label;
  if(garagePowerMetaEl)garagePowerMetaEl.textContent=`${specs.maxSpeedKmh} km/h · ${specs.driveLabel} · ${specs.powerMult.toFixed(2)}× PWR`;
  if(garagePlayBtn)garagePlayBtn.textContent=owned?'Race':`Unlock · ${formatCoins(base.unlockPrice||BUGGY_UNLOCK_PRICE)}`;
  if(garageLockBannerEl)garageLockBannerEl.classList.toggle('hidden',owned);
  if(garageLockTextEl&&!owned){
    const chassisNote=base.id==='overlander'?`tall-clearance ${base.massKg} kg expedition SUV`:base.id==='monarch'?`CPU-refined ${base.massKg} kg alloy 4×4`:base.id==='flagship'?`reinforced ${base.massKg} kg SUV chassis`:base.id==='pickup'?`tough ${base.massKg} kg 4×4 frame`:`lighter ${base.massKg} kg chassis`;
    garageLockTextEl.textContent=`${base.driveLabel} ${base.label} — ${base.baseSpeedKmh} km/h stock (up to ${base.maxSpeedKmh} km/h), ${base.powerMult.toFixed(2)}× power, ${chassisNote}.`;
  }
  if(garageUnlockBtn&&!owned){
    const canAffordUnlock=garageState.wallet>=base.unlockPrice;
    garageUnlockBtn.textContent=`Unlock · ${formatCoins(base.unlockPrice)}`;
    garageUnlockBtn.disabled=false;
    garageUnlockBtn.classList.toggle('locked',!canAffordUnlock);
  }
  if(garageVehPaneEl)garageVehPaneEl.classList.toggle('hidden',activeGarageTab!=='veh');
  if(garagePaintPaneEl)garagePaintPaneEl.classList.toggle('hidden',activeGarageTab!=='paint');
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
        const speedArr=activeVehicleId==='buggy'?def.speedStepsBuggy:(activeVehicleId==='overlander'?def.speedStepsOverlander:(activeVehicleId==='monarch'?def.speedStepsMonarch:(activeVehicleId==='flagship'?def.speedStepsFlagship:def.speedStepsStandard)));
        const nextKmh=isMax?specs.maxSpeedKmh:speedArr[curLv+1];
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
        btn.classList.add('locked');
        btn.onclick=e=>{
          e.stopPropagation();
          audio.unlock();
          audio.playSwitchClick();
          triggerBtnShake(btn);
          setGarageMsg(`Unlock ${base.label} (${formatCoins(base.unlockPrice)}) first, or switch to Classic Jeep.`,true);
        };
      }else if(isMax){
        btn.textContent='MAX';
        btn.disabled=true;
      }else{
        const canAfford=garageState.wallet>=nextCost;
        btn.textContent=formatCoins(nextCost);
        btn.classList.toggle('locked',!canAfford);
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
            audio.playSwitchClick();
            triggerBtnShake(btn);
            setGarageMsg(`Need ${formatCoins(res.shortfall)} more — win stages & clean bonuses to earn CR!`,true);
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
        const canAfford=isOwnedOpt||garageState.wallet>=opt.price;
        btn.className='visOptBtn'+(isActive?' active':'')+(!owned||!canAfford?' locked':'');
        btn.textContent=isActive?opt.label:(isOwnedOpt?opt.label:`${opt.label} · ${formatCoins(opt.price)}`);
        btn.onclick=e=>{
          e.stopPropagation();
          audio.unlock();
          if(!owned){
            audio.playSwitchClick();
            triggerBtnShake(btn);
            setGarageMsg(`Unlock ${base.label} (${formatCoins(base.unlockPrice)}) first, or switch to Classic Jeep.`,true);
            return;
          }
          const res=purchaseOrEquipVisual(garageState,activeVehicleId,slot,opt.id);
          if(res.ok){
            audio.playSwitchClick();
            applyVehicleVisualTuning(car,activeVehicleId,getVehicleVisuals(garageState,activeVehicleId));
            syncVehicleSpecsToQueries();
            renderGarage();
            setGarageMsg(res.bought?`Installed ${opt.label}!`:`Equipped ${opt.label}.`);
          }else if(res.reason==='funds'){
            audio.playSwitchClick();
            triggerBtnShake(btn);
            setGarageMsg(`Need ${formatCoins(res.shortfall)} more — win stages & clean bonuses to earn CR!`,true);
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
    setGarageOpen(true);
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
if(garagePlayBtn){
  garagePlayBtn.onclick=e=>{
    e.stopPropagation();
    audio.unlock();
    audio.playSwitchClick();
    if(!isVehicleOwned(garageState,activeVehicleId)){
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
        triggerBtnShake(garagePlayBtn);
        setGarageMsg(`Need ${formatCoins(res.shortfall)} more — win stages & clean bonuses to earn CR!`,true);
      }
      return;
    }
    startLevel(currentLevel.id);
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
      audio.playSwitchClick();
      triggerBtnShake(garageUnlockBtn);
      setGarageMsg(`Need ${formatCoins(res.shortfall)} more — clear clean stage missions!`,true);
    }
  };
}
document.querySelectorAll('.garTab').forEach(btn=>{
  btn.addEventListener('click',e=>{
    e.stopPropagation();
    audio.unlock();
    audio.playSwitchClick();
    activeGarageTab=btn.getAttribute('data-gartab')||'veh';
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
  if(!visible){
    if(twistStatusEl)twistStatusEl.classList.add('hidden');
    if(radioBarEl)radioBarEl.classList.add('hidden');
    if(twistBannerEl)twistBannerEl.classList.add('hidden');
    if(stormFlashEl&&_lastStormOp!=='0'){_lastStormOp='0';stormFlashEl.style.opacity='0';}
  }
  syncCameraModeUI();
}
function updateLobbyInfo(){
  const tier=LEVEL_TIERS[currentLevel.tier];
  const owned=isVehicleOwned(garageState,activeVehicleId);
  const spec=VEHICLE_BASE_SPECS[activeVehicleId]||VEHICLE_BASE_SPECS.jeep;
  if(lobbyTierTag){lobbyTierTag.textContent=tier.label;lobbyTierTag.style.background=tier.color}
  if(lobbyVehBadgeEl)lobbyVehBadgeEl.textContent=spec.label||'Classic Jeep';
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
    const goalShort=lv.goalText||lv.courseStyle||'';
    const ruleShort=lv.hardcore
      ?`Hardcore: No Save · Flip/Dmg>${lv.mission?.maxDamagePct??25}% = Lose`
      :(lv.failRule?lv.failRule.replace(/^(INSTANT\s+)?GAME OVER\s*(if|on)?\s*/i,'Lose: '):'Sector Saves');
    btn.innerHTML=`<div class="lvlTop"><span class="lvlNum">${unlocked?lv.id:'🔒 '+lv.id}</span><span class="lvlTier" style="background:${tier.color}">${tier.label}</span></div><div class="lvlName">${lv.name}</div><div class="lvlTwistMeta">${goalShort}</div><div class="lvlMission${claimed?' claimed':''}">${mLine}</div><div class="lvlRuleLine${lv.hardcore?' lvlHardcoreTag':''}">${ruleShort}</div><div class="lvlFoot"><span class="lvlStars">${starTxt}</span><span class="lvlBounty">${unlocked?formatCoins(lv.bounty||0):`Beat Lv ${lv.id-1}`}</span></div>`;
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
let _lastHudRpm=-1,_lastHudRed=false,_lastWheelDeg=999,_smoothDt=0.016;
let _lastTwistLabel='',_lastTwistAccent='',_lastTwistUrgent=false,_lastRadioSeq=-1,_lastRadioHidden=true,_lastBannerSeq=-1,_lastBannerHidden=true;
function syncStageDirectorHud(){
  if(!stageState)return;
  if(twistStatusEl){
    const sum=getActiveTwistSummary(stageState);
    const hasTxt=Boolean(sum&&sum.label);
    const urgent=Boolean(sum&&sum.warn);
    twistStatusEl.classList.toggle('hidden',!hasTxt);
    if(hasTxt){
      if(sum.label!==_lastTwistLabel){_lastTwistLabel=sum.label;twistStatusEl.textContent=sum.label;}
      const acc=sum.accent||'amber';
      if(acc!==_lastTwistAccent){
        twistStatusEl.classList.remove('accent-amber','accent-cyan','accent-emerald','accent-violet','accent-red');
        twistStatusEl.classList.add('accent-'+acc);
        _lastTwistAccent=acc;
      }
      if(urgent!==_lastTwistUrgent){_lastTwistUrgent=urgent;twistStatusEl.classList.toggle('urgent',urgent);}
    }
  }
  if(radioBarEl){
    const r=stageState.radio;
    const hide=!r||!r.text||r.ttl<=0;
    if(hide!==_lastRadioHidden){_lastRadioHidden=hide;radioBarEl.classList.toggle('hidden',hide);}
    if(!hide&&r.seq!==_lastRadioSeq){
      _lastRadioSeq=r.seq;
      if(radioTextEl)radioTextEl.textContent=r.text;
      radioBarEl.classList.remove('accent-amber','accent-cyan','accent-emerald','accent-violet','accent-red');
      radioBarEl.classList.add('accent-'+(r.accent||'amber'));
    }
  }
  if(twistBannerEl){
    const b=stageState.banner;
    const hide=!b||!b.text||b.ttl<=0;
    if(hide!==_lastBannerHidden){_lastBannerHidden=hide;twistBannerEl.classList.toggle('hidden',hide);}
    if(!hide&&b.seq!==_lastBannerSeq){
      _lastBannerSeq=b.seq;
      twistBannerEl.textContent=b.text;
      twistBannerEl.classList.remove('accent-amber','accent-cyan','accent-emerald','accent-violet','accent-red');
      twistBannerEl.classList.add('accent-'+(b.accent||'amber'));
    }
  }
}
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
    const dTxt=levelComplete?'Stage Complete!':timeUp?(stageFailReason?stageFailReason.title:'Game Over'):next?next.label:'Finish';
    if(dTxt!==_lastDistTxt){_lastDistTxt=dTxt;$('dist').textContent=dTxt}
  }
}
let touchGas=0,touchBrk=0,keyGas=0,keyBrk=0;
function reset(){
  if(pendingTargetHeight!==null){curTargetHeight=pendingTargetHeight;pendingTargetHeight=null;fit();}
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
  tracks.clear();roadParticles.clear();resetRoadParticleEmitterState(roadParticleState);waterFX.reset();navArrow.reset();wasWet=false;prevYaw=vs.a;impactFlash=0;carWetness=0;carMud=activeMapId==='forest'?0.34:0.16;
  wrecked=false;wreckTimer=0;hitVigAmt=0;_lastCarWet=-1;_lastCarMud=-1;
  resetCrashDirector(crashDirector,{reducedMotion:prefersReducedMotion});
  _prevCrashMode=CRASH_MODES.NONE;
  _wasCrashCamActive=false;_prevCamCarValid=false;_driftCamDirValid=false;_visBodyRoll=0;_visBodyPitch=0;_visDriftFactor=0;
  syncCinemaUi();
  cpIndex=0;cpVisited.clear();levelTimeLeft=currentLevel.timeLimit;levelComplete=false;timeUp=false;stageFailReason=null;
  stageState=createStageDirectorState(currentLevel);
  anomalyFX.configure(stageState,activeHAt);
  _lastTwistLabel='';_lastTwistAccent='';_lastTwistUrgent=false;_lastRadioSeq=-1;_lastRadioHidden=true;_lastBannerSeq=-1;_lastBannerHidden=true;
  if(stormFlashEl)stormFlashEl.style.opacity='0';
  if(sectorBtn)sectorBtn.style.display='none';
  if(wreckSectorBtn)wreckSectorBtn.style.display='none';
  if(overEl)overEl.classList.remove('is-gameover','is-win');
  missionState=createMissionState(currentLevel);
  missionRecoveredFlag=false;
  prevAirborneForMission=false;
  _lastMissionName=_lastMissionProg=_lastMissionCls='';
  syncVehicleSpecsToQueries();
  applyVehicleVisualTuning(car,activeVehicleId,getVehicleVisuals(garageState,activeVehicleId));
  updateMissionHud();
  syncStageDirectorHud();
  touchGas=touchBrk=keyGas=keyBrk=gas=brk=L=R=0;drag=null;_smoothSteer=0;fingers.clear();
  if(gasBtn)gasBtn.classList.remove('on');
  if(brkBtn)brkBtn.classList.remove('on');
  snapPoseBuffers();
  updateBeacon();
  if(hitVigEl&&_lastHitVigOp!=='0'){_lastHitVigOp='0';hitVigEl.style.opacity='0';}
  clearDetachedParts();
  updateDamageHud(0);
  // Restore every multi-part destructible cottage & temple
  for(const st of destructibleStructures)st.reset();
  // Restore every animated/damaged single obstacle & flying debris chunk back to pristine state
  for(const o of damagedObjects)restoreSingleObstacle(o);
  damagedObjects.length=0;
  activeCollapses.length=0;
  if(activeMapId==='forest')forestMap.configureLevel(currentLevel);
  else configureValleyCourse(currentLevel);
  for(const b of branchPool){b.active=false;b.m.visible=false}
  updateHudLevelText();
  drawMap(true,performance.now());
}
function recoverVehicle(){
  if(!run||wrecked||levelComplete||timeUp)return;
  if(currentLevel&&(currentLevel.hardcore||(currentLevel.mission&&currentLevel.mission.strictFail&&currentLevel.mission.maxRecoveries===0))){
    missionRecoveredFlag=true;
    missionState.recoveries=(missionState.recoveries||0)+1;
    if(stageState)stageState.recoveries=(stageState.recoveries||0)+1;
    triggerGameOver(
      currentLevel.hardcore?'HARDCORE ROLLOVER':'RECOVERY FORBIDDEN',
      currentLevel.hardcore?'Recovery is disabled in Hardcore Protocol.':'Road recovery (R) is forbidden on this challenge.',
      'crash'
    );
    return;
  }
  levelTimeLeft=Math.max(1,levelTimeLeft-5);
  if(vs.flipped){
    const ry=activeGnd(vs.x,vs.z);
    rightVehicleInPlace(vs,ry);
    missionRecoveredFlag=true;
    _wasFlippedPrompt=false;
    if(selfRightBarEl)selfRightBarEl.classList.add('hidden');
    msg=1.8;$('dist').textContent='Vehicle righted (-5s)';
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
  snapPoseBuffers();
  _smoothSteer=0;
  waterFX.reset();navArrow.reset();wasWet=false;
  msg=2;$('dist').textContent='Recovered to road (-5s)';
  camPos.set(vs.x-Math.sin(heading)*10,vs.y+5,vs.z+Math.cos(heading)*10);
  _lookTarget.set(vs.x+Math.sin(heading)*5.2,vs.y+1.55,vs.z-Math.cos(heading)*5.2);
  _wasCrashCamActive=false;_prevCamCarValid=false;_driftCamDirValid=false;_visBodyRoll=0;_visBodyPitch=0;_visDriftFactor=0;
  drawMap(true,performance.now());
}
function resetLobbyCarPose(){
  car.root.position.set(0,COM_LOCAL_Y+0.025,0);
  car.root.rotation.set(0,0,0);
  car.body.position.y=car.bodyRestY-COM_LOCAL_Y+(car.liftOffsetY||0);
  car.body.rotation.set(0,0,0);
  car.body.scale.set(1,1,1);
  car.setCrackStage(0);
  car.headlightMat.emissiveIntensity=1.65;
  car.brakeLightMat.emissiveIntensity=0.45;
  car.reverseLightMat.emissiveIntensity=0;
  for(const key of ['FL','FR','RL','RR']){
    const w=car.wheels[key];
    w.mount.position.y=w.baseY-COM_LOCAL_Y;
    w.mount.rotation.z=0;
    if(key==='FL'||key==='FR')w.steerPivot.rotation.y=0;
  }
  if(car.axles){
    car.axles.front.position.y=0.52-COM_LOCAL_Y;
    car.axles.front.rotation.z=0;
    car.axles.rear.position.y=0.52-COM_LOCAL_Y;
    car.axles.rear.rotation.z=0;
  }
}
function openLobby(){
  run=false;
  inLobby=true;
  audio.silenceRaceAudio({keepAmbience:true});
  document.body.dataset.state='lobby';
  touchGas=touchBrk=keyGas=keyBrk=gas=brk=L=R=0;drag=null;fingers.clear();
  if(gasBtn)gasBtn.classList.remove('on');
  if(brkBtn)brkBtn.classList.remove('on');
  reset();
  setGarageOpen(false);
  showroom.mountCar(car.root,COM_LOCAL_Y+0.025);
  resetLobbyCarPose();
  lobbyAngle=Math.PI-0.58;
  lobbyTargetAngle=lobbyAngle;
  lobbyPitch=0.18;
  camPos.set(Math.sin(lobbyAngle)*Math.cos(lobbyPitch)*8.4,1.1+Math.sin(lobbyPitch)*8.4,Math.cos(lobbyAngle)*Math.cos(lobbyPitch)*8.4);
  updateLobbyInfo();
  if(overEl)overEl.style.display='none';
  if(lobbyEl)lobbyEl.classList.remove('hidden');
  setRaceUiVisible(false);
  ads.hideMenuBanner();
  syncCinemaUi();
}
function startLevel(id,opts={}){
  if(!isVehicleOwned(garageState,activeVehicleId)){
    openLobby();
    setGarageOpen(true);
    const lockedSpec=VEHICLE_BASE_SPECS[activeVehicleId]||VEHICLE_BASE_SPECS.jeep;
    setGarageMsg(`Unlock ${lockedSpec.label||'this car'} (${formatCoins(lockedSpec.unlockPrice||BUGGY_UNLOCK_PRICE)}) or switch to Classic Jeep.`,true);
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
  showroom.unmountCar(scene);
  if(lobbyEl)lobbyEl.classList.add('hidden');
  ads.hideMenuBanner();
  setRaceUiVisible(true);
  cachedGasRect=cachedBrkRect=cachedWhRect=null;
  reset();
  shadowDirty=true;
  nextFrameDueMs=0;
  resetGpuScaler(gpuScaler,2.0);
  run=true;
  document.body.dataset.state='playing';
  audio.setEngineOn(true,{playSound:true});
  overEl.style.display='none';
  if(lvlGridEl)lvlGridEl.style.display='grid';
  if(mapTabsEl)mapTabsEl.style.display='flex';
  if(replayBtn)replayBtn.style.display='none';
  if(allLvBtn)allLvBtn.style.display='none';
  if(sectorBtn)sectorBtn.style.display='none';
  if(overEl)overEl.classList.remove('is-gameover','is-win');
  msg=1.8;
  $('dist').textContent=`GO! ${currentLevel.checkpoints.length} Gates · ${formatTime(currentLevel.timeLimit)}`;
  syncStageDirectorHud();
  updateLobbyInfo();
}
function openLevelMenu(){
  run=false;
  inLobby=false;
  audio.silenceRaceAudio({keepAmbience:true});
  setGarageOpen(false);
  showroom.unmountCar(scene);
  document.body.dataset.state='menu';
  if(lobbyEl)lobbyEl.classList.add('hidden');
  setRaceUiVisible(false);
  syncWalletDisplays();
  touchGas=touchBrk=keyGas=keyBrk=gas=brk=L=R=0;drag=null;fingers.clear();update();
  selectedMapTab=isMapUnlocked(selectedMapTab,levelProgress)?selectedMapTab:'valley';
  if(mapTabsEl)mapTabsEl.style.display='flex';
  renderLevelGrid();
  if(lvlGridEl)lvlGridEl.style.display='grid';
  if(overEl)overEl.classList.remove('is-gameover','is-win');
  const mInfo=MAPS[selectedMapTab];
  overTitle.textContent=`${mInfo.name.toUpperCase()} (${mInfo.levelRange})`;
  const unlockedMax=getHighestUnlockedLevel(levelProgress);
  overMsg.textContent=`Unlocked: ${unlockedMax}/${LEVELS.length} · Next Lv ${currentLevel.id}: ${currentLevel.goalText||''} ${currentLevel.failRule||''}`;
  goBtn.textContent=`Play Level ${currentLevel.id}`;
  if(replayBtn)replayBtn.style.display='none';
  if(allLvBtn)allLvBtn.style.display='none';
  if(sectorBtn)sectorBtn.style.display='none';
  resetCrashDirector(crashDirector,{reducedMotion:prefersReducedMotion});
  _prevCrashMode=CRASH_MODES.NONE;
  syncCinemaUi();
  overEl.style.display='flex';
  ads.showMenuBanner();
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
  openLobby();
}

const recBtn=$('recBtn'),lvBtn=$('lvBtn'),lobbyHudBtn=$('lobbyHudBtn');
if(recBtn)recBtn.onclick=e=>{e.stopPropagation();audio.unlock();audio.playSwitchClick();recoverVehicle()};
if(camBtn)camBtn.onclick=e=>{e.stopPropagation();toggleCameraMode()};
if(selfRightBtn)selfRightBtn.onclick=e=>{e.stopPropagation();audio.unlock();audio.playSwitchClick();recoverVehicle()};
if(lvBtn)lvBtn.onclick=e=>{e.stopPropagation();audio.unlock();audio.playSwitchClick();openLevelMenu()};
if(lobbyHudBtn)lobbyHudBtn.onclick=e=>{e.stopPropagation();audio.unlock();audio.playSwitchClick();openLobby()};
if(toLobbyBtn)toLobbyBtn.onclick=e=>{e.stopPropagation();audio.unlock();audio.playSwitchClick();openLobby()};
initAndroidNative({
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
if(replayBtn)replayBtn.onclick=e=>{e.stopPropagation();audio.unlock();audio.playSwitchClick();void ads.maybeShowInterstitial(()=>startLevel(currentLevel.id));};
if(allLvBtn)allLvBtn.onclick=e=>{e.stopPropagation();audio.unlock();audio.playSwitchClick();void ads.maybeShowInterstitial(()=>openLevelMenu());};
if(sectorBtn)sectorBtn.onclick=e=>{e.stopPropagation();audio.unlock();audio.playSwitchClick();restoreFromSavedSector()};
if(wreckSectorBtn)wreckSectorBtn.onclick=e=>{e.stopPropagation();audio.unlock();audio.playSwitchClick();restoreFromSavedSector()};
if(wreckRestartBtn)wreckRestartBtn.onclick=e=>{e.stopPropagation();audio.unlock();audio.playSwitchClick();void ads.maybeShowInterstitial(()=>startLevel(currentLevel.id));};
if(wreckStagesBtn)wreckStagesBtn.onclick=e=>{e.stopPropagation();audio.unlock();audio.playSwitchClick();void ads.maybeShowInterstitial(()=>openLevelMenu());};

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
    const vehShort={jeep:'Jeep',pickup:'Pickup',flagship:'Flagship',buggy:'Buggy',monarch:'Monarch',overlander:'Overlander'}[vid]||vid;
    const specForBtn=VEHICLE_BASE_SPECS[vid];
    if(locked&&specForBtn&&specForBtn.unlockPrice>0){
      const kLabel=(specForBtn.unlockPrice/1000).toFixed(specForBtn.unlockPrice%1000===0?0:1)+'k';
      b.textContent=`${vehShort} · ${kLabel}`;
    }else{
      b.textContent=vehShort;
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
  if(inLobby)showroom.unmountCar(scene);
  prevRoot.visible=false;
  activeVehicleId=id;
  car=vehicles[id];
  car.resetDamage();
  if(inLobby){
    showroom.mountCar(car.root,COM_LOCAL_Y+0.025);
    resetLobbyCarPose();
  }else{
    car.root.position.copy(prevRoot.position);
    car.root.quaternion.copy(prevRoot.quaternion);
    car.root.visible=true;
  }
  _lastCarWet=carWetness;_lastCarMud=carMud;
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

// Live 3D garage paint swatch customization (works on Jeep, Pickup & Buggy!)
document.querySelectorAll('.swatch').forEach(btn=>{
  btn.addEventListener('click',e=>{
    e.stopPropagation();
    const hexStr=btn.getAttribute('data-color');
    const hex=parseInt(hexStr.replace('#',''),16);
    if(Number.isFinite(hex)){
      car.setPaintColor(hex);
      audio.unlock();
      audio.playSwitchClick();
      document.querySelectorAll('.swatch').forEach(s=>s.classList.toggle('active',s===btn));
      const pName=btn.getAttribute('data-name')||btn.getAttribute('aria-label')||'Custom paint';
      if(garageOpen)setGarageMsg(`Painted ${pName}.`);
    }
  });
});

goBtn.onclick=()=>{
  audio.unlock();
  if(levelComplete){
    const nextId=currentLevel.id<LEVELS.length?currentLevel.id+1:1;
    void ads.maybeShowInterstitial(()=>startLevel(nextId));
  }else if(wrecked||timeUp){
    void ads.maybeShowInterstitial(()=>startLevel(currentLevel.id));
  }else{
    startLevel(currentLevel.id);
  }
};
const wh=$('wheel');
const STEER_DRAG_PX=82;
const WHEEL_LOCK_DEG=120;
const sx=t=>tall?t.clientY:t.clientX,sy=t=>tall?innerWidth-t.clientX:t.clientY,width=()=>tall?innerHeight:innerWidth;
let _lastGasOn=false,_lastBrkOn=false;
function ensurePedalRects(){
  if(!cachedGasRect||cachedGasRect.width<=0)cachedGasRect=gasBtn?gasBtn.getBoundingClientRect():null;
  if(!cachedBrkRect||cachedBrkRect.width<=0)cachedBrkRect=brkBtn?brkBtn.getBoundingClientRect():null;
  if(!cachedWhRect||cachedWhRect.width<=0)cachedWhRect=wheelEl?wheelEl.getBoundingClientRect():null;
}
function isInsideWheelRect(cx,cy,pad=20){
  ensurePedalRects();
  if(!cachedWhRect||cachedWhRect.width<=0)return false;
  return cx>=cachedWhRect.left-pad&&cx<=cachedWhRect.right+pad&&cy>=cachedWhRect.top-pad&&cy<=cachedWhRect.bottom+pad;
}
function getWheelCenterStage(){
  ensurePedalRects();
  const r=cachedWhRect;
  if(!r||r.width<=0)return{x:width()-110,y:(tall?innerWidth:innerHeight)-98};
  const midX=r.left+r.width*0.5;
  const midY=r.top+r.height*0.5;
  return tall?{x:midY,y:innerWidth-midX}:{x:midX,y:midY};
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
  const gOn=!!gas,bOn=!!brk;
  if(gasBtn&&gOn!==_lastGasOn){_lastGasOn=gOn;gasBtn.classList.toggle('on',gOn);}
  if(brkBtn&&bOn!==_lastBrkOn){_lastBrkOn=bOn;brkBtn.classList.toggle('on',bOn);}
}
function updateControlState(dt){
  let steerFinger=null;
  for(const f of fingers.values()){
    if(f.kind==='steer')steerFinger=f;
  }
  let rawTarget=R-L;
  if(steerFinger){
    if(steerFinger.mode==='wheel'){
      steerFinger.steerTarget=stepRadialWheelDrag(
        steerFinger,
        steerFinger.x,
        steerFinger.y,
        WHEEL_LOCK_DEG,
        20,
        STEER_DRAG_PX,
        0.05
      );
    }else{
      steerFinger.anchorX=updateDragAnchor(steerFinger.anchorX,steerFinger.x,STEER_DRAG_PX);
      steerFinger.steerTarget=computePointerSteerTarget(steerFinger.anchorX,steerFinger.x,STEER_DRAG_PX,0.05,1.18);
    }
    rawTarget=steerFinger.steerTarget;
    drag=rawTarget;
  }else if(drag!==null){
    drag=null;
  }
  const activeTarget=run&&!wrecked?rawTarget:0;
  _smoothSteer=smoothSteerAsymmetric(_smoothSteer,activeTarget,dt,9.5,12.5);
  return _smoothSteer;
}
function clearAllInputs(){
  lobbyDrag=null;
  fingers.clear();
  touchGas=touchBrk=keyGas=keyBrk=gas=brk=L=R=0;
  drag=null;
  _smoothSteer=0;
  update();
}
const down=(id,e,forcedKind=null)=>{
  if(inLobby){
    const tgt=e&&e.target;
    if(tgt&&tgt.closest&&tgt.closest('#garagePanel,#garageTopBar,#lobbyTop,#lobbyDock'))return;
    lobbyDrag={id,lastX:sx(e),lastY:sy(e)};
    audio.unlock();
    return;
  }
  if(wrecked&&getCrashUiFlags(crashDirector).allowEarlyReveal){
    if(skipWreckToReveal(crashDirector))syncCinemaUi();
    return;
  }
  if(!run||wrecked)return;
  const x=sx(e),y=sy(e);
  const onWheel=!forcedKind&&isInsideWheelRect(e.clientX,e.clientY,22);
  let kind=forcedKind||(onWheel?'steer':hitPedalKind(e.clientX,e.clientY,26));
  if(kind==='none'&&x>width()*0.42)kind='steer';
  if(kind==='none')return;
  if(kind==='steer'){
    // Allow only one active steering pointer at a time so stale fingers never lock steering
    for(const[fid,ff]of fingers){
      if(ff.kind==='steer')fingers.delete(fid);
    }
    if(onWheel){
      const wc=getWheelCenterStage();
      const rx=x-wc.x,ry=y-wc.y;
      const dist=Math.hypot(rx,ry);
      const hasAng=dist>=20;
      const lastAng=hasAng?Math.atan2(ry,rx)*(180/Math.PI):0;
      fingers.set(id,{
        kind:'steer',
        mode:'wheel',
        x,y,cx:wc.x,cy:wc.y,
        lastX:x,lastAng,hasAng,
        wheelDeg:_smoothSteer*WHEEL_LOCK_DEG,
        steerTarget:_smoothSteer,
      });
    }else{
      const initAnchor=x-_smoothSteer*STEER_DRAG_PX;
      fingers.set(id,{
        kind:'steer',
        mode:'drag',
        x,y,cx:e.clientX,cy:e.clientY,
        anchorX:initAnchor,
        steerTarget:_smoothSteer,
      });
    }
  }else{
    fingers.set(id,{kind,x,y,cx:e.clientX,cy:e.clientY});
  }
  update();
  audio.unlock();
};
const move=(id,e)=>{
  if(inLobby&&lobbyDrag&&lobbyDrag.id===id){
    const cx=sx(e),cy=sy(e);
    lobbyTargetAngle-=(cx-lobbyDrag.lastX)*0.0085;
    lobbyPitch=clamp(lobbyPitch+(cy-lobbyDrag.lastY)*0.0035,0.08,0.52);
    lobbyDrag.lastX=cx;lobbyDrag.lastY=cy;
    return;
  }
  if(!run)return;
  const f=fingers.get(id);
  if(!f)return;
  // Pointer move only stores coordinates; steering/pedal state is sampled once per game loop frame
  f.x=sx(e);f.y=sy(e);
  if(f.kind==='gas'||f.kind==='brk'){
    f.cx=e.clientX;f.cy=e.clientY;
    const pk=hitPedalKind(e.clientX,e.clientY,24);
    if((pk==='gas'||pk==='brk')&&pk!==f.kind){f.kind=pk;update();}
  }
};
const up=id=>{
  if(lobbyDrag&&lobbyDrag.id===id)lobbyDrag=null;
  if(fingers.delete(id))update();
};
const ignoreTarget=t=>!t||!t.closest||t.closest('#over')||t.closest('#wreckBar')||t.closest('.hBtn')||t.closest('#hud')||t.closest('#lobbyDock')||t.closest('#lobbyBrand')||t.closest('#lobbyTopRight')||t.closest('#garagePanel')||t.closest('#garageTopBar')||t.closest('#selfRightBar')||t.closest('#splashScreen');
const ptrKey=e=>'p:'+e.pointerId;
const tryCapture=(el,pointerId)=>{try{if(el&&el.setPointerCapture)el.setPointerCapture(pointerId)}catch(_){}};
const tryRelease=(el,pointerId)=>{try{if(el&&el.hasPointerCapture&&el.hasPointerCapture(pointerId))el.releasePointerCapture(pointerId)}catch(_){}};
const onPedalPointerDown=forcedKind=>e=>{
  if(e.cancelable)e.preventDefault();
  e.stopPropagation();
  tryCapture(e.currentTarget,e.pointerId);
  down(ptrKey(e),e,forcedKind);
};
const onPedalPointerMove=e=>{
  const k=ptrKey(e);
  if(!fingers.has(k))return;
  if(e.cancelable)e.preventDefault();
  move(k,e);
};
const onPedalPointerUp=e=>{
  tryRelease(e.currentTarget,e.pointerId);
  up(ptrKey(e));
};
if(gasBtn){
  gasBtn.addEventListener('pointerdown',onPedalPointerDown('gas'));
  gasBtn.addEventListener('pointermove',onPedalPointerMove);
  gasBtn.addEventListener('pointerup',onPedalPointerUp);
  gasBtn.addEventListener('pointercancel',onPedalPointerUp);
  gasBtn.addEventListener('lostpointercapture',e=>up(ptrKey(e)));
}
if(brkBtn){
  brkBtn.addEventListener('pointerdown',onPedalPointerDown('brk'));
  brkBtn.addEventListener('pointermove',onPedalPointerMove);
  brkBtn.addEventListener('pointerup',onPedalPointerUp);
  brkBtn.addEventListener('pointercancel',onPedalPointerUp);
  brkBtn.addEventListener('lostpointercapture',e=>up(ptrKey(e)));
}
stage.addEventListener('pointerdown',e=>{
  if(ignoreTarget(e.target))return;
  if(e.cancelable)e.preventDefault();
  tryCapture(stage,e.pointerId);
  down(ptrKey(e),e,null);
});
stage.addEventListener('pointermove',e=>{
  const k=ptrKey(e);
  if(!fingers.has(k)&&!(lobbyDrag&&lobbyDrag.id===k))return;
  if(e.cancelable)e.preventDefault();
  move(k,e);
});
for(const n of['pointerup','pointercancel']){
  stage.addEventListener(n,e=>{
    tryRelease(stage,e.pointerId);
    up(ptrKey(e));
  });
  window.addEventListener(n,e=>up(ptrKey(e)));
}
stage.addEventListener('lostpointercapture',e=>up(ptrKey(e)));
addEventListener('blur',clearAllInputs);
document.addEventListener('visibilitychange',()=>{if(document.hidden)clearAllInputs();});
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
// Dissolve studio splash reveal straight into live interactive 3D lobby
bootReady=true;
if(!autoStart)document.body.dataset.state='lobby';
if(autoStart){
  hideSplash(true);
}else{
  const splashWait=Math.max(0,1150-(performance.now()-splashStartMs));
  setTimeout(()=>hideSplash(false),splashWait);
}

// Pre-allocated streaming target buffer for zero GC in 120-144 FPS loop
const _treeTargets=streamChunks.map(()=>({lod:LOD_NEAR,dist:0}));
let last=performance.now();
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
 const rawMs=now-last;
 const targetFrameMs=resolveTargetFrameMs({isSoftwareGl,isMobile,inLobby,maxFps:fpsCap});
 const pace=checkFramePacing(now,nextFrameDueMs,targetFrameMs,1.5);
 if(!pace.render){
   frameId=requestAnimationFrame(loop);
   return;
 }
 nextFrameDueMs=pace.nextDueMs;
 const workStartMs=performance.now();
 frameTick++;
 const realDt=Math.min(Math.max(rawMs,1)/1000,.05);last=now;
 const simDt=(!inLobby&&run)?resolveCrashSimDt(realDt,crashDirector):realDt;
 const tSecNow=now*0.001;
 // Dedicated 3D Showroom & Garage studio render loop (zero race-world CPU/GPU load!)
 if(inLobby){
   if(ren.shadowMap.autoUpdate)ren.shadowMap.autoUpdate=false;
   _wasCrashCamActive=false;_prevCamCarValid=false;_driftCamDirValid=false;_visBodyRoll=0;_visBodyPitch=0;_visDriftFactor=0;
   showroom.update(realDt,{isGarage:garageOpen,autoSpin:!lobbyDrag});
   if(activeVehicleId==='flagship'&&typeof cockpitInterior!=='undefined'&&cockpitInterior){
     cockpitInterior.root.visible=true;
     if(cockpitInterior.setInteriorView)cockpitInterior.setInteriorView(false);
     cockpitInterior.update(realDt,0,vs,false,{
       kmh:0,rpmK:0.9,gearTxt:'P',
       odoKm:baseOdometerKm,tripKm:0,
       nextLabel:'Stage',nextDistM:-1,
       damage:0,braking:false,
     });
   }
   lobbyAngle+=(lobbyTargetAngle-lobbyAngle)*(1-Math.exp(-realDt*8));
   const isCompactH=(tall?innerWidth:innerHeight)<480;
   const orbitR=garageOpen?(isCompactH?9.2:8.6):8.4;
   const lookY=garageOpen?(isCompactH?0.12:0.42):0.85;
   const cx=Math.sin(lobbyAngle)*Math.cos(lobbyPitch)*orbitR;
   const cz=Math.cos(lobbyAngle)*Math.cos(lobbyPitch)*orbitR;
   const cy=0.95+Math.sin(lobbyPitch)*orbitR;
   _want.set(cx,cy,cz);
   camPos.lerp(_want,1-Math.exp(-realDt*6.5));
   cam.position.copy(camPos);
   cam.lookAt(0,lookY,0);
   if(Math.abs(cam.fov-48)>0.1){cam.fov+=(48-cam.fov)*(1-Math.exp(-realDt*5));cam.updateProjectionMatrix()}
   audio.update(realDt,{
     engineOn:false,inLobby:true,gameOver:false,timeScale:1.0,
     surf:'dirt',speed:0,throttle:0,braking:false,reversing:false,slip:0,
     inWater:false,waterDepth:0,onRoad:true,inSnow:false,inMud:false,
     inForest:false,altitude:0,riverDist:999,waterfallDist:999,rainLevel:0,
   });
   post.render(showroom.scene,cam,_zeroMbParams,0);
   if(isSoftwareGl)afterDraw(()=>loop(performance.now()));
   else frameId=requestAnimationFrame(loop);
   return;
 }
 const steerTarget=updateControlState(simDt);
 msg-=realDt;
 if(run&&!wrecked&&!levelComplete&&!timeUp){
   const curWaterD=activeWaterDepth(vs.x,vs.z);
   const pqNow=activePhysQuery();
   const curOnRoad=pqNow.onRoadAt(vs.x,vs.z);
   const dirOut=stepStageDirector(stageState,simDt,{
     x:vs.x,
     z:vs.z,
     speedKmh:Math.abs(vs.v||0)*3.6,
     airborne:Boolean(vs.airborne),
     waterDepth:curWaterD,
     onRoad:curOnRoad,
     carDamage:vs.carDamage||0,
     flipped:Boolean(vs.flipped),
     cpIndex,
     recoveries:missionState.recoveries,
   },Math.random);
   const prof=getLevelDifficultyProfile(currentLevel);
   pqNow.gravityScale=dirOut.gravityScale;
   pqNow.windForceX=dirOut.windX;
   pqNow.windForceZ=dirOut.windZ;
   pqNow.steerInvert=dirOut.steerInvert;
   pqNow.speedBoostMult=dirOut.speedBoostMult;
   pqNow.gripScale=prof.gripScale*(dirOut.gripOverride!==null?dirOut.gripOverride:1.0);
   pqNow.mudDrag=prof.mudDrag*dirOut.mudDragMult;
   if(stageState.pendingTimeBonus){
     levelTimeLeft=Math.max(0,levelTimeLeft+stageState.pendingTimeBonus);
   }
   if(stageState.pendingStormDamage){
     vs.carDamage=Math.min(1,(vs.carDamage||0)+stageState.pendingStormDamage);
     updateDamageHud(vs.carDamage);
   }
   if(stageState.pendingWarp){
     const pw=stageState.pendingWarp;
     const wy=activeGnd(pw.toX,pw.toZ);
     const spdExit=Math.max(Math.abs(vs.v||0),pw.boostExit||18);
     vs.x=pw.toX;vs.z=pw.toZ;vs.y=wy+0.45;vs.a=pw.toHeading||0;
     vs.pos.x=pw.toX;vs.pos.y=vs.y+COM_LOCAL_Y;vs.pos.z=pw.toZ;
     const wfx=Math.sin(vs.a),wfz=-Math.cos(vs.a);
     vs.v=spdExit;vs.vx=wfx*spdExit;vs.vz=wfz*spdExit;vs.vy=0;
     vs.vel.x=vs.vx;vs.vel.y=0;vs.vel.z=vs.vz;
     vs.quat.x=0;vs.quat.y=Math.sin(-vs.a*0.5);vs.quat.z=0;vs.quat.w=Math.cos(-vs.a*0.5);
     camPos.set(vs.x-wfx*10,vs.y+5,vs.z-wfz*10);
     _lookTarget.set(vs.x+wfx*5.2,vs.y+1.55,vs.z+wfz*5.2);
     snapPoseBuffers();
     _driftCamDirValid=false;
     impactFlash=Math.max(impactFlash,0.45);
     drawMap(true,now);
   }
   for(let si=0;si<dirOut.sfxEvents.length;si++){
     const se=dirOut.sfxEvents[si];
     if(se==='crystal'||se==='speedRing'||se==='warp'||se==='sectorSave')audio.playFlagChime();
     else if(se==='boulderHit')audio.playCrash(1.1);
     else if(se==='thunder')audio.playCrash(0.6);
     else if(se==='anomalyFlip'||se==='anomalyDrop'||se==='scrambleHit')audio.playSwitchClick();
   }
   levelTimeLeft=Math.max(0,levelTimeLeft-simDt*(dirOut.clockScale||1.0));
   const secLeft=Math.ceil(levelTimeLeft);
   if(secLeft<=10&&secLeft>0&&secLeft!==lastCountdownSec){
     lastCountdownSec=secLeft;
     audio.playCountdownTick(secLeft<=3);
   }else if(secLeft>10){
     lastCountdownSec=-1;
   }
   const preFail=checkLevelFailure(currentLevel,stageState,missionState,{
     carDamage:vs.carDamage||0,
     timeLeft:levelTimeLeft,
     flipped:Boolean(vs.flipped),
   });
   if(preFail.failed&&preFail.code!=='wrecked'){
     triggerGameOver(preFail.title,preFail.detail,preFail.code==='time_up'?'timeUp':'crash');
   }
   if(!timeUp){
     _physInput.gas=gas;
     _physInput.brk=brk;
     _physInput.steerTarget=steerTarget;
     _physAcc=Math.min(_physAcc+simDt,FIXED_DT*4);
     while(_physAcc>=FIXED_DT){
       captureVehiclePose(_prevPose,vs);
       stepVehiclePhysics(vs,_physInput,pqNow,FIXED_DT);
       captureVehiclePose(_currPose,vs);
       _physAcc-=FIXED_DT;
     }
     interpolateVehiclePose(_renderPose,_prevPose,_currPose,_physAcc/FIXED_DT);
   }else{
     snapPoseBuffers();
   }
   // Keep the sun shadow box centred on the car
   if(sun.castShadow){
     ren.shadowMap.autoUpdate=true;
     if(!sun.target.parent)scene.add(sun.target);
     sun.target.position.set(vs.x,vs.y,vs.z);
     sun.position.copy(sunVec).normalize().multiplyScalar(90).add(sun.target.position);
   }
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
     crystalsCollected:stageState.crystalsCollected,
     decoyHits:stageState.decoyHits,
     boulderHits:stageState.boulderHits,
     stormTouched:stageState.stormTouchedEver,
     carDamage:vs.carDamage||0,
     timeLeft:levelTimeLeft,
   },simDt);
   updateMissionHud();
   syncStageDirectorHud();
   anomalyFX.update(realDt,stageState.elapsedSec,stageState,vs.x,vs.z,activeHAt);
   if(cpBeaconGroup&&!levelComplete){
     cpBeaconGroup.visible=!(stageState.modifiers&&stageState.modifiers.beaconHidden);
   }
   if(!timeUp){
     const postFail=checkLevelFailure(currentLevel,stageState,missionState,{
       carDamage:vs.carDamage||0,
       timeLeft:levelTimeLeft,
       flipped:Boolean(vs.flipped),
     });
     if(postFail.failed&&postFail.code!=='wrecked'){
       triggerGameOver(postFail.title,postFail.detail,postFail.code==='time_up'?'timeUp':'crash');
     }
   }
   if((vs.stoneBumpImpact||0)>0.18&&now-lastStoneBumpSfxAt>240){lastStoneBumpSfxAt=now;camShake=Math.max(camShake,Math.min(0.08,(vs.stoneBumpImpact||0)*0.14));audio.playStoneClatter(clamp((vs.stoneBumpImpact||0)*0.55,0.14,0.34));}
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
   }
   // Per-element authentic crash SFX & physical response (leaves push aside, branches snap & fly, trunks stay hard!)
   if(vs.hitEvents&&vs.hitEvents.length){
     const ev0=vs.hitEvents[0];
     const hitT=ev0.type||(ev0.obstacle?ev0.obstacle.type:'');
     const sfxAmp=clamp(ev0.impact*0.14,0.28,1.35);
     if(hitT==='barrel')audio.playMetalClank(clamp(ev0.impact*0.09,0.24,0.9));
     else if(hitT==='foliage'||hitT==='treeLeaf')audio.playBrushRustle(clamp(ev0.impact*0.09,0.25,0.85));
     else if(hitT==='treeBranch'){audio.playWoodBreak(clamp(ev0.impact*0.09,0.24,0.72));audio.playBrushRustle(0.45);}
     else if(hitT==='pine'||hitT==='spruce'||hitT==='broadleaf')audio.playTreeCrash(sfxAmp);
     else if(hitT==='fence'||hitT==='crate'||hitT==='post'||hitT==='hut')audio.playWoodBreak(clamp(ev0.impact*0.10,0.22,0.88));
     else audio.playCrash(sfxAmp);

     for(let i=0;i<vs.hitEvents.length;i++){
       const ev=vs.hitEvents[i];
       if(ev.leafPush){
         continue;
       }
       if(ev.branchSnap){
         spawnSnappedBranch(ev.hitX,ev.hitY||vs.y+1.4,ev.hitZ,ev.dirX,ev.dirZ,ev.impact,1);
         continue;
       }
       if(ev.obstacle&&(ev.obstacle.type==='rock'||ev.obstacle.type==='cairn')){
         continue;
       }
       const isPerm=!!(ev.permanent||(ev.obstacle&&ev.obstacle.permanent));
       if(ev.shove&&ev.obstacle&&ev.obstacle.cBody){
         shoveCollapseBody(ev.obstacle.cBody,ev.dirX,ev.dirZ,ev.impact);
       }else if(!isPerm){
         if(damagedObjects.indexOf(ev.obstacle)===-1)damagedObjects.push(ev.obstacle);
         startObstacleCollapse(ev.obstacle,ev.dirX,ev.dirZ,ev.impact,ev.broken);
       }
     }
   }else if(vs.collisionImpact>1.2){
     audio.playCrash(clamp(vs.collisionImpact*0.14,0.28,1.4));
   }
   // Active level checkpoint progression (strict duplicate-trigger guard via cpVisited Set)
   const activeCp=currentLevel.checkpoints[cpIndex];
   if(!timeUp&&activeCp&&!cpVisited.has(cpIndex)&&Math.hypot(activeCp.x-vs.x,activeCp.z-vs.z)<12.5){
     const passedCpIdx=cpIndex;
     cpVisited.add(cpIndex);
     audio.playFlagChime();
     cpIndex++;
     if(cpIndex<currentLevel.checkpoints.length){
       onCheckpointReached(stageState,currentLevel,cpIndex,{x:vs.x,z:vs.z,heading:vs.a,carDamage:vs.carDamage||0},levelTimeLeft);
     }else{
       onCheckpointReached(stageState,currentLevel,passedCpIdx+1,{x:vs.x,z:vs.z,heading:vs.a,carDamage:vs.carDamage||0},levelTimeLeft);
     }
     updateBeacon();
     syncStageDirectorHud();
     if(cpIndex>=currentLevel.checkpoints.length){
       levelComplete=true;
       document.body.dataset.state='gameover';
       ads.recordRaceEnded();
       ads.showMenuBanner();
       touchGas=touchBrk=keyGas=keyBrk=gas=brk=L=R=0;drag=null;fingers.clear();update();
       setRaceUiVisible(false);
       audio.silenceRaceAudio({keepAmbience:true});
       audio.setEngineOn(false,{playSound:false});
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
         ?`Mission Cleared! +${formatCoins(payout.earned)}`
         :payout.mode==='replay'
           ?`Replay · +${formatCoins(payout.earned)} (10%)`
           :`Challenge Missed · +${formatCoins(payout.earned)} stipend`;
       if(lvlGridEl)lvlGridEl.style.display='none';
       if(mapTabsEl)mapTabsEl.style.display='none';
       if(sectorBtn)sectorBtn.style.display='none';
       if(overEl){overEl.classList.remove('is-gameover');overEl.classList.add('is-win')}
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
     _physInput.gas=0;_physInput.brk=1;_physInput.steerTarget=0;
     _physAcc=Math.min(_physAcc+simDt,FIXED_DT*4);
     while(_physAcc>=FIXED_DT){
       captureVehiclePose(_prevPose,vs);
       stepVehiclePhysics(vs,_physInput,activePhysQuery(),FIXED_DT);
       applyWreckStopControl(vs,crashDirector.totalWreckElapsed,FIXED_DT);
       captureVehiclePose(_currPose,vs);
       _physAcc-=FIXED_DT;
     }
     interpolateVehiclePose(_renderPose,_prevPose,_currPose,_physAcc/FIXED_DT);
   }else{
     snapPoseBuffers();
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
     if(crashDirector.mode===CRASH_MODES.WRECK_IMPACT&&!wrecked){
       wrecked=true;
       ads.recordRaceEnded();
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
       audio.setEngineOn(false,{playSound:false});
       audio.silenceRaceAudio({keepAmbience:true});
       audio.playGameOverCue('wrecked');
     }
     _prevCrashMode=crashDirector.mode;
     syncCinemaUi();
   }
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
       if(role==='roof'||role==='tier')audio.playLanding(0.62);
     },vs,realDt,activeHAt);
   }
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
 // Step directional detached car parts (fly outward from struck zone, deflect off OBB, bounce & settle)
 for(let i=0;i<activeDetachedParts.length;i++){
   const dp=activeDetachedParts[i];
   if(!dp.phys.settled){
     const gy=activeHAt(dp.phys.pos.x,dp.phys.pos.z);
     stepDetachedPartBody(dp.phys,gy,vs,simDt,0.14);
     dp.mesh.position.set(dp.phys.pos.x,dp.phys.pos.y,dp.phys.pos.z);
     dp.mesh.rotation.set(dp.phys.rot.x,dp.phys.rot.y,dp.phys.rot.z);
     if(dp.phys.justHitGround){
       audio.playLanding(0.32);
     }
   }
 }
 const rp=_renderPose;
 const wDeg=Math.round((run&&!wrecked?steerTarget:rp.st)*WHEEL_LOCK_DEG);
 if(wDeg!==_lastWheelDeg){_lastWheelDeg=wDeg;wh.style.transform='rotate('+wDeg+'deg)';}
 const fx=Math.sin(rp.a),fz=-Math.cos(rp.a),rx=-fz,rz=fx;

 // Sync realistic composite 4x4 jeep, articulated damage panels, windshield cracks (static, no live pulsing)
 const dv=computeDamageVisualState(vs.carDamage||0,vs.damageSide||0,0,vs.zoneDamage);
 updateDamageHud(dv.dmg);
 if(hitVigEl){
   hitVigAmt*=Math.exp(-realDt*3.2);
   const baseVig=!wrecked&&dv.dmg>0.72?(dv.dmg-0.72)*0.55:0;
   const hitOp=Math.min(0.95,Math.max(hitVigAmt,baseVig)).toFixed(3);
   if(hitOp!==_lastHitVigOp){_lastHitVigOp=hitOp;hitVigEl.style.opacity=hitOp;}
 }
 car.root.position.set(rp.pos.x,rp.pos.y,rp.pos.z);
 car.root.quaternion.set(rp.quat.x,rp.quat.y,rp.quat.z,rp.quat.w);
 car.body.position.y=car.bodyRestY-COM_LOCAL_Y+(car.liftOffsetY||0)-dv.chassisDropY;
 {
   const vMassRatio=clamp((activeVehicleSpecs.massKg||1850)/1850,0.75,1.85);
   const leanScale=0.80+(vMassRatio-0.75)*0.48;
   const airDamp=vs.airborne?0.12:1.0;
   const wantVisRoll=clamp(-(rp.latAccel||0)*0.0044-(rp.slipAngle||0)*0.115,-0.12,0.12)*leanScale*airDamp;
   const wantVisPitch=clamp((rp.longAccel||0)*0.0036,-0.065,0.065)*leanScale*airDamp;
   const bodyDampRate=clamp(9.2/Math.pow(vMassRatio,0.45),5.2,11.2);
   const bodyLerp=1-Math.exp(-realDt*bodyDampRate);
   _visBodyRoll+=(wantVisRoll-_visBodyRoll)*bodyLerp;
   _visBodyPitch+=(wantVisPitch-_visBodyPitch)*bodyLerp;
 }
 car.body.rotation.set(-dv.dmg*0.055+_visBodyPitch,0,dv.side*dv.dmg*0.11+_visBodyRoll);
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
 // Fully still world: hood smoke/fire particle bursts disabled
 for(let wi=0;wi<4;wi++){
   const key=_roadWheelKeys[wi];
   const w=car.wheels[key];
   w.mount.position.y=(w.baseY-COM_LOCAL_Y)+rp.wheelY[key];
   w.mount.rotation.z=(wi===0||wi===2?-1:1)*dv.wheelCamber*(wi<2?1:0.55);
   w.spinGroup.rotation.x=-rp.wheelSpin;
   if(wi<2)w.steerPivot.rotation.y=rp.wheelSteerRad;
 }
 if(car.axles){
   const fY=(rp.wheelY.FL+rp.wheelY.FR)*0.5,rY=(rp.wheelY.RL+rp.wheelY.RR)*0.5;
   car.axles.front.position.y=0.52-COM_LOCAL_Y+fY;
   car.axles.front.rotation.z=Math.atan2(rp.wheelY.FR-rp.wheelY.FL,1.96);
   car.axles.rear.position.y=0.52-COM_LOCAL_Y+rY;
   car.axles.rear.rotation.z=Math.atan2(rp.wheelY.RR-rp.wheelY.RL,1.96);
 }
 car.antennaPivot.rotation.x=-rp.antZ;
 car.antennaPivot.rotation.z=-rp.antX;
 car.brakeLightMat.emissiveIntensity=dv.isWrecked?0.0:vs.braking?2.6:0.45;
 car.reverseLightMat.emissiveIntensity=dv.isWrecked?0.0:vs.reversing?2.2:0.0;

 // Grounded chassis contact shadow & 4 individual tyre contact AO patches so car never floats
 {
   const cgY=activeHAt(rp.x,rp.z);
   const airGap=Math.max(0,rp.y-cgY);
   const cgFade=Math.exp(-airGap*0.85);
   jeepAO.visible=cgFade>0.03;
   if(jeepAO.visible){
     const hx=activeHAt(rp.x+1.2,rp.z)-activeHAt(rp.x-1.2,rp.z);
     const hz=activeHAt(rp.x,rp.z+1.2)-activeHAt(rp.x,rp.z-1.2);
     _aoNrm.set(-hx,2.4,-hz).normalize();
     jeepAO.position.set(rp.x,cgY+0.045,rp.z);
     _aoQuat.setFromUnitVectors(_aoUp,_aoNrm);
     _aoYawQuat.setFromAxisAngle(_aoUp,rp.a);
     jeepAO.quaternion.copy(_aoQuat).multiply(_aoYawQuat);
     const vScale=car.visualScale||1.0;
     const scPad=1+Math.min(0.45,airGap*0.25);
     jeepAO.scale.set(3.15*vScale*scPad,1,5.15*vScale*scPad);
     jeepAOMat.opacity=0.52*cgFade;
   }
   for(let wi=0;wi<4;wi++){
     const wKey=_roadWheelKeys[wi];
     const wo=WHEEL_OFFSETS[wKey];
     const wObj=car.wheels&&car.wheels[wKey];
     const wxBase=wObj?wObj.mount.position.x:wo.right;
     const wzBase=wObj?wObj.mount.position.z:-wo.fwd;
     const wx=rp.x+rx*wxBase-fx*wzBase;
     const wz=rp.z+rz*wxBase-fz*wzBase;
     const wgY=activeHAt(wx,wz);
     const wLift=Math.max(0,(rp.y+rp.wheelY[wKey])-wgY);
     const wFade=Math.exp(-wLift*2.2);
     const wao=wheelAOs[wi];
     wao.m.visible=wFade>0.04;
     if(wao.m.visible){
       const whx=activeHAt(wx+0.5,wz)-activeHAt(wx-0.5,wz);
       const whz=activeHAt(wx,wz+0.5)-activeHAt(wx,wz-0.5);
       _aoNrm.set(-whx,1.0,-whz).normalize();
       wao.m.position.set(wx,wgY+0.055,wz);
       _aoQuat.setFromUnitVectors(_aoUp,_aoNrm);
       const stYaw=rp.a+(wi<2?(rp.wheelSteerRad||0):0);
       _aoYawQuat.setFromAxisAngle(_aoUp,stYaw);
       wao.m.quaternion.copy(_aoQuat).multiply(_aoYawQuat);
       wao.m.scale.set(0.76*(car.visualScale||1.0),1,1.10*(car.visualScale||1.0));
       wao.mat.opacity=0.68*wFade;
     }
   }
 }

 // Live 2D top navigation arrow pointing toward next checkpoint with live metre distance
 const navCp=currentLevel&&currentLevel.checkpoints[cpIndex];
 const showNavArrow=run&&!inLobby&&!levelComplete&&!timeUp&&!wrecked&&Boolean(navCp);
 _navInput.dt=realDt;
 _navInput.visible=showNavArrow;
 _navInput.carX=rp.x;
 _navInput.carZ=rp.z;
 _navInput.fwdX=fx;
 _navInput.fwdZ=fz;
 _navInput.targetX=navCp?navCp.x:0;
 _navInput.targetZ=navCp?navCp.z:0;
 _navInput.isFinal=Boolean(navCp&&cpIndex===currentLevel.checkpoints.length-1);
 navArrow.update(_navInput);

 // Persistent 4-wheel tire scratching & skid marks across road, grass, mud, and snow (faded by slipAngle)
 if(run){
   _trackPose.x=rp.x;_trackPose.y=rp.y;_trackPose.z=rp.z;_trackPose.v=rp.v;
   _trackPose.airborne=vs.airborne;_trackPose.slip=vs.slip;_trackPose.slipAngle=rp.slipAngle;
   _trackPose.braking=vs.braking;_trackPose.throttle=vs.throttle;_trackPose.surface=vs.surface;
   tracks.update(_trackPose,fx,fz,rx,rz,activePhysQuery());
 }

 // Water splashes, circular entry waves & spreading V-wake via WaterFX + water audio
 const curDepth=activeWaterDepth(rp.x,rp.z);
 const curWaterY=activeWaterY();
 const isWet=curDepth>0.04;
 const isInWater=isWet&&(!vs.airborne||rp.y<=curWaterY+0.15);
 const absSpd=Math.abs(rp.v);
 waterFX.waterY=curWaterY;
 _jeepVel.set(rp.vx,rp.vy,rp.vz);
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
 if(car.setEnvironmentState&&(Math.abs(carWetness-_lastCarWet)>0.005||Math.abs(carMud-_lastCarMud)>0.005)){
   _lastCarWet=carWetness;_lastCarMud=carMud;
   car.setEnvironmentState(carWetness,carMud);
 }

 // Rear-tire road particles (dust/smoke plumes fading in with slipAngle + ballistic clods)
 if(run&&!inLobby&&!levelComplete&&!timeUp){
   for(let wi=0;wi<4;wi++){
     const wKey=_roadWheelKeys[wi];
     const wo=WHEEL_OFFSETS[wKey];
     const wObj=car.wheels&&car.wheels[wKey];
     const wxBase=wObj?wObj.mount.position.x:(wo?wo.right:0);
     const wzBase=wObj?wObj.mount.position.z:(wo?-wo.fwd:0);
     const wx=rp.x+rx*wxBase-fx*wzBase;
     const wz=rp.z+rz*wxBase-fz*wzBase;
     _roadWheels[wi].x=wx;
     _roadWheels[wi].z=wz;
     _roadWheels[wi].y=activeGnd(wx,wz);
   }
   _roadParticleInput.active=true;
   _roadParticleInput.airborne=Boolean(vs.airborne);
   _roadParticleInput.speed=rp.v;
   _roadParticleInput.throttle=vs.throttle;
   _roadParticleInput.braking=Boolean(vs.braking);
   _roadParticleInput.slip=vs.slip;
   _roadParticleInput.slipAngle=rp.slipAngle;
   _roadParticleInput.surface=vs.surface||activePhysQuery().surfaceAt(rp.x,rp.z,rp.y);
   _roadParticleInput.inWater=isInWater;
   _roadParticleInput.carX=rp.x;
   _roadParticleInput.carY=rp.y;
   _roadParticleInput.carZ=rp.z;
   _roadParticleInput.fx=fx;
   _roadParticleInput.fz=fz;
   _roadParticleInput.rx=rx;
   _roadParticleInput.rz=rz;
   _roadParticleInput.groundAt=activeGnd;
   _roadParticleInput.qualityMult=_roadQualityMult[qualityPreset]||1.0;
   emitRoadParticles(roadParticleState,simDt,_roadParticleInput,roadParticles.spawn);
 }
 roadParticles.update(simDt,activeGnd);



 // Live 3D Lobby orbit camera OR Chase Cam / CrashDirector Cinematic Camera with multi-point terrain clearance
 if(inLobby){
   _wasCrashCamActive=false;_prevCamCarValid=false;_driftCamDirValid=false;_visDriftFactor=0;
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
   _smoothCamSpd+=(Math.abs(rp.v)-_smoothCamSpd)*(1-Math.exp(-realDt*3.5));
   // Velocity-blended drift camera: tracks travel direction during sideways slides so drift tail-out motion reads clearly
   const velHoriz=Math.hypot(rp.vx||0,rp.vz||0);
   const absSlip=Math.abs(rp.slipAngle||0);
   const driftTarget=(!vs.airborne&&!vs.reversing&&velHoriz>4.5)
     ?clamp((absSlip-0.06)/0.28,0,1)
     :0;
   _visDriftFactor+=(driftTarget-_visDriftFactor)*(1-Math.exp(-realDt*(driftTarget>_visDriftFactor?7.0:4.0)));
   let wantDirX=fx,wantDirZ=fz;
   if(!vs.airborne&&!vs.reversing&&velHoriz>4.0){
     const vxN=(rp.vx||0)/velHoriz,vzN=(rp.vz||0)/velHoriz;
     const align=vxN*fx+vzN*fz;
     if(align>0.15){
       const velBlend=clamp(0.18+_visDriftFactor*0.46,0,0.64);
       wantDirX=mix(fx,vxN,velBlend);
       wantDirZ=mix(fz,vzN,velBlend);
       const wdLen=Math.hypot(wantDirX,wantDirZ)||1;
       wantDirX/=wdLen;wantDirZ/=wdLen;
     }
   }
   if(!_driftCamDirValid){
     _driftCamDirX=wantDirX;_driftCamDirZ=wantDirZ;_driftCamDirValid=true;
   }else{
     const dirRate=clamp(6.8-_visDriftFactor*2.4,3.8,7.2);
     const dirLerp=1-Math.exp(-realDt*dirRate);
     _driftCamDirX+=(wantDirX-_driftCamDirX)*dirLerp;
     _driftCamDirZ+=(wantDirZ-_driftCamDirZ)*dirLerp;
     const dLen=Math.hypot(_driftCamDirX,_driftCamDirZ)||1;
     _driftCamDirX/=dLen;_driftCamDirZ/=dLen;
   }
   const chaseWantFov=55+Math.min(7.5,_smoothCamSpd*0.22)+_visDriftFactor*2.0;
   const pullback=9.8+Math.min(2.2,_smoothCamSpd*0.065)+(vs.airborne?1.0:0)+_visDriftFactor*0.75;
   _chasePose.camX=rp.x-_driftCamDirX*pullback;
   _chasePose.camY=rp.y+4.65+rp.sus*0.32+(vs.airborne?0.55:0)+_visDriftFactor*0.22;
   _chasePose.camZ=rp.z-_driftCamDirZ*pullback;
   // Multi-point ray clearance keeps chase camera from EVER clipping through hills/crests
   const midG1=activeHAt(mix(rp.x,_chasePose.camX,0.4),mix(rp.z,_chasePose.camZ,0.4))+2.0;
   const midG2=activeHAt(mix(rp.x,_chasePose.camX,0.75),mix(rp.z,_chasePose.camZ,0.75))+2.2;
   _chasePose.camY=Math.max(_chasePose.camY,activeHAt(_chasePose.camX,_chasePose.camZ)+2.45,midG1,midG2);
   const lookDirX=mix(fx,_driftCamDirX,0.55);
   const lookDirZ=mix(fz,_driftCamDirZ,0.55);
   _chasePose.lookX=rp.x+lookDirX*5.2;
   _chasePose.lookY=rp.y+1.55+rp.sus*0.45;
   _chasePose.lookZ=rp.z+lookDirZ*5.2;
   _chasePose.fov=chaseWantFov;

   computeCrashCameraPose(crashDirector,vs,_chasePose,_crashPose);
   let targetCamX=_chasePose.camX,targetCamY=_chasePose.camY,targetCamZ=_chasePose.camZ;
   let targetLookX=_chasePose.lookX,targetLookY=_chasePose.lookY,targetLookZ=_chasePose.lookZ;
   let wantFov=_chasePose.fov;

   const isInteriorNow=cameraMode==='interior'&&!wrecked&&!_crashPose.active;
   const showFlagshipCabin=activeVehicleId==='flagship';
   cockpitInterior.root.visible=isInteriorNow||showFlagshipCabin;
   if(cockpitInterior.setInteriorView)cockpitInterior.setInteriorView(isInteriorNow);
   syncCockpitGlass(car,isInteriorNow);
   if(isInteriorNow||showFlagshipCabin){
     const intKmh=Math.abs(rp.v||0)*3.6;
     const intMaxK=activeVehicleSpecs.maxSpeedKmh||230;
     const intGNum=Math.max(1,Math.abs(vs.gear||1));
     const intGSpan=intMaxK/5;
     const intGearFrac=vs.reversing?Math.min(1,intKmh/38):clamp((intKmh-(intGNum-1)*intGSpan)/Math.max(14,intGSpan),0,1.08);
     const intRpmK=clamp(0.85+intGearFrac*5.9+(vs.throttle||0)*0.75,0.85,7.8);
     const intGearTxt=vs.reversing||vs.gear<0?'R':String(vs.gear||1);
     const intOdoKm=baseOdometerKm+((vs.odometerM||0)/1000);
     const intTripKm=(vs.tripM||0)/1000;
     const intCp=currentLevel&&currentLevel.checkpoints[cpIndex];
     const intDistM=intCp?Math.hypot(intCp.x-rp.x,intCp.z-rp.z):-1;
     const intIsFinal=Boolean(intCp&&cpIndex===currentLevel.checkpoints.length-1);
     cockpitInterior.update(realDt,steerTarget,vs,activeMapId==='forest',{
       kmh:intKmh,rpmK:intRpmK,gearTxt:intGearTxt,
       odoKm:intOdoKm,tripKm:intTripKm,
       nextLabel:intIsFinal?'Finish':'Gate',nextDistM:intDistM,
       damage:vs.carDamage||0,braking:Boolean(vs.braking),
     });
   }
   if(isInteriorNow){
     // Ensure world transform of car.body is strictly up-to-date before anchoring driver eye
     car.root.updateMatrixWorld(true);
     const cal=cockpitInterior.getCalibration();
     // Longitudinal acceleration & lateral cornering G-force head feel + suspension bounce
     const accelG=clamp((rp.v-_prevSpdForG)/Math.max(realDt,0.016),-18,18);
     const steerRate=clamp((rp.st-_prevSteerForG)/Math.max(realDt,0.016),-8,8);
     _prevSpdForG=rp.v;_prevSteerForG=rp.st;
     const wantBob=clamp((rp.sus||0)*0.24,-0.045,0.045);
     const wantPitchG=clamp(-accelG*0.0038,-0.05,0.05);
     const wantRollG=clamp(-(rp.v*rp.st*0.0020+steerRate*0.005),-0.065,0.065);
     const hLerp=1-Math.exp(-realDt*11.0);
     _headBobY+=(wantBob-_headBobY)*hLerp;
     _headLeanPitch+=(wantPitchG-_headLeanPitch)*hLerp;
     _headLeanRoll+=(wantRollG-_headLeanRoll)*hLerp;

     const engShake=prefersReducedMotion?0:(cockpitInterior.getShakeAmount?cockpitInterior.getShakeAmount():0);
     _intEyeWorld.set(
       cal.eye.x+Math.sin(now*0.09)*engShake,
       cal.eye.y+_headBobY+Math.sin(now*0.07)*engShake,
       cal.eye.z
     );
     car.body.localToWorld(_intEyeWorld);
     const intGnd=activeHAt(_intEyeWorld.x,_intEyeWorld.z)+0.22;
     if(_intEyeWorld.y<intGnd)_intEyeWorld.y=intGnd;

     car.body.getWorldQuaternion(_intBodyQuat);
     _intLeanEuler.set(_headLeanPitch+(cal.pitchOffset||-0.14),-rp.st*0.07,_headLeanRoll,'YXZ');
     _intLeanQuat.setFromEuler(_intLeanEuler);
     _intBodyQuat.multiply(_intLeanQuat);

     camShake*=Math.exp(-realDt*8.5);
     const shakeAmt=prefersReducedMotion?0:camShake*0.18;
     if(shakeAmt>0.002){
       cam.position.set(
         _intEyeWorld.x+(Math.random()-.5)*shakeAmt,
         _intEyeWorld.y+(Math.random()-.5)*shakeAmt,
         _intEyeWorld.z+(Math.random()-.5)*shakeAmt
       );
     }else{
       cam.position.copy(_intEyeWorld);
     }
     cam.quaternion.copy(_intBodyQuat);
     const baseIntFov=cam.aspect<1?76:60;
     const intFov=baseIntFov+Math.min(7,Math.abs(rp.v)*0.15);
     camFov+=(intFov-camFov)*(1-Math.exp(-realDt*6.5));
     if(Math.abs(cam.fov-camFov)>0.18){cam.fov=camFov;cam.updateProjectionMatrix();}
     if(Math.abs(cam.near-0.15)>0.01){cam.near=0.15;cam.updateProjectionMatrix();}
     _wasCrashCamActive=false;
     _prevCamCarX=rp.x;_prevCamCarY=rp.y;_prevCamCarZ=rp.z;_prevCamCarValid=true;
   }else{
     if(Math.abs(cam.near-0.5)>0.01){cam.near=0.5;cam.updateProjectionMatrix();}
     _prevSpdForG=rp.v;_prevSteerForG=rp.st;
     if(_crashPose.active){
       const cMid1=activeHAt(mix(rp.x,_crashPose.camX,0.45),mix(rp.z,_crashPose.camZ,0.45))+1.25;
       const cMid2=activeHAt(mix(rp.x,_crashPose.camX,0.80),mix(rp.z,_crashPose.camZ,0.80))+1.35;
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
       if(!_wasCrashCamActive){
         camPos.set(targetCamX,targetCamY,targetCamZ);
         _lookTarget.set(targetLookX,targetLookY,targetLookZ);
         camFov=wantFov;
         cam.fov=camFov;
         cam.updateProjectionMatrix();
       }
     }
     _wasCrashCamActive=_crashPose.active;
     _prevCamCarX=rp.x;_prevCamCarY=rp.y;_prevCamCarZ=rp.z;_prevCamCarValid=true;

     // Smooth exponential lag-follow camera around interpolated pose (never snaps in normal driving)
     const cDt=realDt;
     camFov+=(wantFov-camFov)*(1-Math.exp(-cDt*6.0));
     if(Math.abs(cam.fov-camFov)>0.18){cam.fov=camFov;cam.updateProjectionMatrix()}

     _want.set(targetCamX,targetCamY,targetCamZ);
     const camPosLerpRate=_crashPose.active?18.0:(7.8-_visDriftFactor*1.4);
     camPos.lerp(_want,1-Math.exp(-cDt*camPosLerpRate));
     camPos.y=Math.max(camPos.y,activeHAt(camPos.x,camPos.z)+(_crashPose.active?1.25:1.85));

     const lookLerp=1-Math.exp(-cDt*(_crashPose.active?24.0:(12.0-_visDriftFactor*1.8)));
     _lookTarget.x+=(targetLookX-_lookTarget.x)*lookLerp;
     _lookTarget.y+=(targetLookY-_lookTarget.y)*lookLerp;
     _lookTarget.z+=(targetLookZ-_lookTarget.z)*lookLerp;

     camShake*=Math.exp(-realDt*7.5);
     const shakeAmt=prefersReducedMotion?0:camShake;
     if(shakeAmt>0.002){
       cam.position.set(camPos.x+(Math.random()-.5)*shakeAmt*0.85,camPos.y+(Math.random()-.5)*shakeAmt*0.7,camPos.z);
     }else{
       cam.position.copy(camPos);
     }
     cam.lookAt(_lookTarget);
   }
 }

 // ── Phase 3: CPU Frustum Culling, Predictive Look-Ahead & Progressive LOD ──
 const isForestNow=activeMapId==='forest';
 if(!isForestNow){
   cam.updateMatrixWorld();
   _lodProj.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
   _lodFrustum.setFromProjectionMatrix(_lodProj);
   const predFocus=computePredictiveFocus(vs.x,vs.z,vs.vx,vs.vz,vs.a);
   valleyTerrain.update(cam,_lodFrustum,860);
   valleyDenseField.update(cam,_lodFrustum,predFocus,curVegDistScale,vs,curShadowRange);
   valleyProps.update(cam,_lodFrustum,curVegDistScale);
   valleyFixedStones.update(cam,_lodFrustum,220*Math.max(0.75,curVegDistScale));
   {
     const camX=cam.position.x,camZ=cam.position.z;
     const dScale=Math.max(0.75,curVegDistScale);
     for(let i=0;i<destructibleStructures.length;i++){
       const st=destructibleStructures[i];
       const lim=st.maxCullDist*dScale;
       const dx=st.cullSphere.center.x-camX,dz=st.cullSphere.center.z-camZ;
       st.group.visible=(dx*dx+dz*dz<=lim*lim)&&_lodFrustum.intersectsSphere(st.cullSphere);
     }
     const signLimSq=(240*dScale)**2;
     for(let i=0;i<valleySignposts.length;i++){
       const sp=valleySignposts[i];
       const dx=sp.sphere.center.x-camX,dz=sp.sphere.center.z-camZ;
       sp.g.visible=(dx*dx+dz*dz<=signLimSq)&&_lodFrustum.intersectsSphere(sp.sphere);
     }
     const propLimSq=(210*dScale)**2;
     for(let i=0;i<valleyChevronPool.length;i++){
       const slot=valleyChevronPool[i];
       if(!slot.active)continue;
       const dx=slot.sphere.center.x-camX,dz=slot.sphere.center.z-camZ;
       slot.g.visible=(dx*dx+dz*dz<=propLimSq)&&_lodFrustum.intersectsSphere(slot.sphere);
     }
     for(let i=0;i<valleyDynPool.length;i++){
       const slot=valleyDynPool[i];
       if(!slot.active)continue;
       const dx=slot.g.position.x-camX,dz=slot.g.position.z-camZ;
       slot.sphere.center.set(slot.g.position.x,slot.g.position.y+0.8,slot.g.position.z);
       slot.g.visible=(dx*dx+dz*dz<=propLimSq)&&_lodFrustum.intersectsSphere(slot.sphere);
     }
   }
   for(let i=0;i<streamChunks.length;i++){
     const ch=streamChunks[i];
     const inF=_lodFrustum.intersectsSphere(ch.sphere);
     const lod=classifyChunkLod({
       cx:ch.cx,cz:ch.cz,camX:cam.position.x,camZ:cam.position.z,
       focusX:predFocus.x,focusZ:predFocus.z,
       nearDist:isLowEnd?32:(isMobile?42:68),
       midDist:isLowEnd?330:(isMobile?410:560),
       prevLod:ch.lod,hysteresis:20,distScale:curVegDistScale,inFrustum:inF,
     });
     const dist=Math.hypot(ch.cx-cam.position.x,ch.cz-cam.position.z);
     _treeTargets[i].lod=lod;
     _treeTargets[i].dist=dist;
   }
   if(streamChunks.length){
     stepStreamingBudget(streamChunks,_treeTargets,isMobile?10:14);
     for(let i=0;i<streamChunks.length;i++){
       const ch=streamChunks[i];
       const showNear=!ch.alwaysMid&&ch.lod===LOD_NEAR;
       const showMid=ch.alwaysMid?(ch.lod===LOD_NEAR||ch.lod===LOD_MID):(ch.lod===LOD_MID);
       const nearShadow=!isMobile&&!isLowEnd&&!isLowRam&&sun.castShadow&&showNear&&Math.hypot(ch.cx-vs.x,ch.cz-vs.z)<=curShadowRange+16;
       for(let m=0;m<ch.nearMeshes.length;m++){
         const nm=ch.nearMeshes[m];
         nm.visible=ch.alwaysMid?showMid:showNear;
         if(nm.castShadow!==nearShadow)nm.castShadow=nearShadow;
       }
       ch.midMesh.visible=showMid;
     }
   }
   for(let i=0;i<lodChunks.length;i++){
     const ch=lodChunks[i];
     const limit=ch.maxDist*1.38*curVegDistScale;
     const dx=ch.cx-cam.position.x,dz=ch.cz-cam.position.z;
     ch.mesh.visible=dx*dx+dz*dz<=limit*limit&&_lodFrustum.intersectsSphere(ch.sphere);
   }
 }
 // ── Phase 4: Water, Audio & Fog Sync ──
 const waterSimDist=380;
 let nearestRiverDist=0;
 if(isForestNow){
   nearestRiverDist=forestMap.riverDistAt(vs.x,vs.z);
 }else{
   nearestRiverDist=Math.min(Math.abs(vs.z-riverZ(vs.x)),Math.abs(vs.x-streamX(vs.z)));
   for(let li=0;li<lakes.length;li++){
     const lk=lakes[li];
     const ld=Math.max(0,Math.hypot(vs.x-lk[0],vs.z-lk[1])-lk[2]);
     if(ld<nearestRiverDist)nearestRiverDist=ld;
   }
 }
 if(!isForestNow){
   const nearWater=nearestRiverDist<=waterSimDist;
   if(Math.hypot(vs.x-fx0,vs.z-40)<=waterSimDist){
     valleyWfMat.uniforms.uTime.value=tSecNow;
   }
   reactiveWater.update(tSecNow,vs.x,vs.z,fx,fz,vs.v,isWet,curDepth,vs.st,simDt,gnd,WHEEL_OFFSETS,nearWater);
 }
 const curPhysQ=activePhysQuery();
 const curSurf=curPhysQ.surfaceAt(vs.x,vs.z,vs.y);
 const curWaterfallDist=isForestNow?Math.hypot(vs.x+10,vs.z+42):Math.hypot(vs.x-fx0,vs.z-40);
 audio.update(realDt,{
   engineOn:!wrecked&&!timeUp&&!levelComplete,
   inLobby:inLobby||!run,
   gameOver:Boolean(wrecked||timeUp||levelComplete),
   timeScale:1.0,
   surf:curSurf,
   speed:vs.v,throttle:vs.throttle,braking:vs.braking,reversing:vs.reversing,
   slip:vs.slip,inWater:isWet,waterDepth:curDepth,
   onRoad:curPhysQ.onRoadAt(vs.x,vs.z),inSnow:!isForestNow&&vs.y>20,
   inMud:curSurf==='mud',inForest:isForestNow,
   altitude:vs.y,riverDist:nearestRiverDist,waterfallDist:curWaterfallDist,
   rainLevel:isForestNow?0.52:0,
 });
 // Steady misty exponential fog & anomaly eclipse/lightning modulation synced across terrain, trees, water & tracks
 const stMod=stageState&&stageState.modifiers?stageState.modifiers:null;
 const fogMult=stMod?(stMod.fogMult||1.0):1.0;
 const ecl=stMod?(stMod.eclipseAmt||0):0;
 const lFlash=stMod?(stMod.lightningFlash||0):0;
 const targetFogDensity=((isForestNow?forestMap.fogDensity:FOG_DENSITY)*fogMult)/Math.max(0.84,(currentLevel.fogScale||1.0)*Math.max(0.85,curVegDistScale));
 scene.fog.density+=(targetFogDensity-scene.fog.density)*(1-Math.exp(-realDt*2.5));
 const baseSunI=isForestNow?1.02:1.14;
 const baseHemiI=isForestNow?0.42:0.44;
 sun.intensity=baseSunI*(1-ecl*0.84)+lFlash*1.35;
 hemiLight.intensity=baseHemiI*(1-ecl*0.72)+lFlash*0.65;
 if(stormFlashEl){
   const sOp=stMod&&stMod.stormActive&&stageState.stormTouching?0.68:lFlash*0.42;
   const sOpStr=sOp>0.02?sOp.toFixed(2):'0';
   if(sOpStr!==_lastStormOp){_lastStormOp=sOpStr;stormFlashEl.style.opacity=sOpStr;}
 }
 tracks.mesh.material.uniforms.uFogColor.value.copy(scene.fog.color);
 tracks.mesh.material.uniforms.uFogDensity.value=scene.fog.density;
 if(isForestNow){
   forestMap.update(simDt,tSecNow,cam,vs,curVegDistScale,scene.fog.color,scene.fog.density,curShadowRange);
 }else{
   reactiveWater.uniforms.uFogColor.value.copy(scene.fog.color);
   reactiveWater.uniforms.uFogDensity.value=scene.fog.density;
   valleyWfMat.uniforms.uFogColor.value.copy(scene.fog.color);
   valleyWfMat.uniforms.uFogDensity.value=scene.fog.density;
 }
 // ── Phase 6: Adaptive GPU Scaler & Low-Frequency HUD Updates ──
 const turnRate=((vs.a-prevYaw)/Math.max(realDt,0.008));
 prevYaw=vs.a;
 if(!isSoftwareGl&&qualityPreset!=='low'&&run&&!inLobby){
   const gRes=stepGpuScaler(gpuScaler,rawMs,{targetFrameMs,workMs:prevFrameWorkMs});
   const curBypass=post&&post.isBypassed?post.isBypassed():false;
   if(optVigEl){
     const wantVig=curBypass?(impactFlash>0.05?'0.85':'1'):'0';
     if(wantVig!==_lastOptVig){_lastOptVig=wantVig;optVigEl.style.opacity=wantVig;}
   }
   if(gRes.changed){
     const presetCfg=QUALITY_PRESETS[qualityPreset];
     curVegDistScale=Math.min(presetCfg.vegScale,gRes.settings.vegDistScale||1.0);
     curShadowRange=Math.min(presetCfg.shadowRange,gRes.settings.shadowRange||presetCfg.shadowRange);
     curShadowStep=presetCfg.shadowStep||1;
     if(post){
       // Lock postBypass to presetCfg mid-session to avoid toneMapping flips & synchronous shader recompiles
       post.setQuality({
         blurSamples:Math.min(presetCfg.blurSamples,gRes.settings.blurSamples||presetCfg.blurSamples),
         bloomEnabled:presetCfg.bloom&&Boolean(gRes.settings.bloomEnabled),
         postBypass:presetCfg.postBypass,
       });
     }
     const nextH=Math.min(presetCfg.maxHeight,gRes.settings.targetHeight||720);
     if(nextH!==curTargetHeight){
       // Apply resolution step-downs immediately so high-speed heat/lag drops right away
       if(nextH<curTargetHeight){
         curTargetHeight=nextH;
         pendingTargetHeight=null;
         fit();
       }else{
         pendingTargetHeight=nextH;
       }
     }
   }
   if(pendingTargetHeight!==null&&(!run||inLobby||Math.abs(vs.v)<2.5)){
     curTargetHeight=pendingTargetHeight;
     pendingTargetHeight=null;
     fit();
   }
 }else if(optVigEl&&_lastOptVig!=='1'){
   _lastOptVig='1';
   optVigEl.style.opacity='1';
 }
 updateHudLevelText();
 const kmhNum=Math.min(activeVehicleSpecs.maxSpeedKmh||230,Math.round(Math.abs(vs.v)*3.6));
 const spdTxt=kmhNum+' km/h';
 if(spdTxt!==_lastSpdTxt){_lastSpdTxt=spdTxt;$('spd').textContent=spdTxt}
 const gTxt=vs.reversing||vs.gear<0?'R':String(vs.gear||1);
 if(gearEl){
   if(gTxt!==_lastGearTxt){_lastGearTxt=gTxt;gearEl.textContent=gTxt}
 }
 if(hudRpmFillEl){
   const maxK=activeVehicleSpecs.maxSpeedKmh||230;
   const gNum=Math.max(1,Math.abs(vs.gear||1));
   const gSpan=maxK/5;
   const inGearFrac=vs.reversing?Math.min(1,kmhNum/38):clamp((kmhNum-(gNum-1)*gSpan)/Math.max(14,gSpan),0,1.05);
   const hudRpmNorm=clamp(0.10+inGearFrac*0.80+(vs.throttle||0)*0.12,0.08,1.0);
   const rpmPct=Math.round(hudRpmNorm*100);
   if(rpmPct!==_lastHudRpm){
     _lastHudRpm=rpmPct;
     hudRpmFillEl.style.transform='scaleX('+(rpmPct*0.01).toFixed(2)+')';
   }
   const isRed=hudRpmNorm>0.84;
   if(isRed!==_lastHudRed){
     _lastHudRed=isRed;
     hudRpmFillEl.classList.toggle('redline',isRed);
   }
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
     if(low!==_lastLamp4x4){_lastLamp4x4=low;lamp4x4El.classList.toggle('on-green',low);}
   }
   if(lampBrkEl){
     const bLit=Boolean(vs.braking);
     if(bLit!==_lastLampBrk){_lastLampBrk=bLit;lampBrkEl.classList.toggle('on-red',bLit);}
   }
   if(lampDmgEl){
     const cd=vs.carDamage||0;
     const dState=cd>=0.65?'red':cd>=0.28?'amber':'';
     if(dState!==_lastLampDmg){
       _lastLampDmg=dState;
       lampDmgEl.classList.toggle('on-red',dState==='red');
       lampDmgEl.classList.toggle('on-amber',dState==='amber');
     }
   }
 }
 impactFlash*=Math.exp(-realDt*4.5);
 drawMap(false,now);
 // ── Phase 7: Render ──
 skyDome.position.copy(cam.position);
 _mbRawInput.speed=run&&!inLobby?rp.v:0;
 _mbRawInput.turnRate=run&&!inLobby?turnRate:0;
 _mbRawInput.slip=run&&!inLobby?vs.slip:0;
 _mbRawInput.impact=impactFlash;
 const rawMb=computeMotionBlurParams(_mbRawInput);
 _mbParams.strength=rawMb.strength*0.56;
 _mbParams.panX=rawMb.panX*0.56;
 _mbParams.chroma=qualityPreset==='high'?rawMb.chroma*0.42:0;
 _mbParams.focalRadius=Math.max(0.20,rawMb.focalRadius);
 post.render(scene,cam,_mbParams,impactFlash*0.38);
 prevFrameWorkMs=performance.now()-workStartMs;
 if(isSoftwareGl)afterDraw(()=>loop(performance.now()));
 else frameId=requestAnimationFrame(loop)}
if(isSoftwareGl)frameId=setTimeout(()=>loop(performance.now()),0);
else frameId=requestAnimationFrame(loop);
})().catch(err=>{
  const msg=err&&err.message?err.message:(err&&err.type?`Event(${err.type})`:String(err));
  console.error('Failed to boot Kashmir Rally:',msg,err);
  hideSplash(false);
});
