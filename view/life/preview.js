'use strict';

// Every turn loads the canonical document; previews never create a copy.
LifePage.prototype.preview = async function(id) {
  const profile=this.current(),resources=this.resources(profile),editable=this.owned(profile);
  let index=resources.findIndex(item=>item.id===id),serial=0,reader=null,loaded=null;
  if(index<0)return;
  openModal('life_contents','<div class="life-preview-shell"></div>',true);
  const dialog=document.getElementById('modal'),shell=dialog.querySelector('.life-preview-shell');
  dialog.classList.add('life-preview-modal');
  const dispose=()=>{reader?.destroy();reader=null;};
  const closed=()=>{if(!shell.isConnected||!dialog.open){serial++;dispose();observer.disconnect();dialog.removeEventListener('close',closed);}};
  const observer=new MutationObserver(closed);observer.observe(dialog,{childList:true,subtree:true});dialog.addEventListener('close',closed);
  const turn=async delta=>{
    const next=index+delta;if(next<0||next>=resources.length)return;
    index=next;const request=++serial,resource=resources[index];dispose();loaded=null;
    shell.innerHTML=`<header class="life-preview-heading"><div><small>${esc(t('life_read_only'))} · ${esc(this.space.kindLabel(resource.kind||'notes'))}</small><h3>${esc(resource.name)}</h3></div>${editable?`<button type="button" class="btn secondary" data-life-preview-edit disabled>${icon('edit')}${esc(t('life_edit_source'))}</button>`:''}</header><div class="life-preview-content" aria-live="polite"><p role="status">${esc(t('life_loading'))}</p></div><nav class="life-preview-navigation" aria-label="${esc(t('life_contents'))}"><button type="button" class="btn secondary" data-life-turn="-1" ${index===0?'disabled':''}>← ${esc(t('life_previous'))}</button><span aria-live="polite">${esc(t('life_element_count',{current:index+1,total:resources.length}))}</span><button type="button" class="btn secondary" data-life-turn="1" ${index===resources.length-1?'disabled':''}>${esc(t('life_next'))} →</button></nav>`;
    const host=shell.querySelector('.life-preview-content');
    try {
      const result=await api('lifeResource',null,{id:resource.id});
      if(request!==serial||!shell.isConnected)return;
      loaded=result;const item=result.item,edit=shell.querySelector('[data-life-preview-edit]');if(edit)edit.disabled=!result.editable;
      shell.querySelector('h3').textContent=item.name;
      if(item.kind==='notes') {
        const pages=MindSpaceNotes.pages(item.content);let page=0;
        const show=()=>{const note=pages[page];host.innerHTML=`<div class="life-note-preview" data-note-font="${item.content.font==='roboto'?'roboto':'edwardian'}"><div class="life-note-paper"><img src="assets/planner/notepaper.png" alt="">${note.date?`<time>${esc(MindSpaceNotes.dateLabel(note.date))}</time>`:''}<div class="life-note-writing">${esc(note.text||t('life_no_content'))}</div></div><nav class="life-note-navigation"><button type="button" class="text-btn" data-life-note-turn="-1" ${page===0?'disabled':''}>← ${esc(t('life_previous_page'))}</button><span>${esc(t('life_note_page',{current:page+1,total:pages.length}))}</span><button type="button" class="text-btn" data-life-note-turn="1" ${page===pages.length-1?'disabled':''}>${esc(t('life_next_page'))} →</button></nav></div>`;};
        host.addEventListener('click',event=>{const button=event.target.closest('[data-life-note-turn]');if(button&&!button.disabled){page=Math.max(0,Math.min(pages.length-1,page+Number(button.dataset.lifeNoteTurn)));show();}});show();
      } else if(item.kind==='diagram') host.innerHTML=result.diagram?`<div class="diagram-link-preview life-diagram-preview">${pageControllers.home.links.preview(result.diagram).html}</div>`:`<p>${esc(t('life_no_content'))}</p>`;
      else if(['spreadsheet','kanban','scrum'].includes(item.kind)) host.innerHTML=`<div class="life-document-preview">${MindSpaceLinkTargets.preview(item)}</div>`;
      else if(item.kind==='goal') {
        const goal=result.goal;host.innerHTML=goal?`<article class="life-goal-preview"><span class="life-type-badge">${esc(t(goal.status==='completed'?'goals_achieved':'goals_active'))}</span><h2>${esc(goal.name)}</h2><p class="preserve-lines">${esc(goal.description||'')}</p>${goal.target_date?`<time>${esc(goal.target_date)}</time>`:''}</article>`:`<p>${esc(t('life_goal_missing'))}</p>`;
      } else if(item.kind==='habits') host.innerHTML=`<div class="life-habit-preview">${(result.habits||[]).map(habit=>`<article><span>${icon('habits')}</span><div><h3>${esc(habit.name)}</h3><p>${esc(habit.description||'')}</p><small>${esc(habit.goal)} ${esc(habit.unit)}</small></div></article>`).join('')||`<p>${esc(t('life_no_content'))}</p>`}</div>`;
      else if(item.kind==='files') {
        const entries=result.library?.entries||[],url=entry=>`controller/life/index.php?${new URLSearchParams({action:'lifeFile',resource_id:resource.id,id:entry.id})}`;
        const files=()=>{dispose();host.innerHTML=`<div class="life-file-list">${entries.filter(entry=>entry.kind!=='folder').map(entry=>`<button type="button" class="life-file-card" data-life-file="${entry.id}">${icon('book')}<strong>${esc(entry.name)}</strong><small>${esc(t('life_view_file'))}</small></button>`).join('')||`<p>${esc(t('life_no_content'))}</p>`}</div>`;};
        host.addEventListener('click',event=>{
          if(event.target.closest('[data-life-files-back]')){files();return;}
          const button=event.target.closest('[data-life-file]');if(!button)return;
          const entry=entries.find(entry=>entry.id===Number(button.dataset.lifeFile));if(!entry)return;
          host.innerHTML=`<button type="button" class="text-btn" data-life-files-back>← ${esc(t('life_close_file'))}</button><h4>${esc(entry.name)}</h4><div class="life-file-reader"></div>`;
          const body=host.querySelector('.life-file-reader');
          if(entry.mime==='application/pdf'||/\.pdf$/i.test(entry.name)){reader=new FileBookReader(body,url(entry));void reader.open();}
          else if((entry.mime||'').startsWith('image/'))body.innerHTML=`<img class="life-file-image" src="${esc(url(entry))}" alt="${esc(entry.name)}">`;
          else body.innerHTML=`<a class="btn secondary" href="${esc(url(entry))}" download>${esc(t('files_download'))}</a>`;
        });files();
      }
      host.querySelectorAll('[data-link-target]').forEach(el=>{el.removeAttribute('data-link-target');el.removeAttribute('aria-pressed');el.removeAttribute('role');el.setAttribute('tabindex','-1');if(el.tagName==='BUTTON')el.disabled=true;});
    } catch(error){if(request===serial&&shell.isConnected)host.innerHTML=`<p role="alert">${esc(error.message)}</p>`;}
  };
  shell.addEventListener('click',event=>{
    const button=event.target.closest('[data-life-turn],[data-life-preview-edit]');if(!button||button.disabled)return;
    if(button.hasAttribute('data-life-turn'))void turn(Number(button.dataset.lifeTurn));
    else if(loaded?.editable){const item=loaded.item,eventId=resources[index].event_id;dispose();closeModal();void this.editResource(item,eventId,profile.item_id).catch(error=>toast(error.message,true));}
  });
  await turn(0);
};
