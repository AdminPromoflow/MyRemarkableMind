function goalIdsForEntry(entry = {}) {
  const kind = entry.kind || 'habit';
  return [...new Set((S.data.goals?.links || []).filter(link =>
    link.kind === kind && Number(link.id) === Number(entry.id) ||
    link.kind === 'card' && Number(link.item_id) === Number(entry.source_item_id || entry.item_id) && link.card_key === (entry.source_card_key || entry.card_key)
  ).map(link => Number(link.goal_id)))];
}

function goalPicker(entry = {}, selected = goalIdsForEntry(entry)) {
  const {items = [], folders = []} = S.data.goals || {};
  const nodes = [], branches = new Map(folders.map(folder => [Number(folder.id),{name:folder.name,key:'goal-folder:'+folder.id,children:[]}]));
  const children = id => branches.get(Number(id))?.children || nodes;
  for (const folder of folders) children(folder.parent_id).push(branches.get(Number(folder.id)));
  for (const goal of items) children(goal.folder_id).push({
    value:goal.id,name:goal.name,icon:'goals',hint:goal.status === 'completed' ? t('goals_achieved') : ''
  });
  return activityPicker({name:'goal_ids',label:'goals_label',placeholder:'planner_choose_goals',nodes,selected,
    empty:items.length ? '' : 'goals_picker_empty',
    actions:`<button type="button" class="text-btn" data-action="goal-quick-create">${icon('plus')}${t('goals_new')}</button>`});
}

function goalHabitFullyExcluded(entry, range, cutoff) {
  if (!entry.exceptions?.rules?.length || !entry.start_date || entry.recurrence === 'pending') return false;
  const start = [entry.start_date,entry.tracking_start || entry.start_date,range?.start || entry.start_date].sort().at(-1);
  const end = [cutoff,range?.end || cutoff,entry.end_date || cutoff].sort()[0];
  let excluded = false;
  for (let date = start; date <= end; date = shift(date,1)) {
    if (!scheduled(entry,date,true)) continue;
    if (!habitExcluded(entry,date)) return false;
    excluded = true;
  }
  return excluded;
}

// Count recorded completions, not a guess based on today's schedule. A recurring
// task contributes once per completed date; its board card is not counted again.
function goalsReport(range = null, data = S.data) {
  const tasks = new Map((data.calendar?.tasks || []).map(entry => [Number(entry.id), {...entry, kind:'task'}]));
  const habits = new Map((data.habits || []).filter(entry => entry.permission !== 'viewer').map(entry => [Number(entry.id), {...entry, kind:'habit'}]));
  const cards = new Map();
  for (const item of data.mindspace?.items || []) {
    if (!['kanban','scrum'].includes(item.kind)) continue;
    for (const card of item.content?.cards || []) cards.set(`${item.id}:${card.id}`, {...card, item_id:item.id, kind:'card', name:card.title});
  }
  const logs = new Map();
  const addLog = (key,date) => { if (!logs.has(key)) logs.set(key,new Set()); logs.get(key).add(date); };
  for (const log of data.calendar?.completions || []) addLog(`task:${log.task_id}`,log.completed_on);
  for (const task of tasks.values()) if (task.pending_completed_on) addLog(`task:${task.id}`,task.pending_completed_on);
  for (const log of data.completions || []) if (Number(log.amount) >= Number(log.goal_at_time) && !habitExcluded(habits.get(Number(log.habit_id)),log.completed_on)) addLog(`habit:${log.habit_id}`,log.completed_on);
  const inRange = date => date && date <= (data.today || today()) && (!range || date >= range.start && date <= range.end);
  const links = data.goals?.links || [];
  return (data.goals?.items || []).map(goal => {
    const groups = new Map(), ownLinks = links.filter(link => Number(link.goal_id) === Number(goal.id));
    for (const link of ownLinks.filter(link => link.kind !== 'card')) {
      const entry = (link.kind === 'task' ? tasks : habits).get(Number(link.id));
      if (!entry || range?.category && !activityCategoryKeys(entry).includes(range.category)) continue;
      if (entry.kind === 'habit' && goalHabitFullyExcluded(entry,range,data.today || today())) continue;
      const key = entry.source_item_id && entry.source_card_key ? `card:${entry.source_item_id}:${entry.source_card_key}` : `${entry.kind}:${entry.id}`;
      if (!groups.has(key)) groups.set(key,{key,entry,dates:new Set()});
      for (const date of logs.get(`${entry.kind}:${entry.id}`) || []) if (inRange(date)) groups.get(key).dates.add(date);
    }
    for (const link of ownLinks.filter(link => link.kind === 'card')) {
      const key = `card:${link.item_id}:${link.card_key}`, entry = cards.get(`${link.item_id}:${link.card_key}`);
      // When a card has a scheduled activity, only its actual completion records count.
      const scheduled = [...tasks.values(),...habits.values()].some(activity => Number(activity.source_item_id) === Number(link.item_id) && activity.source_card_key === link.card_key);
      if (!entry || groups.has(key) || scheduled || range?.category) continue;
      groups.set(key,{key,entry,dates:new Set(inRange(link.completed_on) ? [link.completed_on] : [])});
    }
    const activities = [...groups.values()].map(item => ({...item, dates:[...item.dates].sort().reverse(), count:item.dates.size}));
    const completed = activities.filter(item => item.count > 0).length, contributions = activities.reduce((sum,item) => sum+item.count,0);
    return {...goal, activities, total:activities.length, completed, contributions, percent:activities.length ? Math.round(100*completed/activities.length) : 0};
  });
}

