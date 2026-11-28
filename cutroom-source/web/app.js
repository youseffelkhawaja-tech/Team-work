// Cut Room engine. Plain JS, no external code except optional Whisper (transformers.js) loaded on demand.
export function initEditor(root){
const $=s=>root.querySelector(s);
const $$=s=>[...root.querySelectorAll(s)];
const cv=$('#cv'),ctx=cv.getContext('2d');
const vid=document.createElement('video');vid.playsInline=true;vid.preload='auto';
const vid2=document.createElement('video');vid2.playsInline=true;vid2.preload='auto';
const B=window.AndroidBridge;
const S={clips:[],v2:[],ovs:[],txts:[],subs:[],auds:[],fxs:[],t:0,playing:false,exporting:false,sel:-1,sel2:-1,pps:30,cur:-1,
  ratio:'9:16',h:720,fit:'cover',ssz:100,spos:85,scol:'#ffffff',sbg:'#000000',sbgon:true,sstroke:false,sfont:'system-ui,Tahoma,sans-serif',sanim:'pop',sglow:false,sacc:'#ffe600',shl:false,
  master:{vb:0,vt:0,voice:false,duck:true,vol:1}};
const media={};let mseq=0;
const fmt=t=>{t=Math.max(0,t||0);return Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')};
const el=h=>{const d=document.createElement('div');d.innerHTML=h.trim();return d.firstChild};
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;');
const smooth=p=>p*p*(3-2*p);
const back=p=>{const c=1.70158;p-=1;return p*p*((c+1)*p+c)+1};
function regMedia(file,kind){const id='m'+(++mseq);media[id]={file,url:URL.createObjectURL(file),kind};return id}

// ---------- time mapping (speed ramps) ----------
const L=c=>c.out-c.in;
const s1e=c=>c.ramp?c.s1:c.s0;
const spAt=(c,tau)=>c.s0+(s1e(c)-c.s0)*clamp(tau/L(c),0,1);
const dur=c=>{const l=L(c),a=c.s0,b=s1e(c);return Math.max(0.05,Math.abs(b-a)<1e-3?l/a:l*Math.log(b/a)/(b-a))};
const offOfTau=(c,tau)=>{const l=L(c),a=c.s0,b=s1e(c);tau=clamp(tau,0,l);return Math.abs(b-a)<1e-3?tau/a:l*Math.log(spAt(c,tau)/a)/(b-a)};
const tauOfOff=(c,off)=>{const l=L(c),a=c.s0,b=s1e(c);off=Math.max(0,off);return Math.abs(b-a)<1e-3?clamp(off*a,0,l):clamp((a*Math.exp(off*(b-a)/l)-a)*l/(b-a),0,l)};
const total=()=>S.clips.reduce((a,c)=>a+dur(c),0);
const startOf=i=>S.clips.slice(0,i).reduce((a,c)=>a+dur(c),0);
function locate(t){let a=0;for(let i=0;i<S.clips.length;i++){const d=dur(S.clips[i]);if(t<a+d||i===S.clips.length-1)return{i,off:clamp(t-a,0,d)};a+=d}return{i:0,off:0}}
const v2dur=v=>Math.max(0.05,(v.out-v.in)/v.sp);
const audLen=a=>Math.max(0.05,a.out-a.in);

// ---------- audio graph ----------
let AC,dest,mix,vg,lowS,highS,hp,pk,comp,ana,dk,vsrc,v2src,v2g;
function audioInit(){
  if(AC)return;
  AC=new (window.AudioContext||window.webkitAudioContext)();
  dest=AC.createMediaStreamDestination();
  mix=AC.createGain();mix.connect(AC.destination);mix.connect(dest);
  vsrc=AC.createMediaElementSource(vid);vg=AC.createGain();
  hp=AC.createBiquadFilter();hp.type='highpass';hp.frequency.value=10;
  lowS=AC.createBiquadFilter();lowS.type='lowshelf';lowS.frequency.value=200;
  highS=AC.createBiquadFilter();highS.type='highshelf';highS.frequency.value=4000;
  pk=AC.createBiquadFilter();pk.type='peaking';pk.frequency.value=3000;pk.Q.value=1;
  comp=AC.createDynamicsCompressor();
  ana=AC.createAnalyser();ana.fftSize=512;
  vsrc.connect(vg);vg.connect(hp);hp.connect(lowS);lowS.connect(highS);highS.connect(pk);pk.connect(comp);comp.connect(mix);vg.connect(ana);
  v2src=AC.createMediaElementSource(vid2);v2g=AC.createGain();v2src.connect(v2g);v2g.connect(mix);
  dk=AC.createGain();dk.connect(mix);
  S.auds.forEach(ensureAudNodes);applyMaster();
}
function ensureAudNodes(a){if(!AC||a.gn)return;const s=AC.createMediaElementSource(a.el);a.gn=AC.createGain();s.connect(a.gn);a.gn.connect(dk)}
function applyMaster(){if(!AC)return;const m=S.master;lowS.gain.value=m.vb;highS.gain.value=m.vt;hp.frequency.value=m.voice?90:10;pk.gain.value=m.voice?3:0;
  comp.threshold.value=m.voice?-28:0;comp.ratio.value=m.voice?4:1;comp.knee.value=20;mix.gain.value=m.vol}
const buf=new Uint8Array(256);
function rms(){if(!ana)return 0;ana.getByteTimeDomainData(buf);let s=0;for(let i=0;i<buf.length;i++){const x=(buf[i]-128)/128;s+=x*x}return Math.sqrt(s/buf.length)}

// ---------- keyframes ----------
const KEYS=['zoom','px','py','rot','op'];
const baseDef=()=>({zoom:100,px:0,py:0,rot:0,op:100});
function vals(c,off){
  if(!c.kfOn||!c.kf.length)return c.base;
  const k=c.kf;if(off<=k[0].t)return k[0];if(off>=k[k.length-1].t)return k[k.length-1];
  for(let i=0;i<k.length-1;i++){const a=k[i],b=k[i+1];if(off>=a.t&&off<=b.t){let u=(off-a.t)/Math.max(1e-6,b.t-a.t);if(c.ease)u=smooth(u);const o={};KEYS.forEach(q=>o[q]=a[q]+(b[q]-a[q])*u);return o}}
  return c.base;
}
function curOff(i){const c=S.clips[i];return clamp(S.t-startOf(i),0,dur(c))}
function setKf(c,key,v,i){
  if(c.kfOn){const off=curOff(i);let k=c.kf.find(k=>Math.abs(k.t-off)<0.06);
    if(!k){k={t:off,...vals(c,off)};c.kf.push(k);c.kf.sort((a,b)=>a.t-b.t)}k[key]=v}
  else c.base[key]=v;
}

// ---------- presets / filters ----------
const PRESETS={'':['بدون',''],bw:['أبيض وأسود','grayscale(1)'],warm:['دافئ','sepia(.35) saturate(1.3)'],cool:['بارد','hue-rotate(-15deg) saturate(1.1)'],vivid:['حيوي','saturate(1.6) contrast(1.1)'],cine:['سينمائي','contrast(1.2) saturate(.85) brightness(.95)'],vintage:['قديم','sepia(.6) contrast(.9)'],noir:['نوار','grayscale(1) contrast(1.5) brightness(.9)'],pastel:['باستيل','saturate(.7) brightness(1.1) contrast(.9)'],teal:['تيل وبرتقالي','hue-rotate(-10deg) saturate(1.4) contrast(1.15)']};
function filterStr(f){return [PRESETS[f.p||''][1],f.b!==100?`brightness(${f.b}%)`:'',f.c!==100?`contrast(${f.c}%)`:'',f.s!==100?`saturate(${f.s}%)`:'',f.hue?`hue-rotate(${f.hue}deg)`:'',f.bl>0?`blur(${f.bl}px)`:''].filter(Boolean).join(' ')||'none'}
const filtDef=()=>({p:'',b:100,c:100,s:100,hue:0,bl:0,vig:0});
const ckDef=()=>({on:false,color:'#00ff00',sim:40,sm:12});
const TR={none:'بدون',fade:'تلاشي متقاطع',dip:'من الأسود',slidel:'سحب من اليمين',slider:'سحب من اليسار',slideu:'سحب من تحت',wipe:'مسح',circle:'دائرة',zoom:'زوم',whipl:'ويب سريع من اليمين',whipr:'ويب سريع من اليسار',flash:'فلاش أبيض',glitch:'جليتش',barn:'ستارة تفتح',cwipe:'كارت لون يمسح',ccirc:'كارت دايرة لون',cbars:'أعمدة ملونة',cslats:'شرائح'};

// ---------- chroma key ----------
const tmpc=document.createElement('canvas');const tctx=tmpc.getContext('2d',{willReadFrequently:true});
function hex(c){const n=parseInt(c.slice(1),16);return[(n>>16)&255,(n>>8)&255,n&255]}
function keyed(el,ck){
  const vw=el.videoWidth,vh=el.videoHeight;const tw=Math.min(640,vw),th=Math.round(tw*vh/vw);
  if(tmpc.width!==tw||tmpc.height!==th){tmpc.width=tw;tmpc.height=th}
  tctx.drawImage(el,0,0,tw,th);
  const im=tctx.getImageData(0,0,tw,th),d=im.data;const[kr,kg,kb]=hex(ck.color);
  const kcb=-0.169*kr-0.331*kg+0.5*kb,kcr=0.5*kr-0.419*kg-0.081*kb;
  const thr=ck.sim*1.6,sm=Math.max(1,ck.sm*1.6);const green=kg>=kr&&kg>=kb;
  for(let i=0;i<d.length;i+=4){
    const r=d[i],g=d[i+1],b=d[i+2];
    const cb=-0.169*r-0.331*g+0.5*b,cr=0.5*r-0.419*g-0.081*b;
    const dist=Math.sqrt((cb-kcb)*(cb-kcb)+(cr-kcr)*(cr-kcr));
    let a=dist<thr?0:dist>thr+sm?255:(dist-thr)/sm*255;
    if(a<255&&green&&g>r&&g>b)d[i+1]=(r+b)/2;
    d[i+3]=a;
  }
  tctx.putImageData(im,0,0);return tmpc;
}

// ---------- drawing ----------
const pf=document.createElement('canvas');let pfFor=-1;
function paint(g,el,c,v,fx,W,H){
  if(!el.videoWidth)return;
  const vw=el.videoWidth,vh=el.videoHeight;
  const k=(S.fit==='cover'?Math.max(W/vw,H/vh):Math.min(W/vw,H/vh))*v.zoom/100*(fx.sc||1);
  g.save();
  if(fx.rect){g.beginPath();g.rect(0,0,fx.rect*W,H);g.clip()}
  if(fx.circ){g.beginPath();g.arc(W/2,H/2,fx.circ,0,7);g.clip()}
  {const fs0=filterStr(c.filt);g.filter=fx.blur?((fs0==='none'?'':fs0+' ')+`blur(${fx.blur}px)`):fs0}g.globalAlpha=clamp(v.op/100*(fx.a==null?1:fx.a),0,1);
  g.translate(W/2+v.px/100*W+(fx.dx||0),H/2+v.py/100*H+(fx.dy||0));g.rotate(v.rot*Math.PI/180);
  const src=c.ck&&c.ck.on?keyed(el,c.ck):el;
  g.drawImage(src,-vw*k/2,-vh*k/2,vw*k,vh*k);
  g.restore();
  if(c.filt.vig>0){g.save();const gr=g.createRadialGradient(W/2,H/2,Math.min(W,H)*.25,W/2,H/2,Math.hypot(W,H)/2);gr.addColorStop(0,'rgba(0,0,0,0)');gr.addColorStop(1,`rgba(0,0,0,${c.filt.vig/100})`);g.globalAlpha=fx.a==null?1:fx.a;g.fillStyle=gr;g.fillRect(0,0,W,H);g.restore()}
}
function capturePrev(i){
  const W=cv.width,H=cv.height;if(pf.width!==W||pf.height!==H){pf.width=W;pf.height=H}
  const g=pf.getContext('2d');g.fillStyle='#000';g.fillRect(0,0,W,H);
  const c=S.clips[i];if(!c)return;paint(g,vid,c,vals(c,dur(c)),{},W,H);pfFor=i+1;
}
function activeV2(t){return S.v2.find(v=>t>=v.s&&t<v.s+v2dur(v))}
function drawV2(v){
  if(!vid2.videoWidth||vid2.dataset.mid!==v.mid)return;const W=cv.width,H=cv.height;
  const vw=vid2.videoWidth,vh=vid2.videoHeight;const w=W*v.w/100,hh=w*vh/vw;
  const t=S.t,a=Math.min(1,(t-v.s)/0.15,(v.s+v2dur(v)-t)/0.15);
  ctx.save();ctx.globalAlpha=clamp(v.op/100*a,0,1);ctx.globalCompositeOperation=v.blend||'source-over';
  ctx.translate(W*v.x/100,H*v.y/100);ctx.rotate((v.rot||0)*Math.PI/180);
  const src=v.ck.on?keyed(vid2,v.ck):vid2;ctx.drawImage(src,-w/2,-hh/2,w,hh);ctx.restore();
}
wrapCache();
function wrapCache(){}
function wrap(text,maxW){const words=text.split(/\s+/);const lines=[];let l='';for(const w of words){const t=l?l+' '+w:w;if(ctx.measureText(t).width>maxW&&l){lines.push(l);l=w}else l=t}if(l)lines.push(l);return lines}
const AR=/[\u0600-\u06FF]/;
const JOIN=/[\u0628\u062A\u062B\u062C-\u062E\u0633-\u063A\u0641-\u0647\u064A\u0649\u0626]/;
function kashida(text,n){if(n<=0)return text;return text.split(' ').map(w=>{if(w.length<3||!AR.test(w))return w;if(!JOIN.test(w[1])||!/[\u0621-\u064A]/.test(w[2]||''))return w;return w.slice(0,2)+'\u0640'.repeat(n)+w.slice(2)}).join(' ')}
const TXA={pop:'نبضة',fade:'تلاشي',type:'كتابة',slideup:'طلوع',bounce:'ارتداد',blurin:'بلور وظهور',zoomin:'زوم للداخل',kashida:'مط الحروف (كشيدة)',wordup:'كلمة كلمة',swipe:'مسح',count:'عدّاد أرقام',glitch:'جليتش',shake:'اهتزاز',none:'بدون'};
function drawText(it,yPct,scale,color,bgOn,bgc,stroke,font,anim,t,ex){
  ex=ex||{};let text=it.t;const W=cv.width,H=cv.height;
  const inP=clamp((t-it.s)/0.4,0,1),outP=clamp((it.e-t)/0.25,0,1);
  let alpha=anim==='none'?1:Math.min(inP,outP),dy=0,dx=0,sc=1,blur=0,reveal=1,glitch=0,wordp=false;
  if(anim==='pop')sc=0.6+0.4*back(inP);
  else if(anim==='slideup')dy=(1-smooth(inP))*H*0.07;
  else if(anim==='bounce')dy=(1-inP)*-Math.abs(Math.sin(inP*Math.PI*3))*H*0.06;
  else if(anim==='type'){const n=Math.ceil(text.length*clamp((t-it.s)/Math.min(1.5,(it.e-it.s)*0.6),0,1));text=text.slice(0,n);alpha=outP}
  else if(anim==='blurin'){blur=(1-smooth(inP))*14;sc=1.1-0.1*smooth(inP);dy=(1-smooth(inP))*H*0.015}
  else if(anim==='zoomin'){sc=1.7-0.7*smooth(inP)}
  else if(anim==='kashida'){text=kashida(text,Math.round((1-smooth(inP))*9));alpha=Math.min(1,inP*2.5,outP)}
  else if(anim==='wordup'){wordp=true;alpha=outP}
  else if(anim==='swipe'){reveal=smooth(clamp((t-it.s)/0.5,0,1));alpha=outP}
  else if(anim==='count'){const m=text.match(/\d[\d.,]*/);if(m){const n=parseFloat(m[0].replace(/,/g,''));const p=smooth(clamp((t-it.s)/Math.min(1.4,(it.e-it.s)*0.7),0,1));text=text.replace(m[0],Math.round(n*p).toLocaleString('en'))}sc=0.9+0.1*smooth(inP)}
  else if(anim==='glitch'){glitch=(inP<1||((t*4)%1)<0.08)?1:0;dx=glitch?Math.sin(t*90)*W*0.012:0}
  else if(anim==='shake'){dx=Math.sin(t*70)*W*0.006;dy=Math.cos(t*83)*W*0.006}
  if(!text)return;
  const fs=Math.round(W*0.052*scale);
  ctx.save();ctx.globalAlpha=clamp(alpha,0,1);if(blur>0.3)ctx.filter=`blur(${blur.toFixed(1)}px)`;
  ctx.font=`700 ${fs}px ${font}`;ctx.textBaseline='middle';ctx.direction='rtl';
  const lines=wrap(text,W*0.86);const lh=fs*1.35;const bh=lines.length*lh;const cy=H*yPct/100-bh/2+dy;
  ctx.translate(W/2+dx,cy+bh/2);ctx.scale(sc,sc);ctx.translate(-W/2,-(cy+bh/2));
  if(reveal<1){ctx.beginPath();ctx.rect(W*1.5-reveal*W,cy-lh,reveal*W,bh+lh*2);ctx.clip()}
  const acc=ex.acc||color,hasStar=text.includes('*');let wc=0;
  lines.forEach((ln,k)=>{const y=cy+lh*(k+.5);const clean=ln.replace(/\*/g,'');
    ctx.textAlign='center';const w=ctx.measureText(clean).width;
    if(bgOn){ctx.fillStyle=bgc+'b3';const p=fs*.3;ctx.beginPath();ctx.roundRect(W/2-w/2-p,y-lh/2+2,w+p*2,lh-4,fs*.25);ctx.fill()}
    const toks=(hasStar||wordp)?ln.split(' '):null;const rtl=AR.test(ln);
    const paintLine=(ox,col,main)=>{
      ctx.save();
      if(main){if(ex.glow){ctx.shadowColor=acc;ctx.shadowBlur=fs*0.6}else if(ex.sh){ctx.shadowColor='rgba(0,0,0,.55)';ctx.shadowBlur=fs*.15;ctx.shadowOffsetY=fs*.06}}
      if(!toks){ctx.textAlign='center';if(stroke&&main){ctx.lineWidth=fs*0.16;ctx.strokeStyle='#000';ctx.lineJoin='round';ctx.strokeText(clean,W/2+ox,y)}ctx.fillStyle=col;ctx.fillText(clean,W/2+ox,y)}
      else{ctx.textAlign=rtl?'right':'left';const sp=ctx.measureText(' ').width||fs*.3;const ws=toks.map(s=>ctx.measureText(s.replace(/\*/g,'')).width);const tot=ws.reduce((a,b)=>a+b,0)+sp*(toks.length-1);let x=rtl?W/2+tot/2:W/2-tot/2;
        toks.forEach((s,j)=>{const hl=s.length>2&&s.startsWith('*')&&s.endsWith('*');const p=wordp?clamp((t-it.s-(wc+j)*0.13)/0.3,0,1):1;const tx=s.replace(/\*/g,'');
          ctx.save();ctx.globalAlpha*=p;const yy=y+(1-p)*fs*.5;if(stroke&&main){ctx.lineWidth=fs*0.16;ctx.strokeStyle='#000';ctx.lineJoin='round';ctx.strokeText(tx,x+ox,yy)}ctx.fillStyle=hl?acc:col;ctx.fillText(tx,x+ox,yy);ctx.restore();x+=rtl?-(ws[j]+sp):(ws[j]+sp)})}
      ctx.restore()};
    if(glitch){ctx.save();ctx.globalAlpha*=0.8;paintLine(-fs*.07,'#ff2a55',false);paintLine(fs*.07,'#19e6ff',false);ctx.restore()}
    paintLine(0,color,true);if(toks)wc+=toks.length;
    if(ex.ul&&k===lines.length-1){const p=smooth(clamp((t-it.s-0.3)/0.45,0,1));ctx.fillStyle=acc;const uw=w*p;ctx.fillRect(rtl?W/2+w/2-uw:W/2-w/2,y+lh*0.42,uw,Math.max(3,fs*.09))}
  });
  ctx.restore();
}
const gc=document.createElement('canvas');
function glitchPass(W,H,amt){if(gc.width!==W||gc.height!==H){gc.width=W;gc.height=H}
  const g=gc.getContext('2d');g.clearRect(0,0,W,H);g.drawImage(cv,0,0);const d=W*0.025*amt;
  ctx.save();ctx.globalCompositeOperation='screen';ctx.globalAlpha=0.55;
  ctx.filter='sepia(1) saturate(6) hue-rotate(-35deg)';ctx.drawImage(gc,-d,0);
  ctx.filter='sepia(1) saturate(6) hue-rotate(140deg)';ctx.drawImage(gc,d,0);ctx.restore()}
function camOf(c,off){const o={dx:0,dy:0,sc:1};const W=cv.width;
  if(c.shk>0){const a=c.shk/100*W*0.014;o.dx=a*(Math.sin(off*47+1.3)+Math.sin(off*91))/2;o.dy=a*(Math.cos(off*53)+Math.sin(off*77+.5))/2;o.sc*=1+c.shk/100*0.035}
  if(c.pls>0)o.sc*=1+c.pls/100*0.3*Math.pow(1-clamp(off/0.4,0,1),2);
  if(c.zin>0)o.sc*=1+c.zin/100*clamp(off/Math.max(.3,dur(c)),0,1);
  return o}
const CARD=new Set(['cwipe','ccirc','cbars','cslats']);
function drawCard(T,p,W,H,col){const q=p<0.5?p*2:(1-p)*2,e=smooth(q);ctx.fillStyle=col;
  if(T==='cwipe'){const w=W*e;if(p<0.5)ctx.fillRect(W-w,0,w,H);else ctx.fillRect(0,0,w,H)}
  else if(T==='ccirc'){ctx.beginPath();ctx.arc(W/2,H/2,e*Math.hypot(W,H)/2,0,7);ctx.fill()}
  else if(T==='cbars'){const n=6,bw=W/n;for(let k=0;k<n;k++){const d=clamp(q*1.6-k*0.1,0,1);const h=H*smooth(d);if(p<0.5)ctx.fillRect(k*bw,0,bw+1,h);else ctx.fillRect(k*bw,H-h,bw+1,h)}}
  else if(T==='cslats'){const n=8,bh=H/n;for(let k=0;k<n;k++){const d=clamp(q*1.6-k*0.08,0,1);const w=W*smooth(d);if(k%2)ctx.fillRect(p<0.5?W-w:0,k*bh,w,bh+1);else ctx.fillRect(p<0.5?0:W-w,k*bh,w,bh+1)}}}
function drawClip(i,off){
  const W=cv.width,H=cv.height,c=S.clips[i];const v=vals(c,off);const fa=Math.max(0,Math.min(1,c.fi>0?off/c.fi:1,c.fo>0?(dur(c)-off)/c.fo:1));
  const tr=c.tr,cam=camOf(c,off);const base={a:fa,dx:cam.dx,dy:cam.dy,sc:cam.sc};
  let glt=c.glt>0&&off<0.3?c.glt/100*(1-off/0.3):0;
  if(i>0&&tr&&tr.type!=='none'&&off<tr.d){
    const p=clamp(off/tr.d,0,1),e=smooth(p),T=tr.type,have=T!=='dip'&&pfFor===i&&pf.width===W;
    if(have){
      if(T==='whipl'||T==='whipr'){const s=T==='whipl'?-1:1;ctx.save();ctx.filter=`blur(${Math.round(18*Math.sin(p*Math.PI))}px)`;ctx.drawImage(pf,s*e*W,0);ctx.restore()}
      else if(CARD.has(T)){if(p<0.5)ctx.drawImage(pf,0,0)}else if(T!=='barn')ctx.drawImage(pf,0,0)}
    const fx={...base};
    if(T==='fade'||T==='dip')fx.a=fa*e;
    else if(T==='slidel')fx.dx=base.dx+(1-e)*W;
    else if(T==='slider')fx.dx=base.dx-(1-e)*W;
    else if(T==='slideu')fx.dy=base.dy+(1-e)*H;
    else if(T==='wipe')fx.rect=e;
    else if(T==='circle')fx.circ=e*Math.hypot(W,H)/2;
    else if(T==='zoom'){fx.sc=base.sc*(1.4-0.4*e);fx.a=fa*e}
    else if(T==='whipl'){fx.dx=base.dx+(1-e)*W;fx.blur=Math.round(18*Math.sin(p*Math.PI))}
    else if(T==='whipr'){fx.dx=base.dx-(1-e)*W;fx.blur=Math.round(18*Math.sin(p*Math.PI))}
    else if(T==='flash'){fx.a=fa*clamp(p*4,0,1)}
    else if(T==='glitch'){fx.dx=base.dx+Math.sin(off*260)*W*0.05*(1-p);glt=Math.max(glt,1-p)}
    if(CARD.has(T)&&p<0.5)fx.a=0;
    paint(ctx,vid,c,v,fx,W,H);
    if(CARD.has(T))drawCard(T,p,W,H,tr.col||'#ffd23f');
    if(T==='barn'&&have){const h=e*W/2;ctx.drawImage(pf,0,0,W/2,H,-h,0,W/2,H);ctx.drawImage(pf,W/2,0,W/2,H,W/2+h,0,W/2,H)}
    if(T==='flash'){ctx.fillStyle=`rgba(255,255,255,${Math.pow(1-p,1.5)*0.95})`;ctx.fillRect(0,0,W,H)}
    if(glt>0)glitchPass(W,H,glt);
    return;
  }
  paint(ctx,vid,c,v,base,W,H);
  if(glt>0)glitchPass(W,H,glt);
}
function drawOv(o,t){
  const W=cv.width,H=cv.height;const w=W*o.w/100,hh=w*o.img.naturalHeight/o.img.naturalWidth;
  const ip=clamp((t-o.s)/0.4,0,1);let dx=0,dy=0,sc=1,rot=o.rot||0;
  if(o.an==='pop')sc=Math.max(0.01,back(ip));
  else if(o.an==='slide'){dx=(1-smooth(ip))*W*(o.x<50?-1:1)*1.0}
  else if(o.an==='drop'){dy=-(1-ip)*H*0.5+(ip<1?0:0);sc=1;dy=-Math.pow(1-ip,2)*H*0.6}
  else if(o.an==='spin'){sc=smooth(ip);rot+=(1-ip)*360}
  ctx.save();ctx.globalAlpha=clamp(o.op/100*Math.min(o.an&&o.an!=='none'?1:Math.min(1,(t-o.s)/0.2),(o.e-t)/0.2),0,1);ctx.globalCompositeOperation=o.blend||'source-over';
  ctx.translate(W*o.x/100+dx,H*o.y/100+dy);ctx.rotate(rot*Math.PI/180);ctx.scale(sc,sc);
  const rd=Math.min(w,hh)*(o.rd||0)/100;
  if(o.sh){ctx.shadowColor='rgba(0,0,0,.5)';ctx.shadowBlur=W*0.03;ctx.shadowOffsetY=W*0.012}
  if(rd>0){ctx.beginPath();ctx.roundRect(-w/2,-hh/2,w,hh,rd);if(o.sh){ctx.fillStyle='#fff';ctx.fill()}ctx.shadowColor='transparent';ctx.clip()}
  ctx.drawImage(o.img,-w/2,-hh/2,w,hh);ctx.restore();
}
function draw(){
  const W=cv.width,H=cv.height;ctx.fillStyle='#000';ctx.fillRect(0,0,W,H);
  if(S.clips.length&&vid.videoWidth){const {i,off}=locate(S.t);drawClip(i,off)}
  const t=S.t;
  const v2=activeV2(t);if(v2)drawV2(v2);
  for(const o of S.ovs)if(t>=o.s&&t<=o.e&&o.img&&o.img.naturalWidth)drawOv(o,t);
  drawFxs(t);
  for(const x of S.txts)if(t>=x.s&&t<=x.e&&x.t)drawText(x,x.y,x.size/100,x.color,x.bg,x.bgc||'#000000',x.stroke,x.font||S.sfont,x.anim,t,{glow:x.glow,acc:x.acc,ul:x.ul,sh:x.sh});
  for(const x of S.subs)if(t>=x.s&&t<=x.e&&x.t)drawText(x,S.spos,S.ssz/100,S.scol,S.sbgon,S.sbg,S.sstroke,S.sfont,S.sanim,t,{glow:S.sglow,acc:S.sacc,sh:S.sglow?false:true});
}

// ---------- playback ----------
let seeking=false,raf=0,advancing=false,onEnd=()=>{};
async function loadClip(i){
  if(S.cur===i)return;S.cur=i;const c=S.clips[i];const m=media[c.mid];
  if(vid.dataset.mid!==c.mid){vid.dataset.mid=c.mid;vid.src=m.url;await new Promise(r=>{vid.onloadedmetadata=r;vid.onerror=r})}
}
function setClipAudio(c,off){if(!vg)return;const fa=Math.max(0,Math.min(1,c.fi>0?off/c.fi:1,c.fo>0?(dur(c)-off)/c.fo:1));vg.gain.value=c.mute?0:c.vol*fa}
function syncV2(force){
  const v=activeV2(S.t);
  if(!v){if(!vid2.paused)vid2.pause();if(v2g)v2g.gain.value=0;return}
  if(vid2.dataset.mid!==v.mid){vid2.dataset.mid=v.mid;vid2.src=media[v.mid].url;vid2.load()}
  vid2.playbackRate=clamp(v.sp,0.0625,16);
  const want=v.in+(S.t-v.s)*v.sp;
  if(S.playing){if(vid2.paused||Math.abs(vid2.currentTime-want)>0.35||force){try{vid2.currentTime=want}catch(e){}vid2.play().catch(()=>{})}}
  else{if(!vid2.paused)vid2.pause();if(force||Math.abs(vid2.currentTime-want)>0.05){try{vid2.currentTime=want}catch(e){}}}
  if(v2g)v2g.gain.value=v.mute?0:v.vol;
}
function syncAuds(){
  const T=total();let duck=1;
  if(S.master.duck&&S.playing){duck=rms()>0.03?0.3:1}
  if(dk)dk.gain.value+=(duck-dk.gain.value)*0.2;
  for(const a of S.auds){
    const len=audLen(a),t=S.t;const inr=t>=a.start&&t<a.start+len;
    if(!inr||!S.playing){if(!a.el.paused)a.el.pause()}
    else{const want=a.in+(t-a.start);if(a.el.paused||Math.abs(a.el.currentTime-want)>0.35){try{a.el.currentTime=want}catch(e){}a.el.play().catch(()=>{})}}
    if(a.gn){const end=Math.min(a.start+len,Math.max(T,a.start+0.1));const f=Math.min(a.fi>0?clamp((t-a.start)/a.fi,0,1):1,a.fo>0?clamp((end-t)/a.fo,0,1):1);a.gn.gain.value=a.vol*f}
  }
}
async function seekTo(t){
  if(!S.clips.length){S.t=0;draw();updTime();return}
  t=clamp(t,0,Math.max(0,total()-0.001));
  const {i,off}=locate(t);S.t=t;
  await loadClip(i);const c=S.clips[i];
  vid.playbackRate=clamp(spAt(c,tauOfOff(c,off)),0.0625,16);
  const tgt=c.in+tauOfOff(c,off);
  await new Promise(r=>{const f=()=>{vid.removeEventListener('seeked',f);r()};vid.addEventListener('seeked',f);vid.currentTime=tgt;setTimeout(r,800)});
  syncV2(true);draw();syncAuds();updTime();
}
async function play(){
  if(!S.clips.length||S.playing)return;audioInit();if(AC.state==='suspended')await AC.resume();
  if(S.t>=total()-0.05)await seekTo(0);
  S.playing=true;const {i,off}=locate(S.t);await loadClip(i);const c=S.clips[i];
  vid.playbackRate=clamp(spAt(c,tauOfOff(c,off)),0.0625,16);setClipAudio(c,off);
  try{await vid.play()}catch(e){S.playing=false;updTime();return}
  loop();
}
function pause(){S.playing=false;vid.pause();vid2.pause();cancelAnimationFrame(raf);syncAuds();updTime()}
function loop(){
  raf=requestAnimationFrame(loop);if(!S.playing)return;
  const i=S.cur,c=S.clips[i];if(!c)return;
  const tau=vid.currentTime-c.in;
  S.t=startOf(i)+offOfTau(c,tau);
  if(c.ramp)vid.playbackRate=clamp(spAt(c,tau),0.0625,16);
  setClipAudio(c,S.t-startOf(i));
  if(vid.currentTime>=c.out-0.03||vid.ended){
    if(advancing)return;
    if(i>=S.clips.length-1){S.t=total();pause();draw();updTime();onEnd();return}
    advancing=true;capturePrev(i);S.cur=-1;
    (async()=>{await loadClip(i+1);const n=S.clips[i+1];vid.playbackRate=clamp(n.s0,0.0625,16);vid.currentTime=n.in;try{await vid.play()}catch(e){}advancing=false})();
    return;
  }
  syncV2();syncAuds();draw();updTime();
}

// ---------- history (undo / redo) ----------
const hist=[];let hpos=-1,lastSnap='';let restoring=false;
const SKIP=new Set(['img','el','gn']);
function snap(){return JSON.stringify({clips:S.clips,v2:S.v2,ovs:S.ovs,txts:S.txts,subs:S.subs,auds:S.auds,fxs:S.fxs,master:S.master},(k,v)=>SKIP.has(k)?undefined:v)}
let ctimer=0;
function commit(now){clearTimeout(ctimer);const f=()=>{if(restoring)return;const s=snap();if(s===lastSnap)return;lastSnap=s;hist.length=hpos+1;hist.push(s);if(hist.length>80)hist.shift();hpos=hist.length-1;btnHist()};now?f():ctimer=setTimeout(f,250)}
function btnHist(){$('#undo').disabled=hpos<=0;$('#redo').disabled=hpos>=hist.length-1}
function hydrate(){
  S.ovs.forEach(o=>{if(!o.img){const im=new Image();im.onload=()=>draw();im.src=media[o.mid].url;o.img=im}});
  S.auds.forEach(a=>{if(!a.el){a.el=document.createElement('audio');a.el.preload='auto';a.el.src=media[a.mid].url}ensureAudNodes(a)});
}
async function restore(s){
  restoring=true;pause();const o=JSON.parse(s);
  S.clips=o.clips;S.v2=o.v2;S.ovs=o.ovs;S.txts=o.txts;S.subs=o.subs;S.auds=o.auds;S.fxs=o.fxs||[];S.master=o.master;S.sel=Math.min(S.sel,o.clips.length-1);S.sel2=Math.min(S.sel2,o.v2.length-1);
  // old audio elements are gone from snapshot objects; pause any stray
  hydrate();lastSnap=s;S.cur=-1;vid.dataset.mid='';
  renderAll();syncMasterUi();await seekTo(Math.min(S.t,Math.max(0,total()-0.01)));restoring=false;btnHist();
}
$('#undo').onclick=()=>{if(hpos>0){hpos--;restore(hist[hpos])}};
$('#redo').onclick=()=>{if(hpos<hist.length-1){hpos++;restore(hist[hpos])}};
root.addEventListener('change',()=>commit());
root.addEventListener('click',e=>{if(e.target.closest('button'))commit()});

// ---------- helpers for panels ----------
const sl=(lab,p,mn,mx,st,v,u,attr='data-p')=>`<div class="lbl"><span>${lab}</span><span>${v}${u}</span></div><input type="range" ${attr}="${p}" data-u="${u}" min="${mn}" max="${mx}" step="${st}" value="${v}">`;
const chk=(lab,p,v)=>`<label class="chk"><input type="checkbox" data-p="${p}" ${v?'checked':''}> ${lab}</label>`;
const sel=(p,opts,v)=>`<select data-p="${p}">${Object.entries(opts).map(([k,x])=>`<option value="${k}" ${k===v?'selected':''}>${Array.isArray(x)?x[0]:x}</option>`).join('')}</select>`;
function getPath(o,p){return p.split('.').reduce((a,k)=>a&&a[k],o)}
function setPath(o,p,v){const k=p.split('.');const last=k.pop();const t=k.reduce((a,x)=>a[x],o);t[last]=v}
function bind(n,item,after){
  n.querySelectorAll('[data-p]').forEach(r=>{
    r.addEventListener('input',()=>{
      const v=r.type==='checkbox'?r.checked:(r.type==='range'||r.type==='number')?+r.value:r.value;
      setPath(item,r.dataset.p,v);
      if(r.type==='range'){const lb=r.previousElementSibling;if(lb&&lb.lastChild)lb.lastChild.textContent=v+(r.dataset.u||'')}
      if(after)after(r.dataset.p,v);draw();renderTL();updTime();
    });
  });
}

// ---------- V1 clips ----------
async function addFiles(files){
  for(const f of files){
    const mid=regMedia(f,'video');const v=document.createElement('video');v.preload='metadata';v.src=media[mid].url;
    await new Promise(r=>{v.onloadedmetadata=r;v.onerror=r});
    const d=isFinite(v.duration)?v.duration:0;if(!d){alert('الملف ده مش مدعوم: '+f.name);continue}
    S.clips.push({mid,name:f.name,d,in:0,out:d,s0:1,s1:1,ramp:false,vol:1,mute:false,w:v.videoWidth,h:v.videoHeight,filt:filtDef(),fi:0,fo:0,base:baseDef(),kf:[],kfOn:false,ease:true,ck:ckDef(),tr:{type:'none',d:0.6}});
    if(S.clips.length===1){const c=S.clips[0];$('#ratio').value=c.w>c.h*1.2?'16:9':Math.abs(c.w-c.h)<c.h*0.1?'1:1':'9:16';readLook()}
  }
  if(S.sel<0&&S.clips.length)S.sel=0;
  S.cur=-1;renderClips();await seekTo(S.t);commit(true);
}
$('#add').onclick=$('#add2').onclick=()=>$('#file').click();
$('#file').onchange=e=>{const f=[...e.target.files];e.target.value='';addFiles(f)};
const clone=c=>JSON.parse(JSON.stringify(c));
function clipPanel(c,i){
  const l=L(c);
  return `<details open><summary>✂ قص وسرعة</summary>
    ${sl('بداية القص','in',0,c.d,0.1,+c.in.toFixed(1),'s','data-k')}${sl('نهاية القص','out',0,c.d,0.1,+c.out.toFixed(1),'s','data-k')}
    ${sl(c.ramp?'السرعة في البداية':'السرعة','s0',0.1,4,0.05,c.s0,'x','data-k')}
    ${chk('تسارع / تباطؤ تدريجي (Speed ramp)','ramp',c.ramp)}
    ${c.ramp?sl('السرعة في النهاية','s1',0.1,4,0.05,c.s1,'x','data-k'):''}
    <div class="note">${c.ramp?'السرعة بتتغير تدريجياً من البداية للنهاية.':'مدة المقطع بعد القص والسرعة: '+fmt(dur(c))}</div>
  </details>
  <details><summary>🎨 ألوان وفلاتر</summary>
    <div class="lbl"><span>فلتر جاهز</span></div>${sel('filt.p',PRESETS,c.filt.p)}
    ${sl('السطوع','filt.b',30,200,1,c.filt.b,'%')}${sl('التباين','filt.c',30,200,1,c.filt.c,'%')}${sl('التشبع','filt.s',0,250,1,c.filt.s,'%')}${sl('درجة اللون','filt.hue',-180,180,1,c.filt.hue,'°')}${sl('بلور','filt.bl',0,12,0.5,c.filt.bl,'px')}${sl('فينيت (تغميق الأطراف)','filt.vig',0,90,1,c.filt.vig,'%')}
  </details>
  <details><summary>🎥 حركة وكي فريم</summary>
    ${chk('تفعيل الكي فريم (أي تعديل بيتسجل عند المؤشر)','kfOn',c.kfOn)}
    ${chk('حركة ناعمة بين الكي فريمات','ease',c.ease)}
    <div class="kfl">${c.kf.map((k,j)=>`<button data-kfj="${j}">◆ ${k.t.toFixed(1)}s ✕</button>`).join('')}</div>
    ${sl('زوم','zoom',50,400,1,Math.round(vals(c,curOff(i)).zoom),'%','data-kf')}${sl('إزاحة أفقي','px',-100,100,1,Math.round(vals(c,curOff(i)).px),'%','data-kf')}${sl('إزاحة رأسي','py',-100,100,1,Math.round(vals(c,curOff(i)).py),'%','data-kf')}${sl('دوران','rot',-180,180,1,Math.round(vals(c,curOff(i)).rot),'°','data-kf')}${sl('الشفافية','op',0,100,1,Math.round(vals(c,curOff(i)).op),'%','data-kf')}
    <div class="note">مثال: فعل الكي فريم، حط المؤشر في البداية وزوم 100، روح للنهاية وزوم 150 فيحصل زوم تدريجي.</div>
  </details>
  <details><summary>🟩 كروما كي (إزالة الخلفية)</summary>
    ${chk('تفعيل الكروما','ck.on',c.ck.on)}
    <div class="lbl"><span>لون الخلفية</span></div><input type="color" data-p="ck.color" value="${c.ck.color}" style="height:40px;padding:2px">
    ${sl('الحساسية','ck.sim',5,90,1,c.ck.sim,'')}${sl('نعومة الحواف','ck.sm',1,40,1,c.ck.sm,'')}
    <div class="note">الخلفية الشفافة بتبان على اللون الأسود. للدمج مع خلفية تانية حط الفيديو ده في طبقة الفيديو 2 فوق خلفية.</div>
  </details>
  <details><summary>🎥 حركة الكاميرا وتأثيرات</summary>
    ${sl('اهتزاز الكاميرا','shk',0,100,1,c.shk||0,'')}${sl('نبضة زوم عند البداية','pls',0,100,1,c.pls||0,'')}${sl('زوم بطيء للداخل','zin',0,40,1,c.zin||0,'%')}${sl('جليتش عند البداية','glt',0,100,1,c.glt||0,'')}
  </details>
  <details><summary>🔀 انتقال من المقطع اللي قبله وتلاشي</summary>
    ${i>0?`<div class="lbl"><span>نوع الانتقال</span></div>${sel('tr.type',TR,c.tr.type)}${sl('مدة الانتقال','tr.d',0.2,2,0.1,c.tr.d,'s')}`:'<div class="note">الانتقال بيشتغل من المقطع التاني فصاعدا.</div>'}
    ${sl('ظهور تدريجي (بداية)','fi',0,3,0.1,c.fi,'s')}${sl('اختفاء تدريجي (نهاية)','fo',0,3,0.1,c.fo,'s')}
  </details>
  <details><summary>🔊 صوت المقطع</summary>
    ${sl('مستوى الصوت','vol',0,2,0.05,c.vol,'x')}${chk('كتم الصوت','mute',c.mute)}
  </details>
  <div class="row" style="margin-top:8px"><button class="sm" data-a="split">✂ قسم عند المؤشر</button><button class="sm" data-a="dup">نسخ</button></div>`;
}
function renderClips(){
  const box=$('#clips');box.innerHTML='';
  S.clips.forEach((c,i)=>{
    const open=i===S.sel;
    const n=el(`<div class="clip ${open?'sel':''}"><div class="top"><video muted playsinline preload="metadata" src="${media[c.mid].url}#t=0.1"></video>
      <div class="nm"><div>${i+1}. ${esc(c.name)}</div><div class="meta">${fmt(dur(c))} بعد القص${c.ramp?'، تسارع':c.s0!==1?'، '+c.s0+'x':''}</div></div>
      <div style="display:flex;flex-direction:column;gap:4px"><button class="sm" data-a="up">▲</button><button class="sm" data-a="dn">▼</button></div>
      <button class="sm" data-a="del">🗑</button></div>${open?'<div class="cp">'+clipPanel(c,i)+'</div>':''}</div>`);
    n.querySelector('.top').onclick=e=>{if(e.target.dataset.a||e.target.closest('[data-a]'))return;S.sel=S.sel===i&&false?-1:i;renderClips();seekTo(startOf(i)+0.01)};
    n.querySelectorAll('[data-a]').forEach(b=>b.onclick=ev=>{ev.stopPropagation();act(i,b.dataset.a)});
    if(open){
      n.querySelectorAll('input[data-k]').forEach(r=>{
        r.addEventListener('input',()=>{const k=r.dataset.k;let v=+r.value;
          if(k==='in')v=Math.min(v,c.out-0.2);if(k==='out')v=Math.max(v,c.in+0.2);if(k==='in'||k==='out')r.value=v;
          c[k]=v;r.previousElementSibling.lastChild.textContent=v+(r.dataset.u||'');
          n.querySelector('.meta').textContent=fmt(dur(c))+' بعد القص';renderTL();updTime()});
        r.addEventListener('change',()=>{S.cur=-1;seekTo(Math.min(S.t,Math.max(0,total()-0.01)))});
      });
      n.querySelectorAll('input[data-kf]').forEach(r=>r.addEventListener('input',()=>{setKf(c,r.dataset.kf,+r.value,i);r.previousElementSibling.lastChild.textContent=r.value+(r.dataset.u||'');draw();renderTL()}));
      n.querySelectorAll('[data-kfj]').forEach(b=>b.onclick=()=>{c.kf.splice(+b.dataset.kfj,1);renderClips();draw();renderTL()});
      bind(n,c,(p,v)=>{
        if(p==='ramp'){if(v)c.s1=c.s0;renderClips();S.cur=-1;seekTo(S.t)}
        if(p==='kfOn'){if(v&&!c.kf.length){const off=curOff(i);c.kf.push({t:off,...c.base})}renderClips()}
        if(p==='ease'){}
      });
    }
    box.appendChild(n);
  });
  $('#empty').classList.toggle('hide',S.clips.length>0);
  renderTL();updTime();
}
function act(i,a){
  const c=S.clips[i];
  if(a==='del'){S.clips.splice(i,1);S.sel=Math.min(S.sel,S.clips.length-1)}
  if(a==='up'&&i>0){[S.clips[i-1],S.clips[i]]=[S.clips[i],S.clips[i-1]];S.sel=i-1}
  if(a==='dn'&&i<S.clips.length-1){[S.clips[i+1],S.clips[i]]=[S.clips[i],S.clips[i+1]];S.sel=i+1}
  if(a==='dup'){S.clips.splice(i+1,0,clone(c));S.sel=i+1}
  if(a==='split'){const st=startOf(i),off=S.t-st;const tau=tauOfOff(c,off);const p=c.in+tau;
    if(S.t>=st&&p>c.in+0.3&&p<c.out-0.3){const b=clone(c);b.in=p;b.tr={type:'none',d:0.6};if(c.ramp){const sm=spAt(c,tau);b.s0=sm;c.s1=sm}
      b.kf=c.kf.filter(k=>k.t>=off).map(k=>({...k,t:k.t-off}));c.kf=c.kf.filter(k=>k.t<=off);c.out=p;S.clips.splice(i+1,0,b)}else alert('حط المؤشر جوه المقطع ده الأول')}
  S.cur=-1;vid.dataset.mid='';renderClips();seekTo(Math.min(S.t,Math.max(0,total()-0.01)));
}

// ---------- V2 layer ----------
$('#addv2').onclick=()=>$('#v2file').click();
$('#v2file').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return;
  const mid=regMedia(f,'video');const v=document.createElement('video');v.preload='metadata';v.src=media[mid].url;
  await new Promise(r=>{v.onloadedmetadata=r;v.onerror=r});const d=isFinite(v.duration)?v.duration:0;if(!d){alert('الملف مش مدعوم');return}
  S.v2.push({mid,name:f.name,d,s:S.t,in:0,out:d,sp:1,vol:0,mute:true,x:50,y:50,w:100,rot:0,op:100,blend:'source-over',ck:ckDef()});
  S.sel2=S.v2.length-1;renderV2();syncV2(true);draw();commit(true);
};
const OVAN={none:'بدون',pop:'نبضة',slide:'سحب من الجنب',drop:'نزول من فوق',spin:'لف ودخول'};
const BLEND={'source-over':'عادي',screen:'سكرين',multiply:'ضرب',overlay:'أوفرلاي','lighten':'أفتح','darken':'أغمق'};
function renderV2(){
  const box=$('#v2list');box.innerHTML='';
  S.v2.forEach((v,i)=>{
    const open=i===S.sel2;
    const n=el(`<div class="clip ${open?'sel':''}"><div class="top"><div class="nm"><div>${i+1}. ${esc(v.name)}</div><div class="meta">${fmt(v2dur(v))} من ${fmt(v.s)}</div></div><button class="sm" data-a="del">🗑</button></div>
    ${open?`<div class="cp">
      ${sl('بداية على التايم لاين','s',0,Math.max(10,tmax()),0.1,+v.s.toFixed(1),'s')}
      ${sl('بداية القص','in',0,v.d,0.1,+v.in.toFixed(1),'s')}${sl('نهاية القص','out',0,v.d,0.1,+v.out.toFixed(1),'s')}
      ${sl('السرعة','sp',0.25,4,0.05,v.sp,'x')}
      ${chk('كتم صوته','mute',v.mute)}${sl('مستوى الصوت','vol',0,2,0.05,v.vol,'x')}
      ${sl('الحجم','w',5,150,1,v.w,'%')}${sl('أفقي','x',-20,120,1,v.x,'%')}${sl('رأسي','y',-20,120,1,v.y,'%')}${sl('دوران','rot',-180,180,1,v.rot,'°')}${sl('الشفافية','op',0,100,1,v.op,'%')}
      <div class="lbl"><span>طريقة الدمج</span></div>${sel('blend',BLEND,v.blend)}
      <details open><summary>🟩 كروما كي</summary>${chk('تفعيل الكروما','ck.on',v.ck.on)}<div class="lbl"><span>لون الخلفية</span></div><input type="color" data-p="ck.color" value="${v.ck.color}" style="height:40px;padding:2px">${sl('الحساسية','ck.sim',5,90,1,v.ck.sim,'')}${sl('نعومة الحواف','ck.sm',1,40,1,v.ck.sm,'')}</details>
    </div>`:''}</div>`);
    n.querySelector('.top').onclick=e=>{if(e.target.closest('[data-a]'))return;S.sel2=i;renderV2()};
    n.querySelector('[data-a]').onclick=ev=>{ev.stopPropagation();S.v2.splice(i,1);S.sel2=Math.min(S.sel2,S.v2.length-1);vid2.dataset.mid='';renderV2();syncV2(true);draw()};
    if(open)bind(n,v,(p)=>{n.querySelector('.meta').textContent=fmt(v2dur(v))+' من '+fmt(v.s);if(p==='s'||p==='in'||p==='out'||p==='sp')syncV2(true)});
    box.appendChild(n);
  });
  renderTL();
}

// ---------- subtitles / texts ----------
function renderList(arr,box,kind){
  box.innerHTML='';arr.sort((a,b)=>a.s-b.s);
  arr.forEach((x,i)=>{
    const n=el(`<div class="sub"><input type="number" step="0.1" value="${x.s.toFixed(1)}"><input type="number" step="0.1" value="${x.e.toFixed(1)}"><input type="text" value=""><button class="sm" style="padding:4px">🗑</button></div>`);
    const [a,b,t]=n.querySelectorAll('input');t.value=x.t;
    a.onchange=()=>{x.s=+a.value;draw();renderTL()};b.onchange=()=>{x.e=+b.value;draw();renderTL()};t.oninput=()=>{x.t=t.value;draw();renderTL()};
    n.querySelector('button').onclick=()=>{arr.splice(i,1);renderList(arr,box,kind);draw()};
    t.onfocus=()=>{if(!S.playing)seekTo(x.s+0.4)};
    box.appendChild(n);
    if(kind==='t'){
      const st=el(`<div style="margin-bottom:12px"><div class="row" style="align-items:center"><input type="color" value="${x.color}" style="height:36px;padding:2px;flex:none;width:54px"><input type="range" min="60" max="300" value="${x.size}"><input type="range" min="8" max="95" value="${x.y}"></div>
        <div class="row" style="margin-top:6px"><select>${Object.keys(TXA).map(k=>`<option value="${k}" ${x.anim===k?'selected':''}>${TXA[k]}</option>`).join('')}</select>
        <label class="chk" style="flex:none"><input type="checkbox" ${x.bg?'checked':''}> خلفية</label><label class="chk" style="flex:none"><input type="checkbox" ${x.stroke?'checked':''}> حدود</label></div><div class="row" style="margin-top:6px"><input type="color" data-k="acc" value="${x.acc||'#ffe600'}" style="height:32px;padding:2px;flex:none;width:44px"><label class="chk" style="flex:none"><input type="checkbox" data-k="glow" ${x.glow?'checked':''}> توهج</label><label class="chk" style="flex:none"><input type="checkbox" data-k="sh" ${x.sh?'checked':''}> ظل</label><label class="chk" style="flex:none"><input type="checkbox" data-k="ul" ${x.ul?'checked':''}> خط تحت</label></div><div class="note" style="margin:2px 0">حط نجمة حوالين الكلمة (*كلمة*) علشان تتلون باللون اللي فوق.</div></div>`);
      st.querySelectorAll('[data-k]').forEach(q=>{q.oninput=()=>{x[q.dataset.k]=q.type==='checkbox'?q.checked:q.value;draw()}});
      const [cc,ss,yy]=st.querySelectorAll('input:not([type=checkbox]):not([data-k])');const an=st.querySelector('select');const [bg,sk]=st.querySelectorAll('input[type=checkbox]:not([data-k])');
      cc.oninput=()=>{x.color=cc.value;draw()};ss.oninput=()=>{x.size=+ss.value;draw()};yy.oninput=()=>{x.y=+yy.value;draw()};an.onchange=()=>{x.anim=an.value;draw()};bg.onchange=()=>{x.bg=bg.checked;draw()};sk.onchange=()=>{x.stroke=sk.checked;draw()};
      box.appendChild(st);
    }
  });
  renderTL();
}
const rs=()=>renderList(S.subs,$('#subs'),'s'),rt=()=>renderList(S.txts,$('#txts'),'t');
$('#addsub').onclick=()=>{S.subs.push({s:S.t,e:S.t+2.5,t:'نص الترجمة'});rs();draw()};
$('#clrsub').onclick=()=>{S.subs.length=0;rs();draw()};
const TXP={kin:{color:'#ffffff',acc:'#ff3b14',size:170,y:50,anim:'blurin',bg:false,stroke:false,ul:true,sh:true},neon:{color:'#ffe600',acc:'#ffe600',size:190,y:50,anim:'glitch',bg:false,stroke:true,glow:true},lines:{color:'#ffffff',acc:'#ffd23f',size:105,y:62,anim:'wordup',bg:false,stroke:false,sh:true},count:{color:'#ffffff',acc:'#ffffff',size:300,y:50,anim:'count',bg:false,stroke:false,sh:true},stretch:{color:'#111111',acc:'#ff3b14',size:180,y:50,anim:'kashida',bg:false,stroke:false}};
$('#addtxt').onclick=()=>{const v=$('#ttxt').value.trim();if(!v)return;S.txts.push({s:S.t,e:S.t+3,t:v,size:130,color:'#ffffff',y:30,anim:'pop',bg:true,stroke:false,...(TXP[$('#tpreset').value]||{})});$('#ttxt').value='';rt();draw()};
$$('#tabs button').forEach(b=>b.onclick=()=>{$$('#tabs button').forEach(x=>x.classList.toggle('on',x===b));['sub','txt','lay','aud','look','fx','lib','qt'].forEach(k=>$('#p-'+k).classList.toggle('hide',k!==b.dataset.t))});
const tsf=t=>{const ms=Math.round(t*1000);const p=(n,l=2)=>String(n).padStart(l,'0');return `${p(Math.floor(ms/3600000))}:${p(Math.floor(ms/60000)%60)}:${p(Math.floor(ms/1000)%60)},${p(ms%1000,3)}`};
$('#srtb').onclick=()=>{const b=$('#srtbox');b.value=[...S.subs].sort((a,b)=>a.s-b.s).map((x,i)=>`${i+1}\n${tsf(x.s)} --> ${tsf(x.e)}\n${x.t.replace(/\*/g,'')}\n`).join('\n');b.classList.toggle('hide');b.select()};

// ---------- overlays (images) ----------
$('#addov').onclick=()=>$('#imgfile').click();
$('#imgfile').onchange=e=>{const f=e.target.files[0];e.target.value='';if(!f)return;const mid=regMedia(f,'image');const img=new Image();
  img.onload=()=>{S.ovs.push({mid,name:f.name,img,s:S.t,e:Math.max(S.t+3,total()),x:85,y:12,w:22,rot:0,op:100,blend:'source-over'});rov();draw();commit(true)};img.src=media[mid].url};
function rov(){const box=$('#ovs');box.innerHTML='';S.ovs.forEach((o,i)=>{
  const n=el(`<div class="ov"><div class="row" style="align-items:center"><div class="nm" style="font-size:13px;flex:2;overflow:hidden;white-space:nowrap;text-overflow:ellipsis">${esc(o.name)}</div><button class="sm" style="flex:none">🗑</button></div>
  <div class="row"><div><div class="lbl"><span>من</span></div><input type="number" step="0.1" value="${o.s.toFixed(1)}"></div><div><div class="lbl"><span>إلى</span></div><input type="number" step="0.1" value="${o.e.toFixed(1)}"></div></div>
  ${sl('أفقي','x',-20,120,1,o.x,'%')}${sl('رأسي','y',-20,120,1,o.y,'%')}${sl('الحجم','w',3,150,1,o.w,'%')}${sl('دوران','rot',-180,180,1,o.rot,'°')}${sl('الشفافية','op',0,100,1,o.op,'%')}
  <div class="lbl"><span>طريقة الدمج</span></div>${sel('blend',BLEND,o.blend)}<div class="lbl"><span>حركة الدخول</span></div>${sel('an',OVAN,o.an||'none')}${sl('تدوير الحواف','rd',0,50,1,o.rd||0,'%')}${chk('ظل','sh',o.sh)}</div>`);
  const [a,b]=n.querySelectorAll('input[type=number]');a.onchange=()=>{o.s=+a.value;draw();renderTL()};b.onchange=()=>{o.e=+b.value;draw();renderTL()};
  bind(n,o);n.querySelector('button').onclick=()=>{S.ovs.splice(i,1);rov();draw()};box.appendChild(n)});renderTL()}

// ---------- audio tracks ----------
$('#addmus').onclick=()=>$('#musfile').click();
$('#musfile').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;const mid=regMedia(f,'audio');const a=document.createElement('audio');a.preload='auto';a.src=media[mid].url;
  await new Promise(r=>{a.onloadedmetadata=r;a.onerror=r});const d=isFinite(a.duration)?a.duration:0;if(!d){alert('الملف الصوتي ده مش مدعوم');return}
  const it={mid,name:f.name,d,start:S.auds.length?S.t:0,in:0,out:d,vol:0.5,fi:0,fo:1.5,el:a};S.auds.push(it);ensureAudNodes(it);rau();commit(true)};
