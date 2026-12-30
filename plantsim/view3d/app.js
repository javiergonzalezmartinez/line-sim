{
const $=i=>document.getElementById(i),ES={"Unload at dock":"Descarga en muelle","Dock to warehouse":"Muelle a almacén","Quarantine (waiting for QC)":"Cuarentena","QC sampling + release":"Muestreo QC","Warehouse to dispensing":"Almacén a pesada","Dispensing":"Pesada","Dispensing to intermediate store":"Pesada a intermedio","Staging in intermediate store":"Espera en intermedio","Store to granulation":"Intermedio a granulación","Granulation + drying":"Granulación","Granulation to compression":"Granulación a compresión","Compression":"Compresión","Compression to coating":"Compresión a recubrimiento","Coating":"Recubrimiento","Coating to packaging":"Recubrimiento a envasado","Packaging":"Envasado","Packaging to finished-goods store":"Envasado a producto terminado","QC lab release testing":"Laboratorio QC","Deviation investigation (QA hold)":"Desviación QA","QA record review":"Revisión QA","Store to shipping":"Almacén a expedición","Dispatch":"Expedición",Forklifts:"Carretillas"};
const es=n=>ES[n]||n,ROOM={dock:"Muelle",rmwh:"Materia prima",disp:"Pesada",inter:"Intermedio",gran:"Granulación",comp:"Compresión",coat:"Recubrimiento",pack:"Envasado",fg:"Terminado y QA",ship:"Expedición"};
const PC={A:"#0a6ebd",B:"#7a3fb0",C:"#e0559b"},GREEN="#1f9d55",AMBER="#f2b600",RED="#d92d20",GREY="#8a8f99",BLUE="#2f8fe0",BROWN="#9a6432",LAMP={busy:GREEN,setup:AMBER,repair:RED,pm:BLUE,short:GREY};
const L=BASE.layout,LI=Object.fromEntries(L.map((l,i)=>[l.id,i])),X=p=>(p-510)/10,Z=p=>(p-245)/10,clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const room=L.map(l=>({id:l.id,x:X(l.x+l.w/2),z:Z(l.y+l.h/2),w:l.w/10,d:l.h/10,row:l.y<150?0:l.y<330?1:2}));
const AISLE=[Z(165),Z(325)];
const HASBUF=BASE.stages.some(s=>s.bufferOpt!=null),DEF={every:BASE.release_every,seed:BASE.seed,brk:1,chg:1,labs:false,buf:!!BASE.bufOn,rule:BASE.dispatch||"fifo",cards:BASE.conwip||0,sv:{}};["Dispensing","Granulation + drying","Compression","Coating","Packaging","Forklifts"].forEach(n=>DEF.sv[n]=BASE.stages.find(s=>(s.pool||s.name)===n).servers||1);
let G=JSON.parse(JSON.stringify(DEF)),P,R,base,t0=BASE.warmup,tmax=BASE.horizon-t0,T=150,play=!matchMedia("(prefers-reduced-motion:reduce)").matches,sel=null,jobs,fleet,vis,EV=[],waves=[];

// ---------- modelo ----------
function params(g){const q=JSON.parse(JSON.stringify(BASE));q.release_every=g.every;q.seed=g.seed;q.dispatch=g.rule;q.conwip=g.cards>0?g.cards:null;q.stages.forEach(s=>{const n=g.sv[s.pool||s.name];if(n)s.servers=n;if(s.breakdown_p)s.breakdown_p=Math.min(1,s.breakdown_p*g.brk);if(s.changeover)s.changeover*=g.chg;if(g.buf&&s.bufferOpt!=null)s.buffer=s.bufferOpt;if(g.labs&&s.window){delete s.window;s.workdays=7}});return q}
// Trabajos de cada máquina y carretilla, tal como los registra el motor (unidad, toma, salida y segmentos).
function assign(){jobs=P.stages.map(s=>s.kind==="process"?Array.from({length:s.servers||1},()=>[]):null);fleet=Array.from({length:G.sv.Forklifts},()=>[]);
 R.batches.forEach(b=>b.t.forEach(r=>{if(r[5]==null)return;r.slot=r[5];(P.stages[r[0]].kind==="move"?fleet:jobs[r[0]])[r[5]].push({b,k:r[0],s0:r[6],s:r[2],e:r[3],out:Math.max(r[3],r[4]),seg:r[7]})}));
 [...fleet,...jobs.filter(Boolean).flat()].forEach(a=>a.sort((x,y)=>x.s0-y.s0||x.e-y.e))}
function run(){P=params(G);R=simulate(P);assign();if(!base){const q=params(DEF);base=JSON.stringify(G)===JSON.stringify(DEF)?R:simulate(q)}
 vis=R.batches.filter(b=>b.d>t0&&b.r<P.horizon);EV=buildEvents(P,R,t0,P.horizon,null);
 waves=[...new Set(vis.filter(b=>!b.rej).map(b=>b.d))].sort((a,b)=>a-b);
 if(sel!=null&&!vis.find(b=>b.id===sel))sel=null;kpis();util();if(scene)machines();lastLog=-1}
function state(b,t){if(t<b.r||t>=b.d)return null;let r=null;for(const x of b.t){if(x[1]<=t)r=x;else break}if(!r)return null;return{r,k:r[0],s:P.stages[r[0]],ph:t<r[2]?"wait":t<r[3]?"proc":"block"}}
const at=(a,t)=>{let lo=0,hi=a.length;while(lo<hi){const m=lo+hi>>1;a[m].s0<=t?lo=m+1:hi=m}return lo-1};

// ---------- paneles ----------
const n1=(x,d=1)=>x.toFixed(d).replace(".",",");
let live;
function kpis(){const c=(v,t,b,cls="")=>`<div><b class="${cls}">${v}</b><span>${t}</span><span>${b}</span></div>`;
 $("kpi").innerHTML=c(n1(R.throughput),"lotes por semana","caso base "+n1(base.throughput))+c(n1(R.leadDays)+" d","plazo medio","caso base "+n1(base.leadDays)+" d")+c(es(R.bottleneck),"recurso más ocupado","caso base "+es(base.bottleneck).toLowerCase(),"t")+c(R.rejected,"lotes rechazados","caso base "+base.rejected)+c('<i id="wip" style="font-style:normal"></i>',"lotes en planta ahora",'<i id="fin" style="font-style:normal"></i>')}
function util(){const rows=[];P.stages.forEach((s,k)=>{if(s.kind==="process")rows.push([es(s.name),R.util[k]])});const fk=P.stages.map((s,k)=>s.pool?R.stats[k].blocked||0:0).reduce((a,b)=>a+b,0)/(G.sv.Forklifts*R.window);rows.push(["Carretillas",{process:R.pools.Forklifts,setup:0,repair:0,pm:0,blocked:fk}]);
 $("util").innerHTML=rows.map(([n,u])=>`<div class="bar"><span>${n}</span><div class="steps">${[["process",GREEN],["setup",AMBER],["repair",RED],["pm",BLUE],["blocked",BROWN]].map(([k,c])=>`<i style="width:${100*(u[k]||0)}%;background:${c}"></i>`).join("")}</div><b>${Math.round(100*(u.process+u.setup+u.repair+u.pm+u.blocked))}%</b></div>`).join("")}
const PAR=[["every","Entra un lote cada",8,48,1,"h"],["Dispensing","Cabinas de pesada",1,4,1,""],["Granulation + drying","Granuladores",1,4,1,""],["Compression","Prensas",1,4,1,""],["Coating","Bombos de recubrimiento",1,4,1,""],["Packaging","Líneas de envasado",1,4,1,""],["Forklifts","Carretillas",1,5,1,""],["brk","Probabilidad de avería",0,4,.5,"×"],["chg","Duración del cambio de producto",0,2,.25,"×"],["cards","Máximo de lotes en planta",0,20,1,"tope"],["seed","Semilla aleatoria",1,50,1,""]];
const fmt=(v,u)=>u==="tope"?(v?String(v):"sin límite"):String(v).replace(".",",")+(u==="×"?"×":u?" "+u:"");
const RULES=[["fifo","Por orden de llegada"],["same_product_first","Primero el mismo producto"]].concat(BASE.hours_factor?[["spt","Primero el más corto"]]:[],BASE.due_h!=null?[["edd","Primero el que vence antes"],["cr","Ratio crítico"]]:[]);
function form(){$("par").innerHTML=PAR.map(([k,t,a,b,s,u],i)=>{const v=k in G.sv?G.sv[k]:G[k];return`<label>${t}<output id="o${i}">${fmt(v,u)}</output><input id="p${i}" type="range" min="${a}" max="${b}" step="${s}" value="${v}"></label>`}).join("")+`<label class="ck"><input id="labs" type="checkbox"${G.labs?" checked":""}>QC y QA abiertos 24/7</label>`+(HASBUF?`<label class="ck"><input id="buf" type="checkbox"${G.buf?" checked":""}>Espacio limitado entre etapas (puede haber bloqueos)</label>`:"")+`<label class="sel">Orden de las colas<select id="rule">${RULES.map(([v,t])=>`<option value="${v}"${v===G.rule?" selected":""}>${t}</option>`).join("")}</select></label>`}
let tm;$("par").onsubmit=e=>e.preventDefault();
$("par").oninput=e=>{const id=e.target.id;if(id==="labs"||id==="buf")G[id]=e.target.checked;else if(id==="rule")G.rule=e.target.value;else{const i=+id.slice(1),k=PAR[i][0],v=+e.target.value;if(k in G.sv)G.sv[k]=v;else G[k]=v;$("o"+i).textContent=fmt(v,PAR[i][5])}clearTimeout(tm);tm=setTimeout(run,120)};
$("rst").onclick=()=>{G=JSON.parse(JSON.stringify(DEF));form();run()};
const DAY=["Lun","Mar","Mié","Jue","Vie","Sáb","Dom"],clk=(t,d=true)=>{const m=Math.floor(t*60+1e-6),h=Math.floor(m/60);return DAY[Math.floor(h/24)%7]+" "+String(h%24).padStart(2,"0")+":"+String(m%60).padStart(2,"0")+(d?" · día "+(Math.floor(h/24)+1):"")};
let lastLog=-1,lotKey="";
function log(){let lo=0,hi=EV.length;while(lo<hi){const m=lo+hi>>1;EV[m].t<=T?lo=m+1:hi=m}if(lo===lastLog)return;lastLog=lo;$("log").innerHTML=EV.slice(Math.max(0,lo-6),lo).reverse().map(e=>`<li><span>${clk(e.t+t0,false)}</span><b>${e.kind}</b><span lang="en">${e.lot}: ${e.detail}</span></li>`).join("")||"<li>Aún no hay señales.</li>"}
function lotCard(){const el=$("lot");if(sel==null){el.hidden=true;lotKey="";return}const b=vis.find(x=>x.id===sel),t=T+t0,st=state(b,t),key=sel+"|"+(st?st.k+st.ph:t<b.r?"pre":"fin")+Math.floor(t*4)+R.throughput;if(key===lotKey)return;lotKey=key;el.hidden=false;
 let work=0,wait=0,parts="";const tot=b.d-b.r;for(const r of b.t){const w=Math.max(0,Math.min(t,r[2])-r[1]),p=Math.max(0,Math.min(t,r[3])-r[2]),bl=Math.max(0,Math.min(t,r[4]||r[3])-r[3]),q=P.stages[r[0]].kind,idle=q==="wait"||q==="wave"||q==="hold";wait+=w+bl+(idle?p:0);work+=idle?0:p;parts+=`<i style="width:${100*w/tot}%;background:${GREY}"></i><i style="width:${100*p/tot}%;background:${idle?GREY:GREEN}"></i><i style="width:${100*bl/tot}%;background:${BROWN}"></i>`}
 const wh=st?es(st.s.name)+", "+(st.s.kind==="wait"||st.s.kind==="wave"?"en espera":st.s.kind==="hold"?"retenido":st.ph==="wait"?(t>=st.r[6]&&st.r[5]!=null?"preparando la máquina":"en cola"):inRepair(st.r,t)?"parado por avería":st.ph==="block"?"bloqueado":st.s.kind==="move"?"en traslado":"en proceso"):t<b.r?"aún no ha llegado":b.rej?"rechazado por QA":"expedido";
 if(!$("unf")){el.innerHTML='<div class="top"><h2 id="lt" style="margin:0"></h2><button id="unf" type="button">Dejar de seguir</button></div><p id="lw"></p><div class="steps" id="ls"></div><p class="key"><span id="l1"></span><span id="l2"></span></p>';$("unf").onclick=()=>{sel=null}}
 $("lt").textContent=lotLabel(b.id)+" · producto "+b.p;$("lw").textContent=wh[0].toUpperCase()+wh.slice(1);$("ls").innerHTML=parts;$("l1").innerHTML=`<i style="background:${GREEN}"></i>${n1(work)} h trabajando o en traslado`;$("l2").innerHTML=`<i style="background:${GREY}"></i>${n1(wait)} h esperando`}

// ---------- escena ----------
let scene,ren,cam3,cam2,c3,c2,flat=false,sun;const MAT={},GEO={},lab=[];let mach=[],fk=[],lots=[],trucksIn=[],truckOut,themed=[];
const mat=c=>MAT[c]||(MAT[c]=new THREE.MeshLambertMaterial({color:c}));
function box(g,w,h,d,c,x=0,y=0,z=0,sh=true){const k="b"+[w,h,d],m=new THREE.Mesh(GEO[k]||(GEO[k]=new THREE.BoxGeometry(w,h,d)),typeof c==="string"?mat(c):c);m.position.set(x,y+h/2,z);m.castShadow=sh;m.receiveShadow=true;g.add(m);return m}
function cyl(g,r,h,c,x=0,y=0,z=0,r2=r){const k="c"+[r,h,r2],m=new THREE.Mesh(GEO[k]||(GEO[k]=new THREE.CylinderGeometry(r2,r,h,24)),typeof c==="string"?mat(c):c);m.position.set(x,y+h/2,z);m.castShadow=true;g.add(m);return m}
const css=v=>{const e=document.createElement("i");e.style.color=`var(${v})`;document.body.appendChild(e);const c=getComputedStyle(e).color;e.remove();const m=c.match(/[\d.]+/g).map(Number);return new THREE.Color(m[0]/255,m[1]/255,m[2]/255)};
function theme(){themed.forEach(([m,v])=>m.color.copy(css(v)));scene.background=css("--ground")}
function tm3(v){const m=new THREE.MeshLambertMaterial();themed.push([m,v]);return m}
function forklift(){const g=new THREE.Group();box(g,1.1,.7,1.5,"#ff4f00",0,.25,-.5);box(g,.9,.12,1,"#222428",0,1.75,-.5);for(const x of[-.42,.42])for(const z of[-.95,-.05])box(g,.08,.85,.08,"#222428",x,.95,z,false);box(g,.12,2,.12,"#222428",-.4,.1,.35);box(g,.12,2,.12,"#222428",.4,.1,.35);
 for(const x of[-.55,.55])for(const z of[-1,.05]){const w=cyl(g,.26,.2,"#222428",x,.16,z);w.rotation.z=Math.PI/2}box(g,.14,.07,1.2,"#6b7078",-.3,.15,1);box(g,.14,.07,1.2,"#6b7078",.3,.15,1);return g}
function pallet(p){const g=new THREE.Group();box(g,1.35,.18,1.35,"#b98a55");const m=box(g,1.2,.95,1.2,PC[p]||"#555",0,.18);box(g,1.22,.16,1.22,"#ffffff",0,.62,0,false);g.ring=new THREE.Mesh(GEO.ring||(GEO.ring=new THREE.RingGeometry(1.05,1.4,28)),new THREE.MeshBasicMaterial({color:RED}));g.ring.rotation.x=-Math.PI/2;g.ring.position.y=.06;g.add(g.ring);m.lot=true;return g}
function truck(){const g=new THREE.Group();box(g,2.9,2.7,6.6,"#f4f5f6",0,.7,0);box(g,2.6,2.2,1.8,"#33373d",0,.5,-4.4);for(const x of[-1.2,1.2])for(const z of[-4.4,-1.6,2.2]){const w=cyl(g,.5,.4,"#17181a",x,.3,z);w.rotation.z=Math.PI/2}return g}
const slotPos=(r,i)=>{const c=Math.max(1,Math.floor((r.w/2-1)/4.2)),q=i%(2*c);return[r.x-3.7-4.2*(q>>1),r.z+(q%2?2.4:-2.4)]};
// Cada máquina devuelve {lamp, spin(t), lote:[dx,dz]}
const STEEL="#c3c8d0",DARK="#3a3e45",GLASS="#8fc3dd";
function machine(name,x,z){const g=new THREE.Group();g.position.set(x,0,z);let spin=null;
 if(name==="Dispensing"){box(g,3.4,.7,1.5,STEEL,0,0,-.7);box(g,3.5,2.4,.12,GLASS,0,0,-1.5);cyl(g,.25,.8,STEEL,-.7,.9,-.7,.8);box(g,.9,.1,.9,DARK,.8,.75,-.7)}
 else if(name==="Granulation + drying"){cyl(g,.8,1.1,STEEL,-.9,.4,-.7);const m=box(g,1.3,.12,.22,"#ff4f00",-.9,1.55,-.7);spin=t=>m.rotation.y=t*5;cyl(g,.45,1.2,STEEL,.9,0,-.7,.95);cyl(g,.95,1.7,GLASS,.9,1.2,-.7);cyl(g,.95,.5,STEEL,.9,2.9,-.7,.3)}
 else if(name==="Compression"){box(g,1.9,1.1,1.7,STEEL,0,0,-.6);cyl(g,.8,.9,GLASS,0,1.1,-.6);const m=box(g,1.9,.18,.4,DARK,0,1.45,-.6);spin=t=>m.rotation.y=t*4;cyl(g,.95,.35,STEEL,0,2,-.6);cyl(g,.2,.7,STEEL,0,2.35,-.6,.55)}
 else if(name==="Coating"){box(g,2.8,2.5,.9,STEEL,0,0,-1.2);const d=cyl(g,.95,.7,DARK,0,.8,-.5);d.rotation.x=Math.PI/2;d.position.y=1.35;const m=box(g,1.6,.14,.1,"#ffffff",0,0,-.1);m.position.y=1.35;spin=t=>m.rotation.z=t*2}
 else if(name==="Packaging"){box(g,3.9,.65,.8,DARK,0,0,-.8);box(g,1.3,1.6,1.2,STEEL,-1.1,.3,-.8);const cs=[0,1,2].map(()=>box(g,.35,.35,.45,"#e8d2ac",0,.65,-.8));const a=new THREE.Group();a.position.set(1.75,.65,-1.5);g.add(a);box(a,.3,1.3,.3,"#ff4f00");box(a,.22,.22,1.1,"#ff4f00",0,1.2,.4);spin=t=>{cs.forEach((c,i)=>c.position.x=-.4+((t*.8+i*.75)%2.25));a.rotation.y=Math.sin(t*2)*.9}}
 else if(name==="Unload at dock"){box(g,2.6,.08,3,DARK,0,.02,0,false)}
 else if(/lab|sampling/.test(name)){box(g,3.2,.8,1.1,"#ffffff",0,0,-.9);box(g,1.3,1.2,.9,GLASS,-.8,.8,-.9);cyl(g,.14,.4,"#ff4f00",.4,.8,-.7);cyl(g,.14,.5,PC.A,.8,.8,-.9);cyl(g,.14,.35,PC.C,1.15,.8,-.7)}
 else{box(g,2.4,.75,1.1,"#d9b98a",0,0,-.9);box(g,.9,.6,.08,DARK,0,.85,-1.1);box(g,.5,.1,.6,"#ffffff",.8,.75,-.8)}
 const warn=new THREE.Mesh(GEO.warn||(GEO.warn=new THREE.RingGeometry(2.1,2.45,36)),new THREE.MeshBasicMaterial({color:RED}));warn.rotation.x=-Math.PI/2;warn.position.set(0,.05,-.4);warn.visible=false;g.add(warn);cyl(g,.06,1,DARK,-1.9,0,-1.4);const lm=new THREE.MeshBasicMaterial({color:GREY});const l=cyl(g,.24,.55,lm,-1.9,1,-1.4);l.castShadow=false;scene.add(g);return{g,lm,warn,spin,x,z:z+1.5}}
function machines(){mach.forEach(a=>a&&a.forEach(m=>scene.remove(m.g)));const used={};mach=P.stages.map(s=>{if(s.kind!=="process"||s.capacity!=null)return null;const r=room[LI[s.loc]];return Array.from({length:s.servers||1},(_,j)=>{const i=used[s.loc]=(used[s.loc]??-1)+1;let p=slotPos(r,i);if(s.loc==="dock")p=[r.x-5.6,r.z+(i?2.6:-2.6)];return machine(s.name,...p)})});
 fk.forEach(f=>scene.remove(f));fk=fleet.map(()=>{const f=forklift();scene.add(f);return f});lots.forEach(o=>scene.remove(o.g));lots=vis.map(b=>{const g=pallet(b.p);g.visible=false;scene.add(g);return{b,g}})}
function build(){scene=new THREE.Scene();ren=new THREE.WebGLRenderer({antialias:true});ren.setPixelRatio(Math.min(devicePixelRatio,2));ren.shadowMap.enabled=true;ren.shadowMap.type=THREE.PCFSoftShadowMap;$("stage").prepend(ren.domElement);
 scene.add(new THREE.HemisphereLight(0xffffff,0xb8bcc6,.72));sun=new THREE.DirectionalLight(0xffffff,.42);sun.position.set(-35,60,30);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-62,right:62,top:45,bottom:-45,near:5,far:140});sun.shadow.bias=-.0008;scene.add(sun);
 const gr=new THREE.Mesh(new THREE.PlaneGeometry(600,600),tm3("--ground"));gr.rotation.x=-Math.PI/2;gr.position.y=-.05;gr.receiveShadow=true;scene.add(gr);
 const fl=tm3("--floor"),wl=tm3("--wall");
 for(const z of AISLE)for(let x=-46;x<48;x+=4)box(scene,2,.02,.18,"#ff4f00",x,0,z,false);
 room.forEach(r=>{const g=new THREE.Group();g.position.set(r.x,0,r.z);scene.add(g);box(g,r.w,.06,r.d,fl,0,-.03,0,false);const h=1.1,w=.22,W=r.w/2,D=r.d/2,door=2.6;
  const side=(z,open)=>{if(!open)box(g,r.w,h,w,wl,0,0,z);else{const s=W-door;box(g,s,h,w,wl,-(door+s/2),0,z);box(g,s,h,w,wl,door+s/2,0,z)}};
  side(-D,r.row>0);side(D,r.row<2);box(g,w,h,r.d,wl,W,0,0);
  if(r.id==="dock"){for(const z of[-4.3,0,4.3])box(g,w,h,1.2,wl,-W,0,z)}else if(r.id==="ship"){for(const z of[-3.7,3.7])box(g,w,h,3.4,wl,-W,0,z)}else box(g,w,h,r.d,wl,-W,0,0);
  if(["rmwh","fg","inter"].includes(r.id))for(const z of[-3.55,.0,3.55].filter(z=>Math.abs(z)<D-.9)){for(let x=1.9;x<W-.3;x+=3.2)box(g,.14,2.7,.14,"#0a6ebd",x,0,z-.85);const n=Math.floor((W-2.2)/3.2)*3.2;for(const y of[1.2,2.55])box(g,n,.14,.14,"#ff4f00",1.9+n/2,y,z-.85)}
  const e=document.createElement("div");$("labels").appendChild(e);lab.push({e,p:new THREE.Vector3(r.x,1.4,r.z-r.d/2)})});
 trucksIn=[0,1].map(()=>{const t=truck();t.rotation.y=Math.PI/2;scene.add(t);return t});truckOut=truck();truckOut.rotation.y=Math.PI/2;scene.add(truckOut);
 cam3=new THREE.PerspectiveCamera(32,1,1,600);cam2=new THREE.OrthographicCamera(-60,60,40,-40,1,300);
 c3=new THREE.OrbitControls(cam3,ren.domElement);c3.maxPolarAngle=1.45;c3.minDistance=12;c3.maxDistance=320;c3.enableDamping=true;c2=new THREE.OrbitControls(cam2,ren.domElement);c2.enableRotate=false;c2.enableDamping=true;c2.screenSpacePanning=true;c2.touches={ONE:THREE.TOUCH.PAN,TWO:THREE.TOUCH.DOLLY_PAN};c2.mouseButtons.LEFT=THREE.MOUSE.PAN;c2.enabled=false;
 theme();new MutationObserver(theme).observe(document.documentElement,{attributes:true,attributeFilter:["data-theme"]});matchMedia("(prefers-color-scheme:dark)").addEventListener("change",theme);
 let first=true;const ro=new ResizeObserver(()=>{const w=$("stage").clientWidth,h=$("stage").clientHeight;ren.setSize(w,h);cam3.aspect=w/h;cam3.updateProjectionMatrix();ortho();if(first){first=false;home()}});ro.observe($("stage"));
 let dn;ren.domElement.addEventListener("pointerdown",e=>dn=[e.clientX,e.clientY]);ren.domElement.addEventListener("pointerup",e=>{if(!dn||Math.hypot(e.clientX-dn[0],e.clientY-dn[1])>8)return;const b=ren.domElement.getBoundingClientRect(),cam=flat?cam2:cam3;let best=null,bd=26;lots.forEach(o=>{if(!o.g.visible)return;const p=o.g.position.clone();p.y+=.6;p.project(cam);const d=Math.hypot((p.x+1)/2*b.width-(e.clientX-b.left),(1-p.y)/2*b.height-(e.clientY-b.top));if(d<bd){bd=d;best=o}});if(best)follow(best.b.id)})}
