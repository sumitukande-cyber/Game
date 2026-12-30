# Prompt for AI Studio

I am making a 3D buggy off-road game for Android. I already have the game and my own .glb car models.
Add the physics and crash behaviour from the REFERENCE CODE below into my existing project.

Rules:
- First tell me which language and 3D engine my project uses, and your plan.
- Keep my cars, map, menus and controls. Do not replace them.
- The reference is JavaScript with Three.js r128. If my project uses something else (for example Kotlin), translate the logic, keeping the same numbers.
- Add one feature at a time and let me test it before the next.

Features and where they are in the code:
1. Four-wheel spring suspension, airtime, pitch and roll: step()
2. Small stones the wheels ride over, no damage: pebbles, pebble()
3. Trees, boulders, barrels, crates, fences: add(), build(), crash()
4. Barrels bounce, roll and settle on the ground, never sinking: world()
5. Damage, body dents and engine power loss: hurt(), repair()
6. No smoke.

For my .glb cars: find the four wheel nodes and use their positions in "mounts". Apply dents to the body mesh only.
7. Inner cockpit view (REFERENCE CODE 2): carbon dashboard, stitched steering wheel, live speed and rpm dials, map screen, vents, switches, gear stick, seats and roll cage.
   - Add a button that switches between the outside camera and the driver's seat camera.
   - Attach the cockpit to my car so it moves, tilts and shakes with it.
   - Connect the dials to the real speed and engine rpm, and the steering wheel to my steering input.
   - Use only the cockpit parts, not the demo's sky, ground or trees.
   - Keep it smooth on a phone: lower the shadow size and merge static meshes if needed.
Do features 1 to 6 first, then 7.

# REFERENCE CODE 1: driving and crashes

