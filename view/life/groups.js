'use strict';

class LifeGroupMembers {
  constructor(page, host, members = []) {
    this.page=page;this.host=host;
    this.rows=members.map(member=>({profile_id:member.item_id}));
    if(!this.rows.length)this.rows.push(this.newRow());
    host.addEventListener('click',event=>{
      const button=event.target.closest('[data-group-member-add],[data-group-member-remove]');if(!button)return;
      this.read();
      if(button.hasAttribute('data-group-member-add'))this.rows.push(this.newRow());
      else this.rows.splice(Number(button.dataset.groupMemberRemove),1);
      this.draw();
    });
    host.addEventListener('change',event=>{if(event.target.matches('[data-member-source]')){this.read();this.draw();}});
    this.draw();
  }
  newRow() { return {client_key:crypto.randomUUID(),name:'',category_key:this.page.types().find(type=>!type.archived)?.id||'personal'}; }
  read() {
    this.rows=[...this.host.querySelectorAll('[data-group-member-row]')].map((row,index)=>{
      const source=row.querySelector('[data-member-source]').value;
      if(source==='existing')return {profile_id:Number(row.querySelector('[data-member-existing]').value)};
      return {client_key:this.rows[index].client_key||crypto.randomUUID(),name:row.querySelector('[data-member-name]').value,category_key:row.querySelector('[data-member-category]').value};
    });
    return this.rows;
  }
  draw() {
    const page=this.page,profiles=page.data.profiles.filter(profile=>profile.permission==='owner'&&profile.profile_kind!=='group'&&(!profile.archived||this.rows.some(row=>row.profile_id===profile.item_id)));
    this.host.innerHTML=`<p class="field-help">${esc(t('life_group_members_hint'))}</p>${this.rows.map((row,index)=>{
      const existing=Object.hasOwn(row,'profile_id');
      return `<div class="life-group-member-row" data-group-member-row><label class="field"><span>${esc(t('life_group_member'))} ${index+1}</span><select data-member-source><option value="new" ${existing?'':'selected'}>${esc(t('life_group_create_member'))}</option><option value="existing" ${existing?'selected':''}>${esc(t('life_group_existing_member'))}</option></select></label>
        <label class="field" ${existing?'':'hidden'}><span>${esc(t('life_select_profile'))}</span><select data-member-existing ${existing?'required':'disabled'}><option value="">${esc(t('life_select_profile'))}</option>${profiles.map(profile=>`<option value="${profile.item_id}" ${profile.item_id===row.profile_id?'selected':''}>${esc(profile.name+' · '+page.categoryName(profile.category_key))}</option>`).join('')}</select></label>
        <label class="field" ${existing?'hidden':''}><span>${esc(t('life_profile_name'))}</span><input data-member-name value="${esc(row.name||'')}" maxlength="120" ${existing?'disabled':'required'}></label>
        <label class="field" ${existing?'hidden':''}><span>${esc(t('life_type'))}</span><select data-member-category ${existing?'disabled':''}>${page.types().filter(type=>!type.archived).map(type=>`<option value="${esc(type.id)}" ${type.id===row.category_key?'selected':''}>${esc(page.label(type))}</option>`).join('')}</select></label>
        <button type="button" class="icon-btn" data-group-member-remove="${index}" aria-label="${esc(t('life_group_remove_member'))}">${icon('close')}</button></div>`;
    }).join('')}<button type="button" class="btn secondary" data-group-member-add>${icon('plus')}${esc(t('life_group_add_member'))}</button>`;
  }
}

// Independent observations for each member and event type, including pending edits.
class LifeGroupDraft {
  constructor(profile,event={}) {
    this.members=new Map((profile.members||[]).map(member=>[member.item_id,{member_id:member.item_id,...member}]));
    this.values=new Map();this.notes=new Map();
    const kind=event.kind||'experience';
    this.kinds=new Map([[0,kind],...[...this.members.keys()].map(id=>[id,kind])]);
    this.set(kind,0,structuredClone(event.ratings||[]));
    for(const member of event.participants||[]) {
      this.members.set(member.member_id,{...this.members.get(member.member_id),...member});
      this.kinds.set(member.member_id,member.kind||kind);
      this.set(member.kind||kind,member.member_id,structuredClone(member.ratings||[]));this.notes.set(member.member_id,member.description||'');
    }
  }
  key(kind,id) { return `${kind}:${id}`; }
  get(kind,id) { return this.values.get(this.key(kind,id))||[]; }
  set(kind,id,ratings) { this.values.set(this.key(kind,id),ratings); }
  participants() {
    return [...this.members.values()].map(member=>({...member,kind:this.kinds.get(member.member_id),description:this.notes.get(member.member_id)||'',ratings:this.get(this.kinds.get(member.member_id),member.member_id)})).filter(member=>member.description.trim()||member.ratings.length);
  }
  payload() {
    const compact=ratings=>ratings.map(({aspect_id,value})=>({aspect_id,value}));
    return {ratings:compact(this.get(this.kinds.get(0),0)),participants:this.participants().map(member=>({member_id:member.member_id,kind:member.kind,description:member.description,ratings:compact(member.ratings)}))};
  }
}
