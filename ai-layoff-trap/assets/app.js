/* The AI Layoff Trap — interactive dashboard
   All numbers recomputed from closed-form results in Hemenway Falk & Tsoukalas (2026), arXiv:2603.20617 */
(() => {
"use strict";
const C = {canvas:"#050506",s1:"#0d0e10",s2:"#131417",s3:"#191a1e",hair:"#22242a",hair2:"#33353c",ink:"#f4f5f6",muted:"#cdd2db",subtle:"#8a8f98",tert:"#5d6168",
  acc:"#7c84ff",acc2:"#5e6ad2",trap:"#ff5a4e",coop:"#3ecf8e",amber:"#f2b84b"};
const clamp = (x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const f2 = d3.format(".2f"), f3 = d3.format(".3f"), pct = d3.format(".0%"), pct1 = d3.format(".1%");
const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const $ = s=>document.querySelector(s);

/* Baseline (paper's illustrative case, Figure 2): w=L=1, c=0.30, λ=0.5, η=0.30, N=7, k=1, A=10 */
const B = {w:1,L:1,c:0.30,lam:0.5,eta:0.30,N:7,k:1,A:10};
B.s = B.w-B.c; B.l = B.lam*(1-B.eta)*B.w;

/* Proposition 1 */
function rates(s,l,k,N){
  if(k<=0){const ne=(s-l/N)>0?1:0, co=(s-l)>0?1:0; return {ne,co,wedge:ne-co};}
  const ne = (s - l/N) > 0 ? clamp((s-l/N)/k) : 0;
  const co = clamp((s-l)/k);
  return {ne,co,wedge:ne-co};
}

/* ---------- tooltip ---------- */
const tip = $("#tip");
function showTip(html,ev){tip.innerHTML=html;tip.style.opacity=1;tip.style.left=(ev.clientX+14)+"px";tip.style.top=(ev.clientY+14)+"px";}
function hideTip(){tip.style.opacity=0;}

/* ---------- reveal on scroll ---------- */
const onReveal = new Map();
const io = new IntersectionObserver(es=>{es.forEach(e=>{if(e.isIntersecting){e.target.classList.add("in");const cbs=onReveal.get(e.target);if(cbs){onReveal.delete(e.target);cbs.forEach(cb=>cb());}io.unobserve(e.target);}});},{threshold:0,rootMargin:"0px 0px -8% 0px"});
document.querySelectorAll(".rv,.paperband").forEach(el=>io.observe(el));
function whenVisible(el,cb){ if(!el) return; if(!onReveal.has(el)) onReveal.set(el,[]); onReveal.get(el).push(cb); io.observe(el); }

/* ---------- nav progress + active chapter ---------- */
const prog=$("#progress"), links=[...document.querySelectorAll(".nav a.chap")];
addEventListener("scroll",()=>{const h=document.documentElement;prog.style.width=(100*h.scrollTop/(h.scrollHeight-h.clientHeight))+"%";},{passive:true});
const secIO=new IntersectionObserver(es=>{es.forEach(e=>{if(e.isIntersecting){links.forEach(a=>a.classList.toggle("on",a.getAttribute("href")==="#"+e.target.id));}});},{rootMargin:"-45% 0px -50% 0px"});
document.querySelectorAll("section.ch").forEach(s=>secIO.observe(s));

/* ---------- ticker duplicate for seamless loop ---------- */
const tt=$("#tickerTrack"); tt.innerHTML += tt.innerHTML;

/* ---------- count-ups ---------- */
function countUp(el,to,suf="",dur=1400,dec=0){
  const t0=performance.now(); const fmt=d3.format(`.${dec}f`);
  (function step(t){const p=clamp((t-t0)/dur);const e=1-Math.pow(1-p,3);el.textContent=fmt(to*e)+suf;if(p<1)requestAnimationFrame(step);})(t0);
}
whenVisible($("#band"),()=>document.querySelectorAll("#band .cnt").forEach(el=>countUp(el,+el.dataset.to,el.dataset.suf)));

/* tween text helper */
function tweenText(sel,val,fmt){
  const el=typeof sel==="string"?$(sel):sel; const prev=+el.dataset.v||0; el.dataset.v=val;
  if(reduce){el.textContent=fmt(val);return;}
  d3.select(el).transition().duration(500).tween("t",()=>{const i=d3.interpolateNumber(prev,val);return t=>el.textContent=fmt(i(t));});
}

/* ---------- generic axes helper ---------- */
function frame(svg,W,H,m){
  svg.selectAll("*").remove();
  const g=svg.append("g").attr("transform",`translate(${m.l},${m.t})`);
  return {g,iw:W-m.l-m.r,ih:H-m.t-m.b};
}
function axes(g,x,y,iw,ih,{xl,yl,xt=6,yt=5,xf,yf}={}){
  g.append("g").attr("class","grid-line").call(d3.axisLeft(y).ticks(yt).tickSize(-iw).tickFormat(""));
  g.append("g").attr("class","axis").attr("transform",`translate(0,${ih})`).call(d3.axisBottom(x).ticks(xt).tickFormat(xf||null).tickSizeOuter(0));
  g.append("g").attr("class","axis").call(d3.axisLeft(y).ticks(yt).tickFormat(yf||null).tickSizeOuter(0));
  if(xl) g.append("text").attr("x",iw).attr("y",ih+32).attr("text-anchor","end").text(xl);
  if(yl) g.append("text").attr("x",0).attr("y",-10).attr("text-anchor","start").text(yl);
}
function drawIn(path,dur=1400){ if(reduce) return; const L=path.node().getTotalLength(); path.attr("stroke-dasharray",`${L} ${L}`).attr("stroke-dashoffset",L).transition().duration(dur).ease(d3.easeCubicOut).attr("stroke-dashoffset",0).on("end",()=>path.attr("stroke-dasharray",null)); }

/* ======================================================================
   HERO — live sector simulation (canvas)
   ====================================================================== */
(function hero(){
  const cv=$("#heroCanvas"), ctx=cv.getContext("2d");
  let W,H,dpr, tasks=[], parts=[], firms=7, cols=5, rows=12, t0=performance.now();
  function layout(){
    dpr=Math.min(2,devicePixelRatio||1); W=cv.clientWidth; H=cv.clientHeight; cv.width=W*dpr; cv.height=H*dpr; ctx.setTransform(dpr,0,0,dpr,0,0);
    const mobile=W<980; const sb=document.getElementById("simBox").getBoundingClientRect(), hb=cv.getBoundingClientRect();
    const x0=sb.left-hb.left, x1=sb.right-hb.left, y0=sb.top-hb.top+26, y1=y0+(sb.height-26)*0.62;
    const fw=(x1-x0)/firms, cell=Math.min((fw-14)/cols,(y1-y0)/rows);
    tasks=[]; let order=[];
    for(let f=0;f<firms;f++){ for(let r=0;r<rows;r++) for(let c=0;c<cols;c++){
      const x=x0+f*fw+7+c*cell+cell/2, y=y0+r*cell+cell/2; tasks.push({f,x,y,cell,ai:0,rank:Math.random()});
    }}
    // automation order: random rank within each firm (all firms automate symmetrically)
    tasks.forEach(t=>t.thr=t.rank);
    hero.geo={x0,x1,y0,y1,fw,cell,mY:Math.min(sb.bottom-hb.top-14,y0+rows*cell+120),mobile};
  }
  const hlA=$("#hlA"),hlD=$("#hlD"),hlM=$("#hlM");
  function alphaAt(t){ // 16s cycle: ramp to αᴺᴱ (0.65), hold, reset
    const T=16000, p=(t%T)/T;
    if(p<0.08) return 0; if(p<0.62) return B.s>0?0.65*d3.easeCubicInOut((p-0.08)/0.54):0; if(p<0.9) return 0.65; return 0.65*(1-(p-0.9)/0.1);
  }
  function spawn(x,y,tx,ty,col,life,vy=0){parts.push({x,y,tx,ty,col,life,age:0,vy});}
  let last=performance.now(), acc=0;
  function frameDraw(now){
    const dt=Math.min(50,now-last); last=now; const g=hero.geo;
    ctx.clearRect(0,0,W,H);
    // faint dot field
    ctx.fillStyle="rgba(255,255,255,0.035)";
    for(let x=12;x<W;x+=28) for(let y=12;y<H;y+=28) ctx.fillRect(x,y,1,1);
    const a=reduce?0.65:alphaAt(now-t0);
    // firm frames
    ctx.strokeStyle="rgba(255,255,255,0.07)"; ctx.lineWidth=1;
    for(let f=0;f<firms;f++){const x=g.x0+f*g.fw+3; ctx.strokeRect(x,g.y0-8,g.fw-6,(g.y1-g.y0)+16);
      ctx.fillStyle="rgba(138,143,152,.7)"; ctx.font="10px JetBrains Mono, monospace"; ctx.fillText("FIRM "+(f+1),x+4,g.y0-14);}
    // tasks
    let human=0;
    for(const t of tasks){
      const want=t.thr<a?1:0;
      if(want&&!t.ai){t.ai=1; // burst of lost spending
        for(let i=0;i<3;i++) spawn(t.x,t.y,t.x+(Math.random()-.5)*40,t.y+60+Math.random()*60,C.trap,1100+Math.random()*600,0);}
      if(!want&&t.ai) t.ai=0;
      const s=t.cell*0.62;
      if(t.ai){ctx.fillStyle=C.acc; ctx.shadowColor=C.acc; ctx.shadowBlur=8; ctx.fillRect(t.x-s/2,t.y-s/2,s,s); ctx.shadowBlur=0;}
      else{human++; ctx.fillStyle="rgba(205,210,219,.85)"; ctx.beginPath(); ctx.arc(t.x,t.y,s*0.36,0,Math.PI*2); ctx.fill();}
    }
    // market bar (sector demand)
    const D=(B.A+B.lam*B.w*B.L*B.N - B.l*B.L*B.N*a)/(B.A+B.lam*B.w*B.L*B.N);
    const mx0=g.x0, mw=(g.x1-g.x0);
    ctx.fillStyle="rgba(255,255,255,.05)"; ctx.fillRect(mx0,g.mY,mw,8);
    const grad=ctx.createLinearGradient(mx0,0,mx0+mw,0); grad.addColorStop(0,C.coop); grad.addColorStop(1,C.acc);
    ctx.fillStyle=grad; ctx.fillRect(mx0,g.mY,mw*D,8);
    ctx.fillStyle="rgba(138,143,152,.85)"; ctx.font="10px JetBrains Mono, monospace";
    ctx.fillText("SECTOR DEMAND  D = A + λwLN − ℓLNᾱ",mx0,g.mY-8);
    // wage-spending particles: human tasks -> market -> all firms (revenue split 1/N)
    acc+=dt*human/336*0.9;
    while(acc>1&&!reduce){acc-=1;
      const hs=tasks.filter(t=>!t.ai); if(!hs.length) break; const t=hs[(Math.random()*hs.length)|0];
      const tx=mx0+Math.random()*mw*D; spawn(t.x,t.y,tx,g.mY+4,"rgba(205,210,219,.9)",900+Math.random()*400);
      const f=(Math.random()*firms)|0; const tgt=tasks[f*cols*rows+((Math.random()*cols*rows)|0)];
      parts.push({x:tx,y:g.mY+4,tx:tgt.x,ty:tgt.y,col:C.coop,life:1100,age:-900,vy:0});
    }
    // particles
    for(let i=parts.length-1;i>=0;i--){const p=parts[i]; p.age+=dt; if(p.age<0) continue; const k=p.age/p.life;
      if(k>=1){parts.splice(i,1);continue;}
      const e=d3.easeCubicInOut(k); const x=p.x+(p.tx-p.x)*e, y=p.y+(p.ty-p.y)*e;
      ctx.globalAlpha=p.col===C.trap?(1-k):Math.sin(Math.PI*k)*0.9; ctx.fillStyle=p.col; ctx.beginPath(); ctx.arc(x,y,p.col===C.trap?2.2:1.5,0,Math.PI*2); ctx.fill(); ctx.globalAlpha=1;}
    if(parts.length>900) parts.splice(0,parts.length-900);
    hlA.textContent=pct(a); hlD.textContent=pct(D); hlM.style.width=(D*100)+"%";
    if(!reduce) requestAnimationFrame(frameDraw);
  }
  layout(); addEventListener("resize",layout); requestAnimationFrame(frameDraw);
})();

/* ======================================================================
   01 — Demand-leak loop diagram (animated particles along paths)
   ====================================================================== */
(function loop(){
  const svg=d3.select("#loopSvg");
  const nodes={A:{x:320,y:58,t:"Firm i automates",s:"replaces a task with AI"},B:{x:548,y:175,t:"Workers displaced",s:"earn (1−η)w less"},
    C:{x:448,y:345,t:"Spending vanishes",s:"ℓ = λ(1−η)w per task"},D:{x:192,y:345,t:"Sector demand D falls",s:"split 1/N per firm"},
    E:{x:92,y:175,t:"Rivals' revenue",s:"lose ℓ(1−1/N)"}};
  const defs=svg.append("defs");
  defs.append("marker").attr("id","ah").attr("viewBox","0 0 10 10").attr("refX",8).attr("refY",5).attr("markerWidth",6).attr("markerHeight",6).attr("orient","auto-start-reverse").append("path").attr("d","M0,0L10,5L0,10z").attr("fill",C.hair2);
  const glow=defs.append("filter").attr("id","glow"); glow.append("feGaussianBlur").attr("stdDeviation",3).attr("result","b"); const fm=glow.append("feMerge"); fm.append("feMergeNode").attr("in","b"); fm.append("feMergeNode").attr("in","SourceGraphic");
  const edges=[
    {id:"AB",d:"M390,70 Q520,90 540,145",cls:"hot",col:C.trap,n:3},
    {id:"BC",d:"M560,205 Q580,300 510,335",cls:"hot",col:C.trap,n:3},
    {id:"CD",d:"M385,345 L262,345",cls:"hot",col:C.trap,n:3},
    {id:"DE",d:"M150,325 Q80,280 88,205",cls:"hot",col:C.trap,n:4,w:3},
    {id:"DA",d:"M220,318 Q250,180 290,90",cls:"hot",col:C.trap,n:1,w:1},
    {id:"AA",d:"M265,40 C200,-10 200,110 255,80",cls:"cool",col:C.acc,n:2}];
  const eg=svg.append("g");
  edges.forEach(e=>{e.p=eg.append("path").attr("d",e.d).attr("class","flow "+e.cls).attr("stroke-width",e.w||1.6).attr("marker-end","url(#ah)");});
  // labels on edges
  svg.append("text").attr("x",196).attr("y",28).attr("fill",C.acc).style("fill",C.acc).text("+s saving, kept 100%");
  svg.append("text").attr("x",262).attr("y",215).style("fill",C.trap).text("−ℓ/N");
  svg.append("text").attr("x",18).attr("y",265).style("fill",C.trap).text("−ℓ(1−1/N)");
  const ng=svg.append("g").selectAll("g").data(Object.entries(nodes)).join("g").attr("transform",([,n])=>`translate(${n.x},${n.y})`).style("cursor","pointer");
  ng.append("rect").attr("class","loop-node").attr("x",-78).attr("y",-24).attr("width",156).attr("height",48).attr("rx",10);
  ng.append("rect").attr("class","pulse").attr("x",-78).attr("y",-24).attr("width",156).attr("height",48).attr("rx",10).attr("fill","none").attr("stroke",([k])=>k==="A"?C.acc:k==="E"?C.trap:"none").style("animation-delay",([k])=>k==="E"?"1.2s":"0s");
  ng.append("text").attr("class","loop-label").attr("text-anchor","middle").attr("y",-3).text(([,n])=>n.t);
  ng.append("text").attr("class","loop-sub").attr("text-anchor","middle").attr("y",13).text(([,n])=>n.s);
  const info={A:"Firm i chooses α_i. It captures the full cost saving s = w − c per task.",B:"Each automated task displaces one worker. A share η of the wage is recovered (re-employment, transfers).",C:"Workers spend share λ of income in the sector, so each lost task removes ℓ = λ(1−η)w of spending.",D:"Under a uniform market-clearing price, every firm earns D/N. The loss is shared evenly.",E:"Firm i only bears ℓ/N. The remaining ℓ(1 − 1/N) lands on rivals — the uninternalized demand externality."};
  ng.on("mousemove",(ev,[k])=>showTip(info[k],ev)).on("mouseleave",hideTip);
  // moving dots
  const dg=svg.append("g");
  const dots=[]; edges.forEach(e=>{for(let i=0;i<e.n;i++) dots.push({e,off:i/e.n,el:dg.append("circle").attr("r",e.id==="DE"?4:3).attr("fill",e.col).attr("filter","url(#glow)")});});
  if(!reduce) d3.timer(t=>{dots.forEach(d=>{const L=d.e.p.node().getTotalLength();const k=((t/2600)+d.off)%1;const pt=d.e.p.node().getPointAtLength(k*L);d.el.attr("cx",pt.x).attr("cy",pt.y).attr("opacity",Math.sin(Math.PI*k));});});
})();

/* ======================================================================
   02 — The 1/N split (animated pulses)
   ====================================================================== */
(function split(){
  const svg=d3.select("#splitSvg"); const W=700;
  const sN=$("#spN"), sS=$("#spS"), sL=$("#spL");
  const gStatic=svg.append("g"), gBars=svg.append("g"), gPulse=svg.append("g");
  let st={};
  function draw(){
    const N=+sN.value, s=+sS.value, l=+sL.value; st={N,s,l};
    $("#spNv").textContent=N; $("#spSv").textContent=f2(s); $("#spLv").textContent=f2(l);
    $("#spFeel").textContent=f3(l/N); $("#spGain").textContent=f2(s); $("#spTot").textContent=f2(l);
    const v=$("#spVerdict"); const go=s>l/N; v.textContent=go?"automate":"hold back"; v.style.color=go?C.trap:C.coop;
    gStatic.selectAll("*").remove(); gBars.selectAll("*").remove();
    // top node + pool
    const top=gStatic.append("g").attr("transform","translate(350,34)");
    top.append("rect").attr("x",-110).attr("y",-20).attr("width",220).attr("height",40).attr("rx",10).attr("fill",C.s2).attr("stroke",C.acc);
    top.append("text").attr("text-anchor","middle").attr("y",5).style("fill",C.ink).style("font-family","Inter").style("font-size","13px").text("Firm 1 automates one task");
    const pool=gStatic.append("g").attr("transform","translate(350,128)");
    pool.append("rect").attr("x",-80).attr("y",-17).attr("width",160).attr("height",34).attr("rx",17).attr("fill","rgba(255,90,78,.12)").attr("stroke",C.trap);
    pool.append("text").attr("text-anchor","middle").attr("y",5).style("fill",C.trap).text(`lost spending  ℓ = ${f2(l)}`);
    // firm boxes
    const bw=Math.min(56,(W-60)/N-6), gap=((W-40)-N*bw)/(N-1||1);
    st.fx=i=>20+i*(bw+gap)+bw/2; st.bw=bw;
    for(let i=0;i<N;i++){
      const x=st.fx(i);
      gStatic.append("rect").attr("x",x-bw/2).attr("y",206).attr("width",bw).attr("height",30).attr("rx",6).attr("fill",i===0?"rgba(124,132,255,.18)":C.s2).attr("stroke",i===0?C.acc:C.hair2);
      gStatic.append("text").attr("x",x).attr("y",225).attr("text-anchor","middle").style("fill",i===0?C.ink:C.subtle).style("font-size",N>12?"8px":"10px").text(N>14?(i+1):"F"+(i+1));
      gStatic.append("path").attr("d",`M350,145 C350,180 ${x},175 ${x},204`).attr("fill","none").attr("stroke",C.hair).attr("stroke-dasharray","2 3");
    }
    gStatic.append("path").attr("d",`M240,34 C120,34 ${st.fx(0)},120 ${st.fx(0)},204`).attr("fill","none").attr("stroke",C.acc).attr("stroke-opacity",.5).attr("stroke-dasharray","4 4");
    gStatic.append("path").attr("d","M350,54 L350,110").attr("stroke",C.trap).attr("stroke-opacity",.5).attr("stroke-dasharray","4 4");
    // net bars
    const mx=Math.max(s,l/N)*1.15; const y=d3.scaleLinear().domain([-mx,mx]).range([60,-60]); const base=290;
    gBars.append("line").attr("x1",10).attr("x2",W-10).attr("y1",base).attr("y2",base).attr("stroke",C.hair2);
    for(let i=0;i<N;i++){
      const x=st.fx(i), net=(i===0?s:0)-l/N;
      const r=gBars.append("rect").attr("x",x-bw/2+4).attr("width",bw-8).attr("y",base).attr("height",0).attr("rx",2).attr("fill",net>=0?C.acc:C.trap);
      r.transition().duration(700).delay(i*25).attr("y",net>=0?base+y(net):base).attr("height",Math.abs(y(net)-y(0)));
      gBars.append("text").attr("x",x).attr("y",net>=0?base+y(net)-5:base+Math.abs(y(net)-y(0))+12).attr("text-anchor","middle").style("font-size","9px").style("fill",net>=0?C.acc:C.trap).text((net>=0?"+":"")+f2(net));
    }
    gBars.append("text").attr("x",W-10).attr("y",base-6).attr("text-anchor","end").text("net per-task profit change");
  }
  function pulse(){
    if(!st.N) return;
    const saving=gPulse.append("circle").attr("r",6).attr("fill",C.acc).attr("cx",240).attr("cy",34);
    saving.transition().duration(1100).ease(d3.easeCubicInOut).attrTween("cx",()=>t=>240+(st.fx(0)-240)*t).attrTween("cy",()=>t=>34+170*t*t).remove();
    const loss=gPulse.append("circle").attr("r",8).attr("fill",C.trap).attr("cx",350).attr("cy",54);
    loss.transition().duration(500).attr("cy",128).transition().duration(200).attr("r",11).attr("opacity",.6).remove();
    for(let i=0;i<st.N;i++){
      gPulse.append("circle").attr("r",Math.max(2,6/Math.sqrt(st.N))).attr("fill",C.trap).attr("cx",350).attr("cy",145).attr("opacity",0)
        .transition().delay(650).duration(10).attr("opacity",1)
        .transition().duration(900).ease(d3.easeCubicInOut).attr("cx",st.fx(i)).attr("cy",212).transition().duration(250).attr("opacity",0).remove();
    }
  }
  [sN,sS,sL].forEach(el=>el.addEventListener("input",draw));
  draw();
  whenVisible($("#splitSvg"),()=>{ if(!reduce) setInterval(()=>{ if(document.visibilityState==="visible") pulse(); },1800); pulse(); });
})();

/* ======================================================================
   03 — Equilibrium explorer
   ====================================================================== */
(function explorer(){
  const ids=["cw","lam","eta","kk","nn"]; const el=Object.fromEntries(ids.map(i=>[i,$("#"+i)]));
  const svg=d3.select("#eqChart"), W=760,H=360,m={l:48,r:20,t:24,b:44};
  const {g,iw,ih}=frame(svg,W,H,m);
  const x=d3.scaleLinear().domain([1,40]).range([0,iw]), y=d3.scaleLinear().domain([0,1]).range([ih,0]);
  axes(g,x,y,iw,ih,{xl:"number of firms N",yl:"automation rate α",xt:8,yf:d3.format(".0%")});
  const area=g.append("path").attr("fill","rgba(255,90,78,.16)");
  const coL=g.append("path").attr("fill","none").attr("stroke",C.coop).attr("stroke-width",2.2);
  const neL=g.append("path").attr("fill","none").attr("stroke",C.trap).attr("stroke-width",2.6);
  const nsL=g.append("line").attr("y1",0).attr("y2",ih).attr("stroke",C.amber).attr("stroke-dasharray","5 4");
  const nsT=g.append("text").style("fill",C.amber).attr("y",12);
  const nL=g.append("line").attr("y1",0).attr("y2",ih).attr("stroke",C.acc).attr("stroke-opacity",.6);
  const dNE=g.append("circle").attr("r",6).attr("fill",C.trap).attr("stroke",C.canvas).attr("stroke-width",2);
  const dCO=g.append("circle").attr("r",6).attr("fill",C.coop).attr("stroke",C.canvas).attr("stroke-width",2);
  const wT=g.append("text").style("fill",C.ink).style("font-size","11px");
  const Ns=d3.range(1,40.01,0.1);
  const hover=g.append("rect").attr("width",iw).attr("height",ih).attr("fill","transparent");
  let P={};
  hover.on("mousemove",ev=>{const [mx]=d3.pointer(ev);const N=x.invert(mx);const r=rates(P.s,P.l,P.k,N);showTip(`N = ${f2(N)}<br><span style="color:${C.trap}">α<sup>NE</sup> ${pct1(r.ne)}</span> · <span style="color:${C.coop}">α<sup>CO</sup> ${pct1(r.co)}</span><br>wedge ${f3(r.wedge)}`,ev);}).on("mouseleave",hideTip);
  function update(anim=true){
    const cw=+el.cw.value, lam=+el.lam.value, eta=+el.eta.value, k=+el.kk.value, N=+el.nn.value;
    $("#vCW").textContent=f2(cw);$("#vLam").textContent=f2(lam);$("#vEta").textContent=f2(eta);$("#vK").textContent=f2(k);$("#vN").textContent=N;
    const s=1-cw, l=lam*(1-eta); P={s,l,k};
    const r=rates(s,l,k,N), Nstar=s>0?l/s:Infinity, tau=l*(1-1/N);
    const data=Ns.map(n=>({n,...rates(s,l,k,n)}));
    const T=anim&&!reduce?svg.transition().duration(450):svg;
    neL.datum(data).transition(T).attr("d",d3.line().x(d=>x(d.n)).y(d=>y(d.ne)));
    coL.datum(data).transition(T).attr("d",d3.line().x(d=>x(d.n)).y(d=>y(d.co)));
    area.datum(data).transition(T).attr("d",d3.area().x(d=>x(d.n)).y0(d=>y(Math.min(d.co,d.ne))).y1(d=>y(d.ne)));
    const nsx=x(clamp(Nstar,1,40)); nsL.transition(T).attr("x1",nsx).attr("x2",nsx).attr("opacity",Nstar<=40?1:.25);
    nsT.transition(T).attr("x",nsx+6).text(Nstar>40?"N* > 40":`N* = ${f2(Nstar)}`);
    nL.transition(T).attr("x1",x(N)).attr("x2",x(N));
    dNE.transition(T).attr("cx",x(N)).attr("cy",y(r.ne)); dCO.transition(T).attr("cx",x(N)).attr("cy",y(r.co));
    wT.transition(T).attr("x",x(N)+10).attr("y",y((r.ne+r.co)/2)+4).text(r.wedge>0.005?`wedge ${f2(r.wedge)}`:"");
    tweenText("#kNE",r.ne,pct); tweenText("#kCO",r.co,pct); tweenText("#kW",r.wedge,f2);
    $("#kNs").textContent=isFinite(Nstar)?f2(Nstar):"∞";
    $("#bNE").style.width=(r.ne*100)+"%";$("#bCO").style.width=(r.co*100)+"%";$("#bW").style.width=(clamp(r.wedge/0.6)*100)+"%";$("#bNs").style.width=(clamp(Nstar/10)*100)+"%";
    $("#kWn").textContent=r.co>0?`αᴺᴱ is ${f2(r.ne/r.co)}× αᶜᴼ`:(r.ne>0?"cooperative rate is zero":"no over-automation");
    $("#kNsn").textContent=N>Nstar?`N = ${N} > N* → race is on`:`N = ${N} ≤ N* → no firm automates`;
    tweenText("#kTau",tau,f3);
    const Wne=1-(1-eta)*r.ne, Wco=1-(1-eta)*r.co; tweenText("#kWI",Wco>0?Wne/Wco:1,pct);
    tweenText("#kDWL",(k/2)*r.wedge*r.wedge,f3);
    let story;
    if(N<=Nstar) story=`<p><b>Below the threshold.</b> With ${N} firm${N>1?"s":""}, each firm's slice of the demand loss (ℓ/N = ${f3(l/N)}) exceeds the saving s = ${f2(s)}. Nobody automates — concentration is doing the internalizing.</p>`;
    else if(r.wedge<=0.001&&r.ne>=1) story=`<p><b>Both rates pinned at full automation</b> (s ≥ k + ℓ). The wedge reads zero, but the paper warns this is not benign: the externality is still in firms' incentives, it simply can't be detected by this comparison. This is the doorway to the post-labor limit (chapter 10).</p>`;
    else if(N===1) story=`<p><b>Monopoly.</b> A single firm bears the whole demand loss and automates exactly the cooperative amount.</p>`;
    else story=`<p><b>The trap is active.</b> Firms automate <b class="tc">${pct(r.ne)}</b> of tasks while joint profit peaks at <b class="cc">${pct(r.co)}</b>. A per-task tax of <b class="am">τ* = ${f3(tau)}</b> would align them. Worker income at Nash is ${pct(Wco>0?Wne/Wco:1)} of its cooperative level.</p>`;
    $("#eqStory").innerHTML=story;
  }
  ids.forEach(i=>el[i].addEventListener("input",()=>{document.querySelectorAll("#presets button").forEach(b=>b.classList.remove("on"));update(false);}));
  const presets={base:[.30,.5,.30,1,7],cheap:[.05,.5,.30,1,7],retrain:[.30,.5,.85,1,7],mono:[.30,.5,.30,1,1]};
  document.querySelectorAll("#presets button").forEach(b=>b.addEventListener("click",()=>{document.querySelectorAll("#presets button").forEach(x=>x.classList.remove("on"));b.classList.add("on");const p=presets[b.dataset.p];["cw","lam","eta","kk","nn"].forEach((k,i)=>el[k].value=p[i]);update();}));
  let playing=null; const btn=$("#eqPlay");
  btn.addEventListener("click",()=>{ if(playing){clearInterval(playing);playing=null;btn.textContent="▶ animate N";return;}
    btn.textContent="❚❚ pause"; el.nn.value=1; playing=setInterval(()=>{let n=+el.nn.value+1; if(n>40){n=1;} el.nn.value=n; update(false);},220);});
  update(false);
  whenVisible($("#eqChart"),()=>{drawIn(neL,1600);drawIn(coL,1200);});
})();

/* ======================================================================
   04 — Heatmaps (Figure 1)
   ====================================================================== */
(function heat(){
  const color=d3.scaleSequential(d3.interpolateRgbBasis(["#0d0e10","#1d2050","#4a52c4","#9a7bff","#ff7a6b","#ff5a4e"])).domain([0,0.5]).clamp(true);
  const lg=d3.select("#hmLegend"); const gd=lg.append("defs").append("linearGradient").attr("id","hmg");
  d3.range(0,1.01,.1).forEach(t=>gd.append("stop").attr("offset",t).attr("stop-color",color(t*0.5)));
  lg.append("rect").attr("width",260).attr("height",14).attr("rx",3).attr("fill","url(#hmg)");
  const cfgs=[
    {id:"#hmA",yl:"cost saving s",f:(N,yv,k)=>rates(yv,0.5,k,N),ns:yv=>0.5/yv},
    {id:"#hmB",yl:"demand loss ℓ",f:(N,yv,k)=>rates(0.4,yv,k,N),ns:yv=>yv/0.4},
    {id:"#hmC",yl:"income replacement η",f:(N,yv,k)=>rates(0.4,1-yv,k,N),ns:yv=>(1-yv)/0.4}];
  const W=360,H=330,m={l:44,r:12,t:26,b:42}, nx=54, ny=44;
  const panels=cfgs.map(cfg=>{
    const svg=d3.select(cfg.id); const {g,iw,ih}=frame(svg,W,H,m);
    const x=d3.scaleLinear().domain([1,7]).range([0,iw]), y=d3.scaleLinear().domain([0,1]).range([ih,0]);
    const cw=iw/nx, ch=ih/ny; const cells=[];
    for(let i=0;i<nx;i++)for(let j=0;j<ny;j++) cells.push({N:1+(i+.5)*6/nx,yv:(j+.5)/ny,i,j});
    const rs=g.append("g").selectAll("rect").data(cells).join("rect").attr("x",d=>d.i*cw).attr("y",d=>ih-(d.j+1)*ch).attr("width",cw+.6).attr("height",ch+.6).attr("fill",C.s1);
    axes(g,x,y,iw,ih,{xl:"number of firms N",yl:cfg.yl,xt:6,yt:5});
    const nsPath=g.append("path").attr("fill","none").attr("stroke",C.amber).attr("stroke-width",1.8).attr("stroke-dasharray","5 4");
    const ys=d3.range(0.005,1,0.005).map(v=>({v,N:cfg.ns(v)})).filter(d=>d.N>=1&&d.N<=7);
    nsPath.attr("d",d3.line().x(d=>x(d.N)).y(d=>y(d.v))(ys));
    g.append("text").attr("x",x(ys.length?ys[Math.floor(ys.length*.15)].N:1)+6).attr("y",y(ys.length?ys[Math.floor(ys.length*.15)].v:.5)).style("fill",C.amber).text("N = N*");
    rs.on("mousemove",(ev,d)=>{const r=cfg.f(d.N,d.yv,k);showTip(`N ${f2(d.N)} · ${cfg.yl} ${f2(d.yv)}<br>α<sup>NE</sup> ${f2(r.ne)} · α<sup>CO</sup> ${f2(r.co)}<br><b>wedge ${f3(r.wedge)}</b>`,ev);}).on("mouseleave",hideTip);
    return {cfg,rs};
  });
  let k=1;
  function paint(stagger){
    panels.forEach(p=>{const sel=stagger&&!reduce?p.rs.transition().duration(600).delay(d=>d.i*14+d.j*4):p.rs; sel.attr("fill",d=>color(Math.max(0,p.cfg.f(d.N,d.yv,k).wedge)));});
    $("#hmK").textContent="k = "+f2(k);
  }
  whenVisible($("#hmA"),()=>paint(true));
  let timer=null; const btn=$("#hmPlay");
  btn.addEventListener("click",()=>{ if(timer){timer.stop();timer=null;btn.textContent="▶ sweep k";return;}
    btn.textContent="❚❚ pause"; timer=d3.timer(t=>{k=0.35+1.15*(0.5-0.5*Math.cos(t/2200));paint(false);});});
})();

/* ======================================================================
   05 — Prisoner's dilemma
   ====================================================================== */
(function pd(){
  const sS=$("#pdS"),sL=$("#pdL"),sN=$("#pdN");
  const svg=d3.select("#pdArrows"); const W=640;
  const x=d3.scaleLinear().domain([0,1]).range([150,W-20]);
  svg.append("text").attr("x",0).attr("y",30).text("private gain of automating");
  svg.append("text").attr("x",0).attr("y",62).text("own share of loss  ℓ/N");
  svg.append("text").attr("x",0).attr("y",94).text("total loss caused  ℓ");
  const bS=svg.append("rect").attr("x",150).attr("y",18).attr("height",16).attr("rx",3).attr("fill",C.acc);
  const bO=svg.append("rect").attr("x",150).attr("y",50).attr("height",16).attr("rx",3).attr("fill",C.trap);
  const bT=svg.append("rect").attr("x",150).attr("y",82).attr("height",16).attr("rx",3).attr("fill","none").attr("stroke",C.trap).attr("stroke-dasharray","4 3");
  const tS=svg.append("text").style("fill",C.ink),tO=svg.append("text").style("fill",C.ink),tT=svg.append("text").style("fill",C.ink);
  const fmtP=v=>(v>=0?"+":"−")+f2(Math.abs(v));
  function upd(){
    const s=+sS.value,l=+sL.value,N=+sN.value;
    $("#pdSv").textContent=f2(s);$("#pdLv").textContent=f2(l);$("#pdNv").textContent=N;
    const p={c00:0,c01:-l*(N-1)/N,c10:s-l/N,c11:s-l};
    Object.entries(p).forEach(([id,v])=>{const c=$("#"+id); const el=c.querySelector(".pay"); tweenText(el,v,fmtP); el.style.color=v>0.0001?C.coop:v<-0.0001?C.trap:C.ink; c.classList.remove("nash","best"); const b=c.querySelector(".badge"); if(b) b.remove();});
    const dominant=s-l/N>0, dilemma=dominant&&s<l;
    const nashId=dominant?"c11":"c00"; $("#"+nashId).classList.add("nash"); $("#"+nashId).insertAdjacentHTML("beforeend",`<span class="badge pill n arrowflash">NASH</span>`);
    if(dilemma){$("#c00").classList.add("best");$("#c00").insertAdjacentHTML("beforeend",`<span class="badge pill y">BEST FOR ALL</span>`);}
    const T=reduce?svg:svg.transition().duration(450);
    bS.transition(T).attr("width",x(s)-150); bO.transition(T).attr("width",Math.max(1,x(l/N)-150)); bT.transition(T).attr("width",x(l)-150);
    tS.transition(T).attr("x",x(s)+6).attr("y",31).text("s = "+f2(s)); tO.transition(T).attr("x",x(l/N)+6).attr("y",63).text("ℓ/N = "+f3(l/N)); tT.transition(T).attr("x",x(l)+6).attr("y",95).text("ℓ = "+f2(l));
    let st;
    if(!dominant) st=`<p><b>No trap:</b> s ≤ ℓ/N, so holding back is dominant. Too few firms (N ≤ N* = ${f2(l/s)}) — each feels enough of its own damage.</p>`;
    else if(dilemma) st=`<p><b>Prisoner's Dilemma.</b> Automating adds <b>${f3(s-l/N)}</b> whatever rivals do, so everyone automates and lands on <b class="tc">${fmtP(s-l)}</b> — worse than mutual restraint (0). Owners as a group lose <b>N·L·(ℓ − s)</b>.</p>`;
    else st=`<p><b>Automation is dominant and collectively profitable</b> (s ≥ ℓ). Here the frictionless cooperative optimum is also full automation — no dilemma. Make ℓ larger than s to see the trap.</p>`;
    $("#pdStory").innerHTML=st;
    tweenText("#pdDWL",dilemma?N*(l-s):0,f2);
  }
  [sS,sL,sN].forEach(e=>e.addEventListener("input",upd)); upd();
})();

/* ======================================================================
   06 — Welfare (Figure 2)
   ====================================================================== */
(function welfare(){
  const {s,l,k,N,L,A,lam,eta,w}=B;
  const P0=A/N+(lam-1)*w*L;
  const K=a=>N*(P0+L*(s*a-l*a-(k/2)*a*a));
  const Wf=a=>w*L*N*(1-(1-eta)*a);
  const r=rates(s,l,k,N); const aNE=r.ne,aCO=r.co, Kc=K(aCO), Wc=Wf(aCO);
  const as=d3.range(0,1.0001,0.01);
  // (a)
  (function(){const svg=d3.select("#wA"),W=360,H=300,m={l:42,r:12,t:18,b:40};const {g,iw,ih}=frame(svg,W,H,m);
    const x=d3.scaleLinear().domain([0,1]).range([0,iw]),y=d3.scaleLinear().domain([0.4,1.25]).range([ih,0]);
    axes(g,x,y,iw,ih,{xl:"common automation rate ᾱ",yl:"fraction of cooperative payoff",xf:d3.format(".0%")});
    [[aCO,C.coop,"αᶜᴼ"],[aNE,C.trap,"αᴺᴱ"]].forEach(([a,c,t])=>{g.append("line").attr("x1",x(a)).attr("x2",x(a)).attr("y1",0).attr("y2",ih).attr("stroke",c).attr("stroke-dasharray","4 4");g.append("text").attr("x",x(a)+4).attr("y",12).style("fill",c).text(t);});
    g.append("line").attr("x1",0).attr("x2",iw).attr("y1",y(1)).attr("y2",y(1)).attr("stroke",C.hair2);
    const pK=g.append("path").datum(as).attr("fill","none").attr("stroke",C.acc).attr("stroke-width",2.4).attr("d",d3.line().x(a=>x(a)).y(a=>y(K(a)/Kc)));
    const pW=g.append("path").datum(as).attr("fill","none").attr("stroke",C.amber).attr("stroke-width",2.4).attr("d",d3.line().x(a=>x(a)).y(a=>y(Wf(a)/Wc)));
    [[K(aNE)/Kc,C.acc],[Wf(aNE)/Wc,C.amber]].forEach(([v,c])=>g.append("circle").attr("cx",x(aNE)).attr("cy",y(v)).attr("r",5).attr("fill",c).attr("stroke",C.canvas).attr("stroke-width",2).attr("class","pulse"));
    whenVisible(document.querySelector("#wA"),()=>{drawIn(pK);drawIn(pW);});
  })();
  // (b)
  (function(){const svg=d3.select("#wB"),W=360,H=300,m={l:42,r:14,t:18,b:40};const {g,iw,ih}=frame(svg,W,H,m);
    const pts=as.map(a=>({a,k:K(a)/Kc,w:Wf(a)/Wc}));
    const x=d3.scaleLinear().domain([0.78,1.02]).range([0,iw]),y=d3.scaleLinear().domain([0.4,1.25]).range([ih,0]);
    axes(g,x,y,iw,ih,{xl:"normalized owner surplus",yl:"normalized worker income",xt:5});
    const path=g.append("path").datum(pts.filter(p=>p.k>=0.78)).attr("fill","none").attr("stroke",C.muted).attr("stroke-width",1.8).attr("d",d3.line().x(p=>x(p.k)).y(p=>y(p.w)));
    g.append("rect").attr("x",x(K(aNE)/Kc)).attr("y",y(1)).attr("width",x(1)-x(K(aNE)/Kc)).attr("height",y(Wf(aNE)/Wc)-y(1)).attr("fill","rgba(62,207,142,.08)").attr("stroke",C.coop).attr("stroke-dasharray","3 3").attr("stroke-opacity",.5);
    g.append("text").attr("x",x(K(aNE)/Kc)+6).attr("y",y(1)+16).style("fill",C.coop).text("both better off ↗");
    const mover=g.append("circle").attr("r",4).attr("fill",C.ink);
    [[aCO,C.coop,"CO (1,1)"],[aNE,C.trap,"NE"]].forEach(([a,c,t])=>{g.append("circle").attr("cx",x(K(a)/Kc)).attr("cy",y(Wf(a)/Wc)).attr("r",7).attr("fill",c).attr("stroke",C.canvas).attr("stroke-width",2);g.append("text").attr("x",x(K(a)/Kc)+10).attr("y",y(Wf(a)/Wc)+4).style("fill",c).text(t);});
    whenVisible(document.querySelector("#wB"),()=>{drawIn(path,1800); if(!reduce){const nd=path.node();d3.timer(t=>{const L=nd.getTotalLength();const p=nd.getPointAtLength(((t/5000)%1)*L);mover.attr("cx",p.x).attr("cy",p.y);});}});
  })();
  // (c)
  const sp=mu=>clamp((s-l)/k-mu*l/(lam*(1-mu)*k));
  (function(){const svg=d3.select("#wC"),W=360,H=300,m={l:42,r:12,t:18,b:40};const {g,iw,ih}=frame(svg,W,H,m);
    const x=d3.scaleLinear().domain([0,1]).range([0,iw]),y=d3.scaleLinear().domain([0,0.75]).range([ih,0]);
    axes(g,x,y,iw,ih,{xl:"worker weight μ",yl:"automation rate"});
    const mus=d3.range(0,0.995,0.005);
    g.append("line").attr("x1",0).attr("x2",iw).attr("y1",y(aNE)).attr("y2",y(aNE)).attr("stroke",C.trap).attr("stroke-width",2);
    g.append("text").attr("x",iw-4).attr("y",y(aNE)-6).attr("text-anchor","end").style("fill",C.trap).text("αᴺᴱ (fixed)");
    const area=g.append("path").datum(mus).attr("fill","rgba(255,90,78,.12)").attr("d",d3.area().x(u=>x(u)).y0(y(aNE)).y1(u=>y(sp(u))));
    const pc=g.append("path").datum(mus).attr("fill","none").attr("stroke",C.acc).attr("stroke-width",2.4).attr("d",d3.line().x(u=>x(u)).y(u=>y(sp(u))));
    g.append("text").attr("x",x(0.02)).attr("y",y(aCO)-8).style("fill",C.acc).text("αˢᴾ(μ)");
    const mbar=(s>l)?lam*(s-l)/(l+lam*(s-l)):0;
    g.append("line").attr("x1",x(mbar)).attr("x2",x(mbar)).attr("y1",y(0)).attr("y2",y(0.12)).attr("stroke",C.amber);
    g.append("text").attr("x",x(mbar)+4).attr("y",y(0.1)).style("fill",C.amber).text(`μ̄ = ${f2(mbar)}: ban`);
    const mk=g.append("line").attr("stroke",C.ink).attr("stroke-width",2); const dot=g.append("circle").attr("r",6).attr("fill",C.acc).attr("stroke",C.canvas).attr("stroke-width",2);
    const mu=$("#mu");
    function upd(){const u=+mu.value;$("#muV").textContent=f2(u);const a=sp(u);
      mk.attr("x1",x(u)).attr("x2",x(u)).attr("y1",y(a)).attr("y2",y(aNE)); dot.attr("cx",x(u)).attr("cy",y(a));
      tweenText("#wk3",a,f2); const S=(1-u)*N*L*k/2*Math.pow(aNE-a,2); tweenText("#wk4",S,f3);}
    mu.addEventListener("input",upd); upd(); whenVisible(document.querySelector("#wC"),()=>drawIn(pc));
  })();
  whenVisible($("#wk1"),()=>{tweenText("#wk1",K(aNE)/Kc,pct1);tweenText("#wk2",Wf(aNE)/Wc,pct1);});
})();

/* ======================================================================
   07 — Policy lab
   ====================================================================== */
(function policy(){
  const {s,l,k,N,lam,w}=B; const base=rates(s,l,k,N); const bw=base.wedge;
  const P={
    eta:{name:"Upskilling / retraining",lab:"Income replacement η",min:0,max:1.3,step:.01,val:.30,
      f:v=>{const ll=lam*(1-v)*w;return {ne:clamp((s-ll/N)/k),co:clamp((s-ll)/k),lbl:"αᴺᴱ with policy"};},
      d:"Raising η shrinks the demand loss ℓ = λ(1−η)w, narrowing the wedge and lowering τ*. It closes only at η = 1 — the edge where the loss vanishes. Push past 1 (reabsorption into better jobs) and the externality flips sign: firms under-automate.",
      eq:"\\alpha^{NE}-\\alpha^{CO}=\\frac{\\lambda(1-\\eta)w\\,(1-1/N)}{k}"},
    ubi:{name:"Universal Basic Income",lab:"Autonomous demand A",min:0,max:60,step:1,val:10,
      f:v=>({ne:base.ne,co:base.co,lbl:"αᴺᴱ with policy",extra:`Π₀ = A/N + (λ−1)wL = ${f2(v/N+(lam-1)*w)}`}),
      d:"UBI adds a constant to demand. It raises every firm's profit floor Π₀ but disappears from the first-order condition: payoff levels move, payoff differences don't. Complement, not substitute — and under free entry it can even widen the wedge.",
      eq:"\\frac{\\partial \\pi_i}{\\partial \\alpha_i}=L\\big(s-\\tfrac{\\ell}{N}-k\\alpha_i\\big)\\quad(\\text{no }A)"},
    tax:{name:"Capital income tax",lab:"Profit tax rate t",min:0,max:.9,step:.01,val:0,
      f:v=>({ne:base.ne,co:base.co,lbl:"αᴺᴱ with policy"}),
      d:"A proportional profit tax scales the whole objective by (1 − t), which cancels from the optimum. It is not a 'robot tax' — those hit the per-task margin. Pairing it with an unconditional transfer stacks two level instruments: the wedge survives.",
      eq:"\\arg\\max_{\\alpha_i}(1-t)\\,\\pi_i=\\arg\\max_{\\alpha_i}\\pi_i"},
    eq:{name:"Worker equity participation",lab:"Profit share to workers ε",min:0,max:1,step:.01,val:0,
      f:v=>{const Ne=N-lam*v*(N-1);return {ne:clamp((s-l/Ne)/k),co:base.co,lbl:"αᴺᴱ with policy",extra:`N_ε = ${f2(Ne)}`};},
      d:"When workers own equity, lost sales also cut their dividends, so each firm feels more of the loss — like facing fewer rivals, N_ε = N − λε(N−1). Closing the gap would need ε = 1/λ = 2: sharing more than all profit. And no firm adopts it voluntarily (λ/N < 1).",
      eq:"\\alpha^{NE}(\\epsilon)-\\alpha^{CO}=\\frac{\\ell(N-1)(1-\\lambda\\epsilon)}{k\\,N_\\epsilon}"},
    coal:{name:"Coasean bargaining (coalition)",lab:"Coalition size M",min:1,max:7,step:1,val:1,
      f:v=>({ne:clamp((s-v*l/N)/k),co:base.co,lbl:"members' rate α_M",extra:v<N?`${N-v} outsider${N-v>1?"s":""} still at αᴺᴱ = ${pct(base.ne)} and free-ride`:"grand coalition"}),
      d:"A coalition internalizes M/N of the loss; outsiders free-ride on its restraint. Only the grand coalition (M = N) works — and it can't hold: automation is dominant, α is unobservable and non-contractible, investments are sunk, and harm is spread thin across many rivals. (A merger to monopoly is barred by antitrust.)",
      eq:"\\alpha_M-\\alpha^{CO}=\\frac{\\ell(1-M/N)}{k}"},
    tau:{name:"Pigouvian automation tax",lab:"Per-task tax τ",min:0,max:.5,step:.005,val:0,
      f:v=>({ne:clamp((s-v-l/N)/k),co:base.co,lbl:"αᴺᴱ with policy",extra:`τ* = ℓ(1 − 1/N) = ${f3(l*(1-1/N))}`}),
      d:"Charge each automated task for the demand loss it imposes on rivals. At τ* = ℓ(1 − 1/N) the Nash rate equals the cooperative optimum; a lump-sum rebate restores cooperative profits exactly. Revenue can fund retraining (raising η), so the tax shrinks itself over time.",
      eq:"\\alpha^{NE}(\\tau)=\\frac{s-\\tau-\\ell/N}{k},\\qquad \\tau^*=\\ell\\Big(1-\\frac1N\\Big)"}
  };
  const svg=d3.select("#polChart"),W=760,H=300,m={l:170,r:30,t:20,b:40};const {g,iw,ih}=frame(svg,W,H,m);
  const x=d3.scaleLinear().domain([0,1]).range([0,iw]); const rows=["αᶜᴼ (efficient)","αᴺᴱ (no policy)","with policy"]; const y=d3.scaleBand().domain(rows).range([0,ih]).padding(.35);
  g.append("g").attr("class","grid-line").attr("transform",`translate(0,${ih})`).call(d3.axisBottom(x).ticks(5).tickSize(-ih).tickFormat(""));
  g.append("g").attr("class","axis").attr("transform",`translate(0,${ih})`).call(d3.axisBottom(x).ticks(5).tickFormat(d3.format(".0%")));
  const lbls=g.selectAll(".rl").data(rows).join("text").attr("x",-12).attr("y",d=>y(d)+y.bandwidth()/2+4).attr("text-anchor","end").style("font-size","11.5px").style("fill",C.muted).text(d=>d);
  const cols=[C.coop,C.subtle,C.trap];
  const bars=g.selectAll(".b").data(rows).join("rect").attr("x",0).attr("y",d=>y(d)).attr("height",y.bandwidth()).attr("rx",4).attr("fill",(d,i)=>cols[i]).attr("width",0);
  const vals=g.selectAll(".v").data(rows).join("text").attr("y",d=>y(d)+y.bandwidth()/2+4).style("fill",C.ink);
  const coLine=g.append("line").attr("y1",-6).attr("y2",ih).attr("stroke",C.coop).attr("stroke-dasharray","4 4");
  const extra=g.append("text").attr("x",iw).attr("y",-6).attr("text-anchor","end").style("fill",C.amber);
  let cur="eta"; const R=$("#polR");
  function render(){
    const p=P[cur]; const v=+R.value; $("#polV").textContent=p.step>=1?v:f2(v);
    const r=p.f(v); const arr=[r.co,base.ne,r.ne];
    lbls.text((d,i)=>i===2?r.lbl:d);
    bars.data(arr).transition().duration(reduce?0:500).attr("width",d=>Math.max(2,x(d)));
    vals.data(arr).transition().duration(reduce?0:500).attr("x",d=>x(d)+8).tween("t",function(d){const el=this,i=d3.interpolateNumber(+el.dataset.v||0,d);el.dataset.v=d;return t=>el.textContent=pct1(i(t));});
    coLine.transition().duration(reduce?0:500).attr("x1",x(r.co)).attr("x2",x(r.co));
    extra.text(r.extra||"");
    const nw=r.ne-r.co; let closed=bw>0?1-nw/bw:0; const el=$("#polClosed");
    if(nw< -0.0005){el.textContent="flipped"; el.style.color=C.amber; $("#polVerdict").innerHTML=`<span class="pill p">Under-automation: wedge ${f3(nw)}</span>`;}
    else{el.textContent=pct(clamp(closed)); el.style.color=closed>0.995?C.coop:closed>0.01?C.amber:C.trap;
      $("#polVerdict").innerHTML=closed>0.995?`<span class="pill y">Externality corrected</span>`:closed>0.01?`<span class="pill p">Partially narrowed</span>`:`<span class="pill n">Margin untouched</span>`;}
  }
  function select(key){cur=key;const p=P[key];
    document.querySelectorAll("#polTabs button").forEach(b=>b.classList.toggle("on",b.dataset.k===key));
    $("#polName").textContent=p.name; $("#polLab").firstChild.nodeValue=p.lab+" "; Object.assign(R,{min:p.min,max:p.max,step:p.step}); R.value=p.val;
    $("#polDesc").textContent=p.d;
    const eqEl=$("#polEq"); if(window.katex) katex.render(p.eq,eqEl,{displayMode:true,throwOnError:false}); else eqEl.textContent=p.eq;
    render();}
  document.querySelectorAll("#polTabs button").forEach(b=>b.addEventListener("click",()=>select(b.dataset.k)));
  R.addEventListener("input",render);
  addEventListener("load",()=>select(cur)); select("eta");
  whenVisible($("#polChart"),render);

  // tax loop diagram
  const t=d3.select("#taxLoop"); const cx=300,cy=185,R0=128;
  const nodes=["Automation tax τ*","Tax revenue","Retraining & wage insurance","Income replacement η ↑","Demand loss ℓ ↓","τ* = ℓ(1−1/N) shrinks"];
  const pos=nodes.map((n,i)=>{const a=-Math.PI/2+i*2*Math.PI/nodes.length;return {n,x:cx+Math.cos(a)*R0*1.55,y:cy+Math.sin(a)*R0};});
  const ring=t.append("ellipse").attr("cx",cx).attr("cy",cy).attr("rx",R0*1.55).attr("ry",R0).attr("fill","none").attr("stroke",C.coop).attr("stroke-opacity",.5).attr("stroke-dasharray","6 8").attr("class","flow cool").style("stroke",C.coop);
  t.append("text").attr("x",cx).attr("y",cy-6).attr("text-anchor","middle").style("font-family","Instrument Serif").style("font-size","30px").style("fill",C.ink).text("self-limiting");
  t.append("text").attr("x",cx).attr("y",cy+16).attr("text-anchor","middle").text("the correction shrinks as workers re-absorb");
  const dots=d3.range(5).map(i=>t.append("circle").attr("r",4).attr("fill",C.coop).attr("filter",null));
  const ng=t.selectAll("g.n").data(pos).join("g").attr("transform",d=>`translate(${d.x},${d.y})`);
  ng.append("rect").attr("x",-88).attr("y",-17).attr("width",176).attr("height",34).attr("rx",17).attr("fill",C.s2).attr("stroke",(d,i)=>i===0?C.amber:C.hair2);
  ng.append("text").attr("text-anchor","middle").attr("y",4).style("fill",C.ink).style("font-family","Inter").style("font-size","12px").text(d=>d.n);
  if(!reduce) d3.timer(e=>{dots.forEach((d,i)=>{const a=-Math.PI/2+((e/9000)+i/5)*2*Math.PI;d.attr("cx",cx+Math.cos(a)*R0*1.55).attr("cy",cy+Math.sin(a)*R0);});});
})();

/* ======================================================================
   08 — Extensions
   ====================================================================== */
(function ext(){
  const {s,l,k,N,L,A,lam,w}=B; const co=rates(s,l,k,N).co;
  const W=520,H=280,m={l:44,r:16,t:18,b:40};
  // 5.1 Red Queen — solve symmetric FOC: kα = s − ℓ/N + D(α)(φ−1)(N−1)/(N²[1+(φ−1)α]L)
  const Dα=a=>A+lam*w*L*N-l*L*N*a;
  function neOf(phi){const f=a=>k*a-(s-l/N+Dα(a)*(phi-1)*(N-1)/(N*N*(1+(phi-1)*a)*L));
    if(f(1)<=0) return 1; if(f(0)>=0) return 0; let lo=0,hi=1; for(let i=0;i<50;i++){const mid=(lo+hi)/2; f(mid)>0?hi=mid:lo=mid;} return (lo+hi)/2;}
  (function(){const svg=d3.select("#exRQ");const {g,iw,ih}=frame(svg,W,H,m);
    const x=d3.scaleLinear().domain([1,1.4]).range([0,iw]),y=d3.scaleLinear().domain([0,1]).range([ih,0]);
    axes(g,x,y,iw,ih,{xl:"AI output per task φ",yl:"automation rate",yf:d3.format(".0%")});
    const ph=d3.range(1,1.4001,.0025).map(p=>({p,ne:neOf(p)}));
    g.append("path").datum(ph).attr("fill","rgba(255,90,78,.15)").attr("d",d3.area().x(d=>x(d.p)).y0(y(co)).y1(d=>y(d.ne)));
    const pn=g.append("path").datum(ph).attr("fill","none").attr("stroke",C.trap).attr("stroke-width",2.4).attr("d",d3.line().x(d=>x(d.p)).y(d=>y(d.ne)));
    g.append("line").attr("x1",0).attr("x2",iw).attr("y1",y(co)).attr("y2",y(co)).attr("stroke",C.coop).attr("stroke-width",2.2);
    g.append("text").attr("x",iw).attr("y",y(co)+16).attr("text-anchor","end").style("fill",C.coop).text("αᶜᴼ and αˢᴾ unchanged");
    const dot=g.append("circle").attr("r",6).attr("fill",C.trap).attr("stroke",C.canvas).attr("stroke-width",2);
    const lab=g.append("text").style("fill",C.ink);
    const r=$("#phi"); function upd(){const p=+r.value;$("#phiV").textContent=f2(p);const a=neOf(p);dot.attr("cx",x(p)).attr("cy",y(a));lab.attr("x",Math.min(x(p)+10,iw-110)).attr("y",y(a)+(a>0.9?18:-10)).text(`wedge ${f2(a-co)}`);}
    r.addEventListener("input",upd);upd(); whenVisible(document.querySelector("#exRQ"),()=>drawIn(pn));
  })();
  // 5.2 Free entry (Prop 7) — A=10, L=1, s=0.15, ℓ=0.70 → N*≈4.67, Δ=0.55
  (function(){const svg=d3.select("#exFE");const {g,iw,ih}=frame(svg,W,H,m);
    const A2=10,s2=.15,l2=.70,D=l2-s2,Ns=l2/s2,mm=Math.floor(Ns);
    const Pi=n=>n<=Ns?A2/n:A2/n-D; const ns=d3.range(2,13);
    const x=d3.scaleBand().domain(ns).range([0,iw]).padding(.25),y=d3.scaleLinear().domain([0,5.2]).range([ih,0]);
    g.append("g").attr("class","grid-line").call(d3.axisLeft(y).ticks(5).tickSize(-iw).tickFormat(""));g.append("g").attr("class","axis").call(d3.axisLeft(y).ticks(5));g.append("text").attr("y",-8).text("per-firm profit Π*(N)");
    g.append("g").attr("class","axis").attr("transform",`translate(0,${ih})`).call(d3.axisBottom(x));
    g.append("text").attr("x",iw).attr("y",ih+32).attr("text-anchor","end").text("number of entrants N");
    const bars=g.selectAll("rect.b").data(ns).join("rect").attr("x",n=>x(n)).attr("width",x.bandwidth()).attr("rx",3).attr("y",ih).attr("height",0).attr("fill",n=>n<=Ns?C.acc:C.trap);
    whenVisible(document.querySelector("#exFE"),()=>bars.transition().duration(reduce?0:800).delay((n,i)=>i*60).attr("y",n=>y(Pi(n))).attr("height",n=>ih-y(Pi(n))));
    const nsx=x(mm)+x.bandwidth()+x.step()*x.paddingInner()/2;
    g.append("line").attr("x1",nsx).attr("x2",nsx).attr("y1",0).attr("y2",ih).attr("stroke",C.amber).attr("stroke-dasharray","4 4");
    g.append("text").attr("x",nsx+5).attr("y",12).style("fill",C.amber).text("N* ≈ "+f2(Ns)+" → full automation, profit drops Δ");
    const kl=g.append("line").attr("x1",0).attr("x2",iw).attr("stroke",C.ink).attr("stroke-width",1.5);
    const kt=g.append("text").style("fill",C.ink).attr("x",iw).attr("text-anchor","end");
    const mark=g.append("text").attr("text-anchor","middle").style("fill",C.ink).style("font-size","14px").text("▼");
    const r=$("#kap");
    function upd(){const kap=+r.value;$("#kapV").textContent=f2(kap);
      let NFE=1; for(let n=1;n<=40;n++) if(Pi(n)>=kap) NFE=n;
      kl.attr("y1",y(kap)).attr("y2",y(kap)); kt.attr("y",y(kap)-6).text("entry cost κ");
      bars.attr("stroke",n=>n===NFE?C.ink:"none").attr("stroke-width",2);
      if(NFE>=2) mark.attr("x",x(NFE)+x.bandwidth()/2).attr("y",Math.max(14,y(Pi(NFE))-8)).attr("opacity",1); else mark.attr("opacity",0);
      const lowCut=A2/(mm+1)-D, hiCut=A2/mm;
      let t; if(kap<=lowCut) t=`<b style="color:${C.trap}">Low entry cost:</b> N<sup>FE</sup> = ${NFE} > N*. Every firm automates fully and every firm would be better off if none did — the Prisoner's Dilemma under free entry.`;
      else if(kap<hiCut) t=`<b style="color:${C.amber}">Intermediate:</b> N<sup>FE</sup> = ${NFE} = ⌊N*⌋. Nobody automates, yet firms earn positive profit: ${kap<=A2/(mm+1)?"an extra entrant would cover κ without automation, but its entry would trigger full automation and push profit below κ — the <i>threat</i> of automation is the entry barrier.":"entry is limited by cost, just below the automation threshold."}`;
      else t=`<b style="color:${C.acc}">High entry cost:</b> N<sup>FE</sup> = ${NFE} < N*. Entry costs, not the externality, bound the market; the threshold is never reached.`;
      $("#feText").innerHTML=t;}
    r.addEventListener("input",upd);upd();
  })();
  // 5.3 Endogenous wages — N*(w) = λ(1−η)w/(w−c)
  (function(){const svg=d3.select("#exW");const {g,iw,ih}=frame(svg,W,H,m);
    const c=.3,lm=.5,et=.3; const Nw=ww=>lm*(1-et)*ww/(ww-c);
    const x=d3.scaleLinear().domain([1,c]).range([0,iw]),y=d3.scaleLinear().domain([0,9]).range([ih,0]);
    axes(g,x,y,iw,ih,{xl:"wage w falls as automation spreads →",yl:"threshold N*",xf:d3.format(".2f")});
    const ws=d3.range(1,c+0.0115,-0.0025);
    const p=g.append("path").datum(ws).attr("fill","none").attr("stroke",C.amber).attr("stroke-width",2.4).attr("d",d3.line().x(v=>x(v)).y(v=>y(Math.min(9,Nw(v)))));
    g.append("line").attr("x1",0).attr("x2",iw).attr("y1",y(N)).attr("y2",y(N)).attr("stroke",C.acc).attr("stroke-dasharray","4 4");
    g.append("text").attr("x",4).attr("y",y(N)-6).style("fill",C.acc).text("N = 7 firms: automation continues while N > N*");
    const cut=c/(1-lm*(1-et)/N);
    g.append("line").attr("x1",x(cut)).attr("x2",x(cut)).attr("y1",0).attr("y2",ih).attr("stroke",C.trap).attr("stroke-dasharray","3 3");
    g.append("text").attr("x",x(cut)-4).attr("y",ih-8).attr("text-anchor","end").style("fill",C.trap).text(`race stops only at w ≈ ${f3(cut)} ≈ c`);
    const dot=g.append("circle").attr("r",6).attr("fill",C.amber).attr("stroke",C.canvas).attr("stroke-width",2);
    const lab=g.append("text").style("fill",C.ink);
    whenVisible(document.querySelector("#exW"),()=>{drawIn(p); if(!reduce) d3.timer(t=>{const k2=(t%7000)/7000;const ww=1-(1-c-0.013)*d3.easeCubicInOut(k2);const n=Math.min(9,Nw(ww));dot.attr("cx",x(ww)).attr("cy",y(n));lab.attr("x",x(ww)+(x(ww)>iw-120?-120:10)).attr("y",y(n)-10).text(`w=${f2(ww)}  N*=${f2(n)}`);});});
  })();
  // 5.4 Capital recycling — N̂ = N(1−η̂)+η̂
  (function(){const svg=d3.select("#exCR");const {g,iw,ih}=frame(svg,W,H,m);
    const wd=eh=>{const Nh=N*(1-eh)+eh;return clamp((s-l/Nh)/k)-co;};
    const x=d3.scaleLinear().domain([0,1]).range([0,iw]),y=d3.scaleLinear().domain([0,0.32]).range([ih,0]);
    axes(g,x,y,iw,ih,{xl:"owners' sectoral spending share η̂",yl:"over-automation wedge"});
    const es=d3.range(0,1.0001,.005);
    g.append("path").datum(es).attr("fill","rgba(124,132,255,.15)").attr("d",d3.area().x(e=>x(e)).y0(ih).y1(e=>y(wd(e))));
    const p=g.append("path").datum(es).attr("fill","none").attr("stroke",C.acc).attr("stroke-width",2.4).attr("d",d3.line().x(e=>x(e)).y(e=>y(wd(e))));
    g.append("text").attr("x",x(.98)).attr("y",y(0.02)-6).attr("text-anchor","end").style("fill",C.subtle).text("closes only as η̂ → 1");
    const dot=g.append("circle").attr("r",6).attr("fill",C.acc).attr("stroke",C.canvas).attr("stroke-width",2);
    const lab=g.append("text").style("fill",C.ink);
    const r=$("#eh"); function upd(){const e=+r.value;$("#ehV").textContent=f2(e);const v=wd(e);const Nh=N*(1-e)+e;dot.attr("cx",x(e)).attr("cy",y(v));lab.attr("x",Math.min(x(e)+10,iw-150)).attr("y",y(v)-10).text(`N̂ = ${f2(Nh)} · wedge ${f3(v)}`);}
    r.addEventListener("input",upd);upd(); whenVisible(document.querySelector("#exCR"),()=>drawIn(p));
  })();
})();

/* ======================================================================
   09 — General equilibrium (Table B.1)
   ====================================================================== */
(function ge(){
  const rows=[["Common automation",0.502780,0.154777,"lower is restraint"],["Gross output Y",0.364074,0.607465,"higher under restraint"],["Operating profits Π",0.146464,0.182362,"owners earn more"],
    ["Outside price p",0.862158,0.825897,"cheaper outside good"],["Operating-owner utility",-3.938707,-3.632382,"every owner prefers restraint"],["Worker utility",-1.876997,-0.903506,"workers gain most"],["Outside-owner utility",-0.014357,-0.021351,"prefers Nash → compensate"]];
  const svg=d3.select("#geChart"),W=640,H=380,m={l:200,r:30,t:16,b:10};const {g,iw,ih}=frame(svg,W,H,m);
  const y=d3.scaleBand().domain(rows.map(r=>r[0])).range([0,ih]).padding(.45);
  rows.forEach((r,i)=>{
    const [name,ne,co,note]=r; const lo=Math.min(ne,co),hi=Math.max(ne,co),pad=(hi-lo)*0.35;
    const x=d3.scaleLinear().domain([lo-pad,hi+pad]).range([0,iw]); const cy=y(name)+y.bandwidth()/2;
    g.append("line").attr("x1",0).attr("x2",iw).attr("y1",cy).attr("y2",cy).attr("stroke",C.hair);
    g.append("text").attr("x",-12).attr("y",cy+4).attr("text-anchor","end").style("fill",C.ink).style("font-family","Inter").style("font-size","12.5px").text(name);
    g.append("text").attr("x",-12).attr("y",cy+18).attr("text-anchor","end").style("font-size","9.5px").text(note);
    const mid=iw/2;
    const ln=g.append("line").attr("y1",cy).attr("y2",cy).attr("x1",mid).attr("x2",mid).attr("stroke",C.hair3||"#45474f").attr("stroke-width",3);
    const dn=g.append("circle").attr("cy",cy).attr("cx",mid).attr("r",7).attr("fill",C.trap);
    const dc=g.append("circle").attr("cy",cy).attr("cx",mid).attr("r",7).attr("fill",C.coop);
    const tn=g.append("text").attr("y",cy-12).attr("text-anchor","middle").style("fill",C.trap).text(d3.format(".3f")(ne)).attr("x",x(ne)).attr("opacity",0);
    const tc=g.append("text").attr("y",cy-12).attr("text-anchor","middle").style("fill",C.coop).text(d3.format(".3f")(co)).attr("x",x(co)).attr("opacity",0);
    whenVisible(document.querySelector("#geChart"),()=>{const d=reduce?0:900,dl=i*120;
      ln.transition().delay(dl).duration(d).attr("x1",x(lo)).attr("x2",x(hi)).attr("stroke","#45474f");
      dn.transition().delay(dl).duration(d).ease(d3.easeBackOut).attr("cx",x(ne)); dc.transition().delay(dl).duration(d).ease(d3.easeBackOut).attr("cx",x(co));
      tn.transition().delay(dl+d).attr("opacity",1); tc.transition().delay(dl+d).attr("opacity",1);});
  });
  // capacity
  const cs=d3.select("#geCap"); const data=[["Nash",.18,C.trap],["Restraint",.30,C.coop],["No automation",.43,C.acc]];
  const x=d3.scaleLinear().domain([0,.5]).range([0,260]);
  data.forEach(([n,v,c],i)=>{const yy=30+i*56;
    cs.append("text").attr("x",0).attr("y",yy+14).style("fill",C.ink).style("font-family","Inter").style("font-size","12.5px").text(n);
    cs.append("rect").attr("x",120).attr("y",yy).attr("width",260).attr("height",20).attr("rx",4).attr("fill",C.s3);
    const b=cs.append("rect").attr("x",120).attr("y",yy).attr("height",20).attr("rx",4).attr("fill",c).attr("width",0);
    const t=cs.append("text").attr("y",yy+14).style("fill",C.canvas).style("font-weight","600").attr("x",126).text("");
    whenVisible(document.querySelector("#geCap"),()=>{b.transition().delay(i*200).duration(reduce?0:1000).attr("width",x(v));t.transition().delay(i*200+1000).text(pct(v));});
  });
})();

/* ======================================================================
   10 — Phase diagram: transition → post-labor (animated scan)
   ====================================================================== */
(function phase(){
  const svg=d3.select("#phaseSvg"),W=1100,H=300,m={l:50,r:20,t:30,b:44};const {g,iw,ih}=frame(svg,W,H,m);
  const k=.5,l=.35,N=7; const x=d3.scaleLinear().domain([0,1]).range([0,iw]),y=d3.scaleLinear().domain([0,1]).range([ih,0]);
  const r1=l/N,r2=k+l;
  const regs=[[0,r1,"No automation","N ≤ N*",C.subtle],[r1,r2,"Transition: over-automation","allocative failure → Pigouvian automation tax",C.trap],[r2,1,"Post-labor limit","distributional failure → profit-funded UBI",C.acc]];
  regs.forEach(([a,b,t,sub,c])=>{g.append("rect").attr("x",x(a)).attr("width",x(b)-x(a)).attr("y",0).attr("height",ih).attr("fill",c).attr("opacity",.06);
    g.append("text").attr("x",b>=1?x(b)-6:(x(a)+x(b))/2).attr("y",-10).attr("text-anchor",b>=1?"end":"middle").style("fill",c).style("font-family","Inter").style("font-size","12.5px").style("font-weight","600").text(b-a>0.1?t:"");
    if(b-a>0.1) g.append("text").attr("x",b>=1?x(b)-6:(x(a)+x(b))/2).attr("y",ih-10).attr("text-anchor",b>=1?"end":"middle").style("fill",c).text(sub);});
  axes(g,x,y,iw,ih,{xl:"cost saving per task s = w − c   (AI gets cheaper →)",yl:"automation rate",yf:d3.format(".0%")});
  const ss=d3.range(0,1.0001,.002).map(s=>({s,...rates(s,l,k,N)}));
  g.append("path").datum(ss).attr("fill","rgba(255,90,78,.16)").attr("d",d3.area().x(d=>x(d.s)).y0(d=>y(d.co)).y1(d=>y(d.ne)));
  const pn=g.append("path").datum(ss).attr("fill","none").attr("stroke",C.trap).attr("stroke-width",2.6).attr("d",d3.line().x(d=>x(d.s)).y(d=>y(d.ne)));
  const pc=g.append("path").datum(ss).attr("fill","none").attr("stroke",C.coop).attr("stroke-width",2.4).attr("d",d3.line().x(d=>x(d.s)).y(d=>y(d.co)));
  g.append("text").attr("x",x(.33)).attr("y",y(rates(.33,l,k,N).ne)-10).style("fill",C.trap).text("αᴺᴱ");
  g.append("text").attr("x",x(.62)).attr("y",y(rates(.62,l,k,N).co)+18).style("fill",C.coop).text("αᶜᴼ");
  const scan=g.append("line").attr("y1",0).attr("y2",ih).attr("stroke",C.ink).attr("stroke-opacity",.6);
  const sl=g.append("text").style("fill",C.ink);
  whenVisible(document.querySelector("#phaseSvg"),()=>{drawIn(pn,1800);drawIn(pc,1800);
    if(!reduce) d3.timer(t=>{const sv=((t/9000)%1);const r=rates(sv,l,k,N);scan.attr("x1",x(sv)).attr("x2",x(sv));sl.attr("x",x(sv)+(sv>.8?-150:8)).attr("y",y(Math.max(r.ne,.12))-12).text(`s=${f2(sv)} · wedge ${f2(r.wedge)}`);});});
})();

})();
