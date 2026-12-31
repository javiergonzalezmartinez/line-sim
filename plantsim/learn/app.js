// The page: cover with the map of the course, and the four steps of a lesson (see, bet, try, understand). Every number shown comes from a run in this browser.
const $=i=>document.getElementById(i),esc=s=>glue(String(s)).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])),SEEDS=RUNS.plant,KEY="line-sim.curso",KEY2="line-sim.academia",calm=matchMedia("(prefers-reduced-motion:reduce)").matches;
const COURSE=BLOCKS.flatMap(b=>b.of.map(id=>[...PLANT_LESSONS,...LAB_LESSONS].find(l=>l.id===id))),blockOf=id=>BLOCKS.find(b=>b.of.includes(id)),lessonOf=id=>COURSE.find(l=>l.id===id);
const STEPS=["Ves","Apuestas","Pruebas","Entiendes"],DAYS=["Lun","Mar","Mié","Jue","Vie","Sáb","Dom"],THREE_D={automotive:"automocion",assembly:"montaje",food:"alimentacion",home_care:"hogar",pharma_flow:"farmaceutica"},LOTS={automotive:"contenedores",assembly:"carros"};
const clockText=t=>{const m=Math.floor(t*60),h=Math.floor(m/60);return`${DAYS[Math.floor(h/24)%7]} ${String(h%24).padStart(2,"0")}:${String(Math.floor(m%60/10)*10).padStart(2,"0")}, día ${Math.floor(h/24)+1}`};
const load=k=>{try{return JSON.parse(localStorage.getItem(k))||{}}catch{return{}}},saved=load(KEY),book={cards:{},exams:{},done:{},boss:{},days:[],...load(KEY2)};
const mem=id=>saved[id]||(saved[id]={step:0}),keep=()=>{try{localStorage.setItem(KEY,JSON.stringify(saved));localStorage.setItem(KEY2,JSON.stringify(book))}catch{}};
const today=()=>{const d=new Date();return Math.floor((d-d.getTimezoneOffset()*6e4)/864e5)},plural=(n,a,b)=>`${n} ${n===1?a:b}`;
const namesOf=p=>(p.about&&p.about.es&&p.about.es.names)||{},rest=()=>new Promise(f=>setTimeout(f,0));

// ---- questions that come back: right, they wait longer; wrong, they return tomorrow
const WAIT=[1,3,7,16,35];
function card(key,ok){const c=book.cards[key]||{b:-1};c.b=ok?Math.min(4,c.b+1):0;c.t=today()+WAIT[Math.max(0,c.b)];book.cards[key]=c;keep()}
const dueCards=()=>Object.keys(book.cards).filter(k=>book.cards[k].t<=today()&&question(k)),question=k=>{const [id,i]=k.split(":"),l=lessonOf(id);return l&&l.quiz[i]?{...l.quiz[i],key:k,l}:null};

// ---- runs, a few milliseconds at a time so that the page stays alive
const cache={},first={},text=(l,t,got)=>fill(t,got),val=(m,l)=>{const k=mainOf(l);return m[k.k]*(k.pct?100:1)},showVal=(v,l)=>{const k=mainOf(l);return show1(k.pct?v/100:v,k)};
function one(l,id){const k=l.id+"|"+id;if(!first[k]){const P=plantOf(l,PLANTS,id);P.seed+=l.run;first[k]={P,R:simulate(P)}}return first[k]}
function measure(l,id,progress){const k=l.id+"|"+id;return cache[k]||(cache[k]=(async()=>{const ms=[],n=l.lab?l.runs||RUNS.lab:SEEDS;let t=performance.now();for(let i=0;i<n;i++){const p=plantOf(l,PLANTS,id);if(l.lab)ms.push(labRun(l,p,i+1).m);else{p.seed+=i;const r=simulate(p);ms.push(look(l,p,r))}if(!l.lab||performance.now()-t>30){progress&&progress(i+1,n);await rest();t=performance.now()}}return meanOf(ms)})())}
const startAt=l=>PLANTS[l.plant].warmup+l.day*24+10;

