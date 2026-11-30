'use strict';

class LifePage extends PageController {
  constructor() {
    super(['life-home','life-toggle','life-open','life-new','life-new-group','life-profile-settings','life-mode','life-tab','life-event','life-event-delete','life-drill','life-point','life-preview','life-add-content','life-resource-options','life-return','life-share','life-recipient-preview','life-comment','life-comment-delete','life-catalog','life-aspect','life-type','life-settings-profile','life-share-respond','life-reload','life-goal-edit','life-goals']);
    this.reset();
    document.addEventListener('change',event=>{
      const el=event.target;
      if(el.matches?.('[data-life-filter]')) { this.state()[el.dataset.lifeFilter]=el.value;if(el.dataset.lifeFilter==='groupMember')this.state().path=[]; this.paint(); }
      if(el.matches?.('[data-life-directory-archived]')) { this.showArchived=el.checked; render(); }
      if(el.matches?.('[data-life-settings-profile]')) void this.profileSettings(Number(el.value)).catch(error=>toast(error.message,true));
    });
    document.addEventListener('input',event=>{
      if(!event.target.matches?.('[data-life-search]')) return;
      clearTimeout(this.searchTimer); const el=event.target;
      this.searchTimer=setTimeout(()=>{const cursor=el.selectionStart;this.state().search=el.value;this.paint();const input=document.querySelector('[data-life-search]');input?.focus();input?.setSelectionRange(cursor,cursor);},250);
    });
    document.addEventListener('toggle',event=>{
      if(event.target.matches?.('[data-life-group]') && event.target.isConnected) this.store(`group:${event.target.dataset.lifeGroup}`,event.target.open);
    },true);
    document.addEventListener('keydown',event=>{
      const target=event.target.closest?.('svg [data-action]');
      if(target && ['Enter',' '].includes(event.key)) { event.preventDefault(); void this.handleAction(target.dataset.action,target,Number(target.dataset.id)).catch(error=>toast(error.message,true)); }
    });
  }
  reset() { this.cache=new Map();this.pending=new Map();this.failures=new Map();this.states=new Map();this.recipientPreview=false;this.selectedProfile=0;this.showArchived=false;this.previewReader?.destroy();this.previewReader=null; }
  get data() { return S.data?.life || {available:false,profiles:[],resources:[],incoming:[]}; }
  get space() { return pageControllers.home.mindspace; }
  key(key) { return `my-life:${location.pathname}:${S.user?.id || 'guest'}:${key}`; }
  store(key,value) { try { localStorage.setItem(this.key(key),JSON.stringify(value)); } catch {} }
  stored(key,fallback) { try { return JSON.parse(localStorage.getItem(this.key(key))) ?? fallback; } catch { return fallback; } }
  state(id=this.currentId()) {
    if(!this.states.has(id)) this.states.set(id,{mode:'diary',tab:'history',path:[],year:'',kind:'',search:'',scale:'',selected:0,groupMember:'all',groupAspect:'emotion-happy',...this.stored(`profile:${id}`,{})});
    return this.states.get(id);
  }
  currentId() { return this.space.active?.kind==='life' ? this.space.active.id : Number(new URL(location.href).searchParams.get('life_id')) || this.selectedProfile; }
  current() { return this.cache.get(this.currentId()); }
  owned(profile=this.current()) { return profile?.permission==='owner' && !this.recipientPreview; }
  label(node) { return LifeData.label(node); }
  types() { return this.data.catalog?.types || []; }
  profileName(id) { return this.data.profiles.find(p=>p.item_id===id)?.name || t('ms_kind_life'); }
  categoryName(id,catalog=this.data.catalog) { if(id==='__groups')return t('life_groups');return this.label(catalog?.types?.find(type=>type.id===id)) || id; }
  button(action,label,attrs='',className='btn secondary') { return `<button type="button" class="${className}" data-action="${action}" ${attrs}>${esc(t(label))}</button>`; }
  sidebar() {
    const open=this.stored('open',false),current=S.view==='life'||this.space.active?.kind==='life';
    const profiles=this.data.profiles.filter(profile=>!profile.archived);
    const types=[...this.types(),{id:'__groups',name:t('life_groups')}];
    for(const profile of profiles) if(!types.some(type=>type.id===LifeData.profileCategory(profile))) types.push({id:LifeData.profileCategory(profile),name:profile.category_key});
    return `<section class="life-sidebar"><div class="nav-item ms-sidebar-heading ${current?'active':''}"><button class="ms-sidebar-link" data-action="life-home">${icon('heart')}<span>${esc(t('life'))}</span></button><button class="ms-sidebar-toggle" data-action="life-toggle" aria-label="${esc(t('life'))}" aria-expanded="${open}" aria-controls="life-sidebar-list"><span class="ms-sidebar-chevron" aria-hidden="true">›</span></button></div><div id="life-sidebar-list" class="mindspace-explorer" ${open?'':'hidden'}>${types.filter(type=>!type.archived||profiles.some(p=>LifeData.profileCategory(p)===type.id)).map(type=>`<details data-life-group="${esc(type.id)}" ${this.stored(`group:${type.id}`,false)?'open':''}><summary>${esc(this.label(type))}<small>${profiles.filter(p=>LifeData.profileCategory(p)===type.id).length}</small></summary><div class="ms-tree-children">${profiles.filter(p=>LifeData.profileCategory(p)===type.id).map(profile=>`<button class="${this.currentId()===profile.item_id?'is-current':''}" data-action="life-open" data-id="${profile.item_id}">${icon(profile.permission==='viewer'?'sharing':'heart')}<span>${esc(profile.name)}</span></button>`).join('')}</div></details>`).join('')}${this.button('la-open','la_analyze','','ms-sidebar-add')}${this.button('life-new-group','life_group_new','','ms-sidebar-add')}${this.button('life-new','life_new','','ms-sidebar-add')}</div></section>`;
  }
  directory() {
    if(!this.data.available) return `<section class="life-directory">${heading(t('life'),t('life_setup'))}</section>`;
    const profiles=this.data.profiles.filter(p=>this.showArchived||!p.archived);
    const groups=[...new Set([...this.types().filter(type=>!type.archived).map(type=>type.id),'__groups',...profiles.map(p=>LifeData.profileCategory(p))])];
    return `<section class="life-directory">${heading(t('life'),t('life_intro'),this.button('la-open','la_analyze')+this.button('life-new-group','life_group_new')+this.button('life-new','life_new','','btn primary'))}${this.invitations()}<label class="life-archive-filter"><input type="checkbox" data-life-directory-archived ${this.showArchived?'checked':''}>${esc(t('life_show_archived'))}</label>${!profiles.length?`<div class="life-empty">${icon('heart')}<h2>${esc(t('life_empty'))}</h2><p>${esc(t('life_empty_hint'))}</p></div>`:groups.map(key=>{
      const entries=profiles.filter(profile=>LifeData.profileCategory(profile)===key);
      if(!entries.length) return '';
      return `<section class="life-directory-group"><h2>${esc(this.categoryName(key))}</h2><div class="life-profile-grid">${entries.map(profile=>`<button class="life-profile-card" data-action="life-open" data-id="${profile.item_id}"><span class="life-avatar">${esc(profile.name.slice(0,1))}</span><strong>${esc(profile.name)}</strong><small>${esc(profile.permission==='viewer'?t('life_shared_by',{name:profile.owner_name}):profile.archived?t('life_archived'):t('life_private'))}</small><p>${esc((profile.description||'').slice(0,140))}</p></button>`).join('')}</div></section>`;
    }).join('')}</section>`;
  }
  invitations() {
    const rows=this.data.incoming.filter(share=>share.status==='pending');
    return rows.length?`<section class="card life-invitations"><h2>${esc(t('life_invites'))}</h2>${rows.map(share=>`<div><span><strong>${esc(share.name)}</strong> · ${esc(t('life_shared_by',{name:share.owner_name}))}</span>${this.button('life-share-respond','life_accept',`data-id="${share.id}" data-status="accepted"`)}${this.button('life-share-respond','life_decline',`data-id="${share.id}" data-status="declined"`,'text-btn')}</div>`).join('')}</section>`:'';
  }
  async open(id,eventId=0) {
    if(!await this.space.flush()) return;
    if(S.sharedWorkspace) leaveSharedWorkspace();
    this.recipientPreview=false;this.selectedProfile=id;
    this.cache.delete(id);this.failures.delete(id);
    if(eventId) this.state(id).selected=eventId;
    const url=new URL(location.href);for(const key of ['view','space','folder','item','diagram','topic','cell','card','column','habit','shared','life_id','life_return','life_event','life_analysis'])url.searchParams.delete(key);
    const item=this.space.allItems().find(entry=>entry.id===id&&entry.kind==='life');
    this.space.home.reset();
    if(item) { url.searchParams.set('space',item.mindspace_id);url.searchParams.set('item',item.id);S.view='mindspaces'; }
    else {url.searchParams.set('view','life');url.searchParams.set('life_id',id);S.view='life';}
    if(eventId)url.searchParams.set('life_event',eventId);
    history.replaceState(null,'',url.href);document.body.classList.remove('menu-open');
    this.store('open',true);this.store(`group:${LifeData.profileCategory(this.data.profiles.find(p=>p.item_id===id)||{})}`,true);
    render();
  }
  async fetchProfile(id,force=false) {
    if(this.cache.has(id)&&!force)return this.cache.get(id);
    if(this.pending.has(id))return this.pending.get(id);
    const user=S.user?.id;
    const job=api('lifeProfile',null,{id}).then(profile=>{if(S.user?.id===user){this.apply(profile);this.failures.delete(id);}return profile;}).catch(error=>{this.failures.set(id,error.message);throw error;}).finally(()=>this.pending.delete(id));
    this.pending.set(id,job);return job;
  }
  apply(profile) {
    this.cache.set(profile.item_id,profile);
    pageControllers.lifeAnalysis?.accept(profile);
    const entry=this.data.profiles.find(p=>p.item_id===profile.item_id);if(entry)Object.assign(entry,profile);
    if(profile.permission==='owner') {
      this.data.resources=this.data.resources.filter(r=>r.profile_id!==profile.item_id).concat(profile.resources.map(r=>({...r,profile_name:profile.name,event_title:profile.events.find(e=>e.id===r.event_id)?.title})));
    }
  }
  mount() {
    const host=document.querySelector('[data-life-profile]');if(!host)return;
    const id=Number(host.dataset.lifeProfile);
    if(!this.cache.has(id)&&!this.failures.has(id))void this.fetchProfile(id).then(()=>{if(document.querySelector(`[data-life-profile="${id}"]`))this.paint();}).catch(()=>{if(document.querySelector(`[data-life-profile="${id}"]`))this.paint();});
    const eventId=Number(new URL(location.href).searchParams.get('life_event'));
    if(eventId&&this.cache.has(id)&&this.arrival!==`${id}:${eventId}`) {
      this.arrival=`${id}:${eventId}`;this.state(id).selected=eventId;
      requestAnimationFrame(()=>document.getElementById(`life-event-${eventId}`)?.scrollIntoView({block:'center'}));
    }
  }
  paint() {
    const id=this.currentId();this.store(`profile:${id}`,this.state(id));
    const main=document.getElementById('main'),scroll=main?.scrollTop,pan=document.querySelector('.life-pan-scroll')?.scrollLeft||0;
    render();if(main&&scroll)document.getElementById('main').scrollTop=scroll;
    const next=document.querySelector('.life-pan-scroll');if(next)next.scrollLeft=pan;
  }
  renderProfile(id) {
    this.selectedProfile=id;
    const profile=this.cache.get(id),error=this.failures.get(id);
    if(!profile)return `<section class="life-profile" data-life-profile="${id}"><div class="life-empty"><p role="${error?'alert':'status'}">${esc(error||t('life_loading'))}</p>${error?this.button('life-reload','life_retry',`data-id="${id}"`):''}</div></section>`;
    const state=this.state(id),mine=this.owned(profile);
    return `<section class="life-profile" data-life-profile="${id}">${pageControllers.lifeAnalysis?.returnLink(id)||''}${this.recipientPreview?`<div class="life-preview-banner">${esc(t('life_shared_preview'))}${this.button('life-recipient-preview','life_preview_end','','text-btn')}</div>`:''}<header class="life-header"><span class="life-avatar">${esc(profile.name.slice(0,1))}</span><div class="life-heading"><h1>${esc(profile.name)}</h1><span class="life-type-badge">${esc(this.categoryName(LifeData.profileCategory(profile),profile.catalog))}</span>${profile.archived?`<small>${esc(t('life_archived'))}</small>`:''}</div><div class="life-header-actions">${this.button('la-open','la_analyze',profile.profile_kind==='group'?'':`data-seed="${id}"`)}${mine?`${this.button('life-profile-settings','life_profile_settings',`data-id="${id}"`,'icon-btn life-settings-button')}${this.button('life-share','life_share')}${this.button('life-event','life_add_event','','btn primary')}`:`<span>${esc(t('life_shared_by',{name:profile.owner_name||''}))}</span>`}</div></header>${this.groupMembersPanel(profile)}<nav class="life-tabs" aria-label="${esc(t('life'))}">${[['history','life_history'],['about','life_about'],['contents','life_build'],['notes','life_notes']].map(([tab,label])=>this.button('life-tab',label,`data-tab="${tab}" aria-current="${state.tab===tab?'page':'false'}"`,state.tab===tab?'is-current':'')).join('')}</nav>${state.tab==='history'?this.history(profile):state.tab==='about'?`<section class="life-about-card"><h2>${esc(t('life_about'))}</h2><p class="preserve-lines">${esc(profile.description||t('life_no_content'))}</p>${mine?this.button('life-profile-settings','edit',`data-id="${id}"`):''}</section>`:this.contentSection(profile,state.tab==='notes')}</section>`;
  }
  events(profile=this.current()) {
    const state=this.state(profile.item_id);
    const events=profile.events.filter(event=>(!this.recipientPreview||event.is_shared)&&(!state.year||event.occurred_on.startsWith(state.year))&&(!state.kind||event.kind===state.kind)&&(!state.search||`${event.title} ${event.description} ${(event.ratings||[]).flatMap(r=>r.path.map(n=>this.label(n))).join(' ')} ${(event.participants||[]).map(member=>`${member.name} ${member.description} ${member.ratings.flatMap(r=>r.path.map(n=>this.label(n))).join(' ')}`).join(' ')}`.toLocaleLowerCase().includes(state.search.toLocaleLowerCase())));
    if(profile.profile_kind!=='group'||!state.groupMember||state.groupMember==='all')return events;
    const id=Number(state.groupMember);
    if(!id)return events.map(event=>({...event,participants:[]}));
    return events.filter(event=>(event.participants||[]).some(member=>member.member_id===id)).map(event=>({...event,ratings:event.participants.find(member=>member.member_id===id).ratings,participants:event.participants.filter(member=>member.member_id===id)}));
  }
  groupHistoryFilters(profile) {
    if(profile.profile_kind!=='group')return '';
    const state=this.state(profile.item_id),visibleEvents=profile.events.filter(event=>!this.recipientPreview||event.is_shared),members=new Map((this.owned(profile)?profile.members||[]:[]).map(member=>[member.item_id,member.name]));
    for(const event of visibleEvents)for(const member of event.participants||[])if(!members.has(member.member_id))members.set(member.member_id,member.name);
    const aspects=new Map(profile.catalog.aspects.map(node=>[node.id,node]));
    for(const event of visibleEvents)for(const member of event.participants||[])for(const rating of member.ratings)for(const node of rating.path)if(!aspects.has(node.id))aspects.set(node.id,node);
    if(!aspects.has(state.groupAspect))state.groupAspect=aspects.keys().next().value||'';
    if(state.groupMember!=='all'&&state.groupMember!=='0'&&!members.has(Number(state.groupMember)))state.groupMember='all';
    return `<div class="life-group-filters"><label class="field"><span>${esc(t('life_group_view_member'))}</span><select data-life-filter="groupMember"><option value="all" ${!state.groupMember||state.groupMember==='all'?'selected':''}>${esc(t('life_group_all_members'))}</option><option value="0" ${state.groupMember==='0'?'selected':''}>${esc(t('life_group_general'))}</option>${[...members].map(([id,name])=>`<option value="${id}" ${String(id)===state.groupMember?'selected':''}>${esc(name)}</option>`).join('')}</select></label>${state.mode==='panorama'&&(!state.groupMember||state.groupMember==='all')?`<label class="field"><span>${esc(t('life_choose_aspect'))}</span><select data-life-filter="groupAspect">${[...aspects.values()].map(node=>`<option value="${esc(node.id)}" ${node.id===(state.groupAspect||'emotion-happy')?'selected':''}>${esc(LifeData.path(profile.catalog.aspects,node.id).map(n=>this.label(n)).join(' › ')||this.label(node))}</option>`).join('')}</select></label>`:''}</div>`;
  }
  participantCards(event,profile) {
    if(!event.participants?.length)return '';
    return `<div class="life-group-event-records">${event.participants.map(member=>`<section class="life-group-observation"><header><strong>${esc(member.name)}</strong><small>${esc(this.categoryName(member.category_key,profile.catalog))}</small></header>${member.description?`<p class="preserve-lines">${esc(member.description)}</p>`:''}<div class="life-ratings">${this.ratingChips({...event,ratings:member.ratings})}</div></section>`).join('')}</div>`;
  }
  resources(profile=this.current()) { return profile.resources.filter(r=>!this.recipientPreview||(r.is_shared&&(!r.event_id||profile.events.some(e=>e.id===r.event_id&&e.is_shared)))); }
  history(profile) {
    const state=this.state(),groupFilters=this.groupHistoryFilters(profile),events=this.events(profile),years=[...new Set(profile.events.filter(event=>!this.recipientPreview||event.is_shared).map(e=>e.occurred_on.slice(0,4)))].sort().reverse();
    const toolbar=`<div class="life-history-heading"><h2>${esc(t('life_history'))}</h2><div class="life-view-switch" role="group" aria-label="${esc(t('life_history'))}">${['diary','panorama'].map(mode=>this.button('life-mode',`life_${mode}`,`data-mode="${mode}" aria-pressed="${state.mode===mode}"`,state.mode===mode?'selected':'')).join('')}</div><label class="life-year"><span class="sr-only">${esc(t('life_year'))}</span><select data-life-filter="year"><option value="">${esc(t('life_all_years'))}</option>${years.map(year=>`<option ${state.year===year?'selected':''}>${year}</option>`).join('')}</select></label></div><div class="life-filters"><label class="life-search">${icon('search')}<input type="search" data-life-search value="${esc(state.search)}" placeholder="${esc(t('life_search'))}" aria-label="${esc(t('life_search'))}"></label><select data-life-filter="kind" aria-label="${esc(t('life_event_kind'))}"><option value="">${esc(t('life_all'))}</option>${['experience','reflection','achievement','plan'].map(kind=>`<option value="${kind}" ${state.kind===kind?'selected':''}>${esc(t('life_'+kind))}</option>`).join('')}</select></div>`;
    if(state.mode==='panorama')return toolbar+groupFilters+this.panorama(profile,events);
    return `<div class="life-diary-layout"><div class="life-story">${toolbar}${groupFilters}${events.length?`<div class="life-timeline">${events.map(event=>this.eventCard(event,profile)).join('')}</div>`:`<div class="life-empty"><h3>${esc(t('life_no_events'))}</h3><p>${esc(t('life_no_events_hint'))}</p>${this.owned()?this.button('life-event','life_add_event','','btn primary'):''}</div>`}</div><aside class="life-future">${this.buildPanel(profile)}<section class="life-about-card"><h2>${esc(t('life_about'))}</h2><p class="preserve-lines">${esc(profile.description||t('life_no_content'))}</p></section></aside></div>`;
  }
  ratingChips(event) {
    return (event.ratings||[]).map(rating=>{const leaf=rating.path.at(-1);return `<span class="life-rating" style="--aspect-color:${esc(leaf.color||'#8e78b8')}" title="${esc(rating.path.map(node=>this.label(node)).join(' › '))}"><span>${esc(this.label(leaf))}</span><strong>${rating.value>0?'+':''}${esc(rating.value)}</strong><small>${esc(LifeData.scaleLabel(LifeData.scaleKey(event)))}</small></span>`;}).join('');
  }
  eventCard(event,profile=this.current(),compact=false) {
    const resources=this.resources(profile).filter(r=>r.event_id===event.id),mine=this.owned(profile),comments=profile.comments.filter(c=>c.event_id===event.id);
    return `<article class="life-event ${this.state().selected===event.id?'is-selected':''}" id="life-event-${event.id}"><div class="life-event-date"><time datetime="${event.occurred_on}">${esc(LifeData.date(event))}</time><small>${esc(t('life_'+event.kind))}</small></div><div class="life-event-body"><header><h3>${esc(event.title)}</h3><span class="life-visibility">${icon(event.is_shared?'sharing':'lock')}${esc(t(event.is_shared?'life_shared':'life_private'))}</span>${mine?this.button('life-event','edit',`data-id="${event.id}"`,'text-btn'):''}</header>${event.description?`<p class="preserve-lines">${esc(event.description)}</p>`:''}<div class="life-ratings">${profile.profile_kind==='group'&&this.state().groupMember&&!['all','0'].includes(this.state().groupMember)?'':this.ratingChips(event)}</div>${this.participantCards(event,profile)}${resources.length?`<div class="life-event-contents">${resources.map(resource=>this.resourceCard(resource,true)).join('')}</div>`:''}<footer>${mine?this.button('life-add-content','life_add_content',`data-event="${event.id}"`,'text-btn'):''}<button class="text-btn" data-action="life-comment" data-id="${event.id}">${esc(t('life_comments'))} · ${comments.length}</button></footer>${compact?'':`<div class="life-event-comment-preview">${comments.slice(-2).map(comment=>`<p><strong>${esc(comment.author_name)}</strong> ${esc(comment.body)}</p>`).join('')}</div>`}</div></article>`;
  }
  resourceCard(resource,preview=false) {
    const kind=resource.kind||'notes',item=this.space.allItems().find(item=>item.id===resource.item_id);
    const note=preview&&kind==='notes'&&item?.content;
    return `<article class="life-resource ${note?'has-note':''}"><button class="life-resource-open" data-action="life-preview" data-id="${resource.id}" ${!resource.item_id?'disabled':''}>${note?`<span class="life-note-mini"><img src="assets/planner/notepaper.png" alt=""><span>${esc((note.text||'').slice(0,170))}</span></span>`:`<span class="life-resource-icon">${this.space.kindIcon(kind)}</span>`}<span><strong>${esc(resource.name)}</strong><small>${esc(!resource.item_id?t('life_missing'):this.space.kindLabel(kind))}${resource.goal_status?` · ${esc(t(resource.goal_status==='completed'?'goals_achieved':'goals_active'))}`:''}</small><span class="life-open-label">${esc(t('life_open'))}</span></span></button>${this.owned()?`<button class="icon-btn" data-action="life-resource-options" data-id="${resource.id}" aria-label="${esc(t('life_resource_settings')+': '+resource.name)}">⋯</button>`:''}</article>`;
  }
  buildPanel(profile) {
    const resources=this.resources(profile).filter(r=>!r.event_id||r.kind==='goal'||r.kind==='habits');
    return `<section class="life-build-card"><h2>${esc(t('life_build'))}</h2>${resources.length?resources.map(resource=>this.resourceCard(resource)).join(''):`<p>${esc(t('life_content_empty'))}</p>`}${this.owned(profile)?this.button('life-add-content','life_add_content','','btn secondary full'):''}</section>`;
  }
  contentSection(profile,notes=false) {
    const resources=this.resources(profile).filter(r=>!notes||r.kind==='notes');
    return `<section class="life-content-section"><div class="life-section-heading"><h2>${esc(t(notes?'life_notes':'life_build'))}</h2>${this.owned()?this.button('life-add-content','life_add_content',notes?'data-kind="notes"':'','btn primary'):''}</div><div class="life-resource-grid">${resources.map(resource=>this.resourceCard(resource,notes)).join('')||`<p>${esc(t('life_content_empty'))}</p>`}</div></section>`;
  }
  panoramaCard(event,profile) {
    const selected=this.state(profile.item_id).selected===event.id;
    const actions=this.owned(profile)?`<div class="life-pan-card-actions">
      <button type="button" class="icon-btn" data-action="life-event" data-id="${event.id}" title="${esc(t('edit'))}" aria-label="${esc(t('life_edit_event')+': '+event.title)}">${icon('edit')}</button>
      <button type="button" class="icon-btn" data-action="life-add-content" data-event="${event.id}" title="${esc(t('life_add_content'))}" aria-label="${esc(t('life_add_content')+': '+event.title)}">${icon('plus')}</button>
    </div>`:'';
    return `<div class="life-pan-slot"><time datetime="${event.occurred_on}">${esc(LifeData.date(event))}</time><span class="life-pan-node"></span>
      <article class="life-pan-card ${selected?'is-selected':''}" id="life-event-${event.id}">
        <button type="button" class="life-pan-card-select" data-action="life-point" data-id="${event.id}" aria-pressed="${selected}"><strong>${esc(event.title)}</strong><small>${esc(t('life_'+event.kind))}</small></button>
        <footer><span class="life-visibility" title="${esc(t(event.is_shared?'life_shared':'life_private'))}" aria-label="${esc(t(event.is_shared?'life_shared':'life_private'))}">${icon(event.is_shared?'sharing':'lock')}</span>${actions}</footer>
      </article>
    </div>`;
  }
  panorama(profile,allEvents) {
    const state=this.state(),scales=LifeData.scales(profile);if(!scales.includes(state.scale))state.scale=LifeData.scaleKey(profile);
    const events=allEvents.filter(event=>LifeData.scaleKey(event)===state.scale).sort((a,b)=>a.occurred_on.localeCompare(b.occurred_on)||a.id-b.id);
    const groupOverview=profile.profile_kind==='group'&&(!state.groupMember||state.groupMember==='all');
    let lines=groupOverview?LifeData.groupSeries(events,state.groupAspect||'emotion-happy'):LifeData.series(events,state.path);if(!groupOverview&&!lines.length&&state.path.length){state.path=[];lines=LifeData.series(events,[]);}
    const [min,max]=state.scale.split(':').map(Number),width=Math.max(640,events.length*200),height=270,left=60,right=30,top=18,bottom=height-32;
    const x=index=>left+((width-left-right)/Math.max(1,events.length))*(index+.5),y=value=>bottom-(value-min)/(max-min)*(bottom-top);
    const ticks=[...new Set([min,max,...Array.from({length:5},(_,i)=>Math.round((min+(max-min)*(i+1)/6)*10)/10),...(min<0&&max>0?[0]:[])])].sort((a,b)=>a-b);
    const pointButton=(line,event,index)=>`<g role="button" tabindex="0" data-action="life-point" data-id="${event.id}" data-node="${esc(line.id)}" data-child="${line.hasChildren}" aria-label="${esc(`${event.title}: ${this.label(line)} ${LifeData.number(line.values[event.id])}`)}"><circle cx="${x(index)}" cy="${y(line.values[event.id])}" r="12" fill="transparent"/><circle cx="${x(index)}" cy="${y(line.values[event.id])}" r="5" fill="${esc(line.color)}" stroke="var(--surface)" stroke-width="2"/><title>${esc(`${event.title} · ${this.label(line)}: ${LifeData.number(line.values[event.id])}`)}</title></g>`;
    const chart=events.length?`${!lines.length?`<p class="life-chart-empty" role="status">${esc(t('life_events_without_ratings'))}</p>`:''}<div class="life-pan-scroll"><div style="width:${width}px"><svg class="life-chart" viewBox="0 0 ${width} ${height}" role="group" aria-label="${esc(t('life_graph_title'))}">${ticks.map(value=>`<line x1="${left}" x2="${width-right}" y1="${y(value)}" y2="${y(value)}" class="${value===0?'life-zero':'life-gridline'}"/><text x="${left-12}" y="${y(value)+5}" text-anchor="end">${value}</text>`).join('')}${lines.map(line=>{
      let previous=false;const d=events.map((event,i)=>{if(line.values[event.id]===undefined){previous=false;return '';}const command=previous?'L':'M';previous=true;return `${command}${x(i)},${y(line.values[event.id])}`;}).join(' ');
      return `<g style="--aspect-color:${esc(line.color)}"><path d="${d}" class="life-curve-hit" data-action="life-drill" data-node="${esc(line.id)}" data-child="${line.hasChildren}"/><path d="${d}" class="life-curve"/>${events.map((event,i)=>line.values[event.id]===undefined?'':pointButton(line,event,i)).join('')}</g>`;
    }).join('')}</svg><div class="life-pan-events" style="padding-left:${left}px;padding-right:${right}px;grid-template-columns:repeat(${events.length},minmax(0,1fr))">${events.map(event=>this.panoramaCard(event,profile)).join('')}</div></div></div>`:`<div class="life-empty">${esc(t('life_graph_empty'))}</div>`;
    const snapshotNodes=new Map(profile.events.flatMap(event=>[...event.ratings,...(event.participants||[]).flatMap(member=>member.ratings)].flatMap(r=>r.path)).map(node=>[node.id,node]));
    const trail=groupOverview?'':`<nav class="life-graph-path">${this.button('life-drill','life_graph_all','data-root="true"','text-btn')}${state.path.map((id,index)=>`<span>›</span><button class="text-btn" data-action="life-drill" data-depth="${index+1}">${esc(this.label(snapshotNodes.get(id)))}</button>`).join('')}</nav>`;
    return `<div class="life-panorama"><div class="life-chart-area"><div class="life-chart-heading"><div><h3>${esc(t('life_graph_title'))}</h3><p>${esc(t(groupOverview?'life_group_chart_hint':'life_graph_hint'))}</p></div><label>${esc(t('life_scale'))}<select data-life-filter="scale">${scales.map(key=>`<option value="${key}" ${state.scale===key?'selected':''}>${esc(LifeData.scaleLabel(key))}</option>`).join('')}</select></label></div>${trail}<div class="life-legend">${lines.map(line=>`<button data-action="life-drill" data-node="${esc(line.id)}" data-child="${line.hasChildren}" style="--aspect-color:${esc(line.color)}"><span></span>${esc(this.label(line))}${line.hasChildren?' ›':''}</button>`).join('')}</div>${chart}<p class="life-chart-footnote">${esc(t('life_zero_hint'))}</p>${lines.length?`<details class="life-chart-table"><summary>${esc(t('life_graph_table'))}</summary><div class="life-table-scroll"><table><thead><tr><th>${esc(t('life_title'))}</th>${lines.map(line=>`<th>${esc(this.label(line))}</th>`).join('')}</tr></thead><tbody>${events.map(event=>`<tr><th>${esc(event.title)}</th>${lines.map(line=>`<td>${line.values[event.id]===undefined?'—':LifeData.number(line.values[event.id])}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`:''}</div><aside class="life-explore"><h2>${esc(t(groupOverview?'life_group_view_member':'life_explore'))}</h2>${trail}${lines.map(line=>`<button class="life-explore-node" data-action="life-drill" data-node="${esc(line.id)}" data-child="${line.hasChildren}"><span style="color:${esc(line.color)}">${esc(this.label(line))}</span>${line.hasChildren?icon('chevron'):''}</button>`).join('')}${this.owned()?this.button('life-catalog','life_manage_catalog','','text-btn'):''}</aside></div>`;
  }
  folderOptions(selected=null,includeAuto=false) {
    return `${includeAuto?`<option value="">${esc(t('life_auto_folder'))}</option>`:''}${this.space.allItems().filter(item=>item.kind==='folder').map(folder=>`<option value="${folder.id}" ${folder.id===Number(selected)?'selected':''}>${esc(this.space.spaceName(folder.mindspace_id)+' / '+[...this.space.pathTo(folder.parent_id,folder.mindspace_id).map(f=>f.name),folder.name].join(' / '))}</option>`).join('')}`;
  }
  locationOptions(context={}) {
    return this.space.spaces().map(space=>`<option value="${space.id}:0" ${context.spaceId===space.id&&!context.parent?'selected':''}>${esc(space.name)}</option>${this.space.folders(null,space.id).map(folder=>`<option value="${space.id}:${folder.id}" ${context.parent===folder.id?'selected':''}>${esc(space.name+' / '+this.space.pathTo(folder.id,space.id).map(f=>f.name).join(' / '))}</option>`).join('')}`).join('');
  }
  async form(title,html,submit,wide=true) {
    openModal(title,`<form id="life-form">${html}<div class="form-error" role="alert"></div><div class="form-footer"><button type="button" class="btn ghost" data-action="close-modal">${esc(t('cancel'))}</button><button type="submit" class="btn primary">${esc(t('save'))}</button></div></form>`,wide);
    const form=document.getElementById('life-form');
    const submitForm=async submitter=>{
      if(form.dataset.busy==='true')return;
      form.dataset.busy='true';
      const buttons=[...form.querySelectorAll('[type=submit],[data-life-submit]')];
      buttons.forEach(button=>button.disabled=true);
      form.querySelector('.form-error').textContent='';
      try { await submit(new FormData(form),form,submitter); }
      catch(error) { form.querySelector('.form-error').textContent=error.message; }
      finally { form.dataset.busy='false';buttons.forEach(button=>button.disabled=false); }
    };
    form.addEventListener('submit',event=>{event.preventDefault();void submitForm(event.submitter);});
    form.addEventListener('click',event=>{
      const button=event.target.closest('[data-life-submit]');
      if(button&&form.reportValidity())void submitForm(button);
    });
    return form;
  }
  async newProfile(context={}) {
    if(S.sharedWorkspace){await navigate('life');if(S.sharedWorkspace)return;}
    if(!this.data.available)throw new Error(t('life_setup'));
    if(!await this.space.flush())return;this.space.closeMenu();
    const types=this.types().filter(type=>!type.archived),key=crypto.randomUUID(),spaceKey=crypto.randomUUID();
    let memberEditor;
    const form=await this.form('life_new',`<fieldset class="life-type-chooser"><legend>${esc(t('life_profile_mode'))}</legend>${['individual','group'].map(kind=>`<label><input type="radio" name="profile_kind" value="${kind}" ${(kind==='group')===!!context.group?'checked':''}><span>${esc(t('life_profile_'+kind))}</span></label>`).join('')}</fieldset>${field('name',context.group?'life_group_name':'life_profile_name','text','',{required:true,maxlength:120})}<fieldset class="life-type-chooser" data-life-individual-category><legend>${esc(t('life_question'))}</legend>${types.map((type,index)=>`<label><input type="radio" name="category_key" value="${esc(type.id)}" ${index===0?'checked':''}><span>${esc(this.label(type))}</span></label>`).join('')}<label><input type="radio" name="category_key" value="new"><span>+ ${esc(t('life_new_type'))}</span></label></fieldset><div data-life-custom-type hidden>${field('type_name','life_type_name','text','',{maxlength:80})}</div><section data-life-group-members hidden><h3>${esc(t('life_group_members'))}</h3><div data-life-members-editor></div></section>${textarea('description','life_description')}<label class="field"><span>${esc(t('life_location'))}</span><select name="location">${this.locationOptions(context)||`<option value="0:0">My Life</option>`}</select></label><label class="field"><span>${esc(t('life_folder'))}</span><select name="content_folder_id">${this.folderOptions(null,true)}</select></label><div class="form-grid">${field('scale_min','life_scale_min','number',0,{required:true,min:-1000000,max:1000000,step:1})}${field('scale_max','life_scale_max','number',10,{required:true,min:-1000000,max:1000000,step:1})}</div>`,async values=>{
      const group=values.get('profile_kind')==='group';
      const members=group?memberEditor.read():[];
      if(group&&!members.length)throw new Error(t('life_group_members_required'));
      let category=group?'personal':values.get('category_key');
      if(category==='new'){const catalog=await api('saveLifeCatalog',{entity:'types',version:this.data.catalog.version,entry:{id:crypto.randomUUID(),name:values.get('type_name'),archived:false}});this.data.catalog=catalog;category=catalog.types.at(-1).id;}
      let [spaceId,parent]=values.get('location').split(':').map(Number);
      if(!spaceId){const space=await api('createMindSpace',{name:'My Life',client_key:spaceKey});spaceId=space.id;}
      const item=await api('createMindSpaceItem',{kind:'life',profile_kind:group?'group':'individual',members,name:values.get('name'),category_key:category,description:values.get('description'),mindspace_id:spaceId,parent_id:parent||null,content_folder_id:Number(values.get('content_folder_id'))||null,scale_min:Number(values.get('scale_min')),scale_max:Number(values.get('scale_max')),client_key:key});
      S.data=await api('data');closeModal();await this.open(item.id);
    });
    memberEditor=new LifeGroupMembers(this,form.querySelector('[data-life-members-editor]'));
    const sync=()=>{
      const group=form.elements.profile_kind.value==='group',custom=!group&&form.elements.category_key.value==='new';
      const categories=form.querySelector('[data-life-individual-category]'),members=form.querySelector('[data-life-group-members]');
      categories.hidden=group;categories.querySelectorAll('input').forEach(input=>input.disabled=group);
      members.hidden=!group;
      if(group)memberEditor.draw();else members.querySelectorAll('input,select,button').forEach(input=>input.disabled=true);
      form.querySelector('[data-life-custom-type]').hidden=!custom;form.elements.type_name.required=custom;
      form.elements.name.closest('label').querySelector('span').textContent=t(group?'life_group_name':'life_profile_name');
    };
    form.addEventListener('change',event=>{if(['category_key','profile_kind'].includes(event.target.name)){memberEditor.read();sync();}});sync();
  }
  async profileSettings(id) {
    if(!id)return;const profile=await this.fetchProfile(id,true);if(profile.permission!=='owner')return;
    const group=profile.profile_kind==='group';let memberEditor;
    const form=await this.form('life_profile_settings',`<h3>${esc(profile.name)}</h3>${group?`<h4>${esc(t('life_group_members'))}</h4><div data-life-members-editor></div>`:selectField('category_key','life_type',profile.catalog.types.filter(type=>!type.archived||type.id===profile.category_key).map(type=>[type.id,this.label(type)]),profile.category_key)}${textarea('description','life_description',profile.description)}<div class="form-grid">${field('scale_min','life_scale_min','number',profile.scale_min,{required:true,min:-1000000,max:1000000,step:1})}${field('scale_max','life_scale_max','number',profile.scale_max,{required:true,min:-1000000,max:1000000,step:1})}</div><p class="field-help">${esc(t('life_scale_hint'))}</p><label class="field"><span>${esc(t('life_folder'))}</span><select name="content_folder_id" required><option value="">${esc(t('life_select_profile'))}</option>${this.folderOptions(profile.content_folder_id)}</select></label><p class="field-help">${esc(t('life_folder_hint'))}</p><label class="life-checkbox"><input type="checkbox" name="archived" ${profile.archived?'checked':''}>${esc(t('life_archived'))}</label>`,async values=>{
      const result=await api('saveLifeProfile',{id,version:profile.version,category_key:group?profile.category_key:values.get('category_key'),...(group?{members:memberEditor.read()}:{}),description:values.get('description'),content_folder_id:Number(values.get('content_folder_id')),scale_min:Number(values.get('scale_min')),scale_max:Number(values.get('scale_max')),archived:values.has('archived')});
      if(group)S.data=await api('data');this.apply(result);closeModal();render();
    });
    if(group)memberEditor=new LifeGroupMembers(this,form.querySelector('[data-life-members-editor]'),profile.members);
  }
  groupMembersPanel(profile) {
    if(profile.profile_kind!=='group')return '';
    const members=this.owned(profile)?profile.members||[]:[...new Map(profile.events.filter(event=>!this.recipientPreview||event.is_shared).flatMap(event=>event.participants||[]).map(member=>[member.member_id,{...member,item_id:member.member_id}])).values()];
    return `<section class="life-group-members-panel"><div><strong>${esc(t('life_group_members'))}</strong><p class="field-help">${esc(t('life_group_story_hint'))}</p></div><div class="life-group-members-list">${members.map(member=>this.owned(profile)?`<button type="button" class="life-group-member-chip" data-action="life-open" data-id="${member.item_id}"><strong>${esc(member.name)}</strong><small>${esc(this.categoryName(member.category_key,profile.catalog))}</small></button>`:`<span class="life-group-member-chip"><strong>${esc(member.name)}</strong><small>${esc(this.categoryName(member.category_key,profile.catalog))}</small></span>`).join('')}</div></section>`;
  }
  async eventForm(id=0) {
    const profile=this.current();if(!this.owned(profile))return;
    const event=profile.events.find(entry=>entry.id===id),key=crypto.randomUUID();
    const draft={...(event||{}),ratings:structuredClone(event?.ratings||[])};
    const groupDraft=profile.profile_kind==='group'?new LifeGroupDraft(profile,event||{}):null;let subject=0;
    const min=event?.scale_min??profile.scale_min,max=event?.scale_max??profile.scale_max;
    const resources=this.resources(profile).filter(resource=>resource.event_id===id&&id);
    const attachments=`<section class="life-event-attachments"><div><h3>${esc(t('life_event_contents'))}</h3><p>${esc(t('life_event_content_hint'))}</p></div><button type="button" class="btn secondary" data-life-submit data-life-event-content>${icon('plus')}${esc(t('life_add_content'))}</button>${resources.length?`<ul>${resources.map(resource=>`<li>${this.space.kindIcon(resource.kind)}<span>${esc(resource.name)}<small>${esc(this.space.kindLabel(resource.kind))}</small></span></li>`).join('')}</ul>`:''}<p class="field-help">${esc(t('life_save_before_content'))}</p></section>`;
    const form=await this.form(event?'life_edit_event':'life_add_event',`<div class="life-event-fields">${field('title','life_title','text',event?.title||t('life_experience'),{required:true,maxlength:190})}<div class="form-grid">${field('occurred_on','life_date','date',event?.occurred_on||today(),{required:true})}${selectField('date_precision','life_precision',[['day',t('life_day')],['month',t('life_month')],['year',t('life_year')]],event?.date_precision||'day')}${selectField('kind','life_event_kind',['experience','reflection','achievement','plan'].map(kind=>[kind,t('life_'+kind)]),event?.kind||'experience')}</div>${textarea('description','life_what_happened',event?.description||'')}${groupDraft?`<section class="life-group-observations"><h3>${esc(t('life_group_observations'))}</h3><p class="field-help">${esc(t('life_group_observation_hint'))}</p><div data-life-group-summary></div><label class="field"><span>${esc(t('life_group_record_for'))}</span><select data-group-subject><option value="0">${esc(t('life_group_general'))}</option>${[...groupDraft.members.values()].map(member=>`<option value="${member.member_id}">${esc(member.name+' · '+this.categoryName(member.category_key,profile.catalog))}</option>`).join('')}</select></label><label class="field" data-group-note-field hidden><span>${esc(t('life_group_member_notes'))}</span><textarea data-group-note rows="3" maxlength="10000"></textarea></label></section>`:''}<section class="life-rating-form"><h3>${esc(t('life_feelings'))}</h3><p>${esc(t('life_rating_hint'))} <strong>${min} … ${max}</strong></p><div data-life-ratings></div><div data-life-aspect-picker></div><p class="life-save-status" role="status"></p></section><label class="life-checkbox"><input type="checkbox" name="is_shared" ${event?.is_shared?'checked':''}>${esc(t('life_share_event'))}</label><p class="field-help">${esc(t('life_shared_hint'))}</p>${attachments}${event?this.button('life-event-delete','life_event_delete',`data-id="${event.id}"`,'text-btn danger'):''}</div>`,async(values,form,submitter)=>{
      commitPendingRating();
      await save(values,form);
      closeModal();
      if(submitter?.hasAttribute('data-life-event-content'))await this.addContent(draft.id);
    });
    form.closest('dialog').classList.add('life-event-modal');
    const save=async(values,host)=>{
      storeGroup();
      const observations=groupDraft?groupDraft.payload(kind):{ratings:draft.ratings.map(r=>({aspect_id:r.aspect_id,value:r.value}))};
      const result=await api('saveLifeEvent',{profile_id:profile.item_id,...Object.fromEntries(values),id:draft.id||0,version:draft.version||0,client_key:key,...observations,is_shared:values.has('is_shared')});
      this.apply(result);
      const saved=result.events.find(entry=>entry.id===result.saved_event_id);
      if(saved){
        draft.id=saved.id;draft.version=saved.version;
        Object.assign(this.state(profile.item_id),{selected:saved.id,scale:LifeData.scaleKey(saved),path:[]});
      }
      host.querySelector('.life-save-status').textContent=t('ms_saved');
      this.paint();
    };
    let path=[],kind=event?.kind||'experience',zoomed=false;
    const ratingsByKind=new Map([[kind,draft.ratings]]);
    let nodes=[];
    const refreshNodes=()=>{nodes=LifeData.aspectsForKind(profile.catalog.aspects,kind).filter(node=>LifeData.active(profile.catalog.aspects,node));};
    refreshNodes();
    const ratingsHost=form.querySelector('[data-life-ratings]'),picker=form.querySelector('[data-life-aspect-picker]');
    const groupHost=form.querySelector('[data-life-group-summary]'),groupNote=form.querySelector('[data-group-note]'),groupSelect=form.querySelector('[data-group-subject]');
    const storeGroup=()=>{if(groupDraft){groupDraft.set(kind,subject,draft.ratings);if(subject)groupDraft.notes.set(subject,groupNote.value);}};
    const drawGroup=()=>{
      if(!groupDraft)return;storeGroup();
      groupHost.innerHTML=groupDraft.participants(kind).map(member=>`<article class="life-group-observation"><header><strong>${esc(member.name)}</strong><button type="button" class="text-btn" data-group-edit="${member.member_id}">${esc(t('edit'))}</button><button type="button" class="icon-btn" data-group-observation-remove="${member.member_id}" aria-label="${esc(t('life_group_remove_observation'))}">${icon('close')}</button></header>${member.description?`<p class="preserve-lines">${esc(member.description)}</p>`:''}<div class="life-ratings">${this.ratingChips({scale_min:min,scale_max:max,ratings:member.ratings})}</div></article>`).join('');
    };
    const drawRatings=()=>{ratingsHost.innerHTML=draft.ratings.map((rating,index)=>`<div class="life-chosen-rating"><span>${esc(rating.path.map(node=>this.label(node)).join(' › '))}</span><strong>${rating.value}</strong><button type="button" data-remove-rating="${index}" aria-label="${esc(t('life_remove_rating'))}">${icon('close')}</button></div>`).join('');drawGroup();};
    const options=children=>`<div class="life-aspect-options">${children.map(node=>`<button type="button" data-picker-node="${esc(node.id)}" style="--aspect-color:${esc(node.color||'#8e78b8')}">${esc(this.label(node))}</button>`).join('')}</div>`;
    const drawPicker=()=>{
      const parent=path.at(-1)?.id||null,children=nodes.filter(node=>node.parent_id===parent);
      const listOpen=picker.querySelector('[data-wheel-choices]')?.open;
      const selection=path.map(node=>`<button type="button" data-picker-node="${esc(node.id)}">${esc(this.label(node))}</button>`).join('<span aria-hidden="true">›</span>');
      const wheel=kind==='experience'&&nodes.length;
      picker.innerHTML=`<div class="life-picker-heading"><strong>${esc(t('life_choose_aspect'))}</strong><button type="button" class="text-btn" data-picker-manage>${esc(t('life_edit_graph'))}</button></div>
        ${nodes.length?`<p class="field-help">${esc(t(wheel?'life_wheel_hint':'life_graph_select_hint'))}</p><nav class="life-picker-trail" aria-label="${esc(t('life_selection'))}">${path.length?`<button type="button" data-picker-back>${esc(t('back'))}</button>${selection}<button type="button" data-picker-reset>${esc(t('life_clear_selection'))}</button>`:`<span>${esc(t(wheel?'life_wheel_start':'life_graph_start'))}</span>`}</nav>`:''}
        ${wheel?`<div class="life-wheel-toolbar"><button type="button" class="text-btn" data-picker-zoom aria-pressed="${zoomed}">${esc(t(zoomed?'life_wheel_fit':'life_wheel_zoom'))}</button></div><div class="life-wheel-scroll${zoomed?' is-zoomed':''}">${LifeEmotionWheel.render(nodes,path)}</div>${children.length&&path.length<3?`<details data-wheel-choices ${listOpen?'open':''}><summary>${esc(t('life_wheel_list'))}</summary>${options(children)}</details>`:''}`:''}
        ${!nodes.length?`<div class="life-graph-empty"><p>${esc(t('life_graph_unconfigured',{kind:t('life_'+kind)}))}</p><button type="button" class="btn secondary" data-picker-manage>${icon('plus')}${esc(t('life_new_aspect'))}</button></div>`:children.length?(!wheel||path.length>=3?options(children):''):parent?`<div class="life-value-picker"><label>${esc(t('life_intensity'))}<input type="number" data-picker-number min="${min}" max="${max}" step="1" required value="${Math.min(max,Math.max(min,0))}"></label><input type="range" data-picker-range min="${min}" max="${max}" step="1" value="${Math.min(max,Math.max(min,0))}" aria-label="${esc(t('life_intensity'))}"><button type="button" class="btn secondary" data-picker-add>${esc(t('life_select_rating'))}</button></div><p class="field-help">${esc(t('life_pending_rating_hint'))}</p>`:''}`;
    };
    const selectNode=(id,keyboard=false)=>{
      if(form.dataset.busy==='true'||!LifeEmotionWheel.enabled(nodes,path,id)||path.at(-1)?.id===id)return;
      path=LifeData.path(nodes,id);drawPicker();
      form.querySelector('.life-save-status').textContent=t('ms_unsaved');
      if(keyboard)[...picker.querySelectorAll('[data-picker-node]')].find(button=>button.dataset.pickerNode===id)?.focus({preventScroll:true});
    };
    // Both Save and Add content include the selected leaf, even without Add this rating.
    const commitPendingRating=()=>{
      if(!path.length)return;
      const input=picker.querySelector('[data-picker-number]');
      if(!input)throw new Error(t('life_finish_rating'));
      if(!input.reportValidity())throw new Error(t('life_rating_invalid',{min,max}));
      const leaf=path.at(-1),rating={aspect_id:leaf.id,value:Number(input.value),path:structuredClone(path)};
      const index=draft.ratings.findIndex(entry=>entry.aspect_id===leaf.id);
      if(index>=0)draft.ratings[index]=rating;else draft.ratings.push(rating);
      path=[];drawRatings();drawPicker();
    };
    picker.addEventListener('input',event=>{if(event.target.matches('[data-picker-range]'))picker.querySelector('[data-picker-number]').value=event.target.value;if(event.target.matches('[data-picker-number]')&&event.target.validity.valid)picker.querySelector('[data-picker-range]').value=event.target.value;});
    picker.addEventListener('keydown',event=>{
      const sector=event.target.closest('.life-wheel-sector');
      if(sector&&['Enter',' '].includes(event.key)){event.preventDefault();selectNode(sector.dataset.pickerNode,true);}
    });
    const changeSubject=id=>{
      if(!groupDraft||form.dataset.busy==='true'||(id!==0&&!groupDraft.members.has(id)))return;
      try{if(path.length&&picker.querySelector('[data-picker-number]'))commitPendingRating();}
      catch(error){groupSelect.value=String(subject);form.querySelector('.form-error').textContent=error.message;return;}
      storeGroup();subject=id;path=[];draft.ratings=groupDraft.get(kind,subject);
      groupSelect.value=String(subject);groupNote.value=groupDraft.notes.get(subject)||'';
      form.querySelector('[data-group-note-field]').hidden=!subject;
      form.querySelector('.form-error').textContent='';drawRatings();drawPicker();
    };
    form.addEventListener('change',event=>{
      if(groupDraft&&event.target.matches('[data-group-subject]')){changeSubject(Number(event.target.value));return;}
      if(event.target.name!=='kind')return;
      if(path.length&&picker.querySelector('[data-picker-number]')?.validity.valid)commitPendingRating();
      storeGroup();ratingsByKind.set(kind,draft.ratings);
      kind=event.target.value;draft.ratings=groupDraft?groupDraft.get(kind,subject):ratingsByKind.get(kind)||[];path=[];
      refreshNodes();drawRatings();drawPicker();
      form.querySelector('.life-save-status').textContent=t('ms_unsaved');
    });
    form.addEventListener('click',async event=>{
      const groupButton=groupDraft&&event.target.closest('[data-group-edit],[data-group-observation-remove]');
      if(groupButton){
        if(form.dataset.busy==='true')return;
        if(groupButton.hasAttribute('data-group-edit'))changeSubject(Number(groupButton.dataset.groupEdit));
        else {
          const id=Number(groupButton.dataset.groupObservationRemove);groupDraft.set(kind,id,[]);groupDraft.notes.delete(id);
          if(subject===id){draft.ratings=[];groupNote.value='';path=[];drawPicker();}
          drawRatings();form.querySelector('.life-save-status').textContent=t('ms_unsaved');
        }
        return;
      }
      const button=event.target.closest('[data-picker-node],[data-picker-back],[data-picker-reset],[data-picker-zoom],[data-picker-manage],[data-picker-add],[data-remove-rating]');if(!button||form.dataset.busy==='true')return;
      if(button.hasAttribute('data-picker-manage')){
        return this.eventGraphEditor(kind,catalog=>{
          const leaf=path.at(-1)?.id,value=picker.querySelector('[data-picker-number]')?.value;
          profile.catalog=catalog;refreshNodes();
          path=path.filter(node=>nodes.some(entry=>entry.id===node.id));
          if(path.length)path=LifeData.path(nodes,path.at(-1).id);
          drawPicker();
          if(path.at(-1)?.id===leaf&&value!==undefined){
            const input=picker.querySelector('[data-picker-number]');
            if(input){input.value=value;picker.querySelector('[data-picker-range]').value=value;}
          }
        });
      }
      if(button.hasAttribute('data-picker-zoom')){
        zoomed=!zoomed;picker.querySelector('.life-wheel-scroll').classList.toggle('is-zoomed',zoomed);
        button.setAttribute('aria-pressed',String(zoomed));button.textContent=t(zoomed?'life_wheel_fit':'life_wheel_zoom');return;
      }
      if(button.hasAttribute('data-picker-node'))selectNode(button.dataset.pickerNode,event.detail===0);
      else if(button.hasAttribute('data-picker-back')||button.hasAttribute('data-picker-reset')){path=button.hasAttribute('data-picker-reset')?[]:path.slice(0,-1);drawPicker();}
      else {
        if(form.dataset.busy==='true')return;
        if(button.hasAttribute('data-remove-rating'))draft.ratings.splice(Number(button.dataset.removeRating),1);
        else {try{commitPendingRating();}catch(error){form.querySelector('.form-error').textContent=error.message;return;}}
        drawRatings();
        if(!form.reportValidity())return;
        form.dataset.busy='true';button.disabled=true;form.querySelector('.life-save-status').textContent=t('ms_saving');
        try{await save(new FormData(form),form);form.querySelector('.form-error').textContent='';}catch(error){form.querySelector('.form-error').textContent=error.message;form.querySelector('.life-save-status').textContent=t('ms_unsaved');}finally{form.dataset.busy='false';button.disabled=false;}
      }
    });
    form.addEventListener('input',event=>{form.querySelector('.life-save-status').textContent=t('ms_unsaved');if(groupDraft&&event.target.matches('[data-group-note]'))drawGroup();});
    drawRatings();drawPicker();
  }
  async addContent(eventId=0,initialKind='') {
    const profile=this.current();if(!this.owned(profile))return;
    const kinds=['goal','diagram','spreadsheet','kanban','habits','notes','files'],key=crypto.randomUUID();
    const form=await this.form('life_add_content',`<fieldset class="life-type-chooser">${kinds.map((kind,index)=>`<label><input type="radio" name="kind" value="${kind}" ${(initialKind?initialKind===kind:index===0)?'checked':''}><span>${this.space.kindIcon(kind)}${esc(this.space.kindLabel(kind))}</span></label>`).join('')}</fieldset><label class="field"><span>${esc(t('life_create_new'))} / ${esc(t('life_existing'))}</span><select name="source"><option value="new">${esc(t('life_create_new'))}</option><option value="existing">${esc(t('life_existing'))}</option></select></label><div data-life-content-new>${field('name','life_content_title','text','',{required:true,maxlength:120})}<label class="field" data-life-sheet-template hidden><span>${esc(t('ms_kind_spreadsheet'))}</span><select name="template">${MindSpaceSheet.templates.map(template=>`<option value="${template}">${esc(t('ms_template_'+template))}</option>`).join('')}</select></label></div><label class="field" data-life-content-existing hidden><span>${esc(t('life_existing'))}</span><select name="existing_id"></select></label><p class="field-help">${esc(t('life_folder'))}: ${esc(this.space.allItems().find(item=>item.id===profile.content_folder_id)?.name||t('life_choose_folder'))}</p>`,async values=>{
      const kind=values.get('kind'),existing=values.get('source')==='existing';
      const item=await api('createLifeResource',{profile_id:profile.item_id,event_id:eventId||null,client_key:key,kind,name:values.get('name')||this.space.kindLabel(kind),template:values.get('template'),...(existing?(kind==='goal'?{goal_id:Number(values.get('existing_id'))}:{item_id:Number(values.get('existing_id'))}):{})});
      this.apply(item.profile);S.data=await api('data');closeModal();await this.editResource(item.item,eventId,profile.item_id);
    });
    form.querySelector('[type=submit]').textContent=t('life_create_content');
    const sync=()=>{
      const kind=form.elements.kind.value,existing=form.elements.source.value==='existing';
      form.querySelector('[data-life-content-new]').hidden=existing;form.querySelector('[data-life-content-existing]').hidden=!existing;form.elements.name.required=!existing;
      form.querySelector('[data-life-sheet-template]').hidden=kind!=='spreadsheet';
      const choices=kind==='goal'?(S.data.goals?.items||[]):this.space.allItems().filter(item=>item.kind===kind);
      form.elements.existing_id.innerHTML=choices.map(item=>`<option value="${item.id}">${esc(item.name)}</option>`).join('');form.elements.existing_id.required=existing;
    };form.addEventListener('change',event=>{if(['kind','source'].includes(event.target.name))sync();});sync();
  }
  async editResource(item,eventId=0,profileId=this.currentId()) {
    if(!item)throw new Error(t('life_missing'));
    this.store(`profile:${profileId}`,this.state(profileId));
    if(!await this.space.flush())return;
    const url=new URL(location.href);for(const key of ['view','shared','life_id'])url.searchParams.delete(key);
    url.searchParams.set('life_return',profileId);if(eventId)url.searchParams.set('life_event',eventId);else url.searchParams.delete('life_event');
    history.replaceState(null,'',url.href);this.space.navigateTo(item,item.mindspace_id);
  }
  backlinks(itemId) {
    const links=this.data.resources.filter(link=>link.item_id===itemId);
    return links.length?`<nav class="life-return-links">${links.map(link=>`<button class="text-btn" data-action="life-return" data-id="${link.profile_id}" data-event="${link.event_id||0}">${icon('chevron','flip')}${esc(t('life_back',{name:link.profile_name+(link.event_title?' · '+link.event_title:'')}))}</button>`).join('')}</nav>`:'';
  }
  goalLinks(goalId) {
    return this.data.resources.filter(link=>link.goal_id===goalId).map(link=>`<button class="text-btn life-goal-return" data-action="life-return" data-id="${link.profile_id}" data-event="${link.event_id||0}">${icon('heart')}${esc(link.profile_name)}</button>`).join('');
  }
  goalEditor(item) {
    const goal=goalsReport().find(goal=>goal.id===item.content.goal_id);
    return `<div class="life-goal-editor">${goal?goalCard(goal):`<p>${esc(t('life_goal_missing'))}</p>`}${this.button('life-goals','life_goals_open')}</div>`;
  }
  async resourceOptions(id) {
    const resource=this.current().resources.find(r=>r.id===id);if(!resource||!this.owned())return;
    const form=await this.form('life_resource_settings',`<h3>${esc(resource.name)}</h3><label class="life-checkbox"><input type="checkbox" name="is_shared" ${resource.is_shared?'checked':''}>${esc(t('life_share_content'))}</label><p class="field-help">${esc(t('life_shared_hint'))}</p><button type="button" class="text-btn danger" data-life-detach>${esc(t('life_detach'))}</button>`,async values=>{this.apply(await api('updateLifeResource',{id,is_shared:values.has('is_shared')}));closeModal();this.paint();});
    form.querySelector('[data-life-detach]').addEventListener('click',()=>confirmAction('life_detach_confirm',async()=>{this.apply(await api('updateLifeResource',{id,detach:true}));closeModal();this.paint();}));
  }
  settings() {
    if(!this.data.available)return '';
    const profiles=this.data.profiles.filter(p=>p.permission==='owner');
    return `<section class="card life-settings"><h2>${esc(t('life_settings'))}</h2><p>${esc(t('life_scale_hint'))}</p><div class="life-settings-controls"><label>${esc(t('life_select_profile'))}<select data-life-settings-profile><option value="">${esc(t('life_select_profile'))}</option>${profiles.map(profile=>`<option value="${profile.item_id}">${esc(profile.name)}</option>`).join('')}</select></label>${this.button('life-catalog','life_manage_catalog')}</div><p>${esc(t('life_catalog_hint'))}</p></section>`;
  }
  acceptCatalog(catalog) {
    this.data.catalog=catalog;
    for(const profile of this.cache.values())if(profile.permission==='owner')profile.catalog=catalog;
  }
  eventGraphEditor(kind,onChange) {
    suspendModal();
    openModal('life_edit_graph',`<div class="life-graph-manager"></div><div class="form-footer"><button type="button" class="btn primary" data-action="close-modal">${esc(t('life_done'))}</button></div>`,true);
    const host=document.querySelector('.life-graph-manager');
    const draw=()=>{
      const nodes=LifeData.aspectsForKind(this.data.catalog.aspects,kind);
      const tree=(parent,depth=0)=>nodes.filter(node=>node.parent_id===parent).map(node=>`<details class="life-catalog-node ${node.archived?'is-archived':''}"><summary><span>${esc(this.label(node))}${node.archived?' · '+esc(t('life_archived')):''}</span>${!node.archived?`<button type="button" class="text-btn" data-graph-edit="${esc(node.id)}">${esc(t('edit'))}</button>${depth<7?`<button type="button" class="text-btn" data-graph-add="${esc(node.id)}">${esc(t('life_new_child'))}</button>`:''}`:''}<button type="button" class="text-btn ${node.archived?'':'danger'}" data-graph-remove="${esc(node.id)}">${esc(t(node.archived?'life_restore':'life_graph_remove'))}</button></summary>${!node.archived?`<div>${tree(node.id,depth+1)}</div>`:''}</details>`).join('');
      host.innerHTML=`<h3>${esc(t('life_'+kind))}</h3><p class="field-help">${esc(t('life_graph_edit_hint'))}</p><button type="button" class="btn secondary" data-graph-add="">${icon('plus')}${esc(t('life_new_aspect'))}</button>${nodes.length?tree(null):`<p class="life-graph-empty">${esc(t('life_graph_unconfigured',{kind:t('life_'+kind)}))}</p>`}<p class="form-error" role="alert"></p>`;
    };
    const changed=catalog=>{this.acceptCatalog(catalog);onChange(catalog);draw();};
    host.addEventListener('click',async event=>{
      const button=event.target.closest('[data-graph-edit],[data-graph-add],[data-graph-remove]');if(!button)return;
      event.preventDefault();
      if(button.hasAttribute('data-graph-remove')){
        const node=this.data.catalog.aspects.find(node=>node.id===button.dataset.graphRemove);
        button.disabled=true;
        try{changed(await api('saveLifeCatalog',{entity:'aspects',version:this.data.catalog.version,entry:{...node,event_kind:kind,archived:!node.archived}}));}
        catch(error){host.querySelector('.form-error').textContent=error.message;button.disabled=false;}
      }else{
        suspendModal();
        await this.catalogEntry('aspects',button.dataset.graphEdit||null,button.dataset.graphAdd||null,{kind,onSave:catalog=>{closeModal();changed(catalog);}});
      }
    });
    draw();
  }
  catalogForm(kind='experience') {
    const catalog=this.data.catalog,nodes=LifeData.aspectsForKind(catalog.aspects,kind);
    const tree=(parent,depth=0)=>nodes.filter(node=>node.parent_id===parent).map(node=>`<details class="life-catalog-node ${node.archived?'is-archived':''}"><summary><span style="color:${esc(node.color)}">${esc(this.label(node))}</span>${node.archived?`<small>${esc(t('life_archived'))}</small>`:''}${this.button('life-aspect','edit',`data-node="${esc(node.id)}" data-kind="${kind}"`,'text-btn')}${depth<7?this.button('life-aspect','life_new_child',`data-parent="${esc(node.id)}" data-kind="${kind}"`,'text-btn'):''}</summary><div>${tree(node.id,depth+1)}</div></details>`).join('');
    openModal('life_manage_catalog',`<p>${esc(t('life_catalog_hint'))}</p>${selectField('graph_kind','life_event_kind',['experience','reflection','achievement','plan'].map(value=>[value,t('life_'+value)]),kind)}<div class="life-section-heading"><h3>${esc(t('life_feelings'))}</h3>${this.button('life-aspect','life_new_aspect',`data-kind="${kind}"`,'btn primary')}</div><div class="life-catalog-tree">${tree(null)}</div><div class="life-section-heading"><h3>${esc(t('life_types'))}</h3>${this.button('life-type','life_new_type')}</div>${catalog.types.map(type=>`<div class="life-catalog-type"><span>${esc(this.label(type))}${type.archived?' · '+esc(t('life_archived')):''}</span>${this.button('life-type','edit',`data-node="${esc(type.id)}"`,'text-btn')}</div>`).join('')}`,true);
    document.querySelector('[name="graph_kind"]').addEventListener('change',event=>this.catalogForm(event.target.value));
  }
  async catalogEntry(entity,id=null,parent=null,options={}) {
    const catalog=this.data.catalog,node=catalog[entity].find(node=>node.id===id),key=id||crypto.randomUUID();
    const kind=options.kind||node?.event_kind||catalog.aspects.find(n=>n.id===parent)?.event_kind||'experience';
    const excluded=entity==='aspects'&&id?LifeData.descendants(catalog.aspects,id):new Set();
    await this.form(entity==='aspects'?(node?'life_edit_aspect':'life_new_aspect'):(node?'life_edit_type':'life_new_type'),`${field('name',entity==='aspects'?'life_aspect_name':'life_type_name','text',node?this.label(node):'',{required:true,maxlength:80})}${entity==='aspects'?`<p class="field-help">${esc(t('life_event_kind'))}: ${esc(t('life_'+kind))}</p>${selectField('parent_id','life_parent',[['',t('life_root')],...LifeData.aspectsForKind(catalog.aspects,kind).filter(n=>!excluded.has(n.id)&&LifeData.active(catalog.aspects,n)).map(n=>[n.id,LifeData.path(catalog.aspects,n.id).map(n=>this.label(n)).join(' › ')])],node?.parent_id||parent||'')}${field('color','color','color',node?.color||catalog.aspects.find(n=>n.id===parent)?.color||'#8e78b8')}`:''}<label class="life-checkbox"><input type="checkbox" name="archived" ${node?.archived?'checked':''}>${esc(t(entity==='aspects'?'life_graph_remove':'life_archived'))}</label>`,async values=>{
      const updated=await api('saveLifeCatalog',{entity,version:catalog.version,entry:{id:key,name:node&&values.get('name')===this.label(node)?node.name:values.get('name'),parent_id:values.get('parent_id')||null,color:values.get('color')||'#8e78b8',event_kind:kind,archived:values.has('archived')}});
      this.acceptCatalog(updated);
      if(options.onSave)options.onSave(updated);else{this.catalogForm(kind);render();}
    });
  }
  async shareForm() {
    const profile=await this.fetchProfile(this.currentId(),true);if(!this.owned(profile))return;
    const form=await this.form('life_share',`<p>${esc(t('life_share_intro'))}</p>${this.button('life-recipient-preview','life_shared_preview')}${field('email','recipient_email','email','',{required:true,maxlength:190})}<div class="life-shares-list">${profile.shares.filter(s=>s.status!=='revoked').map(share=>`<div><span>${esc(share.recipient_email)} · ${esc(t(share.status))}</span><button type="button" class="text-btn" data-revoke-life-share="${share.id}">${esc(t('life_revoke'))}</button></div>`).join('')}</div>`,async values=>{this.apply(await api('shareLifeProfile',{profile_id:profile.item_id,email:values.get('email')}));closeModal();this.paint();});
    form.querySelector('[type=submit]').textContent=t('life_invite');
    form.querySelectorAll('[data-revoke-life-share]').forEach(button=>button.addEventListener('click',async()=>{button.disabled=true;try{this.apply(await api('shareLifeProfile',{profile_id:profile.item_id,id:Number(button.dataset.revokeLifeShare)}));await this.shareForm();}catch(error){toast(error.message,true);button.disabled=false;}}));
  }
  async comments(id) {
    const profile=this.current(),event=profile.events.find(e=>e.id===id);if(!event)return;
    const form=await this.form('life_comments',`<h3>${esc(event.title)}</h3><div class="life-comments">${profile.comments.filter(c=>c.event_id===id).map(comment=>`<article><header><strong>${esc(comment.author_name)}</strong><time>${esc(comment.created_at)}</time>${this.owned()||comment.user_id===S.user.id?this.button('life-comment-delete','life_delete_comment',`data-id="${comment.id}" data-event="${id}"`,'text-btn'):''}</header><p class="preserve-lines">${esc(comment.body)}</p></article>`).join('')}</div>${textarea('body','life_comment','',true)}`,async values=>{this.apply(await api('saveLifeComment',{event_id:id,body:values.get('body')}));this.paint();await this.comments(id);});
    form.querySelector('[type=submit]').textContent=t('life_comment_send');
  }
  async handleAction(action,el,id) {
    if(action==='life-home'){this.store('open',true);return navigate('life');}
    if(action==='life-toggle'){this.store('open',!this.stored('open',false));const list=document.getElementById('life-sidebar-list');if(list)list.hidden=!this.stored('open',false);el.setAttribute('aria-expanded',String(!list?.hidden));return;}
    if(action==='life-open'||action==='life-return')return this.open(id,Number(el.dataset.event)||0);
    if(action==='life-new')return this.newProfile();
    if(action==='life-new-group')return this.newProfile({group:true});
    if(action==='life-reload'){this.failures.delete(id);this.cache.delete(id);this.paint();return;}
    if(action==='life-profile-settings')return this.profileSettings(id||this.currentId());
    if(action==='life-mode'){this.state().mode=el.dataset.mode;this.paint();return;}
    if(action==='life-tab'){this.state().tab=el.dataset.tab;this.paint();return;}
    if(action==='life-event')return this.eventForm(id);
    if(action==='life-event-delete'){const event=this.current().events.find(event=>event.id===id);return confirmAction('life_event_delete_confirm',async()=>{this.apply(await api('deleteLifeEvent',{id,version:event.version}));closeModal();this.paint();});}
    if(action==='life-drill'||action==='life-point'){
      const state=this.state();if(id)state.selected=id;
      if(action==='life-drill'&&this.current()?.profile_kind==='group'&&el.dataset.node?.startsWith('member-')){
        state.groupMember=el.dataset.node.slice(7);state.path=[];this.paint();return;
      }
      if(el.dataset.root)state.path=[];else if(el.dataset.depth)state.path=state.path.slice(0,Number(el.dataset.depth));else if(el.dataset.child==='true')state.path=[...state.path,el.dataset.node];
      this.paint();return;
    }
    if(action==='life-add-content')return this.addContent(Number(el.dataset.event)||0,el.dataset.kind||'');
    if(action==='life-preview')return this.preview(id);
    if(action==='life-resource-options')return this.resourceOptions(id);
    if(action==='life-catalog')return this.catalogForm();
    if(action==='life-aspect')return this.catalogEntry('aspects',el.dataset.node,el.dataset.parent,{kind:el.dataset.kind});
    if(action==='life-type')return this.catalogEntry('types',el.dataset.node);
    if(action==='life-share')return this.shareForm();
    if(action==='life-recipient-preview'){closeModal();this.recipientPreview=!this.recipientPreview;this.paint();return;}
    if(action==='life-share-respond'){this.data.incoming=[];S.data.life=await api('respondLifeShare',{id,status:el.dataset.status});render();return;}
    if(action==='life-comment')return this.comments(id);
    if(action==='life-comment-delete'){this.apply(await api('deleteLifeComment',{id}));this.paint();return this.comments(Number(el.dataset.event));}
    if(action==='life-goals')return navigate('goals');
    if(action==='life-goal-edit')return goalForm(S.data.goals.items.find(goal=>goal.id===id));
  }
}
