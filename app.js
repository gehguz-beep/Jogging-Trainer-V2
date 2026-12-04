'use strict';
/* ===== Helfer ===== */
const $=s=>document.querySelector(s),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const shuffle=a=>a.map(x=>[Math.random(),x]).sort((p,q)=>p[0]-q[0]).map(x=>x[1]);
const opt=(s,a)=>$(s).innerHTML=a.map(x=>{const[v,l]=[].concat(x);return`<option value="${v}">${l||v}</option>`}).join('');
const setStatus=t=>$('#status').textContent=t;
const log=t=>{const d=$('#log');d.insertAdjacentHTML('afterbegin',`<div>${t}</div>`);while(d.children.length>6)d.lastChild.remove()};
const mic=on=>{$('#mic').classList.toggle('on',!!on);$('#mic').textContent=on?'🎤 Ich höre zu …':'🔇 Pause'};
const show=id=>{document.querySelectorAll('.view').forEach(v=>v.classList.toggle('hidden',v.id!==id));$('#stop').classList.toggle('hidden',id!=='live')};
let tok=0,wl=null,watchId=null,tmr=null;const alive=t=>t===tok;

/* ===== Befehle ===== */
const CMDS={stop:/\b(stopp|stop|beenden)\b/,repeat:/wiederhol|nochmal|repeat/,next:/\b(weiter|nächste|next|überspringen)\b/,status:/\bstatus\b/,pos:/stellung/,opp:/gegner/,sol:/lösung/,resign:/aufgeben/};
const cmd=t=>Object.keys(CMDS).find(k=>CMDS[k].test(t));

/* ===== Sprache: Ausgabe (TTS) + Eingabe (STT) mit automatischem Neustart ===== */
const V={speaking:0,rec:null,
 say(txt){const tk=tok;log('🔊 '+txt);setStatus(txt);return new Promise(res=>{
  if(!window.speechSynthesis)return res();
  this.speaking++;try{this.rec&&this.rec.abort()}catch(e){}
  const parts=txt.match(/[^.!?]+[.!?]*/g)||[txt];let i=0;
  const done=()=>{this.speaking=Math.max(0,this.speaking-1);res()};
  const next=()=>{if(i>=parts.length||tk!==tok)return done();
   const u=new SpeechSynthesisUtterance(parts[i++]);u.lang='de-DE';u.rate=1.05;
   const vs=speechSynthesis.getVoices(),v=vs.find(v=>v.lang.replace('_','-')==='de-DE')||vs.find(v=>/^de/.test(v.lang));if(v)u.voice=v;
   let f=0;const go=()=>{if(!f){f=1;clearTimeout(h);next()}};
   const h=setTimeout(go,u.text.length*120+3000); /* Fallback, falls onend ausbleibt */
   u.onend=u.onerror=go;speechSynthesis.speak(u)};
  next()})},
 async listen(lang='de-DE'){
  while(this.speaking)await sleep(150); /* nie zuhören, während gesprochen wird */
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!SR){setStatus('Spracherkennung nicht verfügbar – bitte Chrome nutzen.');await sleep(3000);return[]}
  return new Promise(res=>{const r=this.rec=new SR();r.lang=lang;r.maxAlternatives=3;let out=[];
   r.onresult=e=>{out=[...e.results[0]].map(a=>a.transcript.toLowerCase())};
   r.onerror=e=>{if(/not-allowed|service-not-allowed/.test(e.error)){alert('Mikrofon-Zugriff blockiert – bitte in Chrome erlauben.');stopAll()}};
   r.onend=()=>{mic(0);res(out)}; /* Pausen/Fehler enden hier mit [] – die Schleifen starten neu */
   mic(1);try{r.start()}catch(e){mic(0);res([])}})}
};
/* Hört, bis etwas erkannt wird; liefert {c:Befehl} | {m:Zug} | {a:Antworten} */
async function hear(t,g,lang){let a;
 do{a=await V.listen(lang);if(!alive(t))return{c:'dead'};if(!a.length)await sleep(300)}while(!a.length);
 log('🎤 '+a[0]);const c=a.map(cmd).find(Boolean);if(c)return{c,a};
 if(g){const ps=a.map(x=>parseMove(x,g)),m=ps.find(x=>x&&!x.amb);if(m)return{m};
  await V.say(ps.some(x=>x)?'Nicht eindeutig. Nenne Ausgangsfeld und Zielfeld.':'Das habe ich nicht verstanden oder der Zug ist nicht erlaubt.');return{c:'again'}}
 return{a}}