function goalContributionsLabel(count) { return t(count === 1 ? 'goals_contribution_one' : 'goals_contributions_count',{count}); }
function goalAchievedLabel(count) { return t(count === 1 ? 'goals_achieved_one' : 'goals_achieved_count',{count}); }

function goalActivityList(activities, completedOnly = false) {
  const shown = activities.filter(activity => !completedOnly || activity.count).sort((a,b) => b.count-a.count || a.entry.name.localeCompare(b.entry.name));
  if (!shown.length) return `<p class="muted">${t(completedOnly ? 'goals_no_contributions' : 'goals_no_tasks')}</p>`;
  return `<ul class="goal-activity-list">${shown.map(activity => `<li>${icon(activity.count ? 'check' : 'clock')}<div><strong>${esc(activity.entry.name)}</strong><span>${t(activity.entry.kind === 'card' ? 'goals_board_card' : 'planner_'+activity.entry.kind)} · ${goalContributionsLabel(activity.count)}</span>${activity.dates.length ? `<details><summary>${t('goals_completion_dates')}</summary><p>${activity.dates.map(date => esc(fmt(date,{dateStyle:'medium'}))).join(' · ')}</p></details>` : ''}</div></li>`).join('')}</ul>`;
}

function goalCard(goal, progress = false) {
  return `<article class="card goal-card" ${progress ? '' : `data-goal-id="${goal.id}"`}>
    <div class="goal-card-heading"><div><span class="goal-status ${goal.status === 'completed' ? 'is-complete' : ''}">${t(goal.status === 'completed' ? 'goals_achieved' : 'goals_active')}</span><h3>${esc(goal.name)}</h3></div>${!progress ? `<button class="icon-btn" data-action="goal-edit" data-id="${goal.id}" aria-label="${esc(t('edit')+': '+goal.name)}">${icon('edit')}</button>` : ''}</div>
    ${!progress && goal.description ? `<p class="preserve-lines">${esc(goal.description)}</p>` : ''}
    ${typeof pageControllers !== 'undefined' ? pageControllers.life?.goalLinks(goal.id) || '' : ''}
    ${goal.timeframe && goal.timeframe !== 'unspecified' ? `<span class="goal-timeframe">${esc(goalTimeframeLabel(goal))}</span>` : ''}
    ${!progress && goal.target_date ? `<p class="goal-target">${icon('calendar')}${t('goals_target')}: ${esc(fmt(goal.target_date,{dateStyle:'medium'}))}</p>` : ''}
    <div class="goal-counts"><strong>${goal.completed}<span> / ${goal.total}</span></strong><span>${t('goals_tasks_contributed')}</span><b>${goalContributionsLabel(goal.contributions)}</b></div>
    <div class="goal-track" data-chart-label="${esc(goal.name)} · ${goal.percent}%" style="--series-color:var(--purple)" role="meter" aria-label="${esc(t('goals_tasks_contributed'))}" aria-valuemin="0" aria-valuemax="${goal.total || 1}" aria-valuenow="${goal.completed}"><i class="chart-hover-fill" style="width:${goal.percent}%"></i></div>
    <details class="goal-activities" ${progress ? 'open' : ''}><summary>${t(progress ? 'goals_completed_tasks' : 'goals_linked_tasks')}</summary>${goalActivityList(goal.activities,progress)}</details>
    ${!progress ? `<button type="button" class="text-btn goal-drag-handle" data-goal-handle="${goal.id}" title="${esc(t('goals_drag_hint'))}" aria-label="${esc(t('goals_reorder')+': '+goal.name)}">${icon('move')}${t('goals_reorder')}</button>` : ''}
  </article>`;
}

