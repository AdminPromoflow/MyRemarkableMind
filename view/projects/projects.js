'use strict';

class ProjectsPage extends PageController {
  constructor() {
    super(['project-new','project-edit','project-delete','project-choose','project-up','project-down','project-remove',
      'project-toggle','project-expand','project-add','project-link','project-create','project-upload']);
    this.reset();
  }

  reset() {
    this.expanded = new Set();
    this.resources = null;
  }

  view() {
    const projects = S.data.projects;
    if (!projects) return heading(t('projects'),t('projects_setup'));
    const create = `<button class="btn primary" data-action="project-new">${icon('plus')}${t('projects_new')}</button>`;
    const title = heading(t('projects'),t('projects_intro'),projects.length ? create : '');
    if (!projects.length) return title + renderTemplate('projects-empty',{
      branch:icon('branch'), check:icon('check'), title:t('projects_empty'), hint:t('projects_empty_hint'), create,
    });
    this.resources = new ProjectResources();
    return title + `<div class="projects-list">${projects.map(project => this.diagram(project)).join('')}</div>`;
  }

  diagram(project) {
    const rows = project.entries || project.goal_ids.map(id => ({type:'goal',id}));
    const entries = rows.map(row => this.resources.catalog.get(row.type+'-'+row.id)).filter(Boolean);
    const goals = entries.filter(row => row.type === 'goal');
    const count = goals.length, achieved = goals.filter(goal => goal.source.status === 'completed').length;
    const summary = count ? goalFolderCount(count)+' · '+goalAchievedLabel(achieved) : t('projects_no_goals');
    return renderTemplate('project',{
      id:project.id, name:esc(project.name), pencil:icon('edit'), edit:esc(t('projects_edit')+' · '+project.name),
      summary:!count && entries.length ? t('projects_items_count',{count:entries.length}) : summary,
      progress:count ? `<div class="project-track" aria-hidden="true"><i style="width:${100*achieved/count}%"></i></div>` : '',
      chooseIcon:icon('goals'), choose:t(count ? 'projects_choose' : 'projects_add'),
      add:project.entries ? `<button class="btn secondary" data-action="project-add" data-id="${project.id}">${icon('plus')}${t('projects_add_item')}</button>` : '',
      branches:entries.length ? `<ol class="project-branches" aria-label="${esc(project.name)}">${entries.map((entry,index) =>
        this.row(project.id,entry,index,entries.length)).join('')}</ol>` : '',
    });
  }

  row(id, entry, index, count) {
    const {key,type,source,kind} = entry;
    const goal = type === 'goal', done = goal && source.status === 'completed';
    const panel = 'project-'+id+'-'+key, expanded = this.expanded.has(panel);
    const control = (action, symbol, disabled = false) => {
      const label = esc(t('projects_'+action)+' · '+source.name);
      return `<button class="icon-btn" data-action="project-${action}" data-id="${id}" aria-label="${label}" title="${label}" ${disabled ? 'disabled' : ''}>${symbol}</button>`;
    };
    return renderTemplate('project-entry',{
      id,key,type,ref:source.id,name:esc(source.name),panel,expanded,chevron:icon('chevronDown'),
      state:done ? 'is-achieved' : '', symbol:done ? icon('check') : this.resources.symbol(kind),
      date:goal && source.target_date ? `<time datetime="${esc(source.target_date)}">${esc(fmt(source.target_date,{dateStyle:'medium'}))}</time>` : '',
      status:esc(goal ? t(done ? 'goals_achieved' : 'goals_active') : this.resources.label(kind)),
      controls:control('up',icon('chevronDown','flip'),index === 0) +
        control('down',icon('chevronDown'),index === count-1) +
        control('remove',icon('close')+`<span>${t('projects_remove')}</span>`),
      preview:expanded ? this.resources.preview(entry,id) : '',
    });
  }

  form(project = null, choose = false) {
    const title = choose ? 'projects_choose' : project ? 'projects_edit' : 'projects_new';
    const remove = project && !choose ? `<button type="button" class="text-btn danger" data-action="project-delete" data-id="${project.id}">${icon('trash')}${t('delete')}</button>` : '';
    openModal(title,`<form class="project-form" data-form="${choose ? 'changeProjectGoals' : 'saveProject'}">
      ${project ? `<input type="hidden" name="id" value="${project.id}">` : ''}
      ${choose ? `<h3>${esc(project.name)}</h3>` : field('name','projects_name','text',project?.name || '',{required:true,maxlength:190})}
      ${choose || !project ? goalPicker({},project?.goal_ids || []) : ''}
      ${choose ? `<p class="field-help">${t('projects_choose_hint')}</p>` : ''}
      ${formFooter(project ? 'save' : 'create',remove)}
    </form>`);
    const form = $('#modal form');
    bindActivityPickers(form);
    if (choose) {
      form.originalGoals = project.goal_ids;
      toggleActivityPicker($('[data-goal-picker]',form),true);
    }
  }

