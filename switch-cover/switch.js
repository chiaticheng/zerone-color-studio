(() => {
  const defaultSwatches = [
    ['01','Muted Blue','霧感藍','#608099'],['02','Pastel Periwinkle','粉彩長春花紫','#B8AFE8'],['03','Cotton White','棉花白','#F1EDE2'],['04','Emerald Green','翠綠色','#298F6A'],['05','Wood Brown','木質棕','#BC7C56'],
    ['06','Pastel Coral','粉彩珊瑚粉','#FD908B'],['07','Pastel Banana','粉彩香蕉黃','#FCDB4E'],['08','Pastel Beige','粉彩米色','#E0B89E'],['09','Muted Terracotta','霧感陶土橘','#CE6F5B'],['10','Pastel Peanut','粉彩花生棕','#CF9E7D'],
    ['11','Wine Burgundy','葡萄酒紅','#864257'],['12','Pastel Peach','粉彩蜜桃色','#FEB684'],['13','Muted Mauve','霧感藕紫','#B887A4'],['14','Lavender Purple','薰衣草紫','#9879D7'],['15','Muted Teal','霧感藍綠','#5CA2A2'],
    ['16','Sakura Pink','櫻花粉','#F8ADCB'],['17','Sky Blue','天空藍','#0CB0EF'],['18','Seafoam Green','海沫綠','#6FCFB4'],['19','Sapphire Blue','寶石藍','#0E64A1'],['20','Mandarin Orange','橘橙','#FB9028'],['21','Ice Blue','冰藍','#87D8F5']
  ].map(([code,name,nameZh,hex])=>({code,name,nameZh,hex}));
  const STORAGE_KEY='zerone-switch-cover-settings-v1';
  const saved=(()=>{try{return JSON.parse(localStorage.getItem(STORAGE_KEY)||'null')}catch{return null}})()||{};
  let swatches=Array.isArray(saved.swatches)&&saved.swatches.length?saved.swatches.filter(s=>s&&/^\d{2,3}$/.test(String(s.code))&&/^#[\da-f]{6}$/i.test(s.hex)&&s.name):defaultSwatches;
  if(!swatches.length)swatches=defaultSwatches;
  let defaults={plate:saved.defaults?.plate||'25',lever:saved.defaults?.lever||'19'};
  if(!swatches.some(s=>s.code===defaults.plate))defaults.plate=swatches[2]?.code||swatches[0].code;
  if(!swatches.some(s=>s.code===defaults.lever))defaults.lever=swatches[2]?.code||swatches[0].code;
  let design={count:1,plate:defaults.plate,levers:Array(3).fill(defaults.lever),activeLever:0,leverMode:'uniform'};
  const byCode=()=>Object.fromEntries(swatches.map(s=>[s.code,s]));
  const $=(id)=>document.getElementById(id);
  const esc=(value)=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function mix(hex, target, amount){const a=hex.match(/[\da-f]{2}/gi).map(v=>parseInt(v,16));const b=target.match(/[\da-f]{2}/gi).map(v=>parseInt(v,16));return '#'+a.map((v,i)=>Math.round(v+(b[i]-v)*amount).toString(16).padStart(2,'0')).join('');}
  function label(code){const s=byCode()[code];return s?`#${s.code} ${s.name} · ${s.nameZh}`:`#${code}`;}
  const productCanvas=$('product-preview');
  const plateImage=new Image();
  const leverImage=new Image();
  const plateTintCache=new Map();
  const leverTintCache=new Map();
  function loadImageFromBase64(image,paths,onLoad){
    Promise.all(paths.map(path=>fetch(path).then(response=>{if(!response.ok)throw new Error(`Asset load failed: ${path}`);return response.text()}))).then(parts=>{const encoded=parts.join('');
      image.onload=onLoad;image.onerror=()=>notify('預覽素材載入失敗，請重新整理頁面');image.src=`data:image/webp;base64,${encoded.trim()}`;
    }).catch(()=>notify('預覽素材載入失敗，請重新整理頁面'));
  }
  loadImageFromBase64(plateImage,Array.from({length:7},(_,i)=>`assets/switch-plate-base-${String(i+1).padStart(2,'0')}.b64`),()=>{plateTintCache.clear();render()});
  loadImageFromBase64(leverImage,['assets/lever-source-01.b64'],()=>{leverTintCache.clear();render()});

  function getTintedPlate(hex){
    if(plateTintCache.has(hex))return plateTintCache.get(hex);
    const source=document.createElement('canvas');source.width=plateImage.naturalWidth;source.height=plateImage.naturalHeight;
    const sourceCtx=source.getContext('2d',{willReadFrequently:true});sourceCtx.drawImage(plateImage,0,0);
    const image=sourceCtx.getImageData(0,0,source.width,source.height),pixels=image.data;
    const target=hex.match(/[\da-f]{2}/gi).map(v=>parseInt(v,16)),baseLuma=.2126*154+.7152*199+.0722*224;
    for(let i=0;i<pixels.length;i+=4){if(!pixels[i+3])continue;const lum=.2126*pixels[i]+.7152*pixels[i+1]+.0722*pixels[i+2];const factor=Math.max(.35,Math.min(1.35,lum/baseLuma));pixels[i]=Math.min(255,target[0]*factor);pixels[i+1]=Math.min(255,target[1]*factor);pixels[i+2]=Math.min(255,target[2]*factor)}
    sourceCtx.putImageData(image,0,0);plateTintCache.set(hex,source);return source;
  }
  function roundedPath(ctx,x,y,w,h,r){ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath()}
  function getTintedLever(hex){
    if(!leverImage.complete||!leverImage.naturalWidth)return null;
    if(leverTintCache.has(hex))return leverTintCache.get(hex);
    const sprite=document.createElement('canvas');sprite.width=850;sprite.height=350;const sctx=sprite.getContext('2d',{willReadFrequently:true});
    sctx.drawImage(leverImage,350,345,850,350,0,0,850,350);
    const image=sctx.getImageData(0,0,sprite.width,sprite.height),pixels=image.data,target=hex.match(/[\da-f]{2}/gi).map(v=>parseInt(v,16)),baseLuma=.2126*81+.7152*208+.0722*161;
    for(let i=0;i<pixels.length;i+=4){if(!pixels[i+3])continue;const lum=.2126*pixels[i]+.7152*pixels[i+1]+.0722*pixels[i+2],factor=Math.max(.38,Math.min(1.16,Math.pow(lum/baseLuma,.78)));pixels[i]=Math.min(255,target[0]*factor);pixels[i+1]=Math.min(255,target[1]*factor);pixels[i+2]=Math.min(255,target[2]*factor)}
    sctx.putImageData(image,0,0);leverTintCache.set(hex,sprite);return sprite;
  }
  function paintLever(ctx,cx,cy,hex,scale){
    const sprite=getTintedLever(hex);if(!sprite)return;
    const w=142*scale,h=72*scale,x=cx-w*.96,y=cy-h/2;
    ctx.save();ctx.translate(cx,cy);ctx.rotate(-.075);ctx.translate(-cx,-cy);
    roundedPath(ctx,x,y,w,h,h/2);ctx.clip();ctx.drawImage(sprite,x,y,w,h);ctx.restore();
  }
  function drawProduct(ctx,width,height,background){
    ctx.clearRect(0,0,width,height);if(background){ctx.fillStyle='#faf7f2';ctx.fillRect(0,0,width,height)}
    if(!plateImage.complete||!plateImage.naturalWidth)return;
    const colors=byCode(),plate=colors[design.plate]||swatches[0],scaleX=width/1000,scaleY=height/620;
    const drawW=1060,drawH=drawW*plateImage.naturalHeight/plateImage.naturalWidth,drawX=-30,drawY=(620-drawH)/2;
    const plateCanvas=getTintedPlate(plate.hex),imageScale=drawW/plateImage.naturalWidth;
    ctx.save();ctx.translate(drawX*scaleX,drawY*scaleY);ctx.scale(imageScale*scaleX,imageScale*scaleY);
    ctx.beginPath();ctx.moveTo(214,145);ctx.quadraticCurveTo(211,94,268,76);ctx.lineTo(1368,147);ctx.quadraticCurveTo(1426,151,1432,207);ctx.lineTo(1427,826);ctx.quadraticCurveTo(1423,878,1370,895);ctx.lineTo(267,762);ctx.quadraticCurveTo(211,754,211,708);ctx.closePath();ctx.clip();
    ctx.drawImage(plateCanvas,0,0);ctx.restore();
    const sourceCenters=design.count===1?[790]:design.count===2?[600,1000]:[505,790,1075];
    const sourceY=x=>474+(x-790)*.075;
    const holes=sourceCenters.map(x=>({x:(drawX+x*imageScale)*scaleX,y:(drawY+sourceY(x)*imageScale)*scaleY,w:58*imageScale*scaleX,h:112*imageScale*scaleY,sourceX:x}));
    ctx.save();ctx.globalCompositeOperation='destination-out';holes.forEach(h=>{ctx.save();ctx.translate(h.x,h.y);ctx.rotate(.025);roundedPath(ctx,-h.w/2,-h.h/2,h.w,h.h,5*scaleX);ctx.fill();ctx.restore()});ctx.restore();
    holes.forEach((h,i)=>{
      ctx.save();ctx.translate(h.x,h.y);ctx.rotate(.025);
      roundedPath(ctx,-h.w/2+1*scaleX,-h.h/2+2*scaleX,h.w-2*scaleX,h.h-4*scaleX,4*scaleX);ctx.clip();
      const cavity=ctx.createLinearGradient(-h.w/2,0,h.w/2,0);cavity.addColorStop(0,'rgba(45,50,48,0)');cavity.addColorStop(.48,'rgba(45,50,48,.04)');cavity.addColorStop(1,'rgba(33,39,38,.68)');
      ctx.fillStyle=cavity;ctx.fillRect(-h.w/2,-h.h/2,h.w,h.h);
      ctx.beginPath();ctx.moveTo(-h.w/2+3*scaleX,-h.h/2+3*scaleX);ctx.lineTo(h.w/2-3*scaleX,-h.h/2+3*scaleX);ctx.lineTo(h.w/2-6*scaleX,-h.h/2+10*scaleX);ctx.lineTo(-h.w/2+3*scaleX,-h.h/2+8*scaleX);ctx.closePath();ctx.fillStyle='rgba(39,46,45,.24)';ctx.fill();
      ctx.beginPath();ctx.moveTo(-h.w/2+3*scaleX,h.h/2-3*scaleX);ctx.lineTo(h.w/2-3*scaleX,h.h/2-3*scaleX);ctx.lineTo(h.w/2-6*scaleX,h.h/2-10*scaleX);ctx.lineTo(-h.w/2+3*scaleX,h.h/2-8*scaleX);ctx.closePath();ctx.fillStyle='rgba(39,46,45,.18)';ctx.fill();
      ctx.beginPath();ctx.moveTo(h.w/2-4*scaleX,-h.h/2+9*scaleX);ctx.lineTo(h.w/2-4*scaleX,h.h/2-9*scaleX);ctx.strokeStyle='rgba(22,28,28,.48)';ctx.lineWidth=2.2*scaleX;ctx.stroke();
      ctx.restore();
      ctx.strokeStyle='rgba(72,82,78,.18)';ctx.lineWidth=1*scaleX;roundedPath(ctx,-h.w/2,-h.h/2,h.w,h.h,5*scaleX);ctx.stroke();ctx.restore();
      const color=colors[design.levers[i]]||swatches[0];paintLever(ctx,h.x,h.y,color.hex,scaleX);
    });
  }
  function renderPreview(){drawProduct(productCanvas.getContext('2d'),productCanvas.width,productCanvas.height,false);$('preview-title').textContent=design.count===1?'單撥桿開關飾板':design.count===2?'雙撥桿開關飾板':'三撥桿開關飾板'}
  function renderSwatches(targetId, selected, onSelect){
    $(targetId).innerHTML=swatches.map(s=>`<button type="button" class="swatch${s.code===selected?' selected':''}" data-code="${s.code}" aria-pressed="${s.code===selected}" title="${esc(s.name)} ${esc(s.nameZh)}"><span class="swatch-dot" style="background:${s.hex}"></span><span class="swatch-info"><span class="swatch-code">#${s.code}</span><span class="swatch-name">${esc(s.name)}</span><span class="swatch-name-zh">${esc(s.nameZh)}</span></span></button>`).join('');
    $(targetId).querySelectorAll('.swatch').forEach(btn=>btn.addEventListener('click',()=>onSelect(btn.dataset.code)));
  }
  function render(){
    renderPreview();
    $('palette-count').textContent=swatches.length;
    document.querySelectorAll('.style-option').forEach(b=>{b.classList.toggle('active',Number(b.dataset.count)===design.count);b.setAttribute('aria-pressed',String(Number(b.dataset.count)===design.count))});
    renderSwatches('plate-swatches',design.plate,code=>{design.plate=code;render()});
    const active=byCode()[design.levers[design.activeLever]]||swatches[0];
    $('plate-current').textContent=label(design.plate);
    $('lever-current').textContent=design.leverMode==='uniform'?`所有撥桿共用：${label(design.levers[0])}`:`撥桿 ${design.activeLever+1}：${label(active.code)}`;
    $('lever-mode-uniform').classList.toggle('active',design.leverMode==='uniform');
    $('lever-mode-individual').classList.toggle('active',design.leverMode==='individual');
    $('lever-mode-uniform').setAttribute('aria-pressed',String(design.leverMode==='uniform'));
    $('lever-mode-individual').setAttribute('aria-pressed',String(design.leverMode==='individual'));
    $('lever-targets').classList.toggle('hidden',design.leverMode==='uniform');
    $('lever-targets').innerHTML=design.leverMode==='individual'?Array.from({length:design.count},(_,i)=>`<button type="button" class="lever-target${i===design.activeLever?' active':''}" data-index="${i}" aria-pressed="${i===design.activeLever}">撥桿 ${i+1} · #${design.levers[i]}</button>`).join(''):'';
    $('lever-targets').querySelectorAll('.lever-target').forEach(b=>b.addEventListener('click',()=>{design.activeLever=Number(b.dataset.index);render()}));
    renderSwatches('lever-swatches',design.leverMode==='uniform'?design.levers[0]:active.code,code=>{if(design.leverMode==='uniform')design.levers=Array(3).fill(code);else design.levers[design.activeLever]=code;render()});
    $('spec').innerHTML=`<strong>飾板底色：</strong>${esc(label(design.plate))}<br><strong>撥桿：</strong>${design.levers.slice(0,design.count).map((c,i)=>`#${String(i+1).padStart(2,'0')} ${esc(label(c))}`).join('　')}`;
    $('preview-color-codes').innerHTML=[{label:'飾板',code:design.plate},...design.levers.slice(0,design.count).map((code,index)=>({label:`撥桿 ${index+1}`,code}))].map(item=>{const swatch=byCode()[item.code]||swatches[0];return `<span class="preview-color-chip" title="${esc(label(item.code))}"><span class="preview-color-dot" style="background:${swatch.hex}"></span>${item.label} <strong>#${swatch.code}</strong></span>`}).join('');
  }
  function notify(text){const el=$('toast');el.textContent=text;el.classList.add('show');clearTimeout(notify.timer);notify.timer=setTimeout(()=>el.classList.remove('show'),1900)}
  function specText(){return ['[ZERONE Switch Cover Studio]','款式：'+$('preview-title').textContent,'飾板底色：'+label(design.plate),...design.levers.slice(0,design.count).map((c,i)=>`撥桿 ${i+1}：${label(c)}`)].join('\n')}
  function drawExportColorCard(ctx,x,y,w,h,title,swatch){
    roundedPath(ctx,x,y,w,h,18);ctx.fillStyle='#fff';ctx.fill();ctx.strokeStyle='#eee3d4';ctx.lineWidth=2;ctx.stroke();
    ctx.textAlign='left';ctx.fillStyle='#827b73';ctx.font="700 19px 'Outfit','Noto Sans TC',sans-serif";ctx.fillText(title,x+20,y+32);
    ctx.beginPath();ctx.arc(x+39,y+82,20,0,Math.PI*2);ctx.fillStyle=swatch.hex;ctx.fill();ctx.strokeStyle='rgba(32,32,36,.16)';ctx.lineWidth=2;ctx.stroke();
    ctx.fillStyle='#202024';ctx.font="800 20px 'Outfit','Noto Sans TC',sans-serif";ctx.fillText(`#${swatch.code} ${swatch.name}`,x+70,y+78);
    ctx.fillStyle='#827b73';ctx.font="500 17px 'Outfit','Noto Sans TC',sans-serif";ctx.fillText(swatch.nameZh||'',x+70,y+105);
  }
  document.querySelectorAll('.style-option').forEach(b=>b.addEventListener('click',()=>{design.count=Number(b.dataset.count);design.activeLever=Math.min(design.activeLever,design.count-1);render()}));
  $('reset').addEventListener('click',()=>{design={count:1,plate:defaults.plate,levers:Array(3).fill(defaults.lever),activeLever:0,leverMode:'uniform'};render();notify('已恢復預設配色')});
  $('lever-mode-uniform').addEventListener('click',()=>{if(design.leverMode==='individual')design.levers=Array(3).fill(design.levers[design.activeLever]);design.leverMode='uniform';design.activeLever=0;render()});
  $('lever-mode-individual').addEventListener('click',()=>{design.leverMode='individual';design.activeLever=0;render()});
  $('copy').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(specText());notify('配色規格已複製')}catch{notify('瀏覽器未允許複製，請手動選取規格')}});
  $('download').addEventListener('click',()=>{
    const preview=document.createElement('canvas');preview.width=1600;preview.height=992;drawProduct(preview.getContext('2d'),preview.width,preview.height,true);
    const canvas=document.createElement('canvas');canvas.width=1600;canvas.height=1240;const ctx=canvas.getContext('2d');ctx.fillStyle='#faf7f2';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(preview,0,0);
    ctx.textAlign='left';ctx.fillStyle='#202024';ctx.font="800 27px 'Outfit','Noto Sans TC',sans-serif";ctx.fillText('配色色票 COLOR SPECIFICATION',48,1038);
    ctx.textAlign='right';ctx.fillStyle='#827b73';ctx.font="500 15px 'Outfit','Noto Sans TC',sans-serif";ctx.fillText('PANCHROMA MATTE PLA',canvas.width-48,1037);ctx.fillText(`${swatches.length} 色`,canvas.width-48,1058);
    const colors=byCode(),items=[{title:'飾板底色',code:design.plate},...design.levers.slice(0,design.count).map((code,index)=>({title:`撥桿 ${index+1}`,code}))];
    const margin=48,gap=14,cardY=1068,cardH=142,cardW=(canvas.width-margin*2-gap*(items.length-1))/items.length;
    items.forEach((item,index)=>drawExportColorCard(ctx,margin+index*(cardW+gap),cardY,cardW,cardH,item.title,colors[item.code]||swatches[0]));
    const a=document.createElement('a');a.download=`zerone-switch-${design.count}-lever.png`;a.href=canvas.toDataURL('image/png');a.click();
  });
  function renderAdmin(){
    const options=swatches.map(s=>`<option value="${esc(s.code)}">#${esc(s.code)} ${esc(s.name)} · ${esc(s.nameZh)}</option>`).join('');
    $('default-plate').innerHTML=options;$('default-lever').innerHTML=options;
    $('default-plate').value=defaults.plate;$('default-lever').value=defaults.lever;
    $('admin-swatch-list').innerHTML=swatches.map((s,i)=>`<div class="admin-swatch-row" data-index="${i}"><input class="admin-code" aria-label="色票編號" value="${esc(s.code)}"><input class="admin-name" aria-label="英文名稱" value="${esc(s.name)}"><input class="admin-name-zh" aria-label="中文名稱" value="${esc(s.nameZh||'')}"><input class="admin-hex" type="color" aria-label="色票顏色" value="${esc(s.hex)}"><input class="admin-hex-text" aria-label="HEX 色碼" value="${esc(s.hex)}"><button class="delete-swatch" type="button" aria-label="刪除色票">×</button></div>`).join('');
    $('admin-swatch-list').querySelectorAll('.delete-swatch').forEach(btn=>btn.addEventListener('click',()=>{if(swatches.length<=1){notify('至少需要保留一個色票');return}const removed=swatches[Number(btn.closest('.admin-swatch-row').dataset.index)];swatches=swatches.filter(s=>s!==removed);if(defaults.plate===removed.code)defaults.plate=swatches[0].code;if(defaults.lever===removed.code)defaults.lever=swatches[0].code;renderAdmin()}));
    $('admin-swatch-list').querySelectorAll('.admin-hex').forEach(input=>input.addEventListener('input',()=>{input.closest('.admin-swatch-row').querySelector('.admin-hex-text').value=input.value.toUpperCase()}));
    $('admin-swatch-list').querySelectorAll('.admin-hex-text').forEach(input=>input.addEventListener('input',()=>{if(/^#[\da-f]{6}$/i.test(input.value))input.closest('.admin-swatch-row').querySelector('.admin-hex').value=input.value}));
  }
  let adminSnapshot=null;
  function restoreAdminDraft(){if(adminSnapshot){swatches=adminSnapshot.swatches;defaults=adminSnapshot.defaults;adminSnapshot=null;render()}}
  $('add-swatch').addEventListener('click',()=>{
    let code=String(Math.max(0,...swatches.map(s=>Number(s.code)||0))+1).padStart(2,'0');
    swatches.push({code,name:'New Color',nameZh:'新色票',hex:'#D9D2C7'});renderAdmin();
    const rows=$('admin-swatch-list').querySelectorAll('.admin-swatch-row');rows[rows.length-1].scrollIntoView({block:'nearest'});
  });
  $('save-admin').addEventListener('click',()=>{
    const next=[...$('admin-swatch-list').querySelectorAll('.admin-swatch-row')].map(row=>({
      code:row.querySelector('.admin-code').value.trim().padStart(2,'0'),
      name:row.querySelector('.admin-name').value.trim(),
      nameZh:row.querySelector('.admin-name-zh').value.trim(),
      hex:row.querySelector('.admin-hex-text').value.trim().toUpperCase()
    }));
    if(next.some(s=>!/^\d{2,3}$/.test(s.code)||!s.name||!/^#[\da-f]{6}$/i.test(s.hex))||new Set(next.map(s=>s.code)).size!==next.length){notify('請檢查色票編號、名稱、HEX 色碼，編號不可重複');return}
    const chosenDefaults={plate:$('default-plate').value,lever:$('default-lever').value};
    swatches=next;defaults={
      plate:swatches.some(s=>s.code===chosenDefaults.plate)?chosenDefaults.plate:swatches[0].code,
      lever:swatches.some(s=>s.code===chosenDefaults.lever)?chosenDefaults.lever:swatches[0].code
    };
    localStorage.setItem(STORAGE_KEY,JSON.stringify({swatches,defaults}));
    const valid=new Set(swatches.map(s=>s.code));if(!valid.has(design.plate))design.plate=defaults.plate;
    design.levers=design.levers.map(code=>valid.has(code)?code:defaults.lever);
    render();renderAdmin();adminSnapshot={swatches:JSON.parse(JSON.stringify(swatches)),defaults:{...defaults}};notify('開關配色器設定已儲存');
  });
  const adminDialog=$('admin-dialog');
  $('admin-open').addEventListener('click',()=>{adminSnapshot={swatches:JSON.parse(JSON.stringify(swatches)),defaults:{...defaults}};renderAdmin();$('login-form').classList.remove('hidden');$('admin-settings').classList.add('hidden');$('login-error').textContent='';$('admin-password').value='';adminDialog.showModal()});
  $('admin-close').addEventListener('click',()=>{restoreAdminDraft();adminDialog.close()});
  adminDialog.addEventListener('cancel',restoreAdminDraft);
  $('admin-logout').addEventListener('click',()=>{restoreAdminDraft();adminDialog.close();notify('已登出後台')});
  $('login-form').addEventListener('submit',async event=>{
    event.preventDefault();const username=$('admin-user').value.trim(),password=$('admin-password').value;
    try{const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(password));const hash=[...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,'0')).join('');
      if(username==='admin'&&hash==='db082460db6b6d2c4e501b3f1d032f2e50ace4067be21bdd42725157f64d57b3'){$('login-form').classList.add('hidden');$('admin-settings').classList.remove('hidden');renderAdmin()}
      else $('login-error').textContent='帳號或密碼錯誤，請再試一次。';
    }catch{$('login-error').textContent='目前瀏覽器無法驗證登入，請使用最新版瀏覽器。'}
  });
  render();
})();

