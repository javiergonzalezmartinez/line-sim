// Browser/Node port of plantsim/model.py. Same semantics; own seeded RNG (results match Python exactly only when nothing is random).
// Covers every plant feature of the Python model except `sync_streams` (it only pairs random draws between scenarios).
// Each lot has a trace `t` with one record per visited stage: [stage, arrive, start, end, leave, unit, seized, segments].
//   start: after changeover, maintenance and material wait. leave: later than end only when the next buffer was full.
//   unit: which machine or vehicle (null for waits, waves and holds). seized: when that unit was taken.
//   segments: what the unit did from seized to end, as ["pm"|"setup"|"short"|"busy"|"repair", from, to].
function makeRng(seed){let a=(seed>>>0)||1;const u=()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
  const norm=()=>{let x=0,y=0;while(x===0)x=u();y=u();return Math.sqrt(-2*Math.log(x))*Math.cos(2*Math.PI*y)};
  const gam=k=>{if(k<1){return gam(k+1)*Math.pow(u()||1e-12,1/k)}const d=k-1/3,c=1/Math.sqrt(9*d);for(;;){let x,v;do{x=norm();v=1+c*x}while(v<=0);v=v*v*v;const r=u();if(r<1-0.0331*x*x*x*x||Math.log(r)<0.5*x*x+d*(1-v+Math.log(v)))return d*v}};
  const beta=(a,b)=>{const x=gam(a),y=gam(b);return x/(x+y)};
  return{u,beta,gamma:(mean,cv)=>{if(mean<=0)return 0;if(cv<=0)return mean;const k=1/(cv*cv);return gam(k)*mean/k}}}
function nextWindow(t,s){if(!s.window&&(s.workdays==null||s.workdays>=7))return t;const o=s.window?s.window[0]:0,c=s.window?s.window[1]:24,wd=s.workdays==null?7:s.workdays;
  for(let i=0;i<14;i++){const day=Math.floor(t/24),h=t-day*24;if(day%7<wd){if(h<o)return day*24+o;if(h<c)return t}t=(day+1)*24}return t}
function nextOpen(t,s){for(let i=0;i<50;i++){t=nextWindow(t,s);let moved=false;for(const [a,b] of (s.breaks||[])){const h=t-Math.floor(t/24)*24;if(a<=h&&h<b){t+=b-h;moved=true}}if(s.stop&&t>=s.stop[0]&&t<s.stop[0]+s.stop[1]){t=s.stop[0]+s.stop[1];moved=true}if(!moved)return t}return t}
function nextWave(t,w){const day=Math.floor(t/24),ws=[...w].sort((a,b)=>a-b);for(let d=day;d<day+8;d++)for(const x of ws)if(d*24+x>=t)return d*24+x;return t}
function resolveMoves(P){if(!(P.layout&&P.m_per_px>0))return;const pos={};P.layout.forEach(l=>pos[l.id]=[l.x+l.w/2,l.y+l.h/2]);
  P.stages.forEach((s,i)=>{if(s.kind==="move"&&s.vehicle!=="pipe"&&s.vehicle!=="conveyor"){const a=pos[P.stages[i-1].loc],b=pos[P.stages[i+1].loc],m=(Math.abs(a[0]-b[0])+Math.abs(a[1]-b[1]))*P.m_per_px;s.hours=(m/((P.speed_kmh||6)*1000/60)+(P.handling_min==null?6:P.handling_min))/60}})}
// Mean time of a lot at a stage: hours_factor scales process stages only, not moves or rack positions (waits with a capacity)
const realProcess=s=>s.kind==="process"&&s.capacity==null,meanHours=(P,s,p)=>s.hours*(P.hours_factor&&realProcess(s)?P.hours_factor[p]:1);
// FME-022: one yield draw from Beta(mean, cv); true when it is below the threshold of the stage
function yieldLow(rng,s){if(!s.yield_min||!s.yield_mean)return false;const m=s.yield_mean,cv=Math.max(s.yield_cv==null?0.02:s.yield_cv,1e-6),k=m*(1-m)/((cv*m)**2)-1;if(k<=0)throw new Error("yield_cv too large for this yield_mean");return rng.beta(m*k,(1-m)*k)<s.yield_min}
// One lot on one unit, from the moment it is seized: maintenance, changeover, material wait, process, breakdowns, repeats. Used by both engines.
// With people, the work waits while there are not enough of them on shift, and goes on where it was
function crewChange(c,need,t,there){const end=t+336;while(t<end){if((crewSize(c,t)>=need-1e-9)===there)return t;t=nextShift(c,t)}return Infinity}
function serve(P,rng,s,u,product,seized,credit,stat,inWin){const seg=[],team=s.crew?P.crews[s.crew]:null,need=s.crew_n==null?1:s.crew_n;let c=seized;const cv=s.cv==null?0.1:s.cv,mean=meanHours(P,s,product);
  const put=(kind,d)=>{if(d>0){seg.push([kind,c,c+d]);if(kind!=="short")credit(kind,c,c+d);c+=d}};
  const add=(kind,d)=>{if(team){let stop=s.stop;while(d>1e-9){c=crewChange(team,need,c,true);const cut=stop&&c<=stop[0]&&stop[0]<c+d?stop[0]:Infinity,b=Math.min(c+d,crewChange(team,need,c,false),cut);
      if(b>c){seg.push([kind,c,b]);if(kind!=="short")credit(kind,c,b);d-=b-c;c=b}if(b===cut){put("repair",stop[1]);stop=null}}return}
    if(s.stop&&d>0&&c<=s.stop[0]&&s.stop[0]<c+d){const a=s.stop[0]-c;put(kind,a);put("repair",s.stop[1]);d-=a}put(kind,d)};      // a one-off stop of the resource falls inside
  if(s.pm_every_h&&(u.sincePm||0)>=s.pm_every_h){add("pm",s.pm_hours||0);u.sincePm=0}
  if(u.last!==null&&u.last!==product&&(s.changeover||0)>0)add("setup",s.changeover);
  u.last=product;if(s.shortage_p&&rng.u()<s.shortage_p)add("short",rng.gamma(s.shortage_hours||0,0.5));
  const start=c;let dur=rng.gamma(mean,cv);
  for(;;){add("busy",dur);u.sincePm=(u.sincePm||0)+dur;
    if(s.breakdown_p&&rng.u()<Math.min(1,s.breakdown_p*(1+(s.wear_per_100h||0)*u.sincePm/100)))add("repair",rng.gamma(s.repair||0,0.5));
    const low=yieldLow(rng,s);if(low&&inWin(c))stat.low++;
    if(low||(s.retest_p&&rng.u()<s.retest_p)){if(inWin(c))stat.reruns++;dur=rng.gamma(mean,cv);continue}break}
  return{start,end:c,seg}}