// ---- cover
let hero=null,V=null,L=null,turn=0;
const screen=n=>{for(const k of ["home","lesson","page"])$(k).hidden=k!==n;if(hero)hero.play(n==="home"&&!calm);if(n!=="lesson"&&V){V.stop();V=null;L=null}document.querySelectorAll(".bar a[href]").forEach(a=>a.toggleAttribute("aria-current",n==="page"&&a.getAttribute("href")===location.hash.split("-")[0]))};
const doneIn=b=>b.of.filter(id=>mem(id).done).length;
function home(){
  turn++;screen("home");document.title="Fábricas line-sim";const next=COURSE.find(l=>!mem(l.id).done),some=COURSE.some(l=>mem(l.id).step||mem(l.id).done),n=COURSE.filter(l=>mem(l.id).done).length,open=blockOf((next||COURSE[0]).id);
  $("start").href="#leccion-"+(next||COURSE[0]).id;$("start").textContent=!next?"Repasar las lecciones":some?"Seguir: "+next.title:"Empezar por la primera";
  $("sofar").textContent=n?`Llevas ${n} de ${COURSE.length} lecciones y ${Object.keys(book.exams).length} de ${BLOCKS.length} exámenes.`:"Ocho bloques de cinco lecciones, unos cinco minutos cada una. Puedes seguir el orden o entrar por donde quieras.";
  $("map").innerHTML=BLOCKS.map((b,i)=>{const d=doneIn(b),ex=book.exams[b.id];return`<details${b===open?" open":""} id="bloque-${b.id}"><summary><span class="bn">${i+1}</span><span class="bt"><b>${esc(b.name)}</b><small>${esc(b.text)}</small></span><span class="lane" role="img" aria-label="${d} de 5 lecciones hechas">${b.of.map(id=>`<i class="${mem(id).done?"full":mem(id).step?"half":""}"></i>`).join("")}</span></summary><ol>${b.of.map(id=>{const l=lessonOf(id),m=mem(id);return`<li><a href="#leccion-${id}"><b>${esc(l.title)}</b><span>${esc(l.teaser)}</span><small>${esc(l.learn)}${m.done?". Hecha":m.step?". A medias":""}</small></a></li>`}).join("")}<li><a class="ex" href="#examen-${b.id}"><b>Examen de ${esc(b.name.toLowerCase())}</b><span>Diez preguntas. Se aprueba con ocho.${ex?` Tu mejor nota es ${ex}.`:""}</span></a></li></ol></details>`}).join("");
  const due=dueCards().length;$("w-due").textContent=due?`${plural(due,"pregunta te espera","preguntas te esperan")} hoy.`:"Las preguntas que fallas vuelven al día siguiente. Las que aciertas, cada vez más tarde.";
  $("w-prob").textContent=book.days.includes(today())?"El problema de hoy ya está hecho. Mañana hay otro.":"Hay un problema nuevo cada día y "+PRACTICE.length+" tipos de ejercicio con números siempre distintos.";
  if(!hero){const l=lessonOf("prensa"),a=one(l,null);hero=board($("hero"),{speed:3,at:startAt(l),label:"Planta de automoción animada: los contenedores hacen cola delante de la única prensa"});hero.set(a.P,a.R,namesOf(a.P),l.rows.slice(0,5));hero.play(!calm)}}

// ---- lesson
let S=null;                                     // {got:{id:measure}, on: what the picture shows, seed}
async function open(l){
  const me=++turn;if(V)V.stop();screen("lesson");L=l;S={got:{},on:null,seed:l.lab?3:0};const b=blockOf(l.id),i=BLOCKS.indexOf(b);$("lname").textContent=l.title;$("lwhere").textContent=`${i+1}. ${b.name}, lección ${b.of.indexOf(l.id)+1} de 5`;$("lback").href="#bloque-"+b.id;$("lback").textContent="Volver al curso";document.title=l.title;scrollTo(0,0);
  $("clock").textContent=l.lab?l.view:"";$("pp").textContent=l.lab?"Repetir con otro azar":calm?"Mover":"Pausa";
  V=l.lab?chart($("stage"),{still:calm}):board($("stage"),{speed:l.speed,at:startAt(l),tick:t=>{const x=clockText(t);if($("clock").textContent!==x)$("clock").textContent=x}});show(null);if(!l.lab)V.play(!calm);
  $("card").innerHTML='<p role="status">Calculando…</p>';const m=await measure(l,null);if(me!==turn)return;S.got.base=m;step(Math.min(mem(l.id).step||0,3),true)}
