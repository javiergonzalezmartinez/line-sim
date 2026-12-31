// The page: cover, and the four steps of a lesson (see, bet, try, understand). Every number shown comes from a run of engine.js in this browser.
const $=i=>document.getElementById(i),esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])),SEEDS=12,KEY="line-sim.curso",calm=matchMedia("(prefers-reduced-motion:reduce)").matches;
const num=(x,d=1)=>x.toFixed(d).replace(".",","),pct=x=>Math.round(100*x)+" %",STEPS=["Ves","Apuestas","Pruebas","Entiendes"],DAYS=["Lun","Mar","Mié","Jue","Vie","Sáb","Dom"];
const clockText=t=>{const m=Math.floor(t*60),h=Math.floor(m/60);return`${DAYS[Math.floor(h/24)%7]} ${String(h%24).padStart(2,"0")}:${String(Math.floor(m%60/10)*10).padStart(2,"0")}, día ${Math.floor(h/24)+1}`};
let saved={};try{saved=JSON.parse(localStorage.getItem(KEY))||{}}catch{}
const mem=id=>saved[id]||(saved[id]={step:0}),keep=()=>{try{localStorage.setItem(KEY,JSON.stringify(saved))}catch{}};
const namesOf=p=>(p.about&&p.about.es&&p.about.es.names)||{};

// ---- runs: 12 weeks-long simulations per version, a few milliseconds at a time so that the page stays alive
const cache={},first={};
function one(l,id){const k=l.id+"|"+id;if(!first[k]){const P=plantOf(l,PLANTS,id);P.seed+=l.run;first[k]={P,R:simulate(P)}}return first[k]}
function measure(l,id,progress){const k=l.id+"|"+id;return cache[k]||(cache[k]=(async()=>{const ms=[];for(let i=0;i<SEEDS;i++){const p=plantOf(l,PLANTS,id);p.seed+=i;const r=simulate(p);ms.push(look(l,p,r));progress&&progress(i+1);await new Promise(f=>setTimeout(f,0))}return meanOf(ms)})())}

const startAt=l=>PLANTS[l.plant].warmup+l.day*24+10;

// ---- cover
let hero=null,B=null,L=null,turn=0;
function home(){
  if(B){B.stop();B=null}L=null;turn++;$("lesson").hidden=true;$("home").hidden=false;document.title="Fábricas line-sim";
  const next=COURSE.find(l=>!mem(l.id).done)||COURSE[0],some=COURSE.some(l=>mem(l.id).step||mem(l.id).done),all=COURSE.every(l=>mem(l.id).done);$("start").href="#leccion-"+next.id;$("start").textContent=all?"Repasar las lecciones":some?"Seguir aprendiendo":"Empezar a aprender";
  $("list").innerHTML=COURSE.map(l=>{const m=mem(l.id);return`<li><a href="#leccion-${l.id}"><h3>${esc(l.title)}</h3><p>${esc(l.teaser)}</p><small>${esc(l.learn)}. Unos ${l.minutes} minutos.</small><span class="btn${m.done?"":" go"}">${m.done?"Repasar":m.step?"Seguir":"Empezar"}</span></a></li>`}).join("");
  if(!hero){const l=COURSE[0],a=one(l,null);hero=board($("hero"),{speed:3,at:startAt(l),label:"Planta de automoción animada: los contenedores hacen cola delante de la única prensa"});hero.set(a.P,a.R,namesOf(a.P),l.rows.slice(0,5))}hero.play(!calm)}

// ---- lesson
const fill=(t,v)=>t.replace(/\{(\w+)\}/g,(m,k)=>k in v?v[k]:m);
function words(l,all){const m=all.base,p=plantOf(l,PLANTS,null),v={lead:num(m.lead),work:num(m.work,0),wait:num(m.wait,0),thr:num(m.thr,0),change:pct(m.change),open:pct(m.open),crew:pct(m.crew),every:String(p.release_every).replace(".",",")};for(const t of l.tries)if(all[t.id]){v[t.id]=num(all[t.id].lead);v["thr"+t.id.slice(1)]=num(all[t.id].thr,0)}if(all.r15)v.more=pct(all.r15.thr/m.thr-1);return v}
let S=null;                                     // {base, got:{id:measure}, on: what the board shows}
async function open(l){
  const me=++turn;hero&&hero.play(false);if(B)B.stop();L=l;S={got:{},on:null,tap:false};$("home").hidden=true;$("lesson").hidden=false;$("lname").textContent=l.title;document.title=l.title;scrollTo(0,0);
  B=board($("stage"),{speed:l.speed,at:startAt(l),tick:t=>{const x=clockText(t);if($("clock").textContent!==x)$("clock").textContent=x}});show(null);B.play(!calm);$("pp").textContent=calm?"Mover":"Pausa";
  $("card").innerHTML='<p role="status">Calculando la planta…</p>';const m=await measure(l,null);if(me!==turn)return;S.got.base=m;step(Math.min(mem(l.id).step||0,3),true)}