// Same rule as model.simulate: the event-driven engine only when the plant uses a feature that needs it
const needsDES=P=>P.stages.some(x=>x.buffer!=null||x.pm_every_h)||(P.dispatch||"fifo")!=="fifo"||P.hours_factor!=null||P.conwip!=null||P.stages.some(x=>x.crew);
const dueDate=(P,b)=>b.due!=null?b.due:b.r+(typeof P.due_h==="object"?P.due_h[b.p]:P.due_h);
function check(P){const bad=m=>{throw new Error(m)};
  if(P.dispatch!=null&&!["fifo","same_product_first","edd","spt","cr"].includes(P.dispatch))bad("dispatch must be fifo, same_product_first, edd, spt or cr");
  if(["edd","cr"].includes(P.dispatch)&&P.due_h==null&&!(P.arrivals&&P.arrivals.every(a=>a[2]!=null)))bad("dispatch edd and cr need due_h");
  if(P.conwip!=null&&P.conwip<1)bad("conwip must be >= 1");
  P.stages.forEach(s=>{if(s.retest_p>=1)bad(s.name+": retest_p must be < 1")})}
function simulate(P){check(P);resolveMoves(P);P.stages.forEach(s=>{if(s.shortage_p!=null&&(!(s.shortage_p>=0&&s.shortage_p<=1)||(s.shortage_p>0&&s.kind!=="process"&&s.capacity==null)))throw new Error(s.name+": shortage_p must be 0..1 and only applies to process stages")});P.stages.forEach(s=>{for(const [a,b] of (s.breaks||[]))if(!(a>=0&&a<b&&b<=24))throw new Error(s.name+": each break must satisfy 0 <= from < to <= 24")});P.stages.forEach(s=>{if(s.capacity!=null){if(s.kind!=="wait"||s.capacity<1)throw new Error(s.name+": capacity must be >= 1 and only applies to wait stages");s.kind="process";s.servers=s.capacity}});if(needsDES(P))return simulateDES(P);
  const rng=makeRng(P.seed||1),S=P.stages,n=S.length,keys=S.map((s,k)=>s.pool||String(k));
  const units={};keys.forEach((key,k)=>{if(!units[key])units[key]=Array.from({length:S[k].servers||1},()=>({free:0,last:null}))});
  const st=S.map(newStat);const w0=P.warmup,w1=P.horizon;
  const batches=[];const heap=[];
  const less=(a,b)=>a[0]<b[0]||(a[0]===b[0]&&(a[1]<b[1]||(a[1]===b[1]&&a[2]<b[2])));
  const push=x=>{heap.push(x);let i=heap.length-1;while(i>0){const p=(i-1)>>1;if(less(heap[i],heap[p])){[heap[i],heap[p]]=[heap[p],heap[i]];i=p}else break}};
  const pop=()=>{const top=heap[0],l=heap.pop();if(heap.length){heap[0]=l;let i=0;for(;;){let a=2*i+1,b=a+1,m=i;if(a<heap.length&&less(heap[a],heap[m]))m=a;if(b<heap.length&&less(heap[b],heap[m]))m=b;if(m===i)break;[heap[i],heap[m]]=[heap[m],heap[i]];i=m}}return top};
  releases(P).forEach(([t,p,due],id)=>{batches.push({id,p,r:t,d:null,due,t:[]});push([t,id,0])});
  const credit=(kind,k,a,b)=>{a=Math.max(a,w0);b=Math.min(b,w1);if(b>a)st[k][kind]+=b-a},inWin=t=>t>=w0&&t<w1;
  while(heap.length){const[at,i,k]=pop();const b=batches[i],s=S[k];let end,wait,ps,unit=null,seized=null,seg=[];
    if(s.kind==="hold"){
      if(rng.u()>=(s.p==null?1:s.p)){if(k+1<n)push([at,i,k+1]);else b.d=at;continue}
      const start=nextOpen(at,s);wait=start-at;end=start+rng.gamma(s.hours,s.cv==null?0.1:s.cv);
      if(rng.u()<(s.reject_p||0))b.rej=true;
      b.t.push([k,at,start,end,end,null,start,[]]);if(at>=w0&&at<w1){st[k].wait+=wait;st[k].n++;credit("busy",k,start,end)}
      if(b.rej||k+1>=n)b.d=end;else push([end,i,k+1]);continue}
    if(s.kind==="wave"){end=nextWave(at,s.waves);wait=end-at;ps=at}
    else if(s.kind==="wait"){end=at+rng.gamma(s.hours,s.cv==null?0.1:s.cv);wait=0;ps=at}
    else{const us=units[keys[k]];for(let x=0;x<us.length;x++)if(unit===null||us[x].free<us[unit].free)unit=x;
      const u=us[unit];seized=nextOpen(Math.max(at,u.free),s);wait=seized-at;
      const v=serve(P,rng,s,u,b.p,seized,(kind,x,y)=>credit(kind,k,x,y),st[k],inWin);ps=v.start;end=u.free=v.end;seg=v.seg}
    b.t.push([k,at,ps,end,end,unit,seized===null?ps:seized,seg]);if(at>=w0&&at<w1){st[k].wait+=wait;st[k].n++}
    if(k+1<n)push([end,i,k+1]);else b.d=end}
  return finish(P,st,batches)}