function rau(){const box=$('#auds');box.innerHTML='';S.auds.forEach((a,i)=>{
  const n=el(`<div class="ov"><div class="row" style="align-items:center"><div class="nm" style="font-size:13px;flex:2;overflow:hidden;white-space:nowrap;text-overflow:ellipsis">♪ ${esc(a.name)}</div><button class="sm" style="flex:none">🗑</button></div>
  ${sl('بداية على التايم لاين','start',0,Math.max(10,tmax()),0.1,+a.start.toFixed(1),'s')}${sl('بداية القص','in',0,a.d,0.1,+a.in.toFixed(1),'s')}${sl('نهاية القص','out',0,a.d,0.1,+a.out.toFixed(1),'s')}
  ${sl('مستوى الصوت','vol',0,1.5,0.05,a.vol,'x')}${sl('ظهور تدريجي','fi',0,6,0.1,a.fi,'s')}${sl('تلاشي في النهاية','fo',0,6,0.1,a.fo,'s')}</div>`);
  bind(n,a);n.querySelector('button').onclick=()=>{a.el.pause();S.auds.splice(i,1);rau();renderTL()};box.appendChild(n)});renderTL()}
function syncMasterUi(){$('#voice').checked=S.master.voice;$('#duck').checked=S.master.duck;$('#bass').value=S.master.vb;$('#treb').value=S.master.vt;$('#mvol').value=S.master.vol;$('#bsv').textContent=S.master.vb;$('#trv').textContent=S.master.vt;$('#mvv').textContent=Math.round(S.master.vol*100)+'%';applyMaster()}
$('#voice').onchange=e=>{S.master.voice=e.target.checked;applyMaster()};
$('#duck').onchange=e=>{S.master.duck=e.target.checked};
$('#bass').oninput=e=>{S.master.vb=+e.target.value;$('#bsv').textContent=e.target.value;applyMaster()};
$('#treb').oninput=e=>{S.master.vt=+e.target.value;$('#trv').textContent=e.target.value;applyMaster()};
$('#mvol').oninput=e=>{S.master.vol=+e.target.value;$('#mvv').textContent=Math.round(e.target.value*100)+'%';applyMaster()};

