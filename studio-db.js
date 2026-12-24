const StudioDB=(()=>{
 let connection;
 function open(){
  if(connection)return connection;
  connection=new Promise((resolve,reject)=>{
   const r=indexedDB.open('reels-studio',1);
   r.onupgradeneeded=()=>r.result.createObjectStore('workspace');
   r.onsuccess=()=>resolve(r.result);
   r.onerror=()=>reject(r.error);
  });return connection;
 }
 async function read(key){
  const db=await open();
  return new Promise((resolve,reject)=>{
   const tx=db.transaction('workspace','readonly'),r=tx.objectStore('workspace').get(key);
   tx.oncomplete=()=>resolve(r.result);tx.onerror=()=>reject(tx.error);
  });
 }
 async function write(key,value){
  const db=await open();
  return new Promise((resolve,reject)=>{
   const tx=db.transaction('workspace','readwrite');tx.objectStore('workspace').put(value,key);
   tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
  });
 }
 return {read,write};
})();

