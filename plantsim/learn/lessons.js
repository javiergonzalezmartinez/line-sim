// `run` and `day`: which of the 12 simulations the board shows (one close to the average) and the day it starts at.
// The course: what each lesson asks, what it lets you try and the formula it compares with the plant. No page code here, so that Node can test it.
// Numbers in the texts are written as {name} and filled in with what the simulation gives, never by hand.
const stageOf=(p,n)=>p.stages.find(s=>s.name===n);
const COURSE=[
{id:"prensa",plant:"automotive",title:"¿Compras otra prensa?",teaser:"Una sola prensa, tres piezas y una cola que no baja. Hay cuatro propuestas sobre la mesa.",minutes:4,learn:"Cuello de botella y cambios de formato",
 focus:"Stamping",rows:["Stamping","Robot welding","Geometry check","E-coat and oven","Parts assembly","Leak and torque test"],speed:3,run:6,day:14,
 see:"Esta planta hace piezas para coches. Entra un contenedor cada {every} horas y tarda {lead} días en salir, aunque solo se trabaja en él {work} horas. El resto espera.",
 tap:"Mira la planta un momento y toca la etapa donde se atascan los contenedores.",tapOk:"Eso es. Cada contenedor espera de media {wait} horas delante de la prensa.",
 ask:"Tienes dinero para una sola cosa. ¿Cuál eliges?",guess:"¿En cuántos días se quedará el plazo?",range:[1,3.5],
 tries:[
  {id:"maquina",name:"Comprar otra prensa",price:"Una máquina nueva",f:p=>{stageOf(p,"Stamping").servers=2},say:"Funciona. Con dos prensas la cola desaparece. También es lo más caro de la lista."},
  {id:"cambio",name:"Cambiar el troquel en la mitad de tiempo",price:"Un proyecto de mejora",f:p=>{stageOf(p,"Stamping").changeover/=2},say:"Funciona. Cada cambio pasa de 45 a 22 minutos y la prensa recupera horas para estampar."},
  {id:"agrupar",name:"Agrupar piezas iguales en la cola",price:"Gratis",f:p=>{p.dispatch="same_product_first"},say:"Funciona, y no has comprado nada. Con piezas iguales seguidas, el troquel se cambia menos veces."},
  {id:"soldar",name:"Añadir otra celda de soldadura",price:"Una máquina nueva",f:p=>{stageOf(p,"Robot welding").servers++},say:"No sirve. Los contenedores siguen esperando delante de la prensa, que es la que marca el ritmo."}],
 why:["La prensa no iba lenta. Perdía el tiempo cambiando de troquel: lo hacía en el {change} de los contenedores, y cada cambio son 45 minutos.","Por eso casi da igual comprar otra prensa ({maquina} días) que agrupar piezas iguales ({agrupar} días). Las dos cosas le devuelven horas al mismo sitio. Mejorar otra etapa no cambia nada."],
 tool:{name:"Capacidad y cambios de formato",text:"Horas que pide cada contenedor, divididas entre las horas que hay. Por encima del 100 %, la cola crece.",link:"X04_Takt_Balanceo_SMED.html",linkName:"Takt, balanceo y SMED",
  formula:"ocupación = (estampar + cambios × duración + averías) ÷ (horas entre contenedores × prensas)",out:"Ocupación de la prensa",unit:"%",
  inputs:[{k:"every",name:"Entra un contenedor cada",min:1.2,max:2.4,step:.05,unit:"h"},{k:"change",name:"Contenedores con cambio de troquel",min:0,max:100,step:1,unit:"%"},{k:"setup",name:"Duración del cambio",min:0,max:60,step:1,unit:"min"},{k:"servers",name:"Prensas",min:1,max:3,step:1,unit:""}],
  calc:x=>100*(1+x.change/100*x.setup/60+.06*1.5)/(x.every*x.servers),
  from:(p,m)=>({every:p.release_every,change:Math.round(100*m.change),setup:Math.round(60*stageOf(p,"Stamping").changeover),servers:stageOf(p,"Stamping").servers}),real:m=>100*m.busy,
  gap:"La fórmula y la planta casi coinciden, con una diferencia: una prensa real no puede pasar del 100 %. Lo que sobra no se ve en la ocupación, se ve en la cola."},
 quiz:{q:"En otra fábrica, la máquina más ocupada trabaja al 60 % y no tiene cola. ¿Qué pasa con el plazo si compras otra igual?",a:["Baja casi a la mitad","No cambia casi nada","Sube"],ok:1,why:"Si no hay cola, no hay espera que quitar. Mira dónde esperan los lotes antes de comprar."}},
{id:"manos",plant:"assembly",title:"Bancos vacíos y cola en la puerta",teaser:"En esta fábrica de bicicletas sobran bancos, y aun así los carros esperan.",minutes:4,learn:"Takt y personas",
 focus:"Bicycle assembly",rows:["Wheel building","Frame preparation","Bicycle assembly","Road test","Packing"],speed:3,run:3,day:8,crews:["Assemblers","Testers"],
 see:"Un carro lleva 20 bicicletas y tarda {lead} días en cruzar el taller. Los bancos de montaje solo están ocupados el {open} de la jornada. Con esa cifra nadie diría que hay un problema.",
 tap:"Fíjate en los bancos, en la gente y en las colas. Toca la etapa donde más esperan los carros.",tapOk:"Ahí es. Cada carro espera de media {wait} horas, con bancos libres justo al lado.",
 ask:"¿Qué cambiarías para que los carros salgan antes?",guess:"¿En cuántos días se quedará el plazo?",range:[1.5,4.5],
 tries:[
  {id:"banco",name:"Poner otro banco de montaje",price:"Un banco nuevo",f:p=>{stageOf(p,"Bicycle assembly").servers++},say:"Ayuda un poco, y no por tener más sitio: con más bancos se cambia menos de modelo. Pero sigue faltando gente."},
  {id:"persona",name:"Un montador más en cada turno",price:"Dos sueldos",f:p=>{p.crews.Assemblers.shifts.forEach(x=>{x[2]++})},say:"Es lo que más acorta el plazo. Los bancos ya estaban ahí, faltaba quien los usara."},
  {id:"cambio",name:"Cambiar de modelo en la mitad de tiempo",price:"Un proyecto de mejora",f:p=>{stageOf(p,"Bicycle assembly").changeover/=2},say:"Funciona bastante bien. Cada cambio ocupa a dos personas, así que acortarlo te devuelve manos sin contratar."},
  {id:"probador",name:"Otra persona para probar bicicletas",price:"Dos sueldos",f:p=>{p.crews.Testers.shifts.forEach(x=>{x[2]++})},say:"No se nota. Quien prueba ya tenía tiempo de sobra. Has puesto gente donde no hay cola."}],
 why:["Mirabas las máquinas y el límite eran las personas. Los seis montadores de cada turno se reparten entre cuatro tipos de banco y están ocupados el {crew} de su jornada.","Con una persona más por turno el plazo baja a {persona} días. Con otro banco se queda en {banco}."],
 tool:{name:"Takt y personas",text:"Horas de persona que pide cada carro, divididas entre las horas que pasan entre un carro y el siguiente. Eso es la gente que necesitas trabajando a la vez.",link:"X46_Takt_equilibrado.html",linkName:"Takt y equilibrado de línea",
  formula:"personas = horas de persona por carro ÷ horas entre carros",out:"Montadores necesarios",unit:"personas",
  inputs:[{k:"every",name:"Entra un carro cada",min:2,max:5,step:.1,unit:"h"},{k:"work",name:"Horas de persona por carro",min:8,max:26,step:.1,unit:"h"}],
  calc:x=>x.work/x.every,from:(p,m)=>({every:p.release_every,work:Math.round(10*m.man)/10}),real:m=>m.people,realName:"Trabajando de media en la planta",
  gap:"Si la fórmula pide casi tantas personas como tienes, no queda margen para una avería ni para dos carros a la vez, y aparece la cola. Por eso la séptima persona cambia tanto el plazo aunque no llegue a llenar su jornada."},
 quiz:{q:"Un banco está parado y hay tres carros esperando delante. ¿Qué miras primero?",a:["Si hay alguien libre para usarlo","Si se puede comprar otro banco","Si los carros llegan demasiado pronto"],ok:0,why:"Un banco vacío con cola delante casi siempre espera a alguien o algo: una persona, un material o un permiso."}},
{id:"ritmo",plant:"automotive",title:"¿Y si metes más trabajo?",teaser:"Han vendido un 20 % más. La planta parece ir holgada. ¿Lo aceptas?",minutes:5,learn:"Saturación y la fórmula de Kingman",
 focus:"Stamping",rows:["Stamping","Robot welding","Geometry check","E-coat and oven","Parts assembly","Leak and torque test"],speed:3,run:5,day:12,start:p=>{p.release_every=1.8},
 see:"La misma planta de piezas, con un poco menos de trabajo. Entra un contenedor cada {every} horas, sale en {lead} días y apenas hay cola. Salen {thr} a la semana.",
 ask:"Ventas ha cerrado un 20 % más: un contenedor cada 1,5 horas en vez de cada 1,8. ¿Qué pasará?",
 bets:[{id:"todo",name:"Saldrá un 20 % más, en el mismo plazo"},{id:"lento",name:"Saldrá un 20 % más, con algo más de plazo"},{id:"atasco",name:"Saldrá menos de un 20 % más, con mucho más plazo",ok:true}],betTry:"r15",
 tries:[
  {id:"r20",name:"Uno cada 2 horas",f:p=>{p.release_every=2},say:"Con menos trabajo casi no hay cola. El plazo apenas mejora, porque ya era casi todo trabajo y esperas fijas."},
  {id:"r17",name:"Uno cada 1,7 horas",f:p=>{p.release_every=1.7},say:"Todavía aguanta. Sale más y el plazo sube poco."},
  {id:"r16",name:"Uno cada 1,6 horas",f:p=>{p.release_every=1.6},say:"Aquí se rompe. Solo son seis minutos menos que con 1,7, y el plazo se dispara."},
  {id:"r15",name:"Uno cada 1,5 horas",f:p=>{p.release_every=1.5},say:"No sale un 20 % más: la prensa ya no da para tanto. Lo que no cabe se queda en la cola, que crece cada semana."}],
 why:["Con un contenedor cada 1,8 horas salían {thr} a la semana. Has metido un 20 % más y salen {thr15}, un {more} más. El plazo ha pasado de {lead} a {r15} días.","Cerca del límite, cada minuto cuenta. Y si lo pasas, no hay un plazo estable: estos {r15} días son la media de seis semanas, y serían más si siguieras simulando."],
 tool:{name:"Fórmula de Kingman",text:"Calcula la espera delante de una máquina a partir de lo ocupada que está y de lo irregulares que son las llegadas y el trabajo.",link:"X21_Kingman.html",linkName:"Cola G/G/1: fórmula de Kingman",
  formula:"espera = ocupación ÷ (1 − ocupación) × (irregularidad de llegadas² + del trabajo²) ÷ 2 × horas por contenedor",out:"Espera delante de la prensa",unit:"h",
  inputs:[{k:"every",name:"Entra un contenedor cada",min:1.5,max:2.4,step:.01,unit:"h"},{k:"tau",name:"Horas de prensa por contenedor",min:1,max:2,step:.01,unit:"h"},{k:"ca",name:"Irregularidad de las llegadas",min:0,max:1.5,step:.01,unit:""},{k:"cs",name:"Irregularidad del trabajo",min:0,max:1.5,step:.01,unit:""}],
  calc:x=>{const r=x.tau/x.every;return r>=1?Infinity:r/(1-r)*(x.ca*x.ca+x.cs*x.cs)/2*x.tau},
  from:(p,m)=>({every:p.release_every,tau:+m.tau.toFixed(2),ca:+m.ca.toFixed(2),cs:+m.cs.toFixed(2)}),real:m=>m.queue,
  gap:"La fórmula acierta en la forma: cerca del 100 % la espera se dispara. En la cifra se pasa, porque supone que cada llegada va por libre. Aquí los contenedores entran a ritmo fijo y el almacén solo los desordena un poco, así que un hueco largo se compensa enseguida."},
 quiz:{q:"Una máquina va al 92 % y te piden un 5 % más de trabajo. ¿Qué esperas de su cola?",a:["Que crezca un 5 %","Que no se note, aún queda un 8 %","Que pueda crecer más del doble"],ok:2,why:"Pasa del 92 al 97 %. En la fórmula, ocupación ÷ (1 − ocupación) sube de 11,5 a 28: unas dos veces y media."}}];

