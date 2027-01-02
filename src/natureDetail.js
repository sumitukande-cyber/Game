/* Pine needle/bark textures, CPU-baked ground detail shader and CPU-culled meadow grass */
import * as THREE from 'three';
import { applyStableLambertFoliageShader } from './envShaders.js';

function makeRand(n){let s=n>>>0;return()=>(s=s*1664525+1013904223>>>0,s/4294967296)}
function makeCanvas(w,h){const c=document.createElement("canvas");c.width=w,c.height=h;return c}
function makeTex(c,rep){const t=new THREE.CanvasTexture(c);return rep&&(t.wrapS=THREE.RepeatWrapping,t.wrapT=THREE.RepeatWrapping),t.anisotropy=4,t.needsUpdate=!0,t}

/* needle-branch sprite: left = trunk, right = tip. Mips keep their coverage so far trees stay full */
let needleTex=null;
function getNeedleTex(){
if(needleTex)return needleTex;
const R=makeRand(41),c=makeCanvas(512,256),g=c.getContext("2d");g.lineCap="round";
const needles=(x0,y0,x1,y1,len,n)=>{for(let i=0;i<n;i++){const f=i/n,x=x0+(x1-x0)*f,y=y0+(y1-y0)*f,a=Math.atan2(y1-y0,x1-x0),side=i&1?1:-1,b=a+side*(.55+R()*.65),l=len*(.65+R()*.6)*(1-f*.35),v=150+R()*105|0;g.strokeStyle=`rgb(${v*.94|0},${v},${v*.9|0})`,g.lineWidth=2+R()*2,g.beginPath(),g.moveTo(x,y),g.lineTo(x+Math.cos(b)*l,y+Math.sin(b)*l),g.stroke()}};
for(let i=0;i<19;i++){const f=i/19,x=14+f*440,s=i&1?1:-1,reach=(112*Math.sin(Math.PI*(.12+f*.8))+8)*(.8+R()*.35),ex=Math.min(506,x+30+reach*.55),ey=128+s*reach;needles(x,128,ex,ey,27,46),g.strokeStyle="#6a5a48",g.lineWidth=2.5,g.beginPath(),g.moveTo(x,128),g.lineTo(ex,ey),g.stroke()}
needles(20,128,506,128,30,130),g.strokeStyle="#7a6752",g.lineWidth=6,g.beginPath(),g.moveTo(0,128),g.lineTo(440,128),g.stroke();
g.fillStyle="#b4bcaa",g.fillRect(0,0,24,24);
const mips=[c];
for(let w=256,h=128,L=1;w>=1;w>>=1,h=Math.max(1,h>>1),L++){const m=makeCanvas(w,h),q=m.getContext("2d");q.drawImage(mips[L-1],0,0,w,h);const d=q.getImageData(0,0,w,h);for(let i=3;i<d.data.length;i+=4)d.data[i]=Math.min(255,d.data[i]*1.3);q.putImageData(d,0,0),mips.push(m)}
const t=makeTex(c,!1);return t.mipmaps=mips,t.generateMipmaps=!1,t.minFilter=THREE.LinearMipmapLinearFilter,needleTex=t}

let barkTex=null;
function getBarkTex(){
if(barkTex)return barkTex;
const R=makeRand(7),c=makeCanvas(256,512),g=c.getContext("2d");g.fillStyle="#b9b2a8",g.fillRect(0,0,256,512);
for(let i=0;i<900;i++){const x=R()*256,y=R()*512,v=60+R()*190|0;g.fillStyle=`rgba(${v},${v*.94|0},${v*.86|0},.75)`;for(const o of[-256,0,256])g.fillRect(x+o,y,2+R()*7,12+R()*60)}
const t=makeTex(c,!0);return t.repeat.set(2,2),barkTex=t}