function show(id,still){S.on=id;if(L.lab){const r=labRun(L,plantOf(L,PLANTS,id),S.seed);V.set(r.pic,L.view+". "+(id?L.tries.find(t=>t.id===id).name:"Como estaba"),still)}else{const a=one(L,id);V.set(a.P,a.R,namesOf(a.P),L.rows,L.crews||[])}const last=S.last||mem(L.id).tried;$("ab").hidden=!last||step.now<2;$("abA").setAttribute("aria-pressed",id===null);$("abB").setAttribute("aria-pressed",id!==null)}
$("abA").onclick=()=>show(null);$("abB").onclick=()=>show(S.last||mem(L.id).tried);
$("pp").onclick=()=>{if(BOSSING||!L.lab){V.play(!V.playing);$("pp").textContent=V.playing?"Pausa":"Mover"}else{S.seed+=7;show(S.on)}};
function step(n,quiet){
  const m=mem(L.id);step.now=n;m.step=Math.max(m.step||0,n);keep();if(!L.lab){V.mark(null);V.buttons(null)}
  $("steps").innerHTML=STEPS.map((s,i)=>`<li class="${i<=n?"on":""}"${i===n?' aria-current="step"':""}>${i!==n&&i<=m.step?`<button type="button" data-s="${i}">${s}</button>`:s}</li>`).join("");
  if(n<2&&S.on!==null||n===0)show(null);[see,bet,test,why][n]();if(!quiet)focusCard()}
function focusCard(){const h=$("card").querySelector("h2");if(!h)return;h.tabIndex=-1;h.focus({preventScroll:true});const y=$("card").getBoundingClientRect().top;if(y<0||y>innerHeight*.55)scrollTo({top:scrollY+y-(innerWidth<980?Math.min(330,innerHeight*.4):20),behavior:calm?"auto":"smooth"})}
$("steps").onclick=e=>{const b=e.target.closest("button");if(b)step(+b.dataset.s)};

function see(){
  const v={base:S.got.base},tap=L.tap;$("card").innerHTML=`<h2>Qué está pasando</h2><p>${text(L,L.see,v)}</p>${tap?`<p>${tap}</p><p class="say" id="say" role="status"></p>`:L.lab?"<p>La imagen es una prueba al azar. Repítela unas cuantas veces y mira cuánto cambia.</p>":""}<div class="acts"><button type="button" class="go" id="on">${tap?"Pasar a la apuesta":"Hacer mi apuesta"}</button></div>`;$("on").onclick=()=>step(1);
  if(!tap)return;V.buttons((i,r)=>{V.mark(i);const ok=L.rows[i]===L.focus,q=V.queueAt(i);$("say").className="say "+(ok?"yes":"no");$("say").textContent=ok?text(L,L.tapOk,v):q?`${r.name}: ahora hay ${q} en cola. Busca otra etapa donde el atasco sea de siempre.`:`${r.name}: aquí no espera nadie. Busca la cola que no se vacía.`})}

