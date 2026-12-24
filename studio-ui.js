
const statusEl=document.querySelector('#status'),result=document.querySelector('#result');
const fileInput=document.querySelector('#gameFile'),gameClip=document.querySelector('#gameClip'),uploadStatus=document.querySelector('#uploadStatus');
const clips=new Map();let latest=[];
function showFile(){document.querySelector('#fileLabel').textContent=fileInput.files[0]?.name||'Choose a video file'}
fileInput.onchange=showFile;
const drop=document.querySelector('#dropZone');
for(const event of ['dragenter','dragover'])drop.addEventListener(event,e=>{e.preventDefault();drop.classList.add('drag')});
for(const event of ['dragleave','drop'])drop.addEventListener(event,e=>{e.preventDefault();drop.classList.remove('drag')});
drop.addEventListener('drop',e=>{if(e.dataTransfer.files.length){fileInput.files=e.dataTransfer.files;showFile()}});
function games(){gameClip.replaceChildren(new Option('Original 3D obby demo',''));for(const [id,f] of clips)gameClip.add(new Option(f.name,id))}
function readStyles(){try{return JSON.parse(localStorage.getItem('reels-reference-styles')||'[]')}catch{return []}}
let styles=[];
let projects=[];
let pendingWrites=Promise.resolve();
function persist(key,value){
 let copy=JSON.parse(JSON.stringify(value));
 pendingWrites=pendingWrites.catch(()=>{}).then(()=>StudioDB.write(key,copy));
 pendingWrites.catch(()=>{uploadStatus.textContent='Browser database unavailable. Changes may not be saved.'});
 return pendingWrites;
}
function saveStyles(){persist('references',styles)}
function showHistory(){
 let el=document.querySelector('#history');el.replaceChildren();
 if(!projects.length){let p=document.createElement('p');p.className='empty';p.textContent='No saved projects yet.';el.append(p);return}
 for(const p of projects){
  let b=document.createElement('button');b.type='button';b.className='output-item';
  b.textContent=(p.topic||'Untitled reel')+' · '+new Date(p.date).toLocaleDateString();
  b.onclick=()=>{document.querySelector('#topic').value=p.topic;document.querySelector('#script').value=p.script;
   document.querySelector('#voice').value=p.voice;document.querySelector('#cropPos').value=p.crop;
   document.querySelector('#cropPos').dispatchEvent(new Event('input'));document.querySelector('#startSec').value=p.start;
   statusEl.textContent='Project settings restored. Select reference footage again if needed.'};
  el.append(b)
 }
}
function rememberProject(p){projects.unshift(p);projects=projects.slice(0,100);persist('projects',projects);showHistory()}
async function initDatabase(){
 let buttons=[document.querySelector('#uploadGame'),document.querySelector('#form [type=submit]')];
 buttons.forEach(b=>b.disabled=true);
 try{
  let saved=await StudioDB.read('references');
  if(saved===undefined){saved=readStyles();await StudioDB.write('references',saved)}
  styles=Array.isArray(saved)?saved:[];
  projects=await StudioDB.read('projects')||[];
  showStyle();showHistory()
 }catch{uploadStatus.textContent='Browser database unavailable. Changes may not persist.';showHistory()}
 finally{buttons.forEach(b=>b.disabled=false)}
}
const accountDialog=document.querySelector('#accountDialog');
document.querySelector('#accountOpen').onclick=()=>accountDialog.showModal();
document.querySelector('#accountClose').onclick=()=>accountDialog.close();
function learnedPace(){
 if(!document.querySelector('#learnStyle').checked||!styles.length)return 'steady';
 let counts={fast:0,steady:0,calm:0};for(let s of styles)if(s.pace in counts)counts[s.pace]++;
 return Object.keys(counts).sort((a,b)=>counts[b]-counts[a]||((a==='steady')?-1:(b==='steady')?1:0))[0]
}
function showStyle(){
 let el=document.querySelector('#styleSummary');
 if(!styles.length){el.textContent='No reference styles learned yet.';return}
 el.textContent=styles.length+' reference(s) learned · '+learnedPace()+' caption pace. Based on motion and shot changes.'
}
document.querySelector('#learnStyle').onchange=showStyle;
document.querySelector('#clearStyle').onclick=()=>{styles=[];saveStyles();showStyle();uploadStatus.textContent='Learned style cleared.'};
document.querySelector('#uploadGame').onclick=async()=>{
 let f=fileInput.files[0];if(!f){uploadStatus.textContent='Choose a reference video first.';return}
 if(f.size>32*1024*1024||! /\.(mp4|mov|webm|m4v)$/i.test(f.name)){uploadStatus.textContent='Choose an MP4, MOV, WebM or M4V under 32 MB.';return}
 let button=document.querySelector('#uploadGame');button.disabled=true;uploadStatus.textContent='Analyzing reference…';
 try{
  let data=new FormData();data.append('file',f);
  let r=await fetch('/analyze-reference',{method:'POST',body:data}),profile=await r.json();
  if(!r.ok)throw Error(profile.error||'Analysis failed.');
  let id=String(Date.now());clips.set(id,f);games();gameClip.value=id;
  let fingerprint=[f.name,f.size,f.lastModified].join('|');
  styles=styles.filter(s=>s.fingerprint!==fingerprint);styles.push({...profile,fingerprint});styles=styles.slice(-100);saveStyles();showStyle();
  fileInput.value='';showFile();uploadStatus.textContent='Reference analyzed and added for this session.'
 }catch(e){uploadStatus.textContent=e.message}finally{button.disabled=false}
};
document.querySelector('#cropPos').oninput=e=>document.querySelector('#cropValue').textContent=e.target.value+'%';
document.querySelector('#previewVoice').onclick=()=>{
 let a=document.querySelector('#voiceAudio');a.hidden=false;a.src='/voice-preview/'+document.querySelector('#voice').value;
 a.play().catch(()=>statusEl.textContent='Voice preview unavailable. Try again.')
};
document.querySelector('#draft').onclick=()=>{
 let topic=document.querySelector('#topic').value.trim();if(!topic){statusEl.textContent='Enter a topic first.';return}
 document.querySelector('#script').value='Can we complete '+topic+'? Watch the timing on each jump. One mistake sends us back to the start. Will we make it to the end?';
 statusEl.textContent='Starter draft ready. Edit it to match your footage.'
};
function library(){
 let el=document.querySelector('#library');el.replaceChildren();
 if(!latest.length){let p=document.createElement('p');p.className='empty';p.textContent='No finished reels in this session yet.';el.append(p);return}
 let v=document.createElement('video');v.className='latest-video';v.controls=true;v.src=latest[0].url;el.append(v);
 for(let item of latest){let a=document.createElement('a');a.className='output-item';a.href=item.url;a.download=item.name;a.textContent='Download '+item.name;el.append(a)}
}
document.querySelector('#form').onsubmit=async e=>{
 e.preventDefault();let btn=e.target.querySelector('[type=submit]');btn.disabled=true;result.replaceChildren();statusEl.textContent='Starting render…';
 try{
  let script=document.querySelector('#script').value.trim();if(!script)throw Error('Write a script or create a draft first.');
  let snapshot={topic:document.querySelector('#topic').value,script,voice:document.querySelector('#voice').value,
   crop:document.querySelector('#cropPos').value,start:document.querySelector('#startSec').value,date:Date.now()};
  let data=new FormData();data.append('script',script);data.append('pace',learnedPace());data.append('voice',document.querySelector('#voice').value);
  data.append('crop_position',document.querySelector('#cropPos').value);data.append('start_seconds',document.querySelector('#startSec').value);
  let f=clips.get(gameClip.value);if(f)data.append('file',f);
  let r=await fetch('/generate',{method:'POST',body:data}),j=await r.json();if(!r.ok)throw Error(j.error);
  while(true){await new Promise(resolve=>setTimeout(resolve,2000));let p=await fetch('/job/'+j.id),s=await p.json();if(!p.ok||s.error)throw Error(s.error||'Render unavailable.');statusEl.textContent=s.status;
   if(s.status==='Ready'){rememberProject(snapshot);let url='/video/'+j.id;latest.unshift({url,name:'reel-'+j.id.slice(0,8)+'.mp4'});let v=document.createElement('video');v.controls=true;v.src=url;result.append(v);library();break}
  }
 }catch(err){statusEl.textContent=err.message}finally{btn.disabled=false}
};
for(let name of ['url','topic','hook','structure','caption','editing']){
 let l=document.createElement('label');l.textContent=name[0].toUpperCase()+name.slice(1);let t=document.createElement('textarea');t.name=name;t.rows=2;l.append(t);document.querySelector('#fields').append(l)
}
const research=document.querySelector('#research'),patterns=document.querySelector('#patterns');
let records=[];try{records=JSON.parse(localStorage.getItem('reels-research')||'[]')}catch{}
function summary(){patterns.textContent='Observations: '+records.length+'\n'+['topic','hook','structure','caption','editing'].map(k=>{let counts=new Map();for(let r of records)if(r[k])counts.set(r[k],(counts.get(r[k])||0)+1);return k+': '+[...counts].sort((a,b)=>b[1]-a[1]).slice(0,8).map(([v,n])=>v+' ('+n+')').join(', ')}).join('\n')}
research.onsubmit=e=>{e.preventDefault();let r=Object.fromEntries(new FormData(research));if(!r.topic?.trim()){document.querySelector('#researchStatus').textContent='Enter a topic.';return}records.push(r);try{localStorage.setItem('reels-research',JSON.stringify(records))}catch{}research.reset();document.querySelector('#researchStatus').textContent='Observation saved in this browser.';summary()};
for(const link of document.querySelectorAll('nav a'))link.addEventListener('click',()=>{document.querySelectorAll('nav a').forEach(a=>a.classList.remove('active'));link.classList.add('active');if(link.hash==='#researchPanel')document.querySelector('#researchPanel details').open=true});
games();library();summary();showStyle();initDatabase();