function home(){const a=cam3.aspect,tall=a<1.2,v=(tall?new THREE.Vector3(1,1.15,.32):new THREE.Vector3(.2,.95,1)).normalize(),q=new THREE.Vector3();c3.target.set(0,0,1);
 for(let D=60;D<320;D+=3){cam3.position.copy(v).multiplyScalar(D).add(c3.target);cam3.lookAt(c3.target);cam3.updateMatrixWorld();if([-51,51].every(x=>[-24,25].every(z=>{q.set(x,0,z).project(cam3);return Math.abs(q.x)<.97&&q.y>-.95&&q.y<.8})))break}
 c2.target.set(0,0,1);cam2.position.set(tall?.001:0,100,tall?1:1.001);cam2.zoom=1;ortho();c3.update();c2.update()}
function ortho(){const w=$("stage").clientWidth,h=$("stage").clientHeight,t=w/h<1.2,s=t?Math.max(56/w,122/h):Math.max(108/w,62/h);cam2.left=-w*s/2;cam2.right=w*s/2;cam2.top=h*s/2;cam2.bottom=-h*s/2;cam2.updateProjectionMatrix()}
function follow(id){sel=id;const o=lots.find(o=>o.b.id===id);if(!o||flat)return;const off=cam3.position.clone().sub(c3.target);if(off.length()>60)off.setLength(48);c3.target.copy(o.g.position);cam3.position.copy(c3.target).add(off)}
function setFlat(f){flat=f;c3.enabled=!f;c2.enabled=f;$("v3").setAttribute("aria-pressed",!f);$("v2").setAttribute("aria-pressed",f)}
$("v3").onclick=()=>{if(!flat){sel=null;home()}setFlat(false)};$("v2").onclick=()=>{if(flat){sel=null;home()}setFlat(true)};

