/* Generated from index.html by scripts/extract-legacy.mjs. */
/* =====================================================================
   Bing Ground (v1)
   - 백엔드 없이 공개 MQTT(WSS) 브로커로 방 전체 상태 동기화
   - 룰렛: 방장만 편집·회전, 나머지는 실시간 관전
   - 게임 > 기억포커: 데블스플랜 기억포커 (방장이 진행, 전원 동시 참여, 라운드 수 1~10 설정)
   ===================================================================== */
(function(){
"use strict";
/* ---------------- 설정 ---------------- */
const BROKERS = [
  { key:'emqx',      name:'EMQX',      url:'wss://broker.emqx.io:8084/mqtt' },
  { key:'hivemq',    name:'HiveMQ',    url:'wss://broker.hivemq.com:8884/mqtt' },
  { key:'mosquitto', name:'Mosquitto', url:'wss://test.mosquitto.org:8081/mqtt' }
];
const CDNS = [
  'https://unpkg.com/mqtt@5.10.1/dist/mqtt.min.js',
  'https://cdn.jsdelivr.net/npm/mqtt@5.10.1/dist/mqtt.min.js',
  'https://cdn.skypack.dev/mqtt@5.10.1'
];
const TOPIC_PREFIX = 'bingground/v1/';
/* 20색 팔레트 — 인접 색이 서로 잘 구분되도록 배치 */
const PALETTE = [
  '#234FE3','#E04F26','#137A54','#D98200','#7B3FE4','#0E7490','#C92A42','#3B5BDB','#B45309','#0F766E',
  '#A21CAF','#1D4ED8','#BE185D','#4D7C0F','#6D28D9','#0369A1','#B91C1C','#15803D','#9333EA','#C2410C'
];
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_W = 100, MIN_W = 0.1, MAX_PEOPLE = 20;
const PRES_TTL = 13000;
const HOST_SILENT_HOP_MS = 14000;
const HOST_ALIVE_MS = 20000;
const MEMORIZE_MS = 10000;
const MEMORIZE_MS_OPTIONS = [5000, 10000, 15000, 20000, 30000];
const TOTAL_ROUNDS_OPTIONS = [1, 2, 3, 5];   // 빠른 선택 + 직접 입력(1~10)
const DEFAULT_TOTAL_ROUNDS = 3, MIN_TOTAL_ROUNDS = 1, MAX_TOTAL_ROUNDS = 10;
const SPIN_DUR_MIN = 8500, SPIN_DUR_MAX = 10000;   // 룰렛 회전 8.5~10초
const SPIN_TURNS_MIN = 8, SPIN_TURNS_MAX = 12;     // 총 8~12바퀴
const PICK_MS = 30000;                       // 2단계(카드 2장 고르기)는 항상 30초 고정
const DEFAULT_PICK_MS = PICK_MS;
const TELE_PICK_MS = 15000;                  // 취향 텔레파시 질문당 선택 시간 15초
const LABELS = 'ABCDEFGHIJKLMNOP'.split('');
const SUITS = ['s','h','d','c'];
const SUIT_CHAR = { s:'♠', h:'♥', d:'♦', c:'♣' };
const RANK_CHAR = { 2:'2',3:'3',4:'4',5:'5',6:'6',7:'7',8:'8',9:'9',10:'10',11:'J',12:'Q',13:'K',14:'A' };
const HAND_NAMES = ['하이카드','원페어','투페어','트리플','스트레이트','플러시','풀하우스','포카드','스트레이트 플러시'];

/* ---------------- 유틸 ---------------- */
const $ = (s,root)=> (root||document).querySelector(s);
const $$ = (s,root)=> Array.from((root||document).querySelectorAll(s));
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const mod=(a,n)=>((a%n)+n)%n;
function rnd(){
  const a=new Uint32Array(2); crypto.getRandomValues(a);
  return ((a[0]*0x200000) + (a[1]>>>11)) / 9007199254740992;
}
function rndint(n){ return Math.floor(rnd()*n); }
function esc(s){ return String(s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function uid(len){
  len=len||10;
  const a=new Uint8Array(len); crypto.getRandomValues(a);
  return Array.from(a, b=>'abcdefghijklmnopqrstuvwxyz0123456789'[b%36]).join('');
}
function roomCode(){
  const a=new Uint8Array(6); crypto.getRandomValues(a);
  return Array.from(a, b=>CODE_ALPHABET[b%CODE_ALPHABET.length]).join('');
}
function fnv(str){
  let h1=0x811c9dc5, h2=0x01000193;
  for(let i=0;i<str.length;i++){
    const c=str.charCodeAt(i);
    h1 ^= c; h1 = (h1*0x01000193)>>>0;
    h2 = ((h2 ^ (c*31)) * 0x85ebca6b)>>>0;
  }
  return (h1.toString(16).padStart(8,'0') + h2.toString(16).padStart(8,'0'));
}
function fmtW(w){ return (Math.round(w*10)/10).toString(); }
function timeAgo(ts){
  const s=Math.max(0,Math.round((Date.now()-ts)/1000));
  if(s<60) return '방금';
  if(s<3600) return Math.floor(s/60)+'분 전';
  return Math.floor(s/3600)+'시간 전';
}
function cardStr(c){ return RANK_CHAR[c.r]+SUITS[c.s]; }
function parseCardStr(str){
  const s=String(str||'');
  const suit=s.slice(-1);
  const rk=s.slice(0,-1);
  const r = rk==='A'?14 : rk==='K'?13 : rk==='Q'?12 : rk==='J'?11 : parseInt(rk,10);
  return { r:r||2, s:Math.max(0,SUITS.indexOf(suit)) };
}
function secs(ms){ return (Math.max(0,ms)/1000).toFixed(1)+'초'; }

/* ---------------- 진단 ---------------- */
const DEBUG = new URLSearchParams(location.search).has('debug');
const diagLines=[];
function diag(msg){
  const line=new Date().toISOString().slice(11,19)+' '+msg;
  diagLines.push(line);
  if(diagLines.length>240) diagLines.shift();
  if(DEBUG) renderDiag();
}
function renderDiag(){
  const el=$('#debug'); if(!el) return;
  el.classList.toggle('show', DEBUG);
  el.textContent = diagLines.join('\n');
}
window.addEventListener('error', e=>diag('JS ERROR: '+(e.message||e.error)+' @'+String(e.filename||'').split('/').pop()+':'+e.lineno));
window.addEventListener('unhandledrejection', e=>diag('PROMISE REJECT: '+((e.reason&&e.reason.message)||e.reason)));
const _cerr=console.error.bind(console);
console.error=function(){ diag('console.error: '+Array.from(arguments).join(' ')); _cerr.apply(null, arguments); };

/* ---------------- 세션 / 상태 ---------------- */
const params=new URLSearchParams(location.search);
let room=(params.get('room')||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,6);
let inRoom=false;                              // 실제로 방에 들어가 있나
let CID=sessionStorage.getItem('bg_cid');
if(!CID){ CID=uid(10); sessionStorage.setItem('bg_cid',CID); }
let MYNAME=(localStorage.getItem('bg_name')||'').slice(0,12);

const S = {
  room:'', hostId:'', hostKey:'', epoch:0, seq:0, updatedAt:0, br:'',
  players:[],        // 게임 참가자(방 입장 명단)
  spin:[],           // 룰렛 참가자 {id,name,color,weight}
  history:[],
  activeSpin:null,
  game:{ phase:'idle' },
  climb:null,
  viewPing:null
};
let hasHostRights=false;
let hostToken='';
let view='home';
let client=null, attemptToken=0, liveIdx=0, brokerTries=0, startIdx=0;
let joined=false, synced=false;
let sawOpenRoom=false;   // 이 방의 "살아있는" 상태를 한 번이라도 받았는지 (종료 안내 문구 구분용)
let peers={};
let remoteHostSeen=0, lastHostMsgAt=0;
let presTimer=null, tickTimer=null, stateIntTimer=null;
let hostGoneShown=false;
let noStateRetries=0, noStateTimer=null;
let hopCooldownUntil=0, brokerHops=0;
let lastViewPingTs=0;
let lastRenderHash='';

/* 게임 (방장 전용 내부 상태 — 16장 정답/제출 원본은 방장만 보관) */
let HG=null;
let TP=null;
let CL=null;
let clDiffSel = 5, clGenderSel = 'M', clGalFilter = 'ALL', clVidUrl = '', clVidKind = '', clVidThumb = '', clVidBusy = false;
const clVidBlobs = {}; // pid -> { vidId, url, mime }
const clVidRx = {};    // pid -> { vidId, total, mime, chunks:{} }
const CL_CHUNK_BYTES = 36000;
const CL_MAX_INLINE_BYTES = 2400 * 1024;
/* 로컬(참가자) 화면 상태 */
let myPick=[];
let myPickRound=-1;
let phaseKey='', phaseT0=0;
let myTelePick='', myTeleQ=-1;
let telePhaseKey='', telePhaseT0=0, tpSig='';
let lastWinnerSid='', lastModalSpin='';

/* ---------------- 소리 ---------------- */
let muted=localStorage.getItem('bg_muted')==='1';
let actx=null;
function ac(){
  if(!actx){ const A=window.AudioContext||window.webkitAudioContext; if(!A) return null; actx=new A(); }
  if(actx.state==='suspended') actx.resume();
  return actx;
}
function blip(freq,dur,type,vol){
  if(muted) return;
  const a=ac(); if(!a) return;
  const o=a.createOscillator(), g=a.createGain(), t=a.currentTime;
  o.type=type||'triangle'; o.frequency.value=freq;
  g.gain.setValueAtTime(0.0001,t);
  g.gain.exponentialRampToValueAtTime(vol||0.07,t+0.008);
  g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
  o.connect(g); g.connect(a.destination);
  o.start(t); o.stop(t+dur+0.02);
}
function tickSound(){ blip(1450+rnd()*480,0.04,'square',0.04); }
function winSound(){ if(muted) return; [523.25,659.25,783.99,1046.5].forEach((f,i)=>setTimeout(()=>blip(f,0.26,'triangle',0.09),i*110)); }
function phaseSound(){ if(muted) return; [680,900].forEach((f,i)=>setTimeout(()=>blip(f,0.12,'sine',0.07),i*90)); }
$('#soundBtn').textContent=muted?'🔇':'🔊';
$('#soundBtn').onclick=()=>{
  muted=!muted; localStorage.setItem('bg_muted',muted?'1':'0');
  $('#soundBtn').textContent=muted?'🔇':'🔊';
  if(!muted){ ac(); blip(880,0.08,'sine',0.06); }
  toast(muted?'소리를 껐어요':'소리를 켰어요');
};

/* ---------------- UI 헬퍼 ---------------- */
let toastT=null;
function toast(msg,ms){
  const t=$('#toast'); t.textContent=msg; t.classList.add('show');
  clearTimeout(toastT); toastT=setTimeout(()=>t.classList.remove('show'),ms||2400);
}
function setConn(kind,text){ const b=$('#connBadge'); if(!b) return; b.className='pill st-'+kind; $('#connTxt').textContent=text; }
function updatePeople(){
  const now=Date.now();
  const n=Object.keys(peers).filter(k=>now-peers[k].ts<PRES_TTL).length;
  $('#peopleTxt').textContent=Math.max(1,n);
  if(view==='home') renderHome();
}
function renderHome(){
  const on=!!inRoom && !!room;
  const joinV=$('#homeJoinView'), roomV=$('#homeInRoom');
  if(joinV) joinV.classList.toggle('hide', on);
  if(roomV) roomV.classList.toggle('hide', !on);
  const cb=$('#connBadge'); if(cb) cb.style.display = on ? '' : 'none';
  const xb=$('#closeRoomBtn'); if(xb) xb.classList.toggle('hide', !on);
  const la=$('#liveAdmin'); if(la) la.classList.toggle('hide', !on);
  if(on){
    $('#homeRoomCode').textContent=room;
    refreshShareUrl();
  }
  const now=Date.now();
  const online=Object.keys(peers).filter(k=>now-peers[k].ts<PRES_TTL).length;
  const live=Object.keys(peers).filter(k=>now-peers[k].ts<PRES_TTL).map(k=>{
    const pl=S.players.find(p=>p.id===k)||{};
    return { id:k, name:peers[k].name||pl.name||'참가자', color:pl.color||PALETTE[0], host:!!peers[k].host };
  });
  const n=on?Math.max(1,online):0;
  if($('#homePeopleTxt')) $('#homePeopleTxt').textContent=String(n);
  if($('#homeLiveCnt')) $('#homeLiveCnt').textContent=n+'명';
  const list=$('#homeLiveList');
  if(!list) return;
  if(!on){ list.innerHTML='<div class="pempty">방을 만들거나 입장하면 같은 방 사람들이 여기에 보여요.</div>'; return; }
  let people=live;
  if(!people.length){
    people=(S.players||[]).map(p=>({id:p.id,name:p.name,color:p.color,host:!!p.host}));
  }
  if(!people.length){ list.innerHTML='<div class="pempty">접속자를 확인하는 중…</div>'; return; }
  people=people.slice().sort((a,b)=>(b.host?1:0)-(a.host?1:0));
  list.innerHTML=people.map(p=>{
    const me=p.id===CID;
    return '<span class="hperson'+(me?' me':'')+'"><i style="background:'+esc(p.color||PALETTE[0])+'"></i>'+
      esc(String(p.name||'참가자').slice(0,12))+(p.host?'<span class="cr">👑</span>':'')+
      (me?'<span style="color:var(--dim2);font-size:10.5px;font-weight:700">나</span>':'')+'</span>';
  }).join('');
}
function applyRole(){
  document.body.classList.toggle('viewer-mode', !hasHostRights);
  const rb=$('#roleBadge');
  rb.className='pill role'+(hasHostRights?'':' player');
  rb.innerHTML = hasHostRights?'👑 방장':'🎮 참가자';
  $('#roleTag').className='roletag '+(hasHostRights?'host':'player');
  $('#roleTag').textContent = hasHostRights?'방장':'참가자';
  $('#playerNotice').classList.toggle('show', !hasHostRights);
  const gs=$('#gamesSub');
  if(gs) gs.textContent = hasHostRights
    ? '하고 싶은 게임을 먼저 골라 주세요 · 방장이 고르면 참가자 화면도 같이 넘어가요'
    : '참가자는 게임 목록만 볼 수 있어요 · 방장이 게임을 고르면 자동으로 이동해요';
  const memOpen=hasHostRights || (S.viewPing&&S.viewPing.v==='game') || (S.game&&S.game.phase&&S.game.phase!=='idle');
  const teleOpen=hasHostRights || (S.viewPing&&S.viewPing.v==='telepathy') || (S.tele&&S.tele.phase&&S.tele.phase!=='idle');
  if($('#openMemory')) $('#openMemory').classList.toggle('locked', !memOpen);
  if($('#openTelepathy')) $('#openTelepathy').classList.toggle('locked', !teleOpen);
}
function me(){ return S.players.find(p=>p.id===CID)||null; }
function playerById(id){ return S.players.find(p=>p.id===id)||null; }
function colorOf(id){
  const p=playerById(id)||S.spin.find(x=>x.id===id);
  return (p&&p.color)||PALETTE[0];
}
function nameOf(id){
  const p=playerById(id)||S.spin.find(x=>x.id===id);
  return (p&&p.name)||'참가자';
}

/* ---------------- 보기 전환 ---------------- */
const VIEWS=['home','roulette','games','game','telepathy','climbing'];
function canPlayerEnterGame(v){
  if(hasHostRights) return true;
  if(v==='game') return !!((S.viewPing&&S.viewPing.v==='game') || (S.game&&S.game.phase&&S.game.phase!=='idle'));
  if(v==='telepathy') return !!((S.viewPing&&S.viewPing.v==='telepathy') || (S.tele&&S.tele.phase&&S.tele.phase!=='idle'));
  return true;
}
function goView(v){
  if(v!=='home' && !inRoom){ toast('먼저 방에 입장해 주세요'); try{ $('#homeRoom').scrollIntoView({behavior:'smooth',block:'center'}); }catch(e){} return; }
  if(!canPlayerEnterGame(v)){ toast('방장이 게임을 고를 때까지 기다려 주세요'); return; }
  setView(v);
}
function setView(v, silent){
  if(VIEWS.indexOf(v)<0) v='home';
  view=v;
  VIEWS.forEach(k=>{ const el=$('#view-'+k); if(el) el.classList.toggle('on', k===view); });
  $$('#navTabs .navbtn').forEach(b=>{
    const t=b.dataset.view;
    b.classList.toggle('on', t===view || (t==='games'&&(view==='game'||view==='telepathy')));
  });
  if(view==='home') renderHome();
  if(view==='climbing') renderClimb();
  if(view==='roulette'){ requestAnimationFrame(()=>{ resizeWheel(); drawWheel(); }); }
  if(!silent){
    resizeWheel();
    if(hasHostRights && joined && room){
      S.viewPing={v:view, ts:Date.now()};
      pubState();
    }
  }
}
$$('#navTabs .navbtn').forEach(b=>{ b.onclick=()=>goView(b.dataset.view); });
if($('#brandHomeBtn')) $('#brandHomeBtn').onclick=()=>{ if(inRoom) goView('home'); };
$$('[data-goto]').forEach(b=>{ b.onclick=()=>goView(b.dataset.goto); });
if($('#openMemory')) $('#openMemory').onclick=()=>goView('game');
if($('#backToGames')) $('#backToGames').onclick=()=>goView('home');
if($('#openTelepathy')) $('#openTelepathy').onclick=()=>goView('telepathy');
if($('#tpBackToGames')) $('#tpBackToGames').onclick=()=>goView('home');
/* ---------------- MQTT ---------------- */
const TOPIC={
  get state(){ return TOPIC_PREFIX+room+'/state'; },
  get msg(){ return TOPIC_PREFIX+room+'/msg'; },
  get vidWild(){ return TOPIC_PREFIX+room+'/vid/#'; }
};
function brokerKey(){ return (BROKERS[liveIdx]&&BROKERS[liveIdx].key)||''; }
function idxFor(key){ const i=BROKERS.findIndex(b=>b.key===key); return i<0?-1:i; }
function loadScript(list,i){
  i=i||0;
  return new Promise((res,rej)=>{
    if(window.mqtt) return res();
    if(i>=list.length) return rej(new Error('mqtt 라이브러리를 불러오지 못했어요'));
    const s=document.createElement('script');
    s.src=list[i]; s.async=true;
    s.onload=()=>window.mqtt?res():loadScript(list,i+1).then(res,rej);
    s.onerror=()=>{ try{s.remove();}catch(e){} loadScript(list,i+1).then(res,rej); };
    document.head.appendChild(s);
  });
}
async function connect(){
  if(client) return;
  setConn('wait','연결 중…');
  try{
    if(!window.mqtt){ diag('mqtt.js 로딩…'); await loadScript(CDNS); diag('mqtt.js 로드 완료'); }
  }catch(e){
    diag('mqtt load FAIL '+e.message);
    setConn('off','연결 실패');
    toast('실시간 라이브러리를 못 불러왔어요. 새로고침 해주세요');
    return;
  }
  connectBroker(startIdx);
}
function nextIdxFrom(i){ return (i+1)%BROKERS.length; }

function connectBroker(idx){
  if(!window.mqtt) return;
  idx=((idx%BROKERS.length)+BROKERS.length)%BROKERS.length;
  const token=++attemptToken;
  const b=BROKERS[idx];
  setConn('wait','연결 중… '+b.name);
  diag('broker try '+b.name);
  let c=null;
  try{
    c=mqtt.connect(b.url,{
      clientId:'bg_'+CID+'_'+uid(4),
      keepalive:30, clean:true, reconnectPeriod:0, connectTimeout:9000, protocolVersion:4
    });
  }catch(e){
    diag('connect throw '+e.message);
    setTimeout(()=>{ if(token===attemptToken) connectBroker(nextIdxFrom(idx)); }, 400);
    return;
  }
  const to=setTimeout(()=>{
    if(token!==attemptToken) return;
    diag('timeout '+b.name);
    try{ c.end(true); }catch(e){}
    connectBroker(nextIdxFrom(idx));
  },10000);

  c.on('connect',()=>{
    if(token!==attemptToken){ try{ c.end(true); }catch(e){} return; }
    clearTimeout(to);
    client=c; liveIdx=idx; brokerTries=0;
    setConn('on','연결됨 · '+b.name);
    diag('CONNECTED '+b.name);
    try{ c.subscribe([TOPIC.state,TOPIC.msg,TOPIC.vidWild],{qos:1},(err)=>{
      if(err) diag('sub err '+err.message); else diag('subscribed');
      sendHello(); startTimers();
    }); }catch(e){ diag('sub throw '+e.message); }
    refreshShareUrl();
  });
  c.on('message',(topic,payload)=>{ try{ onMessage(topic,payload); }catch(e){ diag('msg err '+e.message); } });
  c.on('error',e=>{
    diag('client error '+b.name+' '+(e&&e.message));
    if(token!==attemptToken) return;
    if(client===c){ try{ c.end(true); }catch(err){} return; }
    clearTimeout(to); attemptToken++;
    try{ c.end(true); }catch(err){}
    setTimeout(()=>connectBroker(nextIdxFrom(idx)), 350);
  });
  c.on('close',()=>{
    if(token!==attemptToken) return;
    clearTimeout(to);
    if(client!==c){
      attemptToken++;
      setTimeout(()=>connectBroker(nextIdxFrom(idx)), 350);
      return;
    }
    diag('closed '+b.name);
    client=null; stopTimers();
    setConn('wait','재연결 중…');
    setTimeout(()=>{
      if(!client) connectBroker(brokerTries++>1?nextIdxFrom(liveIdx):liveIdx);
    }, 1200);
  });
}

function dropAndHop(targetIdx){
  attemptToken++;
  stopTimers();
  try{ if(client) client.end(true); }catch(e){}
  client=null;
  connectBroker(targetIdx);
}

function sendHello(){
  joined=true;
  if(room) rememberRoom(room);
  const nm=MYNAME||'참가자';
  publish(TOPIC.msg,{t:'hello',cid:CID,name:nm,host:hasHostRights,br:brokerKey()});
  publish(TOPIC.msg,{t:'join',cid:CID,name:nm,host:hasHostRights});
  publish(TOPIC.msg,{t:'pres',cid:CID,name:nm,host:hasHostRights});
  if(hasHostRights){
    setTimeout(()=>{ if(!joined) return; if(S.players.length||S.spin.length) pubState(); }, 300);
  } else {
    askSync();
    lastHostMsgAt=Date.now();
    if(!synced) setTimeout(onNoState, 6000);
  }
}
function askSync(){ publish(TOPIC.msg,{t:'sync',cid:CID,name:MYNAME||'',host:hasHostRights}); }

function onNoState(){
  if(synced || hasHostRights || !joined) return;
  clearTimeout(noStateTimer);
  noStateRetries++;
  diag('no state → try another broker ('+noStateRetries+')');
  dropAndHop(nextIdxFrom(liveIdx));
  noStateTimer=setTimeout(onNoState, 9000);
  if(noStateRetries>=3){ setConn('wait','방장 신호 대기…'); showNoHost(); }
}
function showNoHost(){
  const n=$('#hostGoneNotice');
  if(isRoomClosed(room)){
    n.innerHTML='🚫 <b>이미 종료된 방이에요</b> · 방장이 없애서 다시 열 수 없어요. 새 방을 만들거나 다른 코드로 입장해 주세요.';
    n.classList.add('show');
    return;
  }
  n.innerHTML='⚠️ 방장 신호가 없어요 · 방 코드를 확인해 주세요. 방장이 사라진 방이면 내가 이어받을 수 있어요. '+
              '<button class="btn" id="claimBtn" style="margin-top:8px;width:100%">이 코드로 내가 방장 시작</button>';
  n.classList.add('show');
  const b=$('#claimBtn'); if(b) b.onclick=claimHost;
}
function claimHost(){
  if(isRoomClosed(room)){ toast('이미 종료된 방이에요 · 이어받을 수 없어요'); showNoHost(); return; }
  hasHostRights=true;
  hostToken=newHostToken(room);
  S.hostId=CID; S.hostKey=fnv(hostToken+'|'+room); S.epoch=Date.now();
  S.seq=Math.max(1,S.seq); S.activeSpin=null;
  if(!S.players.length) S.players=[{id:CID,name:(MYNAME||'방장'),color:PALETTE[0],host:true}];
  if(!S.spin.length) S.spin=[{id:CID,name:(MYNAME||'방장'),color:PALETTE[0],weight:1}];
  applyRole(); renderAll(); pubState();
  $('#hostGoneNotice').classList.remove('show');
  toast('이 방의 방장이 되었어요');
}

function startTimers(){
  stopTimers();
  presTimer=setInterval(()=>{
    publish(TOPIC.msg,{t:'pres',cid:CID,name:MYNAME||'참가자',host:hasHostRights});
    updatePeople();
    checkHostAlive();
  },5000);
  stateIntTimer=setInterval(()=>{ if(hasHostRights && joined) pubState(); }, 8000);
  tickTimer=setInterval(()=>{ updatePeople(); checkHostAlive(); hostWatchdog(); },2500);
  updatePeople();
}
function stopTimers(){
  clearInterval(presTimer); clearInterval(tickTimer); clearInterval(stateIntTimer);
  presTimer=tickTimer=stateIntTimer=null;
}
function checkHostAlive(){
  updatePeople();
  if(!S.hostId||hasHostRights) return;
  const now=Date.now();
  const alive=remoteHostSeen && (now-remoteHostSeen<HOST_ALIVE_MS);
  if(!alive && synced && !hostGoneShown){ hostGoneShown=true; $('#hostGoneNotice').classList.add('show'); }
  if(alive && hostGoneShown){ hostGoneShown=false; $('#hostGoneNotice').classList.remove('show'); }
}
function hostWatchdog(){
  if(hasHostRights||!joined||!client||spinning) return;
  if(!synced || !lastHostMsgAt) return;
  if(Date.now()-lastHostMsgAt < HOST_SILENT_HOP_MS) return;
  if(Date.now() < hopCooldownUntil) return;
  brokerHops++;
  const backoff=Math.min(120000, 15000*Math.pow(2,Math.min(brokerHops-1,3)));
  hopCooldownUntil=Date.now()+backoff;
  const target=nextIdxFrom(liveIdx);
  diag('host silent '+Math.round((Date.now()-lastHostMsgAt)/1000)+'s → hop to '+BROKERS[target].name);
  dropAndHop(target);
}

function publish(topic,obj,opts){
  if(!client||!client.connected){ diag('publish skipped (offline) '+(obj&&obj.t)); return false; }
  try{
    client.publish(topic,JSON.stringify(obj),Object.assign({qos:0,retain:false},opts||{}));
    return true;
  }catch(e){ diag('publish err '+e.message); return false; }
}

function pubState(silent){
  if(!joined||!hasHostRights) return;
  S.room=room;
  S.seq=(S.seq||0)+1;
  S.updatedAt=Date.now();
  S.hostId=CID;
  S.hostKey=fnv(hostToken+'|'+room);
  S.br=brokerKey();
  S.game=gamePublic();
  S.tele=telePublic();
  S.climb=climbPublic();
  if(S.activeSpin && spinState && spinState.sid===S.activeSpin.sid){
    S.activeSpin.elapsedMs=clamp(Date.now()-spinState.t0,0,spinState.dur);
  }
  if(S.activeSpin && !spinState) S.activeSpin=null;
  const payload={t:'state',from:CID,br:S.br,s:S};
  publish(TOPIC.state,payload,{retain:true});
  publish(TOPIC.msg,payload);
  if(silent) return;
  applyGameTiming(S.game);
  renderAll();
}

function onMessage(topic,payload){
  let m; try{ m=JSON.parse(payload.toString()); }catch(e){ return; }
  if(!m||!m.t) return;

  /* 방 없애기 신호 — 현재 방장과 일치하는 명시적 종료만 허용 */
  if(m.t==='roomClosed'){
    if(!isAuthorizedClose(m.hostId,m.hostKey)){ diag('room close ignored: host mismatch'); return; }
    onRoomClosed(m.room, m.by, m.closedAt); return;
  }
  if(m.t==='state' && m.s && m.s.closed===true){
    if(!isAuthorizedClose(m.s.hostId,m.s.hostKey)){ diag('closed state ignored: host mismatch'); return; }
    onRoomClosed(m.s.room, m.s.by, m.s.closedAt); return;
  }

  if(m.t==='state'&&m.s){ applyRemoteState(m.s,m.from); return; }

  if(m.t==='pres'||m.t==='hello'||m.t==='join'||m.t==='sync'){
    let isNew=false;
    if(m.cid){
      isNew=!peers[m.cid];
      peers[m.cid]={ts:Date.now(),name:m.name,host:!!m.host};
      if(m.host&&m.cid!==CID) remoteHostSeen=Date.now();
    }
    if(hasHostRights && m.cid && m.cid!==CID){
      if(m.name) hostEnsurePlayer(m.cid,m.name,true);
      if(m.t==='join'||m.t==='hello'||m.t==='sync'||isNew){
        setTimeout(()=>{ if(hasHostRights) pubState(); }, 140);
      }
    }
    if(m.t==='sync' && hasHostRights) setTimeout(()=>{ if(hasHostRights) pubState(); }, 160);
    updatePeople();
    return;
  }
  if(m.t==='bye'){
    if(m.cid){ delete peers[m.cid]; updatePeople(); if(hasHostRights) pubState(); }
    return;
  }
  if(m.t==='spin'){
    if(!m.sid) return;
    if(spinning && spinState && spinState.sid===m.sid) return;
    if(m.sid===lastWinnerSid && !spinning) return;
    if(S.hostId && m.hostId && m.hostId!==S.hostId){
      const hostAlive=remoteHostSeen && (Date.now()-remoteHostSeen<HOST_ALIVE_MS);
      if(hostAlive){ diag('spin ignored: host mismatch'); return; }
    }
    if(S.hostKey && m.hostKey && m.hostKey!==S.hostKey){
      const hostAlive=remoteHostSeen && (Date.now()-remoteHostSeen<HOST_ALIVE_MS);
      if(hostAlive){ diag('spin ignored: key mismatch'); return; }
    }
    lastHostMsgAt=Date.now(); remoteHostSeen=Date.now(); brokerHops=0; hopCooldownUntil=0;
    diag('remote spin → '+((m.winner&&m.winner.name)||'?')+' elapsed='+Math.round(Number(m.elapsedMs)||0));
    startSpin(m);
    return;
  }
  if(m.t==='sub'){
    if(!hasHostRights) return;
    hostOnSubmit(m);
    return;
  }
  if(m.t==='telePick'){
    if(!hasHostRights) return;
    teleHostOnPick(m);
    return;
  }
  if(m.t==='vidChunk'){
    clOnVidChunk(m);
    return;
  }
  if(m.t==='climbSub' || m.t==='climbRename'){
    if(!hasHostRights) return;
    climbHostOnMsg(m);
    return;
  }
}

function parsePlayers(list){
  return (list||[]).map(p=>({
    id:String(p.id||uid(6)),
    name:String(p.name||'참가자').slice(0,12),
    color:p.color||PALETTE[0],
    host:!!p.host
  })).slice(0,MAX_PEOPLE);
}
function parseSpin(list){
  return (list||[]).map(p=>({
    id:String(p.id||uid(6)),
    name:String(p.name||'참가자').slice(0,16),
    weight:clamp(parseFloat(p.weight)||1,MIN_W,MAX_W),
    color:p.color||PALETTE[0]
  })).slice(0,MAX_PEOPLE);
}
function applyRemoteState(rs,from){
  if(!rs||rs.room!==room) return;
  if(!rs.hostId) return;
  const rxAt=Date.now();
  if(hasHostRights){
    if(rs.hostId!==CID) return;
    if(rs.hostKey && S.hostKey && rs.hostKey!==S.hostKey) return;
    // 내가 방장: 내용은 내 로컬이 진실, seq만 맞춰 올린다 (새로고침 후 재발행이 무시되지 않게)
    S.seq=Math.max(S.seq||0, rs.seq||0);
    if(rs.epoch) S.epoch=Math.max(S.epoch||0,rs.epoch);
    if((!S.players.length||!S.spin.length) && Array.isArray(rs.players) && rs.players.length){
      if(!S.players.length) S.players=parsePlayers(rs.players);
      if(!S.spin.length) S.spin=parseSpin(rs.spin);
    }
    return;
  } else if(S.hostId && rs.hostId!==S.hostId){
    const hostAlive = remoteHostSeen && (rxAt-remoteHostSeen < HOST_ALIVE_MS);
    if(hostAlive){ diag('state ignored: host mismatch'); return; }
  } else if(!hasHostRights && S.hostKey && rs.hostKey && rs.hostKey!==S.hostKey){
    const hostAlive = remoteHostSeen && (rxAt-remoteHostSeen < HOST_ALIVE_MS);
    if(hostAlive){ diag('state ignored: host key mismatch'); return; }
  }
  const epochNewer = (rs.epoch||0) > (S.epoch||0);
  const newer = epochNewer || rs.seq>S.seq || (rs.seq===S.seq&&(rs.updatedAt||0)>(S.updatedAt||0));
  if(!newer&&S.updatedAt&&!hasHostRights) return;
  if(rs.updatedAt && rxAt-rs.updatedAt>1000*60*60*12 && !synced){ diag('stale retained state ignored'); return; }

  S.hostId=rs.hostId;
  S.hostKey=rs.hostKey||'';
  if(rs.epoch) S.epoch=rs.epoch;
  if(rs.br) S.br=rs.br;
  S.players=parsePlayers(rs.players);
  S.spin=parseSpin(rs.spin);
  S.history=Array.isArray(rs.history)?rs.history.slice(0,20):[];
  S.game=(rs.game&&rs.game.phase)?rs.game:{phase:'idle'};
  S.tele=(rs.tele&&rs.tele.phase)?rs.tele:{phase:'idle'};
  S.climb=(rs.climb&&rs.climb.teams)?rs.climb:null;
  S.viewPing=rs.viewPing||null;
  S.seq=rs.seq||0; S.updatedAt=rs.updatedAt||0;

  if(rs.hostId!==CID){
    remoteHostSeen=rxAt; lastHostMsgAt=rxAt; brokerHops=0; hopCooldownUntil=0;
  }
  if(!synced && rs.hostId!==CID) diag('state received from host');
  synced=true; sawOpenRoom=true;
  noStateRetries=0;
  clearTimeout(noStateTimer);
  hideHostGone();

  applyGameTiming(S.game);
  applyTeleTiming(S.tele);
  if(S.viewPing && S.viewPing.ts && S.viewPing.ts!==lastViewPingTs){
    lastViewPingTs=S.viewPing.ts;
    if(S.viewPing.v && !isExitModalOpen()) setView(S.viewPing.v, true);
  }
  const h=contentHash();
  if(h!==lastRenderHash){ lastRenderHash=h; renderAll(); }
  else { renderGame(); renderTele(); renderClimb(); }
  if(!hasHostRights) resumeSpinFromState(rs.activeSpin, rxAt);
}
function hideHostGone(){
  const n=$('#hostGoneNotice'); if(!n) return;
  n.innerHTML='⚠️ 방장 연결이 끊겼어요 · 마지막 화면을 보여주는 중';
  n.classList.remove('show');
  hostGoneShown=false;
}
function contentHash(){
  return S.players.map(p=>p.id+p.name+p.color).join('|')+'#'+
         S.spin.map(p=>p.id+p.name+p.weight+p.color).join('|')+'#'+
         S.history.map(x=>x.sid||x.name+x.ts).join('|')+'#'+
         JSON.stringify(S.game||{}).length+'#'+((S.game&&S.game.phaseId)||'')+'#'+((S.game&&S.game.phase)||'')+'#'+
         JSON.stringify(S.tele||{}).length+'#'+((S.tele&&S.tele.phaseId)||'')+'#'+((S.tele&&S.tele.phase)||'')+'#'+
         JSON.stringify(S.climb||{}).length+'#'+((S.climb&&S.climb.rev)||0);
}

/* ---------------- 방 / 링크 ---------------- */
function inviteURL(){
  const u=new URL(location.href);
  u.search=''; u.hash='';
  u.searchParams.set('room',room);
  const k=brokerKey();
  if(k) u.searchParams.set('b',k);
  return u.toString();
}
function refreshShareUrl(){
  if(!inRoom || !room) return;
  const url=inviteURL();
  ['#shareUrl','#homeShareUrl'].forEach(sel=>{ const el=$(sel); if(el) el.value=url; });
}
async function copyInvite(){
  if(!inRoom || !room){ toast('먼저 방에 입장해 주세요'); return; }
  const url=inviteURL();
  try{
    await navigator.clipboard.writeText(url);
    toast('초대 링크 복사 완료 · '+room);
  }catch(e){
    const t=document.createElement('textarea');
    t.value=url; t.style.position='fixed'; t.style.opacity='0';
    document.body.appendChild(t); t.select();
    let ok=false;
    try{ ok=document.execCommand('copy'); }catch(err){}
    t.remove();
    toast(ok?('초대 링크 복사 완료 · '+room):'주소창의 링크를 복사해 주세요');
  }
}
$('#copyBtn').onclick=copyInvite;
$('#shareCopy').onclick=copyInvite;
if($('#homeCopy')) $('#homeCopy').onclick=copyInvite;
function isExitModalOpen(){
  return !!($('#leaveRoomModal')?.classList.contains('show') || $('#closeRoomModal')?.classList.contains('show'));
}
function isAuthorizedClose(hostId,hostKey){
  if(S.hostId && String(hostId||'')!==String(S.hostId)) return false;
  if(S.hostKey && String(hostKey||'')!==String(S.hostKey)) return false;
  return true;
}
function leaveRoom(){
  if(!inRoom && !joined){ location.href=location.pathname; return; }
  const m=$('#leaveRoomModal');
  if(!m){ confirmLeaveRoom(); return; }
  const title=$('#leaveRoomTitle'), msg=$('#leaveRoomMsg'), yes=$('#leaveRoomYes');
  if(hasHostRights){
    if(title) title.textContent='방에서 나갈까요?';
    if(msg) msg.textContent='방은 없어지지 않으며 같은 링크로 다시 들어올 수 있어요. 참가자 화면은 돌아올 때까지 마지막 상태에서 기다립니다.';
    if(yes) yes.textContent='방 나가기';
  } else {
    if(title) title.textContent='방에서 나갈까요?';
    if(msg) msg.textContent='현재 방에서 나가고 홈으로 돌아갈까요?';
    if(yes) yes.textContent='방 나가기';
  }
  m.classList.add('show');
}
function closeLeaveRoomModal(){ const m=$('#leaveRoomModal'); if(m) m.classList.remove('show'); }
function confirmLeaveRoom(){
  closeLeaveRoomModal();
  if(!inRoom && !joined){ location.href=location.pathname; return; }
  try{ publish(TOPIC.msg,{t:'bye',cid:CID}); }catch(e){}
  try{ if(client) client.end(true); }catch(e){}
  client=null; stopTimers();
  joined=false; synced=false; inRoom=false;
  room=''; S.room=''; S.hostId=''; S.players=[]; S.spin=[]; S.history=[];
  S.game={phase:'idle'}; S.tele={phase:'idle'}; S.viewPing=null;
  hasHostRights=false; hostToken=''; peers={}; HG=null; TP=null; myPick=[]; myTelePick=''; myTeleQ=-1;
  lastRenderHash=''; boardSig=''; actsSig=''; tpSig=''; sawOpenRoom=false;
  try{ history.replaceState(null,'',location.pathname); }catch(e){}
  $('#roomCodeTxt').textContent='------';
  ['#shareUrl','#homeShareUrl'].forEach(sel=>{ const el=$(sel); if(el) el.value=''; });
  setConn('off','연결 끊김');
  applyRole(); renderAll(); setView('home',true);
  toast('방에서 나왔어요');
}
$('#leaveBtn').onclick=leaveRoom;
if($('#homeLeave')) $('#homeLeave').onclick=leaveRoom;
if($('#leaveRoomNo')) $('#leaveRoomNo').onclick=closeLeaveRoomModal;
if($('#leaveRoomYes')) $('#leaveRoomYes').onclick=confirmLeaveRoom;
if($('#leaveRoomModal')) $('#leaveRoomModal').addEventListener('click',e=>{ if(e.target.id==='leaveRoomModal') closeLeaveRoomModal(); });
$('#closeRoomBtn').onclick=openCloseRoomModal;
['#homeCloseRoom','#homeCloseRoom2'].forEach(sel=>{ const b=$(sel); if(b) b.onclick=openCloseRoomModal; });
$('#closeRoomNo').onclick=closeCloseRoomModal;
$('#closeRoomYes').onclick=closeRoomNow;
$('#closeRoomModal').addEventListener('click',e=>{ if(e.target.id==='closeRoomModal') closeCloseRoomModal(); });

function hostTokenFor(code){ try{ return sessionStorage.getItem('bg_host_'+code)||''; }catch(e){ return ''; } }
function newHostToken(code){
  const t=uid(24);
  try{ sessionStorage.setItem('bg_host_'+code,t); }catch(e){}
  return t;
}

/* 방장: 명단/룰렛 참가자 보장 */
function hostEnsurePlayer(pid,name,fromJoin){
  if(!hasHostRights) return false;
  let changed=false;
  const nm=String(name||'참가자').trim().slice(0,12)||'참가자';
  let p=S.players.find(x=>x.id===pid);
  if(!p){
    if(S.players.length>=MAX_PEOPLE) return false;
    let unique=nm, i=2;
    while(S.players.some(x=>x.name===unique)){ unique=(nm+' '+i).slice(0,12); i++; }
    p={id:pid,name:unique,color:PALETTE[S.players.length%PALETTE.length],host:false};
    S.players.push(p);
    changed=true;
  } else if(p.name!==nm && fromJoin){
    // 이름 변경 허용 (중복 방지)
    let unique=nm, i=2;
    while(S.players.some(x=>x!==p&&x.name===unique)){ unique=(nm+' '+i).slice(0,12); i++; }
    if(p.name!==unique){ p.name=unique; changed=true; }
  }
  if(!S.spin.some(x=>x.id===pid)){
    if(S.spin.length<MAX_PEOPLE){
      S.spin.push({id:pid,name:p.name,color:p.color,weight:1});
      changed=true;
    }
  } else {
    const sp=S.spin.find(x=>x.id===pid);
    if(sp.name!==p.name){ sp.name=p.name; changed=true; }
  }
  if(changed) saveHostState();
  return changed;
}

/* ---------------- 방 입장 ---------------- */
function enterRoom(code, asHost){
  room=code; S.room=code; inRoom=true;
  hideClosedNote();
  if(asHost) clearClosedMark(code);
  $('#roomCodeTxt').textContent=code;
  $('#joinCode').value=code;
  try{
    const keep=new URLSearchParams(location.search);
    keep.set('room',code);
    const k=keep.get('b');
    history.replaceState(null,'','?room='+code+(k?('&b='+k):''));
  }catch(e){}
  const saved=hostTokenFor(code);
  if(asHost || saved){
    hasHostRights=true;
    hostToken = saved || newHostToken(code);
    S.hostId=CID;
    S.hostKey=fnv(hostToken+'|'+code);
    S.epoch=Date.now();
    S.room=code;
    if(asHost){
      const nm=(MYNAME||'방장').slice(0,12);
      S.players=[{id:CID,name:nm,color:PALETTE[0],host:true}];
      S.spin=[{id:CID,name:nm,color:PALETTE[0],weight:1}];
      S.game={phase:'idle'};
      S.seq=1; S.updatedAt=Date.now();
      restoreHostState();
    } else {
      restoreHostState();
      if(!S.players.length) S.players=[{id:CID,name:(MYNAME||'방장'),color:PALETTE[0],host:true}];
      if(!S.spin.length) S.spin=[{id:CID,name:(MYNAME||'방장'),color:PALETTE[0],weight:1}];
      if(!S.game || !S.game.phase) S.game={phase:'idle'};
    }
  } else {
    hasHostRights=false; hostToken='';
  }
  applyRole();
  renderAll();
  connect();
  renderHome();
  if((HG && HG.phase && HG.phase!=='idle') || (S.game && S.game.phase && S.game.phase!=='idle')) setView('game',true);
}

const joinCode=$('#joinCode');
joinCode.addEventListener('input',()=>{
  joinCode.value=joinCode.value.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,6);
});
joinCode.addEventListener('keydown',e=>{ if(e.key==='Enter') $('#joinBtn').click(); });
$('#joinBtn').onclick=()=>{
  const nm=($('#nickIn').value||'').trim();
  if(nm.length<1) return lobbyErr('닉네임을 입력해 주세요');
  const c=joinCode.value.trim().toUpperCase();
  if(c.length!==6) return lobbyErr('6자리 방 코드를 입력해 주세요');
  if(isRoomClosed(c)){
    lobbyErr('');
    showClosedNote(c,'이미 종료된 방이에요');
    toast('이미 종료된 방이에요 · 새 방을 만들어 주세요',3600);
    return;
  }
  lobbyErr('');
  MYNAME=nm.slice(0,12); try{ localStorage.setItem('bg_name',MYNAME); }catch(e){}
  enterRoom(c,false);
  setView('home', true);
  toast('방 '+c+'에 들어왔어요');
};
$('#createBtn').onclick=()=>{
  const nm=($('#nickIn').value||'').trim();
  if(nm.length<1) return lobbyErr('닉네임을 입력해 주세요');
  const pass=($('#hostPassIn')&&$('#hostPassIn').value||'').trim();
  if(pass!=='being') return lobbyErr('방 개설 코드가 올바르지 않아요');
  lobbyErr('');
  if($('#hostPassIn')) $('#hostPassIn').value='';
  MYNAME=nm.slice(0,12); try{ localStorage.setItem('bg_name',MYNAME); }catch(e){}
  const c=roomCode();
  enterRoom(c,true);
  setView('home', true);
  toast('방을 만들었어요 · 초대 링크를 복사해 주세요');
  setTimeout(copyInvite,500);
};
function lobbyErr(m){ $('#lobbyErr').textContent=m; }

function showRecent(){
  try{
    const list=JSON.parse(localStorage.getItem('bg_rooms')||'[]').filter(x=>x&&x.code);
    const wrap=$('#recentWrap');
    wrap.innerHTML=list.slice(0,4).map(r=>'<button class="hchip" data-code="'+esc(r.code)+'"><i style="background:#7c6cff"></i>'+esc(r.code)+'</button>').join('');
    wrap.querySelectorAll('[data-code]').forEach(b=>b.onclick=()=>{ joinCode.value=b.dataset.code; });
  }catch(e){}
}
function rememberRoom(code){
  try{
    const list=JSON.parse(localStorage.getItem('bg_rooms')||'[]').filter(x=>x&&x.code&&x.code!==code);
    list.unshift({code,ts:Date.now()});
    localStorage.setItem('bg_rooms',JSON.stringify(list.slice(0,6)));
  }catch(e){}
}

/* =====================================================================
   방 없애기 (방장) — 종료 알림 + retained state 덮어쓰기 + 로컬 정리
   ===================================================================== */
const CLOSED_STORE='bg_closed';
const CLOSED_TTL=1000*60*60*24*7;   // 7일 지난 기록은 새 방 코드 재사용을 위해 버린다
function closedMap(){
  try{ const m=JSON.parse(localStorage.getItem(CLOSED_STORE)||'{}'); return (m&&typeof m==='object')?m:{}; }catch(e){ return {}; }
}
function isRoomClosed(code){
  code=String(code||'').toUpperCase(); if(!code) return false;
  const ts=Number(closedMap()[code]||0);
  return ts>0 && Date.now()-ts<CLOSED_TTL;
}
function markRoomClosed(code,when){
  code=String(code||'').toUpperCase(); if(!code) return;
  try{
    const m=closedMap();
    Object.keys(m).forEach(k=>{ if(!(Date.now()-Number(m[k]||0)<CLOSED_TTL)) delete m[k]; });
    m[code]=Number(when)||Date.now();
    localStorage.setItem(CLOSED_STORE,JSON.stringify(m));
  }catch(e){}
}
function clearClosedMark(code){
  code=String(code||'').toUpperCase(); if(!code) return;
  try{ const m=closedMap(); if(m[code]){ delete m[code]; localStorage.setItem(CLOSED_STORE,JSON.stringify(m)); } }catch(e){}
}
function forgetRoom(code){
  code=String(code||'').toUpperCase(); if(!code) return;
  try{ sessionStorage.removeItem('bg_host_'+code); }catch(e){}
  try{ localStorage.removeItem('bg_host_'+code); }catch(e){}
  try{ localStorage.removeItem('bg_hg_'+code); }catch(e){}
  try{
    const list=JSON.parse(localStorage.getItem('bg_rooms')||'[]').filter(x=>x&&x.code&&x.code!==code);
    localStorage.setItem('bg_rooms',JSON.stringify(list));
  }catch(e){}
}
function showClosedNote(code,title,sub){
  const el=$('#closedNote'); if(!el) return;
  el.innerHTML='<b>'+esc(title||'이미 종료된 방이에요')+'</b>'+
    '<span><span class="code">'+esc(code)+'</span> '+(sub||'방은 방장이 없애서 다시 들어갈 수 없어요.')+'</span>'+
    '<span>아래에서 <b style="color:#dfe4f6">새 방 만들기</b>를 누르거나 다른 방 코드로 입장해 주세요.</span>';
  el.classList.remove('hide');
}
function hideClosedNote(){
  const el=$('#closedNote'); if(!el) return;
  el.classList.add('hide'); el.innerHTML='';
}
function openCloseRoomModal(){
  if(!hasHostRights || !inRoom || !room){ toast('방장만 방을 없앨 수 있어요'); return; }
  const m=$('#closeRoomModal'); if(!m) return;
  const t=$('#closeRoomMsg');
  if(t) t.innerHTML='<span class="code">'+esc(room)+'</span> 방이 사라져요. 접속한 모든 참가자도 나가게 됩니다. 되돌릴 수 없어요.';
  m.classList.add('show');
}
function closeCloseRoomModal(){ const m=$('#closeRoomModal'); if(m) m.classList.remove('show'); }

/* 화면·기억을 방 없는 초기 상태로 되돌린다 (연결은 호출한 쪽에서 정리) */
function resetRoomUI(){
  stopTimers(); clearTimeout(noStateTimer);
  client=null;
  joined=false; synced=false; inRoom=false;
  room=''; S.room=''; S.hostId=''; S.hostKey=''; S.epoch=0; S.seq=0; S.updatedAt=0; S.br='';
  S.players=[]; S.spin=[]; S.history=[]; S.activeSpin=null; S.game={phase:'idle'}; S.tele={phase:'idle'}; S.viewPing=null;
  hasHostRights=false; hostToken=''; peers={}; HG=null; TP=null;
  myPick=[]; myPickRound=-1; phaseKey=''; phaseT0=0; sawOpenRoom=false;
  myTelePick=''; myTeleQ=-1; telePhaseKey=''; telePhaseT0=0;
  lastWinnerSid=''; lastModalSpin=''; lastRenderHash=''; boardSig=''; actsSig=''; tpSig=''; hostGoneShown=false;
  try{ history.replaceState(null,'',location.pathname); }catch(e){}
  $('#roomCodeTxt').textContent='------';
  const jc=$('#joinCode'); if(jc) jc.value='';
  ['#shareUrl','#homeShareUrl'].forEach(sel=>{ const el=$(sel); if(el) el.value=''; });
  hideHostGone();
  setConn('off','연결 끊김');
  applyRole(); renderAll(); setView('home',true); showRecent();
}
/* 폴백 브로커에도 retained 종료 상태를 남겨, 늦게 들어오는 사람이나 다른 브로커에 붙은 참가자가 옛 방을 보지 않게 */
function broadcastClosed(code,stateMsg){
  if(!window.mqtt) return;
  const topic=TOPIC_PREFIX+code+'/state';
  const skipLive=!!(client&&client.connected);   // 방장 연결이 살아있으면 현재 브로커는 직접 발행으로 충분
  BROKERS.forEach((b,i)=>{
    if(skipLive && i===liveIdx) return;
    let tmp=null, done=false;
    const finish=()=>{ if(done) return; done=true; try{ if(tmp) tmp.end(true); }catch(e){} };
    try{
      tmp=mqtt.connect(b.url,{clientId:'bg_'+CID+'_c'+uid(4), keepalive:20, clean:true, reconnectPeriod:0, connectTimeout:9000, protocolVersion:4});
    }catch(e){ return; }
    tmp.on('connect',()=>{
      try{ tmp.publish(topic,JSON.stringify(stateMsg),{qos:1,retain:true},()=>setTimeout(finish,250)); }
      catch(e){ finish(); }
    });
    tmp.on('error',finish);
    tmp.on('close',finish);
    setTimeout(finish,15000);
  });
}
function closeRoomNow(){
  if(!hasHostRights || !inRoom || !room){ closeCloseRoomModal(); toast('방장만 방을 없앨 수 있어요'); return; }
  const code=room, closedAt=Date.now(), by=(MYNAME||'방장');
  const hk=S.hostKey||fnv(hostToken+'|'+code);
  const closedS={ room:code, closed:true, closedAt, by, hostId:CID, hostKey:hk,
    epoch:S.epoch||closedAt, seq:(S.seq||1)+1, updatedAt:closedAt, br:brokerKey(),
    players:[], spin:[], history:[], activeSpin:null, game:{phase:'idle'}, viewPing:null };
  const stateMsg={t:'state', from:CID, br:brokerKey(), s:closedS};
  const closeMsg={t:'roomClosed', cid:CID, room:code, hostId:CID, hostKey:hk, closedAt, by};
  const c=client;
  stopTimers(); clearTimeout(noStateTimer); attemptToken++;   // 재연결 시도 취소
  diag('close room '+code);
  publish(TOPIC.msg, closeMsg, {qos:1});
  publish(TOPIC.state, stateMsg, {qos:1, retain:true});
  publish(TOPIC.msg, stateMsg, {qos:0});
  broadcastClosed(code, stateMsg);
  closeCloseRoomModal();
  markRoomClosed(code,closedAt);
  forgetRoom(code);
  resetRoomUI();
  toast('방 '+code+'을 없앴어요 · 참가자들도 나가게 됩니다',4200);
  setTimeout(()=>{ try{ if(c) c.end(true); }catch(e){} },1500);   // QoS1 전송 마무리 후 종료
}
/* 참가자 · 늦은 입장객: 방이 없어졌다는 신호를 받았을 때 */
function onRoomClosed(code,by,closedAt){
  code=String(code||room||'').toUpperCase();
  if(!code) return;
  if(code!==room) return;
  const wasLive=!!(inRoom && (sawOpenRoom||synced));
  const c=client;
  attemptToken++; stopTimers(); clearTimeout(noStateTimer);
  try{ publish(TOPIC.msg,{t:'bye',cid:CID}); }catch(e){}
  markRoomClosed(code,closedAt);
  forgetRoom(code);
  client=null;
  setTimeout(()=>{ try{ if(c) c.end(true); }catch(e){} },350);
  const shownCode=code;
  resetRoomUI();
  if(wasLive){
    toast('방장이 방을 없앴어요 · 홈으로 돌아왔어요',4200);
    showClosedNote(shownCode,'방장이 방을 없앴어요','방은 방장이 없애서 모두 나갔어요.');
  } else {
    toast('이미 종료된 방이에요 · 새 방을 만들어 주세요',4200);
    showClosedNote(shownCode,'이미 종료된 방이에요');
  }
}
/* =====================================================================
   룰렛
   ===================================================================== */
function totalW(){ return S.spin.reduce((a,p)=>a+Math.max(0,p.weight||0),0); }
function segs(){
  const t=totalW()||1; let acc=0;
  return S.spin.map((p,i)=>{
    const len=Math.max(0,p.weight||0)/t*Math.PI*2;
    const s={ i, id:p.id, name:p.name, color:p.color, weight:p.weight, start:acc, len };
    acc+=len; return s;
  });
}
function probOf(p){ const t=totalW(); return t>0?(Math.max(0,p.weight||0)/t*100):0; }

const plist=$('#plist');
function renderPanel(){
  const total=totalW(), editable=hasHostRights;
  $('#pcnt').textContent=S.spin.length+'명';
  if(!S.spin.length){
    plist.innerHTML='<div class="pempty">'+(editable
      ? '위 칸에 <b style="color:#c9d1ea">이름 : 비율</b> 을 한 줄에 하나씩 적고 <b style="color:#c9d1ea">적용</b>을 눌러 주세요.'
      : '방장이 참가자를 준비하고 있어요…')+'</div>';
  } else {
    const frag=document.createDocumentFragment();
    S.spin.forEach(p=>{
      const prob=total>0?(Math.max(0,p.weight)/total*100):0;
      const row=document.createElement('div');
      row.className='prow';
      row.innerHTML=
        '<div class="r1">'+
          '<span class="swatch" style="background:'+esc(p.color)+'"></span>'+
          '<span class="pname">'+esc(p.name)+'</span>'+
          '<span class="roweight">'+fmtW(p.weight)+'배</span>'+
          '<span class="prob">'+prob.toFixed(prob<10?1:0)+'%</span>'+
        '</div>'+
        '<div class="wbar"><i style="width:'+prob.toFixed(2)+'%;background:'+esc(p.color)+'"></i></div>';
      frag.appendChild(row);
    });
    plist.innerHTML=''; plist.appendChild(frag);
  }
  syncEditorFromState();
  updateSpinAvailability();
  renderHistory();
  drawWheel();
  refreshShareUrl();
}
function renderHistory(){
  const el=$('#hlist');
  if(!S.history.length){ el.innerHTML='<span class="hempty">아직 결과가 없어요</span>'; return; }
  el.innerHTML=S.history.slice(0,8).map(h=>{
    const when=new Date(h.ts).toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit'});
    return '<span class="hchip" title="'+when+'"><i style="background:'+esc(h.color)+'"></i>'+esc(h.name)+
           '<span style="color:var(--dim2);font-weight:600">'+timeAgo(h.ts)+'</span></span>';
  }).join('');
}
function updateSpinAvailability(){
  const editable=hasHostRights;
  const ok=editable && S.spin.length>=2 && totalW()>0 && !spinning;
  const b1=$('#spinBtn'), b2=$('#spinBtn2');
  if(b1){
    b1.disabled=!ok;
    b1.innerHTML = spinning ? '회전 중<small>SPINNING</small>'
      : (editable ? '돌리기<small>SPIN</small>' : '관전<small>VIEW</small>');
  }
  if(b2){
    b2.disabled=!ok;
    b2.textContent = spinning ? '🎡 돌아가는 중…' : '🎡 돌리기';
  }
  const h=$('#wheelHint');
  if(h) h.textContent = spinning
    ? '모두 같은 위치로 돌아가고 있어요…'
    : (editable ? '돌리면 모든 접속자 화면이 동시에 돌아가요'
                : '참가자 화면 · 방장이 돌리면 내 화면도 같이 돌아가요');
}

/* ---------- 돌림판 그리기 ---------- */
const canvas=$('#wheel'), ctx=canvas?canvas.getContext('2d'):null;
let CSS_SIZE=520, DPR=Math.min(window.devicePixelRatio||1,2.5);
let rotation=0;
function resizeWheel(){
  if(!canvas) return;
  const stage=$('#stage');
  const cw=stage.clientWidth||0, chh=stage.clientHeight||0;
  if(cw<60){ drawWheel(); return; }
  const w=Math.max(160, Math.min(cw, chh || cw));
  CSS_SIZE=w;
  canvas.width=Math.round(w*DPR); canvas.height=Math.round(w*DPR);
  drawWheel();
}
function drawWheel(){
  if(!ctx) return;
  const size=CSS_SIZE, r=size/2, R=r-Math.max(8,size*0.018);
  ctx.setTransform(DPR,0,0,DPR,0,0);
  ctx.clearRect(0,0,size,size);
  const cx=r, cy=r;

  ctx.beginPath(); ctx.arc(cx,cy,R+size*0.016,0,Math.PI*2);
  ctx.fillStyle='#E4E1D8'; ctx.fill();

  const list=segs(), t=totalW();
  if(!list.length || t<=0){
    ctx.beginPath(); ctx.arc(cx,cy,R,0,Math.PI*2); ctx.fillStyle='#F3F1EB'; ctx.fill();
    ctx.fillStyle='#8A8E96'; ctx.font='700 '+Math.round(size*0.038)+'px "Pretendard",sans-serif';
    ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.fillText('참가자를 입력해 주세요', cx, cy);
    return;
  }

  const n=list.length;
  const baseFs=clamp(Math.min(size*0.058, R*0.130), 9, 26);
  const fs=clamp(baseFs*(n>=16?0.82: n>=12?0.90: n>=9?0.95:1), 8.5, 26);

  ctx.save();
  ctx.translate(cx,cy);
  ctx.rotate(rotation);
  list.forEach(sg=>{
    if(sg.len<=1e-7) return;
    ctx.beginPath();
    ctx.moveTo(0,0);
    ctx.arc(0,0,R,-Math.PI/2+sg.start,-Math.PI/2+sg.start+sg.len);
    ctx.closePath();
    ctx.fillStyle=sg.color; ctx.fill();
    ctx.lineWidth=Math.max(2,size*0.0045);
    ctx.strokeStyle='#FFFFFF'; ctx.stroke();
  });

  list.forEach(sg=>{
    if(sg.len<=0.02) return;
    const mid=sg.start+sg.len/2;
    const labelR=R*0.64;
    const chord=2*labelR*Math.sin(Math.min(sg.len,1.5)/2);
    if(chord < 8) return;
    const twoLine = n<=10 && chord >= fs*2.05 && sg.len>0.10;
    const myFs = clamp(Math.min(fs, chord*(twoLine?0.54:0.74)), 8, 26);
    const maxPx = R*0.50;
    ctx.save();
    ctx.rotate(-Math.PI/2+mid);
    ctx.textAlign='right'; ctx.textBaseline='middle';
    ctx.shadowColor='rgba(0,0,0,.5)'; ctx.shadowBlur=3;
    ctx.fillStyle='#fff';
    ctx.font='800 '+myFs.toFixed(1)+'px -apple-system,"Apple SD Gothic Neo","Malgun Gothic",sans-serif';
    let name=String(sg.name||'');
    let shown=name;
    while(shown.length>1 && ctx.measureText(shown).width>maxPx*1.25) shown=shown.slice(0,-1);
    if(shown!==name) shown=shown.slice(0,Math.max(1,shown.length-1))+'…';
    const yOff = twoLine ? -myFs*0.52 : 0;
    ctx.fillText(shown, R*0.94, yOff);
    if(twoLine){
      const pct=(sg.weight/t*100);
      ctx.globalAlpha=.85;
      ctx.font='700 '+Math.round(myFs*0.74)+'px -apple-system,sans-serif';
      ctx.fillText(pct.toFixed(pct<10?1:0)+'%', R*0.94, yOff+myFs*1.0);
    }
    ctx.restore();
  });
  ctx.restore();

  const hubR=Math.max(22,size*0.112);
  const hg=ctx.createRadialGradient(cx-hubR*.3,cy-hubR*.4,2,cx,cy,hubR);
  hg.addColorStop(0,'#20264a'); hg.addColorStop(1,'#0d1126');
  ctx.beginPath(); ctx.arc(cx,cy,hubR,0,Math.PI*2); ctx.fillStyle=hg; ctx.fill();
  ctx.lineWidth=Math.max(3,size*0.008); ctx.strokeStyle='rgba(255,255,255,.22)'; ctx.stroke();

  ctx.beginPath(); ctx.arc(cx,cy,R,0,Math.PI*2);
  ctx.lineWidth=Math.max(3,size*0.011); ctx.strokeStyle='rgba(255,255,255,.28)'; ctx.stroke();
}
new ResizeObserver(()=>resizeWheel()).observe($('#stage'));
window.addEventListener('resize',()=>{ DPR=Math.min(window.devicePixelRatio||1,2.5); resizeWheel(); });

/* ---------- 회전 ---------- */
function pointerSegmentIndex(){
  const a=mod(-rotation,Math.PI*2), list=segs();
  for(let i=list.length-1;i>=0;i--){
    const sg=list[i];
    if(a>=sg.start-1e-9 && a<sg.start+sg.len-1e-9) return i;
  }
  return list.length?list.length-1:0;
}
let spinning=false, spinAnim=null, spinState=null, spinFallback=null;
let lastTick=0, lastIdx=0;

function startSpin(msg){
  const dur=clamp(Math.round(Number(msg.dur)||SPIN_DUR_MIN), SPIN_DUR_MIN, SPIN_DUR_MAX);
  const to=Number.isFinite(Number(msg.to))?Number(msg.to):rotation;
  const from=Number.isFinite(Number(msg.from))?Number(msg.from):rotation;
  const elapsed=clamp(Number(msg.elapsedMs)||0,0,dur);
  const sid=msg.sid||uid(8);
  if(spinning && spinState && spinState.sid===sid) return;

  cancelAnimationFrame(spinAnim);
  clearTimeout(spinFallback);
  spinning=true;
  spinState={sid, from, to, dur, t0:Date.now()-elapsed, winner:msg.winner||null};
  lastIdx=pointerSegmentIndex(); lastTick=0;
  updateSpinAvailability();
  diag('spin start sid='+sid+' elapsed='+Math.round(elapsed)+'ms');

  const frame=()=>{
    if(!spinState || spinState.sid!==sid) return;
    const p=clamp((Date.now()-spinState.t0)/dur,0,1);
    const e=1-Math.pow(1-p,4.6);        // quartic~quintic ease-out · 끝에서 아주 천천히
    rotation=from+(to-from)*e;
    const idx=pointerSegmentIndex();
    if(idx!==lastIdx){
      const now=Date.now();
      if(now-lastTick>26){ tickSound(); lastTick=now; }
      lastIdx=idx;
    }
    drawWheel();
    if(p<1) spinAnim=requestAnimationFrame(frame);
    else finishSpin(msg);
  };
  spinAnim=requestAnimationFrame(frame);

  spinFallback=setTimeout(()=>{
    if(!spinning || !spinState || spinState.sid!==sid) return;
    diag('spin fallback finish (rAF stalled)');
    rotation=to; drawWheel(); finishSpin(msg);
  }, Math.max(300, dur-elapsed+700));
}
function finishSpin(msg){
  const sid=(msg&&msg.sid)||(spinState&&spinState.sid)||'';
  if(sid && sid===lastWinnerSid && !spinning) return;
  spinning=false;
  cancelAnimationFrame(spinAnim);
  clearTimeout(spinFallback);
  const w=(spinState&&spinState.winner) || (msg&&msg.winner) || {name:'?',color:'#7c6cff'};
  if(sid) lastWinnerSid=sid;
  rotation=Number.isFinite(Number(msg&&msg.to))?Number(msg.to):rotation;
  spinState=null;
  drawWheel();
  updateSpinAvailability();
  showWinner(w,{sid:sid});
  winSound(); confettiBurst();
  if(sid && !S.history.some(h=>h.sid===sid)){
    S.history.unshift({sid,name:w.name,color:w.color,ts:Date.now()});
    S.history=S.history.slice(0,20);
  }
  renderHistory();
  if(hasHostRights){ S.activeSpin=null; pubState(); }
}
function showWinner(w,msg){
  const sid=msg&&msg.sid;
  if(sid&&sid===lastModalSpin) return;
  if(sid) lastModalSpin=sid;
  $('#winName').textContent=w.name;
  $('#winName').style.color=w.color||'#fff';
  const p=w.id?S.spin.find(x=>x.id===w.id):null;
  const t=totalW();
  $('#winProb').textContent = (p&&t>0)?('당첨 확률 '+probOf(p).toFixed(1)+'%'):'당첨!';
  $('#modal').classList.add('show');
}
function doSpin(){
  if(!hasHostRights){ toast('방장만 돌릴 수 있어요'); return; }
  if(spinning) return;
  if(S.spin.length<2){ toast('참가자가 2명 이상이어야 해요'); return; }
  const total=totalW(); if(total<=0){ toast('비율을 0보다 크게 해주세요'); return; }

  let r=rnd()*total, winner=S.spin[S.spin.length-1];
  for(const p of S.spin){ r-=Math.max(0,p.weight||0); if(r<=0){ winner=p; break; } }
  const list=segs();
  const sg=list.find(s=>s.id===winner.id)||list[0];

  const margin=Math.min(sg.len*0.16, sg.len/2-0.0005);
  const aStar=sg.start+Math.max(0,margin)+rnd()*Math.max(0.0001,sg.len-2*Math.max(0,margin));
  const from=rotation;
  const need=mod(-aStar-from,Math.PI*2);
  const turns=SPIN_TURNS_MIN+rndint(SPIN_TURNS_MAX-SPIN_TURNS_MIN+1);
  const to=from+turns*Math.PI*2+need;
  const dur=SPIN_DUR_MIN+rndint(SPIN_DUR_MAX-SPIN_DUR_MIN+1);   // 8.5~10.0초

  const sid=uid(8), startedAt=Date.now();
  const winnerObj={id:winner.id,name:winner.name,color:winner.color};
  const base={ t:'spin', sid, from, to, dur, startedAt, elapsedMs:0,
               br:brokerKey(), hostId:CID, hostKey:S.hostKey, winner:winnerObj };
  lastWinnerSid=sid;
  S.activeSpin={sid,from,to,dur,elapsedMs:0,winner:winnerObj};
  startSpin(base);
  publish(TOPIC.msg,base,{qos:1});
  pubState();

  [450,1300,3200,5500,7800].filter(ms=>ms<dur-350).forEach(ms=>setTimeout(()=>{
    if(!spinning || !spinState || spinState.sid!==sid) return;
    publish(TOPIC.msg,Object.assign({},base,{elapsedMs:Date.now()-startedAt}),{qos:1});
  },ms));
}
function resumeSpinFromState(a, rxAt){
  if(!a || !a.sid) return;
  if(a.sid===lastWinnerSid && !spinning) return;
  if(spinning && spinState && spinState.sid===a.sid) return;
  const dur=clamp(Math.round(Number(a.dur)||SPIN_DUR_MIN), SPIN_DUR_MIN, SPIN_DUR_MAX);
  const el=clamp((Number(a.elapsedMs)||0)+(Date.now()-rxAt),0,1e9);
  if(el < dur-120){
    diag('resume spin from state ('+Math.round(el)+'ms in)');
    startSpin({sid:a.sid,from:a.from,to:a.to,dur,elapsedMs:el,winner:a.winner});
  } else {
    lastWinnerSid=a.sid;
    rotation=Number.isFinite(Number(a.to))?Number(a.to):rotation;
    drawWheel();
    diag('spin from state already finished');
    if(el < dur+25000) showWinner(a.winner||{name:'?',color:'#7c6cff'},{sid:a.sid});
  }
}
$('#closeBtn').onclick=()=>$('#modal').classList.remove('show');
$('#againBtn').onclick=()=>{ $('#modal').classList.remove('show'); setTimeout(doSpin,180); };
$('#modal').addEventListener('click',e=>{ if(e.target.id==='modal') $('#modal').classList.remove('show'); });
$('#spinBtn').onclick=doSpin;
$('#spinBtn2').onclick=doSpin;
document.addEventListener('keydown',e=>{
  if(e.code==='Space'&&!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName)&&!$('#modal').classList.contains('show')&&view==='roulette'){
    e.preventDefault(); const b=$('#spinBtn'); if(b&&!b.disabled) doSpin();
  }
});

/* ---------- 컨페티 ---------- */
const cf=$('#confetti'), cfx=cf?cf.getContext('2d'):null;
let cfParts=[], cfRAF=0, cfEnd=0;
function confettiBurst(){
  if(!cfx) return;
  const dpr=Math.min(window.devicePixelRatio||1,2);
  cf.width=innerWidth*dpr; cf.height=innerHeight*dpr;
  cfx.setTransform(dpr,0,0,dpr,0,0);
  cf.classList.add('on');
  cfParts=[];
  const count=innerWidth<600?90:150;
  for(let i=0;i<count;i++){
    cfParts.push({
      x:innerWidth/2+(rnd()-0.5)*innerWidth*0.34,
      y:innerHeight*0.36+(rnd()-0.5)*70,
      vx:(rnd()-0.5)*10, vy:-6-rnd()*10,
      g:0.24+rnd()*0.16, s:4+rnd()*7, rot:rnd()*6.28, vr:(rnd()-0.5)*0.3,
      c:PALETTE[rndint(PALETTE.length)]
    });
  }
  cfEnd=performance.now()+2800;
  cancelAnimationFrame(cfRAF);
  const loop=()=>{
    cfx.clearRect(0,0,innerWidth,innerHeight);
    const life=clamp((cfEnd-performance.now())/900,0,1);
    cfParts.forEach(p=>{
      p.vy+=p.g; p.x+=p.vx; p.y+=p.vy; p.vx*=0.995; p.rot+=p.vr;
      cfx.save(); cfx.translate(p.x,p.y); cfx.rotate(p.rot);
      cfx.globalAlpha=life; cfx.fillStyle=p.c;
      cfx.fillRect(-p.s/2,-p.s/4,p.s,p.s*0.55);
      cfx.restore();
    });
    if(performance.now()<cfEnd) cfRAF=requestAnimationFrame(loop);
    else{ cf.classList.remove('on'); cfx.clearRect(0,0,innerWidth,innerHeight); }
  };
  cfRAF=requestAnimationFrame(loop);
}

/* ---------- "이름 : 비율" 편집 (방장) ---------- */
const ta=$('#bulkTa'), editorHint=$('#editorHint');
let taFocused=false;
if(ta){
  ta.addEventListener('focus',()=>{ taFocused=true; });
  ta.addEventListener('blur',()=>{ taFocused=false; });
  ta.addEventListener('input',()=>{ updateEditorHint(); });
}
function parseLines(txt){
  const chunks=String(txt).split(/[\n\r,;、]+/).map(s=>s.trim()).filter(Boolean);
  const out=[];
  for(const chunk of chunks){
    let m=chunk.match(/^(.+?)\s*[:：]\s*([-+]?\d+(?:\.\d+)?)\s*(?:배|x|%|X)?$/);
    if(!m) m=chunk.match(/^(.+?)\s+([-+]?\d+(?:\.\d+)?)\s*(?:배|x|%|X)?$/);
    let name, w;
    if(m){ name=m[1].trim(); w=parseFloat(m[2]); }
    else { name=chunk.split(/[:：]/)[0].replace(/\s*[:：]\s*$/,'').trim(); w=1; }
    if(!name) continue;
    out.push({ name:name.slice(0,16), weight:clamp(Number.isFinite(w)?Math.round(w*10)/10:1, MIN_W, MAX_W) });
  }
  return out.slice(0,MAX_PEOPLE);
}
function updateEditorHint(){
  if(!ta) return;
  const parsed=parseLines(ta.value);
  const over=ta.value.split(/[\n\r,;、]+/).filter(s=>s.trim()).length>MAX_PEOPLE;
  editorHint.classList.remove('err');
  if(!ta.value.trim()){ editorHint.textContent='한 줄에 한 명 · 비율을 생략하면 1'; return; }
  if(!parsed.length){ editorHint.classList.add('err'); editorHint.textContent='형식을 확인해 주세요 · 예) 김민지 : 3'; return; }
  const total=parsed.reduce((a,x)=>a+x.weight,0);
  editorHint.textContent = parsed.length+'명 · 합계 '+fmtW(total)+'배 · 확률 자동 계산'
    + (over?(' · 최대 '+MAX_PEOPLE+'명까지만 적용돼요'):'');
}
function syncEditorFromState(){
  if(!hasHostRights || !ta || taFocused) return;
  const txt=S.spin.map(p=>p.name+' : '+fmtW(p.weight)).join('\n');
  if(ta.value!==txt) ta.value=txt;
  updateEditorHint();
}
function applyLines(){
  if(!hasHostRights) return;
  if(spinning){ toast('회전이 끝난 뒤에 바꿔 주세요'); return; }
  if(S.game && (S.game.phase==='memorize'||S.game.phase==='pick')){ toast('게임이 끝난 뒤에 바꿔 주세요'); return; }
  const parsed=parseLines(ta.value);
  if(!parsed.length){ toast('이름을 한 명 이상 입력해 주세요'); editorHint.classList.add('err'); updateEditorHint(); return; }
  const prev=new Map(S.spin.map(p=>[p.name,p]));
  const used=new Set();
  S.spin=parsed.map((x,i)=>{
    let p=prev.get(x.name);
    let color=p&&!used.has(p.color)?p.color:'';
    if(!color){ color=PALETTE.find(c=>!used.has(c))||PALETTE[i%PALETTE.length]; }
    used.add(color);
    return { id:(p&&p.id)||uid(8), name:x.name, weight:x.weight, color };
  });
  saveHostState();
  pubState();
  toast(S.spin.length+'명으로 적용했어요');
}
if($('#applyBtn')) $('#applyBtn').onclick=applyLines;
/* =====================================================================
   게임 > 기억포커
   ===================================================================== */
function newDeck(){
  const d=[];
  for(const s of [0,1,2,3]) for(let r=2;r<=14;r++) d.push({r,s});
  for(let i=d.length-1;i>0;i--){ const j=rndint(i+1); const t=d[i]; d[i]=d[j]; d[j]=t; }
  return d;
}
function evaluateHand(cards){
  const rs=cards.map(c=>c.r).sort((a,b)=>b-a);
  const suits=cards.map(c=>c.s);
  const flush=suits.every(s=>s===suits[0]);
  const counts={};
  rs.forEach(r=>{ counts[r]=(counts[r]||0)+1; });
  const groups=Object.keys(counts).map(r=>({r:+r,n:counts[r]}))
    .sort((a,b)=> b.n-a.n || b.r-a.r);
  const uniq=[...new Set(rs)];
  let straight=false, shigh=0;
  if(uniq.length===5){
    if(uniq[0]-uniq[4]===4){ straight=true; shigh=uniq[0]; }
    else if(uniq[0]===14&&uniq[1]===5&&uniq[2]===4&&uniq[3]===3&&uniq[4]===2){ straight=true; shigh=5; }
  }
  const RC=RANK_CHAR;
  if(straight&&flush) return {cat:8,score:[8,shigh],name:'스트레이트 플러시'+(shigh===14?' (로열)':' ('+RC[shigh]+')')};
  if(groups[0].n===4) return {cat:7,score:[7,groups[0].r,groups[1].r],name:'포카드 ('+RC[groups[0].r]+')'};
  if(groups[0].n===3&&groups[1].n===2) return {cat:6,score:[6,groups[0].r,groups[1].r],name:'풀하우스 ('+RC[groups[0].r]+', '+RC[groups[1].r]+')'};
  if(flush) return {cat:5,score:[5].concat(rs),name:'플러시 ('+RC[rs[0]]+')'};
  if(straight) return {cat:4,score:[4,shigh],name:'스트레이트 ('+(shigh===5?'A-5':RC[shigh])+')'};
  if(groups[0].n===3) return {cat:3,score:[3,groups[0].r].concat(groups.slice(1).map(g=>g.r)),name:'트리플 ('+RC[groups[0].r]+')'};
  if(groups[0].n===2&&groups[1].n===2){
    const pr=[groups[0].r,groups[1].r].sort((a,b)=>b-a);
    return {cat:2,score:[2,pr[0],pr[1],groups[2].r],name:'투페어 ('+RC[pr[0]]+', '+RC[pr[1]]+')'};
  }
  if(groups[0].n===2) return {cat:1,score:[1,groups[0].r].concat(groups.slice(1).map((g,i)=>g.r)),name:'원페어 ('+RC[groups[0].r]+')'};
  return {cat:0,score:[0].concat(rs),name:'하이카드 ('+RC[rs[0]]+')'};
}
function handCmp(a,b){   // -1: a가 더 높은 족보
  const A=a.score||[], B=b.score||[];
  for(let i=0;i<Math.max(A.length,B.length);i++){
    const x=A[i]||0, y=B[i]||0;
    if(x!==y) return y-x;
  }
  return 0;
}

/* ---------- 방장: 게임 상태 ---------- */
function hgSave(){
  if(!hasHostRights) return;
  try{
    localStorage.setItem('bg_hg_'+room,JSON.stringify({savedAt:Date.now(),HG,players:S.players,spin:S.spin,seq:S.seq}));
  }catch(e){}
}
function saveHostState(){ hgSave(); }
function restoreHostState(){
  try{
    const raw=localStorage.getItem('bg_hg_'+room);
    if(!raw) return;
    const d=JSON.parse(raw);
    if(!d||!d.savedAt||Date.now()-d.savedAt>1000*60*60*3) return;
    if(Array.isArray(d.players)&&d.players.length){ S.players=d.players; }
    if(Array.isArray(d.spin)&&d.spin.length){ S.spin=d.spin; }
    if(d.HG && d.HG.phase && d.HG.phase!=='idle'){
      HG=d.HG;
      HG.pickMs=PICK_MS;
      HG.memorizeMs=HG.memorizeMs||MEMORIZE_MS;
      HG.totalRounds=clampTotalRounds(HG.totalRounds);
      // 내가 명단에 없으면 추가 (새로고침 후)
      if(!S.players.some(p=>p.id===CID)){
        S.players.unshift({id:CID,name:MYNAME||'방장',color:PALETTE[0],host:true});
      }
      if(HG.phase==='pick' && Date.now()-HG.phaseStartAt>=PICK_MS) setTimeout(goResult,400);
      diag('host state restored ('+HG.phase+' R'+HG.round+')');
    }
    S.seq=Math.max(S.seq||0, d.seq||0);
  }catch(e){ diag('restore fail '+e.message); }
}

function gamePublic(){
  const pm = PICK_MS;
  const total = clampTotalRounds((HG&&HG.totalRounds)||DEFAULT_TOTAL_ROUNDS);
  if(!HG || HG.phase==='idle') return { phase:'idle', pickMs:pm, memorizeMs:(HG&&HG.memorizeMs)||MEMORIZE_MS, totalRounds:total, standings:[] };
  const showFaces = (HG.phase==='memorize'||HG.phase==='roundResult'||HG.phase==='finalResult');
  return {
    phase: HG.phase,
    round: HG.round,
    totalRounds: clampTotalRounds(HG.totalRounds),
    phaseId: HG.phaseId,
    phaseElapsedMs: clamp(Date.now()-HG.phaseStartAt,0,1000*60*60),
    memorizeMs: HG.memorizeMs||MEMORIZE_MS,
    pickMs: pm,
    grid: showFaces ? HG.grid.map(cardStr) : null,
    shared: HG.phase==='memorize' ? [] : HG.shared.map(cardStr),
    subs: Object.values(HG.subs).map(s=>({pid:s.pid, el:Math.round(s.el)})),
    result: HG.result,
    standings: HG.standings,
    roundPids: HG.roundPids
  };
}

function startGame(){
  if(!hasHostRights) return;
  if(S.players.length<2){ toast('2명 이상 모여야 시작할 수 있어요'); return; }
  const keepMem=(HG&&HG.memorizeMs)||MEMORIZE_MS;
  const keepRounds=clampTotalRounds((HG&&HG.totalRounds)||DEFAULT_TOTAL_ROUNDS);
  HG={ phase:'idle', round:0, phaseId:'', phaseStartAt:0,
       totalRounds:keepRounds, memorizeMs:keepMem, pickMs:PICK_MS,
       grid:[], shared:[], roundPids:[], subs:{}, result:null, rounds:[], standings:[] };
  startRound(1);
}
function startRound(n){
  if(!hasHostRights) return;
  const deck=newDeck();
  HG.totalRounds=clampTotalRounds((HG&&HG.totalRounds)||DEFAULT_TOTAL_ROUNDS);
  HG.grid=deck.slice(0,16);
  HG.shared=deck.slice(16,19);
  HG.round=n;
  HG.phase='memorize';
  HG.phaseId=uid(6);
  HG.phaseStartAt=Date.now();
  HG.subs={};
  HG.result=null;
  HG.roundPids=S.players.map(p=>p.id);
  HG.finished=false;
  hgSave(); pubState(); phaseSound();
  toast('라운드 '+n+' 시작 · '+Math.round((HG.memorizeMs||MEMORIZE_MS)/1000)+'초 동안 카드를 외우세요');
}
function goPick(){
  if(!hasHostRights||!HG||HG.phase!=='memorize') return;
  HG.phase='pick';
  HG.phaseId=uid(6);
  HG.phaseStartAt=Date.now();
  HG.subs={};
  hgSave(); pubState(); phaseSound();
}
function hostOnSubmit(m){
  if(!HG||HG.phase!=='pick') return;
  const pid=String(m.pid||'');
  if(!pid || HG.subs[pid]) return;
  if(!HG.roundPids.includes(pid)) return;
  const pick=m.pick;
  if(!Array.isArray(pick)||pick.length!==2) return;
  const a=parseInt(pick[0],10), b=parseInt(pick[1],10);
  if(!(a>=0&&a<16&&b>=0&&b<16)||a===b) return;
  const el=clamp(Date.now()-HG.phaseStartAt,0,PICK_MS);
  HG.subs[pid]={pid,pick:[a,b],el,at:Date.now()};
  diag('submit '+pid+' '+a+','+b+' @'+Math.round(el));
  hgSave(); pubState();
  if(HG.roundPids.every(p=>HG.subs[p])) setTimeout(goResult,900);
}
function hostDeadlineNow(){
  if(!hasHostRights||!HG||HG.phase!=='pick') return;
  goResult();
}
function goResult(){
  if(!hasHostRights||!HG||(HG.phase!=='pick'&&HG.phase!=='memorize')) return;
  if(HG.phase==='memorize'){ goPick(); return; }
  const labelOf=i=>LABELS[i]||String(i+1);
  const rows=[];
  HG.roundPids.forEach(pid=>{
    const sub=HG.subs[pid];
    const p=S.players.find(x=>x.id===pid);
    const nm=(p&&p.name)||'참여자';
    if(!sub){
      rows.push({pid,name:nm,pick:null,hand:'미제출',cards:[],el:null,rank:0,cat:-1,score:[-1]});
      return;
    }
    const cards=HG.shared.concat([HG.grid[sub.pick[0]],HG.grid[sub.pick[1]]]);
    const ev=evaluateHand(cards);
    rows.push({pid,name:nm,pick:[labelOf(sub.pick[0]),labelOf(sub.pick[1])],
      hand:ev.name,cards:cards.map(cardStr),el:Math.round(sub.el),rank:0,cat:ev.cat,score:ev.score});
  });
  rows.sort((a,b)=>{
    const subA=a.pick!==null, subB=b.pick!==null;
    if(subA!==subB) return subA?-1:1;
    if(!subA) return 0;
    const h=handCmp(a,b);
    if(h!==0) return h;
    return (a.el||0)-(b.el||0);
  });
  rows.forEach((r,i)=>{ r.rank=i+1; });
  HG.result={ round:HG.round, rows:rows.map(r=>({pid:r.pid,name:r.name,pick:r.pick,hand:r.hand,cards:r.cards,el:r.el,rank:r.rank})) };
  HG.rounds[HG.round-1]={ round:HG.round, rows:rows.map(r=>({pid:r.pid,name:r.name,rank:r.rank,el:r.el})) };
  HG.standings=computeStandings();
  HG.phase='roundResult';
  HG.phaseId=uid(6);
  HG.phaseStartAt=Date.now();
  hgSave(); pubState(); winSound();
}
function computeStandings(){
  const ids=[];
  const N=clampTotalRounds((HG&&HG.totalRounds)||DEFAULT_TOTAL_ROUNDS);
  S.players.forEach(p=>ids.push(p.id));
  (HG.rounds||[]).forEach(rd=>{ if(rd) rd.rows.forEach(r=>{ if(!ids.includes(r.pid)) ids.push(r.pid); }); });
  const out=ids.map(pid=>{
    const p=S.players.find(x=>x.id===pid);
    const ranks=[], els=[];
    for(let i=0;i<N;i++){
      const rd=HG.rounds[i];
      if(!rd){ ranks.push(null); els.push(null); continue; }
      const row=rd.rows.find(r=>r.pid===pid);
      if(row){ ranks.push(row.rank); els.push(row.el==null?(HG.pickMs||DEFAULT_PICK_MS):row.el); }
      else { ranks.push(rd.rows.length+1); els.push(HG.pickMs||DEFAULT_PICK_MS); }
    }
    const done=ranks.filter(r=>r!=null);
    const sum=done.reduce((a,b)=>a+b,0);
    const tsum=els.filter(e=>e!=null).reduce((a,b)=>a+b,0);
    return { pid, name:(p&&p.name)||'참여자', ranks, sum, tsum, finalRank:0 };
  }).filter(x=>x.ranks.some(r=>r!=null));
  out.sort((a,b)=>{
    if(a.sum!==b.sum) return a.sum-b.sum;
    if(a.tsum!==b.tsum) return a.tsum-b.tsum;
    return String(a.name).localeCompare(String(b.name));
  });
  out.forEach((x,i)=>{ x.finalRank=i+1; });
  return out;
}
function nextRound(){
  if(!hasHostRights||!HG) return;
  if(HG.round>=clampTotalRounds(HG.totalRounds)) return goFinal();
  startRound(HG.round+1);
}
function goFinal(){
  if(!hasHostRights||!HG) return;
  HG.standings=computeStandings();
  HG.phase='finalResult';
  HG.phaseId=uid(6);
  HG.phaseStartAt=Date.now();
  HG.finished=true;
  hgSave(); pubState(); winSound(); confettiBurst();
}
function resetGame(){
  if(!hasHostRights) return;
  const pm=PICK_MS;
  const keepRounds=clampTotalRounds((HG&&HG.totalRounds)||DEFAULT_TOTAL_ROUNDS);
  HG={ phase:'idle', round:0, phaseId:'', phaseStartAt:0, memorizeMs:(HG&&HG.memorizeMs)||MEMORIZE_MS, pickMs:pm,
       totalRounds:keepRounds, grid:[], shared:[], roundPids:[], subs:{}, result:null, rounds:[], standings:[] };
  hgSave(); pubState();
  toast('게임을 초기화했어요');
}
function pushToRoulette(mode){
  if(!hasHostRights) return;
  const st=(HG&&HG.standings)||[];
  if(!st.length){ toast('먼저 게임을 끝내 주세요'); return; }
  const n=st.length;
  // 순위가 높을수록 비율이 크게 · 1등 n배, 꼴등 1배
  const ordered=st.slice().sort((a,b)=>a.finalRank-b.finalRank);   // 1등 → 꼴등
  const used=new Set();
  S.spin=ordered.map((s,i)=>{
    let color=(S.players.find(p=>p.id===s.pid)||{}).color;
    if(!color||used.has(color)) color=PALETTE.find(c=>!used.has(c))||PALETTE[i%PALETTE.length];
    used.add(color);
    const w=(mode==='rank') ? Math.max(1, n - s.finalRank + 1) : 1;
    return { id:s.pid, name:s.name, color, weight:w };
  }).slice(0,MAX_PEOPLE);
  S.viewPing={v:'roulette', ts:Date.now()};
  hgSave(); pubState();
  setView('roulette', true);
  toast(mode==='rank' ? ('1등 '+n+'배 · 꼴등 1배로 룰렛에 넣었어요') : '모두 1배로 룰렛에 넣었어요');
}
/* =====================================================================
   화면 렌더링
   ===================================================================== */
function currentGame(){ return (S.game && S.game.phase) ? S.game : { phase:'idle' }; }
function clampTotalRounds(v){
  const n=parseInt(v,10);
  return clamp((Number.isFinite(n)&&n>0)?n:DEFAULT_TOTAL_ROUNDS, MIN_TOTAL_ROUNDS, MAX_TOTAL_ROUNDS);
}
function totalRoundsOf(g){
  if(g && g.totalRounds!=null) return clampTotalRounds(g.totalRounds);
  if(HG && HG.totalRounds!=null) return clampTotalRounds(HG.totalRounds);
  return DEFAULT_TOTAL_ROUNDS;
}
function isSubmitted(){ const g=currentGame(); return (g.subs||[]).some(s=>s.pid===CID); }function canIPick(){ const g=currentGame(); return (g.roundPids||[]).includes(CID); }

function faceHTML(str){
  const c=parseCardStr(str);
  const red=(c.s===1||c.s===2);
  return '<div class="cardface'+(red?' red':'')+'">'+
    '<span class="rk">'+RANK_CHAR[c.r]+'</span>'+
    '<span class="su">'+SUIT_CHAR[SUITS[c.s]]+'</span></div>';
}
function backHTML(){ return '<div class="cardface back"><span class="bk">✦</span></div>'; }
function emptyHTML(){ return '<div class="cardface empty"><span class="bk">?</span></div>'; }
function miniCard(str, shared){
  const c=parseCardStr(str);
  const red=(c.s===1||c.s===2);
  return '<span class="minicard'+(red?' red':'')+(shared?' shared':'')+'">'+RANK_CHAR[c.r]+SUIT_CHAR[SUITS[c.s]]+'</span>';
}

function renderShared(g){
  const el=$('#sharedWrap');
  const phase=g.phase||'idle';
  if(phase==='idle'){
    el.innerHTML='<span class="hempty">라운드가 시작되면 공유 카드 3장이 공개돼요</span>';
    return;
  }
  if(phase==='memorize'){
    el.innerHTML='<div class="sharednote">🂠 공유 카드 3장은 <b>'+Math.round((g.memorizeMs||MEMORIZE_MS)/1000)+'초 뒤</b> 공개됩니다 · 지금은 위 16장을 외우세요</div>';
    return;
  }
  const sh=g.shared||[];
  el.innerHTML=sh.map((c,i)=>'<div class="slot"><div class="lab">공유 '+(i+1)+'</div>'+faceHTML(c)+'</div>').join('')+
    '<div style="flex:1 1 100%;text-align:center;font-size:11.5px;font-weight:800;color:var(--dim2)">공유 3장 + 내가 고른 2장 = 5장 포커 패</div>';
}

let boardSig='';
function renderBoard(g){
  const board=$('#board');
  const phase=g.phase||'idle';
  const submitted=isSubmitted();
  const pickable = phase==='pick' && canIPick() && !submitted;
  const showFaces = (phase==='memorize'||phase==='roundResult'||phase==='finalResult') && Array.isArray(g.grid);
  const mine = (phase==='roundResult'||phase==='finalResult') ? myPick : [];
  const sig=[phase,g.phaseId,(g.grid||[]).join(','),myPick.join(','),pickable?1:0,submitted?1:0,showFaces?1:0].join('|');
  if(sig===boardSig) return;
  boardSig=sig;
  let html='';
  for(let i=0;i<16;i++){
    const sel = phase==='pick' && myPick.includes(i);
    const isMine = mine.includes(i);
    const cls='cell'+(pickable?' pickable':'')+(sel?' sel':'')+(isMine?' mine':'');
    const face = showFaces && g.grid[i] ? faceHTML(g.grid[i]) : backHTML();
    html+='<button class="'+cls+'" data-idx="'+i+'" '+(pickable?'':'disabled')+'>'+
      '<span class="lbl">'+LABELS[i]+'</span>'+face+
      (isMine?'<span class="mark">내 선택</span>':'')+
    '</button>';
  }
  board.innerHTML=html;
}

let actsSig='';
function setTotalRounds(v){
  if(!hasHostRights) return;
  if(HG && HG.phase && HG.phase!=='idle'){ toast('게임이 끝난 뒤에 바꿀 수 있어요'); return; }
  const n=clampTotalRounds(v);
  HG=HG||{phase:'idle',round:0,phaseId:'',phaseStartAt:0,memorizeMs:MEMORIZE_MS,pickMs:PICK_MS,
    totalRounds:n,grid:[],shared:[],roundPids:[],subs:{},result:null,rounds:[],standings:[]};
  HG.totalRounds=n;
  actsSig='';
  hgSave(); pubState();
  toast('총 '+n+'라운드로 설정했어요');
}
function renderActions(g){
  const el=$('#gacts');
  const phase=g.phase||'idle';
  const amHost=hasHostRights;
  const memS=Math.round(((HG&&HG.memorizeMs)||MEMORIZE_MS)/1000);
  const total=totalRoundsOf(g);
  const sig=[amHost?1:0,phase,g.phaseId,g.round,total,myPick.join(','),isSubmitted()?1:0,canIPick()?1:0,
             S.players.length,memS].join('|');
  if(sig===actsSig) return;
  actsSig=sig;
  let html='';
  if(phase==='idle'){
    if(amHost){
      html+='<div class="setrow">'+
        '<div class="setup" style="flex:1 1 100%;margin:0"><h3>기억포커 준비</h3>'+
          '<p>현재 <b>'+S.players.length+'명</b> 참가 · 총 <b>'+total+'라운드</b> · 라운드마다 16장 <b>'+memS+'초</b> 공개 후 위치 선택 <b>30초</b> 고정</p></div>'+
        '<div class="setbox"><span class="setlab">총 라운드 (1~10)</span><div class="rchips">'+
          TOTAL_ROUNDS_OPTIONS.map(n=>'<button type="button" class="rchip'+(total===n?' on':'')+'" data-rounds="'+n+'">'+n+'</button>').join('')+
          '<span class="rin"><input id="roundsIn" type="number" min="'+MIN_TOTAL_ROUNDS+'" max="'+MAX_TOTAL_ROUNDS+'" step="1" inputmode="numeric" value="'+total+'" aria-label="총 라운드 직접 입력"><span>R</span></span>'+
        '</div></div>'+
        '<div class="setbox"><span class="setlab">외우기 시간</span>'+
          '<select id="memMsSel">'+MEMORIZE_MS_OPTIONS.map(ms=>'<option value="'+ms+'"'+(((HG&&HG.memorizeMs)||MEMORIZE_MS)===ms?' selected':'')+'>'+(ms/1000)+'초</option>').join('')+'</select>'+
        '</div>'+
      '</div>'+
      '<button class="btn mint" data-act="start" style="flex:1 1 100%"'+(S.players.length<2?' disabled':'')+'>게임 시작 ('+total+'라운드)</button>';
    } else {
      html+='<div class="setup" style="flex:1 1 100%"><h3>기억포커</h3>'+
        '<p>현재 <b>'+S.players.length+'명</b> 참가 · 총 <b>'+total+'라운드</b> · 외우기 <b>'+memS+'초</b> · 선택 <b>30초</b> 고정 · 방장이 <b>게임 시작</b>을 누르면 모두의 화면에서 동시에 라운드가 시작됩니다.</p></div>';
    }
  } else if(phase==='memorize'){
    html+='<span class="grow selinfo">16장을 외우세요 · <b>'+(g.round||1)+'라운드</b></span>';
    if(amHost) html+='<button class="btn ghost" data-act="skip">바로 넘기기</button>';
  } else if(phase==='pick'){
    if(canIPick()){
      if(isSubmitted()){
        html+='<span class="grow selinfo">✅ 제출 완료 · 다른 참가자를 기다리는 중</span>';
      } else {
        html+='<span class="grow selinfo">고른 칸 <b>'+myPick.length+'</b>/2'+
          (myPick.length===2?(' · '+myPick.map(i=>LABELS[i]).join(' · ')):'')+'</span>'+
          '<button class="btn primary" data-act="submit"'+(myPick.length===2?'':' disabled')+'>제출(확정)</button>';
      }
    } else {
      html+='<span class="grow selinfo">이번 라운드는 관전 · 다음 라운드부터 참가해요</span>';
    }
    if(amHost) html+='<button class="btn warnish" data-act="deadline">지금 마감</button>';
  } else if(phase==='roundResult'){
    html+='<span class="grow selinfo"><b>'+(g.round||1)+'라운드</b> 결과 · 정답 16장 공개</span>';
    if(amHost){
      html+='<button class="btn primary" data-act="next">'+((g.round||1)<total?('다음 라운드 ('+((g.round||1)+1)+'/'+total+')'):'최종 결과 보기')+'</button>';
    }
  } else if(phase==='finalResult'){
    if(amHost){
      const n=(g.standings||[]).length;
      html+='<span class="grow selinfo">최종 순위 · <b>1등 '+n+'배</b> · 꼴등 1배로 들어가요</span>'+
        '<button class="btn mint" data-act="pushRank">순위 비율대로 룰렛에 넣기</button>'+
        '<button class="btn ghost" data-act="pushEven">모두 1배로</button>'+
        '<button class="btn ghost" data-act="reset">새 게임</button>';
    } else {
      html+='<span class="grow selinfo">최종 순위가 나왔어요</span>';
    }
  }
  el.innerHTML=html;

  const rIn=$('#roundsIn');
  if(rIn){
    rIn.onchange=()=>{ setTotalRounds(rIn.value); };
    rIn.onkeydown=(ev)=>{ if(ev.key==='Enter'){ ev.preventDefault(); rIn.blur(); } };
  }
  const memSel=$('#memMsSel');
  if(memSel){
    memSel.onchange=()=>{
      if(!hasHostRights) return;
      HG=HG||{phase:'idle',round:0,phaseId:'',phaseStartAt:0,memorizeMs:MEMORIZE_MS,pickMs:PICK_MS,
        totalRounds:total,grid:[],shared:[],roundPids:[],subs:{},result:null,rounds:[],standings:[]};
      HG.memorizeMs=parseInt(memSel.value,10)||MEMORIZE_MS;
      HG.pickMs=PICK_MS;
      HG.totalRounds=totalRoundsOf(currentGame());
      actsSig='';
      hgSave(); pubState(); toast('외우기 시간 '+Math.round(HG.memorizeMs/1000)+'초');
    };
  }
}

function resListHTML(rows){
  if(!rows||!rows.length) return '<div class="pempty">기록이 없어요.</div>';
  return '<div class="reslist">'+rows.map(r=>{
    const rc=r.rank===1?' g':r.rank===2?' s':r.rank===3?' b':'';
    const cards=(r.cards||[]).map((c,i)=>miniCard(c,i<3)).join('');
    return '<div class="resrow'+(r.pid===CID?' me':'')+'">'+
      '<span class="rrk'+rc+'">'+r.rank+'</span>'+
      '<span class="rnm">'+esc(r.name)+'</span>'+
      '<span class="rpick">'+(r.pick?esc(r.pick.join('·')):'—')+'</span>'+
      '<span class="rcards">'+(cards||'<span class="rtime">—</span>')+'</span>'+
      '<span class="rhand">'+esc(r.hand)+'</span>'+
      '<span class="rtime">'+(r.el==null?'미제출':(r.el/1000).toFixed(1)+'초')+'</span>'+
    '</div>';
  }).join('')+'</div>';
}

function renderResult(g){
  const wrap=$('#resultWrap');
  const phase=g.phase||'idle';
  if(phase!=='roundResult'&&phase!=='finalResult'){ wrap.classList.add('hide'); wrap.innerHTML=''; return; }
  wrap.classList.remove('hide');
  if(phase==='roundResult'){
    wrap.innerHTML='<h3>라운드 '+(g.round||1)+' 결과</h3>'+
      '<p class="note">족보가 높은 순 · 같은 족보면 더 빨리 제출한 사람이 위 · 미제출은 최하위</p>'+
      resListHTML((g.result&&g.result.rows)||[]);
  } else {
    const st=g.standings||[];
    const total=totalRoundsOf(g);
    wrap.innerHTML='<h3>최종 결과 · '+total+'라운드 합산</h3>'+
      '<p class="note">순위 합이 가장 낮은 사람이 1등 · 동점이면 제출 시간 합이 빠른 사람이 위</p>'+
      '<div class="finalbars">'+st.map(s=>{
        const rc=s.finalRank===1?'#ffd166':s.finalRank===2?'#d7e0f5':s.finalRank===3?'#e6a97a':'#9aa4c0';
        const badges=(s.ranks||[]).map((r,i)=>r==null?'':'<span class="rbdg'+(r===1?' g':'')+'">'+(i+1)+'R '+r+'위</span>').join('');
        return '<div class="fbrow"><span class="p1" style="color:'+rc+'">'+s.finalRank+'위</span>'+
          '<span class="fbm"><span class="nm2">'+esc(s.name)+'</span>'+
          (badges?'<span class="rbdgs">'+badges+'</span>':'')+'</span>'+
          '<span class="sc">'+s.sum+'점 <span>· '+(s.tsum/1000).toFixed(1)+'초</span></span></div>';
      }).join('')+'</div>'+
      (g.result?('<div style="margin-top:12px">'+resListHTML(g.result.rows)+'</div>'):'');
  }
}

function renderRoster(g){
  const el=$('#roster'); const phase=g.phase||'idle';
  $('#rosterCnt').textContent=S.players.length+'명';
  if(!S.players.length){
    el.innerHTML='<div class="pempty">아직 참가자가 없어요. 초대 링크로 친구를 불러 보세요.</div>';
    return;
  }
  const subs=g.subs||[];
  el.innerHTML=S.players.map(p=>{
    const isMe=p.id===CID;
    const sub=subs.find(s=>s.pid===p.id);
    let st='대기', cls='';
    if(phase==='pick'){
      if(sub){ st='제출 '+(sub.el/1000).toFixed(1)+'초'; cls='done'; }
      else if((g.roundPids||[]).includes(p.id)){ st='선택 중'; cls='wait'; }
      else { st='다음 라운드'; }
    } else if(phase==='roundResult'||phase==='finalResult'){
      const row=(g.result&&g.result.rows)?g.result.rows.find(r=>r.pid===p.id):null;
      if(row){ st=row.rank+'위'; cls='done'; }
      else { const sd=(g.standings||[]).find(s=>s.pid===p.id); if(sd){ st=sd.finalRank+'위'; cls='done'; } }
    } else if(phase==='memorize'){ st='외우는 중'; cls='wait'; }
    return '<div class="rrow'+(isMe?' me':'')+'">'+
      '<span class="swatch" style="background:'+esc(p.color)+'"></span>'+
      '<span class="nm">'+esc(p.name)+'</span>'+
      (p.host?'<span class="crown">👑</span>':'')+
      '<span class="st '+cls+'">'+esc(st)+'</span>'+
    '</div>';
  }).join('');
}

function renderStandings(g){
  const st=(g.standings||[]);
  const el=$('#standWrap');
  const total=totalRoundsOf(g);
  $('#standCnt').textContent=st.length?'합산':'—';
  if(!st.length){ el.innerHTML='<div class="pempty">아직 라운드 결과가 없어요.</div>'; return; }
  let head='<tr><th>#</th><th>이름</th>';
  for(let i=0;i<total;i++) head+='<th>'+(i+1)+'R</th>';
  head+='<th>합</th></tr>';
  el.innerHTML='<div class="rtwrap"><table class="rtable wide"><thead>'+head+'</thead><tbody>'+
    st.map(s=>'<tr class="'+(s.pid===CID?'me':'')+'">'+
      '<td class="rank'+(s.finalRank<=3?' r'+s.finalRank:'')+'">'+s.finalRank+'</td>'+
      '<td class="nmm">'+esc(s.name)+'</td>'+
      s.ranks.map(r=>'<td class="tmm">'+(r==null?'·':r)+'</td>').join('')+
      '<td class="tmm"><b style="color:#bfe9ff">'+s.sum+'</b></td>'+
    '</tr>').join('')+'</tbody></table></div>'+
    '<p class="note" style="margin-top:8px">합이 낮을수록 1등 · 동점이면 제출 시간 합이 빠른 사람이 위</p>';
}

function renderGame(){
  const g=currentGame();
  const phase=g.phase||'idle';
  const total=totalRoundsOf(g);
  $('#roundTxt').textContent = g.round? g.round : '-';
  if($('#roundTotal')) $('#roundTotal').textContent=total;
  if($('#roundTag')) $('#roundTag').textContent=total+'라운드';
  const pt=$('#phaseTxt');
  pt.className='phasepill'+(phase==='memorize'?' mem':phase==='pick'?' pick':(phase==='roundResult'||phase==='finalResult')?' res':'');
  pt.textContent = ({idle:'대기',memorize:'카드 공개',pick:'위치 선택',roundResult:'라운드 결과',finalResult:'최종 결과'})[phase]||'대기';
  const hint=$('#gHint');
  hint.textContent = ({
    idle:'방장이 게임을 시작하면 모두 함께 시작해요',
    memorize:'지금 16장이 공개돼 있어요 · 위치 라벨(A~P)과 함께 외우세요',
    pick:'공유 카드 3장 + 내가 고른 2칸 = 5장 포커 패 · 2칸을 골라 제출하세요',
    roundResult:'정답 16장 공개 · 내가 고른 칸은 초록으로 표시됩니다',
    finalResult:total+'라운드 최종 순위예요'
  })[phase]||'';
  renderShared(g);
  renderBoard(g);
  renderActions(g);
  renderResult(g);
  renderRoster(g);
  renderStandings(g);
  syncPracticeBtn();
  gameLoopUI();
}

function renderAll(){
  applyRole();
  renderPanel();
  renderGame();
  renderTele();
  renderClimb();
  renderHome();
  refreshShareUrl();
}

/* ---------- 타이머 / 진행 ---------- */
function gameLoopUI(){
  teleLoopUI();
  const g=currentGame();
  const phase=g.phase||'idle';
  let dur=0;
  if(phase==='memorize') dur=g.memorizeMs||MEMORIZE_MS;
  else if(phase==='pick') dur=g.pickMs||DEFAULT_PICK_MS;
  const tm=$('#timerTxt'), bar=$('#phaseBar');
  if(!tm) return;
  if(dur>0){
    const left=Math.max(0,dur-(Date.now()-phaseT0));
    tm.textContent=(left/1000).toFixed(1);
    tm.className='tm'+(left<5000?' hot':left<12000?' warn':'');
    bar.style.width=clamp(left/dur*100,0,100)+'%';
    bar.className=left<=5000?'warn':'';
  } else {
    tm.textContent = phase==='idle' ? '--' : '—';
    tm.className='tm';
    bar.style.width = phase==='idle' ? '0%' : '100%';
    bar.className='';
  }
}

function applyGameTiming(g){
  if(!g) return;
  const key=(g.round||0)+'|'+g.phase+'|'+(g.phaseId||'');
  if(key!==phaseKey){
    const prev=phaseKey;
    phaseKey=key;
    phaseT0=Date.now()-(Number(g.phaseElapsedMs)||0);
    if(g.phase==='memorize'){
      myPick=[]; myPickRound=g.round||0; savePick();
    } else if(g.phase==='pick' && myPickRound!==(g.round||0)){
      myPickRound=g.round||0;
      myPick=loadPick(myPickRound);
    }
    if(g.phase==='memorize'){ $('#modal').classList.remove('show'); }
    /* 멀티 게임이 시작되면 열려 있던 연습게임은 닫는다 */
    if((g.phase==='memorize'||g.phase==='pick') && PG){
      closePractice();
      toast('방장이 게임을 시작해서 연습을 닫았어요');
    }
    if(g.phase && g.phase!=='idle' && view!=='game' && !PG && !isExitModalOpen() && (prev || g.phase==='memorize' || g.phase==='pick')){ setView('game', true); }
    if(prev){
      if(g.phase==='pick') phaseSound();
      if(g.phase==='roundResult') phaseSound();
      if(g.phase==='finalResult'){ /* 소리는 goFinal에서 */ }
    }
  } else if(g.phaseElapsedMs!=null){
    const local=Date.now()-phaseT0;
    if(Math.abs(local-g.phaseElapsedMs)>1500) phaseT0=Date.now()-g.phaseElapsedMs;
  }
}

function savePick(){
  try{ sessionStorage.setItem('bg_pick_'+room+'_'+(myPickRound||0),JSON.stringify(myPick)); }catch(e){}
}
function loadPick(round){
  try{
    const v=JSON.parse(sessionStorage.getItem('bg_pick_'+room+'_'+(round||0))||'[]');
    if(Array.isArray(v)) return v.filter(n=>Number.isInteger(n)&&n>=0&&n<16).slice(0,2);
  }catch(e){}
  return [];
}

/* ---------- 게임 조작 ---------- */
$('#board').addEventListener('click',e=>{
  const cell=e.target.closest('.cell'); if(!cell) return;
  const g=currentGame();
  if(g.phase!=='pick'||!canIPick()||isSubmitted()) return;
  const idx=parseInt(cell.dataset.idx,10);
  if(!Number.isInteger(idx)) return;
  const at=myPick.indexOf(idx);
  if(at>=0){ myPick.splice(at,1); }
  else{
    if(myPick.length>=2) myPick.shift();
    myPick.push(idx);
  }
  myPickRound=g.round||0;
  savePick(); boardSig=''; renderBoard(g); renderActions(g);
  blip(760,0.05,'sine',0.05);
});

$('#gacts').addEventListener('click',e=>{
  const rb=e.target.closest('[data-rounds]');
  if(rb){ setTotalRounds(rb.dataset.rounds); return; }
  const b=e.target.closest('[data-act]'); if(!b) return;
  const act=b.dataset.act;
  if(act==='start') startGame();
  else if(act==='skip'){ if(hasHostRights) goPick(); }
  else if(act==='submit') submitPick();
  else if(act==='deadline') hostDeadlineNow();
  else if(act==='next') nextRound();
  else if(act==='pushRank') pushToRoulette('rank');
  else if(act==='pushEven') pushToRoulette('even');
  else if(act==='reset') resetGame();
});

let submitTimers=[];
function submitPick(){
  const g=currentGame();
  if(g.phase!=='pick'){ toast('지금은 선택 시간이 아니에요'); return; }
  if(!canIPick()){ toast('이번 라운드 참가자가 아니에요'); return; }
  if(myPick.length!==2){ toast('2칸을 골라 주세요'); return; }
  if(isSubmitted()) return;
  const pick=[myPick[0],myPick[1]];
  if(hasHostRights) hostOnSubmit({pid:CID,pick:pick});
  publish(TOPIC.msg,{t:'sub',room,pid:CID,pick,pickRound:g.round,at:Date.now()},{qos:1});
  [700,1800].forEach((ms,i)=>submitTimers.push(setTimeout(()=>{
    if(currentGame().phase==='pick' && !isSubmitted()){
      publish(TOPIC.msg,{t:'sub',room,pid:CID,pick,pickRound:currentGame().round,at:Date.now()},{qos:1});
    }
  },ms)));
  toast('제출했어요 · 확정됩니다');
  actsSig=''; renderActions(currentGame());
}

/* ---------- host tick ---------- */
let lastLightPub=0;
function hostTick(){
  teleHostTick();
  if(!hasHostRights||!HG) return;
  const el=Date.now()-HG.phaseStartAt;
  if(HG.phase==='memorize' && el>=HG.memorizeMs){ goPick(); return; }
  if(HG.phase==='pick' && el>=HG.pickMs){ goResult(); return; }
  if((HG.phase==='memorize'||HG.phase==='pick') && Date.now()-lastLightPub>1000){
    lastLightPub=Date.now();
    pubState(true);
  }
}

/* =====================================================================
   포커 족보 안내
   ===================================================================== */
const ODDS=[
  {n:'스트레이트 플러시', d:'같은 무늬 5장이 연속 · A·K·Q·J·10이면 로열 플러시', c:['As','Ks','Qs','Js','10s']},
  {n:'포카드',          d:'같은 숫자 4장', c:['7s','7h','7d','7c','As']},
  {n:'풀하우스',        d:'같은 숫자 3장 + 다른 숫자 2장', c:['Ks','Kh','Kd','4c','4s']},
  {n:'플러시',          d:'같은 무늬 5장 (숫자는 상관없어요)', c:['Ah','Jh','9h','6h','3h']},
  {n:'스트레이트',      d:'숫자 5장이 연속 · A-2-3-4-5 백스트레이트도 포함', c:['As','Kd','Qh','Jc','10s']},
  {n:'트리플',          d:'같은 숫자 3장', c:['5s','5h','5d','Kc','9s']},
  {n:'투페어',          d:'같은 숫자 2장이 두 쌍', c:['Js','Jd','8h','8c','2s']},
  {n:'원페어',          d:'같은 숫자 2장', c:['10s','10d','Ah','7c','3s']},
  {n:'하이카드',        d:'아무 조합도 없으면 가장 높은 카드로', c:['As','Qd','9h','6c','3s']}
];
function renderOdds(){
  const el=$('#oddsList'); if(!el) return;
  el.innerHTML=ODDS.map((o,i)=>
    '<div class="oddsrow'+(i===0?' top':'')+'">'+
      '<span class="ono">'+(i+1)+'</span>'+
      '<div class="obody"><div class="oname">'+esc(o.n)+'</div><div class="odesc">'+esc(o.d)+'</div></div>'+
      '<div class="ocards">'+o.c.map(c=>miniCard(c,false)).join('')+'</div>'+
    '</div>').join('');
}
function openOdds(){ renderOdds(); const m=$('#odds'); if(m) m.classList.add('show'); }
function closeOdds(){ const m=$('#odds'); if(m) m.classList.remove('show'); }

/* =====================================================================
   연습게임 — 내 브라우저에서만 돌아요 (방 상태에 영향 없음)
   ===================================================================== */
let PG=null, pgIval=null;
function practiceBlocked(){
  const ph=(S.game&&S.game.phase)||'idle';
  return ph==='memorize'||ph==='pick'||ph==='roundResult';
}
function syncPracticeBtn(){
  const b=$('#openPractice'); if(!b) return;
  const blocked=practiceBlocked();
  b.classList.toggle('dim',blocked);
  b.title=blocked?'게임이 진행 중일 때는 연습할 수 없어요':'혼자 1판 연습해 보기';
}
function practiceMemoMs(){
  return (S.game&&S.game.memorizeMs)||(HG&&HG.memorizeMs)||MEMORIZE_MS;
}
function openPractice(){
  if(practiceBlocked()){ toast('게임이 진행 중일 때는 연습할 수 없어요 · 게임이 끝난 뒤에 눌러 주세요'); return; }
  const deck=newDeck();
  PG={ phase:'memorize', memorizeMs:practiceMemoMs(), pickMs:PICK_MS, phaseStartAt:Date.now(),
       grid:deck.slice(0,16), shared:deck.slice(16,19), pick:[], result:null };
  const m=$('#practice'); if(m) m.classList.add('show');
  renderPractice();
  clearInterval(pgIval); pgIval=setInterval(pgTick,120);
  blip(680,0.1,'sine',0.05);
}
function closePractice(){
  clearInterval(pgIval); pgIval=null; PG=null;
  const m=$('#practice'); if(m) m.classList.remove('show');
}
function pgTick(){
  if(!PG){ closePractice(); return; }
  if(PG.phase==='memorize' && Date.now()-PG.phaseStartAt>=PG.memorizeMs){
    PG.phase='pick'; PG.phaseStartAt=Date.now(); PG.pick=[];
    phaseSound(); renderPractice(); return;
  }
  if(PG.phase==='pick' && Date.now()-PG.phaseStartAt>=PG.pickMs){ pgFinish(true); return; }
  updatePgTimer();
}
function updatePgTimer(){
  const tm=$('#pgTm'), bar=$('#pgBar');
  if(!PG||!tm) return;
  const dur = PG.phase==='memorize'?PG.memorizeMs : PG.phase==='pick'?PG.pickMs : 0;
  if(!dur){ tm.textContent=PG.phase==='result'?'—':'--'; tm.className='pgtm'; if(bar) bar.style.width='100%'; return; }
  const left=Math.max(0,dur-(Date.now()-PG.phaseStartAt));
  tm.textContent=(left/1000).toFixed(1);
  tm.className='pgtm'+(left<5000?' hot':'');
  if(bar){ bar.style.width=clamp(left/dur*100,0,100)+'%'; bar.className=left<=5000?'warn':''; }
}
function pgFinish(timeout){
  if(!PG||PG.phase!=='pick') return;
  const pick=PG.pick.slice(0,2);
  const myCards = pick.length===2 ? PG.shared.concat([PG.grid[pick[0]],PG.grid[pick[1]]]) : null;
  const mine = myCards ? evaluateHand(myCards) : null;
  let best=null, bestPick=null, bestCards=null;
  for(let a=0;a<16;a++) for(let b=a+1;b<16;b++){
    const cards=PG.shared.concat([PG.grid[a],PG.grid[b]]);
    const ev=evaluateHand(cards);
    if(!best || handCmp(ev,best)<0){ best=ev; bestPick=[a,b]; bestCards=cards; }
  }
  PG.phase='result';
  PG.result={ timeout:!!timeout, pick, mine, myCards, best, bestPick, bestCards,
              el: timeout?PG.pickMs:clamp(Date.now()-PG.phaseStartAt,0,PICK_MS) };
  renderPractice();
  if(mine && handCmp(mine,best)===0){ winSound(); confettiBurst(); }
  else if(mine) blip(520,0.16,'triangle',0.06);
  else blip(300,0.2,'sine',0.06);
}
function renderPractice(){
  if(!PG) return;
  const ph=PG.phase, r=PG.result;
  const pill=$('#pgPhase');
  pill.textContent = ph==='memorize'?'카드 공개' : ph==='pick'?'위치 선택' : '연습 결과';
  pill.className='pgphase'+(ph==='pick'?' pick':ph==='result'?' res':'');

  const hint=$('#pgHint');
  hint.textContent = ph==='memorize'
      ? ('16장이 '+Math.round(PG.memorizeMs/1000)+'초 동안 공개돼요 · 위치 라벨(A~P)과 함께 외우세요')
      : ph==='pick' ? '공유 카드 3장 + 내가 고른 2칸 = 5장 · 2칸을 골라 제출하세요'
      : '내가 만든 패와 16장 중 가능한 최고 족보를 비교해 봐요';

  const sh=$('#pgShared');
  if(ph==='memorize'){
    sh.innerHTML='<div class="sharednote">공유 카드 3장은 <b>'+Math.round(PG.memorizeMs/1000)+'초 뒤</b> 공개됩니다</div>';
  } else {
    sh.innerHTML=PG.shared.map((c,i)=>'<div class="slot"><div class="lab">공유 '+(i+1)+'</div>'+faceHTML(cardStr(c))+'</div>').join('');
  }

  const showFaces = ph==='memorize'||ph==='result';
  let html='';
  for(let i=0;i<16;i++){
    const sel = ph==='pick' && PG.pick.includes(i);
    const isBest = ph==='result' && r && r.bestPick && r.bestPick.includes(i);
    const isMine = ph==='result' && r && r.pick.includes(i);
    const cls='cell'+(ph==='pick'?' pickable':'')+(sel?' sel':'')+(isMine?' mine':'')+(isBest?' bestcell':'');
    const face = showFaces ? faceHTML(cardStr(PG.grid[i])) : backHTML();
    html+='<button class="'+cls+'" data-pidx="'+i+'" '+(ph==='pick'?'':'disabled')+'>'+
      '<span class="lbl">'+LABELS[i]+'</span>'+face+
      (isMine?'<span class="mark">내 선택</span>':(isBest?'<span class="mark best">최고</span>':''))+
    '</button>';
  }
  $('#pgBoard').innerHTML=html;

  const acts=$('#pgActs');
  if(ph==='memorize'){
    acts.innerHTML='<span class="grow">외울 시간이 끝나면 자동으로 뒤집혀요</span>'+
      '<button class="btn ghost" data-pg="skip">바로 넘기기</button>';
  } else if(ph==='pick'){
    acts.innerHTML='<span class="grow">고른 칸 <b>'+PG.pick.length+'</b>/2'+
        (PG.pick.length===2?(' · '+PG.pick.map(i=>LABELS[i]).join(' · ')):'')+'</span>'+
      '<button class="btn primary" data-pg="submit"'+(PG.pick.length===2?'':' disabled')+'>제출</button>';
  } else {
    acts.innerHTML='<button class="btn mint" data-pg="again">한 번 더</button>'+
      '<button class="btn ghost" data-pg="close">닫기</button>';
  }

  const rw=$('#pgResult');
  if(ph!=='result'||!r){ rw.classList.add('hide'); rw.innerHTML=''; updatePgTimer(); return; }
  rw.classList.remove('hide');
  const rows=[];
  if(r.mine){
    rows.push('<div class="pgrow"><span class="lab2">내 패</span>'+
      '<span class="pcards">'+r.myCards.map(c=>miniCard(cardStr(c),false)).join('')+'</span>'+
      '<span class="hname">'+esc(r.mine.name)+' · '+r.pick.map(i=>LABELS[i]).join('·')+'</span></div>');
  } else {
    rows.push('<div class="pgrow"><span class="lab2">내 패</span><span class="hname">시간 안에 2칸을 고르지 못했어요</span></div>');
  }
  rows.push('<div class="pgrow best"><span class="lab2">최고 족보</span>'+
    '<span class="pcards">'+(r.bestCards||[]).map(c=>miniCard(cardStr(c),true)).join('')+'</span>'+
    '<span class="hname">'+esc(r.best?r.best.name:'—')+' · '+(r.bestPick||[]).map(i=>LABELS[i]).join('·')+'</span></div>');
  let cmp;
  if(!r.mine) cmp='<div class="pgcmp bad">제출하지 못하면 실제 게임에서는 라운드 최하위가 돼요.</div>';
  else if(handCmp(r.mine,r.best)===0) cmp='<div class="pgcmp good">🎉 16장 중 가능한 최고 족보와 같은 패예요! 실제 게임에서는 같은 패면 더 빨리 제출한 사람이 위예요.</div>';
  else cmp='<div class="pgcmp bad">최고 족보보다 낮아요 · 정답 16장 안에 더 좋은 2칸이 있었어요.</div>';
  rw.innerHTML='<h4>연습 결과 · 1라운드 <span style="font-weight:700;color:var(--dim2);font-size:11px">'+
      (r.timeout?'시간 종료':'제출 '+(r.el/1000).toFixed(1)+'초')+'</span></h4>'+rows.join('')+cmp;
  updatePgTimer();
}

$('#openOdds').onclick=openOdds;
$('#oddsClose').onclick=closeOdds;
$('#oddsOk').onclick=closeOdds;
$('#odds').addEventListener('click',e=>{ if(e.target.id==='odds') closeOdds(); });
$('#openPractice').onclick=openPractice;
$('#pgClose').onclick=closePractice;
$('#practice').addEventListener('click',e=>{ if(e.target.id==='practice') closePractice(); });
$('#pgBoard').addEventListener('click',e=>{
  const cell=e.target.closest('.cell'); if(!cell||!PG||PG.phase!=='pick') return;
  const i=parseInt(cell.dataset.pidx,10); if(!Number.isInteger(i)) return;
  const at=PG.pick.indexOf(i);
  if(at>=0) PG.pick.splice(at,1);
  else { if(PG.pick.length>=2) PG.pick.shift(); PG.pick.push(i); }
  blip(760,0.05,'sine',0.05);
  renderPractice();
});
$('#pgActs').addEventListener('click',e=>{
  const b=e.target.closest('[data-pg]'); if(!b) return;
  const a=b.dataset.pg;
  if(a==='skip'){ if(PG&&PG.phase==='memorize'){ PG.phase='pick'; PG.phaseStartAt=Date.now(); PG.pick=[]; renderPractice(); } }
  else if(a==='submit') pgFinish(false);
  else if(a==='again') openPractice();
  else if(a==='close') closePractice();
});
document.addEventListener('keydown',e=>{
  if(e.key!=='Escape') return;
  closeCloseRoomModal();
  closeOdds();
  if(PG) closePractice();
});

/* ---------- 시작 ---------- */
function boot(){
  const hintIdx=idxFor((params.get('b')||'').toLowerCase());
  startIdx=hintIdx>=0?hintIdx:0;
  liveIdx=startIdx;

  renderDiag();
  applyRole();
  setView('home', true);
  $('#roomCodeTxt').textContent=room||'------';
  $('#nickIn').value=MYNAME||'';
  $('#joinCode').value=room||'';
  renderGame();
  renderHome();

  if(room){
    const invited=room;
    const savedHost=hostTokenFor(invited);
    if(isRoomClosed(invited)){
      room=''; S.room=''; inRoom=false;
      $('#joinCode').value='';
      try{ history.replaceState(null,'',location.pathname); }catch(e){}
      renderHome(); showRecent();
      showClosedNote(invited,'이미 종료된 방이에요');
      $('#nickIn').value=MYNAME||'';
      setTimeout(()=>toast('이미 종료된 방이에요 · 새 방을 만들어 주세요',4200),200);
      setTimeout(()=>$('#nickIn').focus(),300);
    } else if(savedHost || MYNAME){
      MYNAME=MYNAME||'방장';
      enterRoom(invited,false);
    } else {
      room=''; S.room=''; inRoom=false;
      $('#joinCode').value=invited;
      renderHome();
      setTimeout(()=>$('#nickIn').focus(),300);
      toast('닉네임을 입력하고 입장을 눌러 주세요');
    }
  } else {
    showRecent();
    setTimeout(()=>$('#nickIn').focus(),250);
  }

  setInterval(()=>{ gameLoopUI(); hostTick(); },250);
  setInterval(()=>{ renderHistory(); },20000);
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden) return;
    if(spinning && spinState && Date.now()-spinState.t0>=spinState.dur){
      rotation=spinState.to; drawWheel();
      finishSpin({sid:spinState.sid,to:spinState.to,winner:spinState.winner});
    }
    if(joined&&client&&client.connected){
      lastHostMsgAt=Date.now(); brokerHops=0;
      publish(TOPIC.msg,{t:'hello',cid:CID,name:MYNAME||'참가자',host:hasHostRights});
      if(hasHostRights) pubState(); else askSync();
    }
    gameLoopUI();
  });
  window.addEventListener('beforeunload',()=>{
    try{
      if(client&&client.connected){
        client.publish(TOPIC.msg,JSON.stringify({t:'bye',cid:CID}),{qos:0});
      }
    }catch(e){}
  });
}
boot();

