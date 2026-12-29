(() => {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const ui = Object.fromEntries(['start-screen','start-button','result-screen','result-kicker','result-title','result-copy','result-kills','result-time','result-health','restart-button','pause-screen','resume-button','health-value','health-bar','ammo-value','kill-count','wave-number','combat-feed','feed-lines','crosshair','toast','sound-toggle','move-stick','mobile-fire','mobile-reload'].map(id => [id, document.getElementById(id)]));
  const TAU = Math.PI * 2;
  let W = 0, H = 0, DPR = 1, last = 0, elapsed = 0, gameState = 'menu', soundOn = false, audio = null;
  const keys = new Set(), pointer = {x: 0, y: 0, down: false, seen: false};
  let player, enemies, bullets, enemyShots, particles, debris, scenery, kills, spawned, spawnClock, shootClock, recoil, hurtFlash, shake, ammo, reserve, fireHeld = false, moveTouch = {x:0,y:0,active:false}, runTime = 0, lastToast = 0;
  const rand = (a,b) => a + Math.random()*(b-a);
  const clamp = (n,a,b) => Math.max(a,Math.min(b,n));
  const lerp = (a,b,t) => a+(b-a)*t;
  function resize(){ DPR=Math.min(window.devicePixelRatio||1,2); W=innerWidth; H=innerHeight; canvas.width=Math.round(W*DPR);canvas.height=Math.round(H*DPR);canvas.style.width=W+'px';canvas.style.height=H+'px';ctx.setTransform(DPR,0,0,DPR,0,0); if(!pointer.seen){pointer.x=W*.5;pointer.y=H*.49;} }
  window.addEventListener('resize',resize); resize();
  function reset(){
    player={x:0,health:100}; enemies=[];bullets=[];enemyShots=[];particles=[];debris=[];scenery=[];kills=0;spawned=0;spawnClock=.5;shootClock=0;recoil=0;hurtFlash=0;shake=0;ammo=30;reserve=180;elapsed=0;runTime=0;
    for(let i=0;i<38;i++) debris.push({x:rand(-2.2,2.2),z:rand(-.8,1.3),size:rand(.02,.13),rot:rand(0,TAU),speed:rand(.015,.07)});
    makeScenery(); updateUI();
  }
  function makeScenery(){scenery=[];for(let side of [-1,1]) for(let i=0;i<13;i++) scenery.push({side,z:i/13+rand(0,.05),w:rand(.12,.48),h:rand(.28,.92),offset:rand(0,.5),seed:Math.random(),side});}
  function start(){reset();gameState='playing';ui['start-screen'].classList.add('gone');ui['result-screen'].classList.add('hidden');ui['pause-screen'].classList.add('hidden');last=performance.now();feed('DEPLOYED TO SECTOR 09');spawnClock=.4;}
  function end(win){gameState=win?'won':'lost';ui['result-screen'].classList.remove('hidden');ui['result-kicker'].textContent=win?'MISSION COMPLETE':'SIGNAL LOST';ui['result-kicker'].style.color=win?'#59e2df':'#f05c38';ui['result-title'].innerHTML=win?'HUMANITY<br><em>ENDURES.</em>':'THE SIEGE<br><em>CONTINUES.</em>';ui['result-copy'].textContent=win?'The iron siege is broken. For now.':'The machines overran the sector. Get back up.';ui['result-kills'].textContent=String(kills).padStart(2,'0');ui['result-time'].textContent=timeText(elapsed);ui['result-health'].textContent=Math.round(player.health)+'%';ui['restart-button'].querySelector('span').textContent=win?'FIGHT AGAIN':'REDEPLOY';}
  function pause(){if(gameState==='playing'){gameState='paused';ui['pause-screen'].classList.remove('hidden');}else if(gameState==='paused'){gameState='playing';ui['pause-screen'].classList.add('hidden');last=performance.now();}}
  function timeText(t){return String(Math.floor(t/60)).padStart(2,'0')+':'+String(Math.floor(t%60)).padStart(2,'0');}
  function updateUI(){ui['health-value'].innerHTML=Math.ceil(player.health)+'<span>%</span>';ui['health-bar'].style.width=player.health+'%';ui['health-bar'].style.background=player.health<30?'#ed433b':'linear-gradient(90deg,#f05c38,#e69b4d)';ui['ammo-value'].textContent=String(ammo).padStart(2,'0');ui['kill-count'].innerHTML=String(kills).padStart(2,'0')+' <small>/ 12</small>';ui['wave-number'].textContent=spawned>7?'02':'01';}
  function feed(text){let n=document.createElement('div');n.className='feed-line';n.innerHTML=text;ui['feed-lines'].prepend(n);while(ui['feed-lines'].children.length>3)ui['feed-lines'].lastChild.remove();}
  function toast(text){ui.toast.textContent=text;ui.toast.classList.add('show');lastToast=2;}
  function audioBeep(freq=170,dur=.07,type='square',vol=.035){if(!soundOn)return;try{audio??=new(window.AudioContext||window.webkitAudioContext)();const o=audio.createOscillator(),g=audio.createGain();o.type=type;o.frequency.value=freq;g.gain.setValueAtTime(vol,audio.currentTime);g.gain.exponentialRampToValueAtTime(.001,audio.currentTime+dur);o.connect(g);g.connect(audio.destination);o.start();o.stop(audio.currentTime+dur);}catch{}}
  function spawnEnemy(){if(spawned>=12)return;const lane=[-.78,-.46,-.13,.18,.5,.77][Math.floor(Math.random()*6)];enemies.push({x:lane+rand(-.08,.08),z:rand(.82,1.12),hp:1,fire:rand(1.7,3.8),stride:rand(0,TAU),type:Math.random()<.22?'heavy':'scout',flash:0,id:spawned});spawned++;updateUI();}
  function project(x,z){const horizon=H*.37;const depth=clamp(1.18-z,.12,1.45);const scale=depth*.94;return {x:W*.5+(x-player.x)*W*.38*scale,y:horizon+(1.08-z)*H*.59,scale};}
  function update(dt){if(gameState!=='playing')return;elapsed+=dt;runTime+=dt;spawnClock-=dt;shootClock-=dt;recoil=Math.max(0,recoil-dt*4.8);hurtFlash=Math.max(0,hurtFlash-dt*1.7);shake=Math.max(0,shake-dt*18);lastToast=Math.max(0,lastToast-dt);if(lastToast===0)ui.toast.classList.remove('show');
    let dx=(keys.has('d')||keys.has('arrowright')?1:0)-(keys.has('a')||keys.has('arrowleft')?1:0)+(moveTouch.active?moveTouch.x:0);let dy=(keys.has('s')||keys.has('arrowdown')?1:0)-(keys.has('w')||keys.has('arrowup')?1:0)+(moveTouch.active?moveTouch.y:0);const len=Math.hypot(dx,dy)||1;player.x=clamp(player.x+dx/len*dt*1.1,-.9,.9);
    if(spawnClock<=0&&spawned<12){spawnEnemy();spawnClock=spawned<4?1.4:spawned<8?1.08:.86;}
    if((pointer.down||fireHeld||keys.has(' '))&&shootClock<=0){if(ammo>0){shoot();ammo--;shootClock=.115;recoil=1;audioBeep(95,.055,'sawtooth',.018);}else{shootClock=.35;toast('MAGAZINE EMPTY — PRESS R TO RELOAD');}}
    for(let e of enemies){e.z-=dt*(e.type==='heavy'?.075:.11);e.stride+=dt*5;e.fire-=dt;e.flash=Math.max(0,e.flash-dt*4);e.targetFlash=Math.max(0,(e.targetFlash||0)-dt);if(e.fire<=0&&e.z<.67){const p=project(e.x,e.z);enemyShots.push({x:p.x,y:p.y-12*p.scale,vy:rand(165,225),vx:(W*.5-p.x)*.04,life:2});e.fire=rand(2,3.5);}
      if(e.z<.12){player.health-=dt*(e.type==='heavy'?14:9);hurtFlash=Math.max(hurtFlash,.35);if(player.health<=0){player.health=0;updateUI();end(false);return;}}
    }
    bullets=bullets.filter(b=>{b.life-=dt;b.x+=b.vx*dt;b.y+=b.vy*dt; if(b.life<=0)return false;for(let i=enemies.length-1;i>=0;i--){let e=enemies[i],p=project(e.x,e.z),r=(e.type==='heavy'?35:27)*p.scale+9;if(Math.abs(b.x-p.x)<r*.7&&Math.abs(b.y-(p.y-25*p.scale))<r){e.hp--;e.flash=.18;burst(p.x,p.y-25*p.scale,'#ffb08c',8);if(e.hp<=0){kills++;const heavy=e.type==='heavy';enemies.splice(i,1);burst(p.x,p.y-25*p.scale,heavy?'#59e2df':'#f05c38',22);feed('<b>HOSTILE DOWN</b> — '+(heavy?'BREACHER':'SENTRY')+' // '+String(kills).padStart(2,'0'));audioBeep(310,.12,'triangle',.04);if(kills>=12){updateUI();end(true);return false;}updateUI();}return false;}}return true;});
    enemyShots=enemyShots.filter(s=>{s.x+=s.vx*dt;s.y+=s.vy*dt;s.life-=dt;if(s.y>H*.77&&Math.abs(s.x-W*.5)<68&&Math.random()<dt*4){player.health-=rand(7,12);hurtFlash=.55;shake=5;audioBeep(65,.13,'sawtooth',.03);updateUI();if(player.health<=0){player.health=0;updateUI();end(false);}return false;}return s.life>0&&s.y<H+20;});
    for(let p of particles){p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=p.gravity*dt;p.life-=dt;}particles=particles.filter(p=>p.life>0);
    for(let d of debris){d.z-=dt*d.speed;if(d.z<-.15){d.z=1.2;d.x=rand(-2.2,2.2);}}
    for(let s of scenery){s.z-=dt*.045;if(s.z<0){s.z=1.05;s.seed=Math.random();}}
  }
  function shoot(){const ax=pointer.seen?pointer.x:W*.5,ay=pointer.seen?pointer.y:H*.48,sx=W*.5,sy=H*.75-recoil*9,flight=.14;bullets.push({x:sx,y:sy,tx:ax,ty:ay,vx:(ax-sx)/flight,vy:(ay-sy)/flight,life:flight});let nearest=null,dist=100;for(let e of enemies){let p=project(e.x,e.z),d=Math.hypot(p.x-ax,(p.y-25*p.scale)-ay);if(d<dist){dist=d;nearest=e;}}if(nearest&&dist<55)nearest.targetFlash=.12;}
  function burst(x,y,color,n){for(let i=0;i<n;i++){let a=rand(0,TAU),s=rand(35,240);particles.push({x,y,vx:Math.cos(a)*s,vy:Math.sin(a)*s,gravity:rand(20,150),life:rand(.18,.7),max:.7,color,size:rand(1,3.5)});}}
  function polygon(points,fill,stroke=null){ctx.beginPath();ctx.moveTo(points[0][0],points[0][1]);for(let i=1;i<points.length;i++)ctx.lineTo(points[i][0],points[i][1]);ctx.closePath();ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.stroke();}}
  function draw(){ctx.save();if(shake)ctx.translate(rand(-shake,shake),rand(-shake,shake));drawWorld();drawEnemies();drawShots();drawPlayer();drawEffects();ctx.restore();if(hurtFlash>0){ctx.fillStyle=`rgba(219,50,37,${hurtFlash*.28})`;ctx.fillRect(0,0,W,H);ctx.strokeStyle=`rgba(239,62,43,${hurtFlash*.6})`;ctx.lineWidth=14;ctx.strokeRect(0,0,W,H);} }
  function drawWorld(){const sky=ctx.createLinearGradient(0,0,0,H);sky.addColorStop(0,'#1b2428');sky.addColorStop(.38,'#384449');sky.addColorStop(.53,'#79604e');sky.addColorStop(1,'#101719');ctx.fillStyle=sky;ctx.fillRect(0,0,W,H);
    let sun=ctx.createRadialGradient(W*.69,H*.34,5,W*.69,H*.34,H*.24);sun.addColorStop(0,'rgba(250,142,88,.42)');sun.addColorStop(1,'rgba(239,112,71,0)');ctx.fillStyle=sun;ctx.fillRect(0,0,W,H*.7);
    const horizon=H*.37;ctx.fillStyle='#252e30';ctx.fillRect(0,horizon,W,H*.06);
    // skyline silhouettes
    for(let side of [-1,1])for(let i=0;i<10;i++){let x=side<0?i*W*.083-W*.05:W*.56+i*W*.083;let bw=W*.085+((i*37)%29);let bh=H*(.13+((i*19)%39)/100);let y=horizon-bh;polygon([[x,y],[x+bw*.12,y-rand(0,1)*2],[x+bw,y+bw*.04],[x+bw,H*.46],[x,H*.46]],i%3===0?'#20292b':'#252d2f');ctx.fillStyle='rgba(233,135,92,.18)';for(let j=0;j<4;j++){let wx=x+10+j*17,wy=y+18+(j%2)*12;ctx.fillRect(wx,wy,2,7);}}
    // ground perspective
    polygon([[W*.38,horizon],[W*.62,horizon],[W*1.36,H],[W*-.36,H]],'#202a2b');polygon([[W*.475,horizon],[W*.525,horizon],[W*.64,H],[W*.36,H]],'#303636');
    // distant orange fires
    for(let i=0;i<6;i++){let x=(i*173+W*.13)%W,y=horizon+((i*7)%29);ctx.fillStyle=`rgba(255,${90+i*6},53,${.28+Math.sin(runTime*4+i)*.15})`;ctx.beginPath();ctx.ellipse(x,y,rand(6,16),rand(2,5),0,0,TAU);ctx.fill();}
    // city walls and light strips, perspective-relative
    for(const s of scenery){const p=project(s.side*(1.15+s.offset),s.z);const sc=p.scale;let w=s.w*W*.44*sc,h=s.h*H*.62*sc;let x=s.side<0?p.x-w:p.x;let y=p.y-h*.55;polygon([[x,y],[x+w*.15,y-h*.09],[x+w,y],[x+w,p.y],[x,p.y]],s.seed>.65?'#303a3b':'#263033');ctx.strokeStyle='rgba(240,103,67,.23)';ctx.lineWidth=Math.max(.6,sc);ctx.beginPath();ctx.moveTo(x+w*.16,y-h*.08);ctx.lineTo(x+w*.16,p.y);ctx.stroke();if(s.seed>.55){ctx.fillStyle='rgba(235,111,70,.36)';for(let k=0;k<3;k++)ctx.fillRect(x+w*(.3+k*.16),y+h*(.12+(k%2)*.13),Math.max(1,sc*2),Math.max(2,sc*5));}}
    // street lines converge
    ctx.strokeStyle='rgba(190,196,184,.16)';ctx.lineWidth=1;for(let x of [.15,.3,.43,.57,.7,.85]){ctx.beginPath();ctx.moveTo(W*.5+(x-.5)*W*.12,horizon);ctx.lineTo(x*W,H);ctx.stroke();}
    for(let i=0;i<9;i++){let z=((i/9+runTime*.035)%1);let y=horizon+(z*z)*(H-horizon);ctx.strokeStyle=`rgba(201,205,193,${.02+z*.12})`;ctx.beginPath();ctx.moveTo(W*.5-z*W*.5,y);ctx.lineTo(W*.5+z*W*.5,y);ctx.stroke();}
    for(const d of debris){let p=project(d.x,d.z),s=p.scale;ctx.save();ctx.translate(p.x,p.y);ctx.rotate(d.rot+runTime*.03);ctx.fillStyle='#12191a';ctx.fillRect(-d.size*W*s/2,-d.size*H*s/2,d.size*W*s,d.size*H*s*.4);ctx.restore();}
    // smoke plumes
    for(let i=0;i<4;i++){let x=W*(.12+i*.24),y=horizon-20+Math.sin(runTime*.5+i)*6;let g=ctx.createRadialGradient(x,y,2,x,y,H*.19);g.addColorStop(0,'rgba(20,27,28,.26)');g.addColorStop(1,'rgba(22,29,30,0)');ctx.fillStyle=g;ctx.fillRect(x-H*.13,y-H*.16,H*.26,H*.34);}
    // vignette
    let v=ctx.createRadialGradient(W*.5,H*.48,H*.18,W*.5,H*.5,H*.77);v.addColorStop(.45,'transparent');v.addColorStop(1,'rgba(3,6,9,.62)');ctx.fillStyle=v;ctx.fillRect(0,0,W,H);
  }
  function drawEnemies(){for(const e of enemies.slice().sort((a,b)=>a.z-b.z)){const p=project(e.x,e.z),s=p.scale*(e.type==='heavy'?1.3:1),x=p.x,y=p.y,walk=Math.sin(e.stride)*4*s;const armor=e.flash>0?'#ffe0c4':e.type==='heavy'?'#485958':'#59635f',dark='#202929',glow=e.type==='heavy'?'#f05c38':'#59e2df';ctx.save();ctx.translate(x,y);ctx.scale(s,s);ctx.globalAlpha=clamp(1.15-e.z*.18,.55,1);
      // ground shadow
      ctx.fillStyle='rgba(0,0,0,.4)';ctx.beginPath();ctx.ellipse(0,0,24,7,0,0,TAU);ctx.fill();
      // legs, hips, torso
      ctx.lineCap='round';ctx.lineJoin='round';ctx.strokeStyle=dark;ctx.lineWidth=9;ctx.beginPath();ctx.moveTo(-8,-28);ctx.lineTo(-11+walk,-5);ctx.lineTo(-14+walk,0);ctx.moveTo(8,-28);ctx.lineTo(12-walk,-5);ctx.lineTo(13-walk,0);ctx.stroke();ctx.strokeStyle=armor;ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(-11+walk,-5);ctx.lineTo(-14+walk,0);ctx.moveTo(12-walk,-5);ctx.lineTo(13-walk,0);ctx.stroke();
      polygon([[-13,-58],[-9,-68],[9,-68],[14,-57],[11,-31],[0,-26],[-12,-31]],armor);polygon([[-13,-58],[-9,-68],[0,-67],[0,-29],[-12,-31]],'#303c3b');ctx.fillStyle=glow;ctx.fillRect(-2,-59,4,11);ctx.fillStyle='#84928b';ctx.fillRect(-8,-64,4,3);ctx.fillRect(5,-64,4,3);
      // arms and weapon
      ctx.strokeStyle=dark;ctx.lineWidth=8;ctx.beginPath();ctx.moveTo(-12,-61);ctx.lineTo(-20,-48);ctx.lineTo(-19,-34);ctx.moveTo(12,-61);ctx.lineTo(20,-49);ctx.lineTo(17,-39);ctx.stroke();ctx.strokeStyle=armor;ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(-20,-48);ctx.lineTo(-19,-34);ctx.moveTo(20,-49);ctx.lineTo(17,-39);ctx.stroke();ctx.fillStyle='#202626';ctx.fillRect(13,-43,23,5);ctx.fillStyle=glow;ctx.fillRect(31,-44,7,2);
      // angular head and sensor eyes
      polygon([[-8,-70],[-7,-81],[-3,-86],[6,-85],[10,-78],[8,-69],[0,-66]],'#66716b');polygon([[-7,-79],[-4,-84],[1,-84],[1,-69],[-6,-71]],'#414e4b');ctx.fillStyle=glow;ctx.shadowColor=glow;ctx.shadowBlur=8;ctx.fillRect(-4,-78,9,2);ctx.shadowBlur=0;ctx.fillStyle='#85908a';ctx.fillRect(-12,-82,4,14);ctx.fillRect(9,-82,4,14);
      if(e.type==='heavy'){ctx.fillStyle='#f05c38';ctx.fillRect(-16,-67,32,5);ctx.strokeStyle='#e7784c';ctx.lineWidth=2;ctx.strokeRect(-18,-87,36,13);}
      if(e.targetFlash){ctx.strokeStyle='#ffe2a0';ctx.lineWidth=1;ctx.beginPath();ctx.arc(0,-71,14,0,TAU);ctx.stroke();}
      ctx.restore();}}
  function drawShots(){for(const b of bullets){const age=1-b.life/.45;ctx.strokeStyle=`rgba(103,238,230,${.4+Math.random()*.3})`;ctx.lineWidth=2;ctx.shadowColor='#59e2df';ctx.shadowBlur=9;ctx.beginPath();ctx.moveTo(b.x,b.y+28);ctx.lineTo(lerp(b.x,b.tx,Math.min(1,age*2)),lerp(b.y,b.ty,Math.min(1,age*2)));ctx.stroke();ctx.shadowBlur=0;}
    for(const s of enemyShots){ctx.fillStyle='#ff614a';ctx.shadowColor='#ff492e';ctx.shadowBlur=14;ctx.beginPath();ctx.arc(s.x,s.y,4,0,TAU);ctx.fill();ctx.shadowBlur=0;ctx.strokeStyle='rgba(255,97,74,.5)';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(s.x,s.y-13);ctx.lineTo(s.x,s.y+5);ctx.stroke();}}
  function drawPlayer(){const bob=Math.sin(runTime*8)*(Math.abs((keys.has('a')||keys.has('d')||keys.has('w')||keys.has('s'))?1:0)*2);const cx=W*.5-player.x*W*.13,base=H*.93+bob;ctx.save();ctx.translate(cx,base);ctx.scale(Math.max(.76,Math.min(1.18,H/800)),Math.max(.76,Math.min(1.18,H/800)));ctx.fillStyle='rgba(0,0,0,.48)';ctx.beginPath();ctx.ellipse(0,4,103,22,0,0,TAU);ctx.fill();
    // back silhouette, human/robot split suit
    polygon([[-80,-14],[-69,-127],[-49,-175],[-23,-190],[0,-185],[23,-190],[49,-175],[69,-127],[80,-14]],'#1b2428');
    // split coat/padded torso halves
    polygon([[-68,-135],[-48,-174],[-21,-183],[0,-178],[0,-50],[-56,-35]],'#59615c');polygon([[0,-178],[22,-183],[49,-174],[68,-135],[56,-35],[0,-50]],'#394b4b');
    // shoulder plates
    polygon([[-61,-159],[-43,-180],[-18,-177],[-10,-153],[-27,-136],[-58,-140]],'#778079');polygon([[10,-153],[18,-177],[43,-180],[61,-159],[58,-140],[27,-136]],'#697977');
    // human sleeve left / cybernetic segmented right arm
    polygon([[-62,-151],[-82,-144],[-91,-112],[-82,-78],[-66,-65],[-50,-83],[-59,-111]],'#4d5954');polygon([[62,-151],[82,-144],[91,-112],[82,-78],[66,-65],[50,-83],[59,-111]],'#354747');ctx.strokeStyle='#8c9690';ctx.lineWidth=6;ctx.beginPath();ctx.moveTo(77,-133);ctx.lineTo(83,-111);ctx.lineTo(73,-82);ctx.stroke();ctx.strokeStyle='#59e2df';ctx.lineWidth=2;ctx.shadowColor='#59e2df';ctx.shadowBlur=8;ctx.beginPath();ctx.moveTo(81,-126);ctx.lineTo(84,-111);ctx.lineTo(76,-89);ctx.stroke();ctx.shadowBlur=0;
    // utility collar and helmet viewed from behind
    polygon([[-28,-182],[-20,-204],[20,-204],[28,-182],[15,-166],[-15,-166]],'#272f31');polygon([[-22,-204],[-18,-223],[0,-232],[18,-223],[22,-204],[0,-195]],'#858e87');polygon([[-18,-223],[0,-232],[1,-198],[-22,-204]],'#606c67');ctx.fillStyle='#202929';ctx.fillRect(-19,-210,38,5);ctx.fillStyle='#59e2df';ctx.fillRect(-15,-208,10,2);ctx.fillStyle='#f05c38';ctx.fillRect(5,-208,10,2);
    // central luminous seam, half human / half machine
    ctx.strokeStyle='rgba(240,92,56,.85)';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(0,-181);ctx.lineTo(0,-54);ctx.stroke();ctx.fillStyle='#f05c38';ctx.shadowColor='#f05c38';ctx.shadowBlur=10;ctx.fillRect(-2,-143,4,18);ctx.shadowBlur=0;
    // hip and tactical trousers
    polygon([[-56,-49],[-3,-56],[0,-14],[-20,0],[-45,3]],'#252e31');polygon([[3,-56],[56,-49],[45,3],[20,0],[0,-14]],'#303b3c');ctx.strokeStyle='#65706b';ctx.lineWidth=6;ctx.beginPath();ctx.moveTo(-25,-26);ctx.lineTo(-30,-4);ctx.moveTo(24,-27);ctx.lineTo(30,-3);ctx.stroke();
    // rifle, held across shoulder, angled to firing line
    ctx.save();ctx.translate(32,-128-recoil*5);ctx.rotate(-.08);polygon([[-14,-8],[11,-8],[25,-4],[25,3],[-13,3]],'#222a2c');polygon([[0,-5],[37,-5],[44,-2],[37,1],[0,1]],'#78817b');ctx.fillStyle='#59e2df';ctx.shadowColor='#59e2df';ctx.shadowBlur=10;ctx.fillRect(37,-3,8,2);ctx.shadowBlur=0;ctx.fillStyle='#a9b5ad';ctx.fillRect(7,-9,4,3);ctx.restore();
    if(recoil>.82){ctx.fillStyle='rgba(110,245,237,.85)';ctx.shadowColor='#59e2df';ctx.shadowBlur=18;ctx.beginPath();ctx.arc(cx>0?-43:43,-130,rand(3,7),0,TAU);ctx.fill();ctx.shadowBlur=0;}
    ctx.restore();}
  function drawEffects(){for(const p of particles){ctx.globalAlpha=clamp(p.life/(p.max||.7),0,1);ctx.fillStyle=p.color;ctx.shadowColor=p.color;ctx.shadowBlur=8;ctx.beginPath();ctx.arc(p.x,p.y,p.size,0,TAU);ctx.fill();}ctx.globalAlpha=1;ctx.shadowBlur=0;}
  function reload(){if(gameState!=='playing'||ammo===30||reserve<=0)return;const need=30-ammo,take=Math.min(need,reserve);ammo+=take;reserve-=take;updateUI();toast('V-77 MAGAZINE RELOADED');audioBeep(480,.08,'triangle',.025);}
  function loop(now){const dt=Math.min(.04,Math.max(0,(now-last)/1000||0));last=now;if(gameState==='playing')update(dt);draw();requestAnimationFrame(loop);}
  requestAnimationFrame(loop);
  ui['start-button'].addEventListener('click',start);ui['restart-button'].addEventListener('click',start);ui['resume-button'].addEventListener('click',pause);ui['sound-toggle'].addEventListener('click',()=>{soundOn=!soundOn;ui['sound-toggle'].style.color=soundOn?'#59e2df':'#d4d8d3';ui['sound-toggle'].querySelector('span').textContent=soundOn?'ON':'SOUND';if(soundOn)audioBeep(440,.1,'sine',.04);});
  window.addEventListener('keydown',e=>{const k=e.key.toLowerCase();if([' ','arrowup','arrowdown','arrowleft','arrowright'].includes(k))e.preventDefault();keys.add(k);if(k==='r')reload();if(k==='escape'&&(gameState==='playing'||gameState==='paused'))pause();if(k==='enter'&&gameState==='menu')start();});window.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));window.addEventListener('blur',()=>{pointer.down=false;fireHeld=false;keys.clear();});
  canvas.addEventListener('pointermove',e=>{pointer.x=e.clientX;pointer.y=e.clientY;pointer.seen=true;ui.crosshair.style.left=pointer.x+'px';ui.crosshair.style.top=pointer.y+'px';});canvas.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse'){pointer.down=true;pointer.x=e.clientX;pointer.y=e.clientY;pointer.seen=true;canvas.setPointerCapture?.(e.pointerId);}});window.addEventListener('pointerup',()=>pointer.down=false);canvas.addEventListener('pointercancel',()=>pointer.down=false);
  const stick=ui['move-stick'];let stickRect=null;function moveStick(e){if(!moveTouch.active)return;stickRect??=stick.getBoundingClientRect();const dx=e.clientX-(stickRect.left+stickRect.width/2),dy=e.clientY-(stickRect.top+stickRect.height/2),max=27,l=Math.hypot(dx,dy)||1;moveTouch.x=clamp(dx/l*Math.min(l,max)/max,-1,1);moveTouch.y=clamp(dy/l*Math.min(l,max)/max,-1,1);stick.firstElementChild.style.transform=`translate(${moveTouch.x*13}px,${moveTouch.y*13}px)`;}
  stick.addEventListener('pointerdown',e=>{moveTouch.active=true;stickRect=stick.getBoundingClientRect();stick.setPointerCapture(e.pointerId);moveStick(e);});stick.addEventListener('pointermove',moveStick);stick.addEventListener('pointerup',()=>{moveTouch={x:0,y:0,active:false};stick.firstElementChild.style.transform='';});stick.addEventListener('pointercancel',()=>{moveTouch={x:0,y:0,active:false};stick.firstElementChild.style.transform='';});
  ui['mobile-fire'].addEventListener('pointerdown',e=>{e.preventDefault();fireHeld=true;pointer.seen=false;});window.addEventListener('pointerup',()=>fireHeld=false);ui['mobile-reload'].addEventListener('pointerdown',e=>{e.preventDefault();reload();});
  let oldKills=-1;setInterval(()=>{if(kills!==oldKills){oldKills=kills;ui.crosshair.classList.add('hit');setTimeout(()=>ui.crosshair.classList.remove('hit'),100);}},80);
})();