const stepOf=l=>{const k=mainOf(l),w=l.range[1]-l.range[0];return k.pct?w>30?1:.5:k.d===0?w>2000?50:w>300?10:1:k.d===2?.05:w>20?.5:.1};
function bet(){
  const m=mem(L.id),list=L.bets||L.tries,now=val(S.got.base,L),mid=Math.max(...[L.range?L.range[0]:0,Math.min(L.range?L.range[1]:0,now)]);$("card").innerHTML=`<h2>${esc(L.ask)}</h2><div class="opts" id="opts">${list.map(o=>`<button type="button" data-o="${o.id}" aria-pressed="${m.bet===o.id}"><span>${esc(o.name)}</span>${o.price?`<small>${esc(o.price)}</small>`:""}</button>`).join("")}</div>${L.guess?`<div class="gu"><label>${esc(L.guess)}<output id="gv"></output><input id="g" type="range" min="${L.range[0]}" max="${L.range[1]}" step="${stepOf(L)}" value="${m.guess||mid}"></label><p class="fine">Ahora: ${showVal(now,L)}.</p></div>`:""}<div class="acts"><button type="button" class="go" id="on"${m.bet?"":" disabled"}>Probarlo</button></div>`;
  if(L.guess){const f=()=>{$("gv").textContent=showVal(+$("g").value,L)};$("g").oninput=f;f()}
  $("opts").onclick=e=>{const b=e.target.closest("button");if(!b)return;m.bet=b.dataset.o;keep();[...$("opts").children].forEach(x=>x.setAttribute("aria-pressed",x===b));$("on").disabled=false};
  $("on").onclick=()=>{m.guess=L.guess?+$("g").value:null;m.tried=null;S.last=null;keep();step(2)}}

function rows(){const m=mem(L.id),k=mainOf(L),ids=[null,...L.tries.map(t=>t.id)],top=Math.max(1e-9,m.guess||0,...Object.values(S.got).map(x=>Math.abs(val(x,L))))*1.08,lots=LOTS[L.plant]||"lotes";
  return ids.map(id=>{const t=L.tries.find(x=>x.id===id),r=S.got[id||"base"],mine=!L.bets&&id&&id===m.bet,sub=!r||L.lab?"":[k.k!=="thr"&&`${es(r.thr,r.thr<20?1:0)} ${lots} a la semana`,k.k!=="lead"&&`${es(r.lead)} días de plazo`,k.k==="lead"&&`${es(r.wait,r.wait<10?1:0)} horas de cola`].filter(Boolean).join(", "),mark=mine&&m.guess!=null?`Dijiste ${showVal(m.guess,L)} (raya azul)`:"";
    return`<li><button type="button" data-o="${id||""}" aria-pressed="${S.on===id}"><span>${esc(t?t.name:"Como está ahora")}${mine?" <b>(tu apuesta)</b>":""}</span><em>${r?showVal(val(r,L),L):"Probar"}</em><span class="track">${r?`<i style="width:${100*Math.abs(val(r,L))/top}%"></i>`:""}${mark?`<u style="left:${100*m.guess/top}%"></u>`:""}</span>${r&&(sub||mark)?`<small>${[sub,mark].filter(Boolean).join(". ")}</small>`:""}</button></li>`}).join("")}
function curve(){if(L.lab)return;const a=one(L,null),b=S.on===null?null:one(L,S.on),n=150,from=a.P.warmup,st=(a.P.horizon-from)/n,x=r=>wipSeries(r.R,{from,step:st,n}),A=x(a),Z=b&&x(b),top=Math.max(5,...A,...(Z||[])),line=s=>s.map((v,i)=>`${i?"L":"M"}${(i/(n-1)*600).toFixed(1)} ${(104-94*v/top).toFixed(1)}`).join(""),lots=LOTS[L.plant]||"lotes";
  $("wip").innerHTML=`<svg viewBox="0 0 600 108" preserveAspectRatio="none" role="img" aria-label="Lotes dentro de la planta a lo largo de varias semanas"><path d="M0 104H600" stroke="var(--line)" vector-effect="non-scaling-stroke"/><path d="${line(A)}" fill="none" stroke="${Z?"var(--soft)":"var(--o)"}" stroke-width="2" vector-effect="non-scaling-stroke"/>${Z?`<path d="${line(Z)}" fill="none" stroke="var(--o)" stroke-width="3" vector-effect="non-scaling-stroke"/>`:""}</svg><p>${lots[0].toUpperCase()+lots.slice(1)} dentro de la planta durante ${Math.round((a.P.horizon-from)/168)} semanas, con un máximo de ${top}. ${Z?"En gris, como estaba. En <b>naranja</b>, con el cambio.":""}</p>`}
