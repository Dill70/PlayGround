import * as THREE from 'three';

const $ = (id) => document.getElementById(id);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.7));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
$('game-root').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.1, 500);
camera.rotation.order = 'YXZ';
const player = { position: new THREE.Vector3(0, 1.72, 22), yaw: 0, pitch: 0, health: 100, mag: 30, reserve: 120, kills: 0, shots: 0, hits: 0 };
const clock = new THREE.Clock();
const raycaster = new THREE.Raycaster();
const keys = new Set();
const mobileMove = new Set();
let levelIndex = 0, playing = false, paused = false, finished = false, reloading = false;
let levelGroup, waterPlane, enemies = [], intelCaches = [], obstacles = [], tracers = [], particles = [];
let fireHeld = false, lastShot = 0, toastTimer = 0, noticeTimer = 0, reloadTimer = 0, damageFlash = 0, bob = 0;
let touchLook = null, weaponIndex = 0;
const weapons = [
  {name:'MCX <em>SPEAR</em>', slot:'PRIMARY // SUPPRESSED', caliber:'5.56 × 45', mag:30, reserve:120, interval:115, damage:1, spread:.007, recoil:.14},
  {name:'MK18 <em>MOD 1</em>', slot:'PRIMARY // CQB', caliber:'5.56 × 45', mag:30, reserve:90, interval:95, damage:1, spread:.010, recoil:.12},
  {name:'P90 <em>TRIDENT</em>', slot:'SECONDARY // PDW', caliber:'5.7 × 28', mag:50, reserve:100, interval:72, damage:1, spread:.014, recoil:.08}
];
const weaponAmmo = weapons.map(w => ({mag:w.mag,reserve:w.reserve}));
let reloadTimeout = null;

const levels = [
  { name: 'THE BREAKWATER', sector: '01', color: 0x294a51, fog: 0x142a33, sky: 0x203b47, floor: 0x48504b, ambient: 0x8db0b4, sun: 0xf0b77f, count: 6, intel: [[-14, -12], [12, -9], [-4, 4]], start: [0, 22], area: 'NORTH ATLANTIC // PORT ASH' },
  { name: 'GHOST FLEET', sector: '02', color: 0x27463e, fog: 0x102723, sky: 0x183630, floor: 0x404940, ambient: 0x90b9a2, sun: 0xb5d0ad, count: 8, intel: [[-16, -7], [13, -15], [5, 6]], start: [0, 23], area: 'IRISH SEA // SECTOR KILO' },
  { name: 'DEEP CURRENT', sector: '03', color: 0x57443b, fog: 0x302723, sky: 0x503b38, floor: 0x4c4942, ambient: 0xc3a58a, sun: 0xf3bd86, count: 10, intel: [[-13, -15], [15, -12], [0, -2]], start: [0, 23], area: 'NORTH ATLANTIC // OIL TERMINAL' },
];

function mat(color, roughness = .8, metalness = .12) { return new THREE.MeshStandardMaterial({ color, roughness, metalness }); }
const M = {
  steel: mat(0x36464a, .7, .45), dark: mat(0x17262a, .85, .22), concrete: mat(0x59605a), rust: mat(0x795b43, .9, .18), yellow: mat(0xc39652), crate: mat(0x666d60), crateDark: mat(0x414c46), glass: new THREE.MeshStandardMaterial({color:0x263e42, roughness:.25, metalness:.4, emissive:0x102a2c}), white: mat(0xc2c3ad), red: new THREE.MeshStandardMaterial({color:0x9c4839, roughness:.8, emissive:0x38100b}), darkCloth: mat(0x242f2d), skin: mat(0x9e896f), gun: mat(0x151d1e, .46, .5), gunEdge: mat(0x47504a, .35, .7), glow: new THREE.MeshStandardMaterial({color:0x9bdac4,emissive:0x3b9c84,emissiveIntensity:2,roughness:.2}), enemyGlow: new THREE.MeshStandardMaterial({color:0xc6533f,emissive:0x762318,emissiveIntensity:1.6})
};

