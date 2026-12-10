/* Owner session + independent database policies. No provider secrets in this file. */
(() => {
 'use strict';
 const root=document.getElementById('videos-admin');
 const providers=['vdesk','ok','cdnplus'], names={vdesk:['Vdesk','Primary'],ok:['OK.ru','Backup'],cdnplus:['CDNplus','Backup']};
 const providerLabel=provider=>`${names[provider][0]} · ${window.Step1AdminI18n?.t(names[provider][1])??names[provider][1]}`;
 let generation=0;
 const T=text=>window.Step1AdminI18n?.t(text)??text;
 const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text)node.textContent=text;if(cls)node.className=cls;return node;};
 function embed(provider,value){
  try{const u=new URL(value.trim());if(u.protocol!=='https:'||u.username||u.password||u.port||u.search||u.hash)return null;
   if(provider==='ok'){const id=/^\/video(?:embed)?\/([1-9][0-9]{0,24})\/?$/.exec(u.pathname)?.[1];return u.hostname==='ok.ru'&&id?`https://ok.ru/videoembed/${id}`:null;}
   const host=provider==='vdesk'?'vdesk.live':'cdnplus.org',id=/^\/(?:embed-)?([a-zA-Z0-9]{6,32})(?:\.html)?\/?$/.exec(u.pathname)?.[1];return u.hostname===host&&id?`https://${host}/embed-${id}.html`:null;
  }catch{return null;}
 }
 function clear(){generation++;root.replaceChildren();}
 async function load(client){
  const version=++generation;root.replaceChildren(el('h2',T('Lesson videos')),el('p',T('Loading lessons…'),'muted'));
  const [slots,records]=await Promise.all([client.from('lesson_video_slots').select('*').order('task_id').order('video_index').limit(1000),client.from('lesson_videos').select('*').order('task_id').order('video_index').limit(1000)]);
  if(version!==generation)return;
  root.replaceChildren(el('h2',T('Lesson videos')));
  const feedback=el('p','','muted');feedback.setAttribute('role','status');root.append(feedback);
  if(slots.error||records.error){feedback.textContent=T('Could not load lesson videos.');const retry=el('button',T('Try again'),'btn');retry.type='button';retry.onclick=()=>void load(client);root.append(retry);return;}
    root.append(el('p',`${records.data.filter(x=>x.published).length} ${T('published')} · ${records.data.filter(x=>!x.published).length} ${T('drafts')} · ${slots.data.length} ${T('lesson slots')}`,'small muted'));
  const searchLabel=el('label',T('Find a lesson')),search=el('input');search.type='search';search.placeholder=T('Task or lesson title');searchLabel.append(search);root.append(searchLabel);
  const pickerLabel=el('label',T('Lesson')),picker=el('select');pickerLabel.append(picker);root.append(pickerLabel);
  const editor=el('div');root.append(editor);
  function options(){
   const current=picker.value;picker.replaceChildren();
   slots.data.filter(s=>`${s.task_id} ${s.title}`.toLowerCase().includes(search.value.toLowerCase())).forEach(s=>{const option=el('option',`${s.task_id} · ${s.video_index+1}. ${s.title}`);option.value=`${s.task_id}:${s.video_index}`;picker.append(option);});
   if([...picker.options].some(o=>o.value===current))picker.value=current;render();
  }
  function render(){
   editor.replaceChildren();const slot=slots.data.find(s=>`${s.task_id}:${s.video_index}`===picker.value);if(!slot){editor.append(el('p',T('No matching lessons.'),'muted'));return;}
   const row=records.data.find(r=>r.task_id===slot.task_id&&r.video_index===slot.video_index);
   const form=el('form',null,'code-form'),titleLabel=el('label',T('Player title')),title=el('input');title.value=row?.title??slot.title;title.required=true;title.maxLength=200;titleLabel.append(title);form.append(titleLabel);
   const preview=el('div',null,'video-preview'),fields=[];
   providers.forEach(provider=>{
    const source=row?.sources.find(s=>s.provider===provider),group=el('fieldset'),legend=el('legend',providerLabel(provider));group.append(legend);
    const label=el('label',T('Video link or embed URL')),input=el('input');input.type='url';input.value=source?.url??'';input.maxLength=200;label.append(input);group.append(label);
    const statusLabel=el('label',T('Availability')),status=el('select');['pending','ready','disabled'].forEach(value=>{const option=el('option',T(value==='ready'?'Ready, playback checked':value==='pending'?'Pending check':'Disabled'));option.value=value;status.append(option);});status.value=source?.status??'pending';statusLabel.append(status);group.append(statusLabel);
    input.oninput=()=>{status.value='pending';};
    const test=el('button',T('Preview source'),'btn btn--small');test.type='button';test.onclick=()=>{const url=embed(provider,input.value);if(!url){feedback.textContent=`${T('Enter a valid link for')} ${providerLabel(provider)}.`;return;}preview.replaceChildren();const frame=el('iframe');frame.src=url;frame.title=(window.Step1AdminI18n?.f??((s,v)=>s.replace(/\{(\w+)\}/g,(_,k)=>v[k])))('Preview {title} on {provider}',{title:slot.title,provider:names[provider][0]});frame.setAttribute('sandbox','allow-scripts allow-same-origin allow-presentation');frame.setAttribute('allow','autoplay; fullscreen; picture-in-picture; encrypted-media');frame.allowFullscreen=true;frame.referrerPolicy='strict-origin-when-cross-origin';preview.append(frame);feedback.textContent=T('Check that the intended video plays, then mark that source Ready.');};group.append(test);form.append(group);fields.push({provider,input,status});
   });
   const publishLabel=el('label',null,'check'),publish=el('input');publish.type='checkbox';publish.checked=row?.published??false;publishLabel.append(publish,document.createTextNode(T('Publish on the lesson page')));form.append(publishLabel);
   form.append(el('p',T('Publishing needs all three links and at least one Ready source. Students never see pending or disabled sources.'),'small muted publish-note'));
   const actions=el('div',null,'shop-actions'),save=el('button',T('Save lesson videos'),'btn btn--primary');save.type='submit';actions.append(save,feedback);form.append(actions);
   form.onsubmit=async e=>{
    e.preventDefault();if(save.disabled)return;
    const sources=fields.map(({provider,input,status})=>({provider,url:input.value.trim()?embed(provider,input.value):'',status:status.value}));
    if(sources.some(s=>s.url===null||(!s.url&&s.status==='ready'))||(publish.checked&&(sources.some(s=>!s.url)||!sources.some(s=>s.status==='ready')))){feedback.textContent=T('Check the links and availability. Published lessons need all three links and at least one Ready source.');return;}
    save.disabled=true;save.dataset.busy='1';feedback.textContent=T('Saving…');
    try{const result=await client.rpc('save_lesson_video',{p_task_id:slot.task_id,p_video_index:slot.video_index,p_title:title.value,p_sources:sources,p_published:publish.checked,p_revision:row?.revision??0});if(version!==generation)return;if(result.error)throw result.error;
     const saved=result.data;const at=records.data.findIndex(r=>r.task_id===slot.task_id&&r.video_index===slot.video_index);if(at<0)records.data.push(saved);else records.data[at]=saved;render();feedback.textContent=T(publish.checked?'Published. Students with resource access can play this lesson.':'Draft saved. Students cannot see it.');
    }catch(error){if(version===generation)feedback.textContent=T(error.code==='40001'||error.code==='23505'?'This lesson changed in another session. Refresh the page before saving.':'Could not save lesson videos. Check your session and source links.');}finally{save.disabled=false;delete save.dataset.busy;}
   };
   if(slot.source_url){const original=el('a',T('Original lesson link'),'shop-link');original.append(el('span',` ${T('(opens in a new tab)')}`,'visually-hidden'));original.href=slot.source_url;original.target='_blank';original.rel='noopener noreferrer';editor.append(original);}editor.append(form,preview);
  }
  search.oninput=options;picker.onchange=render;options();
 }
 window.VideoAdmin={load,clear};
})();