function show(id){const a=one(L,id);S.on=id;B.set(a.P,a.R,namesOf(a.P),L.rows,L.crews||[]);const last=S.last||mem(L.id).tried;$("ab").hidden=!last||step.now<2;$("abA").setAttribute("aria-pressed",id===null);$("abB").setAttribute("aria-pressed",id!==null)}
$("abA").onclick=()=>show(null);$("abB").onclick=()=>show(S.last||mem(L.id).tried);
$("pp").onclick=()=>{B.play(!B.playing);$("pp").textContent=B.playing?"Pausa":"Mover"};
function step(n,quiet){
  const m=mem(L.id);step.now=n;m.step=Math.max(m.step||0,n);keep();B.mark(null);B.buttons(null);
  $("steps").innerHTML=STEPS.map((s,i)=>`<li class="${i<=n?"on":""}"${i===n?' aria-current="step"':""}>${i!==n&&i<=m.step?`<button type="button" data-s="${i}">${s}</button>`:s}</li>`).join("");
  if(n<2)show(null);[see,bet,test,why][n]();if(!quiet)focusCard()}
function focusCard(){const h=$("card").querySelector("h2");if(!h)return;h.tabIndex=-1;h.focus({preventScroll:true});const y=$("card").getBoundingClientRect().top;if(y<0||y>innerHeight*.55)scrollTo({top:scrollY+y-(innerWidth<980?Math.min(330,innerHeight*.4):20),behavior:calm?"auto":"smooth"})}
$("steps").onclick=e=>{const b=e.target.closest("button");if(b)step(+b.dataset.s)};

function see(){
  const v=words(L,{base:S.got.base});$("card").innerHTML=`<h2>Qué está pasando</h2><p>${fill(L.see,v)}</p>${L.tap?`<p>${L.tap}</p><p class="say" id="say" role="status"></p>`:""}<div class="acts"><button type="button" class="go" id="on">${L.tap?"Pasar a la apuesta":"Hacer mi apuesta"}</button></div>`;$("on").onclick=()=>step(1);
  if(!L.tap)return;B.buttons((i,r)=>{B.mark(i);const ok=L.rows[i]===L.focus,q=B.queueAt(i);$("say").className="say "+(ok?"yes":"no");$("say").textContent=ok?fill(L.tapOk,v):q?`${r.name}: ahora hay ${q} en cola. Busca otra etapa donde se acumulen más.`:`${r.name}: aquí no espera nadie. Busca la cola más larga.`})}

function bet(){
  const m=mem(L.id),list=L.bets||L.tries,mid=Math.round(10*S.got.base.lead)/10;$("card").innerHTML=`<h2>${esc(L.ask)}</h2><div class="opts" id="opts">${list.map(o=>`<button type="button" data-o="${o.id}" aria-pressed="${m.bet===o.id}"><span>${esc(o.name)}</span>${o.price?`<small>${esc(o.price)}</small>`:""}</button>`).join("")}</div>${L.guess?`<div class="gu"><label>${esc(L.guess)}<output id="gv"></output><input id="g" type="range" min="${L.range[0]}" max="${L.range[1]}" step="0.1" value="${m.guess||mid}"></label><p class="fine">Ahora son ${num(S.got.base.lead)} días.</p></div>`:""}<div class="acts"><button type="button" class="go" id="on"${m.bet?"":" disabled"}>Probarlo en la planta</button></div>`;
  if(L.guess){const f=()=>{$("gv").textContent=num(+$("g").value)+" días"};$("g").oninput=f;f()}
  $("opts").onclick=e=>{const b=e.target.closest("button");if(!b)return;m.bet=b.dataset.o;keep();[...$("opts").children].forEach(x=>x.setAttribute("aria-pressed",x===b));$("on").disabled=false};
  $("on").onclick=()=>{m.guess=L.guess?+$("g").value:null;m.tried=null;S.last=null;keep();step(2)}}