async function run(id){
  const l=L,m=mem(l.id),me=turn,n=(run.n=(run.n||0)+1);if(id){S.last=id;m.tried=id;keep()}show(id);const t=l.tries.find(x=>x.id===id),say=(x,c="")=>{const e=$("say");if(e){e.className="say "+c;e.textContent=x}};
  $("res").innerHTML=rows();curve();if(!S.got[id||"base"]){say("Simulando…");const r=await measure(l,id,(i,k)=>{if(n===run.n&&me===turn)say(`Simulación ${i} de ${k}`)});if(me!==turn)return;S.got[id]=r;if(step.now!==2)return;$("res").innerHTML=rows()}
  if(n!==run.n)return;let x=t?t.say:l.lab?"Así estaba al principio.":"Así funciona la planta sin tocar nada.";
  if(l.bets&&id===l.betTry&&m.bet){const ok=(l.bets.find(b=>b.id===m.bet)||{}).ok;x=(ok?"Has acertado. ":"No es lo que esperabas. ")+x}else if(m.guess!=null&&id===m.bet){const d=Math.abs(m.guess-val(S.got[id],l))/(l.range[1]-l.range[0]);x+=d<.05?" Y has clavado la cifra.":d<.15?" Tu cifra se ha quedado cerca.":""}
  say(x);$("on").disabled=false}
function test(){
  const m=mem(L.id),n=L.lab?L.runs||RUNS.lab:SEEDS;$("card").innerHTML=`<h2>${L.bets?"Compruébalo":"Tu apuesta, en marcha"}</h2><p class="say" id="say" role="status"></p><ul class="res" id="res"></ul><div class="wip" id="wip"></div><p class="fine">Cada resultado es la media de ${n} simulaciones. Toca las otras opciones para compararlas.</p><div class="acts"><button type="button" class="go" id="on" disabled>Entender por qué</button></div>`;
  $("res").onclick=e=>{const b=e.target.closest("button");if(b){const o=b.dataset.o;run(o||null).then(()=>{const f=$("res")&&$("res").querySelector(`[data-o="${o}"]`);if(f&&document.activeElement===document.body)f.focus({preventScroll:true})})}};$("on").onclick=()=>step(3);const known=id=>L.tries.some(t=>t.id===id)&&id;run(known(m.tried)||L.betTry||known(m.bet)||L.tries[0].id)}