/* =====================================================================
   취향 텔레파시 (주인공 맞추기 · 10문항 · 점수 비율 룰렛)
   ===================================================================== */
const TELE_QUESTIONS = [
  { q:'중국집 최애 메뉴는?', a:'짜장면', ea:'🍜', b:'짬뽕', eb:'🍲' },
  { q:'탕수육 먹는 스타일은?', a:'부먹', ea:'🥣', b:'찍먹', eb:'🥢' },
  { q:'카페 가면 무조건?', a:'아이스 아메리카노', ea:'🧊', b:'따뜻한 아메리카노', eb:'☕' },
  { q:'치킨 한 마리 시킨다면?', a:'후라이드', ea:'🍗', b:'양념치킨', eb:'🌶️' },
  { q:'여름 냉면 고른다면?', a:'물냉면', ea:'🥣', b:'비빔냉면', eb:'🥗' },
  { q:'길거리 붕어빵 취향은?', a:'팥붕어빵', ea:'🫘', b:'슈크림붕어빵', eb:'🍮' },
  { q:'민트초코에 대한 생각은?', a:'민초 호! 좋아함', ea:'🌿', b:'민초 불호! 치약맛', eb:'🙅' },
  { q:'휴가 떠난다면 어디로?', a:'바다', ea:'🏖️', b:'산·계곡', eb:'⛰️' },
  { q:'내 생활 리듬은?', a:'아침형 인간', ea:'☀️', b:'밤형 올빼미', eb:'🦉' },
  { q:'회식·모임 술 취향은?', a:'소주', ea:'🍶', b:'맥주', eb:'🍺' },
  { q:'반려동물 키운다면?', a:'강아지', ea:'🐶', b:'고양이', eb:'🐱' },
  { q:'계절 고르자면?', a:'여름', ea:'🌴', b:'겨울', eb:'❄️' },
  { q:'떡볶이 떡 취향은?', a:'쫀득 밀떡', ea:'🍡', b:'말랑 쌀떡', eb:'🍚' },
  { q:'라면 면발 취향은?', a:'꼬들꼬들한 면', ea:'🍜', b:'부드러운 퍼진 면', eb:'🫕' },
  { q:'친구와 급한 연락은?', a:'바로 전화', ea:'📞', b:'카톡·문자', eb:'💬' },
  { q:'여행 스타일은?', a:'분 단위 계획형(J)', ea:'📋', b:'발길 닿는 즉흥형(P)', eb:'🎒' },
  { q:'영화관 팝콘 맛은?', a:'달콤 카라멜', ea:'🍿', b:'고소 오리지널', eb:'🧈' },
  { q:'주말 쉬는 방식은?', a:'이불 속 집콕', ea:'🛋️', b:'밖에 나가 놀기', eb:'🚶' },
  { q:'혼밥 난이도는?', a:'혼밥 완전 가능', ea:'🍱', b:'누군가와 같이', eb:'👥' },
  { q:'삼겹살 vs 목살?', a:'기름진 삼겹살', ea:'🥓', b:'담백한 목살', eb:'🥩' },
  { q:'피자 도우 취향은?', a:'바삭 씬 도우', ea:'🍕', b:'폭신 오리지널', eb:'🧀' },
  { q:'김치찌개에 넣는다면?', a:'돼지고기', ea:'🐷', b:'참치', eb:'🐟' },
  { q:'출퇴근길에 주로?', a:'음악 듣기', ea:'🎧', b:'유튜브·영상', eb:'📱' },
  { q:'단톡방 알림 설정은?', a:'알림 켜둠', ea:'🔔', b:'조용히 무음', eb:'🔕' },
  { q:'아침 식사 스타일은?', a:'무조건 챙겨 먹음', ea:'🍚', b:'아침은 패스', eb:'💨' },
  { q:'노래방 가면?', a:'분위기 업! 댄스·신나는 곡', ea:'🎤', b:'감성 발라드', eb:'🎶' },
  { q:'사진 찍을 때?', a:'풍경·음식 위주', ea:'📸', b:'셀카·인물 위주', eb:'🤳' },
  { q:'돈 쓸 때 스타일은?', a:'가성비 꼼꼼 비교', ea:'🧮', b:'마음에 들면 바로 결제', eb:'💳' },
  { q:'복권 1등 되면?', a:'조용히 비밀 유지', ea:'🤫', b:'가족에겐 바로 말함', eb:'🗣️' },
  { q:'초능력을 고른다면?', a:'투명인간', ea:'👻', b:'순간이동', eb:'⚡' },
  { q:'비 오는 날 더 땡기는 건?', a:'김치전·파전', ea:'🥞', b:'따끈한 국물', eb:'🍲' },
  { q:'카레 먹을 때?', a:'다 비벼 먹기', ea:'🍛', b:'떠서 찍어 먹기', eb:'🥄' }
];