function rows(){const m=mem(L.id),ids=[null,...L.tries.map(t=>t.id)],top=Math.max(S.got.base.lead,...Object.values(S.got).map(x=>x.lead),m.guess||0)*1.08;
  return ids.map(id=>{const t=L.tries.find(x=>x.id===id),r=S.got[id||"base"],name=t?t.name:L.start?"Uno cada "+num(plantOf(L,PLANTS,null).release_every)+" horas (como está)":"Como está ahora",mine=!L.bets&&id&&id===m.bet;
    return`<li><button type="button" data-o="${id||""}" aria-pressed="${S.on===id}"><span>${esc(name)}${mine?" <b>(tu apuesta)</b>":""}</span><em>${r?num(r.lead)+" días":"Probar"}</em><span class="track">${r?`<i style="width:${100*r.lead/top}%"></i>`:""}${mine&&m.guess?`<u style="left:${100*m.guess/top}%"></u>`:""}</span>${r?`<small>${num(r.thr,0)} ${L.plant==="assembly"?"carros":"contenedores"} a la semana, ${num(r.wait,r.wait<10?1:0)} horas de cola${mine&&m.guess?`. Dijiste ${num(m.guess)} días (raya azul)`:""}</small>`:""}</button></li>`}).join("")}
function curve(){const a=one(L,null),b=S.on===null?null:one(L,S.on),n=150,from=a.P.warmup,st=(a.P.horizon-from)/n,x=r=>wipSeries(r.R,{from,step:st,n}),A=x(a),Z=b&&x(b),top=Math.max(5,...A,...(Z||[])),line=s=>s.map((v,i)=>`${i?"L":"M"}${(i/(n-1)*600).toFixed(1)} ${(104-94*v/top).toFixed(1)}`).join("");
  $("wip").innerHTML=`<svg viewBox="0 0 600 108" preserveAspectRatio="none" role="img" aria-label="Lotes dentro de la planta a lo largo de seis semanas o más"><path d="M0 104H600" stroke="var(--line)" vector-effect="non-scaling-stroke"/><path d="${line(A)}" fill="none" stroke="${Z?"var(--soft)":"var(--o)"}" stroke-width="2" vector-effect="non-scaling-stroke"/>${Z?`<path d="${line(Z)}" fill="none" stroke="var(--o)" stroke-width="3" vector-effect="non-scaling-stroke"/>`:""}</svg><p>${L.plant==="assembly"?"Carros":"Contenedores"} dentro de la planta durante ${Math.round((a.P.horizon-from)/168)} semanas, con un máximo de ${top}. ${Z?"En gris, como estaba. En <b>naranja</b>, con el cambio.":""}</p>`}
async function run(id){
  const l=L,m=mem(l.id),me=turn,n=(run.n=(run.n||0)+1);if(id){S.last=id;m.tried=id;keep()}show(id);const t=l.tries.find(x=>x.id===id),say=(x,c="")=>{const e=$("say");if(e){e.className="say "+c;e.textContent=x}};
  $("res").innerHTML=rows();curve();if(!S.got[id||"base"]){say(`Simulando ${SEEDS} veces…`);const r=await measure(l,id,i=>{if(n===run.n&&me===turn)say(`Simulación ${i} de ${SEEDS}`)});if(me!==turn)return;S.got[id]=r;if(step.now!==2)return;$("res").innerHTML=rows()}
  if(n!==run.n)return;let x=t?t.say:"Así funciona la planta sin tocar nada.";
  if(l.bets&&id===l.betTry&&m.bet){const ok=l.bets.find(b=>b.id===m.bet).ok;x=(ok?"Has acertado. ":"No es lo que esperabas. ")+x}else if(m.guess&&id===m.bet){const d=Math.abs(m.guess-S.got[id].lead);x+=d<.15?" Y has clavado el plazo.":d<.45?" Tu plazo se ha quedado cerca.":""}
  say(x);$("on").disabled=false}
function test(){
  const m=mem(L.id);$("card").innerHTML=`<h2>${L.bets?"Prueba distintos ritmos":"Tu apuesta, en marcha"}</h2><p class="say" id="say" role="status"></p><ul class="res" id="res"></ul><div class="wip" id="wip"></div><p class="fine">Cada resultado es la media de ${SEEDS} simulaciones con averías y tiempos distintos. ${L.bets?"Toca otros ritmos para compararlos.":"Toca las otras opciones para compararlas."}</p><div class="acts"><button type="button" class="go" id="on" disabled>Entender por qué</button></div>`;
  $("res").onclick=e=>{const b=e.target.closest("button");if(b){const o=b.dataset.o;run(o||null).then(()=>{const f=$("res")&&$("res").querySelector(`[data-o="${o}"]`);if(f&&document.activeElement===document.body)f.focus({preventScroll:true})})}};$("on").onclick=()=>step(3);run(m.tried||L.betTry||m.bet||L.tries[0].id)}

