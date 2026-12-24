(()=>{
 let entries=[],activeUrl;
 const list=document.querySelector('#recentList'),player=document.querySelector('#recentPlayer'),note=document.querySelector('#recentNote');
 function render(){
  list.replaceChildren();
  if(!entries.length){let p=document.createElement('p');p.className='help';p.textContent='Your generated reels will appear here.';list.append(p);return}
  for(const entry of entries){
   let row=document.createElement('div');row.className='recent-row';
   let b=document.createElement('button');b.type='button';b.className='recent-link';b.textContent=entry.title;
   b.onclick=()=>{
    if(activeUrl)URL.revokeObjectURL(activeUrl);
    activeUrl=URL.createObjectURL(entry.blob);player.src=activeUrl;player.hidden=false;
    document.querySelector('#recentDownload').href=activeUrl;document.querySelector('#recentDownload').hidden=false;
    document.querySelector('#recentDialog').showModal();
   };
   let del=document.createElement('button');del.type='button';del.className='recent-delete';del.textContent='×';del.setAttribute('aria-label','Delete '+entry.title);
   del.onclick=async()=>{if(!confirm('Delete this saved reel from this browser?'))return;entries=entries.filter(x=>x.id!==entry.id);await save();render()};
   row.append(b,del);list.append(row);
  }
 }
 async function save(){try{await StudioDB.write('recentReels',entries)}catch{note.textContent='Browser storage is full or unavailable.'}}
 async function init(){try{entries=await StudioDB.read('recentReels')||[]}catch{note.textContent='Browser storage unavailable.'}render()}
 async function add(id,url,topic){
  try{
   let r=await fetch(url);if(!r.ok)throw Error();
   let blob=await r.blob();
   entries.unshift({id,title:(topic||'Reel').slice(0,80),date:Date.now(),blob});
   entries=entries.slice(0,20);await save();render();
  }catch{note.textContent='Could not save this reel to history.'}
 }
 document.querySelector('#recentClose').onclick=()=>document.querySelector('#recentDialog').close();
 document.querySelector('#recentDialog').addEventListener('close',()=>{player.pause();player.removeAttribute('src');if(activeUrl)URL.revokeObjectURL(activeUrl);activeUrl=null});
 window.ReelHistory={add};init();
})();