function currentTele(){ return (S.tele && S.tele.phase) ? S.tele : { phase:'idle', qCount:10, pickMs:TELE_PICK_MS, starPid:'' }; }
function teleQCount(t){ return clamp(parseInt((t&&t.qCount)||10,10)||10, 3, 20); }
function teleStarPid(t){
  const pid = (t&&t.starPid) || (TP&&TP.starPid) || '';
  if(pid && S.players.some(p=>p.id===pid)) return pid;
  return (S.players[0]&&S.players[0].id) || CID || '';
}
function teleEnsureInit(){
  if(!TP){
    TP={ phase:'idle', qCount:10, pickMs:TELE_PICK_MS, starPid:teleStarPid(null),
         questions:[], qIdx:-1, phaseId:'', phaseStartAt:0, roundPids:[], picks:{}, scores:{}, history:[] };
  } else if(!TP.starPid || !S.players.some(p=>p.id===TP.starPid)){
    TP.starPid=teleStarPid(TP);
  }
}
function telePublic(){
  teleEnsureInit();
  const qCount=teleQCount(TP);
  if(!TP || TP.phase==='idle'){
    return { phase:'idle', qCount, pickMs:TP.pickMs||TELE_PICK_MS, starPid:teleStarPid(TP), scores:{}, history:[] };
  }
  const curQ=TP.questions[TP.qIdx]||null;
  const reveal=(TP.phase==='reveal'||TP.phase==='final');
  return {
    phase: TP.phase,
    qCount,
    qIdx: TP.qIdx,
    pickMs: TP.pickMs||TELE_PICK_MS,
    starPid: TP.starPid,
    phaseId: TP.phaseId,
    phaseElapsedMs: clamp(Date.now()-TP.phaseStartAt, 0, 1000*60*60),
    roundPids: TP.roundPids.slice(),
    question: curQ,
    submittedPids: Object.keys(TP.picks||{}),
    picks: reveal ? Object.assign({}, TP.picks) : null,
    lastResult: (TP.phase==='reveal' && TP.history.length) ? TP.history[TP.history.length-1] : null,
    scores: Object.assign({}, TP.scores),
    history: TP.history.slice()
  };
}
function setTeleHero(pid){
  if(!hasHostRights) return;
  teleEnsureInit();
  if(TP.phase!=='idle'){ toast('진행 중에는 주인공을 바꿀 수 없어요'); return; }
  if(!S.players.some(p=>p.id===pid)) return;
  TP.starPid=pid;
  pubState();
  const nm=(playerById(pid)||{}).name||'참가자';
  toast('주인공을 '+nm+' 님으로 정했어요');
}
function setTeleCount(n){
  if(!hasHostRights) return;
  teleEnsureInit();
  if(TP.phase!=='idle'){ toast('진행 중에는 질문 수를 바꿀 수 없어요'); return; }
  TP.qCount=clamp(parseInt(n,10)||10, 3, 20);
  pubState();
}
function startTele(){
  if(!hasHostRights) return;
  teleEnsureInit();
  if(S.players.length<2){ toast('2명 이상 모여야 시작할 수 있어요'); return; }
  const star=teleStarPid(TP);
  if(!star){ toast('주인공을 지정해 주세요'); return; }
  const qCount=teleQCount(TP);
  const pool=TELE_QUESTIONS.slice();
  for(let i=pool.length-1;i>0;i--){ const j=rndint(i+1); [pool[i],pool[j]]=[pool[j],pool[i]]; }
  TP={
    phase:'idle',
    qCount,
    pickMs:TP.pickMs||TELE_PICK_MS,
    starPid:star,
    questions:pool.slice(0, Math.min(qCount, pool.length)),
    qIdx:-1,
    phaseId:'',
    phaseStartAt:0,
    roundPids:S.players.map(p=>p.id),
    picks:{},
    scores:Object.fromEntries(S.players.map(p=>[p.id,0])),
    history:[]
  };
  TP.qCount=TP.questions.length;
  teleStartQuestion(0);
}
function teleStartQuestion(idx){
  if(!hasHostRights||!TP) return;
  TP.qIdx=idx;
  TP.phase='pick';
  TP.phaseId=uid(6);
  TP.phaseStartAt=Date.now();
  TP.picks={};
  S.viewPing={v:'telepathy', ts:Date.now()};
  pubState(); phaseSound();
}
function teleHostOnPick(m){
  if(!hasHostRights||!TP||TP.phase!=='pick') return;
  if(m.qIdx!==TP.qIdx) return;
  if(m.choice!=='A' && m.choice!=='B') return;
  const pid=String(m.pid||m.cid||'');
  if(!pid || !TP.roundPids.includes(pid)) return;
  if(TP.picks[pid]) return;
  TP.picks[pid]=m.choice;
  const allDone=TP.roundPids.every(id=>!!TP.picks[id]);
  if(allDone){ teleReveal(); return; }
  pubState();
}
function teleReveal(){
  if(!hasHostRights||!TP||TP.phase!=='pick') return;
  const cur=TP.questions[TP.qIdx];
  const starPick=TP.picks[TP.starPid]||'';
  const aPids=[], bPids=[], matchedPids=[];
  TP.roundPids.forEach(pid=>{
    const c=TP.picks[pid];
    if(c==='A') aPids.push(pid);
    else if(c==='B') bPids.push(pid);
    if(pid!==TP.starPid && starPick && c===starPick){
      TP.scores[pid]=(TP.scores[pid]||0)+1;
      matchedPids.push(pid);
    }
  });
  TP.history.push({
    idx:TP.qIdx, q:cur.q, a:cur.a, ea:cur.ea, b:cur.b, eb:cur.eb,
    starPick, aPids, bPids, matchedPids
  });
  TP.phase='reveal';
  TP.phaseId=uid(6);
  TP.phaseStartAt=Date.now();
  pubState(); phaseSound();
}
function teleNext(){
  if(!hasHostRights||!TP) return;
  if(TP.qIdx+1 >= TP.qCount){ teleFinal(); return; }
  teleStartQuestion(TP.qIdx+1);
}
function teleFinal(){
  if(!hasHostRights||!TP) return;
  TP.phase='final';
  TP.phaseId=uid(6);
  TP.phaseStartAt=Date.now();
  pubState(); winSound(); confettiBurst();
}
function teleReset(){
  if(!hasHostRights) return;
  const keepStar=teleStarPid(TP);
  const keepCount=teleQCount(TP);
  TP={ phase:'idle', qCount:keepCount, pickMs:TELE_PICK_MS, starPid:keepStar,
       questions:[], qIdx:-1, phaseId:'', phaseStartAt:0, roundPids:[], picks:{}, scores:{}, history:[] };
  pubState();
  toast('취향 텔레파시를 초기화했어요');
}
function telePick(choice){
  const t=currentTele();
  if(t.phase!=='pick'){ toast('지금은 선택 시간이 아니에요'); return; }
  if(!(t.roundPids||[]).includes(CID)){ toast('이번 게임 참가자가 아니에요'); return; }
  if((t.submittedPids||[]).includes(CID) || (myTeleQ===t.qIdx && myTelePick)){ toast('이미 선택했어요'); return; }
  myTeleQ=t.qIdx; myTelePick=choice;
  if(hasHostRights) teleHostOnPick({pid:CID, qIdx:t.qIdx, choice});
  publish(TOPIC.msg,{t:'telePick', room, pid:CID, qIdx:t.qIdx, choice, at:Date.now()},{qos:1});
  renderTele();
  blip(820,0.06,'sine',0.05);
}
function telePushToRoulette(mode){
  if(!hasHostRights) return;
  const t=currentTele();
  const pids=(t.roundPids&&t.roundPids.length) ? t.roundPids : S.players.map(p=>p.id);
  const star=t.starPid||'';
  const scores=t.scores||{};
  const nonStar=pids.filter(pid=>pid!==star).map(pid=>{
    const p=playerById(pid)||{name:'참가자',color:PALETTE[0]};
    return { id:pid, name:p.name, color:p.color, score:Number(scores[pid]||0) };
  }).sort((a,b)=>b.score-a.score);
  if(!nonStar.length){ toast('룰렛에 넣을 참가자가 없어요'); return; }
  let list=nonStar;
  let msg='';
  if(mode==='ratio'){
    const pos=nonStar.filter(x=>x.score>0);
    if(!pos.length){
      list=nonStar.map(x=>({...x, weight:1}));
      msg='모두 0점이라 균등 1배로 룰렛에 넣었어요';
    } else {
      list=pos.map(x=>({...x, weight:x.score}));
      const zeroCnt=nonStar.length-pos.length;
      msg=zeroCnt>0 ? ('점수 비율대로 룰렛에 넣었어요 (0점 '+zeroCnt+'명 제외)') : '누적 점수 비율 그대로 룰렛에 넣었어요';
    }
  } else {
    list=nonStar.map(x=>({...x, weight:Math.max(1, x.score)}));
    msg='0점도 최소 1배로 맞춰서 룰렛에 넣었어요';
  }
  const used=new Set();
  S.spin=list.slice(0,MAX_PEOPLE).map((x,i)=>{
    let c=x.color;
    if(!c||used.has(c)) c=PALETTE.find(col=>!used.has(col))||PALETTE[i%PALETTE.length];
    used.add(c);
    return { id:x.id, name:x.name, color:c, weight:x.weight };
  });
  S.viewPing={v:'roulette', ts:Date.now()};
  pubState();
  setView('roulette', true);
  toast(msg, 3400);
}
function applyTeleTiming(t){
  if(!t) return;
  const key=(t.qIdx!=null?t.qIdx:-1)+'|'+t.phase+'|'+(t.phaseId||'');
  if(key!==telePhaseKey){
    const prev=telePhaseKey;
    telePhaseKey=key;
    telePhaseT0=Date.now()-(Number(t.phaseElapsedMs)||0);
    if(t.phase==='pick'){ myTeleQ=t.qIdx; myTelePick=''; }
    if(t.phase && t.phase!=='idle' && view!=='telepathy' && !PG && !isExitModalOpen() && (prev || t.phase==='pick')){ setView('telepathy', true); }
    if(prev && t.phase==='reveal') phaseSound();
  } else if(t.phaseElapsedMs!=null){
    const local=Date.now()-telePhaseT0;
    if(Math.abs(local-t.phaseElapsedMs)>1500) telePhaseT0=Date.now()-t.phaseElapsedMs;
  }
}
function teleLoopUI(){
  const t=currentTele();
  const phase=t.phase||'idle';
  const dur=(phase==='pick') ? (t.pickMs||TELE_PICK_MS) : 0;
  const tm=$('#tpTimerTxt'), bar=$('#tpBar');
  if(!tm||!bar) return;
  if(dur>0){
    const left=Math.max(0,dur-(Date.now()-telePhaseT0));
    tm.textContent=(left/1000).toFixed(1);
    tm.className='tm'+(left<4000?' hot':left<8000?' warn':'');
    bar.style.width=clamp(left/dur*100,0,100)+'%';
    bar.className=left<=4000?'warn':'';
  } else {
    tm.textContent=phase==='idle'?'--':'—';
    tm.className='tm';
    bar.style.width=phase==='idle'?'0%':'100%';
    bar.className='';
  }
}
let lastTeleLightPub=0;
function teleHostTick(){
  if(!hasHostRights||!TP||TP.phase!=='pick') return;
  const el=Date.now()-TP.phaseStartAt;
  if(el>=(TP.pickMs||TELE_PICK_MS)){ teleReveal(); return; }
  if(Date.now()-lastTeleLightPub>1000){ lastTeleLightPub=Date.now(); pubState(true); }
}
function renderTele(){
  const t=currentTele();
  const phase=t.phase||'idle';
  const qCount=teleQCount(t);
  const star=teleStarPid(t);
  const starName=(playerById(star)||{}).name||'주인공';
  if($('#tpQTxt')) $('#tpQTxt').textContent = (phase==='idle') ? '-' : (phase==='final' ? qCount : (t.qIdx+1));
  if($('#tpQTotal')) $('#tpQTotal').textContent=qCount;
  if($('#tpRoundTag')) $('#tpRoundTag').textContent=qCount+'문항';
  const pt=$('#tpPhaseTxt');
  if(pt){
    pt.className='phasepill'+(phase==='pick'?' pick':(phase==='reveal'||phase==='final')?' res':'');
    pt.textContent=({idle:'대기',pick:'선택 중',reveal:'결과 공개',final:'최종 결과'})[phase]||'대기';
  }
  const hint=$('#tpHint');
  if(hint){
    hint.textContent=({
      idle:'방장이 주인공을 지정하고 시작하면 '+qCount+'개 취향 질문을 차례대로 골라요',
      pick:'주인공('+starName+')과 같은 취향을 고르면 +1점!',
      reveal:'주인공('+starName+')과 같은 선택을 한 사람만 +1점을 얻었어요',
      final:qCount+'개 질문 최종 점수예요 · 점수 비율대로 룰렛을 돌려보세요'
    })[phase]||'';
  }

  const body=$('#tpBody'), acts=$('#tpActs');
  if(!body||!acts) return;
  const sig=phase+'|'+qCount+'|'+star+'|'+t.qIdx+'|'+S.players.map(p=>p.id+p.name).join(',')+'|'+(t.submittedPids||[]).join(',')+'|'+myTeleQ+'|'+myTelePick+'|'+(t.phaseId||'');
  if(sig!==tpSig){
    tpSig=sig;
    if(phase==='idle'){
    if(hasHostRights){
      const heroBtns=S.players.map(p=>{
        const on=p.id===star;
        return '<button class="tp-hbtn'+(on?' on':'')+'" data-tphero="'+esc(p.id)+'"><i style="background:'+esc(p.color||PALETTE[0])+'"></i>'+
          esc(p.name)+(on?' ⭐':'')+'</button>';
      }).join('');
      const cntChips=[5,10,15].map(n=>'<button class="rchip'+(qCount===n?' on':'')+'" data-tpcnt="'+n+'">'+n+'개</button>').join('');
      body.innerHTML=
        '<div class="setup"><h3>💘 주인공 지정 &amp; 설정</h3>'+
        '<p>방장이 고른 <b>주인공</b>과 같은 답을 고르면 <b>+1점</b>, 다르면 <b>0점</b>! 끝나면 점수 비율대로 룰렛에 들어가요.</p></div>'+
        '<div class="setrow" style="margin-top:10px">'+
          '<div class="setbox" style="flex:2 1 260px"><span class="setlab">⭐ 주인공 고르기 (현재: '+esc(starName)+')</span>'+
            '<div class="tp-heropick">'+(heroBtns||'<span class="selinfo">참가자를 기다리는 중…</span>')+'</div></div>'+
          '<div class="setbox" style="flex:1 1 140px"><span class="setlab">질문 수</span>'+
            '<div class="rchips">'+cntChips+'</div></div>'+
        '</div>';
      acts.innerHTML='<button class="btn primary wide" data-tpact="start" '+(S.players.length<2?'disabled':'')+'>'+(S.players.length<2?'2명 이상 모여야 시작해요':'💘 취향 텔레파시 시작 ('+qCount+'문항)')+'</button>';
    } else {
      body.innerHTML=
        '<div class="setup"><h3>💘 취향 텔레파시 대기 중</h3>'+
        '<p>현재 지정된 주인공은 <b>⭐ '+esc(starName)+'</b> 님이에요. 방장이 시작하면 '+qCount+'개 취향 질문이 차례로 뜹니다.</p></div>';
      acts.innerHTML='<span class="selinfo">방장이 시작할 때까지 기다려 주세요</span>';
    }
  } else if(phase==='pick'){
    const q=t.question||{q:'',a:'A',ea:'🅰️',b:'B',eb:'🅱️'};
    const donePids=t.submittedPids||[];
    const iDone=donePids.includes(CID) || (myTeleQ===t.qIdx && !!myTelePick);
    const myC=(myTeleQ===t.qIdx)?myTelePick:'';
    const dis=(iDone || !(t.roundPids||[]).includes(CID))?'disabled':'';
    body.innerHTML=
      '<div class="tp-qbox"><div class="tp-qsub">Q'+(t.qIdx+1)+' / '+qCount+'</div><h3 class="tp-qtitle">'+esc(q.q)+'</h3>'+
      '<div class="tp-hero-pill">⭐ 주인공: '+esc(starName)+(CID===star?' (나!)':'')+'</div></div>'+
      '<div class="tp-choices">'+
        '<button class="tp-opt'+(myC==='A'?' picked':'')+'" data-tppick="A" '+dis+'><span class="emo">'+esc(q.ea)+'</span><span class="lbl">'+esc(q.a)+'</span><span class="tag">'+(myC==='A'?'내 선택!':'A 선택')+'</span></button>'+
        '<button class="tp-opt'+(myC==='B'?' picked':'')+'" data-tppick="B" '+dis+'><span class="emo">'+esc(q.eb)+'</span><span class="lbl">'+esc(q.b)+'</span><span class="tag">'+(myC==='B'?'내 선택!':'B 선택')+'</span></button>'+
      '</div>';
    const doneCnt=donePids.length, totCnt=(t.roundPids||[]).length;
    acts.innerHTML=
      '<span class="selinfo grow">'+(iDone?'선택 완료! 다른 사람들을 기다리는 중 ('+doneCnt+'/'+totCnt+')':'둘 중 하나를 골라 주세요 ('+doneCnt+'/'+totCnt+'명 완료)')+'</span>'+
      (hasHostRights?'<button class="btn warn" data-tpact="deadline">지금 마감</button>':'');
  } else if(phase==='reveal'){
    const res=t.lastResult||{};
    const sp=res.starPick||'';
    const iAmStar=(CID===star);
    const iMatched=(res.matchedPids||[]).includes(CID);
    const banner= !sp
      ? '<div class="tp-resbanner miss">주인공 '+esc(starName)+' 님이 시간 내에 고르지 못해 전원 0점 처리됐어요</div>'
      : iAmStar
        ? '<div class="tp-resbanner">⭐ 내 선택은 <b>'+esc(sp==='A'?res.a:res.b)+'</b>! ('+(res.matchedPids||[]).length+'명이 통했어요)</div>'
        : iMatched
          ? '<div class="tp-resbanner">🎉 텔레파시 성공! 주인공과 같은 <b>'+esc(sp==='A'?res.a:res.b)+'</b> 선택 (+1점)</div>'
          : '<div class="tp-resbanner miss">아쉽! 주인공은 <b>'+esc(sp==='A'?res.a:res.b)+'</b>을 골랐어요 (+0점)</div>';
    const chipsOf=(pids)=> (pids||[]).map(pid=>{
      const nm=(playerById(pid)||{}).name||'참가자';
      const isH=pid===star, isM=(res.matchedPids||[]).includes(pid);
      return '<span class="tp-chip'+(isH?' hero':isM?' match':'')+'">'+esc(nm)+(isH?' ⭐':isM?' +1':'')+'</span>';
    }).join('') || '<span class="selinfo">없음</span>';
    body.innerHTML=banner+
      '<div class="tp-qbox" style="padding:13px 12px"><div class="tp-qsub">Q'+(t.qIdx+1)+' 결과</div><h3 class="tp-qtitle" style="font-size:18px">'+esc(res.q||'')+'</h3></div>'+
      '<div class="tp-choices">'+
        '<div class="tp-opt '+(sp==='A'?'herowin':sp?'dimmed':'')+'"><span class="emo">'+esc(res.ea||'')+'</span><span class="lbl">'+esc(res.a||'')+'</span>'+
          '<span class="tag">'+(sp==='A'?'⭐ 주인공 선택':'')+'</span><div class="tp-chips">'+chipsOf(res.aPids)+'</div></div>'+
        '<div class="tp-opt '+(sp==='B'?'herowin':sp?'dimmed':'')+'"><span class="emo">'+esc(res.eb||'')+'</span><span class="lbl">'+esc(res.b||'')+'</span>'+
          '<span class="tag">'+(sp==='B'?'⭐ 주인공 선택':'')+'</span><div class="tp-chips">'+chipsOf(res.bPids)+'</div></div>'+
      '</div>';
    const isLast=(t.qIdx+1>=qCount);
    acts.innerHTML=hasHostRights
      ? '<span class="selinfo grow">'+(isLast?'마지막 질문까지 끝났어요!':'다음 질문으로 넘어가세요')+'</span>'+
        '<button class="btn primary" data-tpact="next">'+(isLast?'최종 점수 보기':'다음 질문 ('+(t.qIdx+2)+'/'+qCount+')')+'</button>'
      : '<span class="selinfo">방장이 다음 화면으로 넘어가면 바로 시작해요</span>';
  } else if(phase==='final'){
    const pids=(t.roundPids&&t.roundPids.length)?t.roundPids:S.players.map(p=>p.id);
    const scores=t.scores||{};
    const nonStar=pids.filter(id=>id!==star).map(id=>({pid:id, name:(playerById(id)||{}).name||'참가자', sc:Number(scores[id]||0)}))
      .sort((a,b)=>b.sc-a.sc || a.name.localeCompare(b.name));
    const zeroCnt=nonStar.filter(x=>x.sc<=0).length;
    const rows=nonStar.map((x,i)=>{
      const medal=i===0?'🥇':i===1?'🥈':i===2?'🥉':(i+1)+'위';
      return '<div class="fbrow"><span class="p1">'+medal+'</span><div class="fbm"><span class="nm2">'+esc(x.name)+(x.pid===CID?' (나)':'')+'</span></div><span class="sc">'+x.sc+'점 <span>/ '+qCount+'</span></span></div>';
    }).join('');
    body.innerHTML=
      '<div class="tp-resbanner">🏆 취향 텔레파시 최종 결과 · 주인공 ⭐ '+esc(starName)+'</div>'+
      '<div class="finalbars">'+(rows||'<div class="pempty">참가자 점수가 없어요</div>')+'</div>'+
      (zeroCnt>0?'<p class="ghintline" style="margin-top:8px">0점인 '+zeroCnt+'명은 비율 0이라 기본 연동 시 제외돼요 (원하면 1배 보정 버튼 사용)</p>':'');
    acts.innerHTML=hasHostRights
      ? '<button class="btn good wide" data-tpact="pushRatio">🎡 점수 비율대로 룰렛에 넣기</button>'+
        (zeroCnt>0?'<button class="btn" data-tpact="pushMin1">0점도 최소 1배로</button>':'')+
        '<button class="btn" data-tpact="reset">새 게임</button>'
      : '<span class="selinfo">방장이 룰렛에 넣으면 자동으로 룰렛 화면으로 넘어가요</span>';
  }
  } /* end sig!==tpSig */

  /* 우측 참가자 & 누적 점수 */
  const rpids=(t.roundPids&&t.roundPids.length)?t.roundPids:S.players.map(p=>p.id);
  if($('#tpRosterCnt')) $('#tpRosterCnt').textContent=S.players.length+'명';
  if($('#tpRoster')){
    const doneSet=new Set(t.submittedPids||[]);
    $('#tpRoster').innerHTML=S.players.map(p=>{
      const isMe=p.id===CID, isStar=p.id===star;
      let st='대기', cls='';
      if(phase==='pick'){
        if(doneSet.has(p.id)){ st='선택 완료'; cls='done'; }
        else if(rpids.includes(p.id)){ st='고르는 중'; cls='wait'; }
      } else if(phase==='reveal'||phase==='final'){
        st=isStar?'주인공':((t.scores&&t.scores[p.id])||0)+'점';
        cls=isStar?'':'done';
      }
      return '<div class="rrow'+(isMe?' me':'')+'"><span class="dot" style="width:9px;height:9px;border-radius:50%;background:'+esc(p.color||PALETTE[0])+'"></span>'+
        '<span class="nm">'+esc(p.name)+(isStar?' ⭐':'')+(p.host?' 👑':'')+'</span><span class="st '+cls+'">'+st+'</span></div>';
    }).join('')||'<div class="pempty">참가자가 없어요</div>';
  }
  const sw=$('#tpStandWrap'), sc=$('#tpStandCnt');
  if(sw && sc){
    if(phase==='idle' || !(t.history&&t.history.length)){
      sc.textContent='-'; sw.innerHTML='<div class="pempty">아직 진행된 질문이 없어요.</div>';
    } else {
      const list=rpids.filter(id=>id!==star).map(id=>({pid:id,name:(playerById(id)||{}).name||'참가자',sc:Number((t.scores&&t.scores[id])||0)}))
        .sort((a,b)=>b.sc-a.sc || a.name.localeCompare(b.name));
      sc.textContent=list.length+'명';
      sw.innerHTML='<table class="rtable"><thead><tr><th>순위</th><th>이름</th><th>점수</th></tr></thead><tbody>'+
        list.map((x,i)=>'<tr class="'+(x.pid===CID?'me':'')+'"><td class="rank '+(i<3?'r'+(i+1):'')+'">'+(i+1)+'위</td><td class="nmm">'+esc(x.name)+'</td><td class="tmm"><b style="color:#bfe9ff">'+x.sc+'점</b></td></tr>').join('')+
        '</tbody></table>';
    }
  }
  teleLoopUI();
}
$('#tpBody').addEventListener('click',e=>{
  const hb=e.target.closest('[data-tphero]'); if(hb){ setTeleHero(hb.dataset.tphero); return; }
  const cb=e.target.closest('[data-tpcnt]'); if(cb){ setTeleCount(cb.dataset.tpcnt); return; }
  const pb=e.target.closest('[data-tppick]'); if(pb){ telePick(pb.dataset.tppick); return; }
});
$('#tpActs').addEventListener('click',e=>{
  const b=e.target.closest('[data-tpact]'); if(!b) return;
  const a=b.dataset.tpact;
  if(a==='start') startTele();
  else if(a==='deadline') teleReveal();
  else if(a==='next') teleNext();
  else if(a==='pushRatio') telePushToRoulette('ratio');
  else if(a==='pushMin1') telePushToRoulette('ratioMin1');
  else if(a==='reset') teleReset();
});