const quit=r=>r.c==='dead'||(r.c==='stop'&&(stopAll(),true));

/* ===== Wake Lock, Start, Stopp ===== */
async function lock(){try{wl=await navigator.wakeLock.request('screen')}catch(e){log('Wake Lock nicht verfügbar')}}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!$('#live').classList.contains('hidden'))lock()});
function stopAll(silent){tok++;speechSynthesis.cancel();try{V.rec&&V.rec.abort()}catch(e){}V.speaking=0;clearInterval(tmr);
 if(watchId!=null)navigator.geolocation.clearWatch(watchId);watchId=null;if(wl){wl.release().catch(()=>{});wl=null}if(!silent)show('menu')}
async function begin(fn,hint,radar){stopAll(1);const t=tok;show('live');$('#hint').textContent=hint;$('#radar').classList.toggle('hidden',!radar);$('#log').innerHTML='';
 await lock();try{await fn(t)}catch(e){log('⚠ '+e.message);console.error(e)}}
const needChess=()=>typeof Chess!=='undefined'||(alert('Schach-Bibliothek fehlt – bitte einmal mit Internet öffnen.'),false);

/* ===== 1) SCHUL-TRAINER ===== */
/* [Frage, Musterlösung, Schlüsselwörter, nötige Treffer, 'e' = Antwort auf Englisch] */
const DATA={
Geschichte:{'Industrielle Revolution':[
 ['Welche Erfindung von James Watt trieb im 18. Jahrhundert die ersten Fabriken an?','Die Dampfmaschine. Sie lieferte Energie unabhängig von Wasserkraft und trieb Fabriken, Lokomotiven und Schiffe an.',['dampf']],
 ['In welchem Land begann die Industrielle Revolution?','In England, genauer in Großbritannien, um 1760. Dort gab es Kohle, Kapital und Kolonien als Absatzmärkte.',['england','britannien','großbritannien','grossbritannien']],
 ['Wie nennt man die neue Klasse der Fabrikarbeiter im 19. Jahrhundert?','Das Proletariat, auch Arbeiterklasse genannt. Sie besaß keine Produktionsmittel und lebte vom Lohn.',['proletar','arbeiterklasse']],
 ['Nenne zwei Folgen der Industrialisierung für die Städte.','Landflucht und schnelles Städtewachstum, dazu Wohnungsnot, Elendsviertel und Umweltverschmutzung.',['landflucht','urbanis','wohnungs','verschmutz','slum','elend','bevölkerung'],2],
 ['Welche Bedeutung hatte die Eisenbahn für die Industrialisierung?','Sie transportierte Waren, Rohstoffe und Menschen schnell und billig, verband Märkte und förderte Kohle- und Stahlindustrie.',['transport','waren','markt','kohle','stahl','verkehr','rohstoff'],2]]},
Biologie:{'Zelle und Genetik':[
 ['In welchem Zellorganell findet die Zellatmung statt?','In den Mitochondrien. Sie gelten als Kraftwerke der Zelle und stellen Energie in Form von ATP bereit.',['mitochondri']],
 ['Welches Zellorganell enthält die Erbinformation?','Der Zellkern. In ihm liegen die Chromosomen mit der DNA.',['zellkern','kern']],
 ['Welche Ausgangsstoffe braucht die Fotosynthese?','Kohlenstoffdioxid und Wasser, dazu Lichtenergie. Es entstehen Traubenzucker und Sauerstoff.',['kohlenstoffdioxid','kohlendioxid','co2','wasser','licht'],2],
 ['Woraus bestehen Chromosomen und wo liegen sie?','Chromosomen bestehen aus DNA und Proteinen und liegen im Zellkern.',['dna','dns','d n a','erbgut','erbinformation']],
 ['Wie viele Chromosomen hat eine menschliche Körperzelle?','46 Chromosomen, also 23 Paare.',['46','sechsundvierzig','23']]]},
Englisch:{'Grammatik und Vokabeln':[
 ['Welche Zeitform beschreibt Handlungen mit Bezug zur Gegenwart, zum Beispiel I have lived here for ten years?','Das Present Perfect, gebildet mit have oder has und dem Partizip Perfekt.',['perfect']],
 ['What is the past participle of the verb to go?','Gone. Zum Beispiel: She has gone home.',['gone'],1,'e'],
 ['How do you say Umwelt in English?','Environment.',['environment'],1,'e'],
 ['What are the comparative and the superlative of good?','Better and best.',['better','best'],2,'e'],
 ['Translate into English: Ich bin gestern ins Kino gegangen.','I went to the cinema yesterday.',['went','cinema','movies','yesterday'],2,'e']]}};

