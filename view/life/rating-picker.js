'use strict';

// Each instance owns its branch, event type and ratings; the catalog is shared.
class LifeRatingPicker {
  static markup(min,max) {
    return `<section class="life-rating-form"><h3>${esc(t('life_feelings'))}</h3><p>${esc(t('life_rating_hint'))} <strong>${min} … ${max}</strong></p><div data-life-ratings></div><div data-life-aspect-picker></div></section>`;
  }
  constructor({page,profile,form,host,kind='experience',ratings=[],min,max,onChange=()=>{},onSave,onCatalogChanged}) {
    Object.assign(this,{page,profile,form,host,kind,min,max,onChange,onSave,onCatalogChanged});
    this.path=[];this.zoomed=false;this.ratingsByKind=new Map([[kind,structuredClone(ratings)]]);
    this.picker=host.querySelector('[data-life-aspect-picker]');this.ratingsHost=host.querySelector('[data-life-ratings]');
    this.refresh();
    this.picker.addEventListener('input',event=>{
      if(event.target.matches('[data-picker-range]'))this.picker.querySelector('[data-picker-number]').value=event.target.value;
      if(event.target.matches('[data-picker-number]')&&event.target.validity.valid)this.picker.querySelector('[data-picker-range]').value=event.target.value;
    });
    this.picker.addEventListener('keydown',event=>{
      const sector=event.target.closest('.life-wheel-sector');
      if(sector&&['Enter',' '].includes(event.key)){event.preventDefault();this.selectNode(sector.dataset.pickerNode,true);}
    });
    host.addEventListener('change',event=>{if(event.target.name==='kind'||event.target.matches('[data-observation-kind]'))this.setKind(event.target.value);});
    host.addEventListener('click',event=>this.click(event));
  }
  get ratings() { return this.ratingsByKind.get(this.kind)||[]; }
  set ratings(value) { this.ratingsByKind.set(this.kind,value); }
  get busy() { return this.form.dataset.busy==='true'; }
  refresh() {
    const leaf=this.path.at(-1)?.id,value=this.picker.querySelector('[data-picker-number]')?.value;
    this.nodes=LifeData.aspectsForKind(this.profile.catalog.aspects,this.kind).filter(node=>LifeData.active(this.profile.catalog.aspects,node));
    this.path=this.path.filter(node=>this.nodes.some(entry=>entry.id===node.id));
    if(this.path.length)this.path=LifeData.path(this.nodes,this.path.at(-1).id);
    this.drawRatings();this.drawPicker();
    if(this.path.at(-1)?.id===leaf&&value!==undefined){
      const input=this.picker.querySelector('[data-picker-number]');
      if(input){input.value=value;this.picker.querySelector('[data-picker-range]').value=value;}
    }
  }
  drawRatings() {
    this.ratingsHost.innerHTML=this.ratings.map((rating,index)=>`<div class="life-chosen-rating"><span>${esc(rating.path.map(node=>this.page.label(node)).join(' › '))}</span><strong>${rating.value}</strong><button type="button" data-remove-rating="${index}" aria-label="${esc(t('life_remove_rating'))}">${icon('close')}</button></div>`).join('');
  }
  drawPicker() {
    const {path,nodes,picker,kind,min,max,zoomed}=this;
    const parent=path.at(-1)?.id||null,children=nodes.filter(node=>node.parent_id===parent),listOpen=picker.querySelector('[data-wheel-choices]')?.open;
    const options=children=>`<div class="life-aspect-options">${children.map(node=>`<button type="button" data-picker-node="${esc(node.id)}" style="--aspect-color:${esc(node.color||'#8e78b8')}">${esc(this.page.label(node))}</button>`).join('')}</div>`;
    const selection=path.map(node=>`<button type="button" data-picker-node="${esc(node.id)}">${esc(this.page.label(node))}</button>`).join('<span aria-hidden="true">›</span>');
    const wheel=kind==='experience'&&nodes.length;
    picker.innerHTML=`<div class="life-picker-heading"><strong>${esc(t('life_choose_aspect'))}</strong><button type="button" class="text-btn" data-picker-manage>${esc(t('life_edit_graph'))}</button></div>
      ${nodes.length?`<p class="field-help">${esc(t(wheel?'life_wheel_hint':'life_graph_select_hint'))}</p><nav class="life-picker-trail" aria-label="${esc(t('life_selection'))}">${path.length?`<button type="button" data-picker-back>${esc(t('back'))}</button>${selection}<button type="button" data-picker-reset>${esc(t('life_clear_selection'))}</button>`:`<span>${esc(t(wheel?'life_wheel_start':'life_graph_start'))}</span>`}</nav>`:''}
      ${wheel?`<div class="life-wheel-toolbar"><button type="button" class="text-btn" data-picker-zoom aria-pressed="${zoomed}">${esc(t(zoomed?'life_wheel_fit':'life_wheel_zoom'))}</button></div><div class="life-wheel-scroll${zoomed?' is-zoomed':''}">${LifeEmotionWheel.render(nodes,path)}</div>${children.length&&path.length<3?`<details data-wheel-choices ${listOpen?'open':''}><summary>${esc(t('life_wheel_list'))}</summary>${options(children)}</details>`:''}`:''}
      ${!nodes.length?`<div class="life-graph-empty"><p>${esc(t('life_graph_unconfigured',{kind:t('life_'+kind)}))}</p><button type="button" class="btn secondary" data-picker-manage>${icon('plus')}${esc(t('life_new_aspect'))}</button></div>`:children.length?(!wheel||path.length>=3?options(children):''):parent?`<div class="life-value-picker"><label>${esc(t('life_intensity'))}<input type="number" data-picker-number min="${min}" max="${max}" step="1" required value="${Math.min(max,Math.max(min,0))}"></label><input type="range" data-picker-range min="${min}" max="${max}" step="1" value="${Math.min(max,Math.max(min,0))}" aria-label="${esc(t('life_intensity'))}"><button type="button" class="btn secondary" data-picker-add>${esc(t('life_select_rating'))}</button></div><p class="field-help">${esc(t('life_pending_rating_hint'))}</p>`:''}`;
  }
  selectNode(id,keyboard=false) {
    if(this.busy||!LifeEmotionWheel.enabled(this.nodes,this.path,id)||this.path.at(-1)?.id===id)return;
    this.path=LifeData.path(this.nodes,id);this.drawPicker();this.onChange();
    if(keyboard)[...this.picker.querySelectorAll('[data-picker-node]')].find(button=>button.dataset.pickerNode===id)?.focus({preventScroll:true});
  }
  commitPending() {
    if(!this.path.length)return;
    const input=this.picker.querySelector('[data-picker-number]');
    if(!input)throw new Error(t('life_finish_rating'));
    if(!input.reportValidity())throw new Error(t('life_rating_invalid',{min:this.min,max:this.max}));
    const leaf=this.path.at(-1),rating={aspect_id:leaf.id,value:Number(input.value),path:structuredClone(this.path)},ratings=this.ratings;
    const index=ratings.findIndex(entry=>entry.aspect_id===leaf.id);
    if(index>=0)ratings[index]=rating;else ratings.push(rating);
    this.ratings=ratings;this.path=[];this.drawRatings();this.drawPicker();
  }
  setKind(kind) {
    if(this.busy||kind===this.kind)return;
    if(this.path.length&&this.picker.querySelector('[data-picker-number]')?.validity.valid)this.commitPending();
    this.kind=kind;this.path=[];this.refresh();this.onChange();
  }
  async click(event) {
    const button=event.target.closest('[data-picker-node],[data-picker-back],[data-picker-reset],[data-picker-zoom],[data-picker-manage],[data-picker-add],[data-remove-rating]');
    if(!button||this.busy)return;
    if(button.hasAttribute('data-picker-manage'))return this.page.eventGraphEditor(this.kind,catalog=>{
      this.profile.catalog=catalog;
      if(this.onCatalogChanged)this.onCatalogChanged();else this.refresh();
    });
    if(button.hasAttribute('data-picker-zoom')){
      this.zoomed=!this.zoomed;this.picker.querySelector('.life-wheel-scroll').classList.toggle('is-zoomed',this.zoomed);
      button.setAttribute('aria-pressed',String(this.zoomed));button.textContent=t(this.zoomed?'life_wheel_fit':'life_wheel_zoom');return;
    }
    if(button.hasAttribute('data-picker-node'))this.selectNode(button.dataset.pickerNode,event.detail===0);
    else if(button.hasAttribute('data-picker-back')||button.hasAttribute('data-picker-reset')){this.path=button.hasAttribute('data-picker-reset')?[]:this.path.slice(0,-1);this.drawPicker();this.onChange();}
    else {
      if(button.hasAttribute('data-remove-rating'))this.ratings.splice(Number(button.dataset.removeRating),1);
      else {try{this.commitPending();}catch(error){this.form.querySelector('.form-error').textContent=error.message;return;}}
      this.drawRatings();this.onChange();
      if(!this.onSave||!this.form.reportValidity())return;
      this.form.dataset.busy='true';button.disabled=true;
      this.form.querySelector('.life-save-status').textContent=t('ms_saving');
      try{await this.onSave();this.form.querySelector('.form-error').textContent='';}
      catch(error){this.form.querySelector('.form-error').textContent=error.message;this.onChange();}
      finally{this.form.dataset.busy='false';button.disabled=false;}
    }
  }
}
