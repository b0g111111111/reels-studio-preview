// Files selected for this generation.
const attachmentInput=document.querySelector('#attachmentInput');
const attachmentList=document.querySelector('#attachmentList');
const attachmentStatus=document.querySelector('#attachmentStatus');
let attached=[];
window.getAttachmentProfiles=()=>attached.filter(x=>x.profile).map(x=>x.profile);
const visualExt=/\.(jpg|jpeg|png|webp|mp4|mov|webm|m4v)$/i;
function drawAttachments(){
 attachmentList.replaceChildren();
 for(let i=0;i<attached.length;i++){
  let item=attached[i],row=document.createElement('div');row.className='attachment-row';
  let name=document.createElement('span');name.textContent=item.file.name;
  let remove=document.createElement('button');remove.type='button';remove.className='textbtn';remove.textContent='Remove';
  remove.onclick=()=>{attached.splice(i,1);drawAttachments();showStyle()};
  row.append(name,remove);attachmentList.append(row)
 }
}
function attachmentBusy(value){
 for(let selector of ['#form [type=submit]','#draft','#uploadGame','#attachmentInput']){
  document.querySelector(selector).disabled=value;
 }
 for(let b of attachmentList.querySelectorAll('button'))b.disabled=value;
}
attachmentInput.onchange=async()=>{
 let files=[...attachmentInput.files];attachmentInput.value='';
 if(!files.length)return;
 if(attached.length+files.length>6||[...attached.map(x=>x.file),...files].reduce((n,f)=>n+f.size,0)>28*1024*1024){
  attachmentStatus.textContent='Use up to 6 files, totaling 28 MB.';return
 }
 attachmentBusy(true);
 let learned=false;
 try{
  for(let f of files){
   attachmentStatus.textContent='Reading '+f.name+'…';
   let data=new FormData();data.append('file',f);
   data.append('learn','yes');
   let r=await fetch('/inspect-attachment',{method:'POST',body:data}),j=await r.json();
   if(!r.ok){attachmentStatus.textContent=j.error||'Could not read '+f.name;continue}
   attached.push({file:f,kind:j.kind,text:j.text||'',profile:j.profile||null});
   if(j.profile){
    let fingerprint=[f.name,f.size,f.lastModified].join('|');
    styles=styles.filter(s=>s.fingerprint!==fingerprint);styles.push({...j.profile,fingerprint});
    styles=styles.slice(-100);learned=true
   }
   drawAttachments()
  }
  if(learned){await saveStyles();await retrain();showStyle()}
  attachmentStatus.textContent=attached.length+' attachment(s) ready'+(learned?' · style model retrained.':'.');
 }catch(e){attachmentStatus.textContent=e.message||'Attachment processing failed.'}
 finally{attachmentBusy(false)}
};
function appendAttachments(data){
 for(let item of attached)if(item.kind==='media')data.append('attachments',item.file);
}
function draftFromAttachments(topic){
 let text=attached.filter(x=>x.kind==='document').map(x=>x.text).join(' ').replace(/\s+/g,' ').trim();
 if(!text)return null;
 let prefix=topic?topic+': ':'';
 let available=220-prefix.length;
 if(available<30){prefix='';available=220}
 let excerpt=text.slice(0,available);
 if(text.length>available){let cut=excerpt.lastIndexOf(' ');if(cut>available*.6)excerpt=excerpt.slice(0,cut);excerpt=excerpt.replace(/[,:;]$/,'')+'…'}
 return (prefix+excerpt).slice(0,220);
}