async function school(t,grade,subj,topic){
 const qs=shuffle(DATA[subj][topic]);let score=0;
 await V.say(`Klasse ${grade}, ${subj}, ${topic}. Los geht's.`);
 for(let i=0;i<qs.length&&alive(t);i++){
  const[q,sol,kw,need=1,lg]=qs[i];await V.say(`Frage ${i+1}. ${q}`);
  while(alive(t)){
   const r=await hear(t,null,lg==='e'?'en-US':'de-DE');if(quit(r))return;
   if(r.c==='repeat'){await V.say(q);continue}
   if(r.c==='next'){await V.say('Übersprungen. Lösung: '+sol);break}
   if(!r.a)continue;
   const ans=r.a.join(' '),ok=kw.filter(k=>ans.includes(k)).length>=need;if(ok)score++;
   await V.say(ok?'Richtig!':'Falsch.');await V.say('Musterlösung: '+sol);break}
  await sleep(600)}
 if(alive(t)){await V.say(`Geschafft! ${score} von ${qs.length} richtig.`);stopAll()}}

/* ===== 2) BLINDSCHACH ===== */
const PN={p:'Bauer',n:'Springer',b:'Läufer',r:'Turm',q:'Dame',k:'König'},NW=['','eins','zwei','drei','vier','fünf','sechs','sieben','acht'];
const sq=s=>s[0]+' '+NW[+s[1]],side=c=>c==='w'?'Weiß':'Schwarz';
const ck=m=>m.san.endsWith('#')?', Schachmatt':m.san.endsWith('+')?', Schach':'';
function mSpeak(m){if(m.flags.includes('k'))return'kurze Rochade'+ck(m);if(m.flags.includes('q'))return'lange Rochade'+ck(m);
 const pr=m.promotion?' und wandelt in Dame um':'';
 if(m.piece==='p')return(m.captured?`Bauer ${m.from[0]} schlägt auf ${sq(m.to)}`:`Bauer nach ${sq(m.to)}`)+pr+ck(m);
 return`${PN[m.piece]} von ${sq(m.from)}${m.captured?' schlägt auf ':' nach '}${sq(m.to)}`+ck(m)}
function desc(g,c){return(c?[c]:['w','b']).map(col=>{const by={};
 g.board().forEach((r,i)=>r.forEach((x,j)=>{if(x&&x.color===col)(by[x.type]=by[x.type]||[]).push(sq('abcdefgh'[j]+(8-i)))}));
 return side(col)+': '+[...'kqrbnp'].filter(k=>by[k]).map(k=>PN[k]+' '+by[k].join(', ')).join('. ')}).join('. ')}
