'use strict';

// Use the diagram destination hierarchy, keeping disclosure separate from checking a row.
function activityPickerRows(name, nodes, selected, path = []) {
  return `<ul>${nodes.map(node => {
    const trail = [...path,node.name], value = node.value == null ? null : String(node.value);
    const index = selected.indexOf(value);
    const label = `${icon(node.icon || 'folder')}<span>${esc(node.name)}</span>${node.hint ? `<small>${esc(node.hint)}</small>` : ''}`;
    const row = value === null ? `<span class="diagram-link-tree-space">${label}</span>` :
      `<label class="diagram-link-tree-choice" title="${esc(trail.join(' / '))}"><input type="checkbox" name="${name}" value="${esc(value)}" data-label="${esc(node.name)}" ${index >= 0 ? `checked data-order="${index}"` : ''}>${label}</label>`;
    return `<li>${node.children?.length
      ? `<details data-activity-branch="${esc(node.key)}"><summary><span class="diagram-link-tree-arrow" aria-hidden="true">›</span>${row}</summary>${activityPickerRows(name,node.children,selected,trail)}</details>`
      : `<div class="diagram-link-tree-leaf" data-activity-leaf="${esc(node.key)}">${row}</div>`}</li>`;
  }).join('')}</ul>`;
}

function activityPicker({name,label,placeholder,nodes,selected,actions = '',empty = ''}) {
  const id = 'activity-' + name;
  return `<div class="field activity-picker" data-activity-picker="${name}" ${name === 'goal_ids' ? 'data-goal-picker' : ''}>
    <span id="${id}-label">${esc(t(label))}</span>
    <button type="button" class="diagram-link-destination-trigger" aria-labelledby="${id}-label ${id}-value" aria-expanded="false" aria-controls="${id}-panel">
      <span id="${id}-value" data-placeholder="${esc(t(placeholder))}"></span>${icon('chevronDown')}
    </button>
    <div class="activity-picker-panel" id="${id}-panel" hidden>
      <div class="diagram-link-tree-actions">
        <button type="button" class="text-btn" data-activity-expand="true">${esc(t('ms_link_expand_all'))}</button>
        <button type="button" class="text-btn" data-activity-expand="false">${esc(t('ms_link_collapse_all'))}</button>
        ${actions}
      </div>
      <div class="diagram-link-tree" role="group" aria-labelledby="${id}-label">
        ${activityPickerRows(name,nodes,selected.map(String))}
        ${empty ? `<p class="field-help">${esc(t(empty))}</p>` : ''}
      </div>
    </div>
  </div>`;
}

function activityChecked(picker) {
  return $$('input:checked',picker).sort((a,b) => Number(a.dataset.order)-Number(b.dataset.order));
}

function updateActivityPicker(picker, reveal = false) {
  const selected = activityChecked(picker), output = $('[data-placeholder]',picker);
  const labels = selected.map(input => input.dataset.label);
  output.textContent = labels.join(', ') || output.dataset.placeholder;
  output.classList.toggle('muted',!selected.length);
  if (reveal) {
    for (const branch of $$('details',picker)) if ($('input:checked',branch)) branch.open = true;
    for (const control of $$('[data-activity-expand]',picker)) control.hidden = !$('details',picker);
  }
}

function toggleActivityPicker(picker, open) {
  $('.activity-picker-panel',picker).hidden = !open;
  $('.diagram-link-destination-trigger',picker).setAttribute('aria-expanded',String(open));
  if (open) updateActivityPicker(picker,true);
}

function replaceActivityPicker(picker, html, focusSelector) {
  const open = new Set($$('details[open]',picker).map(branch => branch.dataset.activityBranch));
  const wrapper = document.createElement('div');
  wrapper.innerHTML = html;
  picker.replaceChildren(...wrapper.firstElementChild.childNodes);
  for (const branch of $$('details',picker)) if (open.has(branch.dataset.activityBranch)) branch.open = true;
  toggleActivityPicker(picker,true);
  const target = $(focusSelector,picker);
  if (target) {
    for (let branch = target.closest('details'); branch; branch = branch.parentElement.closest('details')) branch.open = true;
    if (!target.matches('input,summary')) target.tabIndex = -1;
    target.focus({preventScroll:true});
    target.scrollIntoView({block:'nearest'});
  }
}