// ---- when lots enter, and people (same rules and same names as in model.py) ----------
const releaseCalendar=P=>({window:P.release.window||null,workdays:P.release.workdays==null?7:P.release.workdays,breaks:P.release.breaks||[]});
function openUntil(t,s){if(!s.window&&s.workdays>=7&&!s.breaks.length)return Infinity;const day=Math.floor(t/24),h=t-day*24;return day*24+Math.min(s.window?s.window[1]:24,...s.breaks.filter(x=>x[0]>h).map(x=>x[0]))}
// hours when lots enter from t on, one every release_every open hours: call the result for the next one
function rhythm(P,t=0){const cal=P.release?releaseCalendar(P):null;let first=true;if(cal)t=nextOpen(t,cal);
  return()=>{if(first){first=false;return t}if(!cal)return t+=P.release_every;let left=P.release_every;for(;;){const end=openUntil(t,cal);if(t+left<end)return t+=left;left-=end-t;t=nextOpen(end,cal)}}}
function releases(P){if(P.arrivals)return P.arrivals.map((a,i)=>[a[0],a[1],a[2]==null?null:a[2],i]).sort((a,b)=>a[0]-b[0]||a[3]-b[3]);
  const out=[],n=P.products.length,next=rhythm(P);for(let t=next();t<P.horizon;t=next())out.push([t,P.products[out.length%n],null]);return out}
function releaseRate(P){if(P.arrivals){const ts=P.arrivals.map(a=>a[0]);return ts.length/Math.max(ts.reduce((a,b)=>Math.max(a,b))-ts.reduce((a,b)=>Math.min(a,b)),1)}
  let share=1;if(P.release){const c=releaseCalendar(P),[a,b]=c.window||[0,24];share=Math.max(1e-9,b-a-c.breaks.reduce((n,[x,y])=>n+Math.max(0,Math.min(b,y)-Math.max(a,x)),0))/24*c.workdays/7}return share/P.release_every}
const wday=d=>((d%7)+7)%7,crewDays=c=>c.workdays==null?7:c.workdays;
function crewSize(c,t){const day=Math.floor(t/24),h=t-day*24,w=crewDays(c);return c.shifts.reduce((n,[a,b,k])=>n+(a<b?(a<=h&&h<b&&wday(day)<w?k:0):((h>=a&&wday(day)<w)||(h<b&&wday(day-1)<w)?k:0)),0)}
function nextShift(c,t){const day=Math.floor(t/24);let m=Infinity;for(let d=day;d<day+3;d++)for(const [a,b] of c.shifts)for(const x of [d*24+a,d*24+b])if(x>t+1e-9&&x<m)m=x;return m}
function crewHours(c,w0,w1){let out=0;for(let d=Math.floor(w0/24)-1;d<Math.floor(w1/24)+1;d++)if(wday(d)<crewDays(c))for(const [a,b,k] of c.shifts)out+=k*Math.max(0,Math.min(w1,d*24+b+(b<=a?24:0))-Math.max(w0,d*24+a));return out}
const newStat=()=>({busy:0,setup:0,repair:0,pm:0,wait:0,n:0,blocked:0,maxq:0,low:0,reruns:0});
function finish(P,stats,batches,crews={}){
  const w0=P.warmup,w1=P.horizon,S=P.stages,st=stats,win=w1-w0,fin=batches.filter(b=>b.d!==null&&b.d>=w0&&b.d<=w1),done=fin.filter(b=>!b.rej),rejected=fin.length-done.length;
  const util=S.map((s,k)=>{const cap=(s.servers||1)*win;return{process:st[k].busy/cap,setup:st[k].setup/cap,repair:st[k].repair/cap,pm:st[k].pm/cap,blocked:st[k].blocked/cap}});
  const pools={};S.forEach((s,k)=>{if(s.pool){pools[s.pool]=pools[s.pool]||{n:s.servers,busy:0};pools[s.pool].busy+=st[k].busy+st[k].repair}});
  for(const p in pools)pools[p]=pools[p].busy/(pools[p].n*win);
  // busiest resource: process stages, each shared pool, move stages of their own (as Result.bottleneck in Python; first one on a tie)
  const loads={};S.forEach((s,k)=>{if(s.kind!=="process"&&s.kind!=="move")return;const key=s.pool||s.name,u=util[k];loads[key]=(loads[key]||0)+u.process+u.setup+u.repair});for(const c in crews)loads[c]=crews[c].there?crews[c].used/crews[c].there:0;
  const top=Math.max(0,...Object.values(loads)),bname=Object.keys(loads).find(x=>loads[x]>=top-1e-9)||"";
  return{batches,stats:st,util,pools,crews,throughput:done.length/(win/168),leadDays:done.length?done.reduce((a,b)=>a+b.d-b.r,0)/done.length/24:0,bottleneck:bname,rejected,window:win}}