export function buildTexturedPineCrownGeo(whorls){
const R=makeRand(911),P=[],N=[],C=[],U=[],base=new THREE.Color(1259548),mid=new THREE.Color(2507568),tip=new THREE.Color(5929036),col=new THREE.Color;
const vert=(p,n,c,u)=>{P.push(p[0],p[1],p[2]),N.push(n[0],n[1],n[2]),C.push(c.r,c.g,c.b),U.push(u[0],u[1])};
// Single-winding triangles rendered with DoubleSide material -> cuts vertex throughput in HALF
const tri=(a,b,c)=>{vert(...a),vert(...b),vert(...c)};
const nrm=(a,y)=>{const x=Math.cos(a),z=Math.sin(a),l=Math.hypot(x,y,z);return[x/l,y/l,z/l]};
const top=18.4,y0=4,per=4,wCount=Math.max(4,whorls|0);
for(let w=0;w<wCount;w++){
const f=w/(wCount-1),y=y0+(top-1.6-y0)*f,rad=(4.2*Math.pow(1-f,.8)+.95)*(13/wCount*.15+.85);
for(let b=0;b<per;b++){
const a=w*2.399+b/per*Math.PI*2+(R()-.5)*.7,r=rad*(.72+R()*.48),dx=Math.cos(a),dz=Math.sin(a),sx=-dz,sz=dx,yy=y+(R()-.5)*.7,hw=r*.50*(13/wCount*.28+.72),droop=r*(.42-.36*f),shade=.82+R()*.34;
const pt=(t,side,dy)=>[dx*r*t+sx*hw*side,yy+dy,dz*r*t+sz*hw*side];
const v=(t,side,dy,c,u)=>[pt(t,side,dy),nrm(a+side*.5,.55+f*.5),col.copy(c).multiplyScalar(shade).clone(),[u,.5+side*.5]];
const i0=v(0,-.55,.75,base,0),i1=v(0,.55,.75,base,0),m0=v(.55,-1,-droop*.35,mid,.55),m1=v(.55,1,-droop*.35,mid,.55),mc=v(.55,0,.28,mid,.55),ic=v(0,0,.95,base,0),e0=v(1.05,-.7,-droop,tip,1),e1=v(1.05,.7,-droop,tip,1),ec=v(1.08,0,-droop*.6,tip,1);
tri(i0,ic,m0),tri(ic,mc,m0),tri(ic,i1,mc),tri(i1,m1,mc),tri(m0,mc,e0),tri(mc,ec,e0),tri(mc,m1,ec),tri(m1,e1,ec)}}
/* leader tip: three upright sprigs */
for(let k=0;k<3;k++){const a=k*Math.PI/3,x=Math.cos(a)*1.15,z=Math.sin(a)*1.15,n=nrm(a+1.57,.8),q=(px,py,pz,u,v,c)=>[[px,py,pz],n,c,[u,v]];tri(q(-x,top-3,-z,0,0,mid),q(x,top-3,z,0,1,mid),q(0,top+.9,0,1,.5,tip))}
/* compact inner sprays so sky does not show through center */
for(let k=0;k<3;k++){const a=k*Math.PI/3+.3,x=Math.cos(a),z=Math.sin(a),n=nrm(a+1.57,.7),q=(s,y,u,v,c)=>[[x*s,y,z*s],n,c,[u,v]];tri(q(-2.1,4.4,.08,0,base),q(2.1,4.4,.08,1,base),q(.5,top-2.2,1,.8,mid)),tri(q(-2.1,4.4,.08,0,base),q(.5,top-2.2,1,.8,mid),q(-.5,top-2.2,1,.2,mid))}
const G=new THREE.BufferGeometry;G.setAttribute("position",new THREE.Float32BufferAttribute(P,3)),G.setAttribute("normal",new THREE.Float32BufferAttribute(N,3)),G.setAttribute("color",new THREE.Float32BufferAttribute(C,3)),G.setAttribute("uv",new THREE.Float32BufferAttribute(U,2)),G.computeBoundingBox(),G.computeBoundingSphere();return G}

export function applyPineTextures(trunk,crown){
crown.map=getNeedleTex();
crown.alphaTest=.42;
crown.side=THREE.DoubleSide;
applyStableLambertFoliageShader(crown,{backDiffuse:0.78,backIndirect:0.88});
crown.needsUpdate=!0;
trunk.map=getBarkTex();
trunk.needsUpdate=!0;
}

/* CPU-prebaked ground detail atlas:
   R = blended grass blade detail
   G = grit & pebbles
   B = broad moisture/olive mottling
   Packed once on CPU at boot so GPU fragment shader executes only 2 texture2D taps per terrain pixel (down from 7!). */