function bindActivityPickers(form) {
  const pickers = $$('[data-activity-picker]',form);
  if (!pickers.length) return;
  const active = () => pickers.find(picker => !$('.activity-picker-panel',picker).hidden);
  for (const picker of pickers) updateActivityPicker(picker,true);
  form.addEventListener('click',event => {
    const picker = event.target.closest('[data-activity-picker]'), previous = active();
    if (previous && previous !== picker) toggleActivityPicker(previous,false);
    if (!picker) return;
    if (event.target.closest('.diagram-link-destination-trigger')) {
      toggleActivityPicker(picker,previous !== picker);
      return;
    }
    const expand = event.target.closest('[data-activity-expand]');
    if (expand) for (const branch of $$('details',picker)) branch.open = expand.dataset.activityExpand === 'true';
    const create = event.target.closest('[data-relationship-create]');
    if (create) relationshipCreateForm(picker,create.dataset.relationshipCreate);
    const summary = event.target.closest('summary');
    if (summary && picker.dataset.activityPicker === 'relationship_ids') {
      const branch = summary.parentElement;
      picker.dataset.location = branch.open ? branch.parentElement.closest('details')?.dataset.activityBranch || '' : branch.dataset.activityBranch;
    }
  });
  form.addEventListener('keydown',event => {
    const picker = active();
    if (!picker || event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    toggleActivityPicker(picker,false);
    $('.diagram-link-destination-trigger',picker).focus();
  });
  form.addEventListener('change',event => {
    const input = event.target, picker = input.closest('[data-activity-picker]');
    if (!picker || !input.matches('input')) return;
    if (input.checked) input.dataset.order = 1 + Math.max(-1,...activityChecked(picker).map(other => Number(other.dataset.order ?? -1)));
    if (input.name === 'category_choices') {
      const auto = $('[data-auto-category]',picker);
      if (auto && auto !== input && input.checked) auto.checked = false;
      auto?.removeAttribute('data-auto-category');
      syncPlannerCategories(form,input);
    }
    updateActivityPicker(picker);
  });
}

// A shared diagram can open the planner, but only the personal catalog belongs here.
function plannerSpaceTree(profiles = []) {
  const catalog = (S.sharedWorkspace ? S.ownedWorkspace : S.data)?.mindspace;
  const folders = (catalog?.items || []).filter(item => item.kind === 'folder');
  const items = [...folders,...profiles.map(profile => ({...profile,id:profile.item_id,kind:'life'}))];
  return DiagramLinks.destinationTree(items.map(item => ({...item,key:'item:'+item.id})),items,catalog?.spaces || []);
}

function plannerCategoryOptions(value = {}, existing = false) {
  const data = S.sharedWorkspace ? S.ownedWorkspace : S.data;
  const items = data?.mindspace?.items || [];
  const source = value.source_item_id ? items.find(item => Number(item.id) === Number(value.source_item_id))
    : value.source_diagram_id && items.find(item => Number(item.diagram_id) === Number(value.source_diagram_id));
  const location = item => item && (item.parent_id ? 'folder:'+item.parent_id : 'space:'+item.mindspace_id);
  const current = location(source);
  const parent = source?.parent_id && location(items.find(item => Number(item.id) === Number(source.parent_id)));
  const keys = new Set();
  const configure = node => {
    node.key = node.value = node.kind+':'+node.id;
    keys.add(node.key);
    node.hint = node.key === current ? t('planner_current_folder') : node.key === parent ? t('planner_parent_folder') : '';
    node.children.forEach(configure);
  };
  const spaces = plannerSpaceTree();
  spaces.forEach(configure);
  const categories = new Map(), personal = [], catalog = [];
  let defaultKey = 'default';
  for (const category of [...(data?.categories || []),...(S.data.category_catalog || [])]) {
    if (categories.has(Number(category.id))) continue;
    const key = ['folder:'+category.source_folder_id,'space:'+category.source_mindspace_id].find(key => keys.has(key)) || 'category:'+category.id;
    categories.set(Number(category.id),key);
    if (keys.has(key)) continue;
    if (category.owner_user_id && category.name === t('calendar')) { defaultKey = key; continue; }
    const list = category.owner_user_id === null || !('owner_user_id' in category) && 'selected' in category ? catalog : personal;
    list.push({value:key,name:categoryName(category),icon:'categories'});
  }
  const group = (key,children) => ({key,name:t(key),children:children.sort((a,b) => a.name.localeCompare(b.name,S.language))});
  const nodes = [
    {value:defaultKey,name:t('calendar'),icon:'calendar'},
    ...spaces,
    ...(personal.length ? [group('planner_existing_categories',personal)] : []),
    ...(catalog.length ? [group('available_categories',catalog)] : []),
    {value:'new',name:t('new_category'),icon:'plus'}
  ];
  const selected = (value.category_ids || (value.category_id ? [value.category_id] : [])).map(id => categories.get(Number(id))).filter(Boolean);
  const auto = !existing && !selected.length && !current;
  if (!selected.length && (!existing || value.kind === 'habit')) selected.push(keys.has(current) ? current : defaultKey);
  return {nodes,selected,auto};
}

function plannerCategoryFields(value, existing) {
  const {nodes,selected,auto} = plannerCategoryOptions(value,existing);
  return `<div data-planner-categories ${auto ? 'data-default-category' : ''}>
    ${activityPicker({name:'category_choices',label:'category',placeholder:'planner_no_category',nodes,selected})}
    <div data-new-planner-category hidden><div class="form-grid">${field('new_category_name','planner_new_category_name','text','',{maxlength:100})}${field('new_category_color','color','color','#B8A4D4')}</div></div>
  </div>`;
}

function syncPlannerCategories(form, changed = null) {
  const picker = $('[data-activity-picker=category_choices]',form);
  const habit = $('[name=kind]:checked',form).value === 'habit';
  const relationships = $('[data-activity-picker=relationship_ids]',form);
  if (relationships) relationships.hidden = habit;
  const checked = activityChecked(picker);
  if (habit) {
    const keep = changed || checked[0] || $('input',picker);
    for (const input of checked) input.checked = input === keep;
    keep.checked = true;
  }
  const isNew = $('[value=new]',picker).checked, input = $('[name=new_category_name]',form);
  $('[data-new-planner-category]',form).hidden = !isNew;
  input.disabled = !isNew;
  input.required = isNew;
  $('[name=new_category_color]',form).disabled = !isNew;
  if (isNew && changed?.value === 'new') {
    toggleActivityPicker(picker,false);
    input.focus();
  }
  updateActivityPicker(picker);
}

function relationshipPicker(selected = []) {
  const life = S.data.life, ids = selected.map(Number);
  const people = (life?.profiles || []).filter(profile =>
    profile.permission === 'owner' && profile.category_key === 'relationship' && profile.profile_kind !== 'group' &&
    (!Number(profile.archived) || ids.includes(Number(profile.item_id))));
  const nodes = plannerSpaceTree(people);
  const configure = node => {
    if (node.kind === 'life') {
      node.value = node.id;
      node.icon = 'profile';
      if (Number(node.archived)) node.hint = t('life_archived');
    }
    node.children.forEach(configure);
  };
  nodes.forEach(configure);
  const canCreate = life?.catalog?.types?.some(type => type.id === 'relationship' && !type.archived);
  const actions = canCreate ? `<button type="button" class="text-btn" data-relationship-create="folder">${icon('plus')}${t('ms_new_folder')}</button>
    <button type="button" class="text-btn" data-relationship-create="life">${icon('plus')}${t('planner_new_relationship')}</button>` : '';
  return activityPicker({name:'relationship_ids',label:'planner_relationships',placeholder:'planner_choose_people',
    nodes,selected,actions,empty:!canCreate ? 'planner_relationship_archived' : people.length ? '' : 'planner_no_people'});
}

function relationshipCreateForm(picker, kind) {
  const person = kind === 'life', user = S.user.id;
  const places = new Map();
  const visit = (node, path) => {
    const trail = [...path,node.name];
    places.set(node.key,{name:trail.join(' / '),mindspace_id:node.mindspace_id || node.id,parent_id:node.kind === 'folder' ? node.id : null});
    for (const child of node.children) visit(child,trail);
  };
  for (const root of plannerSpaceTree()) visit(root,[]);
  if (!places.size) places.set('new',{name:'My Life',parent_id:null});
  const location = picker.dataset.location || [...places].find(([,place]) => place.name === 'My Life')?.[0];
  const options = [...places].map(([key,place]) => `<option value="${esc(key)}" ${key === location ? 'selected' : ''}>${esc(place.name)}</option>`).join('');
  const clientKey = crypto.randomUUID(), spaceKey = crypto.randomUUID();
  suspendModal();
  pageControllers.life.form(person ? 'planner_new_relationship' : 'ms_new_folder',`
    ${field('name',person ? 'planner_person_name' : 'goals_folder_name','text','',{required:true,maxlength:120})}
    <label class="field"><span>${t('goals_parent_folder')}</span><select name="location">${options}</select></label>
    ${person ? `<p class="field-help">${t('planner_life_hint')}</p>` : ''}`,async (values,form) => {
      const place = places.get(values.get('location'));
      const name = values.get('name').trim();
      if (!name) throw new Error(t('error_validation'));
      if (!place.mindspace_id) place.mindspace_id = (await api('createMindSpace',{name:'My Life',client_key:spaceKey})).id;
      if (!form.isConnected || S.user?.id !== user) return;
      const item = await ajaxRequest.makeRequest('createMindSpaceItem',{
        kind,name,mindspace_id:place.mindspace_id,parent_id:place.parent_id,client_key:clientKey,
        ...(person ? {profile_kind:'individual',category_key:'relationship'} : {})
      },{},false);
      const data = await ajaxRequest.makeRequest('data',null,{},false);
      if (S.user?.id !== user) return;
      S.data.life = data.life;
      (S.sharedWorkspace ? S.ownedWorkspace : S.data).mindspace = data.mindspace;
      if (!form.isConnected) return;
      const ids = activityChecked(picker).map(input => Number(input.value));
      if (person) ids.push(item.id);
      picker.dataset.location = !person ? 'item:'+item.id : item.parent_id ? 'item:'+item.parent_id : 'space:'+item.mindspace_id;
      closeModal();
      replaceActivityPicker(picker,relationshipPicker(ids),person ? `input[value="${item.id}"]` : `[data-activity-leaf="item:${item.id}"]`);
      toast(t('saved'));
    },false);
}
