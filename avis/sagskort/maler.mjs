// Maleren i ren Node: former (SVG) -> papir, gouache og farveblyant. Bruger kun resvg og jpeg-js, som robotten allerede har. Ingen browser.
import fs from "node:fs";
import {Resvg} from "@resvg/resvg-js";
import jpeg from "jpeg-js";
export const W=1600,H=900,NP=W*H;
let sd=7;export const frø=n=>{sd=n>>>0};export const R=()=>{sd=(Math.imul(sd,1664525)+1013904223)>>>0;return sd/4294967296},rn=(a,b)=>a+(b-a)*R();
export const kl=(v,a=0,b=1)=>v<a?a:v>b?b:v,sm=(a,b,x)=>{x=kl((x-a)/(b-a));return x*x*(3-2*x)},mix=(a,b,t)=>a+(b-a)*t;
const tb=new Float32Array(65536);for(let i=0;i<65536;i++)tb[i]=R();
export const n2=(x,y,s=0)=>{x+=s*37.7+4000;y+=s*91.3+4000;const X=x|0,Y=y|0,f=x-X,g=y-Y,a=((Y&255)<<8),b=(((Y+1)&255)<<8),c=X&255,d=(X+1)&255,p=f*f*(3-2*f),q=g*g*(3-2*g);return(tb[a+c]*(1-p)+tb[a+d]*p)*(1-q)+(tb[b+c]*(1-p)+tb[b+d]*p)*q};
export const hx=c=>"#"+c.toString(16).padStart(6,"0"),bl=(a,b,t)=>[16,8,0].reduce((s,q)=>s|(Math.round(mix((a>>q)&255,(b>>q)&255,t))<<q),0);
export const BLY=0x43322E;
const T=new Float32Array(NP);for(let y=0;y<H;y++)for(let x=0;x<W;x++){const v=.42*n2(x/1.7,y/1.7,1)+.36*n2(x/3.4,y/3.2,2)+.22*n2(x/8,y/7,3);T[y*W+x]=kl((v-.5)*2.1+.5)}
export const f1=v=>Math.round(v*10)/10,sti=(P,z)=>"M"+P.map(p=>f1(p[0])+" "+f1(p[1])).join("L")+(z?"Z":"");
// Et blyantsstrøg med tryk: let an, lidt levende i bredden, løftet til sidst. Midterlinjen flyttes højst 0,7 px
export const strøg=(P,w,o={})=>{let U=[];for(let i=0;i<P.length-1;i++){const[a,b]=[P[i],P[i+1]],n=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/9));for(let k=0;k<n;k++)U.push([mix(a[0],b[0],k/n),mix(a[1],b[1],k/n)])}U.push(P[P.length-1]);if(U.length<2)return"";const s=R()*900,am=o.ro??.7,n=U.length,V=[],Q=[];let L=0;
 for(let i=0;i<n;i++){const a=U[Math.max(0,i-1)],b=U[Math.min(n-1,i+1)],dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy)||1;L+=i?Math.hypot(U[i][0]-U[i-1][0],U[i][1]-U[i-1][1]):0;const e=Math.min(1,.55+Math.min(i,n-1-i)*.2),r=w*.5*(o.jævn?1:e)*(1+(n2(L/60,s)-.5)*.5),j=(n2(L/70,s+50)-.5)*2*am;V.push([U[i][0]-dy/l*(r+j),U[i][1]+dx/l*(r+j)]);Q.push([U[i][0]+dy/l*(r-j),U[i][1]-dx/l*(r-j)])}
 return sti([...V,...Q.reverse()],1)};