const inRepair=(r,t)=>(r[7]||[]).some(g=>g[0]==="repair"&&t>=g[1]&&t<g[2]);
const roomOf=k=>LI[P.stages[k].loc];
function path(a,b,f,o){const A=room[a],B=room[b],z=(A.row===0||B.row===0?AISLE[0]:AISLE[1])+o,p=[[A.x+o,A.z],[A.x+o,z],[B.x+o,z],[B.x+o,B.z]],d=[1,2,3].map(i=>Math.abs(p[i][0]-p[i-1][0])+Math.abs(p[i][1]-p[i-1][1]));let q=f*(d[0]+d[1]+d[2]);for(let i=0;i<3;i++){if(q<=d[i]||i===2){const u=d[i]?Math.min(1,q/d[i]):0,[x1,z1]=p[i],[x2,z2]=p[i+1];return[x1+(x2-x1)*u,z1+(z2-z1)*u,Math.atan2(x2-x1,z2-z1)]}q-=d[i]}}
const ease=f=>f*f*(3-2*f);let moving=false;
function draw(now){const t=T+t0,cnt=room.map(()=>({q:0,n:0,b:0,r:0}));let wip=0,out=0;moving=false;
 const fpos=[];fleet.forEach((a,j)=>{const o=(j-(fleet.length-1)/2)*1.05,i=at(a,t),c=a[i],nx=a[i+1];let p=[room[0].x+o,AISLE[0],0];
  if(c){const fr=roomOf(c.k-1),to=roomOf(c.k+1);if(t<c.out){p=path(fr,to,ease(clamp((t-c.s)/(c.e-c.s),0,1)),o);if(t<c.e)moving=true}else{p=path(fr,to,1,o);if(nx){const nf=roomOf(nx.k-1),w=Math.min(nx.s-c.out,.15);if(t>nx.s-w&&nf!==to){p=path(to,nf,ease(clamp((t-nx.s+w)/w,0,1)),o);moving=true}}}}
  fpos[j]=p;const f=fk[j];f.position.set(p[0],0,p[1]);f.rotation.y+=Math.atan2(Math.sin(p[2]-f.rotation.y),Math.cos(p[2]-f.rotation.y))*.25});
 lots.forEach(o=>{const b=o.b,g=o.g,st=state(b,t);if(t>=b.d)out++;g.visible=!!st;if(!st)return;wip++;const{r,s,k,ph}=st;let hold=s.kind==="hold";
  if(s.kind==="move"&&ph!=="wait"){const p=fpos[r.slot],f=fk[r.slot],ry=f.rotation.y;g.position.set(p[0]+Math.sin(ry)*1.1,.28,p[1]+Math.cos(ry)*1.1);g.rotation.y=ry;if(ph==="block")cnt[roomOf(k+1)].b++;cnt[roomOf(k+1)].n++}
  else{const ri=s.kind==="move"?roomOf(k-1):roomOf(k),c=cnt[ri],R0=room[ri];c.n++;g.rotation.y=0;
   if(mach[k]&&ph!=="wait"){const m=mach[k][r.slot];g.position.set(m.x+(s.loc==="dock"?0:.6),.05,m.z+(s.loc==="dock"?-1.5:.25));if(ph==="block")c.b++}
   else{const cols=Math.max(1,Math.floor((R0.w/2-2.2)/1.6)),rows=Math.floor((R0.d-2)/1.75),i=c.q++,n=cols*rows,q=i%n;g.position.set(R0.x+2.9+(q%cols)*1.6,.05+Math.floor(i/n)*1.2,R0.z-R0.d/2+1.6+Math.floor(q/cols)*1.75)}}
  g.ring.visible=hold||ph==="block"||b.id===sel;g.ring.material.color.set(b.id===sel?"#ff4f00":ph==="block"?BROWN:RED)});
 mach.forEach((a,k)=>a&&a.forEach((m,j)=>{const c=jobs[k][j][at(jobs[k][j],t)],s=!c||t>=c.out?null:t>=c.e?"block":(c.seg.find(g=>t>=g[1]&&t<g[2])||["busy"])[0];m.lm.color.set(s===null?GREY:s==="block"?BROWN:LAMP[s]);m.warn.visible=s==="repair"&&(!play||now%900<600);if(s==="repair")cnt[roomOf(k)].r++;if(m.spin&&s==="busy"&&play)m.spin(now/1000)}));
 const D=room[0];trucksIn.forEach((tr,j)=>{const a=jobs[0][j]||[],i=at(a,t),c=a[i],n=a[i+1];let d=99;if(c)d=t<c.out?0:(t-c.out)*80;if(n)d=Math.min(d,(n.s-t)*80);tr.visible=d<45;tr.position.set(D.x-D.w/2-3.8-d,0,D.z+(j?2.6:-2.6))});
 const S=room[9];let d=99;const w=waves.find(x=>x>t-.6);if(w!=null)d=Math.max(0,t<w?(w-t-.5)*80:(t-w)*80);truckOut.visible=d<70;truckOut.position.set(S.x-S.w/2-4-(d>0?0:0),0,S.z+(d));if(d>0)truckOut.rotation.y=0;else truckOut.rotation.y=Math.PI/2;
 $("clock").textContent=clk(t);if($("wip").textContent!=wip)$("wip").textContent=wip;const ft=out+" salidos desde el día "+(t0/24+1);if($("fin").textContent!==ft)$("fin").textContent=ft;if(document.activeElement!==$("tl")||play)$("tl").value=T;
 const cam=flat?cam2:cam3;if(sel!=null){const o=lots.find(o=>o.b.id===sel);if(o&&o.g.visible){const c=flat?c2:c3,dl=o.g.position.clone().sub(c.target);dl.y=0;dl.multiplyScalar(.12);c.target.add(dl);cam.position.add(dl)}}
 (flat?c2:c3).update();ren.render(scene,cam);
 const W=$("stage").clientWidth,H=$("stage").clientHeight,put=[];lab.forEach((l,i)=>{const c=cnt[i],tx=(ROOM[L[i].id])+(c.n?" · "+c.n:"")+(c.r?" · avería":"");if(l.tx!==tx){l.e.textContent=l.tx=tx;l.w=l.e.offsetWidth;l.h=l.e.offsetHeight}l.e.className=c.r?"block":c.b?"full":c.q>=4?"full":"";const p=l.p.clone().project(cam);let x=(p.x+1)/2*W-l.w/2,y=(1-p.y)/2*H-l.h;for(let n=0;n<4;n++){const h=put.find(q=>x<q[0]+q[2]&&x+l.w>q[0]&&y<q[1]+q[3]&&y+l.h>q[1]);if(!h)break;y=h[1]+h[3]+1}put.push([x,y,l.w,l.h]);l.e.style.transform=`translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;l.e.style.visibility=Math.abs(p.x)>1.05||Math.abs(p.y)>1.05||p.z>1?"hidden":"visible"});
 log();lotCard()}
let last=0,rate=1;function loop(now){const dt=Math.min((now-last)/1000,.1);last=now;if(play){const v=$("sp").value,want=v==="auto"?(moving?.06:3):+v;rate=v==="auto"&&want>rate?rate+(want-rate)*Math.min(1,dt*2.5):want;let nt=T+dt*rate;if(v==="auto"&&!moving){let s=1e9;fleet.forEach(a=>{const n=a[at(a,T+t0)+1];if(n)s=Math.min(s,n.s-t0-.15)});if(s>T&&nt>s)nt=s+1e-4}T=nt>tmax?0:nt}draw(now);requestAnimationFrame(loop)}
const setPlay=p=>{play=p;$("pp").textContent=p?"Pausa":"Iniciar"};$("pp").onclick=()=>setPlay(!play);$("tl").oninput=e=>{T=+e.target.value;setPlay(false)};
function start(s){if(s&&s.G){G=Object.assign({},DEF,s.G);T=s.T;$("sp").value=s.sp}form();setPlay(play);$("tl").max=tmax;run();try{build();machines();$("msg").remove();requestAnimationFrame(loop)}catch(e){console.error(e);scene=null;$("msg").textContent="Este navegador no ha podido abrir la vista 3D (WebGL). Los indicadores y los cambios de abajo siguen funcionando."}}
self.claude?.hot?.snapshot?.(()=>({G,T,sp:$("sp").value}));self.claude?.hot?.ready?self.claude.hot.ready(start):start(self.claude?.hot?.data);   // only when shown as a Claude artifact; offline it just starts
self.__sim={get s(){return{jobs,fleet,R,P,G,T}},set T(v){T=v},follow,run,setPlay};
}
