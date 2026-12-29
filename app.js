import { Capacitor } from '@capacitor/core';
import { Media } from '@capacitor-community/media';
const $=id=>document.getElementById(id);let stream=null,facing='environment',track=null,rec=null,chunks=[],timerMode=0,flash=false,gridOn=true,mode='PHOTO',rotation=0;
function toast(t){$('toast').textContent=t;$('toast').classList.add('show');setTimeout(()=>$('toast').classList.remove('show'),2200)}
function db(){return new Promise((ok,no)=>{let r=indexedDB.open('CameraProDB',1);r.onupgradeneeded=()=>r.result.createObjectStore('media',{keyPath:'id',autoIncrement:true});r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})}
async function blobDataUrl(blob){return await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=()=>no(r.error);r.readAsDataURL(blob)})}
async function cameraProAlbum(){
  let result=await Media.getAlbums();
  let album=result.albums?.find(x=>x.name==='Camera Pro');
  if(!album){
    await Media.createAlbum({name:'Camera Pro'});
    result=await Media.getAlbums();
    album=result.albums?.find(x=>x.name==='Camera Pro');
  }
  if(!album?.identifier)throw new Error('Album Camera Pro tidak ditemukan setelah dibuat');
  return album.identifier;
}
async function saveToPhoneGallery(blob,type){
  if(!Capacitor.isNativePlatform())throw new Error('Jalankan aplikasi dari APK Android, bukan browser');
  const albumIdentifier=await cameraProAlbum();
  const data=await blobDataUrl(blob);
  const fileName='CameraPro_'+new Date().toISOString().replace(/[:.]/g,'-');
  const options={path:data,albumIdentifier,fileName};
  const result=type==='photo'?await Media.savePhoto(options):await Media.saveVideo(options);
  if(!result)throw new Error('Plugin tidak mengonfirmasi penyimpanan');
  return result;
}
async function save(blob,type){
  try{
    await saveToPhoneGallery(blob,type);
    const d=await db();
    await new Promise((ok,no)=>{
      const t=d.transaction('media','readwrite');
      t.objectStore('media').add({blob,type,date:Date.now(),phoneSaved:true});
      t.oncomplete=ok;t.onerror=()=>no(t.error);
    });
    refresh();
    toast(type==='photo'?'Berhasil! Foto masuk Galeri HP':'Berhasil! Video masuk Galeri HP');
    return true;
  }catch(e){
    console.error('Camera Pro gallery save failed:',e);
    try{
      const d=await db();
      await new Promise((ok,no)=>{
        const t=d.transaction('media','readwrite');
        t.objectStore('media').add({blob,type,date:Date.now(),phoneSaved:false});
        t.oncomplete=ok;t.onerror=()=>no(t.error);
      });
      refresh();
    }catch(localError){console.error(localError)}
    toast('Gagal masuk Galeri HP: '+(e?.message||String(e)));
    return false;
  }
}
async function items(){let d=await db();return new Promise(ok=>{let r=d.transaction('media').objectStore('media').getAll();r.onsuccess=()=>ok(r.result.reverse())})}
async function refresh(){let a=await items();$('galleryCount').textContent=a.length;$('lastShot').textContent=a.length?'▣':'▧';let box=$('galleryItems');box.innerHTML='';a.forEach(x=>{let u=URL.createObjectURL(x.blob),c=document.createElement('div');c.className='media-card';let m=document.createElement(x.type==='video'?'video':'img');m.src=u;if(x.type==='video')m.controls=true;c.append(m);let sm=document.createElement('small');sm.textContent=new Date(x.date).toLocaleString('id-ID');let b=document.createElement('button');b.textContent=x.type==='photo'?'EDIT FOTO':'VIDEO';b.onclick=()=>x.type==='photo'?editor(u):toast('Video tersimpan');let del=document.createElement('button');del.textContent='HAPUS';del.onclick=async()=>{let d=await db(),t=d.transaction('media','readwrite');t.objectStore('media').delete(x.id);t.oncomplete=refresh};c.append(sm,b,del);box.append(c)})}
async function start(){try{stream?.getTracks().forEach(t=>t.stop());stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:facing},width:{ideal:1920},height:{ideal:1080}}});$('preview').srcObject=stream;track=stream.getVideoTracks()[0];$('empty').classList.add('hidden');$('cameraState').textContent='LIVE';let s=track.getSettings(),cap=track.getCapabilities?.()||{};$('resolution').textContent=(s.width||'AUTO')+'×'+(s.height||'AUTO');$('flashBtn').disabled=!cap.torch;$('exposure').disabled=!cap.exposureCompensation;$('zoom').max=cap.zoom?.max||5;$('zoom').min=cap.zoom?.min||1;$('supportText')?.replaceChildren(document.createTextNode(''));toast('Kamera aktif')}catch(e){toast('Kamera gagal: '+e.message)}}
$('startCamera').onclick=start;$('switchBtn').onclick=()=>{facing=facing==='environment'?'user':'environment';start()};
$('flashBtn').onclick=async()=>{if(!track)return toast('Aktifkan kamera dahulu');flash=!flash;try{await track.applyConstraints({advanced:[{torch:flash}]});$('flashBtn').classList.toggle('selected',flash);$('flashBtn').querySelector('small').textContent='FLASH '+(flash?'ON':'OFF')}catch(e){flash=false;toast('Flash tidak didukung kamera ini')}}
$('timerBtn').onclick=()=>{timerMode=timerMode===0?3:timerMode===3?5:timerMode===5?10:0;$('timerBtn').classList.toggle('selected',!!timerMode)};
$('gridBtn').onclick=()=>{gridOn=!gridOn;$('grid').classList.toggle('hidden',!gridOn);$('gridBtn').classList.toggle('selected',gridOn)};
function zoom(v){$('zoom').value=v;$('zoomLabel').textContent=Number(v).toFixed(1)+'×';document.querySelectorAll('[data-zoom]').forEach(b=>b.classList.toggle('active',Number(b.dataset.zoom)===Number(v)));if(track){try{track.applyConstraints({advanced:[{zoom:Number(v)}]})}catch(e){$('preview').style.transform=`scale(${v})`}}}
$('zoom').oninput=e=>zoom(e.target.value);document.querySelectorAll('[data-zoom]').forEach(b=>b.onclick=()=>zoom(b.dataset.zoom));
$('exposure').oninput=e=>{$('exposureVal').textContent=Number(e.target.value).toFixed(1);track?.applyConstraints({advanced:[{exposureCompensation:Number(e.target.value)}]}).catch(()=>{})};
function filter(){$('preview').style.filter=`${$('filter').value} brightness(${$('brightness').value}%) contrast(${$('contrast').value}%)`}
['filter','brightness','contrast'].forEach(id=>$(id).oninput=filter);
$('ratio').onchange=e=>{$('preview').style.aspectRatio=e.target.value==='full'?'auto':e.target.value};
document.querySelectorAll('.mode').forEach(b=>b.onclick=()=>{mode=b.dataset.mode;document.querySelectorAll('.mode').forEach(x=>x.classList.toggle('selected',x===b));$('shutter').classList.toggle('recording',mode==='VIDEO');toast('Mode '+(mode==='PHOTO'?'FOTO':mode==='PORTRAIT'?'POTRET':'VIDEO'))});
async function timer(){if(!timerMode)return;let n=timerMode;toast('Foto dalam '+n+' detik');await new Promise(ok=>{let t=setInterval(()=>{if(--n<=0){clearInterval(t);ok()}},1000)})}
async function photo(){if(!stream)return start();await timer();let v=$('preview'),c=document.createElement('canvas'),ctx=c.getContext('2d'),scale=$('resolutionSelect').value==='low'?.55:$('resolutionSelect').value==='medium'?.75:1;c.width=v.videoWidth*scale;c.height=v.videoHeight*scale;ctx.filter=getComputedStyle(v).filter;ctx.drawImage(v,0,0,c.width,c.height);c.toBlob(async b=>{if(b)await save(b,'photo');else toast('Gagal membuat foto')},'image/jpeg',.94)}
async function recordStart(){if(!stream)return start();if(!window.MediaRecorder)return toast('Perekaman tidak didukung');try{chunks=[];rec=new MediaRecorder(stream);rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};rec.onstop=async()=>{await save(new Blob(chunks,{type:rec.mimeType||'video/webm'}),'video');$('recordState').textContent='● REC OFF';$('shutter').classList.remove('recording')};rec.start();$('recordState').textContent='● REC ON';$('shutter').classList.add('recording')}catch(e){toast('Gagal merekam: '+e.message)}}
$('shutter').onclick=()=>{if(mode==='VIDEO'){if(rec?.state==='recording')rec.stop();else recordStart()}else photo()};
$('openGallery').onclick=()=>{$('gallery').classList.remove('hidden');refresh()};$('lastShot').onclick=()=>$('openGallery').click();$('closeGallery').onclick=()=>$('gallery').classList.add('hidden');
function editor(url){rotation=0;$('editImage').src=url;['editBright','editContrast','editSat'].forEach(id=>$(id).value=100);editApply();$('gallery').classList.add('hidden');$('editor').classList.remove('hidden')}
function editApply(){$('editImage').style.filter=`brightness(${$('editBright').value}%) contrast(${$('editContrast').value}%) saturate(${$('editSat').value}%)`;$('editImage').style.transform=`rotate(${rotation}deg)`}
['editBright','editContrast','editSat'].forEach(id=>$(id).oninput=editApply);$('rotate').onclick=()=>{rotation=(rotation+90)%360;editApply()};$('closeEditor').onclick=()=>$('editor').classList.add('hidden');
$('saveEdit').onclick=()=>{let im=$('editImage'),c=document.createElement('canvas'),ctx=c.getContext('2d'),w=im.naturalWidth,h=im.naturalHeight,swap=rotation%180!==0;c.width=swap?h:w;c.height=swap?w:h;ctx.translate(c.width/2,c.height/2);ctx.rotate(rotation*Math.PI/180);ctx.filter=$('editImage').style.filter;ctx.drawImage(im,-w/2,-h/2);c.toBlob(b=>{save(b,'photo');$('editor').classList.add('hidden');toast('Edit disimpan')},'image/jpeg',.94)};
$('preview').onclick=e=>{let r=e.currentTarget.getBoundingClientRect(),m=$('focusMark');m.style.left=(e.clientX-r.left-22)+'px';m.style.top=(e.clientY-r.top-22)+'px';m.style.display='block';setTimeout(()=>m.style.display='none',900)};
const panel=$('settingsPanel');$('settingsBtn').onclick=()=>panel.classList.add('open');$('closeSettings').onclick=()=>panel.classList.remove('open');
$('flashPanel').onclick=()=>$('flashBtn').click();$('gridPanel').onclick=()=>$('gridBtn').click();$('timerPanel').onclick=()=>$('timerBtn').click();$('switchPanel').onclick=()=>$('switchBtn').click();
window.addEventListener('beforeunload',()=>stream?.getTracks().forEach(t=>t.stop()));refresh();