  selection(form) {
    const picker = $('[data-goal-picker]',form);
    if (!picker) return {};
    const ids = activityChecked(picker).map(input => Number(input.value));
    if (!form.originalGoals) return {goal_ids:ids};
    const previous = new Set(form.originalGoals), selected = new Set(ids);
    return {add_ids:ids.filter(id => !previous.has(id)), remove_ids:form.originalGoals.filter(id => !selected.has(id))};
  }

  async attach(id, payload) {
    if (this.saving) return;
    const user = S.user.id;
    this.saving = true;
    try {
      const result = await this.makeRequest('addProjectResource',{id,...payload});
      if (S.user?.id !== user) return;
      const panel = 'project-'+id+'-'+result.type+'-'+result.id;
      this.expanded.add(panel);
      await refresh();
      if (S.view !== 'projects' || S.user?.id !== user) return;
      closeModal();
      const row = document.getElementById(panel)?.closest('.project-branch');
      row?.querySelector('.project-goal')?.focus({preventScroll:true});
      row?.scrollIntoView({block:'nearest'});
      toast(t('saved'));
    } finally {
      this.saving = false;
    }
  }

  async handleAction(action, el, id) {
    if (this.saving) return;
    if (action === 'project-new') return this.form();
    if (action === 'project-upload') return this.resources.upload(id);
    const project = S.data.projects.find(item => item.id === id);
    if (!project) return;
    if (action === 'project-edit') return this.form(project);
    if (action === 'project-choose') return this.form(project,true);
    if (action === 'project-delete') return confirmAction('projects_delete_confirm',() => mutate('deleteProject',{id}),{name:project.name});
    if (action === 'project-add') return this.resources.picker(project);
    if (action === 'project-create') return this.resources.create(project,el.dataset.kind);
    if (action === 'project-link') {
      const entry = this.resources.catalog.get(el.dataset.key);
      try { await this.attach(id,{type:entry.type,ref:entry.source.id}); }
      catch (error) { if (el.isConnected) $('#modal .form-error').textContent = error.message; }
      return;
    }

    const branch = el.closest('[data-entry]'), panel = $('.project-panel',branch);
    const entry = this.resources.catalog.get(branch.dataset.entry);
    if (action === 'project-toggle') {
      const open = !this.expanded.has(panel.id);
      panel.innerHTML = open ? this.resources.preview(entry,id) : '';
      if (open) this.expanded.add(panel.id);
      else this.expanded.delete(panel.id);
      el.setAttribute('aria-expanded',String(open));
      return;
    }
    if (action === 'project-expand') {
      const inline = $('.project-content',panel);
      openModal('projects_preview',this.resources.preview(entry,id,true),true);
      $('#modal').classList.add('project-reader');
      $('#modal h2').textContent = entry.source.name;
      $('#modal').setAttribute('aria-label',entry.source.name);
      const reader = $('#modal .project-content');
      reader.scrollTo(inline.scrollLeft,inline.scrollTop);
      reader.focus({preventScroll:true});
      return;
    }

    const user = S.user.id, remove = action === 'project-remove';
    const scroll = mainScrollNavigation.target()?.scrollTop || 0;
    const {type,key,source:{id:ref}} = entry;
    this.saving = true;
    try {
      if (!remove) await this.makeRequest('moveProjectEntry',{id,type,ref,direction:action === 'project-up' ? 'up' : 'down'});
      else if (type === 'goal') await this.makeRequest('changeProjectGoals',{id,remove_ids:[ref]});
      else await this.makeRequest('removeProjectResource',{id,type,ref});
      if (S.user?.id !== user) return;
      if (remove) this.expanded.delete(panel.id);
      await refresh();
      if (S.view !== 'projects' || S.user?.id !== user) return;
      const scroller = mainScrollNavigation.target();
      if (scroller) scroller.scrollTop = scroll;
      const root = `[data-project="${id}"]`, row = `${root} [data-entry="${key}"]`;
      const next = $(`${row} [data-action="${action}"]:enabled`) || $(`${row} .project-goal`) || $(`${root} [data-action="project-choose"]`);
      next?.focus({preventScroll:true});
      if (!remove) next?.scrollIntoView({block:'nearest'});
      toast(t(remove ? 'projects_removed' : 'saved'));
    } finally {
      this.saving = false;
    }
  }
}