// ---- event-driven engine with finite buffers and blocking-after-service (mirror of model.simulate_des) -----------
function simulateDES(P){
  const rng=makeRng(P.seed||1),S=P.stages,n=S.length,keys=S.map((s,k)=>s.pool||String(k)),w0=P.warmup,w1=P.horizon;
  const units={};keys.forEach((key,k)=>{if((S[k].kind==="process"||S[k].kind==="move")&&!units[key])units[key]=Array.from({length:S[k].servers||1},()=>({state:"idle",last:null,free_at:0}))});
  const st=S.map(newStat);
  const batches=[],queue=S.map(()=>[]),blocked=S.map(()=>[]),cur={},heap=[];let sq=0;
  const less=(a,b)=>a[0]<b[0]||(a[0]===b[0]&&a[1]<b[1]);
  const push=(t,kind,...a)=>{heap.push([t,++sq,kind,a]);let i=heap.length-1;while(i>0){const q=(i-1)>>1;if(less(heap[i],heap[q])){[heap[i],heap[q]]=[heap[q],heap[i]];i=q}else break}};
  const pop=()=>{const top=heap[0],l=heap.pop();if(heap.length){heap[0]=l;let i=0;for(;;){let a=2*i+1,b=a+1,m=i;if(a<heap.length&&less(heap[a],heap[m]))m=a;if(b<heap.length&&less(heap[b],heap[m]))m=b;if(m===i)break;[heap[i],heap[m]]=[heap[m],heap[i]];i=m}}return top};
  const credit=(kind,k,a,b)=>{a=Math.max(a,w0);b=Math.min(b,w1);if(b>a)st[k][kind]+=b-a},inWin=t=>t>=w0&&t<w1;
  const cv=s=>s.cv==null?0.1:s.cv;
  releases(P).forEach(([t,p,due],id)=>{batches.push({id,p,r:t,d:null,due,t:[]});push(t,"release",id)});
  // people: how many of each crew are busy, person-hours used in the window, and the next shift change already in the calendar
  const crews=P.crews||{},atWork={},used={},called={};for(const c in crews){atWork[c]=0;used[c]=0}
  const needs=c=>Object.keys(units).filter(key=>S.some((s,k)=>keys[k]===key&&s.crew===c));
  function crewReady(s,now){if(!s.crew||crewSize(crews[s.crew],now)-atWork[s.crew]>=(s.crew_n==null?1:s.crew_n)-1e-9)return true;
    if(!(called[s.crew]>now)){called[s.crew]=nextShift(crews[s.crew],now);push(called[s.crew],"crew",s.crew)}return false}
  // people of crew c are free: they go to the lot that has waited longest, one at a time
  function callCrew(c,now){for(;;){let best=null;for(const key of needs(c))if(units[key].some(u=>u.state==="idle"))for(let k=0;k<n;k++)if(keys[k]===key&&(S[k].kind==="process"||S[k].kind==="move")&&queue[k].length&&S[k].crew===c){
        const w=queue[k][0][0];if((!best||w<best[0]||(w===best[0]&&k<best[1]))&&nextOpen(now,S[k])<=now&&crewReady(S[k],now))best=[w,k,key]}
      if(!best||!startOne(best[2],now))return}}
  const hasRoom=(k,now)=>{const s=S[k];if(s.buffer==null||(s.kind!=="process"&&s.kind!=="move"))return true;if(queue[k].length<s.buffer)return true;
    return queue[k].length===0&&units[keys[k]].some(u=>u.state==="idle")&&nextOpen(now,s)<=now};
  function enter(i,k,now){const b=batches[i],s=S[k],rec=[k,now,now,now,now,null,now,[]];b.t.push(rec);cur[i]=rec;
    if(s.kind==="process"||s.kind==="move"){queue[k].push([now,i]);st[k].maxq=Math.max(st[k].maxq,queue[k].length);dispatch(keys[k],now);return}
    if(s.kind==="hold"){if(rng.u()>=(s.p==null?1:s.p)){push(now,"leave",i,k,null);return}
      const start=nextOpen(now,s),end=start+rng.gamma(s.hours,cv(s));if(rng.u()<(s.reject_p||0))b.rej=true;rec[2]=start;rec[3]=end;
      if(now>=w0&&now<w1){st[k].wait+=start-now;st[k].n++;credit("busy",k,start,end)}push(end,"leave",i,k,null);return}
    let end;if(s.kind==="wave")end=nextWave(now,s.waves);else end=now+rng.gamma(s.hours,cv(s));rec[3]=end;
    if(now>=w0&&now<w1){if(s.kind==="wave")st[k].wait+=end-now;st[k].n++}push(end,"leave",i,k,null)}
  // position in the queue of stage k that unit u takes next (queue rule of the plant)
  function choose(k,u,now){const q=queue[k],rule=P.dispatch||"fifo",lot=j=>batches[q[j][1]];
    if(rule==="same_product_first"){if(u.last===null||!(S[k].changeover>0)||(P.dispatch_max_wait_h!=null&&now-q[0][0]>P.dispatch_max_wait_h))return 0;
      const j=q.findIndex(x=>batches[x[1]].p===u.last);return j<0?0:j}
    if(rule==="fifo")return 0;
    const left=p=>S.slice(k).reduce((a,s)=>a+(realProcess(s)?meanHours(P,s,p):0),0);
    const key=rule==="edd"?j=>dueDate(P,lot(j)):rule==="spt"?j=>meanHours(P,S[k],lot(j).p):j=>(dueDate(P,lot(j))-now)/Math.max(left(lot(j).p),1e-9);
    let best=0,kb=key(0);for(let j=1;j<q.length;j++){const x=key(j);if(x<kb||(x===kb&&q[j][0]<q[best][0])){best=j;kb=x}}return best}
  // CONWIP: at most P.conwip lots inside; the rest wait outside for a card
  let inside=0;const cards=[];
  function admit(i,now){batches[i].e=now;if(hasRoom(0,now)&&!blocked[0].length)enter(i,0,now);else{cur[i]=[0,now,now,now,now,null,now,[]];blocked[0].push([now,i,null,-1])}}
  function dispatch(key,now){while(startOne(key,now));}
  // starts one lot on a free unit of this resource; false when there is no lot, no unit or nobody to do it
  function startOne(key,now){const us=units[key],ks=[];for(let k=0;k<n;k++)if(keys[k]===key&&(S[k].kind==="process"||S[k].kind==="move"))ks.push(k);
    {const idle=us.filter(u=>u.state==="idle");if(!idle.length)return false;let best=null,retry=null;
      for(const k of ks){if(queue[k].length){const op=nextOpen(now,S[k]);if(op<=now){if(!crewReady(S[k],now))continue;const c=[queue[k][0][0],k];if(!best||c[0]<best[0]||(c[0]===best[0]&&c[1]<best[1]))best=c}else retry=retry===null?op:Math.min(retry,op)}}
      if(!best){if(retry!==null)push(retry,"open",key);return false}
      const k=best[1],s=S[k];let j=0;for(let x=1;x<idle.length;x++)if(idle[x].free_at<idle[j].free_at)j=x;
      const u=idle[j],i=queue[k].splice(choose(k,u,now),1)[0][1],b=batches[i],rec=cur[i],wait=now-rec[1];
      const v=serve(P,rng,s,u,b.p,now,(kind,x,y)=>credit(kind,k,x,y),st[k],inWin);
      rec[2]=v.start;rec[3]=rec[4]=v.end;rec[5]=us.indexOf(u);rec[6]=now;rec[7]=v.seg;if(rec[1]>=w0&&rec[1]<w1){st[k].wait+=wait;st[k].n++}
      u.state="busy";if(s.crew){const c=s.crew_n==null?1:s.crew_n;atWork[s.crew]+=c;for(const [,x,y] of v.seg)used[s.crew]+=c*Math.max(0,Math.min(y,w1)-Math.max(x,w0))}push(v.end,"done",i,k,u);releaseBlocked(k,now);return true}}
  function releaseBlocked(k,now){while(blocked[k].length&&hasRoom(k,now)){const[since,i,u,frm]=blocked[k].shift();
      if(u){credit("blocked",frm,since,now);u.state="idle";u.free_at=now}cur[i][4]=now;enter(i,k,now);if(u)dispatch(keys[frm],now)}}
  function advance(i,k,u,now){const b=batches[i];
    if(b.rej||k+1>=n){b.d=now;cur[i][4]=now;if(u){u.state="idle";u.free_at=now;dispatch(keys[k],now)}if(P.conwip!=null){inside--;if(cards.length){inside++;admit(cards.shift(),now)}}return}
    if(hasRoom(k+1,now)&&!blocked[k+1].length){cur[i][4]=now;if(u){u.state="idle";u.free_at=now}enter(i,k+1,now);if(u)dispatch(keys[k],now)}
    else{blocked[k+1].push([now,i,u,k]);if(u)u.state="blocked"}}
  while(heap.length){const[now,,kind,a]=pop();
    if(kind==="release"){const i=a[0];if(P.conwip!=null&&inside>=P.conwip)cards.push(i);else{inside++;admit(i,now)}}
    else if(kind==="done"){const s=S[a[1]];if(s.crew)atWork[s.crew]-=s.crew_n==null?1:s.crew_n;advance(a[0],a[1],a[2],now);if(s.crew)callCrew(s.crew,now)}
    else if(kind==="leave")advance(a[0],a[1],a[2],now);
    else if(kind==="crew")callCrew(a[0],now);
    else if(kind==="open")dispatch(a[0],now);
    for(let k=0;k<n;k++)if(blocked[k].length)releaseBlocked(k,now)}
  const people={};for(const c in crews)people[c]={used:used[c],there:crewHours(crews[c],w0,w1)};return finish(P,st,batches,people)}