async function why(){
  const l=L,me=turn,m=mem(l.id),t=l.tool;$("card").innerHTML='<h2>Por qué ha pasado</h2><p id="say" role="status">Terminando las opciones que no has probado…</p>';
  for(const x of l.tries)if(!S.got[x.id]){const r=await measure(l,x.id);if(me!==turn||step.now!==3)return;S.got[x.id]=r}
  if(me!==turn||step.now!==3)return;const last=l.tries.some(x=>x.id===m.tried)?m.tried:null;if(!S.last)S.last=last||l.betTry||l.tries[0].id;if(S.on!==S.last)show(S.last);const ids=[null,...l.tries.map(x=>x.id)],next=COURSE[COURSE.indexOf(l)+1],b=blockOf(l.id),end=b.of[4]===l.id;
  $("card").innerHTML=`<h2>Por qué ha pasado</h2>${l.why.map(x=>`<p>${text(l,x,S.got)}</p>`).join("")}
<section class="tool"><h3>${esc(t.name)}</h3><p>${esc(t.text)}</p><p class="formula">${esc(t.formula)}</p><div class="chips" id="pre" role="group" aria-label="Versión">${ids.map(id=>`<button type="button" data-o="${id||""}">${esc(id?l.tries.find(x=>x.id===id).name:"Como estaba")}</button>`).join("")}</div>
<div class="duel" aria-live="polite"><div><strong id="calc"></strong><span>${esc(t.out)}, según la fórmula</span></div>${t.real?'<div><strong id="real"></strong><span id="realn"></span></div>':""}</div>
<div>${t.inputs.map(i=>`<label class="knob">${esc(i.name)}<output id="o-${i.k}"></output><input id="k-${i.k}" type="range" min="${i.min}" max="${i.max}" step="${i.step}"></label>`).join("")}</div><p>${esc(t.gap)}</p><p class="fine">Para usarla con tus números, abre la calculadora <a href="https://javiergonzalezmartinez.github.io/ops-toolkit/pack/${t.link}">${esc(t.linkName)}</a>.</p></section>
<h2>Tres preguntas para acabar</h2><div id="quiz"></div>
<div class="acts"><a class="btn go" href="${end?"#examen-"+b.id:"#leccion-"+next.id}">${end?"Examen del bloque":"Siguiente: "+esc(next.title)}</a>${l.lab?"":`<a class="btn" href="plant3d.html#${THREE_D[l.plant]}">Ver una planta así en 3D</a>`}</div>`;
  const places=i=>i.step<.1?2:i.step<1?1:0,u=t.unit?(t.unit==="%"?" %":" "+t.unit):"",dig=t.digits!=null?t.digits:t.unit==="%"?0:1,out=x=>{const inf=!isFinite(x);$("calc").className=inf?"inf":"";$("calc").textContent=inf?"Sin límite: la cola no deja de crecer":es(x,dig)+u},paint=()=>{const x={};t.inputs.forEach(i=>{x[i.k]=+$("k-"+i.k).value;$("o-"+i.k).textContent=es(x[i.k],Number.isInteger(+x[i.k].toFixed(4))?0:places(i))+(i.unit?" "+i.unit:"")});out(t.calc(x))},press=o=>[...$("pre").children].forEach(b=>b.setAttribute("aria-pressed",b.dataset.o===o));
  const choose=id=>{const r=S.got[id||"base"],x=t.from(plantOf(l,PLANTS,id),r);t.inputs.forEach(i=>{$("k-"+i.k).value=x[i.k]});paint();if(t.real){$("real").textContent=es(t.real(r),dig)+u;$("realn").textContent=t.realName||(l.lab?"Lo que sale en la simulación":"Lo que pasa en la planta")}press(id||"")};
  t.inputs.forEach(i=>{$("k-"+i.k).oninput=()=>{paint();if(t.real){$("real").textContent="–";$("realn").textContent="Con tus números no hay simulación"}press("x")}});$("pre").onclick=e=>{const b=e.target.closest("button");if(b)choose(b.dataset.o||null)};choose(null);
  ask($("quiz"),l.quiz.map((q,i)=>({...q,key:l.id+":"+i,l})),r=>{m.done=1;keep();return`<p class="say">${r.ok===r.n?"Las tres bien. Lección hecha.":`Has acertado ${r.ok} de ${r.n}. Lección hecha: las que has fallado volverán en el repaso.`}</p>`})}

/** Questions one after another. Each answer goes to the spaced review. `blind`: no feedback until the end. */
function ask(box,qs,end,{blind=false,mix=false}={}){
  let i=0,ok=0;const wrong=[];
  const put=()=>{const q=qs[i],order=q.a.map((_,j)=>j);if(mix)order.sort(()=>Math.random()-.5);box.innerHTML=`<p class="fine">Pregunta ${i+1} de ${qs.length}</p><p class="q">${esc(q.q)}</p><div class="opts">${order.map(j=>`<button type="button" data-i="${j}" aria-pressed="false">${esc(q.a[j])}</button>`).join("")}</div><p class="say" role="status"></p><div class="acts"></div>`;
    box.querySelector(".opts").onclick=e=>{const b=e.target.closest("button");if(!b||b.disabled)return;const right=+b.dataset.i===q.ok;if(right)ok++;else wrong.push(q);card(q.key,right);if(blind)return go();[...box.querySelectorAll(".opts button")].forEach(x=>{x.disabled=true;x.setAttribute("aria-pressed",x===b);if(+x.dataset.i===q.ok)x.classList.add("good")});const s=box.querySelector(".say");s.className="say "+(right?"yes":"no");s.textContent=(right?"Eso es. ":"No es esa. ")+q.why;const a=box.querySelector(".acts");a.innerHTML=`<button type="button" class="go nq">${i+1<qs.length?"Siguiente pregunta":"Terminar"}</button>`;a.firstChild.onclick=go;a.firstChild.focus({preventScroll:true})}},
    go=()=>{i++;if(i<qs.length){put();const f=box.querySelector(".opts button");f&&f.focus({preventScroll:true})}else{box.innerHTML=end({ok,n:qs.length,wrong})||"";if(ask.after){const f=ask.after;ask.after=null;f()}}};put()}