```javascript
const V=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z),view=document.getElementById('view'),hud=document.getElementById('hud');
const K={};
function btn(t,k,css){const b=document.createElement('button');b.textContent=t;b.style.cssText=css;b.onpointerdown=()=>K[k]=1;b.onpointerup=b.onpointerleave=b.onpointercancel=()=>K[k]=0;view.append(b)}
btn('◀','l','left:10px;bottom:14px');btn('▶','r','left:82px;bottom:14px');
btn('Gas','g','right:10px;bottom:78px');btn('Brake','b','right:10px;bottom:14px');btn('Reset','x','right:10px;top:8px;height:40px');
const map={ArrowUp:'g',ArrowDown:'b',ArrowLeft:'l',ArrowRight:'r',KeyR:'x'};
onkeydown=e=>{if(map[e.code]){K[map[e.code]]=1;e.preventDefault()}};onkeyup=e=>{if(map[e.code])K[map[e.code]]=0};

// Terrain: edit these numbers to shape your own track
const jumps=[[35,2],[150,3.2],[245,2.6]],dips=[[70,2.2,7],[200,2.8,9]];
function H(x,z){let h=.5*Math.sin(x*.07)*Math.cos(z*.09)+.3*Math.sin(z*.17+x*.03);
 const lane=Math.exp(-Math.pow(z/12,4));
 for(const[p,a]of jumps){const u=x-p;if(u>-12&&u<=0)h+=a*lane*Math.pow(1+u/12,2);else if(u>0&&u<3)h+=a*lane*(1-u/3)}
 for(const[p,d,w]of dips)h-=d*lane*Math.exp(-Math.pow((x-p)/w,2));
 if(x>95&&x<130)h+=.3*lane*Math.sin((x-95)*1.4);
 return h}
const scene=new THREE.Scene();scene.background=new THREE.Color(0xa9cbdc);scene.fog=new THREE.Fog(0xa9cbdc,70,230);
const cam=new THREE.PerspectiveCamera(65,1,.1,500),rd=new THREE.WebGLRenderer({antialias:true});rd.setPixelRatio(Math.min(devicePixelRatio,2));view.prepend(rd.domElement);
scene.add(new THREE.HemisphereLight(0xffffff,0x55603a,.8));const sun=new THREE.DirectionalLight(0xffedc8,.7);sun.position.set(-30,50,20);scene.add(sun);
const geo=new THREE.PlaneGeometry(400,160,800,160);geo.rotateX(-Math.PI/2);geo.translate(160,0,0);
const p=geo.attributes.position,col=[];
for(let i=0;i<p.count;i++){const x=p.getX(i),z=p.getZ(i);p.setY(i,H(x,z));const c=new THREE.Color(Math.abs(z)<6?0x9c7449:0x5c7d35);c.multiplyScalar(.9+.1*Math.sin(x*2.3)*Math.sin(z*1.9)+.06*H(x,z));col.push(c.r,c.g,c.b)}
geo.setAttribute('color',new THREE.Float32BufferAttribute(col,3));geo.computeVertexNormals();
scene.add(new THREE.Mesh(geo,new THREE.MeshLambertMaterial({vertexColors:true})));
const mat=c=>new THREE.MeshLambertMaterial({color:c});
function mesh(g,c,x,y,z,par=scene){const m=new THREE.Mesh(g,mat(c));m.position.set(x,y,z);par.add(m);return m}

const car=new THREE.Group();scene.add(car);
const shell=mesh(new THREE.BoxGeometry(3,.35,1.5,12,2,6),0x1f5344,0,0,0,car);mesh(new THREE.BoxGeometry(1.4,.6,1.4),0x1a1f1d,-.4,.5,0,car);const hood=mesh(new THREE.BoxGeometry(.8,.3,1.4,4,2,6),0xc73a26,1.05,.3,0,car);
const mounts=[[1.2,-.95,1],[1.2,.95,1],[-1.2,-.95,0],[-1.2,.95,0]].map(([x,z,front])=>{const g=new THREE.Group();car.add(g);
const t=mesh(new THREE.CylinderGeometry(.45,.45,.38,18),0x141414,0,0,0,g);t.rotation.x=Math.PI/2;mesh(new THREE.BoxGeometry(.55,.1,.4),0xcccccc,0,0,0,t).rotation.x=Math.PI/2;return{p:V(x,0,z),g,t,front}});

const M=1200,I=V(600,1500,1400);let pos,vel,q,w,steer=0,air=0,best=0,note='Hold Gas to drive';
function reset(x=0){pos=V(x,H(x,0)+1.2,0);vel=V();q=new THREE.Quaternion();w=V();air=0}
reset();
function step(dt){
 const up=V(0,1,0).applyQuaternion(q),fwd=V(1,0,0).applyQuaternion(q),F=V(0,-9.81*M,0),T=V();
 const push=(f,r)=>{F.add(f);T.add(r.clone().cross(f))};
 const wq=w.clone().applyQuaternion(q);let touching=0;
 steer+=(((K.l||0)-(K.r||0))*.5/(1+vel.length()*.05)-steer)*6*dt;
 for(const m of mounts){const r=m.p.clone().applyQuaternion(q),a=pos.clone().add(r);
  const comp=.9-(a.y-H(a.x,a.z)-pebble(a.x,a.z))/Math.max(up.y,.3);let drop=.45;
  if(comp>0&&up.y>.3){touching++;drop=.45-Math.min(comp,.4);
   const e=.3,n=V(H(a.x-e,a.z)-H(a.x+e,a.z),2*e,H(a.x,a.z-e)-H(a.x,a.z+e)).normalize();
   const rc=r.clone().addScaledVector(up,-.45),v=vel.clone().add(wq.clone().cross(rc));
   const N=Math.max(0,32000*comp+Math.max(0,comp-.3)*150000-3800*v.dot(n));
   push(n.clone().multiplyScalar(N),r);
   const f=fwd.clone();if(m.front)f.applyAxisAngle(up,steer);f.addScaledVector(n,-f.dot(n)).normalize();
   const side=n.clone().cross(f),lim=1.1*N;
   let long=(K.g&&vel.length()<33&&hp>0?2200*(.35+.0065*hp):0)-(K.b?(v.dot(f)>1?3500:1500):0)-v.dot(f)*25;
   long=Math.max(-lim,Math.min(lim,long));
   const lat=Math.max(-lim,Math.min(lim,-v.dot(side)*2500));
   push(f.multiplyScalar(long).addScaledVector(side,lat),rc)}
  m.g.position.set(m.p.x,-drop,m.p.z);m.g.rotation.y=m.front?steer:0;m.t.rotation.y-=vel.dot(fwd)*dt/.45}
 // Body hits the ground on hard landings and rollovers
 for(const x of[-1.5,1.5])for(const y of[-.15,.85])for(const z of[-.75,.75]){const r=V(x,y,z).applyQuaternion(q),a=pos.clone().add(r),d=H(a.x,a.z)-a.y;
  if(d>0){const v=vel.clone().add(wq.clone().cross(r)),N=Math.max(0,60000*d-5000*v.y);if(v.y<-6)hurt((-v.y-6)*3,V(x,y,z));push(V(-v.x*600,N,-v.z*600),r)}}
 F.addScaledVector(vel,-.6*vel.length()); // air resistance
 const inv=q.clone().invert(),t=T.applyQuaternion(inv);
 if(!touching){t.z+=((K.g||0)-(K.b||0))*2500;t.x+=((K.r||0)-(K.l||0))*900}
 w.x+=t.x/I.x*dt;w.y+=t.y/I.y*dt;w.z+=t.z/I.z*dt;w.multiplyScalar(1-(touching?1.2:.15)*dt);
 vel.addScaledVector(F,dt/M);pos.addScaledVector(vel,dt);
 const l=w.length();if(l>1e-6)q.multiply(new THREE.Quaternion().setFromAxisAngle(w.clone().divideScalar(l),l*dt));
 if(!touching)air+=dt;else{if(air>.35){best=Math.max(best,air);note=`Landed after ${air.toFixed(2)} s in the air`}air=0}}
let hp=100,cool=0;const objs=[],bits=[];
const shells=[shell,hood].map(m=>({m,orig:m.geometry.attributes.position.array.slice()}));
function hurt(n,at){if(cool>0||n<1)return;cool=.3;hp=Math.max(0,hp-n);note=hp?`Hit! ${Math.round(n)} damage`:'Wrecked. Press Reset';
 for(const{m}of shells){const a=m.geometry.attributes.position;for(let i=0;i<a.count;i++){const v=V().fromBufferAttribute(a,i),d=v.clone().add(m.position).distanceTo(at);
  if(d<1.3){const k=Math.min(.3,n*.012)*(1-d/1.3)*(.6+Math.random()*.8);a.setXYZ(i,v.x*(1-k*.6),v.y*(1-k),v.z*(1-k*.6))}}a.needsUpdate=true;m.geometry.computeVertexNormals()}}
function add(type,x,z){const g=new THREE.Group();g.position.set(x,H(x,z),z);scene.add(g);const o={type,g,x,z,v:V(),live:false,gone:false};
 if(type==='tree'){o.r=.3;mesh(new THREE.CylinderGeometry(.22,.32,2,8),0x5a3d28,0,1,0,g);mesh(new THREE.ConeGeometry(1.6,4.5,8),0x2e5030,0,4,0,g)}
 if(type==='stone'){o.r=.9;mesh(new THREE.DodecahedronGeometry(.9),0x80837e,0,.35,0,g)}
 if(type==='barrel'){o.r=.45;o.p=new THREE.Group();o.p.position.y=.55;g.add(o.p);mesh(new THREE.CylinderGeometry(.42,.42,1.1,14),0xc2451e,0,0,0,o.p);mesh(new THREE.BoxGeometry(.12,.8,.06),0xf3efe2,0,0,.41,o.p)}
 if(type==='crate'){o.r=.55;mesh(new THREE.BoxGeometry(1,1,1),0xb8864b,0,.5,0,g)}
 if(type==='fence'){o.r=.25;mesh(new THREE.BoxGeometry(.15,1.1,.15),0xd9c7a0,0,.55,0,g);mesh(new THREE.BoxGeometry(.08,.15,1.5),0xd9c7a0,0,.8,0,g)}
 objs.push(o)}
function build(){objs.forEach(o=>scene.remove(o.g));bits.forEach(b=>scene.remove(b.m));objs.length=bits.length=0;
 for(let x=-30;x<350;x+=7)for(const s of[-1,1])add('tree',x,s*(9+(x*7%11+11)%11));
 [[50,-3],[115,4],[125,-4],[180,-4],[190,3.5],[230,-3],[270,3],[300,-1],[315,4]].forEach(a=>add('stone',...a));
 for(const x of[20,100,222])for(let i=0;i<4;i++)add('barrel',x+(i%2),-2+i*1.3);
 for(const x of[85,170,285])for(let i=0;i<3;i++)add('crate',x,i*1.15-1);
 for(const x of[135,260])for(let i=0;i<6;i++)add('fence',x,i*1.5-3.8)}
function scatter(o,n,v){for(let i=0;i<n;i++){const m=mesh(new THREE.BoxGeometry(.7,.1,.18),o.type==='fence'?0xd9c7a0:0xb8864b,o.g.position.x,o.g.position.y+.5,o.g.position.z);
 bits.push({m,v:v.clone().multiplyScalar(.5+Math.random()).add(V(Math.random()*6-3,3+Math.random()*5,Math.random()*6-3))})}}
function crash(){const inv=q.clone().invert();
 for(const o of objs){if(o.gone||o.g.position.distanceToSquared(pos)>16)continue;
  const L=o.g.position.clone().setY(o.g.position.y+.6).sub(pos).applyQuaternion(inv);if(Math.abs(L.y)>1.5)continue;
  const C=V(Math.max(-1.65,Math.min(1.65,L.x)),Math.max(-.4,Math.min(.6,L.y)),Math.max(-1.1,Math.min(1.1,L.z)));
  const d=Math.hypot(L.x-C.x,L.z-C.z);if(d>o.r)continue;
  const r=C.clone().applyQuaternion(q),n=o.g.position.clone().sub(pos.clone().add(r)).setY(0);if(d<.01)n.copy(o.g.position).sub(pos).setY(0);n.normalize();
  const sp=vel.clone().add(w.clone().applyQuaternion(q).cross(r)).sub(o.v).dot(n);
  if(o.type==='tree'||o.type==='stone'){pos.addScaledVector(n,-(o.r-d));if(sp<=0)continue;
   const J=n.clone().multiplyScalar(-sp*1.3*M*.8);vel.addScaledVector(J,1/M);const t=r.clone().cross(J).applyQuaternion(inv);w.add(V(t.x/I.x,t.y/I.y,t.z/I.z).multiplyScalar(.6));
   hurt((sp-3)*(o.type==='stone'?2.6:2),C);if(o.type==='tree'&&sp>14){o.gone=true;o.fall=V(n.z,0,-n.x)}else o.shake=Math.min(.2,sp*.015)}
  else{if(sp<=.3)continue;const light=o.type==='barrel'?60:o.type==='crate'?45:30;vel.addScaledVector(n,-sp*2*light/(M+light));
   hurt((sp-6)*(light/60),C);const out=n.clone().multiplyScalar(sp*1.3);
   if(o.type==='barrel'){o.live=true;o.t=0;o.g.position.addScaledVector(n,o.r-d);o.v.copy(out).setY(Math.min(7,sp*.3))}else{o.gone=true;scene.remove(o.g);scatter(o,o.type==='crate'?9:4,out)}}}}
function world(dt){cool-=dt;
 for(const o of objs){const p=o.g.position;
  if(o.fall&&o.g.userData.a!==1.5){const a=Math.min(1.5,(o.g.userData.a||0)+dt*(.4+(o.g.userData.a||0)*3));o.g.userData.a=a;o.g.setRotationFromAxisAngle(o.fall,-a)}
  if(o.shake){o.g.rotation.z=Math.sin(performance.now()/40)*o.shake;o.shake*=Math.exp(-4*dt);if(o.shake<.002){o.shake=0;o.g.rotation.z=0}}
  if(o.live){o.v.y-=9.81*dt;p.addScaledVector(o.v,dt);const h=H(p.x,p.z)+pebble(p.x,p.z),ground=p.y<=h+.02;
   if(p.y<h){p.y=h;o.v.y=o.v.y<-2?-o.v.y*.35:0}
   const flat=Math.hypot(o.v.x,o.v.z);if(ground){const f=Math.exp(-1.6*dt);o.v.x*=f;o.v.z*=f;o.v.x-=(H(p.x+.3,p.z)-H(p.x-.3,p.z))/.6*9.81*dt;o.v.z-=(H(p.x,p.z+.3)-H(p.x,p.z-.3))/.6*9.81*dt}
   if(flat>.05)o.p.rotateOnWorldAxis(V(o.v.z/flat,0,-o.v.x/flat),flat*dt/(ground?.42:.8));
   const axis=V(0,1,0).applyQuaternion(o.p.quaternion);
   if(ground&&flat<2){const goal=Math.abs(axis.y)>.7?V(0,Math.sign(axis.y),0):axis.clone().setY(0).normalize();
    const fix=new THREE.Quaternion().setFromUnitVectors(axis,goal);o.p.quaternion.premultiply(new THREE.Quaternion().slerp(fix,Math.min(1,6*dt)))}
   o.t=(o.t||0)+dt;if(o.t>1&&ground&&flat<.4&&Math.abs(o.v.y)<.5){o.live=false;o.v.set(0,0,0)}}
  if(o.p){const u=Math.abs(V(0,1,0).applyQuaternion(o.p.quaternion).y);o.p.position.y=.55*u+.42*Math.sqrt(Math.max(0,1-u*u))}}
 for(const b of bits){b.v.y-=9.81*dt;b.m.position.addScaledVector(b.v,dt);const h=H(b.m.position.x,b.m.position.z)+.05;
  if(b.m.position.y<h){b.m.position.y=h;b.v.multiplyScalar(.6);b.v.y=Math.abs(b.v.y)*.5}else{b.m.rotation.x+=dt*6;b.m.rotation.y+=dt*4}}
}
function repair(){hp=100;note='Repaired';for(const{m,orig}of shells){m.geometry.attributes.position.array.set(orig);m.geometry.attributes.position.needsUpdate=true;m.geometry.computeVertexNormals()}build()}
build();
// Small stones: the wheels ride over them, with no damage
const pebbles=[];for(let i=0;i<260;i++){const x=8+(i*37.7)%315,z=((i*5.3)%9)-4.5,R=.3+(i%5)*.07,h=.08+(i%4)*.045;
 pebbles.push({x,z,R,h});const m=mesh(new THREE.DodecahedronGeometry(1),i%2?0x9a9a92:0x7d766a,x,H(x,z),z);m.scale.set(R,h,R);m.rotation.y=i}
function pebble(x,z){let top=0;for(const s of pebbles){const dx=x-s.x;if(dx>.5||dx<-.5)continue;const k=1-(dx*dx+(z-s.z)**2)/(s.R*s.R);if(k>0)top=Math.max(top,s.h*k)}return top}
let last=performance.now();const look=V();
function frame(now){const dt=Math.min((now-last)/1000,.04);last=now;
 if(K.x){reset(Math.max(0,pos.x-15));K.x=0;repair()}
 for(let i=0;i<8;i++){step(dt/8);crash()}world(dt);
 if(pos.x>330||pos.x<-35||Math.abs(pos.z)>70)reset();
 car.position.copy(pos);car.quaternion.copy(q);
 const W=view.clientWidth,Ht=view.clientHeight;rd.setSize(W,Ht);cam.aspect=W/Ht;cam.updateProjectionMatrix();
 const f=V(1,0,0).applyQuaternion(q);f.y=0;f.normalize();
 const want=pos.clone().addScaledVector(f,-9).add(V(0,3.8,0));want.y=Math.max(want.y,H(want.x,want.z)+1.5);
 cam.position.lerp(want,1-Math.exp(-5*dt));look.copy(pos).addScaledVector(f,3);cam.lookAt(look);
 hud.textContent=`${Math.round(vel.length()*3.6)} km/h\nAir time ${air.toFixed(2)} s\nBest ${best.toFixed(2)} s\nCar health ${Math.round(hp)}%\n${note}`;
 rd.render(scene,cam);requestAnimationFrame(frame)}
requestAnimationFrame(frame);
```

