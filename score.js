'use strict';
/* score.js — スコア計算モジュール
 * window.Score として公開。現行 index.html のスコア計算ロジックを
 * 忠実に移植。同じデータで現行版と同点数になる。
 * 指標定義・重み・しきい値・丸め方はこのファイルが正源。
 * auto-rest.md：ユーザー編集欄なし。設計値で固定。
 */
(function(){

const IND_DEFS=[
 {k:'val',g:'p',n:'XRPL の利用の大きさに対する値段（過去の真ん中の値に対する倍率）',u:'倍',w:14,zero:1.5,full:0.5,d:2},
 {k:'dd', g:'p',n:'過去最高値からの下落率',u:'%',w:8,zero:0,full:70,d:1},
 {k:'ma', g:'p',n:'200日移動平均に対する倍率',u:'倍',w:8,zero:1.5,full:0.7,d:2},
 {k:'pos',g:'p',n:'過去4年の値幅の中の位置',u:'%',w:6,zero:100,full:0,d:1},
 {k:'btc',g:'p',n:'XRP/BTC 比率の200日平均に対する倍率',u:'倍',w:3,zero:1.3,full:0.7,d:2},
 {k:'rsiw',g:'t',n:'週足 RSI（14）',u:'',w:3,zero:70,full:30,d:1},
 {k:'fng',g:'t',n:'恐怖と欲の指数（Alternative.me）',u:'',w:3,zero:75,full:20,d:0},
 {k:'rsid',g:'t',n:'日足 RSI（14）',u:'',w:2,zero:70,full:30,d:1},
 {k:'fund',g:'t',n:'資金調達率（直近7日の平均・8時間あたり）',u:'%',w:1,zero:0.03,full:-0.01,d:4},
 {k:'biz',g:'f',n:'事業の評価（中身の段階と、XRP への結びつき）',u:'点',w:14,zero:0,full:100,d:0},
 {k:'man',g:'f',n:'リップル社と XRP の材料（自分で付けた点）',u:'点',w:8,zero:0,full:100,d:0},
 {k:'stb',g:'f',n:'XRPL のステーブルコイン残高（RLUSD など）の90日の増減',u:'%',w:4,zero:-10,full:30,d:1},
 {k:'tvl',g:'f',n:'XRPL に預けられた資産の90日の増減（XRP の値動きを除く）',u:'%',w:4,zero:-20,full:30,d:1},
 {k:'dex',g:'f',n:'XRPL の DEX の出来高（直近30日 ÷ その前の90日）',u:'倍',w:2,zero:0.6,full:1.5,d:2},
 {k:'exch',g:'w',n:'取引所などの口座の残高の30日の増減（減る＝引き出されている）',u:'%',w:10,zero:5,full:-5,d:2},
 {k:'whale',g:'w',n:'大口の口座の残高の30日の増減（増える＝買い集めている）',u:'%',w:10,zero:-5,full:5,d:2}
];

/* 設計固定値 */
const SCORE_CFG={strong:70,ok:50,minF:40,sigTh:40,budget:30000,mStrong:2,mOk:1,mSkip:0};

/* 中央値 */
function median(a){
 if(!a.length)return null;
 const s=a.slice().sort((p,q)=>p-q),m=s.length>>1;
 return s.length%2?s[m]:(s[m-1]+s[m])/2;
}

/* 指標配列の構築。現行 index.html の build() と完全一致 */
function build(x,btcMap,fngMap,ext){
 const n=x.length,ts=x.map(r=>r[0]),c=x.map(r=>r[3]),h=x.map(r=>r[1]);
 const A=()=>new Array(n).fill(null);
 const ind={dd:A(),ma:A(),rsiw:A(),fng:A(),rsid:A(),pos:A(),btc:A(),fund:A(),man:A(),biz:A(),stb:A(),tvl:A(),dex:A(),exch:A(),whale:A(),val:A()};
 const D=864e5,stb=ext.stb,tvl=ext.tvl,dex=ext.dex,R=[];
 for(let i=90;i<n;i++){const t=ts[i];
  const sv=stb.get(t),tv=tvl.get(t);
  if(sv&&tv&&dex.has(t)&&dex.has(t-29*D)){let a=0,ok=true;for(let j=0;j<30;j++){const v=dex.get(t-j*D);if(v==null){ok=false;break}a+=v}
   if(ok&&a>0){const r=c[i]/Math.cbrt(sv*tv*(a/30));R.push(r);if(R.length>=180)ind.val[i]=r/median(R)}}
  const s1=stb.get(t),s0=stb.get(t-90*D);if(s1&&s0)ind.stb[i]=(s1-s0)/s0*100;
  const v1=tvl.get(t),v0=tvl.get(t-90*D);if(v1&&v0&&ts[i-90]===t-90*D){const r1=v1/c[i],r0=v0/c[i-90];ind.tvl[i]=(r1-r0)/r0*100}
  if(dex.has(t)&&dex.has(t-119*D)){let a=0,b=0,ok=true;for(let j=0;j<120;j++){const v=dex.get(t-j*D);if(v==null){ok=false;break}if(j<30)a+=v;else b+=v}if(ok&&b>0)ind.dex[i]=(a/30)/(b/90)}
 }
 for(const k of['stb','tvl','dex','val'])if(n>1&&ind[k][n-1]==null)ind[k][n-1]=ind[k][n-2];
 let ath=0,sum=0,ag=0,al=0;
 let wk=null,lastWk=null,wg=0,wl=0,wn=0;
 const rq=[];let rs=0;let lastF=null;
 for(let i=0;i<n;i++){
  ath=Math.max(ath,h[i]);ind.dd[i]=(1-c[i]/ath)*100;
  sum+=c[i];if(i>=200)sum-=c[i-200];if(i>=199)ind.ma[i]=c[i]/(sum/200);
  if(i>0){const ch=c[i]-c[i-1],g=Math.max(ch,0),l=Math.max(-ch,0);
   if(i<=14){ag+=g/14;al+=l/14}else{ag=(ag*13+g)/14;al=(al*13+l)/14}
   if(i>=14)ind.rsid[i]=al===0?100:100-100/(1+ag/al)}
  const w=Math.floor((ts[i]/864e5+3)/7);
  if(wk!==null&&w!==wk){const pc=c[i-1];
   if(lastWk!==null){const ch=pc-lastWk,g=Math.max(ch,0),l=Math.max(-ch,0);wn++;
    if(wn<=14){wg+=g/14;wl+=l/14}else{wg=(wg*13+g)/14;wl=(wl*13+l)/14}}
   lastWk=pc}
  wk=w;
  if(wn>=14){const ch=c[i]-lastWk,g=(wg*13+Math.max(ch,0))/14,l=(wl*13+Math.max(-ch,0))/14;ind.rsiw[i]=l===0?100:100-100/(1+g/l)}
  if(i>=365){let lo=Infinity,hi=0;for(let j=Math.max(0,i-1459);j<=i;j++){if(c[j]<lo)lo=c[j];if(c[j]>hi)hi=c[j]}ind.pos[i]=hi>lo?(c[i]-lo)/(hi-lo)*100:null}
  const b=btcMap.get(ts[i]);
  if(b){const r=c[i]/b;rq.push(r);rs+=r;if(rq.length>200)rs-=rq.shift();if(rq.length===200)ind.btc[i]=r/(rs/200)}
  const f=fngMap.get(ts[i]);if(f!=null)lastF=f;ind.fng[i]=lastF;
 }
 return{n,ts,c,ind};
}

/* 1指標の点数。現行 sc() と完全一致 */
const sc=(v,d)=>v==null?null:Math.max(0,Math.min(100,(v-d.zero)/(d.full-d.zero)*100));

/* グループ総合点。現行 total() と完全一致 */
function total(S,i,g){
 let sw=0,ss=0,all=0;
 for(const d of IND_DEFS){
  if(!(d.w>0)||(g&&!g.includes(d.g)))continue;
  if(d.k!=='fund'&&d.k!=='val')all+=d.w;
  const s=sc(S.ind[d.k][i],d);if(s==null)continue;
  sw+=d.w;ss+=d.w*s;}
 return sw>0&&sw>=all*(g==='pt'?0.6:0.01)?ss/sw:null;
}

/* バンド判定 */
const band=s=>s==null?null:s>=SCORE_CFG.strong?'strong':s>=SCORE_CFG.ok?'ok':'skip';
const mult=b=>b==='strong'?SCORE_CFG.mStrong:b==='ok'?SCORE_CFG.mOk:SCORE_CFG.mSkip;

/* 過去成績（バックテスト）。現行 backtest() と完全一致 */
function backtest(S){
 const n=S.n,scv=new Array(n).fill(null);let start=-1;
 const fundSave=S.ind.fund[n-1];S.ind.fund[n-1]=null;
 for(let i=0;i<n;i++){scv[i]=total(S,i,'pt');if(start<0&&scv[i]!=null&&S.ind.fng[i]!=null&&S.ind.ma[i]!=null)start=i}
 S.ind.fund[n-1]=fundSave;
 if(start<0)return null;
 const mk=()=>({days:0,inv:0,later:[],d1:0});
 const bands={strong:mk(),ok:mk(),skip:mk()},bins=Array.from({length:10},mk);
 for(let i=start;i<n;i++){const s=scv[i];if(s==null)continue;
  for(const g of[bands[band(s)],bins[Math.min(9,Math.floor(s/10))]]){g.days++;g.inv+=1/S.c[i];if(i+365<n){g.later.push(S.c[i+365]/S.c[i])}}}
 const fin=g=>({days:g.days,avg:g.days?g.days/g.inv:null,n1:g.later.length,up:g.later.length?g.later.filter(r=>r>1).length/g.later.length*100:null,med:median(g.later)});
 let lastM=null;const dca={spent:0,x:0,m:0},rule={spent:0,x:0,m:0,strong:0,ok:0,skip:0};
 for(let i=start;i<n;i++){const d=new Date(S.ts[i]),m=d.getUTCFullYear()*12+d.getUTCMonth();if(m===lastM)continue;lastM=m;
  if(scv[i]==null)continue;const b=band(scv[i]);
  dca.m++;dca.spent+=SCORE_CFG.budget;dca.x+=SCORE_CFG.budget/S.c[i];
  rule.m++;rule[b]++;const y=SCORE_CFG.budget*mult(b);rule.spent+=y;rule.x+=y/S.c[i];}
 return{start,scv,total:n-start,bands:{strong:fin(bands.strong),ok:fin(bands.ok),skip:fin(bands.skip)},bins:bins.map(fin),dca,rule};
}

/* 合図の条件と過去成績 */
const SIG=[['rsiw',-1,'週足 RSI が',' 以下',1],['dd',1,'過去最高値からの下落率が','% 以上',0],['btc',-1,'XRP/BTC 比率が200日平均の','倍 以下',2],['pos',-1,'過去4年の値幅の中の位置が','% 以下',0],['fng',-1,'恐怖と欲の指数が',' 以下',0]];
const SIGTH={rsiw:null,dd:80,btc:0.9,pos:20,fng:15};

function sigStat(S,start,f,H){
 const mid=S.ts.findIndex(t=>t>=Date.UTC(2022,0,1));
 let n=0,w=0,a=[0,0],b=[0,0],ep=0,last=-99,worst=null;
 for(let i=start;i+H<S.n;i++){if(f&&!f(i))continue;const r=S.c[i+H]/S.c[i];n++;if(r>1)w++;
  const h=i<mid?a:b;h[0]++;if(r>1)h[1]++;if(i-last>30)ep++;last=i;if(worst==null||r<worst)worst=r;}
 return{n,ep,worst,win:n?w/n*100:null,early:a[0]?a[1]/a[0]*100:null,late:b[0]?b[1]/b[0]*100:null};
}

function signals(S,start){
 const i=S.n-1;
 return[{name:'（比べる相手）いつ買っても',base:true,on:null,y1:sigStat(S,start,null,365),y2:sigStat(S,start,null,730)}]
  .concat(SIG.map(([k,dir,pre,post,d])=>{
   const th=k==='rsiw'?SCORE_CFG.sigTh:SIGTH[k];
   const f=j=>S.ind[k][j]!=null&&(dir>0?S.ind[k][j]>=th:S.ind[k][j]<=th);
   return{k,name:pre+th+post,cur:S.ind[k][i],d,on:f(i),y1:sigStat(S,start,f,365),y2:sigStat(S,start,f,730)};}));
}

window.Score={IND_DEFS,SCORE_CFG,build,sc,total,band,mult,median,backtest,signals};
})();