function box(parent, x, y, z, w, h, d, material, cast = true) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z); mesh.castShadow = cast; mesh.receiveShadow = true; parent.add(mesh); return mesh;
}
function cylinder(parent, x, y, z, rt, rb, h, material, sides = 8) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, sides), material);
  mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh;
}
function addObstacle(x, z, w, d, pad = .5) { obstacles.push({x,z,w:w+pad*2,d:d+pad*2}); }
function addContainer(x, z, w=8, h=3, d=3, color=M.crate) {
  const g = new THREE.Group(); g.position.set(x,0,z); levelGroup.add(g);
  box(g,0,h/2,0,w,h,d,color); addObstacle(x,z,w,d,.38);
  const seam = mat(0x263437,.72,.28);
  for(let i=1;i<Math.floor(w/.75);i++) box(g,-w/2+i*.75,h/2,d/2+.025,.045,h-.15,.035,seam,false);
  box(g,0,h-.12,d/2+.035,w-.08,.075,.05,M.steel,false);
  for(const s of [-1,1]) box(g,s*(w/2-.13),h/2,0,.1,h+.04,d+.08,M.steel,false);
  return g;
}
function addWarehouse(x,z,w=12,d=9) {
  const g=new THREE.Group();g.position.set(x,0,z);levelGroup.add(g);
  box(g,0,2.4,0,w,4.8,d,M.steel); box(g,0,4.9,0,w+.5,.35,d+.5,M.dark);
  box(g,0,2.2,d/2+.08,3.8,4.2,.18,M.dark);
  box(g,0,2.3,d/2+.2,2.9,2.7,.1,M.glass);
  for(let i=0;i<5;i++) box(g,-w/2+.5+i*(w-1)/4,2.4,d/2+.18,.13,4.3,.28,M.rust);
  for(let i=0;i<4;i++) box(g,0,.45,d/2+.34+i*.52,2.8,.07,.08,M.steel,false);
  for(const s of [-1,1]) box(g,s*(w/2+.2),2.3,0,.28,4.8,d+.6,M.dark);
  addObstacle(x,z,w,d,.6); return g;
}
function addCrane(x,z) {
  const g=new THREE.Group();g.position.set(x,0,z);levelGroup.add(g);
  const pole=box(g,0,5,0,.42,10,.42,M.rust); pole.rotation.z=-.13;
  box(g,2.7,9.7,0,6,.35,.4,M.steel); box(g,5.3,8.2,0,.22,3,.25,M.steel);
  box(g,2,10.5,0,2,.22,.35,M.dark); box(g,-.7,9,0,1.3,1.2,1.2,M.steel);
  for(let i=0;i<3;i++) box(g,1.2+i*.7,6.6-i*.9,0,.08,2,.08,M.yellow);
  box(g,4.3,.12,0,4.8,.22,2.1,M.dark); box(g,-.3,.12,0,2.4,.22,2.1,M.dark);
}
function addLamp(x,z) {
  const g=new THREE.Group();g.position.set(x,0,z);levelGroup.add(g);
  cylinder(g,0,3.2,0,.09,.13,6.4,M.dark,8);box(g,.55,6.25,0,1.4,.1,.13,M.dark);
  const lamp=box(g,1.15,6.08,0,.38,.2,.3,new THREE.MeshStandardMaterial({color:0xffd99b,emissive:0xc18a45,emissiveIntensity:2}));
  const light=new THREE.PointLight(0xffbe7b,5,14,2);light.position.set(1.05,5.9,0);g.add(light);
}
function addBarrels(x,z) {
  for(let i=0;i<3;i++) {let bx=x+(i%2)*.85,bz=z+Math.floor(i/2)*.9; cylinder(levelGroup,bx,.57,bz,.38,.38,1.14,i===1?M.red:M.rust,12);for(const y of [.23,.86])cylinder(levelGroup,bx,y,bz,.39,.39,.07,M.dark,12);addObstacle(bx,bz,.75,.75,.15);}
}
function addDeckDetails() {
  // Floating pier edge, bollards, safety stripes and dock hardware.
  for(let z=-24;z<=24;z+=8){for(const x of [-25.5,25.5]){cylinder(levelGroup,x,.42,z,.28,.34,.84,M.dark,8);cylinder(levelGroup,x,.82,z,.36,.36,.12,M.steel,8);}}
  const stripe=new THREE.MeshStandardMaterial({color:0xb69256,roughness:.85});
  for(const x of [-21,21])for(let z=-22;z<20;z+=5){box(levelGroup,x,.035,z,1.3,.045,2.4,stripe,false);}
  for(let i=0;i<12;i++){const x=-23+i*4.1;box(levelGroup,x,.045,-25,2.1,.07,.12,M.dark,false);box(levelGroup,x,.045,25,2.1,.07,.12,M.dark,false);}
  for(const z of [-17,16])for(const x of [-19,19])addLamp(x,z);
}
function addShipSilhouette(x,z) {
  const g=new THREE.Group();g.position.set(x,0,z);levelGroup.add(g);
  const hull=new THREE.Mesh(new THREE.CylinderGeometry(3.2,4.3,30,8),M.dark);hull.rotation.z=Math.PI/2;hull.position.y=1.5;hull.castShadow=true;g.add(hull);
  box(g,0,3.4,0,13,3.2,5.7,M.steel);box(g,1,6.1,0,5,2.3,4,M.dark);box(g,1,7.4,0,2.5,.4,2.5,M.white);
  for(let i=0;i<4;i++)box(g,-4+i*2,4.8,2.95,.7,.5,.12,M.rust);
  for(let i=0;i<5;i++)cylinder(g,-5+i*2,4.2,-2.1,.7,.7,.7,M.crateDark,8);
}
function createWorld(index) {
  const config=levels[index];
  scene.background=new THREE.Color(config.sky);scene.fog=new THREE.FogExp2(config.fog,.0115);
  if(reloadTimeout){clearTimeout(reloadTimeout);reloadTimeout=null;}
  reloading=false;
  if(levelGroup){scene.remove(levelGroup);levelGroup.traverse(o=>{if(o.geometry)o.geometry.dispose();});}
  levelGroup=new THREE.Group();scene.add(levelGroup);obstacles=[];enemies=[];intelCaches=[];tracers=[];particles=[];
  const hemi=new THREE.HemisphereLight(config.ambient,0x26322e,2.0);levelGroup.add(hemi);
  const sun=new THREE.DirectionalLight(config.sun,3.1);sun.position.set(-20,35,-12);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);sun.shadow.camera.left=-38;sun.shadow.camera.right=38;sun.shadow.camera.top=38;sun.shadow.camera.bottom=-38;sun.shadow.bias=-.0004;levelGroup.add(sun);
  const fill=new THREE.DirectionalLight(0x8ab2bd,.72);fill.position.set(22,12,20);levelGroup.add(fill);
  // Ocean with animated, wind-ruffled shader.
  const water=new THREE.Mesh(new THREE.PlaneGeometry(600,600,100,100),new THREE.ShaderMaterial({uniforms:{time:{value:0},waterColor:{value:new THREE.Color(config.color)}},vertexShader:`uniform float time; varying vec3 vWorld; varying float vWave; void main(){vec3 p=position;float w=sin(p.x*.07+time*1.1)*.12+cos(p.y*.09-time*.8)*.10+sin((p.x+p.y)*.035+time*.6)*.08;p.z+=w;vWave=w;vec4 world=modelMatrix*vec4(p,1.0);vWorld=world.xyz;gl_Position=projectionMatrix*viewMatrix*world;}`,fragmentShader:`uniform vec3 waterColor; uniform float time; varying vec3 vWorld; varying float vWave; void main(){float bands=sin(vWorld.x*.17+vWorld.z*.11+time*1.4)*.5+.5;float sheen=smoothstep(.72,.98,bands)*.25;vec3 c=waterColor+vec3(sheen*.55,sheen*.66,sheen*.72)+vWave*.16;float fog=smoothstep(90.0,260.0,length(vWorld.xz));c=mix(c,vec3(0.055,0.10,0.13),fog);gl_FragColor=vec4(c,.98);}`}) );
  water.rotation.x=-Math.PI/2;water.position.y=-1.05;water.material.side=THREE.DoubleSide;water.userData.water=true;levelGroup.add(water);waterPlane=water;
  const floor=box(levelGroup,0,-.38,0,54,.8,54,mat(config.floor,.92,.05),false);floor.receiveShadow=true;
  // Painted segmented concrete slabs.
  for(let x=-24;x<=24;x+=8)for(let z=-24;z<=24;z+=8){box(levelGroup,x,.025,z,7.88,.05,7.88,mat(index===2?0x514b43:0x5c625b,.96,.04),false);}
  addDeckDetails();
  addWarehouse(-18,-16,11,10);addWarehouse(18,-18,11,9);
  addContainer(-14,-3,8,3.2,3,index===1?M.crateDark:M.crate);addContainer(13,1,9,3.2,3,M.red);addContainer(-1,-18,7,3.2,3,M.crateDark);
  addContainer(20,8,5.5,5.8,3.4,M.crateDark);addContainer(-21,9,5.5,5.8,3.4,M.crate);
  addCrane(-10,-23);addCrane(11,-22);addShipSilhouette(0,-29);
  addBarrels(-8,8);addBarrels(15,13);addBarrels(-17,-8);
  // Stacks of pallets and cover around the playable yard.
  for(const [x,z] of [[-5,-8],[6,-4],[2,11],[-20,1],[19,-5],[-10,17],[10,17]]){
    box(levelGroup,x,.12,z,2.4,.24,1.8,M.rust);box(levelGroup,x,.38,z,2.1,.25,1.5,M.crateDark);addObstacle(x,z,2.3,1.7,.25);
  }
  // Perimeter concrete blocks and a clear spawn corridor.
  for(let x=-26;x<=26;x+=4){if(Math.abs(x)>2){box(levelGroup,x,.55,-26,3.8,1.1,.6,M.dark);box(levelGroup,x,.55,26,3.8,1.1,.6,M.dark);}}
  for(let z=-22;z<23;z+=4){box(levelGroup,-27,.55,z,.6,1.1,3.8,M.dark);box(levelGroup,27,.55,z,.6,1.1,3.8,M.dark);}
  createIntel(config);createEnemies(config);
  player.position.set(config.start[0],1.72,config.start[1]);player.yaw=0;player.pitch=0;camera.position.copy(player.position);camera.rotation.set(0,0,0);
  $('level-name').textContent=config.name;$('sector-id').textContent=config.sector;$('objective-count').textContent='00 / 03';$('objective-text').textContent='RECOVER ENCRYPTED INTEL';$('objective-progress').style.width='0%';$('enemy-count').textContent=`HOSTILES: ${String(config.count).padStart(2,'0')}`;
  player.health=100;weaponAmmo.forEach((ammo,i)=>{ammo.mag=weapons[i].mag;ammo.reserve=weapons[i].reserve;});weaponIndex=0;selectWeapon(0,false);updateHealth();$('clock').textContent=['04:43:18','05:12:06','05:49:31'][index];
  addNotice('INCOMING TRANSMISSION',`${config.area} — Hostile presence confirmed.`);
}