// ---------- look ----------
function size(){const [a,b]=S.ratio.split(':').map(Number);let w,h;if(a>=b){h=S.h;w=Math.round(h*a/b)}else{w=S.h;h=Math.round(w*b/a)}return[w&~1,h&~1]}
function readLook(){S.ratio=$('#ratio').value;S.h=+$('#qual').value;S.fit=$('#fit').value;S.ssz=+$('#ssz').value;S.spos=+$('#spos').value;S.scol=$('#scol').value;S.sbg=$('#sbg').value;S.sbgon=$('#sbgon').checked;S.sstroke=$('#sstroke').checked;S.sfont=$('#sfont').value;S.sanim=$('#sanim').value;S.sglow=$('#sglow').checked;S.sacc=$('#sacc').value;S.shl=$('#shl').checked;
  $('#ssv').textContent=S.ssz+'%';$('#spv').textContent=S.spos+'%';const [w,h]=size();if(cv.width!==w||cv.height!==h){cv.width=w;cv.height=h}draw()}
['ratio','qual','fit','ssz','spos','scol','sbg','sbgon','sstroke','sfont','sanim','sglow','sacc','shl'].forEach(id=>$('#'+id).addEventListener('input',readLook));

// ---------- timeline ----------
function tmax(){return Math.max(total(),...S.v2.map(v=>v.s+v2dur(v)),...S.auds.map(a=>a.start+audLen(a)),...S.ovs.map(o=>o.e),...S.fxs.map(o=>o.e),...S.subs.map(x=>x.e),...S.txts.map(x=>x.e),1)}
function renderTL(){
  const tl=$('#tl'),w=$('#tlw');if(!tl)return;const T=tmax(),pps=S.pps;
  tl.style.width=Math.max(w.clientWidth,T*pps+30)+'px';tl.innerHTML='';
  const nsf=S.auds.filter(x=>x.sfx).length,lanes=Math.max(1,S.auds.length-nsf+(nsf?1:0));tl.style.height=(202+lanes*28)+'px';
  const ru=document.createElement('div');ru.className='ruler';ru.id='ruler';const step=pps>=50?1:pps>=20?2:pps>=10?5:10;
  for(let s=0;s<=T;s+=step){const i=document.createElement('i');i.style.left=(s*pps)+'px';i.textContent=fmt(s);ru.appendChild(i)}tl.appendChild(ru);
  const add=(cls,s,e,txt,top,it,kind)=>{const b=document.createElement('div');b.className='blk '+cls;b.style.left=(s*pps)+'px';b.style.width=Math.max(8,(e-s)*pps-2)+'px';b.style.top=top+'px';b.textContent=txt;b._it=it;b._k=kind;tl.appendChild(b);return b};
  S.clips.forEach((c,i)=>{const s=startOf(i);const b=add('v'+(i===S.sel?' sel':''),s,s+dur(c),(i+1)+'. '+c.name,22,c,'clip');b._i=i;
    if(c.kfOn)c.kf.forEach(k=>{const m=document.createElement('span');m.className='kfm';m.style.left=(k.t*pps)+'px';m.textContent='◆';b.appendChild(m)})});
  S.v2.forEach(v=>add('v2',v.s,v.s+v2dur(v),v.name,66,v,'v2'));
  S.txts.forEach(x=>add('t',x.s,x.e,x.t,92,x,'se'));
  S.subs.forEach(x=>add('s',x.s,x.e,x.t,118,x,'se'));
  S.ovs.forEach(o=>add('o',o.s,o.e,o.name,144,o,'se'));
  S.fxs.forEach(x=>add('fx',x.s,x.e,(FXK[x.kind]||['fx'])[0],170,x,'se'));
  {let ln=0;const sl0=S.auds.filter(x=>!x.sfx).length;S.auds.forEach(a=>{if(a.sfx)add('m',a.start,a.start+audLen(a),'🔊',196+sl0*28,a,'aud');else add('m',a.start,a.start+audLen(a),'♪ '+a.name,196+(ln++)*28,a,'aud')})}
  const ph=document.createElement('div');ph.id='ph';ph.style.top='0';tl.appendChild(ph);movePh();
}
function movePh(){const ph=$('#ph');if(!ph)return;const x=S.t*S.pps;ph.style.left=x+'px';const w=$('#tlw');if(S.playing&&(x<w.scrollLeft||x>w.scrollLeft+w.clientWidth-20))w.scrollLeft=Math.max(0,x-w.clientWidth/2)}
{
  const tl=$('#tl');let drag=null,rdrag=false;
  const tpos=e=>{const r=tl.getBoundingClientRect();return Math.max(0,(e.clientX-r.left)/S.pps)};
  tl.addEventListener('pointerdown',e=>{
    const b=e.target.closest('.blk');
    if(e.target.closest('#ruler')){rdrag=true;tl.setPointerCapture(e.pointerId);pause();seekTo(Math.min(tpos(e),total()));return}
    if(!b)return;
    if(b._k==='clip'){S.sel=b._i;renderClips();seekTo(startOf(b._i)+0.01);return}
    const r=b.getBoundingClientRect();const x=e.clientX-r.left;const mode=x<12?'l':x>r.width-12?'r':'mv';
    drag={b,it:b._it,k:b._k,mode,x0:e.clientX,o:JSON.parse(JSON.stringify(b._it,(k,v)=>SKIP.has(k)?undefined:v))};tl.setPointerCapture(e.pointerId);
  });
  tl.addEventListener('pointermove',e=>{
    if(rdrag){seekTo(Math.min(tpos(e),total()));return}
    if(!drag)return;const dt=Math.round((e.clientX-drag.x0)/S.pps*10)/10;const {it,o,k,mode}=drag;
    if(k==='se'){const len=o.e-o.s;if(mode==='mv'){it.s=Math.max(0,o.s+dt);it.e=it.s+len}else if(mode==='l')it.s=clamp(o.s+dt,0,o.e-0.2);else it.e=Math.max(o.s+0.2,o.e+dt)}
    else if(k==='v2'){const sp=o.sp;if(mode==='mv')it.s=Math.max(0,o.s+dt);else if(mode==='l'){const d=clamp(dt,-o.in/1,(o.out-o.in)/sp-0.2);it.in=o.in+d*sp;it.s=o.s+d}else it.out=clamp(o.out+dt*sp,o.in+0.2,o.d)}
    else if(k==='aud'){if(mode==='mv')it.start=Math.max(0,o.start+dt);else if(mode==='l'){const d=clamp(dt,-o.in,o.out-o.in-0.2);it.in=o.in+d;it.start=o.start+d}else it.out=clamp(o.out+dt,o.in+0.2,o.d)}
    renderTL();draw();
  });
  const up=()=>{if(rdrag){rdrag=false;return}if(drag){const k=drag.k;drag=null;if(k==='se'){rs();rt();rov();rfx()}if(k==='v2'){renderV2();syncV2(true)}if(k==='aud')rau();draw();commit(true)}};
  tl.addEventListener('pointerup',up);tl.addEventListener('pointercancel',up);
  $('#zi').onclick=()=>{S.pps=Math.min(200,S.pps*1.4);renderTL()};$('#zo').onclick=()=>{S.pps=Math.max(6,S.pps/1.4);renderTL()};
}
function updTime(){const T=total();movePh();$('#time').textContent=fmt(S.t)+' / '+fmt(T);if(!seeking)$('#seek').value=T?Math.round(S.t/T*1000):0;$('#play').textContent=S.playing?'⏸':'▶';
  if(!S.playing)syncKfUi()}
