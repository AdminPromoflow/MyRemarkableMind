'use strict';

class LifeAnalysisPage extends PageController {
  constructor() {
    super(['la-open','la-save','la-save-as','la-load','la-new','la-delete','la-all','la-clear','la-toggle-line','la-refresh','la-point','la-event','la-profiles']);
    this.reset();
    document.addEventListener('change',event=>{
      const input=event.target;
      if(input.matches?.('[data-la-field]'))this.lastInputAt=Date.now();
      if(input.matches?.('[data-la-profile]')) {
        const ids=new Set(this.config.profile_ids),id=Number(input.dataset.laProfile);
        if(input.checked)ids.add(id);else ids.delete(id);
        this.config.profile_ids=[...ids];this.changed();
      }
      if(input.matches?.('[data-la-field]')) { this.config[input.dataset.laField]=input.value;this.changed(); }
    });
    document.addEventListener('input',event=>{
      if(!event.target.matches?.('[data-la-search]'))return;
      this.lastInputAt=Date.now();
      this.search=event.target.value;
      clearTimeout(this.searchTimer);this.searchTimer=setTimeout(()=>this.paint(),150);
    });
    document.addEventListener('keydown',event=>{
      const point=event.target.closest?.('svg [data-action="la-point"]');
      if(point&&['Enter',' '].includes(event.key)) {event.preventDefault();this.point(Number(point.dataset.profile),Number(point.dataset.point));}
    });
    const sync=()=>{if(this.active()&&!document.hidden&&!document.getElementById('modal').open&&!this.isEditing()&&!this.loadingProfiles)void this.loadSelection(true);};
    setInterval(sync,15000);
    window.addEventListener('focus',sync);
    document.addEventListener('visibilitychange',sync);
  }
  defaults() { return {profile_ids:[],aspect_id:'emotion-happy',scale_mode:'relative',scale_key:'',date_from:'',date_to:'',granularity:'day'}; }
  reset() {
    this.epoch=(this.epoch||0)+1;this.localRevision=0;this.lastInputAt=0;this.config=this.defaults();this.views=null;this.profiles=new Map();
    this.viewId=0;this.version=0;this.name='';this.dirty=false;this.search='';this.hidden=new Set();
    this.loadingViews=false;this.loadingProfiles=false;this.requestedKey=null;this.unavailable=[];
    this.error='';this.viewsError='';this.updatedAt=null;this.returnProfileId=0;this.routeSeen='';
  }
  get life() { return pageControllers.life; }
  active() { return S.view==='life'&&new URL(location.href).searchParams.has('life_analysis'); }
  isEditing() { return this.active()&&Date.now()-this.lastInputAt<1500&&!!document.activeElement?.matches('[data-la-search],[data-la-field]'); }
  selectionKey() { return this.config.profile_ids.join(','); }
  async open(id=0,seed=0) {
    if(!await this.life.space.flush())return;
    if(S.sharedWorkspace)leaveSharedWorkspace();
    this.returnProfileId=0;
    if(seed&&!this.config.profile_ids.includes(seed)){this.config.profile_ids.push(seed);this.dirty=true;}
    S.view='life';this.life.space.home.reset();
    const url=new URL(location.href);
    for(const key of ['space','folder','item','diagram','topic','cell','card','column','habit','file','shared','life_id','life_return','life_event'])url.searchParams.delete(key);
    url.searchParams.set('view','life');url.searchParams.set('life_analysis',String(id||this.viewId||'new'));
    history.replaceState(null,'',url.href);document.body.classList.remove('menu-open');render();
  }
  mount() {
    if(!this.active())return;
    if(this.views===null&&!this.loadingViews) {void this.loadViews();return;}
    const route=new URL(location.href).searchParams.get('life_analysis');
    if(this.views&&this.routeSeen!==route) {
      const view=this.views.find(entry=>entry.id===Number(route));
      if(view){this.routeSeen=route;this.useView(view,false);}
      else if(Number(route)){if(!this.viewsError)this.viewsError=t('error_not_found');}
      else this.routeSeen=route;
    }
    if(!this.loadingProfiles&&this.requestedKey!==this.selectionKey())void this.loadSelection();
  }
  async loadViews() {
    const epoch=this.epoch,user=S.user?.id;this.loadingViews=true;
    try {const result=await api('lifeAnalysisViews');if(epoch!==this.epoch||user!==S.user?.id)return;this.views=result.views;this.viewsError='';}
    catch(error) {if(epoch===this.epoch){this.views=[];this.viewsError=error.message;}}
    finally {if(epoch===this.epoch){this.loadingViews=false;if(this.active())this.paint();}}
  }
  async loadSelection(force=false) {
    const key=this.selectionKey();
    if(this.loadingProfiles||(!force&&key===this.requestedKey))return;
    const epoch=this.epoch,user=S.user?.id,revision=this.localRevision;this.loadingProfiles=true;this.requestedKey=key;
    if(!force)this.profiles=new Map([...this.profiles].filter(([id])=>this.config.profile_ids.includes(id)));
    if(this.active())this.paint();
    try {
      const result=key?await api('lifeAnalysis',null,{ids:key}):{profiles:[],unavailable_ids:[]};
      if(epoch!==this.epoch||user!==S.user?.id||key!==this.selectionKey())return;
      if(revision!==this.localRevision){this.requestedKey=null;return;}
      this.profiles=new Map(result.profiles.map(profile=>[profile.item_id,profile]));
      this.unavailable=result.unavailable_ids;this.error='';this.updatedAt=new Date();
    } catch(error) {if(epoch===this.epoch&&key===this.selectionKey())this.error=error.message;}
    finally {if(epoch===this.epoch){this.loadingProfiles=false;if(this.active())this.paint();}}
  }
  accept(profile) {
    if(this.config.profile_ids.includes(profile.item_id)) {this.localRevision++;this.profiles.set(profile.item_id,profile);this.updatedAt=new Date();}
  }
  changed() {this.dirty=true;this.hidden.clear();this.paint();}
  paint() {
    if(!this.active())return;
    const main=document.getElementById('main'),top=main?.scrollTop||0;
    const focus=document.activeElement,search=focus?.matches('[data-la-search]'),cursor=search?focus.selectionStart:null,field=focus?.dataset.laField;
    const picker=document.querySelector('.life-analysis-profile-list'),pickerTop=picker?.scrollTop||0;
    render();document.getElementById('main').scrollTop=top;
    const next=document.querySelector('.life-analysis-profile-list');if(next)next.scrollTop=pickerTop;
    if(search){const input=document.querySelector('[data-la-search]');input?.focus({preventScroll:true});input?.setSelectionRange(cursor,cursor);}
    else if(field)document.querySelector(`[data-la-field="${field}"]`)?.focus({preventScroll:true});
  }
  useView(view,updateUrl=true) {
    this.viewId=view.id;this.version=view.version;this.name=view.name;this.config={...this.defaults(),...structuredClone(view.config)};
    this.dirty=false;this.hidden.clear();this.requestedKey=null;this.error='';
    if(updateUrl){const url=new URL(location.href);url.searchParams.set('life_analysis',view.id);history.replaceState(null,'',url.href);this.routeSeen=String(view.id);this.paint();}
  }
  fresh() {
    this.config=this.defaults();this.viewId=0;this.version=0;this.name='';this.dirty=false;this.hidden.clear();
    this.profiles.clear();this.unavailable=[];this.requestedKey=null;
    const url=new URL(location.href);url.searchParams.set('life_analysis','new');history.replaceState(null,'',url.href);this.routeSeen='new';this.paint();
  }
  async save(asNew=false) {
    if(!this.config.profile_ids.length)return;
    const config=structuredClone(this.config),id=asNew?0:this.viewId,version=asNew?0:this.version;
    await this.life.form(asNew?'la_save_as':'la_save',field('name','la_name','text',asNew?'':this.name,{required:true,maxlength:120}),async values=>{
      const result=await api('saveLifeAnalysisView',{id,version,name:values.get('name'),config});
      const index=this.views.findIndex(view=>view.id===result.view.id);
      if(index<0)this.views.push(result.view);else this.views[index]=result.view;
      closeModal();this.useView(result.view);
    },false);
  }
  async remove() {
    if(!this.viewId)return;
    const id=this.viewId,version=this.version;
    confirmAction('la_delete_confirm',async()=>{const result=await api('deleteLifeAnalysisView',{id,version});this.views=result.views;closeModal();this.fresh();});
  }
  selectedProfiles() { return this.config.profile_ids.map(id=>this.profiles.get(id)).filter(Boolean); }
  selectable() { return this.life.data.profiles.filter(profile=>profile.profile_kind!=='group'&&(!profile.archived||this.config.profile_ids.includes(profile.item_id))); }
  button(action,key,attrs='',style='btn secondary') {return this.life.button(action,key,attrs,style);}
  returnLink(id) {return this.returnProfileId===id?`<div class="life-return-links">${this.button('la-open','la_back',`data-id="${this.viewId}"`,'text-btn')}</div>`:'';}
  selector() {
    const profiles=this.selectable(),query=this.search.toLocaleLowerCase();
    const visible=profiles.filter(profile=>`${profile.name} ${this.life.categoryName(profile.category_key)}`.toLocaleLowerCase().includes(query));
    const groups=[...new Set(visible.map(profile=>profile.category_key))];
    return `<aside class="life-analysis-sidebar"><section class="life-analysis-selector"><h2>${esc(t('la_profiles'))}</h2><label class="field"><span class="sr-only">${esc(t('la_search'))}</span><input type="search" data-la-search placeholder="${esc(t('la_search'))}" value="${esc(this.search)}"></label><div class="life-analysis-actions">${this.button('la-all','la_all','','text-btn')}${this.button('la-clear','la_clear','','text-btn')}</div><div class="life-analysis-profile-list">${groups.map(group=>`<fieldset class="life-analysis-picker-group"><legend>${esc(this.life.categoryName(group))}</legend>${visible.filter(profile=>profile.category_key===group).map(profile=>`<label class="life-analysis-profile-option"><input type="checkbox" data-la-profile="${profile.item_id}" ${this.config.profile_ids.includes(profile.item_id)?'checked':''}><span><strong>${esc(profile.name)}</strong>${profile.permission==='viewer'?`<small>${esc(t('life_shared_by',{name:profile.owner_name}))}</small>`:''}</span></label>`).join('')}</fieldset>`).join('')||`<p>${esc(t('la_no_profiles'))}</p>`}</div><p class="field-help">${esc(t('la_selected',{count:this.config.profile_ids.length}))}</p></section><section class="life-analysis-saved"><h2>${esc(t('la_saved'))}</h2>${this.loadingViews?`<p role="status">${esc(t('la_loading'))}</p>`:''}${this.viewsError?`<p role="alert">${esc(this.viewsError)}</p>`:''}<div>${(this.views||[]).map(view=>`<button type="button" class="${view.id===this.viewId?'selected':''}" data-action="la-load" data-id="${view.id}">${esc(view.name)}<small>${esc(t('la_selected',{count:view.config.profile_ids.length}))}</small></button>`).join('')||`<p>${esc(t('la_empty_views'))}</p>`}</div></section></aside>`;
  }
  filters(profiles) {
    const aspects=LifeAnalysisData.aspects(profiles),byId=new Map(aspects.map(node=>[node.id,node]));
    const label=node=>{let depth=0,parent=node.parent_id,seen=new Set([node.id]);while(parent&&byId.has(parent)&&!seen.has(parent)){seen.add(parent);depth++;parent=byId.get(parent).parent_id;}return '— '.repeat(depth)+LifeData.label(node);};
    const scales=LifeAnalysisData.scales(profiles);
    if(!this.config.scale_key&&scales.length)this.config.scale_key=scales[0];
    if(this.config.scale_key&&!scales.includes(this.config.scale_key))scales.unshift(this.config.scale_key);
    const select=(key,options)=>`<label class="field"><span>${esc(t('la_'+key))}</span><select data-la-field="${key}">${options.map(([value,text])=>`<option value="${esc(value)}" ${this.config[key]===value?'selected':''}>${esc(text)}</option>`).join('')}</select></label>`;
    return `<div class="life-analysis-filters">${select('aspect_id',[[this.config.aspect_id,byId.has(this.config.aspect_id)?label(byId.get(this.config.aspect_id)):t('la_choose_aspect')],...aspects.filter(node=>node.id!==this.config.aspect_id).map(node=>[node.id,label(node)])])}<label class="field"><span>${esc(t('la_from'))}</span><input type="date" data-la-field="date_from" value="${esc(this.config.date_from)}"></label><label class="field"><span>${esc(t('la_to'))}</span><input type="date" data-la-field="date_to" value="${esc(this.config.date_to)}"></label>${select('granularity',['event','day','week','month'].map(key=>[key,t('la_'+key)]))}${select('scale_mode',[['relative',t('la_relative')],['original',t('la_original')]])}${this.config.scale_mode==='original'?select('scale_key',scales.map(key=>[key,LifeData.scaleLabel(key)])):''}</div><p class="field-help">${esc(t(this.config.scale_mode==='relative'?'la_relative_hint':'la_original_hint'))}</p>`;
  }
  color(id) {const index=Math.max(0,this.config.profile_ids.indexOf(id));return ['#8E78B8','#C27831','#278777','#BE5B7B','#477FB4','#89702D','#6F8A3A','#A063AD'][index]||`hsl(${(index*137.508)%360} 52% 40%)`;}
  chart(result) {
    const lines=result.series.filter(series=>!this.hidden.has(series.profileId));
    const legend=`<div class="life-analysis-legend">${result.series.map(series=>`<button type="button" data-action="la-toggle-line" data-id="${series.profileId}" aria-pressed="${!this.hidden.has(series.profileId)}" style="--series-color:${this.color(series.profileId)}"><span></span>${esc(series.name)}${!series.points.length?` <small>${esc(t('la_no_data'))}</small>`:''}</button>`).join('')}</div>`;
    if(!result.observations)return legend+`<div class="life-analysis-empty">${esc(t('la_no_data'))}</div>`;
    const width=940,height=330,left=65,right=25,top=25,bottom=280;
    const [min,max]=result.domain,[first,last]=result.dateDomain.map(date=>Date.parse(date+'T12:00:00Z'));
    const x=date=>left+(width-left-right)*(first===last ? .5 : (Date.parse(date+'T12:00:00Z')-first)/(last-first));
    const y=value=>bottom-(value-min)/(max-min)*(bottom-top);
    const dateLabel=date=>new Intl.DateTimeFormat(S.language==='es'?'es-CO':'en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}).format(new Date(date));
    const ticks=Array.from({length:5},(_,i)=>min+(max-min)*i/4);
    const dates=first===last?[first]:Array.from({length:3},(_,i)=>first+(last-first)*i/2);
    const chart=`<div class="life-analysis-chart-scroll"><svg class="life-analysis-chart" viewBox="0 0 ${width} ${height}" role="group" aria-label="${esc(t('la_chart'))}">${ticks.map(value=>`<line x1="${left}" x2="${width-right}" y1="${y(value)}" y2="${y(value)}" class="${value===0?'life-zero':'life-gridline'}"/><text x="${left-12}" y="${y(value)+5}" text-anchor="end">${LifeData.number(value)}${this.config.scale_mode==='relative'?'%':''}</text>`).join('')}${dates.map((date,i)=>`<text x="${first===last?(left+width-right)/2:left+(width-left-right)*(date-first)/(last-first)}" y="${bottom+28}" text-anchor="${dates.length===1?'middle':i===0?'start':i===dates.length-1?'end':'middle'}">${esc(dateLabel(date))}</text>`).join('')}${lines.map(series=>{const path=series.points.map((point,i)=>`${i?'L':'M'}${x(point.date)},${y(point.value)}`).join(' ');return `<g data-chart-label="${esc(series.name)}" style="--series-color:${this.color(series.profileId)}"><path d="${path}" class="life-analysis-line chart-hover-line" stroke="${this.color(series.profileId)}"/><path d="${path}" class="chart-hover-hit"/>${series.points.map((point,index)=>`<g role="button" tabindex="0" data-action="la-point" data-profile="${series.profileId}" data-point="${index}" aria-label="${esc(`${series.name}: ${LifeData.number(point.value)}${this.config.scale_mode==='relative'?'%':''}, ${point.date}`)}"><circle cx="${x(point.date)}" cy="${y(point.value)}" r="12" fill="transparent"/><circle cx="${x(point.date)}" cy="${y(point.value)}" r="5" fill="${this.color(series.profileId)}" stroke="var(--surface)" stroke-width="2"/><title>${esc(`${series.name} · ${point.date}: ${LifeData.number(point.value)}${this.config.scale_mode==='relative'?'%':''} (${point.count})`)}</title></g>`).join('')}</g>`;}).join('')}</svg></div>`;
    return legend+chart+`<p class="field-help">${esc(t('la_lines_hint'))} ${esc(t('la_date_hint'))}</p>`;
  }
  summary(result) {
    const relative=this.config.scale_mode==='relative',format=value=>value===undefined?'—':LifeData.number(value)+(relative?' %':'');
    return `<section class="life-analysis-summary"><h2>${esc(t('la_summary'))}</h2><p>${esc(t('la_observations'))}: <strong>${result.observations}</strong></p><div class="life-analysis-table-scroll"><table class="life-analysis-table"><thead><tr><th>${esc(t('la_profiles'))}</th><th>${esc(t('la_observations'))}</th><th>${esc(t('la_average'))}</th><th>${esc(t('la_latest'))}</th><th>${esc(t('la_change'))}</th></tr></thead><tbody>${result.series.map(series=>{const values=series.points.flatMap(point=>point.events.map(event=>relative?event.relativeValue:event.originalValue));const latest=series.points.at(-1)?.value,first=series.points[0]?.value;return `<tr><th><span style="color:${this.color(series.profileId)}">●</span> ${esc(series.name)}</th><td>${values.length}</td><td>${format(values.length?values.reduce((a,b)=>a+b,0)/values.length:undefined)}</td><td>${format(latest)}</td><td>${(series.points.length>1?LifeData.number(latest-first)+(relative?' p.p.':''):'—')}</td></tr>`;}).join('')}</tbody></table></div></section>`;
  }
  view() {
    const profiles=this.selectedProfiles(),filters=this.filters(profiles);
    const invalid=this.config.date_from&&this.config.date_to&&this.config.date_from>this.config.date_to;
    this.result=LifeAnalysisData.build(profiles,this.config);
    const actions=`${this.button('la-profiles','la_profiles','','btn ghost')}${this.button('la-new','la_new')}${this.button('la-save','la_save',this.config.profile_ids.length?'':'disabled','btn primary')}${this.viewId?this.button('la-save-as','la_save_as')+this.button('la-delete','la_delete','','text-btn danger'):''}`;
    return `<section class="life-analysis" data-life-analysis><div class="life-analysis-heading">${heading(esc(this.name||t('la_analyze')),esc(t('la_intro')),actions)}${this.dirty?`<small>${esc(t('la_unsaved'))}</small>`:''}</div><div class="life-analysis-layout">${this.selector()}<div class="life-analysis-main"><section class="life-analysis-chart-card"><div class="life-analysis-actions"><h2>${esc(t('la_chart'))}</h2><span class="life-analysis-status" role="status">${esc(this.loadingProfiles?t('la_loading'):t('la_live'))}${this.updatedAt?` · ${esc(this.updatedAt.toLocaleTimeString(S.language==='es'?'es-CO':'en-US',{hour:'2-digit',minute:'2-digit',second:'2-digit'}))}`:''}</span>${this.button('la-refresh','la_refresh','','icon-btn life-settings-button')}</div>${filters}${this.error?`<p class="life-analysis-notice" role="alert">${esc(this.error)}</p>`:''}${invalid?`<p role="alert">${esc(t('la_invalid_dates'))}</p>`:''}${this.unavailable.length?`<p class="life-analysis-notice">${esc(t('la_unavailable',{count:this.unavailable.length}))}</p>`:''}${this.result.excludedScaleCount?`<p class="field-help">${esc(t('la_excluded_scale',{count:this.result.excludedScaleCount}))}</p>`:''}${!this.config.profile_ids.length?`<div class="life-analysis-empty">${icon('progress')}<h3>${esc(t('la_no_selection'))}</h3></div>`:invalid?'':this.chart(this.result)}</section>${this.config.profile_ids.length&&!invalid?this.summary(this.result):''}</div></div></section>`;
  }
  point(profileId,index) {
    const series=this.result?.series.find(series=>series.profileId===profileId),point=series?.points[index];if(!point)return;
    openModal('la_point_title',`<section class="life-analysis-point-detail"><h3>${esc(series.name)} · ${esc(point.date)}</h3><p>${esc(t('la_average'))}: <strong>${LifeData.number(point.value)}${this.config.scale_mode==='relative'?' %':''}</strong></p>${point.events.map(event=>`<article><h4>${esc(event.title)}</h4><p>${esc(LifeData.date(event))}</p><p>${esc(t('la_source_value'))}: <strong>${LifeData.number(event.originalValue)}</strong> (${LifeData.scaleLabel(LifeData.scaleKey(event))}) · ${LifeData.number(event.relativeValue)} %</p>${this.button('la-event','la_open_event',`data-profile="${profileId}" data-event="${event.id}"`,'text-btn')}</article>`).join('')}</section>`,true);
  }
  async handleAction(action,el,id) {
    if(action==='la-open')return this.open(id,Number(el.dataset.seed)||0);
    if(action==='la-profiles')return navigate('life');
    if(action==='la-save'||action==='la-save-as')return this.save(action==='la-save-as');
    if(action==='la-delete')return this.remove();
    if(action==='la-load'){const view=this.views?.find(view=>view.id===id);if(view)this.useView(view);return;}
    if(action==='la-new')return this.fresh();
    if(action==='la-all'){this.config.profile_ids=this.selectable().slice(0,500).map(profile=>profile.item_id);this.changed();return;}
    if(action==='la-clear'){this.config.profile_ids=[];this.changed();return;}
    if(action==='la-toggle-line'){if(this.hidden.has(id))this.hidden.delete(id);else this.hidden.add(id);this.paint();return;}
    if(action==='la-refresh'){await this.loadViews();return this.loadSelection(true);}
    if(action==='la-point')return this.point(Number(el.dataset.profile),Number(el.dataset.point));
    if(action==='la-event'){this.returnProfileId=Number(el.dataset.profile);closeModal();return this.life.open(this.returnProfileId,Number(el.dataset.event));}
  }
}
