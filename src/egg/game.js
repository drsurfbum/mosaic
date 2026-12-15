// River's Block Dungeon: a blocky sword game River (age 5) dreamed up, hidden in Mosaic as an
// easter egg (/egg/). Made in drsurfbum/rivers-block-dungeon; this is the same game with Three
// bundled from npm instead of a CDN, fonts served by Mosaic, and a stop() so the screen time
// lock can pause it. Nobody can lose: slimes pop into cubes, bonks only bounce you.
import * as THREE from 'three';

const SAVE_KEY = 'mosaic-egg-unlocked'; // which worlds are open, on this device only
const MUSIC_KEY = 'mosaic-egg-music'; // 'off' when the music button was turned off

const MARKUP = `
  <a class="egg-home badge" href="/homefeed/" aria-label="Back to Mosaic"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5 8 12l7 7" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="square"/></svg><span>Mosaic</span></a>
  <canvas id="game"></canvas>
    <div class="hud"><div class="badge"><span class="cube"></span><span id="score">0</span></div><div class="badge"><span id="wname">Stone Dungeon</span><span class="dots" id="dots">●○○</span></div></div>
    <div id="topBtns"><button id="mapBtn" class="badge" aria-label="Pick a world">Worlds</button><button id="musicBtn" class="badge" aria-label="Music on or off" aria-pressed="true"><span class="note">♫</span><span id="musicWord">On</span></button></div>
    <div id="hint">move<br>here</div>
    <div id="stick"><div id="knobBase"><div id="knob"></div></div></div>
    <button id="sword" aria-label="Swing sword"><svg viewBox="0 0 24 24"><polyline points="5,19 9,15 7,13 11,10 9,8 13,5 12,3 19,2 18,9 16,8 13,12 15,14 11,17 13,19 9,21" fill="#9ff3ff" stroke="#000" stroke-width="1.6" stroke-linejoin="miter"/><rect x="1.5" y="18" width="5" height="3" fill="#ffd34d" stroke="#000" stroke-width="1.2" transform="rotate(-45 4 19.5)"/><rect x="1" y="21" width="3" height="2.4" fill="#8b5a2b" stroke="#000" stroke-width="1"/></svg></button>
    <div id="cheer">Hooray!</div>
    <div id="hot">Hot hot!</div>
    <div id="flash"></div>
    <div id="start"><div class="card"><h1>River's Block Dungeon</h1><p>Pop the slimes, beat the Slime Man, and clear 3 rooms to unlock the next world!</p><div class="worlds" id="worlds"></div><div id="load">Loading blocks…</div></div></div>`;