function syncKfUi(){
  const i=S.sel;const c=S.clips[i];if(!c||!c.kfOn)return;const v=vals(c,curOff(i));
  $$('#clips input[data-kf]').forEach(r=>{if(root.activeElement===r||document.activeElement===r)return;const k=r.dataset.kf;r.value=v[k];const lb=r.previousElementSibling;if(lb&&lb.lastChild)lb.lastChild.textContent=Math.round(v[k])+(r.dataset.u||'')});
}
$('#play').onclick=()=>S.playing?pause():play();
$('#seek').oninput=async e=>{seeking=true;const was=S.playing;if(was)pause();await seekTo(+e.target.value/1000*total());seeking=false;if(was)play()};
$('#seek').onchange=()=>{seeking=false};

// ---------- auto subtitles ----------
let asr=null,asrName='';
function wav(pcm,sr){const n=pcm.length,b=new ArrayBuffer(44+n*2),v=new DataView(b);const w=(o,s)=>{for(let i=0;i<s.length;i++)v.setUint8(o+i,s.charCodeAt(i))};
  w(0,'RIFF');v.setUint32(4,36+n*2,true);w(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,sr,true);v.setUint32(28,sr*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);w(36,'data');v.setUint32(40,n*2,true);
  for(let i=0;i<n;i++){const s=Math.max(-1,Math.min(1,pcm[i]));v.setInt16(44+i*2,s<0?s*0x8000:s*0x7fff,true)}return new Blob([b],{type:'audio/wav'})}
async function decodeSlice(c){
  const ab0=await media[c.mid].file.arrayBuffer();const tmp=new (window.AudioContext||window.webkitAudioContext)();
  const ab=await tmp.decodeAudioData(ab0);tmp.close();const sr=16000,len=Math.ceil(L(c)*sr);
  const off=new OfflineAudioContext(1,len,sr);const s=off.createBufferSource();s.buffer=ab;s.connect(off.destination);s.start(0,c.in,L(c));
  return (await off.startRendering()).getChannelData(0);
}
function engUi(){const o=$('#eng').value==='openai';$('#keyrow').classList.toggle('hide',!o);$('#model').classList.toggle('hide',o)}
$('#eng').onchange=engUi;
if(!B)$('#eng').value='openai';
engUi();
if(B){const k=$('#akey');k.value=B.getKey()||'';k.addEventListener('input',()=>B.setKey(k.value))}
$('#auto').onclick=async()=>{
  if(!S.clips.length){alert('ضيف فيديو الأول');return}
  const eng=$('#eng').value;const stat=$('#astat'),bar=$('#abar'),fill=bar.firstElementChild;bar.classList.remove('hide');fill.style.width='3%';
  const key=$('#akey').value.trim();if(eng==='openai'&&!key){alert('حط مفتاح OpenAI الأول');return}
  $('#auto').disabled=true;
  try{
    const lang=$('#lang').value;const out=[];const SR=16000;
    if(eng==='local'){
      const name=$('#model').value;
      if(!asr||asrName!==name){
        stat.textContent='بنحمل موديل الذكاء الاصطناعي (أول مرة بس، محتاج نت)...';
        const tf=await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.0.2');
        asr=await tf.pipeline('automatic-speech-recognition',name,{progress_callback:p=>{if(p.status==='progress')fill.style.width=Math.max(3,Math.min(40,p.progress*.4))+'%'}});asrName=name;
      }
    }
    for(let i=0;i<S.clips.length;i++){
      const c=S.clips[i];stat.textContent=`بنجهز صوت المقطع ${i+1} من ${S.clips.length}...`;
      const pcm=await decodeSlice(c);const base=startOf(i);fill.style.width=(40+55*i/S.clips.length)+'%';stat.textContent=`بنكتب الترجمة للمقطع ${i+1} من ${S.clips.length}...`;
      const push=(a,b,txt)=>{txt=(txt||'').trim();if(S.shl&&txt.split(/\s+/).length>2){const ws=txt.split(/\s+/);let bi=0;ws.forEach((w,i)=>{if(w.length>ws[bi].length)bi=i});ws[bi]='*'+ws[bi]+'*';txt=ws.join(' ')}if(txt)out.push({s:base+offOfTau(c,a),e:base+offOfTau(c,Math.max(b,a+0.4)),t:txt})};
      if(eng==='local'){
        const opts={return_timestamps:true,chunk_length_s:30,stride_length_s:5,task:'transcribe'};if(lang)opts.language=lang==='ar'?'arabic':lang==='en'?'english':lang;
        const r=await asr(pcm,opts);for(const ch of (r.chunks||[])){const [a,b]=ch.timestamp;push(a,b==null?a+2:b,ch.text)}
      }else{
        const CH=600*SR;
        for(let o=0;o<pcm.length;o+=CH){
          const fd=new FormData();fd.append('file',wav(pcm.subarray(o,o+CH),SR),'a.wav');fd.append('model','whisper-1');fd.append('response_format','verbose_json');fd.append('timestamp_granularities[]','segment');if(lang)fd.append('language',lang);
          const r=await fetch('https://api.openai.com/v1/audio/transcriptions',{method:'POST',headers:{Authorization:'Bearer '+key},body:fd});
          if(!r.ok){throw new Error(r.status+' '+(await r.text()).slice(0,160))}
          const j=await r.json();const so=o/SR;for(const sg of (j.segments||[]))push(so+sg.start,so+sg.end,sg.text);
        }
      }
    }
    S.subs=out;rs();draw();fill.style.width='100%';stat.textContent=`تم، طلع ${out.length} سطر. راجعهم وعدل أي كلمة غلط من القايمة.`;commit(true);
  }catch(e){console.error(e);stat.textContent='حصلت مشكلة في الترجمة التلقائية: '+(e.message||e)+(eng==='local'?' (جرب موديل أخف أو اتأكد إن النت شغال أول مرة)':'')}
  $('#auto').disabled=false;
};

// ---------- export ----------
let rec=null,chunks=[],cancelled=false;
function pickMime(){const c=['video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/mp4','video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'];return c.find(m=>window.MediaRecorder&&MediaRecorder.isTypeSupported(m))||''}
$('#exp').onclick=async()=>{
  if(!S.clips.length){alert('ضيف فيديو الأول');return}
  if(!window.MediaRecorder){alert('المتصفح ده مش بيدعم التصدير.');return}
  pause();audioInit();await AC.resume();readLook();
  const mime=pickMime();cancelled=false;chunks=[];S.exporting=true;
  $('#outCard').classList.add('hide');$('#expCard').classList.remove('hide');$('#exp').disabled=true;
  let wl;try{wl=await navigator.wakeLock?.request('screen')}catch(e){}
  S.cur=-1;vid.dataset.mid='';await seekTo(0);
  const stream=cv.captureStream(30);dest.stream.getAudioTracks().forEach(t=>stream.addTrack(t));
  mix.disconnect(AC.destination);
  rec=new MediaRecorder(stream,{mimeType:mime||undefined,videoBitsPerSecond:S.h>=1080?10e6:S.h>=720?6e6:3e6,audioBitsPerSecond:160000});
  rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
  const done=new Promise(r=>rec.onstop=r);rec.start(500);
  const T=total();const tick=setInterval(()=>{const p=Math.min(100,Math.round(S.t/T*100));$('#expPct').textContent=p+'%';$('#expBar').style.width=p+'%'},300);
  onEnd=()=>setTimeout(()=>rec&&rec.state!=='inactive'&&rec.stop(),400);
  await play();
  $('#cancelExp').onclick=()=>{cancelled=true;pause();rec.state!=='inactive'&&rec.stop()};
  await done;clearInterval(tick);onEnd=()=>{};
  mix.connect(AC.destination);try{wl&&wl.release()}catch(e){}
  S.exporting=false;$('#exp').disabled=false;$('#expCard').classList.add('hide');
  if(cancelled)return;
  const type=(rec.mimeType||mime||'video/webm').split(';')[0];const ext=type.includes('mp4')?'mp4':'webm';
  const blob=new Blob(chunks,{type});const url=URL.createObjectURL(blob);
  $('#outv').src=url;$('#dl').href=url;$('#dl').download='cutroom-video.'+ext;
  $('#dl').textContent='⬇ تحميل الفيديو ('+ext.toUpperCase()+'، '+(blob.size/1048576).toFixed(1)+' MB)';
  $('#outCard').classList.remove('hide');$('#outCard').scrollIntoView({behavior:'smooth'});
};
if(B){
  const a=$('#dl');
  a.addEventListener('click',async e=>{
    e.preventDefault();const old=a.textContent;a.textContent='جاري الحفظ...';
    try{
      const blob=await (await fetch(a.href)).blob();
      if(!B.begin(a.download||'cutroom.mp4',blob.type||'video/mp4'))throw new Error('begin');
      const CH=768*1024;
      for(let i=0;i<blob.size;i+=CH){
        const d=await new Promise(r=>{const f=new FileReader();f.onload=()=>r(f.result);f.readAsDataURL(blob.slice(i,i+CH))});
        if(!B.append(d.split(',')[1]))throw new Error('append');
      }
      B.finish();a.textContent='✅ اتحفظ في المعرض (Movies/CutRoom)';
    }catch(err){a.textContent='فشل الحفظ: '+err.message}
    setTimeout(()=>{a.textContent=old},4000);
  });
}

// ---------- stickers + synthesized sound effects ----------
const EMOJIS=['🔥','⭐','💥','✅','❤️','👍','😂','💰','🎉','⚡','📌','🚀'];
async function addEmoji(em){
  const c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d');g.font='200px "Apple Color Emoji","Noto Color Emoji","Segoe UI Emoji",sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(em,128,140);
  const blob=await new Promise(r=>c.toBlob(r,'image/png'));const f=new File([blob],'sticker-'+em+'.png',{type:'image/png'});
  const mid=regMedia(f,'image');const img=new Image();await new Promise(r=>{img.onload=r;img.src=media[mid].url});
  return {mid,name:'ستيكر '+em,img,s:S.t,e:S.t+2.5,x:75,y:25,w:20,rot:-10,op:100,blend:'source-over',an:'pop',sh:true,rd:0};
}
$('#stk').innerHTML=EMOJIS.map(e=>`<button class="sm" data-e="${e}" style="font-size:20px;flex:none;min-width:44px">${e}</button>`).join('');
$('#stk').onclick=async e=>{const b=e.target.closest('[data-e]');if(!b)return;S.ovs.push(await addEmoji(b.dataset.e));rov();draw();commit(true)};
const SR_=22050;
function sfxPcm(kind){
  const dur_={whoosh:0.7,pop:0.18,click:0.06,ding:1.1,riser:1.6,impact:0.9}[kind],n=Math.floor(dur_*SR_),o=new Float32Array(n);let lp=0,ph=0;
  for(let i=0;i<n;i++){const t=i/SR_,u=t/dur_;let v=0;
    if(kind==='whoosh'){const env=Math.sin(Math.PI*Math.pow(u,0.8));const cut=0.03+0.5*Math.sin(Math.PI*u);lp+=(Math.random()*2-1-lp)*cut;v=lp*env*2.2}
    else if(kind==='pop'){const f=900*Math.exp(-t*18)+180;ph+=2*Math.PI*f/SR_;v=Math.sin(ph)*Math.exp(-t*22)*0.9}
    else if(kind==='click'){v=(Math.random()*2-1)*Math.exp(-t*140)*0.8}
    else if(kind==='ding'){v=(Math.sin(2*Math.PI*1318*t)+0.5*Math.sin(2*Math.PI*2637*t))*Math.exp(-t*4.5)*0.35}
    else if(kind==='riser'){const f=200+1800*u*u;ph+=2*Math.PI*f/SR_;lp+=(Math.random()*2-1-lp)*(0.05+0.5*u);v=(0.35*Math.sin(ph)+lp)*Math.pow(u,1.5)*(u>0.97?(1-u)/0.03:1)}
    else if(kind==='impact'){const f=90*Math.exp(-t*3)+38;ph+=2*Math.PI*f/SR_;lp+=(Math.random()*2-1-lp)*0.2;v=(Math.sin(ph)*0.95+lp*0.5*Math.exp(-t*20))*Math.exp(-t*4)}
    o[i]=Math.max(-1,Math.min(1,v))}
  return o}