function createIntel(config) {
  config.intel.forEach(([x,z],i)=>{
    const group=new THREE.Group();group.position.set(x,0,z);levelGroup.add(group);
    box(group,0,.19,0,.95,.32,.72,M.dark);box(group,0,.39,0,.82,.1,.6,M.steel);
    box(group,0,.52,0,.52,.06,.36,M.glow);
    for(const s of [-1,1])box(group,s*.39,.41,0,.05,.13,.68,M.yellow);
    const ring=new THREE.Mesh(new THREE.TorusGeometry(.8,.025,6,36),M.glow);ring.rotation.x=Math.PI/2;ring.position.y=.12;group.add(ring);
    const light=new THREE.PointLight(0x63d4b0,1.2,4);light.position.y=1;group.add(light);
    const marker=new THREE.Group();marker.position.y=2.2;group.add(marker);
    const icon=new THREE.Mesh(new THREE.OctahedronGeometry(.2,0),M.glow);marker.add(icon);
    intelCaches.push({group,x,z,index:i,active:true,marker,ring});
  });
}
function createEnemies(config) {
  const spots=[[-20,-1],[19,4],[-7,-20],[7,-12],[21,-16],[-20,-17],[-1,0],[12,12],[-12,12],[3,-24]];
  for(let i=0;i<config.count;i++){
    const [x,z]=spots[i%spots.length];const group=new THREE.Group();group.position.set(x,0,z);group.userData.enemy=true;levelGroup.add(group);
    const bodyMat=i%3===0?M.crateDark:M.darkCloth;
    const torso=box(group,0,1.08,0,.62,.86,.36,bodyMat);torso.userData.enemyRoot=group;
    box(group,0,1.67,0,.42,.3,.4,M.dark);const helmet=new THREE.Mesh(new THREE.SphereGeometry(.26,8,6),M.dark);helmet.position.y=1.87;helmet.scale.y=.7;helmet.castShadow=true;group.add(helmet);
    box(group,0,1.79,.215,.27,.055,.025,M.enemyGlow,false);
    const armL=box(group,-.44,1.05,0,.2,.68,.22,bodyMat),armR=box(group,.44,1.05,0,.2,.68,.22,bodyMat);
    armL.rotation.z=-.12;armR.rotation.z=.12;
    const legs=[];for(const s of [-1,1]){const leg=box(group,s*.18,.43,0,.24,.68,.28,M.dark);legs.push(leg);box(group,s*.18,.12,.07,.28,.18,.42,M.steel);}
    const rifle=box(group,0,1.0,.38,.14,.12,.72,M.gun);rifle.rotation.x=-.04;
    const status=new THREE.Mesh(new THREE.SphereGeometry(.055,6,6),M.enemyGlow);status.position.set(0,2.18,0);group.add(status);
    enemies.push({group,alive:true,hp:3,legs,arms:[armL,armR],phase:Math.random()*8,cooldown:1.4+Math.random()*2,alert:0,walk:0});
  }
}