async function why(){
  const l=L,me=turn,m=mem(l.id),t=l.tool;$("card").innerHTML='<h2>Por qué ha pasado</h2><p id="say" role="status">Terminando las opciones que no has probado…</p>';
  for(const x of l.tries)if(!S.got[x.id]){const r=await measure(l,x.id);if(me!==turn||step.now!==3)return;S.got[x.id]=r}
  if(me!==turn||step.now!==3)return;if(!S.last&&!m.tried)S.last=l.tries[0].id;show(S.last||m.tried);const v=words(l,S.got),ids=[null,...l.tries.map(x=>x.id)],nextL=COURSE[COURSE.indexOf(l)+1];
  $("card").innerHTML=`<h2>Por qué ha pasado</h2>${l.why.map(x=>`<p>${fill(x,v)}</p>`).join("")}
<section class="tool"><h3>${esc(t.name)}</h3><p>${esc(t.text)}</p><p class="formula">${esc(t.formula)}</p><div class="chips" id="pre" role="group" aria-label="Versión de la planta">${ids.map(id=>`<button type="button" data-o="${id||""}">${esc(id?l.tries.find(x=>x.id===id).name:"Como estaba")}</button>`).join("")}</div>
<div class="duel" aria-live="polite"><div><strong id="calc"></strong><span>${esc(t.out)}, según la fórmula</span></div><div><strong id="real"></strong><span id="realn"></span></div></div>
<div>${t.inputs.map(i=>`<label class="knob">${esc(i.name)}<output id="o-${i.k}"></output><input id="k-${i.k}" type="range" min="${i.min}" max="${i.max}" step="${i.step}"></label>`).join("")}</div><p>${esc(t.gap)}</p><p class="fine">Para usarla con tus números, abre la calculadora <a href="https://javiergonzalezmartinez.github.io/ops-toolkit/pack/${t.link}">${esc(t.linkName)}</a>.</p></section>
<h2>Una más, para comprobar</h2><p>${esc(l.quiz.q)}</p><div class="opts" id="quiz">${l.quiz.a.map((a,i)=>`<button type="button" data-i="${i}" aria-pressed="false">${esc(a)}</button>`).join("")}</div><p class="say" id="qs" role="status"></p>
<div class="acts"><a class="btn go" href="${nextL?"#leccion-"+nextL.id:"#aprender"}">${nextL?"Siguiente: "+esc(nextL.title):"Ver todas las lecciones"}</a><a class="btn" href="plant3d.html#${l.plant==="assembly"?"montaje":"automocion"}">Seguir con esta planta en 3D</a></div>`;
  const places=i=>i.step<.1?2:i.step<1?1:0,out=x=>{const inf=!isFinite(x);$("calc").className=inf?"inf":"";$("calc").textContent=inf?"Sin límite: la cola no deja de crecer":t.unit==="%"?Math.round(x)+" %":num(x)+(t.unit==="h"?" h":"")},paint=()=>{const x={};t.inputs.forEach(i=>{x[i.k]=+$("k-"+i.k).value;$("o-"+i.k).textContent=num(x[i.k],places(i))+(i.unit?" "+i.unit:"")});out(t.calc(x))};
  const pick=id=>{const r=S.got[id||"base"],x=t.from(plantOf(l,PLANTS,id),r);t.inputs.forEach(i=>{$("k-"+i.k).value=x[i.k]});paint();const y=t.real(r);$("real").textContent=t.unit==="%"?Math.round(y)+" %":num(y)+(t.unit==="h"?" h":"");$("realn").textContent=(t.realName||"Lo que pasa en la planta");[...$("pre").children].forEach(b=>b.setAttribute("aria-pressed",b.dataset.o===(id||"")))};
  t.inputs.forEach(i=>{$("k-"+i.k).oninput=()=>{paint();$("real").textContent="–";$("realn").textContent="Con tus números no hay planta simulada";[...$("pre").children].forEach(b=>b.setAttribute("aria-pressed",false))}});$("pre").onclick=e=>{const b=e.target.closest("button");if(b)pick(b.dataset.o||null)};pick(null);
  $("quiz").onclick=e=>{const b=e.target.closest("button");if(!b)return;const ok=+b.dataset.i===l.quiz.ok;[...$("quiz").children].forEach(x=>x.setAttribute("aria-pressed",x===b));$("qs").className="say "+(ok?"yes":"no");$("qs").textContent=(ok?"Eso es. ":"No es esa. ")+l.quiz.why;if(ok){m.done=1;keep()}}}

function route(){
  const h=location.hash.slice(1),old=h.match(/^page=([\w.-]+\.html)$/);if(old){location.replace(old[1]);return}      // links to the old page with one long menu
  const l=COURSE.find(x=>"leccion-"+x.id===h);if(l){if(l!==L)open(l);return}
  const was=!$("lesson").hidden;if(was||!hero)home();const e=h&&document.getElementById(h);if(h==="aprender"||h==="simular")e.scrollIntoView();else if(was||h==="inicio")scrollTo(0,0)}
addEventListener("hashchange",route);route();self.__learn={get B(){return B},get S(){return S},COURSE,measure};