const same=(a,b)=>a.from===b.from&&a.to===b.to&&(a.promotion||'q')===(b.promotion||'q');
const over=g=>g.in_checkmate()?`Schachmatt! ${side(g.turn()==='w'?'b':'w')} gewinnt.`:g.game_over()?'Remis.':'';

/* Deutsche Sprache -> Zug */
const NUM={eins:1,zwei:2,drei:3,vier:4,fünf:5,fuenf:5,sechs:6,sieben:7,acht:8},LET={ah:'a',be:'b',ce:'c',ze:'c',zeh:'c',de:'d',ef:'f',eff:'f',ge:'g',ha:'h'};
const norm=t=>t.toLowerCase().replace(/[.,!?\-]/g,' ').replace(/\b(eins|zwei|drei|vier|fünf|fuenf|sechs|sieben|acht)\b/g,w=>NUM[w])
 .replace(/\b(ah|be|ce|zeh|ze|de|eff|ef|ge|ha|[a-h])\s*([1-8])\b/g,(m,l,n)=>(LET[l]||l)+n);
function parseMove(raw,g){const t=norm(raw),ms=g.moves({verbose:true});
 if(/rochade/.test(t))return ms.find(m=>m.flags.includes(/lange|gro(ß|ss)/.test(t)?'q':'k'))||null;
 const s=t.match(/[a-h][1-8]/g);if(!s)return null;
 const p=/springer|pferd/.test(t)?'n':/l(ä|ae)ufer/.test(t)?'b':/turm/.test(t)?'r':/dame|königin/.test(t)?'q':/könig/.test(t)?'k':'p';
 let c=s.length>1?ms.filter(m=>m.from===s[0]&&m.to===s[1]):ms.filter(m=>m.to===s[0]&&m.piece===p);
 if(c.length>1&&c.every(m=>m.promotion))c=c.filter(m=>m.promotion==='q'); /* Umwandlung immer in Dame */
 return c.length===1?c[0]:c.length?{amb:1}:null}