const sfxMid={};
async function addSfx(kind,start,vol){
  if(!sfxMid[kind]){const f=new File([wav(sfxPcm(kind),SR_)],kind+'.wav',{type:'audio/wav'});sfxMid[kind]={mid:regMedia(f,'audio'),d:sfxPcm(kind).length/SR_}}
  const m=sfxMid[kind];const a=document.createElement('audio');a.preload='auto';a.src=media[m.mid].url;
  const it={mid:m.mid,name:'sfx '+kind,sfx:true,d:m.d,start:Math.max(0,start),in:0,out:m.d,vol:vol==null?0.8:vol,fi:0,fo:0,el:a};S.auds.push(it);ensureAudNodes(it);return it}
$('#sfxrow').onclick=async e=>{const b=e.target.closest('[data-s]');if(!b)return;await addSfx(b.dataset.s,S.t);rau();commit(true)};

// ---------- AI auto-edit (on-device, no network, no key) ----------
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let refFile=null,rawFiles=[],aiBusy=false;
const aiSt=m=>{$('#aistat').textContent=m};
const aiBar=p=>{const b=$('#aibar');b.classList.remove('hide');b.firstElementChild.style.width=Math.round(p)+'%'};
async function vmeta(f){const mid=regMedia(f,'video');const v=document.createElement('video');v.preload='auto';v.muted=true;v.playsInline=true;v.src=media[mid].url;
  await new Promise(r=>{v.onloadedmetadata=r;v.onerror=r});return{mid,v,d:isFinite(v.duration)?v.duration:0,name:f.name}}
function seekV(v,t){return new Promise(r=>{let done=false;const f=()=>{if(done)return;done=true;v.removeEventListener('seeked',f);r()};v.addEventListener('seeked',f);setTimeout(f,2000);v.currentTime=Math.min(Math.max(0,t),Math.max(0,(v.duration||t)-0.05))})}
const SW=32,SH=18;const sc=document.createElement('canvas');sc.width=SW;sc.height=SH;const sx=sc.getContext('2d',{willReadFrequently:true});
async function sampleVideo(v,times,onp){const out=[];
  for(let k=0;k<times.length;k++){await seekV(v,times[k]);sx.drawImage(v,0,0,SW,SH);out.push({t:times[k],d:new Uint8ClampedArray(sx.getImageData(0,0,SW,SH).data)});if(onp&&k%6===0)onp(k/times.length)}
  return out}
function frameStats(d){let n=0,ys=0,yq=0,sat=0,rb=0,cs=0,cn=0,ks=0,kn=0;
  for(let y=0;y<SH;y++)for(let x=0;x<SW;x++){const i=(y*SW+x)*4,r=d[i],g=d[i+1],b=d[i+2];const Y=.299*r+.587*g+.114*b;const mx=Math.max(r,g,b),mn=Math.min(r,g,b);
    n++;ys+=Y;yq+=Y*Y;sat+=mx?(mx-mn)/mx:0;rb+=r-b;
    const edge=x<5||x>SW-6||y<3||y>SH-4;if(edge){ks+=Y;kn++}else{cs+=Y;cn++}}
  const L=ys/n;return{L,sd:Math.sqrt(Math.max(0,yq/n-L*L)),sat:sat/n,rb:rb/n,vig:cs/cn-ks/kn}}
function aggStats(fr){const a={L:0,sd:0,sat:0,rb:0,vig:0};if(!fr.length)return{L:110,sd:50,sat:.3,rb:0,vig:0};
  for(const f of fr){const s=frameStats(f.d);for(const k in a)a[k]+=s[k]}for(const k in a)a[k]/=fr.length;return a}
function frameDiff(a,b){let s=0;for(let i=0;i<a.length;i+=4)s+=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]);return s/(a.length/4*3*255)}
const median=a=>{if(!a.length)return 0;const s=[...a].sort((x,y)=>x-y);return s[s.length>>1]};
function detectCuts(fr){
  const df=[];for(let i=1;i<fr.length;i++)df.push(frameDiff(fr[i-1].d,fr[i].d));
  const med=median(df),mad=median(df.map(x=>Math.abs(x-med)));const thr=Math.max(0.11,med+5*1.4826*mad);
  const cuts=[],used=new Set();
  for(let i=0;i<df.length;i++){
    if(df[i]>thr&&df[i]>=(df[i-1]||0)&&df[i]>=(df[i+1]||0)){const t=(fr[i].t+fr[i+1].t)/2;if(!cuts.length||t-cuts[cuts.length-1].t>=0.3){cuts.push({t,type:'cut'});used.add(i)}}
  }
  // gradual transitions (dissolves): several mid-size diffs in a row
  for(let i=0;i<df.length-1;){
    if(df[i]>thr*0.4&&df[i]<=thr){let j=i,sum=0;while(j<df.length&&df[j]>thr*0.4&&df[j]<=thr){sum+=df[j];j++}
      if(j-i>=2&&sum>thr*1.3&&!used.has(i-1)&&!used.has(j)){const t=(fr[i].t+fr[j].t)/2;if(!cuts.some(c=>Math.abs(c.t-t)<0.5)){cuts.push({t,type:'dissolve'})}}
      i=j}else i++}
  cuts.sort((a,b)=>a.t-b.t);
  const motion=median(df.filter((x,i)=>x<=thr));
  return{cuts,motion,thr};
}
async function audioEnv(file){
  try{if(file.size>450*1048576)return null;const ab0=await file.arrayBuffer();const c=new (window.AudioContext||window.webkitAudioContext)();const ab=await c.decodeAudioData(ab0);c.close();
    const ch=ab.getChannelData(0),sr=ab.sampleRate,w=Math.floor(sr*0.05),n=Math.floor(ch.length/w);const r=new Float32Array(n);
    for(let i=0;i<n;i++){let s=0,m=0;for(let j=0;j<w;j+=4){const x=ch[i*w+j];s+=x*x;m++}r[i]=Math.sqrt(s/m)}
    return{r,hop:0.05}}catch(e){return null}}
function pct(a,p){const s=[...a].sort((x,y)=>x-y);return s[Math.min(s.length-1,Math.floor(s.length*p))]||0}
function audioProfile(env){
  if(!env||!env.r.length)return null;const r=env.r,p90=pct(r,.9),thr=Math.max(0.004,0.12*p90);
  let sil=0,act=[];for(const x of r){if(x<thr)sil++;else act.push(x)}
  const m=act.reduce((a,b)=>a+b,0)/(act.length||1);const v=act.reduce((a,b)=>a+(b-m)*(b-m),0)/(act.length||1);
  const cv=m?Math.sqrt(v)/m:0;const silFrac=sil/r.length;
  return{silFrac,cv,kind:p90<0.004?'none':(cv>0.65&&silFrac>0.06?'speech':'music')};
}
function activeSegs(env,d,minSil){
  if(!env)return[[0,d]];const r=env.r,h=env.hop,p90=pct(r,.9);if(p90<0.004)return[[0,d]];
  const thr=Math.max(0.004,0.12*p90),minW=Math.round(minSil/h),pad=0.12;const segs=[];let start=0,i=0;
  while(i<r.length){if(r[i]<thr){let j=i;while(j<r.length&&r[j]<thr)j++;
      if(j-i>=minW){const e=Math.min(d,i*h+pad);if(e-start>=0.4)segs.push([start,e]);start=Math.max(0,j*h-pad)}i=j}else i++}
  if(d-start>=0.4)segs.push([start,d]);
  const kept=segs.reduce((a,s)=>a+s[1]-s[0],0);return(segs.length&&kept>0.08*d)?segs:[[0,d]];
}
function snapQuiet(env,t,rad,lo,hi){if(!env)return t;const h=env.hop;let best=t,bv=1e9;
  for(let x=Math.max(lo,t-rad);x<=Math.min(hi,t+rad);x+=h){const i=Math.floor(x/h);const v=env.r[i];if(v!=null&&v<bv){bv=v;best=x}}return best}
const segScore=(env,a,b)=>{if(!env)return 0;let s=0,n=0;for(let i=Math.floor(a/env.hop);i<Math.min(env.r.length,Math.floor(b/env.hop));i++){s+=env.r[i];n++}return n?s/n:0};


// ---------- style learning from a reference + templates ----------
const TPL={
  neon:{n:'نيون يوتيوبر',flash:.6,shake:.5,pulse:.6,sfx:'whoosh',acc:'#ffe600',anim:'glitch',glow:true,grade:'vivid',music:'hype',bars:false,hook:true},
  lofi:{n:'لوفاي هادي',flash:0,shake:0,pulse:0,sfx:null,acc:'#ffd1a6',anim:'fade',glow:false,grade:'warm',music:'chill',bars:true,hook:false},
  hype:{n:'حماس وسرعة',flash:.8,shake:.8,pulse:.8,sfx:'hit',acc:'#ff3b30',anim:'shake',glow:true,grade:'teal',music:'hype',bars:false,hook:true},
  edu:{n:'تعليمي نضيف',flash:0,shake:0,pulse:.3,sfx:'pop',acc:'#34c759',anim:'wordup',glow:false,grade:'',music:'chill',bars:false,hook:true},
  cine:{n:'سينمائي',flash:0,shake:0,pulse:0,sfx:null,acc:'#ffffff',anim:'blurin',glow:false,grade:'cine',music:'chill',bars:true,hook:false}};
function learnStyle(rfr,cuts,motion,env,rst,avgShot){
  const Ls=rfr.map(f=>frameStats(f.d).L);let fl=0,hc=0;
  for(const c of cuts){if(c.type!=='cut')continue;hc++;const i=rfr.findIndex(f=>f.t>=c.t);if(i<1)continue;const mx=Math.max(Ls[i],Ls[i+1]||0),base=Math.min(Ls[i-1],Ls[Math.min(Ls.length-1,i+3)]);if(mx-base>38)fl++}
  let tr=0,tn=0;if(env){const h=env.hop,r=env.r,md=median([...r])||0.001;for(const c of cuts){const i=Math.round(c.t/h);let mx=0;for(let k=Math.max(0,i-3);k<=Math.min(r.length-1,i+3);k++)mx=Math.max(mx,r[k]);let lo=0,n=0;for(let k=Math.max(0,i-14);k<Math.max(0,i-5);k++){lo+=r[k];n++}lo=n?lo/n:md;tn++;if(mx>Math.max(md*2.2,lo*2.2))tr++}}
  // accent colour: mean hue of the most saturated pixels
  let sr=0,sg=0,sb=0,sn=0;for(const f of rfr){for(let i=0;i<f.d.length;i+=4){const r=f.d[i],g=f.d[i+1],b=f.d[i+2],mx=Math.max(r,g,b),mn=Math.min(r,g,b);if(mx>110&&(mx-mn)/mx>0.55){sr+=r;sg+=g;sb+=b;sn++}}}
  const acc=sn>40?'#'+[sr,sg,sb].map(x=>Math.round(x/sn).toString(16).padStart(2,'0')).join(''):'#ffe600';
  const fast=avgShot<2.2;
  return{flash:hc?clamp(fl/hc*1.6,0,1):0,shake:clamp((motion-0.02)*18,0,1),pulse:fast?0.6:0.2,sfx:env&&tn&&tr/tn>0.4?(fast?'hit':'whoosh'):null,sfxRate:tn?tr/tn:0,acc,anim:fast?'glitch':'blurin',glow:rst.L<95,grade:'',music:rst.L<95||fast?'hype':'chill',bars:false,hook:fast,fast,dark:rst.L<95,cutsN:hc}}
async function applyStyle(P){const done=[];if(!S.clips.length)return['مفيش مقاطع'];
  S.clips.forEach((c,i)=>{if(P.shake>0.25&&i%2===0){c.shk=Math.round(P.shake*45)}if(P.pulse>0.25&&i>0){c.pls=Math.round(P.pulse*60)}});
  if(P.shake>0.25)done.push('اهتزاز كاميرا');if(P.pulse>0.25)done.push('نبضة زوم عند القطع');
  if(P.flash>0.3){let a=0,n=0;S.clips.forEach((c,i)=>{if(i>0&&Math.random()<P.flash){S.fxs.push({kind:'flash',s:Math.max(0,a-0.04),e:a+0.28,amt:55+Math.round(P.flash*30)});n++}a+=dur(c)});if(n)done.push('فلاش على '+n+' قطعة')}
  if(P.sfx){const n=await sfxAtCuts(P.sfx,0.5);done.push('صوت '+(P.sfx==='hit'?'ضربة':P.sfx==='pop'?'بوب':'ووش')+' على '+n+' قطعة')}
  if(P.bars&&total()>0){S.fxs.push({kind:'bars',s:0,e:total(),amt:45});done.push('شريط سينما')}
  if(P.grade&&S.clips.every(c=>!c.filt.p)){S.clips.forEach(c=>{c.filt.p=P.grade});done.push('فلتر '+PRESETS[P.grade][0])}
  $('#sacc').value=P.acc.length===7?P.acc:'#ffe600';$('#sanim').value=TXA[P.anim]?P.anim:'pop';$('#sglow').checked=!!P.glow;$('#shl').checked=true;readLook();done.push('ستايل الترجمة: حركة '+TXA[P.anim]+' ولون مميز');
  if(P.hook&&!S.txts.some(x=>x.hook)){await addHook();done.push('هوك أول الفيديو')}
  if(P.music&&LIB.m&&!S.auds.some(a=>!a.sfx)){await runActions([{a:'music',mood:P.music}]);done.push('موسيقى من المكتبة')}
  await refresh();commit(true);return done}
$('#aitpl').onchange=async e=>{const k=e.target.value;if(!k)return;e.target.value='';if(!S.clips.length){$('#aistat').textContent='ضيف فيديو الأول';return}
  const d=await applyStyle(TPL[k]);$('#aistat').textContent='ستايل "'+TPL[k].n+'": '+d.join('، ')+'. ↶ للتراجع.'};