// A compact suppressed MCX-inspired first-person weapon, assembled from original geometry.
const weapon=new THREE.Group();camera.add(weapon);weapon.position.set(.35,-.3,-.56);weapon.rotation.set(-.04,-.03,0);
box(weapon,0,0,0,.18,.2,.58,M.gun);box(weapon,0,.1,-.04,.22,.13,.44,M.gunEdge);
box(weapon,0,.01,-.51,.09,.1,.55,M.gun);cylinder(weapon,0,.01,-.81,.055,.055,.28,M.dark,10);
box(weapon,0,-.23,-.03,.13,.32,.18,M.gun);weapon.children[weapon.children.length-1].rotation.x=-.16;
box(weapon,0,-.02,.15,.13,.26,.13,M.gunEdge);box(weapon,-.1,.14,.04,.05,.06,.16,M.dark);box(weapon,.1,.14,.04,.05,.06,.16,M.dark);
box(weapon,0,.13,-.36,.1,.12,.22,M.dark);box(weapon,0,.23,-.36,.045,.045,.22,M.gunEdge);
const flash=new THREE.Mesh(new THREE.ConeGeometry(.12,.42,8),new THREE.MeshBasicMaterial({color:0xffc77d,transparent:true,opacity:0}));flash.rotation.x=-Math.PI/2;flash.position.set(0,.01,-1.03);weapon.add(flash);
const flashLight=new THREE.PointLight(0xffb354,0,3);flashLight.position.set(0,.02,-.88);weapon.add(flashLight);