/* ================ 클라이밍 ================ */
function clDefaultState(){
  return {
    rev:1,
    phase:'active', // active | ended
    teams:[
      { id:'t1', name:'1조', color:'#4ee3c1', leaderId:'' },
      { id:'t2', name:'2조', color:'#7c6cff', leaderId:'' }
    ],
    assign:{},   // pid -> teamId
    entries:{}   // pid -> { diff, age, gender, ageBonus, genderBonus, score, videoUrl, videoKind, thumb, updatedAt }
  };
}
function ensureClimbHost(){
  if(!CL) CL=clDefaultState();
  if(!Array.isArray(CL.teams)||!CL.teams.length) CL.teams=clDefaultState().teams;
  if(!CL.assign) CL.assign={};
  if(!CL.entries) CL.entries={};
  return CL;
}
function currentClimb(){
  return hasHostRights ? ensureClimbHost() : (S.climb && S.climb.teams ? S.climb : clDefaultState());
}
function climbPublic(){
  if(!hasHostRights) return S.climb||null;
  const c=ensureClimbHost();
  return {
    rev:c.rev||1,
    phase:c.phase||'active',
    teams:c.teams.map(t=>({id:t.id,name:t.name,color:t.color,leaderId:t.leaderId||''})),
    assign:Object.assign({},c.assign),
    entries:Object.assign({},c.entries)
  };
}
function clCalcScore(diff, age, gender){
  const d=clamp(parseInt(diff,10)||1,1,9);
  const a=clamp(parseInt(age,10)||0,0,99);
  const ageB=Math.floor(a/10);
  const gB=(gender==='F')?1:0;
  return { diff:d, age:a, gender:gender==='F'?'F':'M', ageBonus:ageB, genderBonus:gB, score:d+ageB+gB };
}
function clTeamStats(c, teamId){
  const members=S.players.filter(p=>c.assign && c.assign[p.id]===teamId);
  const scored=members.map(p=>({p, e:c.entries&&c.entries[p.id]})).filter(x=>x.e && typeof x.e.score==='number');
  const sum=scored.reduce((a,x)=>a+x.e.score,0);
  const avg=scored.length ? (sum/scored.length) : null;
  return { members, scoredCount:scored.length, sum, avg };
}
function clHostBump(){
  const c=ensureClimbHost();
  c.rev=(c.rev||0)+1;
  pubState();
}
function clAssignPlayer(pid, tid){
  if(!hasHostRights) return;
  const c=ensureClimbHost();
  const prev=c.assign[pid];
  if(prev===tid) return;
  if(tid) c.assign[pid]=tid;
  else delete c.assign[pid];
  c.teams.forEach(t=>{ if(t.leaderId===pid && t.id!==tid) t.leaderId=''; });
  clHostBump();
}
function clSetLeader(tid, pid){
  if(!hasHostRights) return;
  const c=ensureClimbHost();
  const t=c.teams.find(x=>x.id===tid);
  if(!t) return;
  c.assign[pid]=tid;
  t.leaderId=(t.leaderId===pid)?'':pid;
  clHostBump();
}
function clAddTeam(){
  if(!hasHostRights) return;
  const c=ensureClimbHost();
  if(c.teams.length>=6){ toast('조는 최대 6개까지 만들 수 있어요'); return; }
  const idx=c.teams.length+1;
  c.teams.push({ id:'t'+idx+'_'+uid(3), name:idx+'조', color:PALETTE[(idx+1)%PALETTE.length], leaderId:'' });
  clHostBump();
}
function clAutoSplit(){
  if(!hasHostRights) return;
  const c=ensureClimbHost();
  const list=S.players.slice();
  for(let i=list.length-1;i>0;i--){ const j=Math.floor(rnd()*(i+1)); [list[i],list[j]]=[list[j],list[i]]; }
  list.forEach((p,i)=>{ c.assign[p.id]=c.teams[i%c.teams.length].id; });
  c.teams.forEach(t=>{
    if(t.leaderId && c.assign[t.leaderId]!==t.id) t.leaderId='';
  });
  clHostBump();
  toast('참가자를 균등하게 나눴어요');
}
function clEndGame(){
  if(!hasHostRights) return;
  const c=ensureClimbHost();
  c.phase='ended';
  clHostBump();
  winSound();
}
function clReopenGame(){
  if(!hasHostRights) return;
  const c=ensureClimbHost();
  c.phase='active';
  clHostBump();
}
function clRenameTeam(tid, name){
  const nm=String(name||'').trim().slice(0,16);
  if(!nm){ toast('조 이름을 입력해 주세요'); return; }
  const c=currentClimb();
  const t=c.teams.find(x=>x.id===tid);
  if(!t) return;
  if(!hasHostRights && t.leaderId!==CID){ toast('조장만 조 이름을 바꿀 수 있어요'); return; }
  if(hasHostRights){
    ensureClimbHost().teams.find(x=>x.id===tid).name=nm;
    clHostBump();
  } else {
    publish(TOPIC.msg,{t:'climbRename',from:CID,tid,name:nm},{qos:1});
    toast('조 이름 변경을 요청했어요');
  }
}
function climbHostOnMsg(m){
  if(!hasHostRights) return;
  const c=ensureClimbHost();
  if(m.t==='climbRename' && m.tid){
    const t=c.teams.find(x=>x.id===m.tid);
    if(!t) return;
    if(t.leaderId!==m.from && m.from!==CID) return;
    const nm=String(m.name||'').trim().slice(0,16);
    if(!nm) return;
    t.name=nm;
    clHostBump();
    return;
  }
  if(m.t==='climbSub' && m.from && m.entry){
    const e=m.entry;
    const calc=clCalcScore(e.diff, e.age, e.gender);
    c.entries[m.from]={
      diff:calc.diff, age:calc.age, gender:calc.gender,
      ageBonus:calc.ageBonus, genderBonus:calc.genderBonus, score:calc.score,
      videoUrl:String(e.videoUrl||'').slice(0,500),
      videoKind:String(e.videoKind||''),
      thumb:String(e.thumb||'').slice(0,22000),
      updatedAt:Date.now()
    };
    clHostBump();
  }
}