async function runAutoEdit(){
  if(aiBusy)return;if(!refFile||!rawFiles.length){alert('اختار فيديو المرجع واللقطات الخام الأول');return}
  aiBusy=true;$('#aigo').disabled=true;pause();$('#aireport').textContent='';
  const optSil=$('#aisil').checked,optLen=$('#ailen').checked,optGrade=$('#aigrade').checked,optSub=$('#aisub').checked,optSpd=$('#aispd').checked,optTr=$('#aitr').checked;
  try{
    // ---- 1. reference ----
    aiSt('بنحلل فيديو المرجع (إيقاع القطعات)...');aiBar(2);
    const ref=await vmeta(refFile);if(!ref.d)throw new Error('فيديو المرجع مش مدعوم');
    const adur=Math.min(ref.d,120),fps=clamp(480/adur,3,8),times=[];for(let t=0;t<adur;t+=1/fps)times.push(t);
    const rfr=await sampleVideo(ref.v,times,p=>aiBar(2+p*28));
    const{cuts,motion}=detectCuts(rfr);
    const bounds=[0,...cuts.map(c=>c.t),adur];const refLens=[];for(let i=1;i<bounds.length;i++){const l=bounds[i]-bounds[i-1];if(l>0.15)refLens.push(l)}
    const avgShot=refLens.reduce((a,b)=>a+b,0)/refLens.length;const hard=cuts.filter(c=>c.type==='cut').length,dis=cuts.length-hard;
    const rst=aggStats(rfr),firstDark=frameStats(rfr[0].d).L<28,lastDark=frameStats(rfr[rfr.length-1].d).L<28;
    aiSt('بنحلل صوت المرجع...');aiBar(32);
    const refEnv=await audioEnv(refFile),refAud=audioProfile(refEnv);
    ref.rw=ref.v.videoWidth;ref.rh=ref.v.videoHeight;ref.v.removeAttribute('src');ref.v.load();
    // ---- 2. raw footage ----
    const raws=[];for(let i=0;i<rawFiles.length;i++){
      aiSt(`بنفحص اللقطة ${i+1} من ${rawFiles.length} (ألوان وصمت)...`);aiBar(35+25*i/rawFiles.length);
      const m=await vmeta(rawFiles[i]);if(!m.d)continue;
      const n=Math.min(8,Math.max(2,Math.floor(m.d/4))),ts=[];for(let k=0;k<n;k++)ts.push(m.d*(k+.5)/n);
      const fr=await sampleVideo(m.v,ts);m.st=aggStats(fr);m.w=m.v.videoWidth;m.h=m.v.videoHeight;
      m.env=await audioEnv(rawFiles[i]);m.v.removeAttribute('src');m.v.load();raws.push(m)}
    if(!raws.length)throw new Error('اللقطات الخام مش مدعومة');
    const wsum=raws.reduce((a,m)=>a+m.d,0);const rawSt={L:0,sd:0,sat:0,rb:0,vig:0};for(const m of raws)for(const k in rawSt)rawSt[k]+=m.st[k]*m.d/wsum;
    // ---- 3. plan ----
    aiSt('بنخطط المونتاج...');aiBar(62);
    const pool=[];raws.forEach((m,ci)=>{for(const[a,b]of(optSil?activeSegs(m.env,m.d,0.5):[[0,m.d]]))pool.push({ci,a,b})});
    let shots=[],k=0;
    for(const sg of pool){const m=raws[sg.ci];let pos=sg.a;
      while(sg.b-pos>0.05){let Ls=clamp(refLens[k%refLens.length],0.5,12);k++;let e=pos+Ls;
        if(sg.b-e<0.6)e=sg.b;else e=snapQuiet(m.env,e,0.25,pos+0.45,sg.b-0.3);
        if(e-pos<0.15)break;shots.push({ci:sg.ci,a:pos,b:e,sc:segScore(m.env,pos,e)});pos=e}}
    const rawTotal=shots.reduce((a,s)=>a+s.b-s.a,0);let fitNote='';
    if(optLen&&rawTotal>ref.d*1.03){
      const target=ref.d;const hasEnv=raws.every(m=>m.env);
      if(hasEnv){const order=[...shots.keys()].sort((x,y)=>shots[y].sc-shots[x].sc);const keep=new Set();let acc=0;for(const i of order){const l=shots[i].b-shots[i].a;if(acc+l>target*1.05&&keep.size)continue;keep.add(i);acc+=l;if(acc>=target*0.97)break}
        shots=shots.filter((_,i)=>keep.has(i))}
      else{const ratio=target/rawTotal;let a=0;shots=shots.filter(s=>{a+=ratio;if(a>=1){a-=1;return true}return false})}
      fitNote=`اتقصت اللقطات علشان تطابق طول المرجع (${fmt(ref.d)}).`}
    if(!shots.length)throw new Error('مفيش لقطات صالحة');
    // grade
    let filt=null,gradeTxt='ما اتغيرتش';
    if(optGrade){const f=filtDef();const dRb=rst.rb-rawSt.rb;
      if(rst.sat<0.05&&rawSt.sat>0.12){f.p='bw'}else if(dRb>14)f.p='warm';else if(dRb<-14)f.p='cool';
      f.b=Math.round(clamp(100*(rst.L+8)/(rawSt.L+8),78,130));f.c=Math.round(clamp(100*(rst.sd+8)/(rawSt.sd+8),78,140));
      f.s=Math.round(clamp(100*(rst.sat+.03)/(rawSt.sat+.03)/(f.p==='warm'?1.2:1),45,170));
      f.vig=rst.vig-rawSt.vig>12?Math.round(clamp((rst.vig-rawSt.vig)*1.2,10,50)):0;filt=f;
      gradeTxt=`${f.p?PRESETS[f.p][0]+'، ':''}سطوع ${f.b}% تباين ${f.c}% تشبع ${f.s}%${f.vig?` فينييت ${f.vig}`:''}`}
    // transitions
    const trType=optTr&&cuts.length&&dis/cuts.length>0.35?'fade':'none';
    const fast=avgShot<2.2;
    const prof=learnStyle(rfr,cuts,motion,refEnv,rst,avgShot);
    // ---- 4. build live ----
    aiSt('بنركب المونتاج قدامك...');
    const ra=ref.rw,rh=ref.rh;
    $('#ratio').value=ra>rh*1.2?'16:9':Math.abs(ra-rh)<rh*0.1?'1:1':'9:16';readLook();
    S.clips=[];S.subs=[];S.sel=-1;S.cur=-1;S.t=0;renderClips();rs();renderTL();
    let prevEnd=-9,prevCi=-1,flip=false,nRamp=0,nJump=0;
    for(let i=0;i<shots.length;i++){
      const s=shots[i],m=raws[s.ci];
      const c={mid:m.mid,name:m.name,d:m.d,in:+s.a.toFixed(3),out:+s.b.toFixed(3),s0:1,s1:1,ramp:false,vol:1,mute:false,w:m.w,h:m.h,filt:filt?clone(filt):filtDef(),fi:0,fo:0,base:baseDef(),kf:[],kfOn:false,ease:true,ck:ckDef(),tr:{type:'none',d:0.5}};
      if(prevCi===s.ci&&s.a-prevEnd<1.5&&s.a>=prevEnd-0.01){flip=!flip;nJump++}else flip=false;
      if(flip)c.base.zoom=112;
      if(optSpd&&fast&&i%4===3&&s.b-s.a>=1.2){c.s0=1;c.s1=1.5;c.ramp=true;nRamp++}
      if(i>0&&trType!=='none'){c.tr={type:trType,d:+Math.min(0.5,0.3*(s.b-s.a)).toFixed(2)}}
      prevEnd=s.b;prevCi=s.ci;S.clips.push(c);
      if(i===0&&firstDark)c.fi=0.5;
      renderTL();updTime();const w=$('#tlw');w.scrollLeft=Math.max(0,total()*S.pps-w.clientWidth+40);
      aiBar(65+30*i/shots.length);aiSt(`بنركب المقطع ${i+1} من ${shots.length}...`);await sleep(shots.length>40?25:70)}
    if(lastDark)S.clips[S.clips.length-1].fo=0.6;
    S.sel=0;S.cur=-1;renderAll();await seekTo(0);commit(true);aiBar(100);
    let styleTxt='';if($('#aistyle').checked){aiSt('بنطبق ستايل المرجع (إفكتات وصوت وكابشن)...');const dn=await applyStyle(prof);styleTxt='الستايل المتعلم: '+dn.join('، ')+` (فلاش ${Math.round(prof.flash*100)}%، اهتزاز ${Math.round(prof.shake*100)}%، صوت عند القطع ${Math.round(prof.sfxRate*100)}%).`}
    // ---- 5. report ----
    const outDur=total();
    const lines=[
      `المرجع: ${fmt(ref.d)}${ref.d>120?' (حللنا أول دقيقتين)':''}، ${refLens.length} لقطة، متوسط اللقطة ${avgShot.toFixed(1)} ثانية، ${hard} قطع مباشر و${dis} تلاشي.`,
      refAud?`صوت المرجع: ${refAud.kind==='speech'?'غالباً كلام':refAud.kind==='music'?'غالباً موسيقى أو صوت مستمر':'صامت تقريباً'}، صمت ${Math.round(refAud.silFrac*100)}%.`:'صوت المرجع: ما قدرناش نحلله.',
      `اللقطات الخام: ${raws.length} ملف، ${fmt(wsum)}${optSil?'، اتشال الصمت الطويل':''}.`,
      `النتيجة: ${shots.length} مقطع، ${fmt(outDur)}. ${fitNote}`,
      `الألوان: ${gradeTxt}.`,
      `الانتقالات: ${trType==='fade'?'تلاشي (المرجع فيه تلاشي كتير)':'قطع مباشر زي المرجع'}.`,
      styleTxt,
      `سرعة: ${nRamp?nRamp+' مقطع بتسارع تدريجي (تقدير من سرعة الإيقاع، مش نسخ دقيق)':'من غير تغيير'}.${nJump?` ${nJump} قطعة بزوم خفيف علشان تخفي القطع المتتالي.`:''}`,
      'مش بيتنسخ: كلام المرجع، موسيقاه بالظبط، وعناصر الموشن (لوجو، أيقونات بتدور). الكاميرا والفلاش والصوت بيتقدروا تقريباً. تقدر تعدل أو تعمل تراجع ↶ من التايم لاين.'];
    $('#aireport').textContent=lines.join('\n');aiSt('خلص المونتاج. راجعه واضغط تشغيل.');
    if(optSub){
      if($('#eng').value==='local'&&B){aiSt('بنكتب الترجمة (أول مرة بتحمل موديل من النت)...');try{await $('#auto').onclick()}catch(e){}}
      else aiSt('خلص المونتاج. الترجمة التلقائية: روح تاب الترجمة واضغط الزر (محتاجة موديل محلي).');
    }
  }catch(e){console.error(e);aiSt('حصلت مشكلة: '+(e.message||e));renderAll()}
  aiBusy=false;$('#aigo').disabled=false;
}
$('#airef').onclick=()=>$('#aireff').click();
$('#airaw').onclick=()=>$('#airawf').click();
$('#aireff').onchange=e=>{refFile=e.target.files[0]||null;e.target.value='';$('#airefn').textContent=refFile?refFile.name:'لسه'};
$('#airawf').onchange=e=>{rawFiles=[...e.target.files];e.target.value='';$('#airawn').textContent=rawFiles.length?rawFiles.length+' ملف':'لسه'};
$('#aigo').onclick=runAutoEdit;

function renderAll(){renderClips();renderV2();rs();rt();rov();rau()}

// ---------- effects track ----------

const FXK={flash:['⚡ فلاش',0.35,70],glitch:['📺 جليتش',0.6,60],shake:['📳 اهتزاز',0.8,60],zoom:['🔍 نبضة زوم',0.5,60],blur:['🌫 بلور نبضة',0.6,60],pixel:['🔳 بكسل',0.7,60],vhs:['📼 VHS',1.5,50],grain:['🎞 حبيبات',2,40],bars:['🎬 شريط سينما',3,50],vignette:['⚫ فينييت',3,60],glass:['💧 ليكويد جلاس',2.5,60],chart:['📊 رسم وأرقام',2.5,70],strobe:['💡 ستروب',0.6,60]};
function copyCv(){const W=cv.width,H=cv.height;if(gc.width!==W||gc.height!==H){gc.width=W;gc.height=H}const g=gc.getContext('2d');g.clearRect(0,0,W,H);g.drawImage(cv,0,0);return gc}
const pxc=document.createElement('canvas');
function drawFxs(t){
  const W=cv.width,H=cv.height;
  for(const f of S.fxs){if(t<f.s||t>f.e)continue;const p=clamp((t-f.s)/Math.max(0.05,f.e-f.s),0,1),a=(f.amt==null?60:f.amt)/100;
    switch(f.kind){
      case 'flash':ctx.fillStyle=`rgba(255,255,255,${a*Math.pow(1-p,2)})`;ctx.fillRect(0,0,W,H);break;
      case 'strobe':if(Math.floor(t*14)%2===0){ctx.fillStyle=`rgba(255,255,255,${a*0.8})`;ctx.fillRect(0,0,W,H)}break;
      case 'glitch':{glitchPass(W,H,a*(0.5+0.5*Math.abs(Math.sin(t*37))));const src=copyCv();for(let k=0;k<4;k++){const y=((Math.sin(t*91+k*7)*0.5+0.5)*H)|0,h=(H*(0.02+0.05*((k*37%10)/10)))|0,dx=Math.sin(t*53+k)*W*0.06*a;ctx.drawImage(src,0,y,W,h,dx,y,W,h)}break}
      case 'shake':{const src=copyCv();const d=W*0.02*a;ctx.fillStyle='#000';ctx.fillRect(0,0,W,H);ctx.save();ctx.translate(W/2+Math.sin(t*61)*d,H/2+Math.cos(t*73)*d);ctx.scale(1.06,1.06);ctx.drawImage(src,-W/2,-H/2);ctx.restore();break}
      case 'zoom':{const src=copyCv();const s=1+a*0.35*Math.pow(1-p,2);ctx.save();ctx.translate(W/2,H/2);ctx.scale(s,s);ctx.drawImage(src,-W/2,-H/2);ctx.restore();break}
      case 'blur':{const src=copyCv();ctx.save();ctx.filter=`blur(${(a*16*Math.sin(p*Math.PI)).toFixed(1)}px)`;ctx.drawImage(src,0,0);ctx.restore();break}
      case 'pixel':{const src=copyCv();const k=Math.max(2,Math.round(4+a*28*Math.sin(p*Math.PI)));pxc.width=Math.ceil(W/k);pxc.height=Math.ceil(H/k);const g=pxc.getContext('2d');g.imageSmoothingEnabled=false;g.drawImage(src,0,0,pxc.width,pxc.height);ctx.save();ctx.imageSmoothingEnabled=false;ctx.drawImage(pxc,0,0,pxc.width*k,pxc.height*k);ctx.restore();break}
      case 'vhs':{ctx.fillStyle=`rgba(0,0,0,${0.18*a})`;for(let y=0;y<H;y+=4)ctx.fillRect(0,y,W,1.5);glitchPass(W,H,0.25*a);const by=((t*0.6)%1)*H;ctx.fillStyle=`rgba(255,255,255,${0.1*a})`;ctx.fillRect(0,by,W,H*0.03);break}
      case 'grain':{ctx.fillStyle=`rgba(255,255,255,${0.35*a})`;let s=Math.floor(t*24)*9973+1;const r=()=>(s=(s*16807)%2147483647)/2147483647;for(let k=0;k<260;k++)ctx.fillRect(r()*W,r()*H,1.5,1.5);break}
      case 'bars':{const h=H*0.12*clamp(p*8,0,1)*Math.min(1,(1-p)*8)*Math.min(1.6,a*2);ctx.fillStyle='#000';ctx.fillRect(0,0,W,h);ctx.fillRect(0,H-h,W,h);break}
      case 'vignette':{const gr=ctx.createRadialGradient(W/2,H/2,Math.min(W,H)*.25,W/2,H/2,Math.hypot(W,H)/2);gr.addColorStop(0,'rgba(0,0,0,0)');gr.addColorStop(1,`rgba(0,0,0,${a})`);ctx.fillStyle=gr;ctx.fillRect(0,0,W,H);break}
      case 'glass':{const src=copyCv();const y=H*(f.y||55)/100,w=W*0.86,h=H*0.2,x=W*0.07,e=smooth(clamp(p*6,0,1));ctx.save();ctx.globalAlpha=e;ctx.beginPath();ctx.roundRect(x,y-h/2,w,h,h*0.3);ctx.clip();ctx.filter='blur(18px) brightness(1.18) saturate(1.3)';ctx.drawImage(src,0,0);ctx.filter='none';ctx.fillStyle='rgba(255,255,255,0.14)';ctx.fillRect(x,y-h/2,w,h);ctx.restore();ctx.save();ctx.globalAlpha=e*0.6;ctx.strokeStyle='rgba(255,255,255,0.6)';ctx.lineWidth=2;ctx.beginPath();ctx.roundRect(x,y-h/2,w,h,h*0.3);ctx.stroke();ctx.restore();
        if(f.t){drawText({t:f.t,s:f.s,e:f.e},f.y||55,1.1,'#ffffff',false,'#000',false,S.sfont,'blurin',t,{sh:true})}break}
      case 'chart':{const e=smooth(clamp(p*3,0,1)),acc=f.c||'#ff6b57';const bx=W*0.18,bw=W*0.14,base=H*0.62,bars=[0.28,0.45,0.62,1];ctx.save();ctx.globalAlpha=Math.min(1,e*2,(1-p)*8);
        bars.forEach((v,i)=>{const hh=H*0.26*v*smooth(clamp(p*3-i*0.15,0,1));ctx.fillStyle=i===3?acc:acc+'66';ctx.beginPath();ctx.roundRect(bx+i*bw*1.25,base-hh,bw,hh,bw*0.12);ctx.fill()});ctx.restore();
        drawText({t:f.t||'250%+',s:f.s,e:f.e},40,2.2,acc,false,'#000',false,S.sfont,'count',t,{sh:true});break}
    }}
}

// ---------- quick tools ----------
const qs=m=>{$('#qstat').textContent=m};
const envCache={};
async function envOf(mid){if(!(mid in envCache))envCache[mid]=await audioEnv(media[mid].file);return envCache[mid]}
function splitAtTime(t){let a=0;for(let i=0;i<S.clips.length;i++){const c=S.clips[i],d=dur(c);
  if(t>a+0.03&&t<a+d-0.03){const off=t-a,tau=tauOfOff(c,off),p=c.in+tau,b=clone(c);b.in=p;b.tr={type:'none',d:0.5};b.fi=0;c.fo=0;if(c.ramp){const sm=spAt(c,tau);b.s0=sm;c.s1=sm}
    b.kf=c.kf.filter(k=>k.t>=off).map(k=>({...k,t:k.t-off}));c.kf=c.kf.filter(k=>k.t<=off);c.out=p;S.clips.splice(i+1,0,b);return true}a+=d}return false}
function shiftArr(arr,t0,t1,sk,ek){const g=t1-t0;for(const x of arr){const s=x[sk],e=ek?x[ek]:null;
  if(s>=t1)x[sk]=s-g;else if(s>t0)x[sk]=t0;
  if(ek){if(e>=t1)x[ek]=e-g;else if(e>t0)x[ek]=t0}}
  for(let i=arr.length-1;i>=0;i--){const x=arr[i];if(ek&&x[ek]-x[sk]<0.05&&(x._cut))arr.splice(i,1)}}
function removeRange(t0,t1){if(t1-t0<0.04)return;splitAtTime(t1);splitAtTime(t0);
  let a=0;const keep=[];for(const c of S.clips){const d=dur(c);if(a>=t0-0.02&&a+d<=t1+0.02){a+=d;continue}keep.push(c);a+=d}S.clips=keep;
  shiftArr(S.txts,t0,t1,'s','e');shiftArr(S.subs,t0,t1,'s','e');shiftArr(S.ovs,t0,t1,'s','e');shiftArr(S.fxs,t0,t1,'s','e');
  for(const v of S.v2){if(v.s>=t1)v.s-=(t1-t0)}for(const x of S.auds){if(x.start>=t1)x.start-=(t1-t0)}
  S.subs=S.subs.filter(x=>x.e-x.s>=0.15);S.txts=S.txts.filter(x=>x.e-x.s>=0.15)}
function refresh(){S.cur=-1;vid.dataset.mid='';S.sel=Math.min(S.sel<0?0:S.sel,S.clips.length-1);renderAll();return seekTo(Math.min(S.t,Math.max(0,total()-0.01)))}
async function cutSilence(minSil=0.45){
  if(!S.clips.length){qs('ضيف فيديو الأول');return 0}
  qs('بنحلل الصوت ونشيل السكتات...');const gaps=[];let a=0;
  for(const c of S.clips){const d=dur(c),st=a;a+=d;const env=await envOf(c.mid);if(!env)continue;
    const segs=activeSegs(env,c.d,minSil);let prev=0;const gp=[];for(const[s,e]of segs){if(s>prev)gp.push([prev,s]);prev=e}if(prev<c.d)gp.push([prev,c.d]);
    for(const[g0,g1]of gp){const x0=Math.max(g0,c.in),x1=Math.min(g1,c.out);if(x1-x0<minSil*0.8)continue;gaps.push([st+offOfTau(c,x0-c.in),st+offOfTau(c,x1-c.in)])}}
  gaps.sort((x,y)=>y[0]-x[0]);const before=total();for(const[x,y]of gaps)removeRange(x,y);
  await refresh();commit(true);const n=gaps.length;qs(n?`اتشالت ${n} سكتة، وفرنا ${(before-total()).toFixed(1)} ثانية. ↶ للتراجع.`:'مفيش سكتات طويلة.');return n}
