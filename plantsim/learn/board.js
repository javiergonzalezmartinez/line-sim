// The plant seen from the side: one lane per stage, with the lots that wait and the machines that take them. It draws what engine.js recorded and computes nothing.
function board(host,o){
  const cv=document.createElement("canvas"),hits=document.createElement("div");cv.setAttribute("role","img");cv.setAttribute("aria-label",o.label||"Planta animada: una fila por etapa, con los lotes que esperan y las máquinas");hits.className="hits";host.replaceChildren(cv,hits);
  const SHAPE={tanker:"tank",silo:"tank",pasteuriser:"tank",fermenter:"tank",mixer:"tank",dispensing:"bench",lab:"lab",filler:"fill",palletiser:"fill","Granulation + drying":"tank",Compression:"press",Coating:"tank",Packaging:"fill","QC lab release testing":"lab","QC sampling + release":"lab","QA record review":"bench"};
  const c=cv.getContext("2d"),INK="#17120d",WHITE="#fff",YEL="#ffd21f",TINT=[INK,WHITE,YEL];let P,R,rows=[],crews=[],W=0,H=0,Z=1,LANE=66,FOOT=0,T=0,play=false,last=0,raf=0,seen=true,mark=null;
  const crate=(x,y,s,color)=>{c.fillStyle="rgba(23,18,13,.22)";c.fillRect(x+2,y+3,s,s);c.fillStyle=color;c.fillRect(x,y,s,s);c.strokeStyle=INK;c.lineWidth=1.5;c.strokeRect(x+.75,y+.75,s-1.5,s-1.5);c.strokeStyle=color===INK?"rgba(255,255,255,.55)":"rgba(23,18,13,.5)";c.lineWidth=1;c.beginPath();c.moveTo(x+3,y+s/2);c.lineTo(x+s-3,y+s/2);c.stroke()};
  const person=(x,y,on)=>{c.fillStyle=on?INK:"rgba(23,18,13,.3)";c.beginPath();c.arc(x,y-9,3.2,0,7);c.fill();c.beginPath();c.roundRect(x-4,y-5,8,10,[4,4,1,1]);c.fill()};
  // One machine in a box of w x h: a frame that depends on what it does, and the lot inside
  function machine(x,y,w,h,kind,st,color,t,people){
    const off=st==="idle"||st==="away",base=y+h;c.save();c.globalAlpha=off?.5:1;c.fillStyle="rgba(23,18,13,.2)";c.fillRect(x+3,base-3,w,5);
    const body=st==="repair"?INK:st==="setup"?"#c9c1b8":WHITE,pen=st==="repair"?WHITE:INK,box=(a,b,d,e)=>{c.fillStyle=body;c.fillRect(a,b,d,e);c.strokeStyle=INK;c.lineWidth=1.5;c.strokeRect(a+.75,b+.75,d-1.5,e-1.5)};
    const lot=s=>{if(color)crate(x+w/2-s/2,base-s-4,s,color)};
    if(kind==="press"){box(x,y,w,9);box(x,y+9,5,h-9);box(x+w-5,y+9,5,h-9);box(x,base-5,w,5);const drop=st==="busy"?Math.max(0,Math.sin(t*9))*(h-34):0;lot(11);box(x+7,y+9,w-14,7+drop)}
    else if(kind==="weld"){box(x,base-6,w,6);lot(12);const a=st==="busy"?Math.sin(t*7)*4:0;c.strokeStyle=INK;c.lineWidth=5;c.lineJoin="round";c.beginPath();c.moveTo(x+5,base-5);c.lineTo(x+6,y+12);c.lineTo(x+w/2+a,y+6);c.lineTo(x+w/2+a,base-19);c.stroke();c.strokeStyle=body;c.lineWidth=2.4;c.stroke();if(st==="busy"&&Math.sin(t*31)>0){c.fillStyle=YEL;c.beginPath();c.arc(x+w/2+a,base-18,4,0,7);c.fill()}}
    else if(kind==="ecoat"){box(x,y+12,w,h-12);c.fillStyle="#3f7fd6";c.fillRect(x+3,y+20,w-6,h-24);if(color)crate(x+w/2-5,y+(st==="busy"?22+Math.sin(t*3)*3:14),11,color)}
    else if(kind==="metrology"||kind==="test"){box(x,base-6,w,6);box(x,y,5,h-6);box(x,y,w,6);lot(12);if(st==="busy"){c.fillStyle="#d3122f";c.fillRect(x+6,y+10+(Math.sin(t*4)+1)*(h-26)/2,w-8,2)}}
    else if(kind==="tank"){const top=y+4;c.fillStyle=body;c.beginPath();c.roundRect(x+2,top,w-4,h-9,[w/3,w/3,5,5]);c.fill();if(color){const f=st==="busy"?.62+Math.sin(t*2)*.04:.7,lh=(h-13)*f;c.save();c.clip();c.fillStyle=color===WHITE?"#8fb7ea":color===INK?"#3f7fd6":color;c.fillRect(x+2,base-5-lh,w-4,lh);c.restore()}c.strokeStyle=INK;c.lineWidth=1.5;c.beginPath();c.roundRect(x+2.75,top+.75,w-5.5,h-10.5,[w/3,w/3,5,5]);c.stroke();c.fillStyle=INK;c.fillRect(x+6,base-5,3,5);c.fillRect(x+w-9,base-5,3,5)}
    else if(kind==="lab"){box(x,base-13,w,5);box(x+2,base-8,4,8);box(x+w-6,base-8,4,8);c.strokeStyle=INK;c.lineWidth=3;c.beginPath();c.moveTo(x+8,base-15);c.lineTo(x+19,base-15);c.moveTo(x+17,base-15);c.quadraticCurveTo(x+22,base-24,x+14,base-28);c.moveTo(x+10,base-32);c.lineTo(x+16,base-22);c.stroke();if(color)crate(x+w-12,base-23,9,color)}
    else if(kind==="fill"){box(x,base-9,w,4);for(let i=0;i<3;i++){c.fillStyle=color||body;const q=x+3+((i*11+(st==="busy"?t*22:0))%(w-8));c.fillRect(q,base-18,6,9);c.strokeStyle=INK;c.lineWidth=1.2;c.strokeRect(q+.5,base-17.5,5,8)}box(x+w/2-6,y,12,9);c.fillStyle=INK;c.fillRect(x+w/2-1.5,y+9,3,5)}
    else if(kind==="truck"){box(x-8,y+6,w-4,h-14);box(x+w-11,y+14,11,h-22);for(const q of [x,x+w-6]){c.fillStyle=INK;c.beginPath();c.arc(q,base-5,4.5,0,7);c.fill()}}
    else{box(x,base-13,w,5);box(x+2,base-8,4,8);box(x+w-6,base-8,4,8);if(color)crate(x+w/2-5.5,base-24,11,color)}
    if(st==="setup"){c.strokeStyle=INK;c.lineWidth=2;c.beginPath();c.arc(x+w/2,y+h/2-2,6,t*5,t*5+4.6);c.stroke()}
    if(st==="repair"){c.strokeStyle=pen;c.lineWidth=2.5;c.beginPath();c.moveTo(x+w/2-5,y+h/2-6);c.lineTo(x+w/2+5,y+h/2+4);c.moveTo(x+w/2+5,y+h/2-6);c.lineTo(x+w/2-5,y+h/2+4);c.stroke()}
    c.restore();for(let i=0;i<people;i++)person(x+w/2+(i-(people-1)/2)*(w-6),base-1,true)}
  function draw(t){
    if(!R||!W)return;const d=Math.min(2,devicePixelRatio||1);c.setTransform(d*Z,0,0,d*Z,0,0);c.clearRect(0,0,W,H);const clock=t/1000,used={};
    rows.forEach((r,i)=>{
      const y=i*LANE,wait=r.recs.filter(q=>q[1]<=T&&r.leave(q)>T).sort((a,b)=>a[1]-b[1]),gap=r.crew?10:r.n>6?3:7,mw=r.n>6?24:r.crew?30:32,right=W-10,mx=right-r.n*(mw+gap),floor=y+LANE-9,shut=r.open&&!r.open(T);
      if(mark===i){c.fillStyle="rgba(255,255,255,.28)";c.fillRect(0,y+1,W,LANE-2)}c.fillStyle="rgba(23,18,13,.16)";c.fillRect(0,floor,W,4);
      c.fillStyle=INK;c.textBaseline="top";c.textAlign="left";c.font="600 15px Barlow,system-ui,sans-serif";c.fillText(r.name,12,y+7);const nw=c.measureText(r.name).width;
      if(r.kind==="truck"){const h=T%24,near=r.waves.some(v=>Math.abs(((v-h)%24+24)%24)<1.2);if(near)machine(mx,floor-36,mw,36,"truck","busy",null,clock,0)}
      else for(let u=0;u<r.n;u++){const q=r.recs.find(q=>q[5]===u&&q[6]<=T&&q[3]>T);let st="idle",color=null,men=0;if(q){color=r.tint(q.p);const g=q[7].find(g=>T>=g[1]&&T<g[2]);st=g?(g[0]==="busy"?"busy":g[0]==="setup"?"setup":"repair"):"away";if(r.crew&&g){men=r.men;used[r.crew]=(used[r.crew]||0)+r.men}}
        machine(mx+u*(mw+gap),floor-36,mw,36,r.kind,st,color,clock+u*.7+i,Math.ceil(men))}
      const s=13,x0=mx-10,cols=Math.max(1,Math.floor((x0-12)/(s+3))),show=Math.min(wait.length,cols);for(let j=0;j<show;j++)crate(x0-(j+1)*(s+3),floor-s,s,r.tint(wait[j].p));
      const tail=[wait.length?wait.length+(r.n&&r.kind!=="truck"?" en cola":" esperando"):"",shut?"cerrado":""].filter(Boolean).join(", ");if(tail){c.fillStyle=INK;c.font="400 14px Barlow,system-ui,sans-serif";c.fillText(tail,12+nw+8,y+8)}});
    if(FOOT){const y=rows.length*LANE;let x=12;c.font="400 14px Barlow,system-ui,sans-serif";
      crews.forEach(k=>{const crew=P.crews[k.id],n=Math.round(crewSize(crew,T)),u=Math.min(n,Math.ceil(used[k.id]||0));c.fillStyle=INK;const label=n?`${k.es}: ${u} de ${n}`:`${k.es}: fuera de turno`;c.fillText(label,x,y+10);for(let i=0;i<n;i++)person(x+8+i*14,y+48,i<u);x+=Math.max(c.measureText(label).width,n*14)+22})}
    o.tick&&o.tick(T)}
  function loop(t){raf=0;const dt=Math.min(.1,(t-last)/1000);last=t;if(play&&seen){T+=dt*(o.speed||3);if(T>P.horizon-1)T=P.warmup;draw(t)}if(play&&seen)raf=requestAnimationFrame(loop)}
  const go=()=>{if(!raf&&play&&seen){last=performance.now();raf=requestAnimationFrame(loop)}};
  function size(){const w=host.clientWidth;Z=w>540?1.3:1;W=w/Z;FOOT=crews.length?64:0;H=rows.length*LANE+FOOT;const d=Math.min(2,devicePixelRatio||1);cv.width=w*d;cv.height=H*Z*d;cv.style.height=H*Z+"px";[...hits.children].forEach(b=>{b.style.height=LANE*Z+"px"});draw(performance.now())}
  let seenW=0;const ro=new ResizeObserver(()=>{if(host.clientWidth!==seenW){seenW=host.clientWidth;requestAnimationFrame(size)}});ro.observe(host);const io=new IntersectionObserver(e=>{seen=e[e.length-1].isIntersecting;go()});io.observe(host);document.fonts&&document.fonts.ready.then(()=>draw(performance.now()));
  return{
    /** Show a run. Keeps the clock, so that two versions of a plant are seen at the same moment. */
    set(p,r,names,want,people=[]){const first=!R;P=p;R=r;const tint=x=>TINT[p.products.indexOf(x)%3];
      rows=want.map(n=>{const k=p.stages.findIndex(s=>s.name===n),s=p.stages[k],recs=[];r.batches.forEach(b=>b.t.forEach(q=>{if(q[0]===k){const z=q.slice();z.p=b.p;recs.push(z)}}));return{k,name:names[n]||n,n:s.kind==="process"?s.servers||s.capacity||1:s.kind==="wave"?1:0,kind:s.kind==="wave"?"truck":SHAPE[s.machine]||SHAPE[n]||s.machine,waves:s.waves||[],leave:s.kind==="process"?q=>q[6]:q=>q[3],open:s.window||(s.workdays&&s.workdays<7)?t=>{const h=t%24,d=Math.floor(t/24)%7,w=s.window||[0,24];return d<(s.workdays||7)&&h>=w[0]&&h<w[1]}:null,recs,tint,crew:s.crew||null,men:s.crew_n==null?1:s.crew_n}});
      crews=people.map(id=>({id,es:names[id]||id}));if(first)T=o.at==null?p.warmup+100:o.at;size()},
    play(on){play=on;go()},get playing(){return play},get T(){return T},set T(t){T=t;draw(performance.now())},mark(i){mark=i;draw(performance.now())},
    queueAt(i){return rows[i].recs.filter(q=>q[1]<=T&&rows[i].leave(q)>T).length},
    buttons(f){hits.replaceChildren();if(!f)return;rows.forEach((r,i)=>{const b=document.createElement("button");b.type="button";b.style.height=LANE*Z+"px";b.setAttribute("aria-label",r.name);b.onclick=()=>f(i,r);hits.append(b)})},
    stop(){play=false;ro.disconnect();io.disconnect()}}}