function goalsProgressSection(range) {
  const goals = goalsReport(range);
  return `<section class="goals-progress" aria-labelledby="goals-progress-heading"><div class="goals-section-heading"><div><h2 id="goals-progress-heading">${t('goals_progress_heading')}</h2><p>${t('goals_progress_hint')}</p></div><button class="btn secondary" data-view="goals">${t('goals_manage')}</button></div>
    <div class="goal-summary"><strong>${goals.length}</strong><span>${t('goals_total')}</span><span>${goalAchievedLabel(goals.filter(goal => goal.status === 'completed').length)}</span></div>
    <div class="goals-grid">${goals.map(goal => goalCard(goal,true)).join('') || `<p class="muted">${t('goals_empty_hint')}</p>`}</div></section>`;
}

function goalFolderCount(count) { return t(count === 1 ? 'goals_folder_one' : 'goals_folder_count',{count}); }

function goalDropPlacement(event,card,peers) {
  const rect = card.getBoundingClientRect();
  const horizontal = peers.some(peer => peer !== card && Math.abs(peer.getBoundingClientRect().top-rect.top)<4);
  return {horizontal,after:horizontal ? event.clientX > rect.left+rect.width/2 : event.clientY > rect.top+rect.height/2};
}

function goalCurrentFolder() {
  if (S.goalFolder?.user !== S.user?.id) return null;
  return S.data.goals?.folders?.find(folder => Number(folder.id) === S.goalFolder.id) || null;
}

function goalFolderTrail(folder) {
  const folders = new Map((S.data.goals?.folders || []).map(item => [Number(item.id),item])), trail = [], seen = new Set();
  while (folder && !seen.has(Number(folder.id))) {
    seen.add(Number(folder.id)); trail.unshift(folder);
    folder = folders.get(Number(folder.parent_id));
  }
  return trail;
}

function goalFolderOptions(exclude = null) {
  return (S.data.goals?.folders || []).flatMap(folder => {
    const trail = goalFolderTrail(folder);
    return exclude && trail.some(item => Number(item.id) === Number(exclude)) ? [] : [[folder.id,trail.map(item => item.name).join(' / ')]];
  });
}