function updateAmmo(){ $('ammo-mag').textContent=String(player.mag).padStart(2,'0');$('ammo-reserve').textContent=String(player.reserve).padStart(3,'0'); }
function selectWeapon(index,announce=true){
  if(!weapons[index])return;
  if(index!==weaponIndex&&reloading){clearTimeout(reloadTimeout);reloadTimeout=null;reloading=false;weapon.rotation.z=0;weapon.position.y=-.3;}
  weaponIndex=index;const w=weapons[index],ammo=weaponAmmo[index];
  player.mag=ammo.mag;player.reserve=ammo.reserve;
  $('weapon-name').innerHTML=w.name;$('weapon-slot').textContent=w.slot;$('ammo-caliber').textContent=w.caliber;
  document.querySelectorAll('[data-weapon]').forEach((b,i)=>b.classList.toggle('active',i===index));
  weapon.rotation.z=.18;weapon.position.z=-.70;
  setTimeout(()=>{weapon.rotation.z=0;weapon.position.z=-.56;},180);
  updateAmmo();if(announce)toast(`${w.slot.split(' // ')[0]} — ${w.name.replace(/<[^>]+>/g,' ')} SELECTED`);
}
function updateHealth(){ $('health-value').textContent=Math.max(0,Math.ceil(player.health));$('health-fill').style.width=`${Math.max(0,player.health)}%`; }
function addNotice(label,message){$('notice-label').textContent=label;$('notice-message').textContent=message;$('hud').querySelector('.mission-notice').classList.add('show');noticeTimer=4.2;}
function toast(text){$('toast').textContent=text;$('toast').classList.add('show');toastTimer=2.2;}
function fireShot(){
  if(!playing||paused||finished||reloading)return;const now=performance.now();const w=weapons[weaponIndex];if(now-lastShot<w.interval)return;lastShot=now;
  if(player.mag<=0){toast('MAGAZINE EMPTY — PRESS R TO RELOAD');return;}
  player.mag--;weaponAmmo[weaponIndex].mag=player.mag;player.shots++;updateAmmo();weapon.position.z=-.56+.07;weapon.rotation.x=-w.recoil;weapon.rotation.z=(Math.random()-.5)*.018;flash.material.opacity=1;flashLight.intensity=8;
  player.pitch=THREE.MathUtils.clamp(player.pitch+w.recoil*.018*(Math.random()-.15),-1.35,1.25);
  raycaster.setFromCamera(new THREE.Vector2((Math.random()-.5)*w.spread,(Math.random()-.5)*w.spread),camera);raycaster.far=90;
  const targets=[];for(const enemy of enemies)if(enemy.alive)targets.push(enemy.group);
  const hits=raycaster.intersectObjects(targets,true);if(hits.length){let root=hits[0].object;while(root&&!root.userData.enemy)root=root.parent;if(root){const e=enemies.find(v=>v.group===root);if(e){player.hits++;showHit();hitEnemy(e);}}}
  const start=new THREE.Vector3();camera.getWorldPosition(start);const direction=new THREE.Vector3();camera.getWorldDirection(direction);const end=start.clone().add(direction.multiplyScalar(55));
  const traceGeometry=new THREE.BufferGeometry().setFromPoints([start,end]);const trace=new THREE.Line(traceGeometry,new THREE.LineBasicMaterial({color:0xffd49a,transparent:true,opacity:.7}));scene.add(trace);tracers.push({mesh:trace,time:.045});
}
function showHit(){const el=$('hit-marker');el.classList.add('show');setTimeout(()=>el.classList.remove('show'),100);}
function hitEnemy(enemy){enemy.hp--;enemy.alert=5;enemy.group.traverse(o=>{if(o.isMesh&&o.material===M.darkCloth)o.material=M.red;});if(enemy.hp<=0){enemy.alive=false;enemy.group.visible=false;player.kills++;const remaining=enemies.filter(e=>e.alive).length;$('enemy-count').textContent=`HOSTILES: ${String(remaining).padStart(2,'0')}`;toast('HOSTILE NEUTRALIZED');checkMission();}}
function reload(){const index=weaponIndex,capacity=weapons[index].mag;if(!playing||paused||reloading||player.mag===capacity||player.reserve<=0)return;reloading=true;reloadTimer=1.5;toast('RELOADING');weapon.rotation.z=.35;weapon.position.y=-.48;reloadTimeout=setTimeout(()=>{reloadTimeout=null;if(!playing||weaponIndex!==index)return;const needed=capacity-player.mag;const amount=Math.min(needed,player.reserve);player.mag+=amount;player.reserve-=amount;weaponAmmo[index].mag=player.mag;weaponAmmo[index].reserve=player.reserve;reloading=false;weapon.rotation.z=0;weapon.position.y=-.3;updateAmmo();},1500);}
function interact(){if(!playing||paused)return;let nearest=null,dist=3.2;for(const item of intelCaches){if(!item.active)continue;const d=Math.hypot(player.position.x-item.x,player.position.z-item.z);if(d<dist){dist=d;nearest=item;}}
  if(nearest){nearest.active=false;nearest.group.visible=false;const count=intelCaches.filter(i=>!i.active).length;$('objective-count').textContent=`${String(count).padStart(2,'0')} / 03`;$('objective-progress').style.width=`${count/3*100}%`;toast(`INTEL CACHE ${String(count).padStart(2,'0')} SECURED`);if(count===3){$('objective-text').textContent='NEUTRALIZE REMAINING HOSTILES';addNotice('OBJECTIVE UPDATED','All intel secured. Clear the sector.');}checkMission();}
}
function checkMission(){const secured=intelCaches.filter(i=>!i.active).length;const remaining=enemies.filter(e=>e.alive).length;if(secured===3&&remaining===0){finished=true;playing=false;if(document.pointerLockElement)document.exitPointerLock();$('result-kicker').textContent=`MISSION ${levelIndex+1} COMPLETE`;$('result-title').textContent=levelIndex===levels.length-1?'OPERATION COMPLETE':'SECTOR SECURED';$('result-copy').textContent=levelIndex===levels.length-1?'All three sectors are secure. The Atlantic is quiet — for now.':'Intel extracted. Hostile presence neutralized.';$('stat-kills').textContent=String(player.kills).padStart(2,'0');$('stat-intel').textContent='03';$('stat-accuracy').textContent=`${player.shots?Math.round(player.hits/player.shots*100):100}%`;$('next-mission').innerHTML=levelIndex===levels.length-1?'REPLAY OPERATION <b>↻</b>':'CONTINUE OPERATION <b>→</b>';$('result-card').classList.remove('hidden');}}
function damage(amount){if(!playing)return;player.health=Math.max(0,player.health-amount);updateHealth();damageFlash=.2;const fl=$('hud').querySelector('.damage-flash');fl.classList.add('flash');setTimeout(()=>fl.classList.remove('flash'),140);if(player.health<=0){playing=false;finished=true;if(document.pointerLockElement)document.exitPointerLock();$('result-kicker').textContent='OPERATOR DOWN';$('result-title').textContent='MISSION FAILED';$('result-copy').textContent='You were overwhelmed. Regroup and redeploy.';$('next-mission').innerHTML='RETRY SECTOR <b>↻</b>';$('result-card').classList.remove('hidden');}}
function updateEnemy(e,dt){if(!e.alive)return;const dx=player.position.x-e.group.position.x,dz=player.position.z-e.group.position.z,d=Math.hypot(dx,dz);e.group.rotation.y=Math.atan2(dx,dz);e.phase+=dt*7;
  if(d>7&&d<38){const speed=d<13?.95:1.25;const nx=e.group.position.x+dx/d*speed*dt,nz=e.group.position.z+dz/d*speed*dt;if(!blocked(nx,nz,.55)){e.group.position.x=nx;e.group.position.z=nz;}e.walk=Math.min(1,e.walk+dt*2);}
  else e.walk=Math.max(0,e.walk-dt*3);
  e.legs[0].rotation.x=Math.sin(e.phase)*.62*e.walk;e.legs[1].rotation.x=-Math.sin(e.phase)*.62*e.walk;
  e.legs[0].rotation.z=.04*Math.sin(e.phase+Math.PI)*e.walk;e.legs[1].rotation.z=.04*Math.sin(e.phase)*e.walk;
  e.arms[0].rotation.x=-.42+Math.sin(e.phase)*.18*e.walk;e.arms[1].rotation.x=-.42-Math.sin(e.phase)*.18*e.walk;
  e.group.position.y=Math.abs(Math.sin(e.phase))*0.018*e.walk;
  e.group.rotation.z=Math.sin(e.phase*.5)*.018*e.walk;
  if(d<27){e.cooldown-=dt;if(e.cooldown<=0){e.cooldown=1.1+Math.random()*1.5;if(Math.random()<.58){damage(5+Math.random()*5);const from=e.group.position.clone().add(new THREE.Vector3(0,1.3,0));const to=player.position.clone();const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints([from,to]),new THREE.LineBasicMaterial({color:0xf09b72,transparent:true,opacity:.55}));scene.add(line);tracers.push({mesh:line,time:.12});}}}
}
function blocked(x,z,r){if(x<-25||x>25||z<-24||z>24)return true;for(const o of obstacles)if(Math.abs(x-o.x)<o.w/2+r&&Math.abs(z-o.z)<o.d/2+r)return true;return false;}
function updatePlayer(dt){const forward=Number(keys.has('KeyW')||mobileMove.has('forward'))-Number(keys.has('KeyS')||mobileMove.has('back'));const strafe=Number(keys.has('KeyD')||mobileMove.has('right'))-Number(keys.has('KeyA')||mobileMove.has('left'));if(!forward&&!strafe){bob*=Math.max(0,1-dt*7);}else{const len=Math.hypot(forward,strafe)||1;const speed=(keys.has('ShiftLeft')?7:4.7)*dt;const fx=-Math.sin(player.yaw),fz=-Math.cos(player.yaw),rx=Math.cos(player.yaw),rz=-Math.sin(player.yaw);const vx=(fx*forward+rx*strafe)/len*speed,vz=(fz*forward+rz*strafe)/len*speed;if(!blocked(player.position.x+vx,player.position.z,.45))player.position.x+=vx;if(!blocked(player.position.x,player.position.z+vz,.45))player.position.z+=vz;bob=Math.min(1,bob+dt*5);}
  camera.position.copy(player.position);camera.position.y+=Math.sin(clock.elapsedTime*10)*bob*.025;camera.rotation.set(player.pitch,player.yaw,0,'YXZ');
  const swayX=(mobileMove.size?-.012:0)+Math.sin(clock.elapsedTime*7)*.006*bob;
  const swayY=-.3+Math.abs(Math.sin(clock.elapsedTime*10))*.012*bob;
  weapon.position.x=THREE.MathUtils.damp(weapon.position.x,.35+swayX,9,dt);weapon.position.y=THREE.MathUtils.damp(weapon.position.y,swayY,9,dt);
  weapon.position.z=THREE.MathUtils.damp(weapon.position.z,-.56,15,dt);weapon.rotation.x=THREE.MathUtils.damp(weapon.rotation.x,-.04,12,dt);weapon.rotation.z=THREE.MathUtils.damp(weapon.rotation.z,0,14,dt);
  flash.material.opacity=Math.max(0,flash.material.opacity-dt*18);flashLight.intensity=Math.max(0,flashLight.intensity-dt*50);
  const nearest=intelCaches.some(item=>item.active&&Math.hypot(player.position.x-item.x,player.position.z-item.z)<3.2);$('interact-prompt').classList.toggle('hidden',!nearest);
  const deg=((THREE.MathUtils.radToDeg(player.yaw)%360)+360)%360;const dirs=['N','NE','E','SE','S','SW','W','NW'];$('compass-heading').textContent=`${dirs[Math.round(deg/45)%8]}  ${String(Math.round(deg)).padStart(3,'0')}°`;
}
function updateWorld(dt){for(const item of intelCaches){if(item.active){item.marker.rotation.y+=dt*.8;item.marker.position.y=2.1+Math.sin(clock.elapsedTime*2+item.index)*.12;item.ring.rotation.z+=dt*.3;}}
  for(const e of enemies)updateEnemy(e,dt);
  for(let i=tracers.length-1;i>=0;i--){const t=tracers[i];t.time-=dt;if(t.time<=0){scene.remove(t.mesh);t.mesh.geometry.dispose();t.mesh.material.dispose();tracers.splice(i,1);}}
  if(waterPlane)waterPlane.material.uniforms.time.value=clock.elapsedTime;
  if(fireHeld&&playing)fireShot();if(toastTimer>0&&(toastTimer-=dt)<=0)$('toast').classList.remove('show');if(noticeTimer>0&&(noticeTimer-=dt)<=0)$('hud').querySelector('.mission-notice').classList.remove('show');
}
function animate(){requestAnimationFrame(animate);const dt=Math.min(clock.getDelta(),.05);if(playing&&!paused){updatePlayer(dt);updateWorld(dt);}renderer.render(scene,camera);}