function clUpdatePreview(){
  const ageVal=parseInt(($('#clAgeIn')&&$('#clAgeIn').value)||'0',10)||0;
  const calc=clCalcScore(clDiffSel, ageVal, clGenderSel);
  if($('#clAgeBonus')) $('#clAgeBonus').textContent='+'+calc.ageBonus+'점';
  if($('#clScoreFormula')) $('#clScoreFormula').textContent='난이도 '+calc.diff+' + 나이 '+calc.ageBonus+' + 성별 '+calc.genderBonus;
  if($('#clScorePreview')) $('#clScorePreview').textContent=calc.score+'점';
  $$('#clDiffGrid .cl-diffbtn').forEach(b=>b.classList.toggle('on', parseInt(b.dataset.cldiff,10)===clDiffSel));
  $$('[data-clgender]').forEach(b=>b.classList.toggle('on', b.dataset.clgender===clGenderSel));
}

function clCaptureThumb(file){
  return new Promise(resolve=>{
    try{
      const url=URL.createObjectURL(file);
      const v=document.createElement('video');
      v.muted=true; v.playsInline=true; v.preload='metadata'; v.src=url;
      let done=false;
      const finish=res=>{ if(done) return; done=true; try{URL.revokeObjectURL(url);}catch(e){} resolve(res||''); };
      v.onloadeddata=()=>{ try{ v.currentTime=Math.min(0.4, (v.duration||1)*0.1); }catch(e){ finish(''); } };
      v.onseeked=()=>{
        try{
          const cv=document.createElement('canvas');
          const w=320, h=Math.max(180, Math.round((v.videoHeight||180)/(v.videoWidth||320)*320));
          cv.width=w; cv.height=h;
          cv.getContext('2d').drawImage(v,0,0,w,h);
          finish(cv.toDataURL('image/jpeg',0.62));
        }catch(e){ finish(''); }
      };
      v.onerror=()=>finish('');
      setTimeout(()=>finish(''), 3500);
    }catch(e){ resolve(''); }
  });
}