if(typeof module!=="undefined")module.exports={simulate,simulateDES,makeRng,nextOpen,nextWave};

// ---- signal / transaction layer: derives PLC, WMS, ERP and QA events from the simulated trace -------------
// Texts come from the stage "events" in the config. "SAP-style" events use only generic, publicly documented concepts
// (sources in docs/DETAILS.md); document numbers are simulated sequence numbers, not real SAP documents.
function lotLabel(id){return "LOT-"+String(id+1).padStart(4,"0")}
function lotWeight(id){let x=(id+1)*2654435761>>>0;x^=x>>>13;x=Math.imul(x,1274126177)>>>0;return 900+(x%2000)/10}   // 900.0 to 1099.9 kg, simulated
function buildEvents(P,R,t0,tEnd,rule){
  const ev=[];
  for(const b of R.batches){if(b.r<t0||b.d==null||b.r>=tEnd)continue;
    for(const[k,a,s,e]of b.t){const st=P.stages[k];for(const x of(st.events||[])){
      if(x.if==="rejected"&&!b.rej)continue;if(x.if==="ok"&&b.rej)continue;
      const T=f=>f==="arrive"?a:f==="start"?s:f==="end"?e:s+(e-s)*f,N=x.n||1;
      for(let i=1;i<=N;i++){const t=x.n?T(x.at+(x.to-x.at)*(i-1)/N):T(x.at);
        ev.push({t:t-t0,seq:ev.length,lot:lotLabel(b.id),p:b.p,kind:x.kind,src:x.src,stage:st.name,text:x.text.replace("{i}",i).replace("{n}",N),w:lotWeight(b.id)})}}}}
  let pk=null;if(rule){pk=pickEvents(P,R,t0,tEnd,rule);pk.events.forEach(e=>{e.seq=ev.length;ev.push(e)})}
  ev.sort((u,v)=>u.t-v.t||u.seq-v.seq);let doc=4900000000;
  ev.forEach(e=>{if(e.text===undefined)return;if(e.text.includes("{doc}"))e.doc=String(++doc);
    e.detail=e.text.replace("{lot}",e.lot).replace("{p}","product "+e.p).replace("{w}",e.w.toFixed(1)).replace("{doc}",e.doc||"");delete e.text;delete e.seq});
  ev.forEach(e=>delete e.seq);ev.pick=pk;return ev}