const avg=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:0,spread=a=>{const m=avg(a);return m?Math.sqrt(avg(a.map(x=>(x-m)*(x-m))))/m:0};
const copyOf=x=>JSON.parse(JSON.stringify(x));
/** The plant of a lesson with one thing changed; `id` null is the plant as it starts. */
function plantOf(lesson,plants,id){const p=copyOf(plants[lesson.plant]);if(lesson.start)lesson.start(p);const t=lesson.tries.find(x=>x.id===id);if(t)t.f(p);return p}
/** What the lesson looks at in one run: lead time, output, and the focus stage. */
function look(lesson,P,R){
  const k=P.stages.findIndex(s=>s.name===lesson.focus),rec=[],lo=P.warmup,hi=P.horizon;let man=0,lots=0;
  for(const b of R.batches){let mine=0;for(const r of b.t){if(r[0]===k&&r[1]>=lo&&r[1]<hi)rec.push(r);const s=P.stages[r[0]];if(s.crew&&s.crew===(lesson.crews||[])[0])mine+=(s.crew_n==null?1:s.crew_n)*r[7].reduce((a,g)=>a+g[2]-g[1],0)}if(b.d!=null&&b.d>=lo&&b.d<hi){man+=mine;lots++}}
  rec.sort((a,b)=>a[1]-b[1]);const u=R.util[k],split=leadSplitOf(P,R),c=R.crews&&R.crews[(lesson.crews||[])[0]],set=r=>r[7].some(g=>g[0]==="setup");
  return{lead:R.leadDays,thr:R.throughput,work:split.parts.work/Math.max(1,split.n),wait:avg(rec.map(r=>r[2]-r[1])),queue:avg(rec.map(r=>r[6]-r[1])),change:avg(rec.map(r=>set(r)?1:0)),tau:avg(rec.map(r=>r[3]-r[6])),cs:spread(rec.map(r=>r[3]-r[6])),
    ca:spread(rec.slice(1).map((r,i)=>r[1]-rec[i][1])),busy:u.process+u.setup+u.repair+u.pm,open:(u.process+u.setup+u.repair+u.pm)*(c?R.window*Math.max(...P.crews[lesson.crews[0]].shifts.map(x=>x[2]))/c.there:1),man:man/Math.max(1,lots),crew:c?c.used/c.there:0,people:c?c.used/c.there*Math.max(...P.crews[lesson.crews[0]].shifts.map(x=>x[2])):0};
}
let leadSplitOf=typeof leadSplit==="function"?leadSplit:null;
const meanOf=ms=>Object.fromEntries(Object.keys(ms[0]).map(k=>[k,avg(ms.map(m=>m[k]))]));
if(typeof module!=="undefined"){leadSplitOf=require("../engine.js").leadSplit;module.exports={COURSE,plantOf,look,meanOf}}