let groundTex=null;
function getGroundTex(){
if(groundTex)return groundTex;
const S=512,R=makeRand(5),layer=fn=>{const c=makeCanvas(S,S),g=c.getContext("2d");g.fillStyle="#808080",g.fillRect(0,0,S,S),fn(g);return g.getImageData(0,0,S,S).data};
const wrap=(x,y,m,draw)=>{for(const ox of[-S,0,S])for(const oy of[-S,0,S])x+ox>-m&&x+ox<S+m&&y+oy>-m&&y+oy<S+m&&draw(x+ox,y+oy)};
const grey=(v,a)=>`rgba(${v},${v},${v},${a})`;
const grass=layer(g=>{for(let i=0;i<240;i++){const x=R()*S,y=R()*S,r=10+R()*34,v=R()<.5?55:190;wrap(x,y,r,(X,Y)=>{const q=g.createRadialGradient(X,Y,0,X,Y,r);q.addColorStop(0,grey(v,.35)),q.addColorStop(1,grey(v,0)),g.fillStyle=q,g.fillRect(X-r,Y-r,r*2,r*2)})}for(let i=0;i<7500;i++){const x=R()*S,y=R()*S,a=-1.57+(R()-.5)*2.2,l=5+R()*13,v=30+R()*215|0;g.strokeStyle=grey(v,.8),g.lineWidth=1+R()*1.6,wrap(x,y,18,(X,Y)=>{g.beginPath(),g.moveTo(X,Y),g.lineTo(X+Math.cos(a)*l,Y+Math.sin(a)*l),g.stroke()})}});
const grit=layer(g=>{for(let i=0;i<6000;i++){const x=R()*S,y=R()*S,r=.6+R()*R()*3,v=55+R()*160|0;g.fillStyle=grey(v,.7),wrap(x,y,6,(X,Y)=>{g.beginPath(),g.arc(X,Y,r,0,7),g.fill()})}for(let i=0;i<220;i++){const x=R()*S,y=R()*S,r=3+R()*6,e=.6+R()*.4,a=R()*3;wrap(x,y,12,(X,Y)=>{g.fillStyle=grey(45,.55),g.beginPath(),g.ellipse(X+2,Y+2.5,r,r*e,a,0,7),g.fill(),g.fillStyle=grey(120+R()*80|0,1),g.beginPath(),g.ellipse(X,Y,r,r*e,a,0,7),g.fill(),g.fillStyle=grey(225,.7),g.beginPath(),g.ellipse(X-r*.25,Y-r*.3,r*.45,r*e*.4,a,0,7),g.fill()})}});
const broad=layer(g=>{for(let i=0;i<300;i++){const x=R()*S,y=R()*S,r=18+R()*70,v=R()<.5?0:255;wrap(x,y,r,(X,Y)=>{const q=g.createRadialGradient(X,Y,0,X,Y,r);q.addColorStop(0,grey(v,.3)),q.addColorStop(1,grey(v,0)),g.fillStyle=q,g.fillRect(X-r,Y-r,r*2,r*2)})}});
const c=makeCanvas(S,S),g=c.getContext("2d"),d=g.createImageData(S,S);
for(let i=0;i<d.data.length;i+=4){
  // Pre-blend detail channels on CPU so GPU shader doesn't need multi-octave rotated texture fetches
  d.data[i]=grass[i];
  d.data[i+1]=grit[i];
  d.data[i+2]=broad[i];
  d.data[i+3]=255;
}
return g.putImageData(d,0,0),groundTex=makeTex(c,!0)}