function startGame(){
  $('intro').classList.remove('show');$('hud').classList.remove('hidden');$('pause-card').classList.add('hidden');$('result-card').classList.add('hidden');const mobileDevice=('ontouchstart'in window)||window.matchMedia('(pointer: coarse)').matches||window.innerWidth<=700;$('mobile-controls').classList.toggle('hidden',!mobileDevice);
  if(!levelGroup)createWorld(levelIndex);playing=true;paused=false;finished=false;renderer.domElement.requestPointerLock?.();toast('SECTOR ACTIVE — MOVE TO COVER');
}
function togglePause(){if(!playing&&!paused)return;if(!paused){paused=true;$('pause-card').classList.remove('hidden');if(document.pointerLockElement)document.exitPointerLock();}else{paused=false;$('pause-card').classList.add('hidden');renderer.domElement.requestPointerLock?.();}}
$('deploy').addEventListener('click',()=>{levelIndex=0;player.kills=0;player.shots=0;player.hits=0;createWorld(levelIndex);startGame();});
$('resume').addEventListener('click',()=>togglePause());
$('next-mission').addEventListener('click',()=>{if($('result-title').textContent==='MISSION FAILED'){createWorld(levelIndex);}else if(levelIndex===levels.length-1){levelIndex=0;player.kills=0;player.shots=0;player.hits=0;createWorld(levelIndex);}else{levelIndex++;createWorld(levelIndex);}$('result-card').classList.add('hidden');finished=false;playing=true;renderer.domElement.requestPointerLock?.();});
renderer.domElement.addEventListener('click',()=>{if(playing&&!paused&&!document.pointerLockElement)renderer.domElement.requestPointerLock?.();});
document.addEventListener('pointerlockchange',()=>{if(!document.pointerLockElement&&playing&&!paused){paused=true;$('pause-card').classList.remove('hidden');}});
document.addEventListener('mousemove',e=>{if(document.pointerLockElement&&playing&&!paused){player.yaw-=e.movementX*.0022;player.pitch-=e.movementY*.0019;player.pitch=THREE.MathUtils.clamp(player.pitch,-1.35,1.25);}});
document.addEventListener('keydown',e=>{keys.add(e.code);if(e.code==='Escape'){e.preventDefault();togglePause();}if(e.code==='KeyE')interact();if(e.code==='KeyR')reload();if(e.code==='Digit1')selectWeapon(0);if(e.code==='Digit2')selectWeapon(1);if(e.code==='Digit3')selectWeapon(2);if(e.code==='Space')fireShot();});document.addEventListener('keyup',e=>keys.delete(e.code));
document.addEventListener('mousedown',e=>{if(e.button===0){fireHeld=true;if(playing&&!paused&&!document.pointerLockElement)renderer.domElement.requestPointerLock?.();}});document.addEventListener('mouseup',e=>{if(e.button===0)fireHeld=false;});
const mobileFire=$('mobile-fire');
mobileFire.addEventListener('pointerdown',e=>{e.preventDefault();mobileFire.setPointerCapture(e.pointerId);fireHeld=true;});
for(const type of ['pointerup','pointercancel','lostpointercapture'])mobileFire.addEventListener(type,()=>fireHeld=false);
$('mobile-interact').addEventListener('pointerdown',e=>{e.preventDefault();interact();});$('mobile-reload').addEventListener('pointerdown',e=>{e.preventDefault();reload();});
document.querySelectorAll('[data-weapon]').forEach(b=>b.addEventListener('click',()=>selectWeapon(Number(b.dataset.weapon))));
document.querySelectorAll('[data-move]').forEach(button=>{const code=button.dataset.move;button.addEventListener('pointerdown',e=>{e.preventDefault();button.setPointerCapture(e.pointerId);mobileMove.add(code);});for(const type of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(type,()=>mobileMove.delete(code));});
const lookTarget=document.getElementById('look-pad')||renderer.domElement;
lookTarget.addEventListener('pointerdown',e=>{if(!playing||paused)return;e.preventDefault();lookTarget.setPointerCapture(e.pointerId);touchLook={id:e.pointerId,x:e.clientX,y:e.clientY};});
lookTarget.addEventListener('pointermove',e=>{if(touchLook?.id===e.pointerId&&playing&&!paused){player.yaw-=(e.clientX-touchLook.x)*.0045;player.pitch-=(e.clientY-touchLook.y)*.0040;player.pitch=THREE.MathUtils.clamp(player.pitch,-1.3,1.2);touchLook={id:e.pointerId,x:e.clientX,y:e.clientY};}});
for(const type of ['pointerup','pointercancel','lostpointercapture'])lookTarget.addEventListener(type,e=>{if(touchLook?.id===e.pointerId)touchLook=null;});
window.addEventListener('resize',()=>{camera.aspect=window.innerWidth/window.innerHeight;camera.updateProjectionMatrix();renderer.setSize(window.innerWidth,window.innerHeight);renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.7));});

// Ambient harbor scene behind briefing: build first world, then enter only on deployment.
createWorld(0);scene.remove(levelGroup);levelGroup=null;
// A separate preflight haze and waterless lighting fill keeps the briefing canvas atmospheric.
scene.background=new THREE.Color(0x203b47);scene.fog=new THREE.FogExp2(0x142a33,.0115);
const preview=new THREE.Group();scene.add(preview);const moon=new THREE.Mesh(new THREE.SphereGeometry(3.5,24,16),new THREE.MeshBasicMaterial({color:0xc3c2a8}));moon.position.set(15,22,-45);preview.add(moon);
const sea=new THREE.Mesh(new THREE.PlaneGeometry(400,400),new THREE.MeshStandardMaterial({color:0x1a3b43,roughness:.32,metalness:.4}));sea.rotation.x=-Math.PI/2;sea.position.y=-1;preview.add(sea);
for(let i=0;i<14;i++){const h=2+Math.random()*8;const b=box(preview,-35+i*5, h/2,-35-Math.random()*12,2+Math.random()*3,h,2+Math.random()*3, i%3?M.dark:M.rust);}
camera.position.set(0,1.72,22);camera.rotation.set(0,0,0);animate();