function eventsCsv(ev,t0){const q=s=>'"'+String(s).replace(/"/g,'""')+'"';
  return["hour_from_start,clock,lot,product,kind,source,stage,detail,doc_simulated"].concat(ev.map(e=>[e.t.toFixed(3),q(clockLabel(e.t+t0)),e.lot,e.p,e.kind,q(e.src),q(e.stage),q(e.detail),e.doc||""].join(","))).join("\n")}
function clockLabel(t){const d=Math.floor(t/24),h=t-d*24,hh=Math.floor(h),mm=Math.floor((h-hh)*60);return["Mon","Tue","Wed","Thu","Fri","Sat","Sun"][d%7]+" "+String(hh).padStart(2,"0")+":"+String(mm).padStart(2,"0")+" (day "+(d+1)+")"}

// ---- raw-material stock rule (FEFO vs FIFO) and MQTT-style message view ---------------------------------------
const BASE_MS=Date.UTC(2026,0,5);                       // fictitious calendar: day 0 = Monday 5 Jan 2026
const isoAt=h=>new Date(BASE_MS+Math.round(h*3600000)).toISOString().slice(0,19);
const dayAt=h=>isoAt(h).slice(0,10);
function shelfDays(id,lo=60,hi=660){let x=(id+7)*2246822519>>>0;x^=x>>>15;x=Math.imul(x,3266489917)>>>0;return lo+(x%(hi-lo))}   // simulated; 60 to 659 days unless the plant says otherwise
function matLot(id){return "MAT-"+String(id+1).padStart(4,"0")}
function pickEvents(P,R,t0,tEnd,rule){
  // which stock: plant key `fefo`, or the raw materials of the pharma example (released by QC sampling, picked by dispensing)
  const F=P.fefo||{},iR=P.stages.findIndex(s=>F.release?s.name===F.release:/QC sampling/.test(s.name)),iD=P.stages.findIndex(s=>s.name===(F.pick||"Dispensing"));if(iR<0||iD<0)return{events:[],picks:0,diff:0};
  const item=F.item||"raw-material lot",[lo,hi]=F.shelf_days||[60,660],stageName=P.stages[iD].name;
  const L=[];for(const b of R.batches){if(b.r<t0||b.d==null||b.r>=tEnd)continue;const r=b.t.find(x=>x[0]===iR),d=b.t.find(x=>x[0]===iD);if(!r||!d)continue;L.push({id:b.id,b,rel:r[3],ds:d[2],exp:r[3]+shelfDays(b.id,lo,hi)*24})}
  L.sort((a,b)=>a.ds-b.ds||a.id-b.id);const stock=[],added=new Set(),ev=[];let diff=0;
  const byRel=[...L].sort((a,b)=>a.rel-b.rel||a.id-b.id);let ri=0;
  for(const c of L){while(ri<byRel.length&&byRel[ri].rel<=c.ds)stock.push(byRel[ri++]);
    if(!stock.length)continue;
    const by=(f)=>stock.reduce((m,x)=>f(x)<f(m)||(f(x)===f(m)&&x.id<m.id)?x:m,stock[0]);
    const fefo=by(x=>x.exp),fifo=by(x=>x.rel),pick=rule==="FIFO"?fifo:fefo;if(fefo.id!==fifo.id)diff++;
    stock.splice(stock.indexOf(pick),1);
    ev.push({t:c.ds-t0,lot:lotLabel(c.id),p:c.b.p,kind:"WMS",src:"WMS (simulated)",stage:stageName,w:lotWeight(c.id),
      detail:rule+" pick for "+lotLabel(c.id)+": "+item+" "+matLot(pick.id)+" (expiry "+dayAt(pick.exp)+")"+(fefo.id!==fifo.id?(rule==="FEFO"?"; FIFO would have taken "+matLot(fifo.id)+" (expiry "+dayAt(fifo.exp)+")":"; FEFO would have taken "+matLot(fefo.id)+" (expiry "+dayAt(fefo.exp)+")"):""),
      pickExp:pick.exp,pickId:pick.id,stockLeft:stock.length})}
  return{events:ev,picks:ev.length,diff}}
// ---- what to improve first: the plant with one thing better, for every candidate (same rules as plantsim/levers.py) ----------
function nominalLoads(P){const out={},many=new Set(P.products).size>1,rate=releaseRate(P),people={};resolveMoves(P);
  P.stages.forEach(s=>{const rack=s.kind==="wait"&&s.capacity!=null;if(s.kind!=="process"&&s.kind!=="move"&&!rack)return;
    const w=s.window||[0,24],cap=(rack?s.capacity:s.servers||1)/rate*(w[1]-w[0])/24*(s.workdays==null?7:s.workdays)/7,o=out[s.pool||s.name]||(out[s.pool||s.name]={process:0,setup:0,repair:0,total:0});
    const v={process:P.products.reduce((a,p)=>a+meanHours(P,s,p),0)/P.products.length/cap,setup:(many?s.changeover||0:0)/cap,repair:(s.breakdown_p||0)*(s.repair||0)/cap};
    for(const k in v){o[k]+=v[k];o.total+=v[k]}
    if(s.crew){const c=people[s.crew]||(people[s.crew]={process:0,setup:0,repair:0,total:0}),f=cap*rate/(crewHours(P.crews[s.crew],0,168)/168)*(s.crew_n==null?1:s.crew_n)/1;for(const k in v){c[k]+=v[k]*f;c.total+=v[k]*f}}});return Object.assign(out,people)}
// 1, or how much of its people a stage takes for each unit of its own load, when that is more: benches to spare can still keep the people busy
function peopleShare(P,s){if(!s.crew)return 1;const w=s.window||[0,24];return Math.max(1,(s.servers||1)*(w[1]-w[0])/24*(s.workdays==null?7:s.workdays)/7*(s.crew_n==null?1:s.crew_n)/(crewHours(P.crews[s.crew],0,168)/168))}
function levers(P){const copy=()=>JSON.parse(JSON.stringify(P)),L=nominalLoads(copy()),out=[],S=P.stages;
  const add=(kind,at,label,change)=>{const q=copy();change(q);out.push({kind,at,label,plant:q})},of=(q,name)=>q.stages.filter(s=>(s.pool||s.name)===name);
  for(const name in P.crews||{})if(L[name]&&L[name].total>=0.5)add("add",name,`One more person in every shift: ${name}`,q=>q.crews[name].shifts.forEach(x=>{x[2]++}));
  for(const name in L)if(L[name].total>=0.5&&!(P.crews||{})[name]){const s0=of(P,name)[0],n=(s0.capacity!=null?s0.capacity:s0.servers||1)+1;add("add",name,`One more: ${name} (${n-1} to ${n})`,q=>of(q,name).forEach(s=>{if(s.capacity!=null)s.capacity=n;else s.servers=n}))}
  S.forEach((s,k)=>{const l=L[s.name],f=l?peopleShare(P,s):0;if(l&&l.setup*f>=0.05)add("setup",s.name,"Half the changeover time: "+s.name,q=>{q.stages[k].changeover/=2});if(l&&l.repair*f>=0.02)add("repair",s.name,"Half the breakdowns: "+s.name,q=>{q.stages[k].breakdown_p/=2})});
  const shut=S.filter(s=>s.window||(s.workdays!=null&&s.workdays<7)).map(s=>s.name);
  if(shut.length)add("hours24","","Open day and night: "+shut.join(", "),q=>q.stages.forEach(s=>{if(shut.includes(s.name)){delete s.window;s.workdays=7}}));
  if((P.dispatch||"fifo")==="fifo"&&new Set(P.products).size>1&&S.some(s=>s.changeover>0))add("rule","","Queues: same product first",q=>{q.dispatch="same_product_first"});
  if(S.some(s=>s.buffer!=null))add("buffer","","One more place in every limited buffer",q=>q.stages.forEach(s=>{if(s.buffer!=null)s.buffer++}));
  S.forEach((s,k)=>{if((s.kind==="wait"&&s.capacity==null||s.kind==="hold")&&s.hours*(s.kind==="hold"?(s.p==null?1:s.p):1)>=8)add("wait",s.name,"Half the time: "+s.name,q=>{q.stages[k].hours/=2})});
  return out}
// ---- where the hours of a finished lot go; the parts add up to its lead time (same split as plantsim/report.py) ----------
function leadSplit(P,R){const out={n:0,total:0,parts:{work:0,queue:0,wait:0,move:0,block:0},stages:{}};
  const add=(k,part,h)=>{out.parts[part]+=h;const key=k+"|"+part;out.stages[key]=(out.stages[key]||0)+h};
  for(const b of R.batches){if(b.d==null||b.d<P.warmup||!b.t.length)continue;out.n++;out.total+=b.t[b.t.length-1][4]-b.t[0][1];
    for(const [k,arrive,start,end,leave,,,seg] of b.t){const s=P.stages[k],rack=s.capacity!=null,off=s.crew?Math.max(0,end-start-seg.reduce((a,[,x,y])=>a+(x>=start?y-x:0),0)):0;      // nobody on shift: it counts as waiting for the opening
      if(s.kind==="process"||rack){add(k,rack?"wait":"work",end-start-off);add(k,"queue",start-arrive+off)}else add(k,s.kind==="move"||s.kind==="wave"?"move":"wait",end-arrive);
      add(k,"block",leave-end)}}
  return out}
// ---- OEE of each machine in the window (same definitions as plantsim/oee.py): hours by state, lots and rejects ----------
function oee(P,R){const lo=P.horizon-R.window,out={};P.stages.forEach((s,k)=>{if(s.kind==="process"&&s.capacity==null){const x=R.stats[k];out[k]={planned:(s.servers||1)*R.window,busy:x.busy,setup:x.setup,repair:x.repair,pm:x.pm,n:0,rejected:0}}});
  for(const b of R.batches){let last=null;for(const [k,,,end] of b.t)if(out[k]){last=k;if(end>=lo&&end<=P.horizon)out[k].n++}if(b.rej&&last!=null&&b.d!=null&&b.d>=lo&&b.d<=P.horizon)out[last].rejected++}
  for(const k in out){const o=out[k],load=o.busy+o.setup+o.repair;o.loading=load/o.planned;o.A=load?o.busy/load:0;o.P=o.busy?P.stages[k].hours*o.n/o.busy:0;o.Q=o.n?1-o.rejected/o.n:0;o.OEE=o.A*o.P*o.Q}return out}
// ---- energy: kW of each state x its hours (same definitions as plantsim/energy.py). cfg is the key `energy` of the plant ----------
function energy(P,R,cfg){cfg=cfg||{};const rows=[];let total=0;
  P.stages.forEach((s,k)=>{const machine=s.kind==="process"&&s.capacity==null,x=R.stats[k],kw={...(machine?cfg.default:null),...((cfg.stages||{})[s.name])},cap=(s.servers||(machine?1:0))*R.window;if(!Object.keys(kw).length||!(cap>0))return;
    const h={process:x.busy,setup:x.setup,repair:x.repair};h.idle=Math.max(0,cap-h.process-h.setup-h.repair);const kwh={};let t=0;for(const n in h)t+=kwh[n]=(kw[n]||0)*h[n];total+=t;rows.push({k,hours:h,kwh,total:t})});
  const lots=R.batches.filter(b=>b.d!=null&&!b.rej&&b.d>=P.horizon-R.window&&b.d<=P.horizon).length;return{rows,total,lots,perLot:lots?total/lots:null}}
// ---- lots in the plant at n moments, every `step` hours from `from` ----------
function wipSeries(R,{from,step,n}){const d=new Array(n+1).fill(0),at=t=>Math.min(n,Math.max(0,Math.ceil((t-from)/step)));
  for(const b of R.batches){d[at(b.r)]++;if(b.d!=null)d[at(b.d)]--}let w=0;return d.slice(0,n).map(x=>w+=x)}
const extraOf=(P,R,want)=>want==="split"?leadSplit(P,R):want==="oee"?oee(P,R):want&&want.done!=null?R.batches.slice(want.done).map(b=>[b.d,b.rej?1:0]):want?wipSeries(R,want):null;      // what a background simulation returns besides its averages
function slug(x){return x.toLowerCase().replace(/\(.*?\)/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")}
function mqtt(e,t0){return{topic:"fictitious-plant/"+slug(e.stage)+"/"+slug(e.src),payload:{ts:isoAt(e.t+t0),lot:e.lot,product:e.p,kind:e.kind,msg:e.detail,...(e.doc?{doc:e.doc}:{})}}}
function mqttLines(ev,t0){return ev.map(e=>{const m=mqtt(e,t0);return JSON.stringify({topic:m.topic,payload:m.payload})}).join("\n")}
if(typeof module!=="undefined")Object.assign(module.exports,{buildEvents,eventsCsv,lotLabel,clockLabel,pickEvents,mqtt,mqttLines,isoAt,shelfDays,levers,nominalLoads,leadSplit,wipSeries,releases,rhythm,oee,energy,releaseRate,releaseCalendar,openUntil,crewSize,crewHours});
