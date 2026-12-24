// A small autoencoder trained on reference measurements in the browser.
const NeuralStyle=(()=>{
 const dims=[7,4,2,4,7];
 const sigmoid=x=>1/(1+Math.exp(-Math.max(-30,Math.min(30,x))));
 function create(){
  let seed=731;
  const rand=()=>{seed=(seed*16807)%2147483647;return seed/2147483647};
  return {layers:dims.slice(1).map((n,i)=>({
   w:Array.from({length:n},()=>Array.from({length:dims[i]},()=> (rand()-.5)*1.2)),
   b:Array(n).fill(0)
  })),epochs:0};
 }
 function vector(p){
  const clamp=x=>Math.max(0,Math.min(1,x));
  const c=Array.isArray(p.accent)?p.accent:[255,220,165];
  return [clamp((p.shotSeconds||1)/5),clamp((p.motion||0)/50),
   clamp((p.brightness||128)/255),clamp((p.cuts||0)/10),
   ...[0,1,2].map(i=>clamp((c[i]-165)/90))];
 }
 function forward(model,input,start=0,end=4){
  let values=[input];
  for(let i=start;i<end;i++){
   let {w,b}=model.layers[i],x=values.at(-1);
   values.push(b.map((v,j)=>sigmoid(v+w[j].reduce((sum,t,k)=>sum+t*x[k],0))));
  }return values;
 }
 async function train(profiles,previous){
  if(!profiles.length)return null;
  let m=previous?.layers?.length===4?JSON.parse(JSON.stringify(previous)):create();
  const inputs=profiles.map(vector);
  for(let epoch=0;epoch<400;epoch++){
   for(const x of inputs){
    let a=forward(m,x),delta=a[4].map((v,j)=>2*(v-x[j])*v*(1-v)/x.length);
    for(let l=3;l>=0;l--){
     let layer=m.layers[l],prev=a[l];
     let next=prev.map((v,k)=>layer.w.reduce((s,row,j)=>s+row[k]*delta[j],0)*v*(1-v));
     for(let j=0;j<delta.length;j++){
      layer.b[j]-=.35*delta[j];
      for(let k=0;k<prev.length;k++)layer.w[j][k]-=.35*delta[j]*prev[k];
     }
     delta=next;
    }
   }
   if(epoch%40===39)await new Promise(r=>setTimeout(r,0));
  }
  m.epochs=(m.epochs||0)+400;return m;
 }
 function predict(model,profiles){
  if(!model||!profiles.length)return null;
  let latent=profiles.map(p=>forward(model,vector(p),0,2).at(-1));
  let center=[0,1].map(i=>latent.reduce((s,v)=>s+v[i],0)/latent.length);
  let out=forward(model,center,2,4).at(-1);
  return {shotSeconds:out[0]*5,motion:out[1]*50,brightness:out[2]*255,
   cuts:out[3]*10,accent:out.slice(4).map(v=>Math.round(165+90*v))};
 }
 return {train,predict};
})();