function clAbToB64(ab){
  const u8=new Uint8Array(ab); let s='';
  for(let i=0;i<u8.length;i+=0x8000) s+=String.fromCharCode.apply(null,u8.subarray(i,i+0x8000));
  return btoa(s);
}
function clB64ToU8(b64){
  const bin=atob(b64), u8=new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++) u8[i]=bin.charCodeAt(i);
  return u8;
}
function clOnVidChunk(m){
  if(!m||!m.pid||!m.vidId||!m.data||!m.total) return;
  let rx=clVidRx[m.pid];
  if(!rx || rx.vidId!==m.vidId){
    rx=clVidRx[m.pid]={ vidId:m.vidId, total:m.total, mime:m.mime||'video/mp4', chunks:{} };
  }
  rx.chunks[m.idx]=m.data;
  const got=Object.keys(rx.chunks).length;
  if(got===rx.total){
    try{
      const parts=[];
      for(let i=0;i<rx.total;i++){
        if(!rx.chunks[i]) return;
        parts.push(clB64ToU8(rx.chunks[i]));
      }
      const blob=new Blob(parts,{type:rx.mime});
      const prev=clVidBlobs[m.pid];
      if(prev && prev.url && prev.vidId!==rx.vidId){ try{URL.revokeObjectURL(prev.url);}catch(e){} }
      clVidBlobs[m.pid]={ vidId:rx.vidId, url:URL.createObjectURL(blob), mime:rx.mime };
      if(view==='climbing') renderClimb();
    }catch(e){ diag('vid reassemble err '+e.message); }
  }
}
function clCompressVideo(file, onProg){
  return new Promise((resolve,reject)=>{
    try{
      if(typeof MediaRecorder==='undefined'){ reject(new Error('no_mr')); return; }
      const mime=['video/webm;codecs=vp8','video/webm','video/mp4'].find(t=>{ try{return MediaRecorder.isTypeSupported(t);}catch(e){return false;} });
      if(!mime){ reject(new Error('no_mime')); return; }
      const url=URL.createObjectURL(file);
      const v=document.createElement('video');
      v.muted=true; v.playsInline=true; v.setAttribute('playsinline',''); v.preload='auto'; v.src=url;
      v.style.cssText='position:fixed;left:-9999px;top:0;width:2px;height:2px;opacity:.01;pointer-events:none';
      document.body.appendChild(v);
      const cleanup=()=>{ try{v.pause();}catch(e){} try{v.remove();}catch(e){} try{URL.revokeObjectURL(url);}catch(e){} };
      v.onloadedmetadata=()=>{
        const dur=Math.min(v.duration||15, 20);
        const w=Math.min(320, v.videoWidth||320);
        const h=Math.max(180, Math.round((v.videoHeight||180)/(v.videoWidth||320)*w));
        const cv=document.createElement('canvas'); cv.width=w; cv.height=h;
        const ctx=cv.getContext('2d');
        const stream=cv.captureStream?cv.captureStream(16):null;
        if(!stream){ cleanup(); reject(new Error('no_stream')); return; }
        const mr=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:220000});
        const chunks=[];
        mr.ondataavailable=ev=>{ if(ev.data&&ev.data.size) chunks.push(ev.data); };
        mr.onstop=()=>{
          cleanup();
          resolve(new Blob(chunks,{type:mime.split(';')[0]}));
        };
        let raf=0, stopped=false;
        const stopRec=()=>{ if(stopped) return; stopped=true; cancelAnimationFrame(raf); try{v.pause();}catch(e){} try{mr.stop();}catch(e){} };
        const draw=()=>{
          if(stopped) return;
          ctx.drawImage(v,0,0,w,h);
          if(onProg && dur>0) onProg(Math.min(99, Math.round((v.currentTime/dur)*100)));
          if(v.ended || v.currentTime>=dur){ stopRec(); return; }
          raf=requestAnimationFrame(draw);
        };
        mr.start(250);
        v.onended=stopRec;
        v.play().then(()=>{ raf=requestAnimationFrame(draw); setTimeout(stopRec, (dur+1.5)*1000); })
          .catch(err=>{ stopRec(); cleanup(); reject(err); });
      };
      v.onerror=()=>{ cleanup(); reject(new Error('vid_err')); };
    }catch(err){ reject(err); }
  });
}
let clPrevChunkTotal=0;
async function clPublishVideoChunks(blob, vidId){
  const buf=await blob.arrayBuffer();
  const total=Math.max(1, Math.ceil(buf.byteLength/CL_CHUNK_BYTES));
  const mime=blob.type||'video/mp4';
  for(let i=0;i<total;i++){
    const slice=buf.slice(i*CL_CHUNK_BYTES,(i+1)*CL_CHUNK_BYTES);
    const topic=TOPIC_PREFIX+room+'/vid/'+CID+'/'+i;
    publish(topic,{t:'vidChunk',pid:CID,vidId,idx:i,total,mime,data:clAbToB64(slice)},{qos:1,retain:true});
    if($('#clVidStatus')) $('#clVidStatus').textContent='📤 영상 공유 중… '+(i+1)+'/'+total;
    await new Promise(r=>setTimeout(r,35));
  }
  if(client && client.connected && clPrevChunkTotal>total){
    for(let i=total;i<clPrevChunkTotal;i++){
      try{ client.publish(TOPIC_PREFIX+room+'/vid/'+CID+'/'+i,'',{qos:1,retain:true}); }catch(e){}
    }
  }
  clPrevChunkTotal=total;
}
async function clUploadVideo(file){
  if(!file) return;
  if(file.size > 100*1024*1024){ toast('영상은 100MB 이하만 올릴 수 있어요'); return; }
  clVidBusy=true;
  try{
    const thumb=await clCaptureThumb(file);
    let sendBlob=file;
    if(file.size > 900*1024){
      if($('#clVidStatus')) $('#clVidStatus').textContent='⏳ 바로 재생용으로 영상 최적화 중…';
      try{
        sendBlob=await clCompressVideo(file, pct=>{
          if($('#clVidStatus')) $('#clVidStatus').textContent='⏳ 바로 재생용으로 영상 최적화 중… '+pct+'%';
        });
      }catch(ce){ sendBlob=file; }
    }
    if(sendBlob.size <= CL_MAX_INLINE_BYTES && client && client.connected){
      const vidId=uid(8);
      clVidBlobs[CID]={ vidId, url:URL.createObjectURL(sendBlob), mime:sendBlob.type||'video/mp4' };
      await clPublishVideoChunks(sendBlob, vidId);
      clVidUrl='mqtt:'+vidId;
      clVidKind='mqtt';
      clVidThumb=thumb;
      if($('#clVidUrlIn')) $('#clVidUrlIn').value='';
      if($('#clVidStatus')) $('#clVidStatus').textContent='✅ 바로 재생 영상 준비 완료! 아래 [내 기록 저장]을 눌러 주세요';
      toast('영상이 바로 재생되도록 준비됐어요! 내 기록 저장을 눌러 주세요');
      return;
    }
    throw new Error('too_large');
  }catch(err){
    if($('#clVidStatus')) $('#clVidStatus').textContent='⚠️ 용량이 크거나 브라우저 변환이 지원되지 않아 링크 입력을 이용해 주세요.';
    toast('직접 재생용 변환이 어려워 링크 입력을 이용해 주세요');
  }finally{
    clVidBusy=false;
  }
}

