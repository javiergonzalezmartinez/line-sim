// The course as a whole: its eight blocks, and what every lesson needs from a run. No page code here, so that Node can test it.
const BLOCKS=[
{id:"flujo",name:"Ver el flujo",text:"Dónde se va el tiempo y por qué casi nunca es trabajando.",of:["espera","little","prensa","yogur","camion"]},
{id:"capacidad",name:"Capacidad",text:"Quién marca el ritmo, cuánto aguanta y qué pasa cuando lo mejoras.",of:["ritmo","mueve","combo","oee","retrabajo"]},
{id:"personas",name:"Personas y turnos",text:"Repartir trabajo y gente para que las manos lleguen donde está la cola.",of:["balanceo","manos","poli","colas","prioridad"]},
{id:"lotes",name:"Lotes y trabajo en curso",text:"Lotes, cambios y cuántas cosas conviene tener empezadas a la vez.",of:["lotes","eoq","conwip","tanques","desorden"]},
{id:"stock",name:"Demanda y stock",text:"Cuánto guardar, cuándo pedir y por qué los pedidos se vuelven locos.",of:["kanban","seguridad","proveedor","diario","latigo"]},
{id:"averias",name:"Variabilidad y averías",text:"El azar, las paradas y las fechas que se pueden prometer.",of:["dados","averias","repuesto","respaldo","promesa"]},
{id:"calidad",name:"Calidad",text:"Defectos que se multiplican, muestras que engañan y medidas que fallan.",of:["cadena","cpk","muestreo","inspeccion","medir"]},
{id:"datos",name:"Decidir con datos",text:"Distinguir una mejora de una racha y una señal de un ruido.",of:["senal","embudo","suerte","regresion","simpson"]}];

const avg=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:0,spread=a=>{const m=avg(a);return m?Math.sqrt(avg(a.map(x=>(x-m)*(x-m))))/m:0};
const copyOf=x=>JSON.parse(JSON.stringify(x)),stageOf=(p,n)=>p.stages.find(s=>s.name===n);
const RUNS={plant:12,lab:400};
const meanOf=ms=>Object.fromEntries(Object.keys(ms[0]).map(k=>[k,avg(ms.map(m=>m[k]))]));
/** The plant (or the numbers of a laboratory) with one thing changed; `id` null is how it starts. */
function plantOf(lesson,plants,id){
  const t=lesson.tries.find(x=>x.id===id);if(lesson.lab)return{...lesson.x,...(t?t.set:{})};
  const p=copyOf(plants[lesson.plant]);if(lesson.start)lesson.start(p);if(t)t.f(p);return p}
/** What a lesson looks at in one run of a plant: lead time, output, lots inside, and the focus stage. */
function look(lesson,P,R){
  const k=P.stages.findIndex(s=>s.name===lesson.focus),F=P.stages[k],proc=F.kind==="process",rec=[],lo=P.warmup,hi=P.horizon,team=(lesson.crews||[])[0];let man=0,lots=0,wip=0,late=0,due=0;const days=[];
  for(const b of R.batches){let mine=0;for(const r of b.t){if(r[0]===k&&r[1]>=lo&&r[1]<hi)rec.push(r);const s=P.stages[r[0]];if(s.crew&&s.crew===team)mine+=(s.crew_n==null?1:s.crew_n)*r[7].reduce((a,g)=>a+g[2]-g[1],0)}
    const inn=b.e==null?b.r:b.e;wip+=Math.max(0,Math.min(hi,b.d==null?hi:b.d)-Math.max(lo,inn));
    if(b.d!=null&&b.d>=lo&&b.d<hi){man+=mine;lots++;if(!b.rej){days.push((b.d-b.r)/24);if(P.due_h!=null){due++;if(b.d>b.r+(typeof P.due_h==="object"?P.due_h[b.p]:P.due_h))late++}}}}
  rec.sort((a,b)=>a[1]-b[1]);days.sort((a,b)=>a-b);const u=R.util[k],split=leadSplitOf(P,R),c=R.crews&&R.crews[team],set=r=>r[7].some(g=>g[0]==="setup"),busy=u.process+u.setup+u.repair+u.pm,leave=r=>proc?r[6]:r[3],inside=wip/(hi-lo);
  return{lead:R.leadDays,thr:R.throughput,wip:inside,inside:R.throughput?inside/R.throughput*7:0,p85:days[Math.floor(days.length*.85)]||0,late:due?late/due:0,work:split.parts.work/Math.max(1,split.n),
    wait:avg(rec.map(r=>(proc?r[2]:r[3])-r[1])),queue:avg(rec.map(r=>leave(r)-r[1])),change:avg(rec.map(r=>set(r)?1:0)),tau:avg(rec.map(r=>r[3]-r[6])),hold:avg(rec.map(r=>r[4]-r[6])),cs:spread(rec.map(r=>r[3]-r[6])),ca:spread(rec.slice(1).map((r,i)=>r[1]-rec[i][1])),
    busy,used:busy+u.blocked,open:busy*(c?R.window*Math.max(...P.crews[team].shifts.map(x=>x[2]))/c.there:1),man:man/Math.max(1,lots),crew:c?c.used/c.there:0,people:c?c.used/c.there*Math.max(...P.crews[team].shifts.map(x=>x[2])):0}}
let leadSplitOf=typeof leadSplit==="function"?leadSplit:null;
/** One run of a laboratory: the numbers it measures. `draw` is what the picture needs. */
const labRun=(l,x,seed)=>l.run(x,makeRngOf(seed));
let makeRngOf=typeof makeRng==="function"?makeRng:null;
/** Every number of a lesson: { base: {...}, try: {...} }. Used by the tests; the page does the same a little at a time. */
function measureOf(l,plants,id,simulate){return meanOf(Array.from({length:l.lab?l.runs||RUNS.lab:RUNS.plant},(_,i)=>{const p=plantOf(l,plants,id);if(l.lab)return labRun(l,p,i+1).m;p.seed+=i;return look(l,p,simulate(p))}))}
const DEFAULT_MAIN={k:"lead",name:"plazo",unit:"días",d:1};
const mainOf=l=>l.main||DEFAULT_MAIN;
const es=(x,d=1)=>{if(!isFinite(x))return"sin límite";const [a,b]=Math.abs(x).toFixed(d).split("."),g=a.length>3?a.replace(/\B(?=(\d{3})+$)/g,"."):a,t=g+(b?","+b:"");return(x<0&&+x.toFixed(d)!==0?"−":"")+t};
const show1=(x,m)=>m.pct?es(100*x,m.d||0)+" %":es(x,m.d)+(m.unit?" "+m.unit:"");
/** Fill {version.metric:format} in a text: a number of decimals, or % for a share. */
const glue=s=>s.replace(/ (?=[%€])/g,"\u00a0"),fill=(t,got)=>glue(t.replace(/\{(\w+)\.(\w+):(\d|%\d?)\}/g,(m,id,k,f)=>{const v=(got[id]||{})[k];if(v==null)return"…";return f[0]==="%"?es(100*v,+(f[1]||0))+" %":es(v,+f)}));
if(typeof module!=="undefined"){const e=require("../engine.js");leadSplitOf=e.leadSplit;makeRngOf=e.makeRng;module.exports={BLOCKS,RUNS,plantOf,look,meanOf,labRun,measureOf,mainOf,show1,fill,es,stageOf,copyOf,avg}}