function goalsPage() {
  const goals = goalsReport(), current = goalCurrentFolder(), allFolders = S.data.goals?.folders || [];
  const folders = allFolders.filter(folder => Number(folder.parent_id || 0) === Number(current?.id || 0));
  const items = goals.filter(goal => Number(goal.folder_id || 0) === Number(current?.id || 0));
  const counted = current ? items : goals;
  return `${heading(current ? esc(current.name) : t('goals'),t('goals_intro'),`<div class="goals-toolbar">${current ? `<button class="btn secondary" data-action="goal-folder-edit" data-id="${current.id}">${t('goals_edit_folder')}</button>` : ''}${button('goals_new_folder','goal-folder-new','secondary')}${button('goals_new','goal-new','primary')}</div>`)}
    <div class="goal-summary"><strong>${counted.length}</strong><span>${t(current ? 'goals_folder_total' : 'goals_total')}</span><span>${goalAchievedLabel(counted.filter(goal => goal.status === 'completed').length)}</span></div>
    <p class="goals-method">${t('goals_method')}</p>
    <div class="goal-folders">
      <nav class="mindspace-folder-path goal-folder-path" aria-label="${esc(t('goals_folder_path'))}"><button type="button" data-action="goal-folder-open" data-id="0" data-goal-folder="" ${current ? '' : 'aria-current="page"'}>${icon('folder')}${t('goals')}</button>${goalFolderTrail(current).map(folder => `<span aria-hidden="true">/</span>${Number(folder.id) === Number(current.id) ? `<span aria-current="page" tabindex="-1">${esc(folder.name)}</span>` : `<button type="button" data-action="goal-folder-open" data-id="${folder.id}" data-goal-folder="${folder.id}">${esc(folder.name)}</button>`}`).join('')}</nav>
      <p class="field-help">${t(current ? 'goals_folder_drag_hint' : 'goals_directory_hint')}</p>
      <div class="goal-directory" data-goal-folder="${current?.id || ''}">
        ${folders.length ? `<div class="ms-file-grid goal-folder-grid">${folders.map(folder => { const children = allFolders.filter(child => Number(child.parent_id) === Number(folder.id)).length; return `<article class="goal-folder-tile" data-goal-folder="${folder.id}" data-goal-folder-id="${folder.id}"><button type="button" class="ms-file goal-folder-open" data-action="goal-folder-open" data-id="${folder.id}" aria-label="${esc(t('goals_open_folder',{name:folder.name}))}">${icon('folder')}<strong>${esc(folder.name)}</strong><small>${goalFolderCount(goals.filter(goal => Number(goal.folder_id) === Number(folder.id)).length)}${children ? ` · ${t(children === 1 ? 'goals_subfolder_one' : 'goals_subfolder_count',{count:children})}` : ''}</small></button><button type="button" class="icon-btn goal-folder-edit" data-action="goal-folder-edit" data-id="${folder.id}" aria-label="${esc(t('edit')+': '+folder.name)}">${icon('edit')}</button><button type="button" class="icon-btn goal-folder-handle" data-goal-folder-handle="${folder.id}" aria-label="${esc(t('goals_reorder_folder')+': '+folder.name)}" title="${esc(t('goals_folder_order_hint'))}">${icon('move')}</button></article>`; }).join('')}</div>` : ''}
        <div class="goals-grid">${items.map(goal => goalCard(goal)).join('') || (folders.length ? '' : `<div class="goal-folder-empty">${icon(current ? 'folder' : 'goals')}<p>${t(current ? 'goals_folder_empty' : 'goals_root_empty')}</p>${button('goals_new','goal-new','secondary')}</div>`)}</div>
      </div>
    </div>`;
}

function goalTimeframeLabel(goal) {
  return goal.timeframe === 'custom' ? `${goal.duration_amount} ${t('goals_unit_'+goal.duration_unit)}` : t('goals_time_'+(goal.timeframe || 'unspecified'));
}

function goalForm(goal = null, picker = null) {
  if (picker) suspendModal();
  openModal(goal ? 'goals_edit' : 'goals_new',`<form data-form="saveGoal">${goal ? `<input type="hidden" name="id" value="${goal.id}">` : ''}${field('name','goals_name','text',goal?.name || '',{required:true,maxlength:190})}${textarea('description','description',goal?.description || '')}
    <div class="form-grid">${selectField('timeframe','goals_timeframe',['unspecified','daily','weekly','monthly','yearly','decade','custom'].map(value => [value,t('goals_time_'+value)]),goal?.timeframe || 'unspecified')}${selectField('folder_id','goals_folder',[['',t('goals_unfiled')],...goalFolderOptions()],goal ? goal.folder_id || '' : picker ? '' : goalCurrentFolder()?.id || '')}</div>
    <div class="form-grid" data-goal-duration>${field('duration_amount','goals_duration','number',goal?.duration_amount || 1,{min:1,max:10000,step:1})}${selectField('duration_unit','goals_duration_unit',['days','weeks','months','years'].map(unit => [unit,t('goals_unit_'+unit)]),goal?.duration_unit || 'weeks')}</div>
    <p class="field-help">${t('goals_time_hint')}</p>${activityPriorityFields(goal || {})}<div class="form-grid">${field('target_date','goals_target','date',goal?.target_date || '')}${selectField('status','status',[['active',t('goals_active')],['completed',t('goals_achieved')]],goal?.status || 'active')}</div><p class="field-help">${t('goals_status_hint')}</p>${formFooter('save',goal ? `<button type="button" class="text-btn danger" data-action="goal-delete" data-id="${goal.id}">${icon('trash')}${t('delete')}</button>` : '')}</form>`);
  const form = $('#modal form');
  bindActivityPriority(form);
  const syncDuration = () => {
    const custom = form.elements.timeframe.value === 'custom';
    $('[data-goal-duration]',form).hidden = !custom;
    for (const name of ['duration_amount','duration_unit']) { form.elements[name].disabled = !custom; form.elements[name].required = custom; }
  };
  form.elements.timeframe.addEventListener('change',syncDuration); syncDuration();
  for (const [name,label] of [['timeframe','goals_timeframe'],['folder_id','goals_folder'],['duration_unit','goals_duration_unit']]) form.elements[name].setAttribute('aria-label',t(label));
  if (picker) form.addEventListener('submit',async event => {
    event.preventDefault(); event.stopPropagation();
    const submit = $('[type=submit]',form), error = $('.form-error',form), userId = S.user?.id;
    if (submit.disabled) return;
    submit.disabled = true; error.textContent = '';
    try {
      const saved = await api('saveGoal',{...Object.fromEntries(new FormData(form)),...activityPriorityData(form)});
      if (S.user?.id !== userId) return;
      S.data.goals ||= {items:[],links:[],folders:[]}; S.data.goals.items.push(saved);
      if (form.isConnected) {
        const ids = activityChecked(picker).map(input => Number(input.value));
        closeModal();
        replaceActivityPicker(picker,goalPicker({},[...ids,saved.id]),`input[value="${saved.id}"]`);
      }
      toast(t('saved'));
    } catch (failure) { error.textContent = failure.message; }
    finally { submit.disabled = false; }
  });
}