function clSubmitMine(){
  if(clVidBusy){ toast('영상이 아직 준비 중이에요'); return; }
  const ageVal=parseInt(($('#clAgeIn')&&$('#clAgeIn').value)||'',10);
  if(isNaN(ageVal) || ageVal<1 || ageVal>99){ toast('만 나이를 입력해 주세요'); return; }
  const typedUrl=($('#clVidUrlIn')&&$('#clVidUrlIn').value||'').trim();
  const finalUrl=typedUrl || clVidUrl;
  const kind = finalUrl.startsWith('mqtt:') ? 'mqtt'
    : (finalUrl ? (/\.(mp4|mov|webm|m4v)(\?|$)/i.test(finalUrl)||clVidKind==='video' ? 'video' : 'link') : '');
  const calc=clCalcScore(clDiffSel, ageVal, clGenderSel);
  const entry={
    diff:calc.diff, age:calc.age, gender:calc.gender,
    ageBonus:calc.ageBonus, genderBonus:calc.genderBonus, score:calc.score,
    videoUrl:finalUrl, videoKind:kind, thumb:clVidThumb
  };
  if(hasHostRights){
    climbHostOnMsg({t:'climbSub',from:CID,entry});
  } else {
    publish(TOPIC.msg,{t:'climbSub',from:CID,entry},{qos:1});
  }
  toast('내 클라이밍 기록('+calc.score+'점)을 저장했어요');
}