// Draws the game into `root` and starts it. Returns { stop }: stop() ends the loop, the sound
// and every key and touch handler for good (the lock screen calls it; unlocking reloads).
export function mountGame(root) {
  root.innerHTML = MARKUP;
  const $=id=>document.getElementById(id);
  const ctl=new AbortController(),signal=ctl.signal;let rafId=0,running=true,dead=false;
  const canvas=$('game');
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  const scene=new THREE.Scene();
  scene.background=new THREE.Color(0x1b1622);
  scene.fog=new THREE.Fog(0x1b1622,28,52);
  const camera=new THREE.PerspectiveCamera(50,1,0.1,100);
  
  // pixel textures drawn in code so everything looks like blocks
  function pix(size,fn){const c=document.createElement('canvas');c.width=c.height=size;const g=c.getContext('2d');fn(g,size);const t=new THREE.CanvasTexture(c);t.magFilter=THREE.NearestFilter;t.minFilter=THREE.NearestFilter;t.colorSpace=THREE.SRGBColorSpace;return t}
  const noisy=(base,spread,edge)=>pix(16,(g,s)=>{for(let y=0;y<s;y++)for(let x=0;x<s;x++){const v=base+Math.floor((Math.random()-.5)*spread);g.fillStyle=`rgb(${v},${v},${v+6})`;g.fillRect(x,y,1,1)}if(edge){g.fillStyle='#0004';g.fillRect(0,s-1,s,1);g.fillRect(s-1,0,1,s)}});
  const stoneTex=noisy(118,40,true),wallTex=noisy(92,60,true);
  const faceTex=pix(8,g=>{g.fillStyle='#f1c27d';g.fillRect(0,0,8,8);g.fillStyle='#5a3a1a';g.fillRect(0,0,8,2);g.fillStyle='#fff';g.fillRect(1,3,2,1);g.fillRect(5,3,2,1);g.fillStyle='#2a4bd7';g.fillRect(2,3,1,1);g.fillRect(5,3,1,1);g.fillStyle='#b86b4b';g.fillRect(3,5,2,1)});
  const slimeFace=pix(8,g=>{g.fillStyle='#0000';g.clearRect(0,0,8,8);g.fillStyle='#111';g.fillRect(1,2,2,2);g.fillRect(5,2,2,2);g.fillStyle='#fff';g.fillRect(1,2,1,1);g.fillRect(5,2,1,1);g.fillStyle='#111';g.fillRect(3,5,2,1)});
  
  // worlds: each has its own colours, hazard, slimes and room layouts
  const WORLDS=[
  {name:'Stone Dungeon',tile:'#7d7a86',floor:0xffffff,wall:0xffffff,bg:0x1b1622,torch:0xffb238,haz:'lava',slimes:[0x5fd35a,0xff7ad9,0xffb238],layouts:['open','posts','halls'],extra:0},
  {name:'Lava Caves',tile:'#c2452d',floor:0xe0907c,wall:0xb4584a,bg:0x2a0f0c,torch:0xffd04a,haz:'lava',slimes:[0xffb238,0xff5a5a,0xffe14d],layouts:['big4','zig','ring'],extra:2},
  {name:'Ice Castle',tile:'#5fb8ec',floor:0xd4ecff,wall:0xa9d6ff,bg:0x0f1d36,torch:0x7fe0ff,haz:'water',slimes:[0x3ee6ff,0xf2f6ff,0x8f7bff],layouts:['posts','ring','maze'],extra:1},
  {name:'Jungle Temple',tile:'#4f9a3a',floor:0xa6cc8e,wall:0x86ad6e,bg:0x0f2414,torch:0xc6ff5a,haz:'swamp',slimes:[0xff7ad9,0xffe14d,0x5fd35a],layouts:['halls','maze','zig'],extra:1},
  {name:'Gold Vault',tile:'#e0b234',floor:0xffe6a0,wall:0xe6be5a,bg:0x261c06,torch:0xffe14d,haz:'lava',slimes:[0x8f7bff,0xff5a5a,0x3ee6ff],layouts:['ring','big4','maze'],extra:2}];
  const HAZ={lava:{pal:['#fff27a','#ffab1f','#ff6a00','#d12a00'],light:0xff5a00,bubble:0xffd04a,say:'Hot hot!',col:'#ff7a1a'},
  water:{pal:['#ffffff','#8fdcff','#3aa0e8','#1d5fb8'],light:0x4fb8ff,bubble:0xe8f8ff,say:'Brrr!',col:'#9fe8ff'},
  swamp:{pal:['#e2ff8a','#8fd13a','#4f9a2a','#2c5e1a'],light:0x7fe03a,bubble:0xc6ff5a,say:'Yucky!',col:'#a6f05a'}};
  const line=(x0,z0,x1,z1)=>{const a=[];for(let x=Math.min(x0,x1);x<=Math.max(x0,x1);x++)for(let z=Math.min(z0,z1);z<=Math.max(z0,z1);z++)a.push([x,z]);return a};
  const sq=(x,z,n)=>line(x,z,x+n-1,z+n-1);
  const LAYOUTS={open:()=>[],posts:()=>[[-5,-5],[5,-5],[-5,5],[5,5],[-6,0],[6,0]],
  big4:()=>[...sq(-6,-6,2),...sq(5,-6,2),...sq(-6,5,2),...sq(5,5,2)],
  halls:()=>[...line(-7,-3,-3,-3),...line(3,3,7,3)],
  ring:()=>{const a=new Map();for(let k=0;k<12;k++){const g=k/12*6.283,x=Math.round(Math.cos(g)*6),z=Math.round(Math.sin(g)*6);a.set(x+','+z,[x,z])}return[...a.values()]},
  zig:()=>[...line(-7,-4,-2,-4),...line(3,-1,7,-1),...line(-7,4,-3,4)],
  maze:()=>[...line(-6,-5,-6,-1),...line(6,1,6,5),...line(-3,6,3,6),...line(-2,-6,1,-6)]};
  let wi=0,ri=0,unlocked=0;try{unlocked=Math.min(+localStorage.getItem(SAVE_KEY)||0,WORLDS.length-1)}catch(e){}
  const saveProgress=()=>{try{localStorage.setItem(SAVE_KEY,unlocked)}catch(e){}};
  const roomColor=()=>WORLDS[wi].slimes[ri];
  
  // room
  const R=9;
  scene.add(new THREE.HemisphereLight(0xbfd8ff,0x3b2a1a,1.1));
  const sun=new THREE.DirectionalLight(0xfff2d8,1.4);sun.position.set(6,14,8);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);
  Object.assign(sun.shadow.camera,{left:-12,right:12,top:12,bottom:-12});scene.add(sun);
  const box=new THREE.BoxGeometry(1,1,1);
  const floorMat=new THREE.MeshLambertMaterial({map:stoneTex});
  const floor=new THREE.InstancedMesh(box,floorMat,(2*R+1)**2);floor.receiveShadow=true;
  const m4=new THREE.Matrix4(),col=new THREE.Color();let n=0;
  for(let x=-R;x<=R;x++)for(let z=-R;z<=R;z++){m4.makeTranslation(x,-.5,z);floor.setMatrixAt(n,m4);col.setScalar(.85+Math.random()*.3);floor.setColorAt(n++,col)}
  scene.add(floor);
  const wallMat=new THREE.MeshLambertMaterial({map:wallTex});
  const walls=[];for(let i=-R-1;i<=R+1;i++)for(const [x,z] of [[i,-R-1],[i,R+1],[-R-1,i],[R+1,i]])for(let h=0;h<(z===R+1?1:3);h++)walls.push([x,h+.5,z]);
  const wall=new THREE.InstancedMesh(box,wallMat,walls.length);wall.castShadow=wall.receiveShadow=true;
  walls.forEach((p,i)=>{m4.makeTranslation(...p);wall.setMatrixAt(i,m4);col.setScalar(.8+Math.random()*.35);wall.setColorAt(i,col)});scene.add(wall);
  // block pillars and walls inside the room (change with each layout)
  let pillars=[];const pillarMesh=new THREE.InstancedMesh(box,wallMat,200);pillarMesh.castShadow=pillarMesh.receiveShadow=true;pillarMesh.count=0;scene.add(pillarMesh);
  const solid=(x,z,pad=0)=>pillars.some(([cx,cz])=>Math.abs(x-cx)<.5+pad&&Math.abs(z-cz)<.5+pad);
  function pushOut(pos,r){for(const [cx,cz] of pillars){const dx=pos.x-cx,dz=pos.z-cz,ox=.5+r-Math.abs(dx),oz=.5+r-Math.abs(dz);if(ox>0&&oz>0){if(ox<oz)pos.x+=(dx<0?-1:1)*ox;else pos.z+=(dz<0?-1:1)*oz}}}
  function makeLayout(){pillars=LAYOUTS[WORLDS[wi].layouts[ri]]();let i=0;for(const [x,z] of pillars)for(let h=0;h<2;h++){m4.makeTranslation(x,h+.5,z);pillarMesh.setMatrixAt(i,m4);col.setScalar(.75+Math.random()*.35);pillarMesh.setColorAt(i++,col)}
  pillarMesh.count=i;pillarMesh.instanceMatrix.needsUpdate=true;if(pillarMesh.instanceColor)pillarMesh.instanceColor.needsUpdate=true}
  const blocked=(x,z,pad=0)=>inLava(x,z,pad)||solid(x,z,pad);
  // torches on the back wall
  const flames=[];
  for(const x of [-6,0,6]){const t=new THREE.Group();const stick=new THREE.Mesh(new THREE.BoxGeometry(.2,.8,.2),new THREE.MeshLambertMaterial({color:0x7a4a22}));
  const fire=new THREE.Mesh(new THREE.BoxGeometry(.32,.32,.32),new THREE.MeshBasicMaterial({color:0xffb238}));fire.position.y=.55;t.add(stick,fire);t.position.set(x,2,-R-.4);scene.add(t);
  const L=new THREE.PointLight(0xff9a3c,6,9,1.6);L.position.set(x,2.6,-R+.6);scene.add(L);flames.push({fire,L,s:Math.random()*9})}
  
  // hero
  const lam=c=>new THREE.MeshLambertMaterial({color:c});
  const part=(w,h,d,mat,y)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);m.position.y=y;m.castShadow=true;return m};
  const hero=new THREE.Group();scene.add(hero);
  const skin=lam(0xf1c27d),shirt=lam(0x2bc6e8),pants=lam(0x3949ab);
  const headMats=[skin,skin,lam(0x5a3a1a),skin,new THREE.MeshLambertMaterial({map:faceTex}),lam(0x5a3a1a)];
  const head=new THREE.Mesh(new THREE.BoxGeometry(.7,.7,.7),headMats);head.position.y=1.75;head.castShadow=true;
  const body=part(.7,.75,.4,shirt,1.05);
  const legL=new THREE.Group(),legR=new THREE.Group();legL.position.set(-.18,.68,0);legR.position.set(.18,.68,0);
  const legMesh=()=>{const m=part(.32,.68,.36,pants,-.34);return m};legL.add(legMesh());legR.add(legMesh());
  const armL=new THREE.Group(),armR=new THREE.Group();armL.position.set(-.5,1.38,0);armR.position.set(.5,1.38,0);
  armL.add(part(.26,.7,.3,shirt,-.3));armR.add(part(.26,.7,.3,shirt,-.3));
  // the zig zag sword, built from blocks
  const sword=new THREE.Group();const blade=lam(0x6ff3ff),hilt=lam(0x8b5a2b),guard=lam(0xffd34d);
  const zz=[[0,0],[.14,.18],[0,.36],[.14,.54],[0,.72],[.14,.9],[0,1.08]];
  zz.forEach(([x,y],i)=>{const b=part(.2,.22,.12,blade,y+.42);b.position.x=x;sword.add(b)});
  const tip=part(.12,.16,.1,lam(0xffffff),1.62);tip.position.x=.07;sword.add(tip);
  sword.add(part(.5,.12,.16,guard,.28),part(.12,.32,.12,hilt,.08));
  sword.position.set(0,-.62,.12);sword.rotation.x=Math.PI/2;armR.add(sword);
  hero.add(head,body,legL,legR,armL,armR);
  
  // slimes
  const slimeColors=[0x5fd35a,0xff7ad9,0xffb238,0x8f7bff,0x3ee6ff,0xff5a5a];
  const slimes=[];let wave=1,score=0;
  function makeSlime(color){const g=new THREE.Group();const s=.8+Math.random()*.35;
  const mat=new THREE.MeshLambertMaterial({color,transparent:true,opacity:.92});
  const outer=new THREE.Mesh(box,mat);outer.scale.setScalar(s);outer.position.y=s/2;outer.castShadow=true;
  const core=new THREE.Mesh(box,lam(new THREE.Color(color).multiplyScalar(.6)));core.scale.setScalar(s*.45);core.position.y=s*.4;
  const face=new THREE.Mesh(new THREE.PlaneGeometry(s*.8,s*.8),new THREE.MeshBasicMaterial({map:slimeFace,transparent:true}));face.position.set(0,s*.55,s/2+.01);
  g.add(core,outer,face);g.userData={s,color,hop:Math.random()*6,vx:0,vz:0,turn:0,hurt:0};return g}
  function clearRoom(){slimes.forEach(x=>scene.remove(x));slimes.length=0;goo.forEach(m=>{scene.remove(m);m.material.dispose()});goo.length=0;if(boss){scene.remove(boss.g);boss=null}beat(false);
  zaps.forEach(m=>scene.remove(m));zaps.length=0;hero.position.set(0,0,2);camTarget.set(0,0,2);bump.set(0,0,0);stun=0;hotT=0}
  function spawnWave(){clearRoom();makeLayout();makeLava();const count=Math.min(3+wave,9);const color=roomColor();
  for(let i=0;i<count;i++){const s=makeSlime(color);let x,z,k=0;do{x=(Math.random()*2-1)*(R-1.5);z=(Math.random()*2-1)*(R-1.5)}while(k++<200&&(Math.hypot(x-hero.position.x,z-hero.position.z)<4||blocked(x,z,.8)));
  s.position.set(x,0,z);scene.add(s);slimes.push(s)}
  $('wname').textContent=WORLDS[wi].name;$('dots').textContent=' '+[0,1,2].map(k=>k<ri?'●':k===ri?'◉':'○').join('')}
  function applyWorld(i){const W=WORLDS[i],H=HAZ[W.haz];floorMat.color.set(W.floor);wallMat.color.set(W.wall);scene.background.set(W.bg);scene.fog.color.set(W.bg);
  curHaz=H;hazBase=hazTex(H.pal);fall.material.map&&fall.material.map.dispose();fallTex=lavaTile(2,3);fall.material.map=fallTex;fall.material.needsUpdate=true;
  lavaLights.forEach(L=>L.color.set(H.light));flames.forEach(f=>{f.fire.material.color.set(W.torch);f.L.color.set(W.torch)})}
  
  // lava: glowing pools that move around every room, plus a lavafall
  const hazTex=pal=>{const t=pix(16,(g,s)=>{for(let y=0;y<s;y++)for(let x=0;x<s;x++){const r=Math.random();g.fillStyle=r<.12?pal[0]:r<.5?pal[1]:r<.85?pal[2]:pal[3];g.fillRect(x,y,1,1)}});t.wrapS=t.wrapT=THREE.RepeatWrapping;return t};
  let curHaz=HAZ.lava,hazBase=hazTex(curHaz.pal);
  const lavaTile=(w,d)=>{const t=hazBase.clone();t.needsUpdate=true;t.repeat.set(w,d);return t};
  let fallTex=lavaTile(2,3);
  const fall=new THREE.Mesh(new THREE.PlaneGeometry(2,3),new THREE.MeshBasicMaterial({map:fallTex}));fall.position.set(3,1.5,-R-.48);scene.add(fall);
  const pools=[],lavaMeshes=[],lavaLights=[];
  for(let i=0;i<5;i++){const L=new THREE.PointLight(0xff5a00,0,6,1.5);scene.add(L);lavaLights.push(L)}
  const inPool=(p,x,z,pad=0)=>x>p.x0-.5-pad&&x<p.x1+.5+pad&&z>p.z0-.5-pad&&z<p.z1+.5+pad;
  const inLava=(x,z,pad=0)=>pools.find(p=>inPool(p,x,z,pad));
  function makeLava(){lavaMeshes.forEach(m=>{scene.remove(m);m.material.map.dispose();m.material.dispose()});lavaMeshes.length=pools.length=0;
  pools.push({x0:2,x1:4,z0:-R,z1:-R+1});
  const want=1+Math.min(1+Math.floor(ri/2)+WORLDS[wi].extra,4);let tries=0;
  while(pools.length<want&&tries++<300){const w=1+Math.floor(Math.random()*3),d=1+Math.floor(Math.random()*2);
  const x0=Math.floor(Math.random()*(2*R-3-w))-R+2,z0=Math.floor(Math.random()*(2*R-3-d))-R+2,p={x0,x1:x0+w-1,z0,z1:z0+d-1};
  if(inPool(p,hero.position.x,hero.position.z,2.5)||pillars.some(([cx,cz])=>inPool(p,cx,cz,1.2))||pools.some(q=>p.x0<=q.x1+2&&p.x1>=q.x0-2&&p.z0<=q.z1+2&&p.z1>=q.z0-2))continue;pools.push(p)}
  let i=0;for(let x=-R;x<=R;x++)for(let z=-R;z<=R;z++){if(inLava(x,z))m4.makeScale(0,0,0);else m4.makeTranslation(x,-.5,z);floor.setMatrixAt(i++,m4)}floor.instanceMatrix.needsUpdate=true;
  lavaLights.forEach(L=>L.intensity=0);
  pools.forEach((p,k)=>{const w=p.x1-p.x0+1,d=p.z1-p.z0+1;const m=new THREE.Mesh(new THREE.BoxGeometry(w,.1,d),new THREE.MeshBasicMaterial({map:lavaTile(w,d)}));
  m.position.set((p.x0+p.x1)/2,-.3,(p.z0+p.z1)/2);scene.add(m);lavaMeshes.push(m);p.mesh=m;
  if(lavaLights[k]){lavaLights[k].position.set(m.position.x,.9,m.position.z);lavaLights[k].intensity=5}})}
  const puffs=[];
  function puff(x,z,color,up,size){const b=new THREE.Mesh(bitGeo,new THREE.MeshBasicMaterial({color,transparent:true}));b.scale.setScalar(size);b.position.set(x,-.2,z);
  b.userData={up,life:1,size,dx:(Math.random()-.5)*.6,dz:(Math.random()-.5)*.6};scene.add(b);puffs.push(b)}
  let hotT=0;
  
  // pop particles
  const bits=[];const bitGeo=new THREE.BoxGeometry(.22,.22,.22);
  function pop(s){const c=s.userData.color;for(let i=0;i<14;i++){const b=new THREE.Mesh(bitGeo,lam(i%4?c:0xffffff));b.position.copy(s.position).add(new THREE.Vector3(0,.5,0));
  b.userData={v:new THREE.Vector3((Math.random()-.5)*7,4+Math.random()*5,(Math.random()-.5)*7),life:1.2,spin:new THREE.Vector3(Math.random()*9,Math.random()*9,0)};scene.add(b);bits.push(b)}}
  
  // sound: tiny synth, unlocked on first tap
  let ac=null;
  function beep(f1,f2,dur,type='square',vol=.12){if(!ac)return;const t=ac.currentTime,o=ac.createOscillator(),g=ac.createGain();o.type=type;o.frequency.setValueAtTime(f1,t);o.frequency.exponentialRampToValueAtTime(f2,t+dur);
  g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(.001,t+dur);o.connect(g).connect(ac.destination);o.start(t);o.stop(t+dur)}
  const sfx={swing:()=>beep(900,200,.15,'sawtooth',.06),pop:()=>{beep(300,1200,.12);setTimeout(()=>beep(600,1600,.1),70)},boing:()=>beep(200,90,.2,'triangle',.15),charge:()=>{for(let k=0;k<5;k++)setTimeout(()=>beep(300+k*180,600+k*200,.18,'square',.05),k*170)},zap:()=>{beep(2400,60,.35,'sawtooth',.14);beep(1800,90,.4,'square',.08)},windup:()=>beep(120,420,.6,'sawtooth',.07),thud:()=>{beep(140,40,.35,'square',.2);beep(90,30,.4,'triangle',.25)},rumble:()=>{beep(80,160,.9,'sawtooth',.12);setTimeout(()=>beep(160,320,.5,'square',.08),500)},hot:()=>{beep(1400,250,.3,'sawtooth',.07);setTimeout(()=>beep(880,990,.09,'square',.1),280);setTimeout(()=>beep(880,990,.09,'square',.1),420)},
  yay:()=>[523,659,784,1046].forEach((f,i)=>setTimeout(()=>beep(f,f*1.01,.22,'square',.1),i*130))};
  
  // music: River's theme song (public/egg/). The full song (with vocals) plays on the world screen. In the
  // dungeon the song's own stems take over: a calm bed (bass, keys, synths) loops, and the drums kick in
  // when the Slime Man shows up. Everything starts on the first tap (iPad rule); ♫ turns it all off.
  const SONG='/egg/block-dungeon.mp3',STEMS=['/egg/dungeon-bed.mp3','/egg/dungeon-drums.mp3'];
  const MUSIC_VOL={title:.7,dungeon:.4},FADE=.6;
  const song=new Audio();song.loop=true;song.preload='auto';let songGain=null,songMode='title',songUrl='',songFadeT=0;
  let musicOn=true;try{musicOn=localStorage.getItem(MUSIC_KEY)!=='off'}catch(e){}
  let stems=null,stemBus=null,drumGain=null,stemSrc=[],bossBeat=false;
  function wakeAudio(){if(dead)return;if(!ac){try{ac=new (window.AudioContext||window.webkitAudioContext)()}catch(e){ac=null}}
  if(ac&&ac.state!=='running')ac.resume().catch(()=>{});
  if(ac&&!songGain){try{const src=ac.createMediaElementSource(song);songGain=ac.createGain();songGain.gain.value=0;src.connect(songGain).connect(ac.destination)}catch(e){songGain=null}}
  if(ac&&stems===null){stems=false;Promise.all(STEMS.map(u=>fetch(u).then(r=>r.ok?r.arrayBuffer():Promise.reject()).then(b=>new Promise((ok,no)=>ac.decodeAudioData(b,ok,no)))))
  .then(b=>{if(dead)return;stems=b;music()}).catch(()=>{})}}
  function ramp(g,v,d=FADE){const t=ac.currentTime;g.gain.cancelScheduledValues(t);g.gain.setValueAtTime(g.gain.value,t);g.gain.linearRampToValueAtTime(v,t+d)}
  function startStems(){if(stemSrc.length)return;stemBus=ac.createGain();stemBus.gain.value=0;stemBus.connect(ac.destination);
  drumGain=ac.createGain();drumGain.gain.value=bossBeat?1:0;drumGain.connect(stemBus);const t=ac.currentTime+.05;
  stemSrc=stems.map((b,i)=>{const s=ac.createBufferSource();s.buffer=b;s.loop=true;s.connect(i?drumGain:stemBus);s.start(t);return s});ramp(stemBus,MUSIC_VOL.dungeon,1.2)}
  function stopStems(){if(!stemSrc.length)return;ramp(stemBus,0);const t=ac.currentTime+FADE+.05;stemSrc.forEach(s=>s.stop(t));stemSrc=[];stemBus=drumGain=null}
  // Slime Man here: drums in. Gone: drums out.
  function beat(on){bossBeat=on;if(drumGain)ramp(drumGain,on?1:0,on?.8:2)}
  function music(mode){if(dead)return;if(mode)songMode=mode;
  const useStems=musicOn&&songMode==='dungeon'&&!!stems&&!!ac,songVol=useStems?0:MUSIC_VOL[songMode];
  if(useStems)startStems();else stopStems();
  if(SONG!==songUrl){songUrl=SONG;song.src=SONG}
  clearTimeout(songFadeT);
  if(!musicOn||!running){song.pause();return}
  if(songGain){ramp(songGain,songVol);if(!songVol){songFadeT=setTimeout(()=>song.pause(),FADE*1000+50);return}}
  else{song.volume=songVol;if(!songVol){song.pause();return}}
  if(song.paused)song.play().catch(()=>{})}
  function showMusic(){$('musicBtn').classList.toggle('off',!musicOn);$('musicBtn').setAttribute('aria-pressed',musicOn);$('musicWord').textContent=musicOn?'On':'Off'}
  $('musicBtn').addEventListener('click',()=>{musicOn=!musicOn;try{localStorage.setItem(MUSIC_KEY,musicOn?'on':'off')}catch(e){}showMusic();wakeAudio();music()});
  showMusic();
  // first tap anywhere wakes sound and starts the music
  const firstTap=()=>{const was=ac&&ac.state==='running';wakeAudio();if(!was||song.paused)music()};
  addEventListener('pointerdown',firstTap,{capture:true,signal});addEventListener('keydown',firstTap,{capture:true,signal});

  // input: joystick, sword button, keyboard
  const input={x:0,z:0},keys={};
  const stick=$('stick'),base=$('knobBase'),knob=$('knob');let stickId=null,sx=0,sy=0;const MAXR=60;
  stick.addEventListener('pointerdown',e=>{stickId=e.pointerId;stick.setPointerCapture(e.pointerId);sx=e.clientX;sy=e.clientY;base.style.left=sx+'px';base.style.top=(sy-stick.getBoundingClientRect().top)+'px';base.style.display='block';$('hint').style.display='none';moveStick(e)});
  stick.addEventListener('pointermove',e=>{if(e.pointerId===stickId)moveStick(e)});
  const endStick=e=>{if(e.pointerId!==stickId)return;stickId=null;input.x=input.z=0;base.style.display='none';knob.style.transform=''};
  stick.addEventListener('pointerup',endStick);stick.addEventListener('pointercancel',endStick);
  function moveStick(e){let dx=e.clientX-sx,dy=e.clientY-sy;const d=Math.hypot(dx,dy);if(d>MAXR){dx*=MAXR/d;dy*=MAXR/d}knob.style.transform=`translate(${dx}px,${dy}px)`;input.x=dx/MAXR;input.z=dy/MAXR}
  const swordBtn=$('sword');
  swordBtn.addEventListener('pointerdown',e=>{e.preventDefault();swordBtn.classList.add('on');swing()});
  ['pointerup','pointercancel','pointerleave'].forEach(t=>swordBtn.addEventListener(t,()=>swordBtn.classList.remove('on')));
  addEventListener('keydown',e=>{keys[e.key.toLowerCase()]=true;if(e.key===' '||e.key==='Enter'){e.preventDefault();if(!e.repeat&&started)swing()}},{signal});
  addEventListener('keyup',e=>{keys[e.key.toLowerCase()]=false},{signal});
  document.addEventListener('gesturestart',e=>e.preventDefault(),{signal});
  document.addEventListener('dblclick',e=>e.preventDefault(),{signal});
  
  // swinging: generous reach and auto aim, made for small hands
  let swingT=0;const SWING=.32,REACH=2.6;
  function swing(){if(swingT>0)return;swingT=SWING;sfx.swing();
  let best=null,bd=REACH+.8;for(const s of slimes){const d=s.position.distanceTo(hero.position);if(d<bd){bd=d;best=s}}
  if(boss&&boss.state==='walk'){const d=Math.hypot(boss.g.position.x-hero.position.x,boss.g.position.z-hero.position.z);if(d<REACH+1.6*boss.size&&d<bd+1){best=boss.g}}
  if(best)hero.rotation.y=Math.atan2(best.position.x-hero.position.x,best.position.z-hero.position.z)}
  function checkHits(){const fx=Math.sin(hero.rotation.y),fz=Math.cos(hero.rotation.y);
  for(let i=slimes.length-1;i>=0;i--){const s=slimes[i];const dx=s.position.x-hero.position.x,dz=s.position.z-hero.position.z;const d=Math.hypot(dx,dz);
  if(d<REACH+s.userData.s*.4&&(dx*fx+dz*fz)/Math.max(d,.01)>-.5){pop(s);leaveGoo(s);scene.remove(s);slimes.splice(i,1);score++;$('score').textContent=score;sfx.pop()}}
  if(boss&&boss.state==='walk'){const dx=boss.g.position.x-hero.position.x,dz=boss.g.position.z-hero.position.z,d=Math.hypot(dx,dz);
  if(d<REACH+1.1*boss.size&&(dx*fx+dz*fz)/Math.max(d,.01)>-.5)hitBoss(dx/d,dz/d)}
  if(!slimes.length&&!cheering&&!boss)startBuild()}
  function say(text,ms){const c=$('cheer');c.textContent=text;c.classList.add('show');setTimeout(()=>c.classList.remove('show'),ms)}
  function finishRoom(){cheering=true;beat(false);sfx.yay();ri++;let msg='Hooray!',newWorld=false;
  if(ri>=3){newWorld=true;ri=0;const done=wi;wi=(wi+1)%WORLDS.length;unlocked=Math.max(unlocked,wi);saveProgress();msg=done===WORLDS.length-1?'You beat every world!':'World '+(done+2)+' unlocked!'}
  say(msg,2200);setTimeout(()=>{wave++;if(newWorld)applyWorld(wi);spawnWave();if(newWorld)say(WORLDS[wi].name+'!',1800);cheering=false},2300)}
  let cheering=false;
  
  // slime man: popped slimes leave goo blocks, and the goo joins into a big slime man
  const goo=[],gooGeo=new THREE.BoxGeometry(.4,.4,.4),cubeGeo=new THREE.BoxGeometry(.46,.46,.46);let boss=null;
  function leaveGoo(sl){for(let k=0;k<3;k++){const m=new THREE.Mesh(gooGeo,lam(sl.userData.color));m.castShadow=true;
  m.position.set(sl.position.x+(Math.random()-.5)*.8,.2,sl.position.z+(Math.random()-.5)*.8);m.rotation.y=Math.random()*3;m.userData.w=Math.random()*6;scene.add(m);goo.push(m)}}
  const manSlots=(()=>{const a=[],c=.46;
  for(const x of [-.5,.5])for(const y of [0,1])for(const z of [0,1])a.push([x,y+7,z-.5,'head']);
  for(let x=-1;x<=1;x++)for(let y=3;y<=6;y++)for(const z of [0,1])a.push([x,y,z-.5]);
  for(const x of [-.75,.75])for(let y=0;y<=2;y++)a.push([x,y,0]);
  for(const x of [-2,2])for(let y=3;y<=6;y++)a.push([x,y,0]);
  return a.map(([x,y,z,h])=>({p:new THREE.Vector3(x*c,y*c+c/2,z*c),head:!!h}))})();
  function startBuild(){const color=roomColor();const g=new THREE.Group();const size=Math.min(1+(wave-1)*.3,2.5);g.scale.setScalar(size);
  let sx=0,sz=0;for(let k=0;k<60;k++){const a=k<40?Math.PI*(.6+Math.random()*.8):Math.random()*6.28;sx=THREE.MathUtils.clamp(hero.position.x+Math.sin(a)*(3.5+size*1.5),-R+1.5,R-1.5);sz=THREE.MathUtils.clamp(hero.position.z+Math.cos(a)*(3.5+size*1.5),-R+1.5,R-1.5);
  if(!blocked(sx,sz,1.2)&&Math.hypot(sx-hero.position.x,sz-hero.position.z)>3.5)break}
  g.position.set(sx,0,sz);scene.add(g);const base=new THREE.Color(color);
  const starts=goo.length?goo.map(m=>m.position.clone()):[new THREE.Vector3(sx,0,sz)];
  const cubes=manSlots.map((sl,i)=>{const m=new THREE.Mesh(cubeGeo,new THREE.MeshLambertMaterial({color:base.clone().multiplyScalar(sl.head?1.1:.8+Math.random()*.35)}));
  m.castShadow=true;m.userData={to:sl.p,from:starts[i%starts.length].clone().sub(g.position).divideScalar(size),delay:i*.035,head:sl.head};m.position.copy(m.userData.from);g.add(m);return m});
  goo.forEach(m=>{scene.remove(m);m.material.dispose()});goo.length=0;
  const face=new THREE.Mesh(new THREE.PlaneGeometry(.92,.92),new THREE.MeshBasicMaterial({map:slimeFace,transparent:true}));face.position.set(0,7*.46+.46,.47);face.visible=false;g.add(face);
  boss={g,cubes,face,state:'build',t:0,hp:Math.min(4+wave,8),hurt:0,color,size,lvl:wave,atk:1.5,wind:0,lean:0,re:0,path:null,zapCD:3,cast:0};say(size>=2?'GIANT SLIME MAN!':size>1.4?'BIG SLIME MAN!':'SLIME MAN!',1600);sfx.rumble();beat(true)}
  function hitBoss(nx,nz){if(boss.hurt>0)return;boss.hp--;boss.hurt=.35;score++;$('score').textContent=score;sfx.pop();
  boss.g.position.x=THREE.MathUtils.clamp(boss.g.position.x+nx*1.4,-R+1,R-1);boss.g.position.z=THREE.MathUtils.clamp(boss.g.position.z+nz*1.4,-R+1,R-1);
  const body=boss.cubes.filter(c=>!c.userData.head);const lose=boss.hp<=0?boss.cubes.length:Math.ceil(body.length/(boss.hp+1));
  for(let k=0;k<lose;k++){const c=boss.hp<=0?boss.cubes.pop():body.pop();if(!c)break;const i=boss.cubes.indexOf(c);if(i>=0)boss.cubes.splice(i,1);
  const wp=c.getWorldPosition(new THREE.Vector3());boss.g.remove(c);c.position.copy(wp);scene.add(c);
  c.userData={v:new THREE.Vector3(nx*4+(Math.random()-.5)*6,4+Math.random()*5,nz*4+(Math.random()-.5)*6),life:1.4,spin:new THREE.Vector3(Math.random()*9,Math.random()*9,0)};bits.push(c)}
  if(boss.hp<=0){scene.remove(boss.g);const fake={position:boss.g.position.clone().setY(1),userData:{color:boss.color}};pop(fake);pop(fake);boss=null;score+=4;$('score').textContent=score;finishRoom()}}
  function tickBoss(dt,t){if(!boss)return;const b=boss;b.t+=dt;
  if(b.state==='build'){let done=true;for(const c of b.cubes){const u=c.userData,k=THREE.MathUtils.clamp((b.t-u.delay)/.7,0,1);if(k<1)done=false;
  c.position.lerpVectors(u.from,u.to,k*k*(3-2*k));c.position.y+=Math.sin(k*Math.PI)*2.2}
  if(done){b.state='walk';b.face.visible=true;sfx.boing()}return}
  const dx=hero.position.x-b.g.position.x,dz=hero.position.z-b.g.position.z,d=Math.hypot(dx,dz)||1;
  const L=b.lvl,speed=Math.min(1.3+(L-1)*.25,3),power=9+(L-1)*3,cool=Math.max(2.6-(L-1)*.3,1),windT=Math.max(.9-(L-1)*.07,.5),reach=1.5*b.size+.6;
  b.atk-=dt;b.g.position.y=Math.abs(Math.sin(b.t*6))*.12;
  b.zapCD-=dt;
  if(b.cast>0){b.cast-=dt;b.g.rotation.x=-.25;b.g.rotation.z=Math.sin(b.t*50)*.06;b.g.position.y=.3+Math.sin(b.t*20)*.1}
  else if(b.wind>0){b.wind-=dt;const k=1-b.wind/windT;b.g.rotation.x=-.35*k;b.g.rotation.z=Math.sin(b.t*40)*.05*k;
  if(b.wind<=0)slam(b,power,L)}
  else{if(b.lean>0){b.lean-=dt;b.g.rotation.x=.3*b.lean/.3}else b.g.rotation.x=0;b.g.rotation.z=Math.sin(b.t*6)*.08;
  b.g.rotation.y=Math.atan2(dx,dz);
  if(started&&d<reach&&b.atk<=0&&hotT<=0){b.wind=windT;sfx.windup()}
  else if(started&&L>=2&&d>reach+1&&b.zapCD<=0&&b.lean<=0){castZap(b,L)}
  else if(started&&d>1.2*b.size&&b.lean<=0){b.re-=dt;if(b.re<=0||!b.path){b.re=.3;b.path=findPath(b.g.position,hero.position,.3*b.size)}
  let tx=hero.position.x,tz=hero.position.z;if(b.path&&b.path.length>2){const w=b.path[Math.hypot(b.path[1][0]-b.g.position.x,b.path[1][1]-b.g.position.z)<.35?2:1];tx=w[0];tz=w[1]}
  const mx=tx-b.g.position.x,mz=tz-b.g.position.z,ml=Math.hypot(mx,mz)||1,step=speed*dt;b.g.rotation.y=Math.atan2(mx,mz);
  const pad=.25*b.size,ox=b.g.position.x,oz=b.g.position.z,nx=ox+mx/ml*step,nz=oz+mz/ml*step;
  if(!blocked(nx,nz,pad)){b.g.position.x=nx;b.g.position.z=nz}else if(!blocked(nx,oz,pad))b.g.position.x=nx;else if(!blocked(ox,nz,pad))b.g.position.z=nz;
  b.g.position.x=THREE.MathUtils.clamp(b.g.position.x,-R+.8,R-.8);b.g.position.z=THREE.MathUtils.clamp(b.g.position.z,-R+.8,R-.8)}}
  if(b.hurt>0){b.hurt-=dt;b.g.scale.setScalar(b.size*(1+Math.sin(b.hurt*30)*.06))}else b.g.scale.setScalar(b.size);
  if(d<1.1*b.size&&started&&hotT<=0&&stun<=0){bump.set(-dx/d*7,0,-dz/d*7);sfx.boing()}}
  // slime man smash: a shockwave that knocks you back, harder every room
  const rings=[];
  function slam(b,power,L){b.lean=.3;b.atk=Math.max(2.6-(L-1)*.3,1);sfx.thud();
  const fx=Math.sin(b.g.rotation.y),fz=Math.cos(b.g.rotation.y),cx=b.g.position.x+fx*.8*b.size,cz=b.g.position.z+fz*.8*b.size,rad=1.6*b.size+1+(L-1)*.35;
  const ring=new THREE.Mesh(new THREE.RingGeometry(.8,1,32),new THREE.MeshBasicMaterial({color:b.color,transparent:true,side:THREE.DoubleSide}));ring.rotation.x=-Math.PI/2;ring.position.set(cx,.06,cz);
  ring.userData={life:.45,rad};scene.add(ring);rings.push(ring);for(let k=0;k<8;k++)puff(cx+(Math.random()-.5)*2,cz+(Math.random()-.5)*2,0xcfc6b8,1.2,1.2);
  const hx=hero.position.x-cx,hz=hero.position.z-cz,hd=Math.hypot(hx,hz)||1;
  if(hd<rad&&hotT<=0){bump.set(hx/hd*power,0,hz/hd*power);stun=.35+L*.06;floatText('BONK!','#ffe14d')}}
  // slime man lightning: glowing circles warn you, then zig zag bolts strike there
  const zaps=[],bolts=[],flashEl=$('flash'),zapLight=new THREE.PointLight(0xfff6c0,0,14,1.4);scene.add(zapLight);
  function castZap(b,L){b.cast=1.2;b.zapCD=Math.max(7-L*.35,3.5);sfx.charge();const n=Math.min(1+Math.floor(L/4),3);
  for(let k=0;k<n;k++){const x=THREE.MathUtils.clamp(hero.position.x+(k?(Math.random()-.5)*5:0),-R+.5,R-.5),z=THREE.MathUtils.clamp(hero.position.z+(k?(Math.random()-.5)*5:0),-R+.5,R-.5);
  const m=new THREE.Mesh(new THREE.RingGeometry(.9,1.25,28),new THREE.MeshBasicMaterial({color:0xfff27a,transparent:true,side:THREE.DoubleSide}));m.rotation.x=-Math.PI/2;m.position.set(x,.07,z);
  m.userData={t:1.2+k*.25};scene.add(m);zaps.push(m)}}
  function strike(x,z){const g=new THREE.Group(),mat=new THREE.MeshBasicMaterial({color:0xfffbd0});let px=x,pz=z,py=14;
  while(py>0){const ny=Math.max(0,py-1.4),nx=x+(ny>0?(Math.random()-.5)*1.4:0),nz=z+(ny>0?(Math.random()-.5)*1.4:0);
  const a=new THREE.Vector3(px,py,pz),c=new THREE.Vector3(nx,ny,nz),len=a.distanceTo(c);const seg=new THREE.Mesh(new THREE.BoxGeometry(.28,.28,len),mat);
  seg.position.copy(a).add(c).multiplyScalar(.5);seg.lookAt(c);g.add(seg);px=nx;py=ny;pz=nz}
  zapLight.position.set(x,3,z);zapLight.intensity=40;g.userData={life:.3};scene.add(g);bolts.push(g);
  flashEl.classList.add('on');setTimeout(()=>flashEl.classList.remove('on'),90);sfx.zap();for(let k=0;k<8;k++)puff(x,z,0xfff27a,2,.8);
  const dx=hero.position.x-x,dz=hero.position.z-z,d=Math.hypot(dx,dz);
  if(d<1.35&&hotT<=0){const a=d>.05?Math.atan2(dx,dz):Math.random()*6.28,pw=10+wave*1.5;bump.set(Math.sin(a)*pw,0,Math.cos(a)*pw);stun=.6;floatText('ZAP!','#fff27a')}}
  function tickZaps(dt){for(let i=zaps.length-1;i>=0;i--){const m=zaps[i];m.userData.t-=dt;const k=m.userData.t;m.material.opacity=.5+.5*Math.sin(k*25);m.scale.setScalar(1+Math.max(0,k)*.3);
  if(k<=0){strike(m.position.x,m.position.z);scene.remove(m);m.geometry.dispose();m.material.dispose();zaps.splice(i,1)}}
  zapLight.intensity*=Math.pow(.002,dt);for(let i=bolts.length-1;i>=0;i--){const g=bolts[i];g.userData.life-=dt;g.visible=g.userData.life>.15||Math.random()<.5;if(g.userData.life<=0){scene.remove(g);g.children.forEach(c=>c.geometry&&c.geometry.dispose());bolts.splice(i,1)}}}
  function tickRings(dt){for(let i=rings.length-1;i>=0;i--){const r=rings[i],u=r.userData;u.life-=dt;const k=1-u.life/.45;r.scale.setScalar(.3+k*u.rad);r.material.opacity=1-k;if(u.life<=0){scene.remove(r);r.geometry.dispose();r.material.dispose();rings.splice(i,1)}}}
  // path finding on the floor grid so the slime man walks around lava
  function findPath(from,to,pad){for(const pd of [pad,0]){const lim=R-1,key=(x,z)=>(x+R)*64+(z+R),sx=Math.round(from.x),sz=Math.round(from.z),gx=Math.round(to.x),gz=Math.round(to.z);
  const prev=new Map([[key(sx,sz),null]]),q=[[sx,sz]];let found=false;
  const free=(x,z)=>Math.abs(x)<=lim&&Math.abs(z)<=lim&&!blocked(x,z,pd);
  while(q.length){const [x,z]=q.shift();if(x===gx&&z===gz){found=true;break}
  for(const [ax,az] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]){const nx=x+ax,nz=z+az,k=key(nx,nz);if(prev.has(k))continue;
  const goal=nx===gx&&nz===gz;if(!goal&&!free(nx,nz))continue;if(ax&&az&&(!free(x+ax,z)||!free(x,z+az)))continue;prev.set(k,[x,z]);q.push([nx,nz])}}
  if(found){const path=[];let c=[gx,gz];while(c){path.unshift(c);c=prev.get(key(c[0],c[1]))}return path}}return null}const hotEl=$('hot'),hpos=new THREE.Vector3();let stun=0,floatT=0;
  function floatText(text,color){hotEl.textContent=text;hotEl.style.color=color;hotEl.style.display='block';floatT=.9}
  
  // loop
  const clock=new THREE.Clock();let walk=0,bump=new THREE.Vector3(),started=false;
  let camZoom=1;const camOff=new THREE.Vector3(0,11,9.5),camTarget=new THREE.Vector3();
  function resize(){const w=innerWidth,h=innerHeight;renderer.setSize(w,h,false);camera.aspect=w/h;camera.fov=w<h?62:48;camera.updateProjectionMatrix()}
  addEventListener('resize',resize,{signal});resize();
  function tick(){const dt=Math.min(clock.getDelta(),.05),t=clock.elapsedTime;
  let mx=input.x,mz=input.z;if(keys.a||keys.arrowleft)mx-=1;if(keys.d||keys.arrowright)mx+=1;if(keys.w||keys.arrowup)mz-=1;if(keys.s||keys.arrowdown)mz+=1;
  const ml=Math.hypot(mx,mz);if(ml>1){mx/=ml;mz/=ml}
  stun-=dt;const moving=ml>.15&&started&&stun<=0;
  if(moving){hero.position.x+=mx*5*dt;hero.position.z+=mz*5*dt;if(swingT<=0)hero.rotation.y=Math.atan2(mx,mz);walk+=dt*11}else walk*=.8;
  hero.position.addScaledVector(bump,dt);bump.multiplyScalar(.9);
  hero.position.x=THREE.MathUtils.clamp(hero.position.x,-R+.4,R-.4);hero.position.z=THREE.MathUtils.clamp(hero.position.z,-R+.4,R-.4);pushOut(hero.position,.35);
  hotT-=dt;const hotPool=started&&hotT<=0&&inLava(hero.position.x,hero.position.z,-.1);
  if(hotPool){hotT=1;let dx=hero.position.x-(hotPool.x0+hotPool.x1)/2,dz=hero.position.z-(hotPool.z0+hotPool.z1)/2;const d=Math.hypot(dx,dz)||1;if(Math.hypot(dx,dz)<.01){dx=0;dz=1}
  bump.set(dx/d*13,0,dz/d*13);sfx.hot();for(let k=0;k<10;k++)puff(hero.position.x,hero.position.z,0x9a9a9a,1.5+Math.random(),1+Math.random()*.8);floatText(curHaz.say,curHaz.col)}
  const sw=Math.sin(walk)*.7*Math.min(ml*2,1);legL.rotation.x=sw;legR.rotation.x=-sw;armL.rotation.x=-sw;
  if(swingT>0){const p=1-swingT/SWING;armR.rotation.x=-2.6+p*3.4;armR.rotation.z=-.5+p*.5;if(p>.35&&p-dt/SWING<=.35)checkHits();swingT-=dt}else{armR.rotation.x=sw*.6;armR.rotation.z=0}
  if(stun>0)hero.rotation.y+=dt*14;
  hero.position.y=hotT>0?Math.sin((1-hotT)*Math.PI)*1.4:moving?Math.abs(Math.sin(walk))*.08:0;
  floatT-=dt;if(floatT>0){hpos.copy(hero.position);hpos.y+=2.6;hpos.project(camera);hotEl.style.left=(hpos.x+1)/2*innerWidth+'px';hotEl.style.top=(1-hpos.y)/2*innerHeight+'px'}else hotEl.style.display='none';
  for(const s of slimes){const u=s.userData;u.hop+=dt*4;const h=Math.max(0,Math.sin(u.hop));s.children[1].scale.set(u.s*(1+(1-h)*.15),u.s*(1-(1-h)*.15+h*.1),u.s*(1+(1-h)*.15));s.position.y=h*.45;
  u.turn-=dt;if(u.turn<=0){u.turn=1+Math.random()*2;const toward=Math.random()<.5,a=toward?Math.atan2(hero.position.x-s.position.x,hero.position.z-s.position.z):Math.random()*6.28;u.vx=Math.sin(a)*1.2;u.vz=Math.cos(a)*1.2}
  s.rotation.y=Math.sin(u.hop*.5)*.25;
  if(started){const nx=THREE.MathUtils.clamp(s.position.x+u.vx*dt*h,-R+.6,R-.6),nz=THREE.MathUtils.clamp(s.position.z+u.vz*dt*h,-R+.6,R-.6);if(blocked(nx,nz,.4)){u.vx*=-1;u.vz*=-1}else{s.position.x=nx;s.position.z=nz}}
  const dx=hero.position.x-s.position.x,dz=hero.position.z-s.position.z,d=Math.hypot(dx,dz);
  if(d<.9&&started){bump.set(dx/d*7,0,dz/d*7);s.position.x-=dx/d*.3;s.position.z-=dz/d*.3;sfx.boing()}}
  for(let i=bits.length-1;i>=0;i--){const b=bits[i],u=b.userData;u.v.y-=18*dt;b.position.addScaledVector(u.v,dt);if(b.position.y<.11){b.position.y=.11;u.v.y*=-.4;u.v.x*=.7;u.v.z*=.7}
  b.rotation.x+=u.spin.x*dt;b.rotation.y+=u.spin.y*dt;u.life-=dt;b.scale.setScalar(Math.min(1,u.life*2));if(u.life<=0){scene.remove(b);b.material.dispose();bits.splice(i,1)}}
  for(const p of pools){const tx=p.mesh.material.map;tx.offset.y=t*.12;tx.offset.x=Math.sin(t*.7+p.x0)*.15;if(Math.random()<dt*2.5*(p.x1-p.x0+1))puff(p.x0-.4+Math.random()*(p.x1-p.x0+.8),p.z0-.4+Math.random()*(p.z1-p.z0+.8),curHaz.bubble,.8,.6)}
  fallTex.offset.y=t*1.1;tickBoss(dt,t);tickRings(dt);tickZaps(dt);for(const m of goo){m.userData.w+=dt*5;m.scale.y=1+Math.sin(m.userData.w)*.15}
  for(let i=puffs.length-1;i>=0;i--){const b=puffs[i],u=b.userData;u.life-=dt;b.position.y+=u.up*dt;b.position.x+=u.dx*dt;b.position.z+=u.dz*dt;b.material.opacity=Math.max(0,u.life);b.scale.setScalar(u.size*(.5+u.life*.5));if(u.life<=0){scene.remove(b);b.material.dispose();puffs.splice(i,1)}}
  for(const f of flames){const k=Math.sin(t*9+f.s)*.5+Math.sin(t*23+f.s)*.3;f.fire.scale.setScalar(1+k*.15);f.L.intensity=6+k*1.5}
  camTarget.lerp(hero.position,1-Math.pow(.001,dt));camZoom+=((boss?1+(boss.size-1)*.55:1)-camZoom)*Math.min(1,dt*2);camera.position.copy(camTarget).addScaledVector(camOff,camZoom);camera.lookAt(camTarget.x,camTarget.y+.8+(camZoom-1)*4,camTarget.z-(camZoom-1)*2);
  renderer.render(scene,camera);if(running)rafId=requestAnimationFrame(tick)}
  applyWorld(0);spawnWave();tick();
  $('load').textContent='Clear all 3 rooms in a world to unlock the next one.';
  function showWorlds(){started=false;music('title');$('mapBtn').style.visibility='hidden';input.x=input.z=0;const box=$('worlds');box.innerHTML='';
  WORLDS.forEach((W,i)=>{const b=document.createElement('button');b.className='world';b.style.background=W.tile;b.disabled=i>unlocked;
  const sm=document.createElement('small');sm.textContent=i>unlocked?'Locked':'World '+(i+1);b.append(sm,document.createTextNode(W.name));b.addEventListener('click',()=>startWorld(i));box.append(b)});
  $('start').style.display='grid'}
  function startWorld(i){wakeAudio();music('dungeon');$('mapBtn').style.visibility='';
  wi=i;ri=0;wave=i*3+1;cheering=false;applyWorld(i);spawnWave();started=true;$('start').style.display='none';sfx.yay();say(WORLDS[i].name+'!',1600)}
  $('mapBtn').addEventListener('click',showWorlds);showWorlds();

  // Pause while the page is hidden (phone locked, app switched), so nothing runs warm.
  function pause(){if(!running)return;running=false;cancelAnimationFrame(rafId);input.x=input.z=0;for(const k in keys)keys[k]=false;song.pause();if(ac&&ac.state==='running')ac.suspend().catch(()=>{})}
  function resume(){if(running||dead)return;running=true;clock.getDelta();if(ac)ac.resume().catch(()=>{});rafId=requestAnimationFrame(tick);if(ac)music()}
  document.addEventListener('visibilitychange',()=>document.hidden?pause():resume(),{signal});
  function stop(){if(dead)return;dead=true;pause();started=false;ctl.abort();clearTimeout(songFadeT);stemSrc=[];song.pause();song.removeAttribute('src');song.load();if(ac){ac.close().catch(()=>{});ac=null}}
  return { stop };
}
