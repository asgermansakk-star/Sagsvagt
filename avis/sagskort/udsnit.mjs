// Vælger kortets udsnit, zoom, retning og figurens plads ud fra sagen. Intet sættes i hånden pr. sag.
import {createHash} from "node:crypto";import {midte} from "./hent.mjs";import {klipL} from "./geo.mjs";
const kl=(v,a,b)=>Math.max(a,Math.min(b,v)),mix=(a,b,t)=>a+(b-a)*t;
// Figurerne: kører (følger vejen) eller står (ved siden af vejen, så de mærkede steder kan ses). b: bredde i billedet
export const FIGUR={ingen:{b:0,"kører":1,lodret:1},bus:{b:600,"kører":1,varianter:["bus","stoppested"]},cykelroedt:{b:380,"kører":1},gravko:{b:560},boligskole:{b:430,"kører":1,lodret:1},byggeri:{b:380,"kører":1,lodret:1},lys:{b:400,"kører":1,lodret:1}};
const tal=(id,n)=>parseInt(createHash("sha256").update(id+"#"+n).digest("hex").slice(0,8),16)/4294967296;
// Den retning, vejen (eller punkterne) har omkring et sted: hovedaksen i de punkter, der er i udsnittet
const akse=(P,f,r)=>{const kx=111320*Math.cos(f.lat*Math.PI/180),Q=P.map(p=>[(p[0]-f.lon)*kx,-(p[1]-f.lat)*111320]).filter(q=>Math.hypot(...q)<r);if(Q.length<2)return 0;const mx=Q.reduce((s,q)=>s+q[0],0)/Q.length,my=Q.reduce((s,q)=>s+q[1],0)/Q.length;let a=0,b=0,c=0;for(const[x,y]of Q){a+=(x-mx)**2;b+=(x-mx)*(y-my);c+=(y-my)**2}return .5*Math.atan2(2*b,a-c)};
// Punkter med jævn afstand langs gaden, sorteret efter hovedretningen
const langs=k=>{const U=[];for(const l of k.linjer)for(let i=0;i<l.length-1;i++)for(let t=0;t<1;t+=.25)U.push([mix(l[i][0],l[i+1][0],t),mix(l[i][1],l[i+1][1],t)]);const m=midte(k),v=akse(U,m,1e6),kx=Math.cos(m.lat*Math.PI/180);return U.sort((p,q)=>((p[0]-q[0])*kx*Math.cos(v)-(p[1]-q[1])*Math.sin(v)))};
// brugt: de udsnit, stedet allerede har i arkivet. Ligner det nye et af dem, prøves næste bud
export function udsnit(k,sag,idé,brugt=[]){const F=FIGUR[sag.figur],m=midte(k),L=k.linjer?langs(k):null;
 for(let n=0;n<80;n++){const r=q=>tal(sag.id,q+n*7),nr=brugt.filter(b=>b.slags===sag.figur).length,V=F.varianter||[sag.figur],o={slags:sag.figur,figur:sag.figur==="ingen"?"":V[nr%V.length],fb:(V[nr%V.length]==="stoppested"?440:F.b)*(idé==="c"?.72:1),lodret:F.lodret,kryds:sag.kryds||[]};let f=k.linjer?L[Math.floor(mix(.22,.78,r(1))*(L.length-1))]:[m.lon,m.lat],br={a:mix(1700,2900,r(2)),b:mix(820,1150,r(2)),c:mix(7600,10500,r(2))}[idé];
  // Korte gader og punkter har kun ét midtpunkt: når de almindelige bud er brugt, må kortet gå tættere på eller længere ud
  if(n>11)br={a:mix(1000,4000,r(6)**1.6),b:mix(560,1900,r(6)**1.6),c:mix(5200,15000,r(6)**1.6)}[idé];
  if(!k.linjer&&k.omrids){br=Math.max(br,m.b*mix(1.5,1.9,r(2)))}
  if(o.kryds.length){const X=o.kryds.map(p=>p[0]),Y=o.kryds.map(p=>p[1]);f=[(Math.min(...X)+Math.max(...X))/2,(Math.min(...Y)+Math.max(...Y))/2];const q=Math.hypot((Math.max(...X)-Math.min(...X))*62700,(Math.max(...Y)-Math.min(...Y))*111320);if(idé!=="b")br=Math.max(br*.8,q*1.28);else{// tæt på: flest mulige kryds i ét billede
    let bedst=0;for(const p of o.kryds)for(const s of o.kryds){const c=[(p[0]+s[0])/2,(p[1]+s[1])/2],i=o.kryds.filter(z=>Math.hypot((z[0]-c[0])*62700,(z[1]-c[1])*111320)<br*.36).length;if(i>bedst){bedst=i;f=c}}}}
  o.lon=f[0];o.lat=f[1];o.br=br;o.rot=idé==="c"?0:k.linjer?kl(-akse(o.kryds.length>1?o.kryds:L,{lon:f[0],lat:f[1]},o.kryds.length>1?1e6:br*.42),-1.2,1.2):0;if(Math.abs(o.rot)<.06)o.rot=0;
  o.spejl=F["kører"]&&!F.lodret&&r(3)<.5;// Samme figur igen på samme sted kører altid den anden vej
  const før=brugt.filter(b=>b.figur===o.figur).pop();if(før&&F["kører"]&&!F.lodret)o.spejl=!før.spejl;const højre=r(4)<.5;o.fx=F["kører"]?mix(.46,.56,r(5)):højre?mix(.62,.70,r(5)):mix(.34,.42,r(5));if(!F["kører"])o.fy=.94;o.cy=!o.figur?.55:F["kører"]?.70:.34;
  // Nævner sagen flere steder, stilles figuren på vejen i det største mellemrum, så mærkerne kan ses
  if(o.kryds.length>1){const kx=62700*1600/o.br,c=Math.cos(o.rot),d=Math.sin(o.rot),X=o.kryds.map(p=>((p[0]-o.lon)*kx*c+(p[1]-o.lat)*111320*1600/o.br*d)/1600+.5).filter(x=>x>.02&&x<.98).sort((a,b)=>a-b);let g=0;for(let i=1;i<X.length;i++)if(X[i]-X[i-1]>g){g=X[i]-X[i-1];o.fx=(X[i]+X[i-1])/2}o.fb=Math.min(o.fb,Math.max(230,g*1600*.86));o.spejl=false}
  // Ens: samme figur kræver et klart andet udsnit; en anden figur kræver mindst et mærkbart andet. C viser altid hele gaden, så dér er det figuren, der skiller
  const ens=brugt.some(b=>{const d=Math.hypot((b.lon-o.lon)*62700,(b.lat-o.lat)*111320)/o.br,z=Math.abs(b.br-o.br)/o.br,s=b.figur===o.figur;return s?(b.spejl===o.spejl||idé!=="c")&&d<.45&&z<.3:idé!=="c"&&d<.28&&z<.3});if(!ens){o.forsøg=n+1;return o}}
 return null}