function clPlayableUrl(pid, e){
  if(!e||!e.videoUrl) return '';
  if(e.videoUrl.startsWith('mqtt:')) return (clVidBlobs[pid]&&clVidBlobs[pid].url)||'';
  return e.videoUrl;
}
function clOpenVideoModal(pid){
  const c=currentClimb();
  const e=c.entries&&c.entries[pid];
  if(!e||!e.videoUrl) return;
  const p=playerById(pid)||{name:'참가자'};
  const team=c.teams.find(t=>t.id===(c.assign&&c.assign[pid]));
  $('#clModalTitle').textContent='🎬 '+p.name+'님의 완등 영상';
  const vid=$('#clModalVideo'), fb=$('#clModalFallback'), lk=$('#clModalExtLink');
  vid.pause(); vid.removeAttribute('src');
  const purl=clPlayableUrl(pid, e);
  if(purl && (e.videoKind==='mqtt' || e.videoKind==='video' || /\.(mp4|mov|webm|m4v)(\?|$)/i.test(purl))){
    vid.src=purl;
    vid.classList.remove('hide');
    fb.classList.add('hide');
    vid.onerror=()=>{ vid.classList.add('hide'); fb.classList.remove('hide'); lk.href=e.videoUrl; };
  } else if(e.videoUrl.startsWith('mqtt:')) {
    vid.classList.add('hide');
    fb.classList.remove('hide');
    lk.style.display='none';
    fb.querySelector('p').textContent='영상을 불러오는 중이에요. 잠시 후 다시 눌러 주세요.';
  } else {
    vid.classList.add('hide');
    fb.classList.remove('hide');
    lk.style.display='';
    fb.querySelector('p').textContent='외부 링크 영상이에요. 아래 버튼으로 바로 열 수 있어요.';
    lk.href=e.videoUrl;
  }
  $('#clModalMeta').innerHTML='<span>'+(team?esc(team.name):'미배정')+' · 난이도 '+e.diff+' · 만 '+e.age+'세</span><b style="color:var(--mint)">총 '+e.score+'점</b>';
  $('#climbVidModal').classList.add('show');
}
function clCloseVideoModal(){
  const vid=$('#clModalVideo');
  try{ vid.pause(); vid.removeAttribute('src'); }catch(e){}
  $('#climbVidModal').classList.remove('show');
}

function renderClimb(){
  const dg=$('#clDiffGrid');
  if(dg && !dg.children.length){
    const labs=['입문','쉬움','초급','보통','중급','어려움','상급','고난도','최상'];
    dg.innerHTML=labs.map((lb,i)=>'<button type="button" class="cl-diffbtn'+(i+1===clDiffSel?' on':'')+'" data-cldiff="'+(i+1)+'">'+(i+1)+'<small>'+lb+'</small></button>').join('');
  }
  clUpdatePreview();
  const c=currentClimb();
  const ended=c.phase==='ended';
  $('#clPhaseTxt').textContent=ended?'게임 종료':'진행 중';
  $('#clPhasePill').className='pill '+(ended?'st-err':'st-on');
  if($('#clEndBtn')) $('#clEndBtn').classList.toggle('hide', !hasHostRights || ended);
  if($('#clReopenBtn')) $('#clReopenBtn').classList.toggle('hide', !hasHostRights || !ended);

  const myTid=c.assign&&c.assign[CID];
  const myTeam=c.teams.find(t=>t.id===myTid);
  $('#clMyTeamTag').textContent=myTeam ? (myTeam.name+(myTeam.leaderId===CID?' · 👑 조장':'')) : '조 배정 대기 중';

  // 결과 카드
  const stats=c.teams.map(t=>Object.assign({team:t}, clTeamStats(c,t.id)));
  const wc=$('#clWinnerCard');
  if(ended){
    wc.classList.remove('hide');
    const ranked=stats.slice().sort((a,b)=>(b.avg??-1)-(a.avg??-1));
    const topAvg=ranked[0]&&ranked[0].avg;
    const winners=topAvg===null ? [] : ranked.filter(x=>x.avg!==null && Math.abs(x.avg-topAvg)<1e-9);
    $('#clWinnerTitle').textContent=winners.length===0 ? '등록된 점수가 없어요'
      : winners.length===1 ? ('🏆 '+winners[0].team.name+' 승리!')
      : ('🤝 '+winners.map(w=>w.team.name).join(' · ')+' 공동 1등!');
    $('#clWinnerSub').textContent=winners.length ? ('최고 평균 '+topAvg.toFixed(2)+'점') : '점수를 입력한 조원이 아직 없어요';
    $('#clWinnerRanks').innerHTML=ranked.map((r,i)=>'<div class="cl-rankrow '+(i===0&&r.avg!==null?'top':'')+'"><b>'+(i+1)+'위 · '+esc(r.team.name)+' <small style="color:var(--dim);font-weight:700">('+r.scoredCount+'/'+r.members.length+'명 기록)</small></b><span>'+(r.avg!==null?r.avg.toFixed(2)+'점':'-')+'</span></div>').join('');
  } else {
    wc.classList.add('hide');
  }

  // 조별 카드
  const activeFocus=document.activeElement && document.activeElement.dataset && document.activeElement.dataset.clrename;
  if(!activeFocus){
    $('#clTeamsGrid').innerHTML=stats.map(({team,members,scoredCount,avg})=>{
      const leader=team.leaderId?playerById(team.leaderId):null;
      const canRename=hasHostRights || team.leaderId===CID;
      return '<article class="card cl-team" style="--acc:'+esc(team.color)+'">'+
        '<div class="cl-team-hd">'+
          '<div>'+
            '<div class="cl-team-name"><span class="swatch" style="background:'+esc(team.color)+'"></span>'+esc(team.name)+(leader?'<span class="cl-lead-tag">👑 조장: '+esc(leader.name)+'</span>':'')+'</div>'+
            '<div style="font-size:12px;color:var(--dim);margin-top:3px">조원 '+members.length+'명 · 기록 완료 '+scoredCount+'명</div>'+
          '</div>'+
          '<div class="cl-avg"><b>'+(avg!==null?avg.toFixed(2)+'점':'-')+'</b><small>조 평균</small></div>'+
        '</div>'+
        (canRename?'<div class="cl-rename"><input data-clrename="'+esc(team.id)+'" maxlength="16" value="'+esc(team.name)+'" placeholder="조 이름 입력"><button type="button" class="btn primary" data-clrenamesave="'+esc(team.id)+'">이름 변경</button></div>':'')+
        '<div class="cl-members">'+(members.length?members.map(m=>{
          const e=c.entries&&c.entries[m.id];
          const isLead=team.leaderId===m.id;
          return '<div class="cl-mem'+(m.id===CID?' me':'')+'">'+
            '<div class="cl-mem-l"><span>'+(isLead?'👑':'🧗')+'</span><b>'+esc(m.name)+'</b></div>'+
            '<div class="cl-mem-r">'+
              (e?'<span class="cl-chip">난이도 '+e.diff+'</span><span class="cl-chip sc">'+e.score+'점</span>':'<span class="cl-chip">미입력</span>')+
              (e&&e.videoUrl?'<button type="button" class="cl-chip vid" data-clwatch="'+esc(m.id)+'">▶ 영상</button>':'')+
            '</div></div>';
        }).join(''):'<div class="cl-empty">배정된 조원이 없어요</div>')+'</div>'+
      '</article>';
    }).join('');
  }

  // 방장 인원 배분 / 조장 지정
  if(hasHostRights && $('#clAdminList')){
    $('#clAdminCnt').textContent=S.players.length+'명';
    $('#clAdminList').innerHTML=S.players.map(p=>{
      const curTid=(c.assign&&c.assign[p.id])||'';
      const curTeam=c.teams.find(t=>t.id===curTid);
      const isLead=!!(curTeam && curTeam.leaderId===p.id);
      return '<div class="cl-admin-row">'+
        '<div style="font-size:13px;font-weight:800;display:flex;align-items:center;gap:6px"><span class="swatch" style="background:'+esc(p.color)+'"></span>'+esc(p.name)+'</div>'+
        '<div class="cl-pickchips">'+
          c.teams.map(t=>'<button type="button" class="cl-pchip'+(curTid===t.id?' on':'')+'" data-classign="'+esc(p.id)+':'+esc(t.id)+'">'+esc(t.name)+'</button>').join('')+
          (curTeam?'<button type="button" class="cl-pchip lead'+(isLead?' on':'')+'" data-cllead="'+esc(curTeam.id)+':'+esc(p.id)+'">👑 조장</button>':'')+
        '</div></div>';
    }).join('');
  }

  // 전체 운동 영상 갤러리
  const videos=S.players.map(p=>({p, e:c.entries&&c.entries[p.id], team:c.teams.find(t=>t.id===(c.assign&&c.assign[p.id]))}))
    .filter(x=>x.e && x.e.videoUrl);
  $('#clGalCnt').textContent=videos.length+'개';
  $('#clGalFilters').innerHTML='<button type="button" class="cl-pchip'+(clGalFilter==='ALL'?' on':'')+'" data-clgal="ALL">전체</button>'+
    c.teams.map(t=>'<button type="button" class="cl-pchip'+(clGalFilter===t.id?' on':'')+'" data-clgal="'+esc(t.id)+'">'+esc(t.name)+'</button>').join('');
  const shown=clGalFilter==='ALL'?videos:videos.filter(x=>x.team&&x.team.id===clGalFilter);
  $('#clGalGrid').innerHTML=shown.length?shown.map(({p,e,team})=>{
    const purl=clPlayableUrl(p.id, e);
    const isOldTmp=e.videoUrl&&e.videoUrl.includes('tmpfiles.org');
    const canInline=!isOldTmp && !!(purl && (e.videoKind==='mqtt'||e.videoKind==='video'||/\.(mp4|mov|webm|m4v)(\?|$)/i.test(purl)));
    return '<div class="cl-vcard">'+
      '<div class="cl-vthumb">'+(canInline
        ? '<video src="'+esc(purl)+'" controls playsinline preload="metadata" style="width:100%;height:100%;object-fit:cover;background:#000"></video>'
        : '<div data-clwatch="'+esc(p.id)+'" style="width:100%;height:100%;display:grid;place-items:center;cursor:pointer">'+(e.thumb?'<img src="'+esc(e.thumb)+'" alt="">':'<span style="font-size:28px">🧗</span>')+'<div class="cl-vplay">'+(isOldTmp?'↻':'▶')+'</div></div>')+
      '</div>'+
      '<div class="cl-vinfo">'+
        '<div class="cl-vinfo-top"><span>'+esc(p.name)+'</span><span style="color:var(--mint)">'+e.score+'점</span></div>'+
        '<div class="cl-vinfo-sub"><span>'+(team?esc(team.name):'미배정')+' · 난이도 '+e.diff+' · 만 '+e.age+'세'+(isOldTmp?' · 재업로드 필요':'')+'</span></div>'+
        '<button type="button" class="btn ghost" data-clwatch="'+esc(p.id)+'" style="width:100%;margin-top:6px;padding:7px 10px;font-size:12px">🔍 크게 보기</button>'+
      '</div></div>';
  }).join(''):'<div class="cl-empty" style="grid-column:1/-1">아직 올라온 완등 영상이 없어요.</div>';
}

/* 클라이밍 이벤트 */
$('#clDiffGrid').addEventListener('click',e=>{
  const b=e.target.closest('[data-cldiff]'); if(!b) return;
  clDiffSel=parseInt(b.dataset.cldiff,10)||5;
  clUpdatePreview();
});
document.addEventListener('click',e=>{
  const g=e.target.closest('[data-clgender]');
  if(g){ clGenderSel=g.dataset.clgender==='F'?'F':'M'; clUpdatePreview(); return; }
  const asg=e.target.closest('[data-classign]');
  if(asg){ const [pid,tid]=asg.dataset.classign.split(':'); clAssignPlayer(pid,tid); return; }
  const ld=e.target.closest('[data-cllead]');
  if(ld){ const [tid,pid]=ld.dataset.cllead.split(':'); clSetLeader(tid,pid); return; }
  const rn=e.target.closest('[data-clrenamesave]');
  if(rn){
    const tid=rn.dataset.clrenamesave;
    const inp=$('#clTeamsGrid input[data-clrename="'+tid+'"]');
    if(inp) clRenameTeam(tid, inp.value);
    return;
  }
  const wt=e.target.closest('[data-clwatch]');
  if(wt){ clOpenVideoModal(wt.dataset.clwatch); return; }
  const gf=e.target.closest('[data-clgal]');
  if(gf){ clGalFilter=gf.dataset.clgal; renderClimb(); return; }
});
$('#clAgeIn').addEventListener('input', clUpdatePreview);
$('#clVidPickBtn').onclick=()=>$('#clVidFile').click();
$('#clVidFile').onchange=e=>{ const f=e.target.files&&e.target.files[0]; if(f) clUploadVideo(f); };
$('#clVidLinkToggle').onclick=()=>$('#clVidLinkWrap').classList.toggle('hide');
$('#clSubmitBtn').onclick=clSubmitMine;
$('#clAddTeamBtn').onclick=clAddTeam;
$('#clAutoSplitBtn').onclick=clAutoSplit;
$('#clEndBtn').onclick=clEndGame;
$('#clReopenBtn').onclick=clReopenGame;
$('#clModalClose').onclick=clCloseVideoModal;
$('#climbVidModal').onclick=e=>{ if(e.target===$('#climbVidModal')) clCloseVideoModal(); };
})();