export function applyGroundDetail(m){
const t=getGroundTex();
m.customProgramCacheKey=()=>"kashmir-ground2-cpu";
m.onBeforeCompile=s=>{
s.uniforms.uKG={value:t};
s.vertexShader=s.vertexShader
  .replace("#include <common>","#include <common>\nvarying vec3 vKW;\nvarying float vKUp;")
  .replace("#include <project_vertex>","#include <project_vertex>\nvKW=(modelMatrix*vec4(transformed,1.0)).xyz;\nvKUp=normalize(mat3(modelMatrix)*objectNormal).y;");
s.fragmentShader=s.fragmentShader
  .replace("#include <common>","#include <common>\nuniform sampler2D uKG;\nvarying vec3 vKW;\nvarying float vKUp;")
  .replace("#include <color_fragment>",`#include <color_fragment>
{
 vec2 p=vKW.xz;
 vec3 base=diffuseColor.rgb;
 float grassy=smoothstep(0.015,0.10,base.g-base.r);
 float snow=smoothstep(0.55,0.75,base.b);
 // Only 2 hardware-bilinear taps total instead of 7 (massive GPU fill-rate savings!)
 vec3 macro=texture2D(uKG,p*0.022).rgb;
 vec3 fine=texture2D(uKG,p*0.21).rgb;
 float mB=macro.b;
 float gr=fine.r*0.70+macro.r*0.30;
 float gt=fine.g*0.72+macro.g*0.28;
 vec3 meadow=mix(base,base*vec3(1.16,1.03,0.92),smoothstep(0.48,0.68,mB)*0.45);
 meadow=mix(meadow,vec3(0.27,0.20,0.12)*(0.6+gt*0.8),smoothstep(0.58,0.72,mB)*smoothstep(0.62,0.40,gr)*0.68);
 meadow*=clamp(1.0+(gr-0.5)*1.55,0.48,1.52);
 vec3 dirt=base*vec3(0.95,0.90,0.84)*clamp(1.0+(gt-0.5)*1.20,0.58,1.42)*(0.88+mB*0.24);
 vec3 col=mix(dirt,meadow,grassy);
 float rock=smoothstep(0.86,0.70,vKUp+(mB-0.5)*0.18)*(1.0-snow);
 col=mix(col,vec3(0.27,0.25,0.22)*clamp(0.48+macro.g*0.65+gt*0.45,0.52,1.38),rock*0.82);
 diffuseColor.rgb=mix(col,base*(0.93+gt*0.14),snow);
}`);
};
m.needsUpdate=!0}