# REFERENCE CODE 2: inner cockpit

```javascript
const T=THREE,scene=new T.Scene(),cam=new T.PerspectiveCamera(60,1,.02,300),rd=new T.WebGLRenderer({antialias:true});
rd.setPixelRatio(Math.min(devicePixelRatio,2));rd.outputEncoding=T.sRGBEncoding;rd.toneMapping=T.ACESFilmicToneMapping;rd.shadowMap.enabled=true;rd.shadowMap.type=T.PCFSoftShadowMap;document.body.prepend(rd.domElement);
function canvas(w,h,draw){const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);const t=new T.CanvasTexture(c);t.encoding=T.sRGBEncoding;t.anisotropy=8;return t}
// Sky, also used for reflections
const sky=canvas(512,256,(g,w,h)=>{const l=g.createLinearGradient(0,0,0,h);l.addColorStop(0,'#3d6e9e');l.addColorStop(.48,'#e8d9bd');l.addColorStop(.52,'#6b5b3e');l.addColorStop(1,'#2a2418');g.fillStyle=l;g.fillRect(0,0,w,h);g.fillStyle='#fff6da';g.beginPath();g.arc(330,60,16,0,7);g.fill()});
sky.mapping=T.EquirectangularReflectionMapping;scene.background=sky;scene.environment=new T.PMREMGenerator(rd).fromEquirectangular(sky).texture;
const sun=new T.DirectionalLight(0xffe2b5,2.2);sun.position.set(2,4,-2);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-2,right:2,top:2,bottom:-2});sun.shadow.bias=-.001;scene.add(sun,new T.HemisphereLight(0xcfe0ff,0x403020,.35));
const noise=(base,v,rep)=>{const t=canvas(256,256,(g)=>{for(let x=0;x<256;x+=2)for(let y=0;y<256;y+=2){const n=base+Math.random()*v;g.fillStyle=`rgb(${n},${n},${n})`;g.fillRect(x,y,2,2)}});t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(rep,rep);return t};
const carbon=canvas(256,256,g=>{for(let x=0;x<16;x++)for(let y=0;y<16;y++){const a=(x+y)%4<2;const l=g.createLinearGradient(x*16,y*16,x*16+(a?16:0),y*16+(a?0:16));l.addColorStop(0,'#111');l.addColorStop(.5,'#4a4d52');l.addColorStop(1,'#111');g.fillStyle=l;g.fillRect(x*16,y*16,16,16)}});carbon.wrapS=carbon.wrapT=T.RepeatWrapping;carbon.repeat.set(4,2);
const std=o=>new T.MeshStandardMaterial(o),grain=noise(90,120,3);
const M={carbon:new T.MeshPhysicalMaterial({map:carbon,roughness:.35,clearcoat:1,clearcoatRoughness:.15}),leather:std({color:0x17130f,roughness:.6,bumpMap:grain,bumpScale:.004}),metal:std({color:0xc9ccd0,metalness:1,roughness:.28,roughnessMap:grain}),steel:std({color:0x2a2d30,metalness:.8,roughness:.45}),red:std({color:0xa81f16,roughness:.4}),stitch:std({color:0xe0a12b,roughness:.8}),paint:new T.MeshPhysicalMaterial({color:0x123c32,metalness:.5,roughness:.4,clearcoat:1}),dirt:std({color:0x8a6b45,roughness:1,map:noise(150,100,60)})};
function add(geo,m,x=0,y=0,z=0,p=scene){const o=new T.Mesh(geo,m);o.position.set(x,y,z);o.castShadow=o.receiveShadow=true;p.add(o);return o}
function slab(w,h,d,r,m,x,y,z,p){const s=new T.Shape(),a=w/2-r,b=h/2-r;s.absarc(a,b,r,0,Math.PI/2);s.absarc(-a,b,r,Math.PI/2,Math.PI);s.absarc(-a,-b,r,Math.PI,Math.PI*1.5);s.absarc(a,-b,r,Math.PI*1.5,Math.PI*2);
const g=new T.ExtrudeGeometry(s,{depth:d,bevelEnabled:true,bevelSize:.012,bevelThickness:.012,bevelSegments:3,curveSegments:10});g.translate(0,0,-d/2);return add(g,m,x,y,z,p)}
function tube(pts,r,m,p){return add(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(a=>new T.Vector3(...a)),false,'catmullrom',.1),64,r,14),m,0,0,0,p)}
// Dashboard
slab(1.7,.3,.22,.06,M.leather,0,.82,-.12);slab(1.62,.17,.02,.04,M.carbon,0,.8,.005);slab(.56,.09,.24,.04,M.leather,-.35,1,-.1);
for(const x of[-.78,-.08,.78]){add(new T.TorusGeometry(.045,.012,10,32),M.metal,x,.86,.035);for(let i=-2;i<3;i++)add(new T.BoxGeometry(.075,.006,.012),M.steel,x,.86+i*.014,.03)}
for(const x of[-.66,-.04,.66])for(const y of[-.07,.07])add(new T.SphereGeometry(.007,10,8),M.metal,x,.8+y,.03);
// Live instruments
const panel=document.createElement('canvas');panel.width=1024;panel.height=384;const g=panel.getContext('2d'),pt=new T.CanvasTexture(panel);pt.encoding=T.sRGBEncoding;
add(new T.PlaneGeometry(.46,.172),new T.MeshBasicMaterial({map:pt}),-.35,.925,.04);
function dial(x,v,max,name,red){g.save();g.translate(x,192);g.fillStyle='#07090a';g.beginPath();g.arc(0,0,180,0,7);g.fill();g.lineWidth=10;g.strokeStyle='#b9bdc2';g.stroke();g.textAlign='center';g.textBaseline='middle';g.font='bold 28px sans-serif';
for(let i=0;i<=40;i++){const a=2.36+i/40*4.71,c=Math.cos(a),s=Math.sin(a);g.strokeStyle=i/40>=red?'#ff3b2f':'#eee';g.lineWidth=i%5?3:7;g.beginPath();g.moveTo(c*(i%5?150:138),s*(i%5?150:138));g.lineTo(c*165,s*165);g.stroke();if(!(i%5)){g.fillStyle='#eee';g.fillText(Math.round(max*i/40),c*108,s*108)}}
g.fillText(name,0,72);g.rotate(2.36+v/max*4.71);g.fillStyle='#ff6a1f';g.beginPath();g.moveTo(-28,-8);g.lineTo(148,-2);g.lineTo(148,2);g.lineTo(-28,8);g.fill();g.beginPath();g.arc(0,0,20,0,7);g.fill();g.restore()}
// Centre screen
const map=canvas(512,320,(g,w,h)=>{g.fillStyle='#0d1a14';g.fillRect(0,0,w,h);g.strokeStyle='#2f5a43';g.lineWidth=2;for(let i=0;i<9;i++){g.beginPath();g.ellipse(360,90,30+i*28,18+i*20,.4,0,7);g.stroke()}g.strokeStyle='#ffb020';g.lineWidth=10;g.beginPath();g.moveTo(90,320);g.bezierCurveTo(130,180,330,240,300,120);g.lineTo(380,40);g.stroke();g.fillStyle='#fff';g.font='bold 30px sans-serif';g.fillText('River ford 240 m',20,40)});
slab(.3,.2,.04,.02,M.steel,.18,.86,.02);add(new T.PlaneGeometry(.27,.17),new T.MeshBasicMaterial({map}),.18,.86,.055);
// Switch row
for(let i=0;i<5;i++){const x=.07+i*.056;add(new T.CylinderGeometry(.014,.014,.01,16),M.metal,x,.725,.035).rotation.x=Math.PI/2;const s=add(new T.CylinderGeometry(.006,.008,.045,10),i?M.metal:M.red,x,.725,.06);s.rotation.x=i%2?1:2.1}
// Steering wheel
const tilt=new T.Group();tilt.position.set(-.35,.78,.24);tilt.rotation.x=-.35;scene.add(tilt);const wh=new T.Group();tilt.add(wh);
add(new T.TorusGeometry(.19,.024,24,96),M.leather,0,0,0,wh);
for(let i=0;i<90;i++){const a=i/90*Math.PI*2;add(new T.BoxGeometry(.004,.011,.003),M.stitch,Math.cos(a)*.172,Math.sin(a)*.172,.016,wh).rotation.z=a+1}
add(new T.TorusGeometry(.19,.0255,16,12,.22),M.red,0,0,0,wh).rotation.z=Math.PI/2-.11;
for(const a of[0,Math.PI,-Math.PI/2]){const s=add(new T.BoxGeometry(.15,.035,.014),M.metal,Math.cos(a)*.1,Math.sin(a)*.1,0,wh);s.rotation.z=a}
add(new T.CylinderGeometry(.055,.062,.04,40),M.carbon,0,0,.01,wh).rotation.x=Math.PI/2;add(new T.CylinderGeometry(.022,.022,.012,30),M.red,0,0,.035,wh).rotation.x=Math.PI/2;
add(new T.CylinderGeometry(.03,.03,.3,20),M.steel,0,0,-.17,tilt).rotation.x=Math.PI/2;
// Console, gear stick, handbrake, seat
slab(.26,.14,.8,.04,M.carbon,.02,.45,.35);tube([[.04,.5,.28],[.03,.7,.32]],.013,M.metal);add(new T.SphereGeometry(.038,32,24),M.leather,.03,.72,.323);add(new T.ConeGeometry(.07,.1,24,1,true),M.leather,.04,.56,.29);
tube([[.14,.5,.5],[.14,.66,.34]],.012,M.steel);tube([[.14,.62,.38],[.14,.68,.32]],.02,M.leather);
for(const x of[-.35,.42]){slab(.42,.12,.45,.05,M.leather,x,.36,.65);for(const s of[-.18,.18])slab(.08,.09,.45,.035,M.red,x+s,.43,.65)}
slab(1.8,.05,1.6,.02,M.steel,0,.22,.3);
// Roll cage, windscreen frame, doors, hood
for(const s of[-1,1]){tube([[s*.84,.35,-.2],[s*.82,.95,-.22],[s*.68,1.55,.02],[s*.68,1.62,.9]],.032,M.steel);slab(.08,.5,1.3,.02,M.paint,s*.88,.55,.35);tube([[s*.84,.82,-.1],[s*.84,.86,.9]],.028,M.steel);
const m=add(new T.SphereGeometry(.07,24,16),M.paint,s*.92,1.02,-.2);m.scale.set(1,.65,.45)}
tube([[-.68,1.55,.02],[0,1.58,0],[.68,1.55,.02]],.032,M.steel);
slab(1.5,.04,1.1,.015,M.paint,0,.8,-.82).rotation.x=.08;for(const x of[-.4,.4])slab(.05,.035,.7,.01,M.steel,x,.83,-.82).rotation.x=.08;
// World outside
add(new T.PlaneGeometry(300,300),M.dirt,0,-.2,0).rotation.x=-Math.PI/2;
for(let i=0;i<90;i++){const x=(i%2?1:-1)*(4+Math.random()*20),z=-Math.random()*90,h=3+Math.random()*4;add(new T.ConeGeometry(h*.25,h,9),std({color:0x24402a,roughness:1}),x,h/2,z)}
let yaw=0,pitch=-.22,drag,rev=0,rpm=900,speed=0;const el=rd.domElement,b=document.querySelector('button');
el.onpointerdown=e=>drag=[e.clientX,e.clientY];el.onpointerup=el.onpointercancel=()=>drag=null;
el.onpointermove=e=>{if(!drag)return;yaw=Math.max(-1.3,Math.min(1.3,yaw+(e.clientX-drag[0])*.004));pitch=Math.max(-.8,Math.min(.4,pitch+(e.clientY-drag[1])*.004));drag=[e.clientX,e.clientY]};
b.onpointerdown=()=>rev=1;b.onpointerup=b.onpointerleave=b.onpointercancel=()=>rev=0;
function size(){rd.setSize(innerWidth,innerHeight);cam.aspect=innerWidth/innerHeight;cam.fov=cam.aspect<1?78:58;cam.updateProjectionMatrix()}onresize=size;size();
function frame(t){rpm+=((rev?7200:900)-rpm)*.04;speed+=((rev?150:0)-speed)*.012;
const shake=(rpm/7200)*.0015;cam.position.set(-.35+Math.sin(t*.09)*shake,1.24+Math.sin(t*.07)*shake,.82);cam.rotation.set(pitch,yaw,0,'YXZ');
wh.rotation.z=Math.sin(t*.0008)*.12;g.clearRect(0,0,1024,384);dial(280,speed,200,'km/h',.85);dial(744,rpm/1000,8,'x1000 rpm',.8);pt.needsUpdate=true;
rd.render(scene,cam);requestAnimationFrame(frame)}requestAnimationFrame(frame);
```
