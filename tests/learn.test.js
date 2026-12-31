// The lessons say things like "it works" or "it does not help". These are the numbers behind them, with the same 12 runs as the page.
const test=require("node:test"),assert=require("node:assert"),{execFileSync}=require("node:child_process"),path=require("node:path");
const {COURSE,plantOf,look,meanOf}=require("../plantsim/learn/lessons.js"),{simulate}=require("../plantsim/engine.js"),root=path.join(__dirname,"..");
const PLANTS=JSON.parse(execFileSync("python3",["-c","import json;from plantsim.learn import plants;print(json.dumps(plants()))"],{cwd:root,maxBuffer:1e8}));
const runs=(l,id)=>meanOf(Array.from({length:12},(_,i)=>{const p=plantOf(l,PLANTS,id);p.seed+=i;return look(l,p,simulate(p))}));
const all=Object.fromEntries(COURSE.map(l=>[l.id,Object.fromEntries([null,...l.tries.map(t=>t.id)].map(id=>[id||"base",runs(l,id)]))]));
const formula=(l,id)=>l.tool.calc(l.tool.from(plantOf(l,PLANTS,id),all[l.id][id||"base"]));

test("press: three of the four ideas work about as well, and welding does not",()=>{const r=all.prensa,b=r.base.lead;
  for(const k of ["maquina","cambio","agrupar"])assert.ok(r[k].lead<b-.6&&r[k].lead<1.8,k);
  assert.ok(Math.abs(r.agrupar.lead-r.maquina.lead)<.15);assert.ok(r.soldar.lead>b-.2);assert.ok(r.agrupar.change<r.base.change-.1);assert.ok(r.base.wait>5*r.maquina.wait)});
test("people: one more person helps most, another bench a little, another tester nothing",()=>{const r=all.manos,b=r.base.lead;
  assert.ok(r.persona.lead<r.cambio.lead&&r.cambio.lead<r.banco.lead&&r.banco.lead<b-.2);assert.ok(Math.abs(r.probador.lead-b)<.2);assert.ok(r.base.crew>.93&&r.base.open<.5);assert.ok(r.banco.change<r.base.change-.05)});
test("rhythm: 20% more work gives far less than 20% more output and more than twice the lead time",()=>{const r=all.ritmo;
  assert.ok(r.r15.thr/r.base.thr<1.15);assert.ok(r.r15.lead>2*r.base.lead);assert.ok(r.r17.lead<r.base.lead+.25);assert.ok(r.r16.lead>r.r17.lead+.4);assert.ok(r.base.lead-r.r20.lead<.2)});
test("the queue grows week after week above the limit",()=>{const l=COURSE.find(x=>x.id==="ritmo"),p=plantOf(l,PLANTS,"r15"),R=simulate(p),k=p.stages.findIndex(s=>s.name==="Stamping");
  const at=t=>R.batches.filter(b=>b.t.some(r=>r[0]===k&&r[1]<=t&&r[6]>t)).length;assert.ok(at(p.horizon-1)>1.5*at(p.horizon/2))});
test("formulas against the plant, as each lesson explains it",()=>{const [a,b,c]=COURSE;
  for(const id of ["maquina","cambio","agrupar"])assert.ok(Math.abs(formula(a,id)-100*all.prensa[id].busy)<2,id);assert.ok(formula(a,null)>100&&all.prensa.base.busy<=1);
  for(const id of [null,"persona","cambio"])assert.ok(Math.abs(formula(b,id)-all.manos[id||"base"].people)<.2);
  assert.ok(formula(c,null)>all.ritmo.base.queue);assert.strictEqual(formula(c,"r15"),Infinity)});
test("every lesson is complete",()=>{for(const l of COURSE){const names=PLANTS[l.plant].stages.map(s=>s.name);for(const r of l.rows.concat(l.focus))assert.ok(names.includes(r),r);assert.ok(l.quiz.a[l.quiz.ok]);
  for(const id of [null,...l.tries.map(t=>t.id)]){const x=l.tool.from(plantOf(l,PLANTS,id),all[l.id][id||"base"]);for(const i of l.tool.inputs)assert.ok(x[i.k]>=i.min&&x[i.k]<=i.max,l.id+" "+id+" "+i.k)}
  if(l.guess)for(const t of l.tries)assert.ok(all[l.id][t.id].lead>l.range[0]&&all[l.id][t.id].lead<l.range[1])}});
