
const statusEl=document.querySelector('#status'),result=document.querySelector('#result');
const fileInput=document.querySelector('#gameFile'),gameClip=document.querySelector('#gameClip'),uploadStatus=document.querySelector('#uploadStatus');
const clips=new Map(),clipProfiles=new Map();let latest=[];
function showFile(){document.querySelector('#fileLabel').textContent=fileInput.files[0]?.name||'Choose a video file'}
fileInput.onchange=showFile;
const drop=document.querySelector('#dropZone');
for(const event of ['dragenter','dragover'])drop.addEventListener(event,e=>{e.preventDefault();drop.classList.add('drag')});
for(const event of ['dragleave','drop'])drop.addEventListener(event,e=>{e.preventDefault();drop.classList.remove('drag')});
drop.addEventListener('drop',e=>{if(e.dataTransfer.files.length){fileInput.files=e.dataTransfer.files;showFile()}});
function games(){gameClip.replaceChildren(new Option('Original 3D obby demo',''));for(const [id,f] of clips)gameClip.add(new Option(f.name,id))}
function readStyles(){try{return JSON.parse(localStorage.getItem('reels-reference-styles')||'[]')}catch{return []}}
let styles=[];
let styleModel=null;
let pendingWrites=Promise.resolve();
function persist(key,value){
 let copy=JSON.parse(JSON.stringify(value));
 pendingWrites=pendingWrites.catch(()=>{}).then(()=>StudioDB.write(key,copy));
 pendingWrites.catch(()=>{uploadStatus.textContent='Browser database unavailable. Changes may not be saved.'});
 return pendingWrites;
}
function saveStyles(){return persist('references',styles)}
async function retrain(){
 if(!styles.length){styleModel=null;await persist('model',null);return}
 uploadStatus.textContent='Training neural style model…';
 styleModel=await NeuralStyle.train(styles,styleModel);
 await persist('model',styleModel);
}
function predictedStyle(){
 let current=window.getAttachmentProfiles?.()||[];
 if(!current.length&&clipProfiles.has(gameClip.value))current=[clipProfiles.get(gameClip.value)];
 return NeuralStyle.predict(styleModel,current.length?current:styles);
}
async function initDatabase(){
 let buttons=[document.querySelector('#uploadGame'),document.querySelector('#form [type=submit]')];
 buttons.forEach(b=>b.disabled=true);
 try{
  let saved=await StudioDB.read('references');
  if(saved===undefined){saved=readStyles();await StudioDB.write('references',saved)}
  styles=Array.isArray(saved)?saved:[];
  styleModel=await StudioDB.read('model')||null;
  if(styles.length&&!styleModel)await retrain();
  showStyle()
 }catch{uploadStatus.textContent='Browser database unavailable. Changes may not persist.'}
 finally{buttons.forEach(b=>b.disabled=false)}
}
function editInstructions(){return document.querySelector('#editInstructions').value.trim()}
function learnedPace(){
 let instruction=editInstructions().toLowerCase();
 if(/\b(fast|quick|rapid|energetic|punchy)\b/.test(instruction))return 'fast';
 if(/\b(slow|calm|relaxed|gentle|cinematic)\b/.test(instruction))return 'calm';
 if(/\b(steady|moderate|balanced)\b/.test(instruction))return 'steady';
 let p=predictedStyle();if(!p)return 'steady';
 return p.shotSeconds<1.5||p.motion>22?'fast':p.shotSeconds<3||p.motion>10?'steady':'calm';
}
function learnedAccent(){
 let instruction=editInstructions().toLowerCase();
 let colors={orange:[255,190,165],gold:[255,225,165],yellow:[255,240,165],
  red:[255,165,165],green:[165,235,180],purple:[220,185,255],pink:[255,185,220],
  blue:[175,210,255],white:[255,255,255]};
 for(let [name,rgb] of Object.entries(colors))if(new RegExp('\\b'+name+'\\b').test(instruction))return rgb;
 if(/\bwarm\b/.test(instruction))return [255,220,165];
 if(/\bcool\b/.test(instruction))return [185,215,255];
 return predictedStyle()?.accent||[255,220,165];
}
function showStyle(){
 let el=document.querySelector('#styleSummary');
 let count=styles.length?styles.length+' reference(s) learned':'No reference footage learned yet';
 el.textContent=count+' · Automatic '+learnedPace()+' caption pace.';
}
document.querySelector('#editInstructions').addEventListener('input',showStyle);
gameClip.addEventListener('change',showStyle);
document.querySelector('#uploadGame').onclick=async()=>{
 let f=fileInput.files[0];if(!f){uploadStatus.textContent='Choose a reference video first.';return}
 if(f.size>32*1024*1024||! /\.(mp4|mov|webm|m4v)$/i.test(f.name)){uploadStatus.textContent='Choose an MP4, MOV, WebM or M4V under 32 MB.';return}
 let button=document.querySelector('#uploadGame'),generate=document.querySelector('#form [type=submit]');button.disabled=generate.disabled=true;uploadStatus.textContent='Analyzing reference…';
 try{
  let data=new FormData();data.append('file',f);
  let r=await fetch('/analyze-reference',{method:'POST',body:data}),profile=await r.json();
  if(!r.ok)throw Error(profile.error||'Analysis failed.');
  let id=String(Date.now());clips.set(id,f);clipProfiles.set(id,profile);games();gameClip.value=id;
  let fingerprint=[f.name,f.size,f.lastModified].join('|');
  styles=styles.filter(s=>s.fingerprint!==fingerprint);styles.push({...profile,fingerprint});styles=styles.slice(-100);await saveStyles();await retrain();showStyle();
  fileInput.value='';showFile();uploadStatus.textContent='Reference analyzed and neural model trained.'
 }catch(e){uploadStatus.textContent=e.message}finally{button.disabled=generate.disabled=false}
};
document.querySelector('#cropPos').oninput=e=>document.querySelector('#cropValue').textContent=e.target.value+'%';
document.querySelector('#previewVoice').onclick=()=>{
 let a=document.querySelector('#voiceAudio');a.hidden=false;a.src='/voice-preview/'+document.querySelector('#voice').value;
 a.play().catch(()=>statusEl.textContent='Voice preview unavailable. Try again.')
};
const draftInfo=fetch('/ai-status').then(r=>r.json()).catch(()=>({provider:'',label:'Template drafting'}));
draftInfo.then(info=>{
 document.querySelector('#draftMode').textContent=info.provider==='claude'
  ?info.label+' · Draft sends topic and selected material to Claude.'
  :info.provider==='ollama'?info.label+' · Local drafts use reference frames and a revision pass.':'Template drafting on this host.';
});
function starterDraft(topic){
 let title=topic.replace(/[.!?]+$/,'').trim().slice(0,72);
 let instructions=editInstructions().toLowerCase();
 let docs=attached.filter(x=>x.kind==='document').map(x=>x.text).join(' ').replace(/\s+/g,' ').trim();
 let words=new Set((title.toLowerCase().match(/[a-z0-9]{3,}/g)||[]).filter(w=>!['the','and','how','with','for','from'].includes(w)));
 let sentences=(docs.match(/[^.!?]+[.!?]+/g)||[]).map(s=>s.trim()).filter(s=>s.length>=25&&s.length<=145);
 let ranked=sentences.map(s=>({s,score:[...words].reduce((n,w)=>n+(s.toLowerCase().includes(w)?1:0),0)})).sort((a,b)=>b.score-a.score);
 if(ranked.length){
  let hook='Here is one detail about '+title+'. ';
  let result=hook+ranked[0].s;
  if(result.length<=220)return result;
 }
 let clean=title.replace(/^how to\s+/i,'');
 let options=/roblox|obby|parkour|platform|gaming|gameplay/i.test(title)
  ?'Can we beat '+title+'? Watch the timing on each jump. One mistake sends us back to the start. Can we reach the end?'
  :/^how to\b/i.test(title)
   ?'Want to learn '+clean+'? Start with the basics, work through one example, then try it yourself.'
   :/vs\.?|versus|compare|comparison/i.test(title)
    ?'What matters most in '+title+'? Compare the key differences, then see which fits your needs.'
    :'What should you know about '+title+'? Let’s look at the key details and why they matter.';
 if(/fast|quick|punchy/i.test(instructions))options=options.replace('Let’s look at','Here are').replace('then try it yourself.','then give it a try.');
 return options.length<=220?options:options.slice(0,217).replace(/\s+\S*$/,'')+'…';
}
async function createDraft(topic){
 let info=await draftInfo;
 if(!info.provider){
  return starterDraft(topic);
 }
 let data=new FormData();data.append('topic',topic);data.append('instructions',editInstructions());
 data.append('context',attached.filter(x=>x.kind==='document').map(x=>x.text).join(' ').slice(0,6000));
 let media=attached.filter(x=>x.kind==='media').map(x=>x.file);
 if(!media.length&&clips.has(gameClip.value))media.push(clips.get(gameClip.value));
 for(let file of media.slice(0,3))data.append('media',file);
 let r=await fetch('/ai-draft',{method:'POST',body:data}),j=await r.json();
 if(!r.ok)throw Error(j.error||'AI drafting failed.');
 return j.script;
}
document.querySelector('#draft').onclick=async()=>{
 let topic=document.querySelector('#topic').value.trim();if(!topic){statusEl.textContent='Enter a topic first.';return}
 let button=document.querySelector('#draft');button.disabled=true;statusEl.textContent='Drafting script…';
 try{
  document.querySelector('#script').value=await createDraft(topic);
  statusEl.textContent='Draft ready. Review it before generating.';
 }catch(e){statusEl.textContent=e.message}finally{button.disabled=false}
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
  let script=document.querySelector('#script').value.trim();
  if(!script){
   statusEl.textContent='Drafting script…';
   script=await createDraft(document.querySelector('#topic').value.trim());
   document.querySelector('#script').value=script;
  }
  if(!script)throw Error('Write a script or create a draft first.');
  let data=new FormData();data.append('script',script);data.append('pace',learnedPace());data.append('accent',learnedAccent().join(','));data.append('voice',document.querySelector('#voice').value);
  data.append('crop_position',document.querySelector('#cropPos').value);
  appendAttachments(data);
  let f=clips.get(gameClip.value);if(f&&!attached.some(x=>x.kind==='media'))data.append('file',f);
  let r=await fetch('/generate',{method:'POST',body:data}),j=await r.json();if(!r.ok)throw Error(j.error);
  while(true){await new Promise(resolve=>setTimeout(resolve,2000));let p=await fetch('/job/'+j.id),s=await p.json();if(!p.ok||s.error)throw Error(s.error||'Render unavailable.');statusEl.textContent=s.status;
   if(s.status==='Ready'){let url='/video/'+j.id;ReelHistory.add(j.id,url,document.querySelector('#topic').value);latest.unshift({url,name:'reel-'+j.id.slice(0,8)+'.mp4'});let v=document.createElement('video');v.controls=true;v.src=url;result.append(v);library();break}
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