const norm=s=>s.replace(/[\u064B-\u0652*]/g,'').replace(/[إأآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').split(/\s+/).filter(Boolean);
function simil(a,b){const A=new Set(norm(a)),B=new Set(norm(b));if(!A.size||!B.size)return 0;let n=0;A.forEach(x=>{if(B.has(x))n++});return n/Math.max(A.size,B.size)}
async function cutRepeats(){
  if(S.subs.length<2){qs('محتاج كابشن الأول (اعمل ترجمة تلقائية)');return 0}
  const L=[...S.subs].sort((x,y)=>x.s-y.s);const kill=[];
  for(let i=0;i<L.length-1;i++){for(let j=i+1;j<Math.min(L.length,i+4);j++){if(norm(L[i].t).length>=3&&simil(L[i].t,L[j].t)>=0.7){kill.push([L[i].s,Math.min(L[i].e,L[j].s)]);break}}}
  kill.sort((x,y)=>y[0]-x[0]);for(const[x,y]of kill)removeRange(x,y);await refresh();commit(true);
  qs(kill.length?`اتشال ${kill.length} تكرار (بنحتفظ بآخر مرة). ↶ للتراجع.`:'مفيش تكرار واضح.');return kill.length}
async function punchIns(){
  if(!S.clips.length){qs('ضيف فيديو الأول');return 0}
  qs('بندور على الكلام المهم...');const times=[];let a=0;
  for(const c of S.clips){const st=a;a+=dur(c);const env=await envOf(c.mid);if(!env)continue;const r=env.r,h=env.hop,w=6;const sm=[];for(let i=0;i<r.length;i++){let s=0,n=0;for(let k=Math.max(0,i-w);k<=Math.min(r.length-1,i+w);k++){s+=r[k];n++}sm.push(s/n)}
    const thr=pct(sm,0.82);let last=-9;for(let i=1;i<sm.length-1;i++){const t=i*h;if(t<c.in+0.4||t>c.out-0.6)continue;if(sm[i]>=thr&&sm[i]>=sm[i-1]&&sm[i]>=sm[i+1]&&t-last>=2.4){last=t;times.push(st+offOfTau(c,t-c.in-0.12))}}}
  times.sort((x,y)=>x-y);for(const t of times)splitAtTime(t);
  let z=false,n=0;const ts=new Set(times.map(t=>t.toFixed(2)));let acc=0;
  S.clips.forEach((c,i)=>{const st=acc;acc+=dur(c);if(times.some(t=>Math.abs(t-st)<0.06)){z=!z;n++;if(z){c.base.zoom=116;c.pls=40}else{c.base.zoom=100}}});
  for(const t of times.slice(0,30)){await addSfx('pop',t,0.45)}
  await refresh();commit(true);qs(n?`${n} نقطة تركيز: زوم وصوت بوب على الكلام العالي. ↶ للتراجع.`:'ما لقيتش نقط تركيز (الصوت ثابت).');return n}
async function speedRamp(kind){
  if(!S.clips.length){qs('ضيف فيديو الأول');return}const i=Math.max(0,S.sel);let c=S.clips[i];
  if(kind==='hero'){const st=startOf(i),d=dur(c);splitAtTime(st+d*0.55);splitAtTime(st+d*0.3);const A=S.clips[i],B=S.clips[i+1],C=S.clips[i+2];
    if(A&&B&&C){A.ramp=true;A.s0=1;A.s1=0.4;B.ramp=false;B.s0=0.4;B.s1=0.4;C.ramp=true;C.s0=0.4;C.s1=1.4;C.tr={type:'none',d:.5};B.tr={type:'none',d:.5}}}
  else if(kind==='fast'){c.ramp=true;c.s0=1;c.s1=2.4}else if(kind==='slow'){c.ramp=true;c.s0=1;c.s1=0.3}else if(kind==='bullet'){c.ramp=false;c.s0=0.35;c.s1=0.35}
  await refresh();commit(true);qs('اتضاف سبيد رامب على المقطع '+(i+1)+'. عدله من أدوات المقطع.')}
function flashAtCuts(){let a=0,n=0;S.clips.forEach((c,i)=>{if(i>0){S.fxs.push({kind:'flash',s:Math.max(0,a-0.05),e:a+0.3,amt:70});n++}a+=dur(c)});renderTL();draw();commit(true);qs(`اتحط فلاش على ${n} قطعة.`)}
async function sfxAtCuts(cat='whoosh',vol=0.6){const L=LIB.m?LIB.m.sfx.filter(x=>x.cat===cat):[];let a=0,n=0;for(let i=0;i<S.clips.length;i++){const c=S.clips[i];if(i>0){if(L.length)await addLibAudio(L[n%L.length],Math.max(0,a-0.12),vol,true);else await addSfx(cat==='hit'?'impact':'whoosh',Math.max(0,a-0.1),vol);n++}a+=dur(c)}rau();commit(true);qs(`اتحط صوت على ${n} قطعة.`);return n}
async function addHook(text){
  text=text||['استنى ثانية!','اللي هتشوفه ده هيغيّر كل حاجة','ماحدش بيقولك على ده','لو بتعمل كده يبقى غلطان'][Math.floor(Math.random()*4)];
  for(const x of S.txts)if(x.hook)x.hook=false;
  S.txts.push({s:0,e:2.4,t:text,size:200,color:'#111111',bgc:'#ffd23f',y:22,anim:'pop',bg:true,stroke:false,sh:true,hook:true});
  S.fxs.push({kind:'flash',s:0,e:0.35,amt:65});if(S.clips[0])S.clips[0].pls=Math.max(S.clips[0].pls||0,55);
  await addSfx('impact',0,0.7);rt();rau();renderTL();draw();commit(true);qs('اتحطت جملة هوك في أول الفيديو: '+text)}
function splitScreen(){const v=S.v2[Math.max(0,S.sel2)];if(!S.v2.length){qs('ضيف فيديو 2 الأول من "الفيديو 2" وبعدين اضغط التقسيم');return}
  v.x=50;v.y=75;v.w=100;v.op=100;v.s=0;v.blend='source-over';S.clips.forEach(c=>{c.base.py=-22;c.base.zoom=118});renderV2();refresh();commit(true);qs('اتقسمت الشاشة: الفيديو الأساسي فوق والفيديو 2 تحت.')}
function studioAudio(){S.master.voice=true;S.master.vb=2;S.master.vt=3;S.master.duck=true;syncMasterUi();commit(true);qs('اتفعل صوت استوديو (تنقية ضغط وباص وتريبل). من غير إزالة ضوضاء متقدمة.')}
async function fitLength(sec){if(!S.clips.length||!(sec>0)){qs('اكتب الطول بالثواني');return}let f=total()/sec;const g=clamp(f,0.5,2.2);S.clips.forEach(c=>{c.s0*=g;c.s1*=g});await refresh();commit(true);qs(`الفيديو بقى ${total().toFixed(1)} ثانية`+(g!==f?' (وقفنا عند حد السرعة المقبول 0.5x-2.2x)':'')+'. الصوت بيحافظ على طبقته.')}
async function wordCaptions(){
  if(!S.subs.length){qs('اعمل ترجمة تلقائية الأول');return}
  const out=[];for(const x of S.subs){const ws=x.t.replace(/\*/g,'').split(/\s+/).filter(Boolean);if(!ws.length)continue;const tot=ws.reduce((a,w)=>a+w.length+2,0);let t=x.s;
    ws.forEach((w,i)=>{const d=(x.e-x.s)*(w.length+2)/tot;const g=Math.floor(i/3)*3,chunk=ws.slice(g,g+3).map((q,k)=>g+k===i?'*'+q+'*':q);out.push({s:t,e:i===ws.length-1?x.e:t+d,t:chunk.join(' ')});t+=d})}
  S.subs=out;$('#sanim').value='none';$('#shl').checked=true;$('#sacc').value='#ffd23f';$('#scol').value='#ffffff';$('#sbgon').checked=false;$('#sstroke').checked=true;$('#ssz').value=150;$('#spos').value=62;readLook();rs();draw();commit(true);qs(`كابشن كلمة بكلمة: ${out.length} لقطة (توقيت الكلمات تقريبي بالنسبة لطولها).`)}
async function makeReel(sec){
  if(!S.clips.length){qs('ضيف فيديو الأول');return}sec=sec||30;qs('بنختار أحسن اللحظات...');
  const pieces=[];let a=0;for(const c of S.clips){a+=dur(c);const env=await envOf(c.mid);const segs=env?activeSegs(env,c.d,0.5):[[0,c.d]];
    for(const[s0,e0]of segs){const s=Math.max(s0,c.in),e=Math.min(e0,c.out);if(e-s<1)continue;for(let p=s;p<e-0.8;p+=3.2){const q=Math.min(e,p+3.2);pieces.push({c,s:p,e:q,sc:segScore(env,p,q)+(q-p)*0.001})}}}
  if(!pieces.length){qs('ما لقيتش لقطات مناسبة');return}
  const order=[...pieces.keys()].sort((x,y)=>pieces[y].sc-pieces[x].sc);const keep=new Set();let acc=0;for(const i of order){const l=pieces[i].e-pieces[i].s;if(acc+l>sec*1.08&&keep.size)continue;keep.add(i);acc+=l;if(acc>=sec*0.95)break}
  const sel=pieces.filter((_,i)=>keep.has(i)).sort((x,y)=>S.clips.indexOf(x.c)-S.clips.indexOf(y.c)||x.s-y.s);
  S.clips=sel.map(p=>{const n=clone(p.c);n.in=+p.s.toFixed(3);n.out=+p.e.toFixed(3);n.tr={type:'none',d:0.5};n.s0=1;n.s1=1;n.ramp=false;n.kf=[];n.fi=0;n.fo=0;return n});S.subs=[];S.txts=S.txts.filter(x=>x.hook);
  $('#ratio').value='9:16';readLook();await refresh();commit(true);qs(`ريلز ${total().toFixed(0)} ثانية من أعلى ${sel.length} لحظة صوتاً (الاختيار بالصوت العالي والكلام، مش بفهم المحتوى). ↶ للتراجع.`)}
function gradePreset(name){const map={cine:'cine',warm:'warm',cool:'cool',bw:'bw',vivid:'vivid',vintage:'vintage',teal:'teal',noir:'noir',pastel:'pastel'};const p=map[name]||'cine';S.clips.forEach(c=>{c.filt.p=p});refresh();commit(true);qs('اتطبق فلتر: '+PRESETS[p][0])}
function addFx(kind,at,len,amt,extra){const d=FXK[kind];if(!d)return;const s=at==null?S.t:at;S.fxs.push({kind,s,e:s+(len||d[1]),amt:amt==null?d[2]:amt,...(extra||{})});rfx();renderTL();draw();commit(true)}
function rfx(){const box=$('#fxlist');if(!box)return;box.innerHTML='';S.fxs.sort((a,b)=>a.s-b.s);S.fxs.forEach((f,i)=>{const n=el(`<div class="sub"><span style="flex:none;font-size:12px">${(FXK[f.kind]||['?'])[0]}</span><input type="number" step="0.1" value="${f.s.toFixed(1)}"><input type="number" step="0.1" value="${f.e.toFixed(1)}"><input type="number" step="5" value="${f.amt}" title="الشدة"><button class="sm" style="padding:4px">🗑</button></div>`);const[a,b,c]=n.querySelectorAll('input');a.onchange=()=>{f.s=+a.value;draw();renderTL()};b.onchange=()=>{f.e=+b.value;draw();renderTL()};c.onchange=()=>{f.amt=+c.value;draw()};n.querySelector('button').onclick=()=>{S.fxs.splice(i,1);rfx();draw();renderTL()};box.appendChild(n)});renderTL()}
$('#fxbtns').innerHTML=Object.entries(FXK).map(([k,v])=>`<button class="sm" data-k="${k}">${v[0]}</button>`).join('');
$('#fxbtns').onclick=e=>{const b=e.target.closest('[data-k]');if(b)addFx(b.dataset.k)};

// ---------- built-in asset library ----------
const LIB={m:null};
const pref=(k,v)=>{try{if(v===undefined)return(B&&B.getPref?B.getPref(k):localStorage.getItem('cr_'+k))||'';if(B&&B.setPref)B.setPref(k,v);else localStorage.setItem('cr_'+k,v)}catch(e){return''}};
async function libBlob(path){const r=await fetch('lib/'+path);if(!r.ok)throw new Error('lib '+r.status);return await r.blob()}
async function addLibAudio(it,start,vol,isSfx){
  const blob=await libBlob(it.file);const f=new File([blob],it.name+'.ogg',{type:'audio/ogg'});const mid=regMedia(f,'audio');const a=document.createElement('audio');a.preload='auto';a.src=media[mid].url;
  await new Promise(r=>{a.onloadedmetadata=r;a.onerror=r;setTimeout(r,3000)});const d=isFinite(a.duration)?a.duration:3;
  const x={mid,name:(isSfx?'🔊 ':'♪ ')+it.name,sfx:!!isSfx,d,start:Math.max(0,start==null?S.t:start),in:0,out:d,vol:vol==null?(isSfx?0.8:0.4):vol,fi:0,fo:isSfx?0:1.5,el:a};S.auds.push(x);ensureAudNodes(x);return x}
async function addLibVideo(it){
  const blob=await libBlob(it.file);const f=new File([blob],it.name+'.mp4',{type:'video/mp4'});const mid=regMedia(f,'video');const v=document.createElement('video');v.preload='metadata';v.src=media[mid].url;
  await new Promise(r=>{v.onloadedmetadata=r;v.onerror=r});const d=isFinite(v.duration)?v.duration:4;const end=Math.max(total(),S.t+d);
  const ov=it.kind==='ov';
  // loop by repeating the item to cover the timeline
  const n=ov||it.kind==='bg'?Math.max(1,Math.ceil((Math.max(total(),d)-S.t)/d)):1;
  for(let k=0;k<n;k++)S.v2.push({mid,name:it.name,d,s:S.t+k*d,in:0,out:d,sp:1,vol:0,mute:true,x:50,y:50,w:100,rot:0,op:ov?85:100,blend:ov?'screen':'source-over',ck:ckDef()});
  S.sel2=S.v2.length-1;renderV2();syncV2(true);draw();commit(true)}
let prevA=null;function preview(url){if(prevA){prevA.pause();prevA=null}prevA=new Audio(url);prevA.play().catch(()=>{});setTimeout(()=>{if(prevA)prevA.pause()},4000)}
const SHAPES={arrow:'سهم',arrow2:'سهم منحني',circle:'دايرة',ring:'حلقة',star:'نجمة',heart:'قلب',burst:'انفجار',bubble:'فقاعة كلام',check:'صح',cross:'غلط',bolt:'برق',under:'خط فرشاة',frame:'إطار',rect:'مستطيل',tri:'مثلث',sparkle:'لمعة'};
function shapeCanvas(k,color){const c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d');g.fillStyle=color;g.strokeStyle=color;g.lineWidth=18;g.lineCap='round';g.lineJoin='round';
  const P=(pts,close)=>{g.beginPath();pts.forEach((p,i)=>i?g.lineTo(p[0],p[1]):g.moveTo(p[0],p[1]));if(close)g.closePath()};
  if(k==='arrow'){P([[30,128],[210,128]]);g.stroke();P([[150,60],[220,128],[150,196]]);g.stroke()}
  else if(k==='arrow2'){g.beginPath();g.arc(128,150,80,Math.PI*1.1,Math.PI*1.95);g.stroke();P([[190,60],[212,100],[165,110]]);g.fill()}
  else if(k==='circle'){g.beginPath();g.arc(128,128,100,0,7);g.fill()}
  else if(k==='ring'){g.lineWidth=22;g.beginPath();g.arc(128,128,95,0,7);g.stroke()}
  else if(k==='star'){const p=[];for(let i=0;i<10;i++){const r=i%2?50:110,a=-Math.PI/2+i*Math.PI/5;p.push([128+r*Math.cos(a),128+r*Math.sin(a)])}P(p,1);g.fill()}
  else if(k==='heart'){g.beginPath();g.moveTo(128,220);g.bezierCurveTo(10,140,40,30,128,90);g.bezierCurveTo(216,30,246,140,128,220);g.fill()}
  else if(k==='burst'){const p=[];for(let i=0;i<24;i++){const r=i%2?70:115,a=i*Math.PI/12;p.push([128+r*Math.cos(a),128+r*Math.sin(a)])}P(p,1);g.fill()}
  else if(k==='bubble'){g.beginPath();g.roundRect(20,40,216,140,40);g.fill();P([[80,170],[60,230],[130,175]],1);g.fill()}
  else if(k==='check'){g.lineWidth=34;P([[50,135],[105,190],[210,70]]);g.stroke()}
  else if(k==='cross'){g.lineWidth=34;P([[60,60],[196,196]]);g.stroke();P([[196,60],[60,196]]);g.stroke()}
  else if(k==='bolt'){P([[150,15],[60,140],[120,140],[95,240],[200,100],[135,100]],1);g.fill()}
  else if(k==='under'){g.lineWidth=26;g.beginPath();g.moveTo(15,150);g.bezierCurveTo(80,110,150,190,240,120);g.stroke()}
  else if(k==='frame'){g.lineWidth=16;g.beginPath();g.roundRect(24,24,208,208,28);g.stroke()}
  else if(k==='rect'){g.beginPath();g.roundRect(20,60,216,136,24);g.fill()}
  else if(k==='tri'){P([[128,30],[225,215],[31,215]],1);g.fill()}
  else if(k==='sparkle'){g.beginPath();g.moveTo(128,10);g.quadraticCurveTo(138,118,246,128);g.quadraticCurveTo(138,138,128,246);g.quadraticCurveTo(118,138,10,128);g.quadraticCurveTo(118,118,128,10);g.fill()}
  return c}
async function addShape(k,color){const c=shapeCanvas(k,color);const blob=await new Promise(r=>c.toBlob(r,'image/png'));const f=new File([blob],'shape-'+k+'.png',{type:'image/png'});const mid=regMedia(f,'image');const img=new Image();await new Promise(r=>{img.onload=r;img.src=media[mid].url});
  S.ovs.push({mid,name:'شكل: '+SHAPES[k],img,s:S.t,e:S.t+3,x:50,y:50,w:24,rot:0,op:100,blend:'source-over',an:'pop',sh:true,rd:0});rov();draw();commit(true)}
// fonts
const FONTCSS={};
function loadFonts(){if(!LIB.m)return;let css='';for(const f of LIB.m.fonts)css+=`@font-face{font-family:'CR ${f.name}';src:url('lib/${f.file}');font-display:swap}`;
  const st=document.createElement('style');st.textContent=css;document.head.appendChild(st);
  const sel=$('#sfont');LIB.m.fonts.forEach(f=>{const o=document.createElement('option');o.value=`'CR ${f.name}',system-ui,sans-serif`;o.textContent=(f.lang==='ar'?'عربي: ':'EN: ')+f.name;sel.appendChild(o);document.fonts.load(`700 24px 'CR ${f.name}'`).then(()=>draw()).catch(()=>{})});
  TXA_FONTS=LIB.m.fonts.map(f=>[`'CR ${f.name}',system-ui,sans-serif`,f.name])}
let TXA_FONTS=[];
// ---- UI
function libTab(t){$$('#libtabs button').forEach(b=>b.classList.toggle('on',b.dataset.l===t));const box=$('#libbody');box.innerHTML='';const m=LIB.m;
  if(!m){box.innerHTML='<div class="note">المكتبة الجاهزة موجودة جوه تطبيق الأندرويد (نسخة الـAPK).</div>';return}
  if(t==='sfx'){const cats=[...new Set(m.sfx.map(x=>x.cat))];const names={};m.sfx.forEach(x=>names[x.cat]=x.catAr);
    box.innerHTML=`<div class="row" id="sfxcats">${cats.map(c=>`<button class="sm" data-c="${c}">${names[c]}</button>`).join('')}</div><div id="sfxl"></div>`;
    const show=c=>{$('#sfxl').innerHTML=m.sfx.filter(x=>x.cat===c).map((x,i)=>`<div class="sub" style="align-items:center"><span style="flex:1;font-size:12px;direction:ltr;text-align:left">${esc(x.name)}</span><button class="sm" data-p="${x.file}">▶</button><button class="sm" data-a="${x.file}">+</button></div>`).join('');};
    show(cats[0]);$('#sfxcats').onclick=e=>{const b=e.target.closest('[data-c]');if(b)show(b.dataset.c)};
    $('#sfxl').onclick=async e=>{const p=e.target.closest('[data-p]'),a=e.target.closest('[data-a]');if(p)preview('lib/'+p.dataset.p);if(a){const it=m.sfx.find(x=>x.file===a.dataset.a);await addLibAudio(it,S.t,0.8,true);rau();commit(true);qs('اتحط الصوت عند المؤشر')}}}
  else if(t==='music'){box.innerHTML=m.music.map(x=>`<div class="sub" style="align-items:center"><span style="flex:1;font-size:12px">${esc(x.name)} <small style="color:var(--mut)">${x.mood}</small></span><button class="sm" data-p="${x.file}">▶</button><button class="sm" data-a="${x.file}">+</button></div>`).join('')+'<div class="note">بتتحط بصوت واطي وبتتخفض تلقائي لما حد يتكلم.</div>';
    box.onclick=async e=>{const p=e.target.closest('[data-p]'),a=e.target.closest('[data-a]');if(p)preview('lib/'+p.dataset.p);if(a){const it=m.music.find(x=>x.file===a.dataset.a);await addLibAudio(it,0,0.35,false);rau();commit(true)}}}
  else if(t==='vid'){box.innerHTML='<div class="note">الخلفيات بتتحط فوق الفيديو (طبقة 2). اللايت ليك والأوفرلاي بتتدمج بسكرين.</div>'+m.vid.map(x=>`<div class="sub" style="align-items:center"><span style="flex:1;font-size:12px">${x.kind==='bg'?'🎨':'✨'} ${esc(x.name)}</span><button class="sm" data-a="${x.file}">+</button></div>`).join('');
    box.onclick=async e=>{const a=e.target.closest('[data-a]');if(a){await addLibVideo(m.vid.find(x=>x.file===a.dataset.a));qs('اتضافت')}}}
  else if(t==='shape'){box.innerHTML=`<div class="row" style="align-items:center"><input type="color" id="shc" value="#ffd23f" style="height:40px;width:54px;padding:2px;flex:none"><span class="note" style="margin:0">اللون</span></div><div class="row" id="shl2" style="margin-top:8px">${Object.entries(SHAPES).map(([k,v])=>`<button class="sm" data-s="${k}">${v}</button>`).join('')}</div><div class="lbl" style="margin-top:10px"><span>إيموجي</span></div><div class="row" id="emo2">${EMOJIS.map(e=>`<button class="sm" data-e="${e}" style="font-size:20px">${e}</button>`).join('')}</div>`;
    box.onclick=async e=>{const s=e.target.closest('[data-s]'),em=e.target.closest('[data-e]');if(s)await addShape(s.dataset.s,$('#shc').value);if(em){S.ovs.push(await addEmoji(em.dataset.e));rov();draw();commit(true)}}}
  else if(t==='font'){box.innerHTML=m.fonts.map(f=>`<div class="sub" style="align-items:center"><span style="flex:1;font-size:20px;font-family:'CR ${f.name}'">${f.lang==='ar'?'كتابة عربي تجربة':'Sample Text'}</span><small style="color:var(--mut)">${f.name}</small><button class="sm" data-f="${f.name}">استخدم</button></div>`).join('')+'<div class="note">"استخدم" بتغير خط الترجمة. خط كل نص بيتغير من قايمة النص.</div>';
    box.onclick=e=>{const b=e.target.closest('[data-f]');if(b){$('#sfont').value=`'CR ${b.dataset.f}',system-ui,sans-serif`;readLook()}}}
  else if(t==='lic'){const rows=[];const seen=new Set();for(const k of ['sfx','music','fonts','vid'])for(const x of m[k]){const key=x.pack+'|'+x.lic;if(seen.has(key))continue;seen.add(key);rows.push(x)}
    box.innerHTML=rows.map(x=>`<div class="note" style="margin:6px 0;border-bottom:1px solid var(--line);padding-bottom:6px"><b>${esc(x.pack)}</b><br>${esc(x.lic)}<br><span dir="ltr">${esc(x.url||'')}</span></div>`).join('')+'<div class="note">كل المحتوى CC0 أو SIL OFL أو من تصميمنا. CC0 مش بيحتاج ذكر المصدر، وهنا القايمة للشفافية.</div>'}
  else if(t==='stock'){stockUi(box)}}
async function initLib(){try{const r=await fetch('lib/manifest.json');if(!r.ok)throw 0;LIB.m=await r.json();loadFonts()}catch(e){LIB.m=null}
  $('#libtabs').onclick=e=>{const b=e.target.closest('[data-l]');if(b)libTab(b.dataset.l)};libTab('sfx')}
// ---- stock search (Pexels / Pixabay, user's own free API key)
function stockUi(box){
  box.innerHTML=`<div class="note">ستوك فيديو مجاني من Pexels أو Pixabay. بتكتب مفتاحك المجاني هنا (بيتخزن على موبايلك بس). الفيديوهات بتتنزل لمشروعك أنت، مش بتتحط في التطبيق.</div>
  <div class="lbl"><span>مفتاح Pexels</span></div><input type="password" id="kpx" dir="ltr" placeholder="Pexels API key" value="${esc(pref('pexels'))}">
  <div class="lbl"><span>مفتاح Pixabay</span></div><input type="password" id="kpb" dir="ltr" placeholder="Pixabay API key" value="${esc(pref('pixabay'))}">
  <div class="row" style="margin-top:8px"><input type="text" id="stq" placeholder="ابحث (انجليزي أفضل): city, ocean, coffee..."><select id="sto" style="flex:none"><option value="portrait">طولي</option><option value="landscape">عرضي</option></select></div>
  <div class="row" style="margin-top:8px"><button class="sm pri" id="stgo">بحث</button></div><div id="stres" style="margin-top:8px"></div>`;
  $('#kpx').oninput=e=>pref('pexels',e.target.value.trim());$('#kpb').oninput=e=>pref('pixabay',e.target.value.trim());
  const get=async(url,h,hv)=>{if(B&&B.httpGet){const r=JSON.parse(B.httpGet(url,h||'',hv||''));if(r.status!==200)throw new Error(r.status+' '+String(r.body).slice(0,100));return JSON.parse(r.body)}const r=await fetch(url,h?{headers:{[h]:hv}}:{});if(!r.ok)throw new Error(r.status);return r.json()};
  $('#stgo').onclick=async()=>{const q=$('#stq').value.trim();if(!q)return;const out=$('#stres');out.textContent='بنبحث...';const px=pref('pexels'),pb=pref('pixabay'),items=[];
    try{if(px){const d=await get(`https://api.pexels.com/videos/search?query=${encodeURIComponent(q)}&per_page=8&orientation=${$('#sto').value}`,'Authorization',px);for(const v of d.videos||[]){const fl=(v.video_files||[]).filter(f=>f.file_type==='video/mp4'&&f.width<=1080).sort((a,b)=>b.width-a.width)[0];if(fl)items.push({src:'Pexels',thumb:v.image,dur:v.duration,url:fl.link,page:v.url})}}
      if(pb){const d=await get(`https://pixabay.com/api/videos/?key=${encodeURIComponent(pb)}&q=${encodeURIComponent(q)}&per_page=8`);for(const h of d.hits||[]){const f=h.videos.medium||h.videos.small||h.videos.large;if(f&&f.url)items.push({src:'Pixabay',thumb:'https://i.vimeocdn.com/video/'+h.picture_id+'_295x166.jpg',dur:h.duration,url:f.url,page:h.pageURL})}}
      if(!px&&!pb){out.textContent='اكتب مفتاح Pexels أو Pixabay الأول (مجاني من موقعهم).';return}
      out.innerHTML=items.map((x,i)=>`<div class="sub" style="align-items:center"><span style="flex:1;font-size:12px">${x.src} · ${Math.round(x.dur)}ث</span><button class="sm" data-i="${i}">+ ضيف</button></div>`).join('')||'مفيش نتايج';
      out.onclick=async e=>{const b=e.target.closest('[data-i]');if(!b)return;const it=items[+b.dataset.i];b.textContent='بينزل...';try{const name='stock'+Date.now()+'.mp4';let blob;if(B&&B.download){const n=B.download(it.url,name);if(n<0)throw new Error('download');blob=await (await fetch('cache/'+name)).blob()}else blob=await (await fetch(it.url)).blob();
        await addFiles([new File([blob],name,{type:'video/mp4'})]);b.textContent='اتضاف ✓'}catch(er){b.textContent='فشل';qs('ما قدرناش ننزل الفيديو: '+(er.message||er))}}
    }catch(er){out.textContent='مشكلة: '+(er.message||er)}};
}

// ---------- command box (local parser + optional Gemini smart mode) ----------
const has=(s,...w)=>w.some(x=>s.includes(x));
function parseCmd(raw){const s=raw.toLowerCase().replace(/[\u064B-\u0652]/g,'').replace(/[إأآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه');const A=[];const num=(re,d)=>{const m=s.match(re);return m?+m[1]:d};
  if(has(s,'سكت','صمت','silence','فراغ'))A.push({a:'cut_silence'});
  if(has(s,'تكرار','repeat','بيعيد','اعاده'))A.push({a:'cut_repeats'});
  if(has(s,'ريلز','reel','شورت','short','tiktok','تيك'))A.push({a:'reel',sec:num(/(\d+)\s*(ث|sec|s\b)/,30)});
  if(has(s,'هوك','hook','افتتاح'))A.push({a:'hook'});
  if(has(s,'زوم','punch','تركيز','نبض'))A.push({a:'punch_ins'});
  if(has(s,'كلمه بكلمه','كلمة بكلمة','word by word','كابشن','ترجم','caption','subtitle'))A.push({a:s.includes('كلمه بكلمه')||s.includes('word')?'word_captions':'auto_subs'});
  if(has(s,'فلاش','flash'))A.push({a:'flash_cuts'});
  if(has(s,'ووش','whoosh','سوش','swish'))A.push({a:'sfx_cuts',cat:'whoosh'});
  if(has(s,'ضربه','hit','impact'))A.push({a:'sfx_cuts',cat:'hit'});
  if(has(s,'بطيء','slow','سلو'))A.push({a:'ramp',kind:'slow'});
  if(has(s,'سريع','fast','تسريع'))A.push({a:'ramp',kind:'fast'});
  if(has(s,'هيرو','hero','bullet','رصاصه'))A.push({a:'ramp',kind:s.includes('bullet')||s.includes('رصاص')?'bullet':'hero'});
  if(has(s,'سينمائي','cinema','cine','سينما'))A.push({a:'grade',name:'cine'},{a:'fx',kind:'bars'},{a:'fx',kind:'vignette',len:9999});
  if(has(s,'دافي','warm'))A.push({a:'grade',name:'warm'});
  if(has(s,'ابيض واسود','bw','noir'))A.push({a:'grade',name:'bw'});
  if(has(s,'جليتش','glitch'))A.push({a:'fx',kind:'glitch'});
  if(has(s,'vhs','قديم'))A.push({a:'fx',kind:'vhs',len:9999});
  if(has(s,'اهتزاز','shake'))A.push({a:'fx',kind:'shake'});
  if(has(s,'تقسيم','split'))A.push({a:'split_screen'});
  if(has(s,'استوديو','studio','تنقيه','صوت نضيف'))A.push({a:'studio_audio'});
  if(has(s,'موسيق','music','لوفاي','lofi')){A.push({a:'music',mood:has(s,'هادي','lofi','لوفاي','chill')?'chill':has(s,'حماس','hype','energy')?'hype':'any'})}
  const m=s.match(/(\d+)\s*(ثانيه|ثواني|ث|sec|seconds)/);if(m&&!A.some(x=>x.a==='reel'))A.push({a:'fit',sec:+m[1]});
  return A}
async function runActions(A){const log=[];
  for(const x of A){try{switch(x.a){
    case 'cut_silence':{const n=await cutSilence(x.min||0.45);log.push('سكتات: '+n);break}
    case 'cut_repeats':{const n=await cutRepeats();log.push('تكرار: '+n);break}
    case 'reel':await makeReel(x.sec||30);log.push('ريلز '+(x.sec||30)+'ث');break;
    case 'hook':await addHook(x.text);log.push('هوك');break;
    case 'punch_ins':await punchIns();log.push('زوم');break;
    case 'word_captions':await wordCaptions();log.push('كابشن كلمة بكلمة');break;
    case 'auto_subs':if(!S.subs.length){$('#auto').click();log.push('بدأت الترجمة التلقائية (استنى تخلص وبعدين اطلب تاني)')}break;
    case 'flash_cuts':flashAtCuts();log.push('فلاش');break;
    case 'sfx_cuts':await sfxAtCuts(x.cat||'whoosh');log.push('صوت على القطع');break;
    case 'ramp':await speedRamp(x.kind);log.push('سبيد '+x.kind);break;
    case 'grade':gradePreset(x.name);log.push('فلتر');break;
    case 'fx':addFx(x.kind,x.len>999?0:undefined,x.len>999?Math.max(total(),3):x.len);log.push('إفكت '+x.kind);break;
    case 'split_screen':splitScreen();log.push('تقسيم شاشة');break;
    case 'studio_audio':studioAudio();log.push('صوت استوديو');break;
    case 'fit':await fitLength(x.sec);log.push('ضبط الطول');break;
    case 'text':{S.txts.push({s:x.s==null?S.t:x.s,e:(x.s==null?S.t:x.s)+(x.len||3),t:String(x.t||''),size:130,color:'#ffffff',y:50,anim:x.anim&&TXA[x.anim]?x.anim:'pop',bg:false,stroke:true,sh:true});rt();renderTL();draw();commit(true);log.push('نص');break}
    case 'music':{if(!LIB.m)break;const L=LIB.m.music;const pick=x.mood==='hype'?L.filter(m=>/Electronic|Beat|Funky|Keep/i.test(m.name)):x.mood==='chill'?L.filter(m=>/lofi|Chill|Ambient|Snow|Autumn|jazz/i.test(m.name)):L;const it=(pick.length?pick:L)[Math.floor(Math.random()*(pick.length||L.length))];const a=await addLibAudio(it,0,0.3,false);for(let k=1;k*a.d<total()&&k<20;k++)await addLibAudio(it,k*a.d,0.3,false);rau();commit(true);log.push('موسيقى: '+it.name);break}
  }}catch(e){log.push('تعذر '+x.a+': '+(e.message||e))}}
  return log}
// Gemini
const GEM='gemini-2.5-flash';
async function gemini(prompt,json){const key=pref('gemini');if(!key)throw new Error('اكتب مفتاح Gemini الأول');
  const body=JSON.stringify({contents:[{role:'user',parts:[{text:prompt}]}],generationConfig:json?{responseMimeType:'application/json',temperature:0.3}:{temperature:0.8}});
  const url=`https://generativelanguage.googleapis.com/v1beta/models/${GEM}:generateContent`;let status,text;
  if(B&&B.httpPost){const r=JSON.parse(B.httpPost(url,body,'x-goog-api-key',key));status=r.status;text=r.body}else{const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json','x-goog-api-key':key},body});status=r.status;text=await r.text()}
  if(status===429)throw new Error('وصلت للحد المجاني (بالدقيقة أو باليوم). جرب بعد شوية.');
  if(status===400||status===403)throw new Error('المفتاح غير صالح أو غير مسموح ('+status+')');
  if(status!==200)throw new Error('خطأ '+status);
  const d=JSON.parse(text);return(d.candidates&&d.candidates[0]&&d.candidates[0].content.parts.map(p=>p.text||'').join(''))||''}
const GEMSYS=`You control a video editor. Reply ONLY with JSON {"actions":[...],"say":"short Arabic note"}. Allowed actions: {"a":"cut_silence"},{"a":"cut_repeats"},{"a":"reel","sec":N},{"a":"hook","text":"..."},{"a":"punch_ins"},{"a":"word_captions"},{"a":"flash_cuts"},{"a":"sfx_cuts","cat":"whoosh|hit"},{"a":"ramp","kind":"hero|fast|slow|bullet"},{"a":"grade","name":"cine|warm|cool|bw|vivid|vintage|teal|noir|pastel"},{"a":"fx","kind":"flash|glitch|shake|zoom|blur|pixel|vhs|grain|bars|vignette"},{"a":"split_screen"},{"a":"studio_audio"},{"a":"fit","sec":N},{"a":"music","mood":"chill|hype|any"},{"a":"text","t":"...","anim":"pop|blurin|kashida|wordup|glitch"}. Use only what the user asked for.`;
function transcript(){return S.subs.map(x=>`[${x.s.toFixed(1)}-${x.e.toFixed(1)}] ${x.t}`).join('\n').slice(0,6000)}
async function smartCmd(txt){const ctx=`Timeline: ${total().toFixed(1)}s, ${S.clips.length} clips.\nTranscript (may be empty):\n${transcript()}\nUser request: ${txt}`;
  const out=await gemini(GEMSYS+'\n'+ctx,true);let j;try{j=JSON.parse(out.replace(/^```json|```$/g,''))}catch(e){throw new Error('رد غير مفهوم من Gemini')}
  const ok=new Set(['cut_silence','cut_repeats','reel','hook','punch_ins','word_captions','flash_cuts','sfx_cuts','ramp','grade','fx','split_screen','studio_audio','fit','music','text']);
  const A=(j.actions||[]).filter(x=>x&&ok.has(x.a)).slice(0,12);return{A,say:j.say||''}}
async function smartHook(){if(!S.subs.length)throw new Error('اعمل ترجمة تلقائية الأول');const o=await gemini(`Write 3 short punchy hook lines (max 8 words each) in the same language as this video transcript, to open a short video. One per line, no numbering.\n${transcript()}`);return o.split('\n').map(x=>x.trim()).filter(Boolean).slice(0,3)}
async function smartCaptionFix(){if(!S.subs.length)throw new Error('اعمل ترجمة تلقائية الأول');const L=S.subs.map((x,i)=>i+'|'+x.t).join('\n').slice(0,7000);const o=await gemini(`Fix spelling and punctuation of these subtitle lines without changing meaning or language. Wrap 1 to 2 key words per line in *asterisks*. Return JSON {"lines":["..."]} with exactly ${S.subs.length} items in order.\n${L}`,true);const j=JSON.parse(o);if(!j.lines||j.lines.length!==S.subs.length)throw new Error('عدد السطور اختلف، اتلغى');j.lines.forEach((t,i)=>S.subs[i].t=String(t));rs();draw();commit(true);return j.lines.length}
async function smartUnderstand(){if(!S.clips.length)throw new Error('ضيف فيديو');const c=S.clips[Math.max(0,S.sel)];const frames=[];const m=media[c.mid];const v=document.createElement('video');v.muted=true;v.src=m.url;await new Promise(r=>{v.onloadedmetadata=r});const cc=document.createElement('canvas');const sc=Math.min(1,384/v.videoWidth);cc.width=v.videoWidth*sc;cc.height=v.videoHeight*sc;
  for(let k=0;k<6;k++){v.currentTime=c.in+(c.out-c.in)*(k+0.5)/6;await new Promise(r=>{v.onseeked=r});cc.getContext('2d').drawImage(v,0,0,cc.width,cc.height);frames.push(cc.toDataURL('image/jpeg',0.6).split(',')[1])}
  const key=pref('gemini');const parts=[{text:'These are 6 frames from one video clip in order. In Arabic (Egyptian), in at most 5 short lines: what is the content, the best moment index (1-6) for a hook, and what editing style fits. Transcript:\n'+transcript().slice(0,2000)},...frames.map(d=>({inline_data:{mime_type:'image/jpeg',data:d}}))];
  const body=JSON.stringify({contents:[{role:'user',parts}]});const url=`https://generativelanguage.googleapis.com/v1beta/models/${GEM}:generateContent`;let r;
  if(B&&B.httpPost)r=JSON.parse(B.httpPost(url,body,'x-goog-api-key',key));else{const q=await fetch(url,{method:'POST',headers:{'content-type':'application/json','x-goog-api-key':key},body});r={status:q.status,body:await q.text()}}
  if(r.status!==200)throw new Error('خطأ '+r.status);const d=JSON.parse(r.body);return d.candidates[0].content.parts.map(p=>p.text||'').join('')}
// UI
{const gk=$('#gkey');gk.value=pref('gemini');gk.oninput=()=>pref('gemini',gk.value.trim());
 const say=(m,ok)=>{$('#cmdout').textContent=m};
 $('#cmdgo').onclick=async()=>{const txt=$('#cmdtxt').value.trim();if(!txt)return;$('#cmdgo').disabled=true;try{let A,note='';
   if($('#smart').checked&&pref('gemini')){say('Gemini بيفكر...');const r=await smartCmd(txt);A=r.A;note=r.say}else A=parseCmd(txt);
   if(!A.length){say('ما فهمتش طلب محدد. جرب: "شيل السكتات"، "اعمل ريلز 30 ثانية"، "ضيف هوك"، "كابشن كلمة بكلمة"، "زوم على الكلام"، "ستايل سينمائي". أو فعّل الوضع الذكي.');return}
   const log=await runActions(A);say('اتنفذ: '+log.join(' · ')+(note?'\n'+note:''))}catch(e){say('مشكلة: '+(e.message||e))}$('#cmdgo').disabled=false};
 $('#shook').onclick=async()=>{try{say('بيكتب...');const L=await smartHook();$('#cmdout').innerHTML='';L.forEach(t=>{const b=document.createElement('button');b.className='sm';b.style.margin='3px';b.textContent=t;b.onclick=()=>addHook(t);$('#cmdout').appendChild(b)})}catch(e){say(e.message)}};
 $('#sfix').onclick=async()=>{try{say('بيصحح...');const n=await smartCaptionFix();say('اتصححت '+n+' سطر. ↶ للتراجع.')}catch(e){say(e.message)}};
 $('#sund').onclick=async()=>{try{say('بيحلل اللقطة...');say(await smartUnderstand())}catch(e){say(e.message)}};
 $$('#qt [data-q]').forEach(b=>b.onclick=async()=>{const q=b.dataset.q;try{
   if(q==='sil')await cutSilence();else if(q==='rep')await cutRepeats();else if(q==='punch')await punchIns();else if(q==='hook')await addHook($('#hooktxt').value.trim());else if(q==='flash')flashAtCuts();else if(q==='whoosh')await sfxAtCuts('whoosh');else if(q==='hit')await sfxAtCuts('hit',0.7);else if(q==='wcap')await wordCaptions();else if(q==='reel')await makeReel(+$('#reelsec').value||30);else if(q==='split')splitScreen();else if(q==='studio')studioAudio();else if(q==='fit')await fitLength(+$('#fitsec').value);else if(q==='hero'||q==='fast'||q==='bullet'||q==='slow')await speedRamp(q);
   else if(q==='autosubs')$('#auto').click()}catch(e){qs('مشكلة: '+(e.message||e))}});
 $('#gradesel').onchange=e=>{if(e.target.value)gradePreset(e.target.value)};
}

initLib();
window.__cr={S,seekTo,draw,play,pause,addFiles,snap,hist};
readLook();renderAll();syncMasterUi();commit(true);updTime();
            }