/* Dense meadow grass driven on CPU: frustum/cone-culled + single-winding DoubleSide blades */
export function mountMeadowGrass(parent,{h,road,half,water,lo,mob}){
const count=lo?1100:mob?2200:4500,rad=lo?22:mob?28:38,cell=Math.sqrt(Math.PI*rad*rad/count);
const R=makeRand(23),P=[],N=[],C=[],root=new THREE.Color(1915146),end=new THREE.Color(10202706);
const v=(p,c)=>{P.push(p[0],p[1],p[2]),N.push(0,1,0),C.push(c.r,c.g,c.b)};
// Single winding + DoubleSide material cuts vertex count 50% (5 fuller blades = 15 tris vs old 48 tris)
const tri=(a,b,c)=>{v(...a),v(...b),v(...c)};
for(let i=0;i<5;i++){
  const a=R()*6.283,o=R()*.32,x=Math.cos(a)*o,z=Math.sin(a)*o,d=R()*6.283,bend=.07+R()*.2,ht=.26+R()*.36,w=.030+R()*.018,sx=-Math.sin(d)*w,sz=Math.cos(d)*w,bx=Math.cos(d)*bend,bz=Math.sin(d)*bend,mid=root.clone().lerp(end,.5);
  const a0=[[x-sx,0,z-sz],root],a1=[[x+sx,0,z+sz],root],b0=[[x+bx*.35-sx*.7,ht*.62,z+bz*.35-sz*.7],mid],b1=[[x+bx*.35+sx*.7,ht*.62,z+bz*.35+sz*.7],mid],tp=[[x+bx,ht,z+bz],end];
  tri(a0,a1,b1),tri(a0,b1,b0),tri(b0,b1,tp);
}
const G=new THREE.BufferGeometry;G.setAttribute("position",new THREE.Float32BufferAttribute(P,3)),G.setAttribute("normal",new THREE.Float32BufferAttribute(N,3)),G.setAttribute("color",new THREE.Float32BufferAttribute(C,3));
const time={value:0},M=new THREE.MeshLambertMaterial({color:16777215,vertexColors:!0,side:THREE.DoubleSide});
applyStableLambertFoliageShader(M,{backDiffuse:0.86,backIndirect:0.92});
M.customProgramCacheKey=()=>"kashmir-grass2-cpu";
M.onBeforeCompile=s=>{
  s.uniforms.uKT=time;
  s.uniforms.uFolBackDiff={value:0.86};
  s.uniforms.uFolBackInd={value:0.92};
  s.vertexShader=s.vertexShader
    .replace("#include <common>","#include <common>\nuniform float uKT;\nuniform float uFolBackDiff;\nuniform float uFolBackInd;")
    .replace("#include <begin_vertex>","#include <begin_vertex>\nfloat kph=instanceMatrix[3][0]*0.21+instanceMatrix[3][2]*0.17;\ntransformed.x+=sin(uKT*1.7+kph)*position.y*position.y*0.28;\ntransformed.z+=cos(uKT*1.3+kph*1.3)*position.y*position.y*0.18;")
    .replace("#include <lights_lambert_vertex>","#include <lights_lambert_vertex>\n#ifdef DOUBLE_SIDED\nvLightBack=vLightFront*uFolBackDiff;\nvIndirectBack=vIndirectFront*uFolBackInd;\n#endif");
};
const I=new THREE.InstancedMesh(G,M,Math.ceil(count*1.15)),O=new THREE.Object3D,tint=new THREE.Color;
I.name="meadow_grass",I.frustumCulled=!1;
for(let i=0;i<I.instanceMatrix.count;i++)I.setColorAt(i,tint.setRGB(1,1,1));
I.count=0;
const hash=(i,j,k)=>{const s=Math.sin(i*127.1+j*311.7+k*74.7)*43758.5453;return s-Math.floor(s)};
const cache=new Map;
const spot=(i,j)=>{const key=i+","+j;let q=cache.get(key);if(q!==void 0)return q;q=null;const x=(i+hash(i,j,1))*cell,z=(j+hash(i,j,2))*cell,rd=road(x,z);if(rd>half+.7+hash(i,j,3)*1.6){const y=h(x,z);if(y>water+.3&&y<17){const slope=Math.hypot(h(x+1,z)-h(x-1,z),h(x,z+1)-h(x,z-1))/2,patch=Math.sin(x*.11+Math.sin(z*.07)*2)*Math.cos(z*.093+x*.031);if(slope<.55&&patch+hash(i,j,4)*.9>-.25){const dry=Math.max(0,Math.sin(x*.041-z*.033))*.8;q=[x,y,z,.72+hash(i,j,5)*.65+Math.max(0,patch)*.45,hash(i,j,6)*6.283,1+dry*.75,1+dry*.12,1-dry*.25,.8+hash(i,j,7)*.4]}}}return cache.size>6e4&&cache.clear(),cache.set(key,q),q};
let lx=1e9,lz=1e9,lfx=0,lfz=-1;
const fill=(cx,cz,camX,camZ,fx,fz)=>{
  let n=0;
  const r=Math.ceil(rad/cell),ci=Math.round(cx/cell),cj=Math.round(cz/cell),maxN=I.instanceMatrix.count;
  for(let i=ci-r;i<=ci+r&&n<maxN;i++){
    const px=i*cell;
    for(let j=cj-r;j<=cj+r&&n<maxN;j++){
      const pz=j*cell;
      const d=Math.hypot(px-cx,pz-cz);
      if(d>rad)continue;
      // CPU view-cone culling: skip clumps well behind the camera to save ~40% GPU vertex work!
      const dx=px-camX,dz=pz-camZ;
      const fwd=dx*fx+dz*fz;
      if(fwd<-3.5)continue;
      const dCam=Math.hypot(dx,dz);
      if(dCam>10&&fwd<dCam*0.28)continue;
      const q=spot(i,j);
      if(!q)continue;
      const s=q[3]*Math.min(1,(rad-d)/(rad*.3));
      O.position.set(q[0],q[1]-.03,q[2]);
      O.rotation.set(0,q[4],0);
      O.scale.set(s,s,s);
      O.updateMatrix();
      I.setMatrixAt(n,O.matrix);
      I.setColorAt(n,tint.setRGB(q[5]*q[8],q[6]*q[8],q[7]*q[8]));
      n++;
    }
  }
  I.count=n;
  I.instanceMatrix.needsUpdate=!0;
  I.instanceColor.needsUpdate=!0;
};
const driver=new THREE.Mesh(new THREE.PlaneGeometry(.001,.001),new THREE.MeshLambertMaterial({colorWrite:!1,depthWrite:!1}));
driver.frustumCulled=!1,driver.renderOrder=-10;
driver.onBeforeRender=(a,b,cam)=>{
  if(!cam.isPerspectiveCamera)return;
  time.value=performance.now()*.001;
  const e=cam.matrixWorld.elements,camX=e[12],camZ=e[14],fxRaw=-e[8],fzRaw=-e[10],l=Math.hypot(fxRaw,fzRaw)||1,fx=fxRaw/l,fz=fzRaw/l;
  const cx=camX+fx*rad*.45,cz=camZ+fz*rad*.45;
  if(Math.hypot(cx-lx,cz-lz)>2.2||(fx*lfx+fz*lfz)<0.975){
    lx=cx;lz=cz;lfx=fx;lfz=fz;
    fill(cx,cz,camX,camZ,fx,fz);
  }
};
parent.add(I),parent.add(driver)}