// ---- lærredet: en liste af lag i malerækkefølge. fl: farvet flade (dækker streger bag sig). bly: streg
export const lærred=()=>{const M=[],S=[],D=[],F=[];return{def:s=>D.push(s),
 // En færdig figur (gennemsigtig PNG) lægges øverst med en blød skygge på jorden
 figur:(fil,x,y,b,h,o={})=>F.push({fil,x,y,b,h,...o}),
 fl:(d,c,o={})=>{const a=`fill-rule="evenodd"${o.klip?` clip-path="url(#${o.klip})"`:""}`,q=o.w?`fill="none" stroke-width="${f1(o.w)}" stroke-linecap="${o.ende||"round"}" stroke-linejoin="round"`:"";if(!d)return;M.push(`<path d="${d}" ${a} ${o.w?q+` stroke="${hx(c)}"`:`fill="${hx(c)}"`}${o.a?` opacity="${o.a}"`:""}/>`);if(!o.gennem)S.push(`<path d="${d}" ${a} ${o.w?q+' stroke="#000"':'fill="#000"'}/>`)},
 bly:(d,c=BLY,s=1,o={})=>{if(d)S.push(`<path d="${d}" fill="${hx(c)}" fill-opacity="${s}"${o.klip?` clip-path="url(#${o.klip})"`:""}/>`)},
 billede:(ground)=>{const rend=(L,bag)=>new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs>${D.join("")}</defs><rect width="${W}" height="${H}" fill="${bag}"/>${L.join("")}</svg>`,{font:{loadSystemFonts:false}}).render().pixels;
  // Stregen tegnes to gange: farven for sig og dækningen for sig (hvid på sort), så fladerne foran dækker den
  const P=rend(M,hx(ground)),C=rend(S,"#000"),K=rend(S.map(s=>s.replace(/fill="#(?!000")[0-9a-f]{6}"/,'fill="#fff"')),"#000"),ud=new Uint8Array(NP*4);
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){const i=y*W+x,u=kl(Math.round(x-1+(n2(x/22,y/22,3)-.5)*3+(n2(x/5,y/5,4)-.5)*1.4),0,W-1),v=kl(Math.round(y-.7+(n2(x/22,y/22,23)-.5)*3+(n2(x/5,y/5,24)-.5)*1.4),0,H-1),j=(v*W+u)*4,k=K[i*4]/255;
   const st=1+(n2((x*.995+y*.1)/120,(y*.995-x*.1)/5,5)-.5)*.045+(n2(x/110,y/90,8)-.5)*.05+(T[i]-.5)*.045+.022,tynd=sm(.80,1,T[i])*.10;
   const q=k?kl((k*1.42+T[i]*.62-.80+(n2(x/130,y/120,7)-.36)*.35)*1.7)*(.92+.2*(n2(x/45,y/45,9)-.5)):0,L=1+(T[i]-T[Math.max(0,i-W-1)])*.05;
   for(let c=0;c<3;c++){let f=P[j+c]*st;f=mix(f,[247,242,230][c],tynd);if(q>0)f=mix(f,k?C[i*4+c]/k:0,q);ud[i*4+c]=kl(f*L,0,255)}ud[i*4+3]=255}
  if(F.length){const g=F.map(q=>`<g transform="translate(${f1(q.x)} ${f1(q.y)}) rotate(${f1(q.v||0)})${q.spejl?" scale(-1 1)":""}"><image x="${f1(-(q.fod??q.b/2))}" y="${f1(-q.h)}" width="${f1(q.b)}" height="${f1(q.h)}" href="data:image/png;base64,${fs.readFileSync(q.fil).toString("base64")}"/></g>`).join(""),svg=t=>new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${t}</svg>`,{font:{loadSystemFonts:false}}).render().pixels,sk=svg(F.map(q=>`<g transform="translate(${f1(q.x)} ${f1(q.y)}) rotate(${f1(q.v||0)})">`+[1,.86,.7].map(z=>`<ellipse cx="${f1(q.b*.5-(q.fod??q.b/2)+q.b*.03)}" cy="${f1(-q.b*.012)}" rx="${f1(q.b*.52*z)}" ry="${f1(q.b*.05*z+4)}" fill="#5A5468" fill-opacity=".22"/>`).join("")+"</g>").join("")),fi=svg(g);
   // resvg giver farver, der allerede er ganget med dækningen
   for(const p of[sk,fi])for(let i=0;i<NP;i++){const a=p[i*4+3]/255;if(a)for(let c=0;c<3;c++)ud[i*4+c]=kl(ud[i*4+c]*(1-a)+p[i*4+c],0,255)}}
  return ud}}};
export const gem=(ud,b=800,kv=82)=>{const h=Math.round(b*H/W),o=Buffer.alloc(b*h*4),f=W/b;for(let y=0;y<h;y++)for(let x=0;x<b;x++){let s=[0,0,0],n=0;for(let v=Math.floor(y*f);v<Math.min(H,(y+1)*f);v++)for(let u=Math.floor(x*f);u<Math.min(W,(x+1)*f);u++){const i=(v*W+u)*4;s[0]+=ud[i];s[1]+=ud[i+1];s[2]+=ud[i+2];n++}const j=(y*b+x)*4;for(let c=0;c<3;c++)o[j+c]=s[c]/n;o[j+3]=255}return jpeg.encode({data:o,width:b,height:h},kv).data};
export const maske=(d,w=0)=>{const p=new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${W+80}" height="${H+80}"><g transform="translate(40 40)">${d}</g></svg>`,{font:{loadSystemFonts:false}}).render().pixels,m=new Float32Array((W+80)*(H+80));for(let i=0;i<m.length;i++)m[i]=p[i*4+3]/255;return m};