const doMove=(g,m)=>g.move({from:m.from,to:m.to,promotion:m.promotion});
const bySan=(g,s)=>g.moves({verbose:true}).find(m=>m.san.replace(/[+#]/,'')===s.replace(/[+#]/,''));

/* Modus A: Eröffnungen (SAN-Linien, Du ziehst abwechselnd mit der App) */
const OPEN=[['Italienische Partie','e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6'],['Spanische Partie','e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7'],
 ['Sizilianische Verteidigung, Najdorf','e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6'],['Französische Verteidigung','e4 e6 d4 d5 Nc3 Nf6 Bg5 Be7 e5'],['Damengambit','d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O']];
async function openings(t){
 await V.say('Eröffnungs-Trainer. Sage Züge so: Springer f3, Bauer e4 oder kurze Rochade. Befehle: Wiederholen, Weiter, Stopp.');
 for(const[name,line]of shuffle(OPEN)){
  if(!alive(t))return;const L=line.split(' '),g=new Chess(),hist=[];let p=0;const k=2+(Math.random()<.5?0:1);
  for(;p<k;p++){const m=bySan(g,L[p]);hist.push(`${side(m.color)} spielt ${mSpeak(m)}`);g.move(m.san)}
  await V.say(`${name}. ${hist.join(', ')} – wie geht es weiter?`);
  while(p<L.length&&alive(t)){
   const r=await hear(t,g);if(quit(r))return;
   if(r.c==='repeat'){await V.say('Bisher: '+hist.join(', '));continue}
   if(r.c==='next')break;
   if(r.c==='again'||!r.m)continue;
   const e=bySan(g,L[p]),ok=same(r.m,e);
   hist.push(`${side(e.color)} spielt ${mSpeak(e)}`);g.move(e.san);p++;
   let txt=ok?'Richtig! ':`Nicht ganz. Die Buch-Fortsetzung ist ${mSpeak(e)}. `;
   if(p<L.length){const m=bySan(g,L[p]);hist.push(`${side(m.color)} spielt ${mSpeak(m)}`);g.move(m.san);p++;txt+=`Darauf folgt ${mSpeak(m)}. Und jetzt?`}
   await V.say(txt)}
  if(alive(t))await V.say('Diese Eröffnung ist durch. Die nächste folgt.')}
 if(alive(t)){await V.say('Alle Eröffnungen geschafft.');stopAll()}}

/* Modus B: Taktik-Aufgaben [Ziel, FEN, Lösung] */
const PUZ=[['Matt in einem Zug','6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1','Rd8#'],
 ['Matt in einem Zug','r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4','Qxf7#'],
 ['Gewinne Material durch eine Gabel','r3k3/8/8/3N4/8/8/8/6K1 w - - 0 1','Nc7+'],
 ['Matt in einem Zug','6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1','Nf7#'],
 ['Gewinne die Dame durch einen Spieß','8/8/8/8/q2k4/8/8/6KR w - - 0 1','Rh4+']];
async function puzzles(t){
 await V.say('Taktik-Aufgaben. Befehle: Wiederholen, Lösung, Weiter, Stopp.');
 for(const[goal,fen,sol]of shuffle(PUZ)){
  if(!alive(t))return;const g=new Chess(fen),s=g.move(sol.replace(/[+#]/,''));g.undo();
  const intro=`${goal}. ${desc(g)}. ${side(g.turn())} ist am Zug.`;await V.say(intro);let tries=0;
  while(alive(t)){
   const r=await hear(t,g);if(quit(r))return;
   if(r.c==='repeat'){await V.say(intro);continue}
   if(r.c==='next')break;
   if(r.c==='sol'){await V.say('Die Lösung ist '+mSpeak(s));break}
   if(r.c==='again'||!r.m)continue;
   if(same(r.m,s)){await V.say('Richtig! '+mSpeak(s));break}
   if(++tries>=2){await V.say('Leider falsch. Die Lösung ist '+mSpeak(s));break}
   await V.say('Falsch, versuche es nochmal.')}
  await sleep(600)}
 if(alive(t)){await V.say('Alle Aufgaben durch.');stopAll()}}

/* Modus C: Freie Partie – kleine Minimax-KI */
const VAL={p:100,n:320,b:330,r:500,q:900,k:0};
function evalG(g){let s=0;g.board().forEach((r,i)=>r.forEach((x,j)=>{if(!x)return;let v=VAL[x.type];
 if(x.type==='p')v+=(x.color==='w'?6-i:i-1)*8;
 if('pnb'.includes(x.type))v+=(4-Math.max(Math.abs(j-3.5),Math.abs(i-3.5)))*6;
 s+=x.color==='w'?v:-v});return s}
function search(g,d,a,b,max){if(!d)return evalG(g);const ms=g.moves({verbose:true});
 if(!ms.length)return g.in_checkmate()?(max?-99999-d:99999+d):0;
 ms.sort((x,y)=>(y.captured?1:0)-(x.captured?1:0));let best=max?-1e9:1e9;
 for(const m of ms){doMove(g,m);const v=search(g,d-1,a,b,!max);g.undo();
  if(max){best=Math.max(best,v);a=Math.max(a,v)}else{best=Math.min(best,v);b=Math.min(b,v)}if(b<=a)break}
 return best}
function pick(g,d,rnd){const w=g.turn()==='w',ms=g.moves({verbose:true});
 if(Math.random()<rnd)return ms[Math.floor(Math.random()*ms.length)];
 let best=null,bv=w?-1e9:1e9;
 for(const m of shuffle(ms)){doMove(g,m);const v=search(g,d-1,-1e9,1e9,!w);g.undo();if(w?v>bv:v<bv){bv=v;best=m}}
 return best}
async function freeGame(t,lvl){
 const g=new Chess(),cfg={Leicht:[1,.3],Mittel:[2,0],Schwer:[3,0]}[lvl];let last='';
 await V.say(`Freie Partie, Stufe ${lvl}. Du spielst Weiß. Sage zum Beispiel Bauer e4 oder Springer f3. Mit Stellung höre ich deine Figuren auf, mit Gegner die gegnerischen. Weitere Befehle: Wiederholen, Aufgeben, Stopp.`);
 while(alive(t)){
  const r=await hear(t,g);if(quit(r))return;
  if(r.c==='again')continue;
  if(r.c==='pos'){await V.say(desc(g,'w'));continue}
  if(r.c==='opp'){await V.say(desc(g,'b'));continue}
  if(r.c==='repeat'){await V.say(last||'Noch kein Zug gespielt.');continue}
  if(r.c==='resign'){await V.say('Du hast aufgegeben.');return stopAll()}
  if(!r.m)continue;
  const u=doMove(g,r.m);let end=over(g);last=`Du spielst ${mSpeak(u)}. `;
  if(!end){setStatus('Computer denkt …');await sleep(60);const m=pick(g,cfg[0],cfg[1]);doMove(g,m);last+=`Ich spiele ${mSpeak(m)}. `;end=over(g)}
  await V.say(last+end);if(end)return stopAll()}}

/* ===== 3) MANHUNT ===== */
const DIRS=['Norden','Nordosten','Osten','Südosten','Süden','Südwesten','Westen','Nordwesten'];
async function hunt(t,o){
 let me=null,O=null,H=[],cnt=0,done=0,last=Date.now();setStatus('Warte auf GPS-Signal …');
 if(!navigator.geolocation)return V.say('Kein GPS verfügbar.');
 watchId=navigator.geolocation.watchPosition(p=>{const{latitude:la,longitude:lo}=p.coords;if(!O)O={la,lo,mx:111320*Math.cos(la*Math.PI/180)};
  me={x:(lo-O.lo)*O.mx,y:(la-O.la)*110540}},
  e=>{log('GPS: '+e.message);if(e.code===1){alert('Standort-Zugriff blockiert – bitte erlauben.');stopAll()}},{enableHighAccuracy:true,maximumAge:1000,timeout:20000});
 while(alive(t)&&!me)await sleep(400);if(!alive(t))return;
 for(let i=0;i<o.n;i++){const a=Math.random()*6.283,d=o.d*(.9+Math.random()*.3);H.push({x:me.x+d*Math.sin(a),y:me.y+d*Math.cos(a)})}
 const end=Date.now()+o.dur*60000;
 const near=()=>H.map(h=>{const dx=h.x-me.x,dy=h.y-me.y;return{d:Math.hypot(dx,dy),n:DIRS[Math.round(((Math.atan2(dx,dy)*180/Math.PI+360)%360)/45)%8]}}).sort((a,b)=>a.d-b.d)[0];
 const rep=()=>{const s=Math.max(0,Math.round((end-Date.now())/1000)),m=Math.floor(s/60),n=near();
  return`${n.d<50?'Achtung! ':''}Noch ${m?m+' Minuten':''}${s%60>=30?(m?' und ':'')+'30 Sekunden':''}. Der nächste Hunter ist ${Math.round(n.d)} Meter entfernt und nähert sich aus ${n.n}.`};
 const draw=()=>{const c=$('#radar'),x=c.getContext('2d'),R=Math.max(o.d*1.3,200),sc=170/R;x.clearRect(0,0,360,360);x.strokeStyle='#2d4a3a';
  [1/3,2/3,1].forEach(f=>{x.beginPath();x.arc(180,180,170*f,0,7);x.stroke()});
  x.fillStyle='#00e676';x.beginPath();x.arc(180,180,8,0,7);x.fill();
  H.forEach(h=>{let dx=(h.x-me.x)*sc,dy=(me.y-h.y)*sc;const l=Math.hypot(dx,dy);if(l>165){dx*=165/l;dy*=165/l}
   x.fillStyle='#ff5252';x.beginPath();x.arc(180+dx,180+dy,9,0,7);x.fill()});
  x.fillStyle='#9db0c3';x.font='14px sans-serif';x.fillText('N',175,18);x.fillText(Math.round(R)+' m',150,352)};
 const finish=m=>{done=1;V.say(m).then(()=>alive(t)&&stopAll())};
 const tick=()=>{if(!alive(t)||done)return;const now=Date.now(),dt=(now-last)/1000;last=now;
  H.forEach(h=>{const dx=me.x-h.x,dy=me.y-h.y,d=Math.hypot(dx,dy)||1,s=Math.min(o.v*dt,d);h.x+=dx/d*s;h.y+=dy/d*s});
  draw();const n=near(),s=Math.max(0,Math.round((end-now)/1000));
  setStatus(`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')} min · Hunter ${Math.round(n.d)} m (${n.n})`);
  if(n.d<15)finish('Du wurdest eingeholt. Spiel verloren.');
  else if(now>=end)finish('Die Zeit ist abgelaufen. Du hast gewonnen! Gut gelaufen.');
  else if(++cnt%30===0)V.say(rep())};
 tmr=setInterval(tick,1000);
 await V.say(`Manhunt startet. ${o.n} Hunter, ${o.dur} Minuten. Sie sind etwa ${o.d} Meter entfernt. Lauf los! Sage Status für eine Ansage oder Stopp zum Beenden.`);last=Date.now();
 while(alive(t)&&!done){const a=await V.listen();if(!alive(t)||done)return;if(!a.length){await sleep(300);continue}
  const c=a.map(cmd).find(Boolean);if(c==='stop')return stopAll();if(c==='status')await V.say(rep())}}

/* ===== Menü-Verdrahtung ===== */
document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>show(b.dataset.go));
$('#stop').onclick=()=>stopAll();
opt('#s-grade',[7,8,9,10,11,12]);opt('#s-subj',Object.keys(DATA));
const topics=()=>opt('#s-topic',Object.keys(DATA[$('#s-subj').value]));topics();$('#s-subj').onchange=topics;
opt('#c-lvl',['Leicht','Mittel','Schwer']);
opt('#h-dur',[10,15,20,30,45,60].map(v=>[v,v+' Minuten']));opt('#h-n',[1,2,3,4,5]);
opt('#h-v',[[1.4,'Spaziergänger (ca. 5 km/h)'],[2.6,'Jogger (ca. 9 km/h)'],[3.6,'Sprinter (ca. 13 km/h)']]);
opt('#h-d',[150,300,500,800].map(v=>[v,v+' Meter']));$('#h-n').value=2;$('#h-d').value=300;
$('#s-go').onclick=()=>begin(t=>school(t,$('#s-grade').value,$('#s-subj').value,$('#s-topic').value),'Sage: Wiederholen · Weiter · Stopp');
$('#c-open').onclick=()=>needChess()&&begin(openings,'Sage: Springer f3 · Bauer e4 · kurze Rochade · Wiederholen · Weiter · Stopp');
$('#c-puz').onclick=()=>needChess()&&begin(puzzles,'Sage: Dame schlägt f7 · Wiederholen · Lösung · Weiter · Stopp');
$('#c-free').onclick=()=>needChess()&&begin(t=>freeGame(t,$('#c-lvl').value),'Sage: Springer f3 · Stellung · Gegner · Wiederholen · Aufgeben · Stopp');
$('#h-go').onclick=()=>begin(t=>hunt(t,{dur:+$('#h-dur').value,n:+$('#h-n').value,v:+$('#h-v').value,d:+$('#h-d').value}),'Sage: Status · Stopp',1);
speechSynthesis.getVoices();
if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