function goalFolderForm(folder = null) {
  openModal(folder ? 'goals_edit_folder' : 'goals_new_folder',`<form data-form="saveGoalFolder">${folder ? `<input type="hidden" name="id" value="${folder.id}">` : ''}${field('name','goals_folder_name','text',folder?.name || '',{required:true,maxlength:190})}${selectField('parent_id','goals_parent_folder',[['',t('goals_folder_root')],...goalFolderOptions(folder?.id)],folder ? folder.parent_id || '' : goalCurrentFolder()?.id || '')}${formFooter('save',folder ? `<button type="button" class="text-btn danger" data-action="goal-folder-delete" data-id="${folder.id}">${t('delete')}</button>` : '')}</form>`);
  $('#modal form').elements.parent_id.setAttribute('aria-label',t('goals_parent_folder'));
}

class GoalsPage extends PageController {
  constructor() {
    super(['goal-new','goal-edit','goal-delete','goal-quick-create','goal-folder-new','goal-folder-edit','goal-folder-delete','goal-folder-open']);
    this.dragId = null; this.moving = false;
    document.addEventListener('pointerdown',event => this.startDrag(event));
    document.addEventListener('pointermove',event => this.moveDrag(event),{passive:false});
    document.addEventListener('pointerup',event => {
      const drag = this.drag;
      if (!drag || event.pointerId !== drag.pointerId) return;
      const target = drag.started ? this.pointerTarget(event.clientX,event.clientY) : null;
      this.endDrag();
      if (target && S.user?.id === drag.user && S.view === 'goals') {
        if (drag.kind === 'folder') this.moveFolder(drag.id,target.before);
        else this.move(drag.id,target.folder,target.before);
      }
    });
    document.addEventListener('pointercancel',event => { if (event.pointerId === this.drag?.pointerId) this.endDrag(); });
    window.addEventListener('blur',() => this.endDrag());
    document.addEventListener('click',event => {
      if (Date.now() < (this.suppressClickUntil || 0) && event.target.closest?.('.goal-folders')) {
        event.preventDefault(); event.stopImmediatePropagation();
      }
    },true);
    document.addEventListener('keydown',event => {
      if (event.key === 'Escape') this.endDrag();
      const folderHandle = event.target.closest?.('[data-goal-folder-handle]'), handle = folderHandle || event.target.closest?.('[data-goal-handle]');
      if (!handle || !event.altKey || !['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.key)) return;
      event.preventDefault();
      const id = Number(folderHandle ? handle.dataset.goalFolderHandle : handle.dataset.goalHandle), goal = S.data.goals.items.find(item => Number(item.id) === id);
      const folder = folderHandle ? S.data.goals.folders.find(item => Number(item.id) === id) : null;
      if (folderHandle ? !folder : !goal) return;
      const siblings = folderHandle ? S.data.goals.folders.filter(item => Number(item.parent_id || 0) === Number(folder.parent_id || 0)) : S.data.goals.items.filter(item => Number(item.folder_id || 0) === Number(goal.folder_id || 0));
      const index = siblings.findIndex(item => Number(item.id) === id), up = ['ArrowUp','ArrowLeft'].includes(event.key);
      if (up && index === 0 || !up && index === siblings.length-1) return;
      const before = up ? siblings[index-1].id : siblings[index+2]?.id || null;
      if (folderHandle) this.moveFolder(id,before);
      else this.move(id,goal.folder_id,before);
    });
  }
  isEditing() { return !!this.drag?.started || this.moving; }
  startDrag(event) {
    if (S.view !== 'goals' || S.busy || this.moving || event.button !== 0 || event.isPrimary === false) return;
    const folder = event.target.closest?.('[data-goal-folder-id]'), card = folder || event.target.closest?.('[data-goal-id]');
    const handle = event.target.closest?.(folder ? '[data-goal-folder-handle]' : '[data-goal-handle]');
    const control = event.target.closest?.('button,input,textarea,select,a,summary');
    if (!card || !handle && (event.pointerType !== 'mouse' || control && !(folder && control.matches('[data-action="goal-folder-open"]')))) return;
    this.endDrag();
    this.drag = {id:Number(folder ? folder.dataset.goalFolderId : card.dataset.goalId),kind:folder ? 'folder' : 'goal',card,pointerId:event.pointerId,user:S.user?.id,x:event.clientX,y:event.clientY};
  }
  moveDrag(event) {
    const drag = this.drag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (S.view !== 'goals' || !drag.card.isConnected) { this.endDrag(); return; }
    if (!drag.started && Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<6) return;
    event.preventDefault();
    if (!drag.started) {
      drag.started = true; this.dragId = drag.id;
      drag.ghost = document.createElement('div'); drag.ghost.className = 'goal-drag-preview'; drag.ghost.setAttribute('aria-hidden','true');
      drag.ghost.textContent = drag.card.querySelector(drag.kind === 'folder' ? 'strong' : 'h3').textContent; document.body.append(drag.ghost);
      drag.card.classList.add('is-dragging'); document.body.classList.add('goals-is-dragging');
      drag.card.setPointerCapture?.(event.pointerId);
      this.autoScroll();
    }
    drag.x = event.clientX; drag.y = event.clientY;
    drag.ghost.style.left = `${event.clientX+14}px`; drag.ghost.style.top = `${event.clientY+14}px`;
    this.pointerTarget(event.clientX,event.clientY);
  }
  autoScroll() {
    const drag = this.drag;
    if (!drag?.started) return;
    const main = document.querySelector('main'), box = main?.getBoundingClientRect();
    if (box && drag.x > box.left && drag.x < box.right) {
      const bottom = Math.min(window.innerHeight,box.bottom), top = Math.max(84,box.top);
      const step = drag.y > bottom-60 ? 12 : drag.y < top+60 ? -12 : 0;
      if (step) { const scroller = mainScrollNavigation.target(); if (scroller) scroller.scrollTop += step; this.pointerTarget(drag.x,drag.y); }
    }
    drag.frame = requestAnimationFrame(() => this.autoScroll());
  }
  pointerTarget(x,y) {
    this.clearDrop();
    const target = document.elementFromPoint(x,y), folder = target?.closest('[data-goal-folder]');
    if (this.drag?.kind === 'folder') {
      const grid = target?.closest('.goal-folder-grid'), card = target?.closest('[data-goal-folder-id]');
      if (!grid || Number(card?.dataset.goalFolderId) === this.dragId) return null;
      if (!card) return {before:null};
      const peers = [...grid.querySelectorAll('[data-goal-folder-id]')];
      const placement = goalDropPlacement({clientX:x,clientY:y},card,peers);
      const siblings = peers.filter(el => Number(el.dataset.goalFolderId) !== this.dragId), next = siblings[siblings.indexOf(card)+1];
      this.markDrop(card,placement);
      return {before:placement.after ? Number(next?.dataset.goalFolderId) || null : Number(card.dataset.goalFolderId)};
    }
    if (!folder || Number(target.closest('[data-goal-id]')?.dataset.goalId) === this.dragId) return null;
    folder.classList.add('is-drop-target');
    const drop = this.dropTarget({target,clientX:x,clientY:y},folder);
    if (drop.card) this.markDrop(drop.card,drop);
    return {folder:Number(folder.dataset.goalFolder) || null,before:drop.before};
  }
  markDrop(card,placement) { card.classList.add(placement.after ? 'drop-after' : 'drop-before'); if (placement.horizontal) card.classList.add('drop-horizontal'); }
  clearDrop() { document.querySelectorAll('[data-goal-folder].is-drop-target,.goal-folders .drop-before,.goal-folders .drop-after').forEach(el => el.classList.remove('is-drop-target','drop-before','drop-after','drop-horizontal')); }
  endDrag() {
    const drag = this.drag;
    if (drag) {
      cancelAnimationFrame(drag.frame); drag.ghost?.remove();
      if (drag.card.hasPointerCapture?.(drag.pointerId)) drag.card.releasePointerCapture(drag.pointerId);
      if (drag.started) this.suppressClickUntil = Date.now()+350;
    }
    this.drag = null; this.dragId = null; this.clearDrop();
    document.body.classList.remove('goals-is-dragging');
    document.querySelectorAll('.goal-folders .is-dragging').forEach(el => el.classList.remove('is-dragging'));
  }
  dropTarget(event,folder) {
    const card = event.target.closest('[data-goal-id]');
    if (!card || Number(card.dataset.goalId) === this.dragId) return {before:null};
    const peers = [...folder.querySelectorAll('[data-goal-id]')], placement = goalDropPlacement(event,card,peers);
    const siblings = peers.filter(el => Number(el.dataset.goalId) !== this.dragId);
    const next = siblings[siblings.indexOf(card)+1];
    return {card,...placement,before:placement.after ? Number(next?.dataset.goalId) || null : Number(card.dataset.goalId)};
  }
  async move(id,folder,before) {
    return this.persistMove('moveGoal',{id,folder_id:folder,before_id:before},`[data-goal-handle="${id}"]`,`[data-action="goal-folder-open"][data-id="${folder || 0}"]`);
  }
  async moveFolder(id,before) {
    return this.persistMove('moveGoalFolder',{id,before_id:before},`[data-goal-folder-handle="${id}"]`);
  }
  async persistMove(action,data,focusSelector,fallbackSelector = null) {
    if (this.moving) return;
    this.moving = true;
    const user = S.user?.id, scroll = mainScrollNavigation.target()?.scrollTop || 0;
    try {
      await api(action,data);
      if (S.user?.id !== user) return;
      await refresh();
      if (S.view !== 'goals') return;
      const scroller = mainScrollNavigation.target(); if (scroller) scroller.scrollTop = scroll;
      const focus = document.querySelector(focusSelector) || (fallbackSelector ? document.querySelector(fallbackSelector) : null);
      focus?.focus({preventScroll:true}); toast(t('saved'));
    } catch (failure) { toast(failure.message,true); }
    finally { this.moving = false; }
  }
  async handleAction(action,el,id) {
    if (action === 'goal-folder-open') {
      if (this.moving) return;
      S.goalFolder = {user:S.user?.id,id};
      render();
      document.querySelector('.goal-folder-path [aria-current="page"]')?.focus({preventScroll:true});
      const scroller = mainScrollNavigation.target(); if (scroller) scroller.scrollTop = 0;
      return;
    }
    if (action === 'goal-new') return goalForm();
    if (action === 'goal-quick-create') return goalForm(null,el.closest('[data-goal-picker]'));
    if (action === 'goal-folder-new') return goalFolderForm();
    const folder = S.data.goals?.folders?.find(folder => Number(folder.id) === id);
    if (action === 'goal-folder-edit' && folder) return goalFolderForm(folder);
    if (action === 'goal-folder-delete' && folder) return confirmAction('goals_folder_delete_confirm',async () => {
      const user = S.user?.id;
      await api('deleteGoalFolder',{id});
      if (S.user?.id !== user) return;
      if (goalCurrentFolder()?.id === folder.id) S.goalFolder = {user:S.user?.id,id:Number(folder.parent_id) || 0};
      await refresh(); closeModal(); toast(t('saved'));
    });
    const goal = S.data.goals?.items.find(goal => Number(goal.id) === id);
    if (action === 'goal-edit' && goal) return goalForm(goal);
    if (action === 'goal-delete' && goal) return confirmAction('goals_delete_confirm',() => mutate('deleteGoal',{id}));
  }
}
