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
    this.resources = new ProjectResourceCatalog();
    const pending = !Array.isArray(projects[0].entries);
    const notice = pending ? `<p class="project-setup-notice" role="status">${icon('branch')}
      <span>${esc(t(this.canEnable() ? 'projects_update_pending' : 'projects_update_admin'))}</span></p>` : '';
    return title + notice + `<div class="projects-list">${projects.map(project => this.diagram(project)).join('')}</div>`;
  }

  canEnable() {
    return S.user.roles.includes('admin') && !S.sharedWorkspace;
  }

  enable(projectId) {
    if (!this.canEnable()) return;
    openModal('projects_update_title',`<form class="project-activation">
      <p>${esc(t('projects_update_detail'))}</p>
      ${formFooter('projects_update_action')}
    </form>`);
    const form = $('#modal .project-activation'), user = S.user.id;
    form.addEventListener('submit',async event => {
      event.preventDefault();
      if (this.saving) return;
      const submit = $('[type=submit]',form), errorBox = $('.form-error',form);
      this.saving = true;
      submit.disabled = true;
      errorBox.textContent = '';
      try {
        await this.makeRequest('enableProjectResources',{confirmed:true});
        if (S.user?.id !== user) return;
        await refresh();
        if (!form.isConnected || S.user?.id !== user || S.view !== 'projects') return;
        const project = S.data.projects.find(p => p.id === projectId);
        if (project && !Array.isArray(project.entries)) throw new Error(t('projects_update_conflict'));
        closeModal();
        if (project) this.resources.picker(project);
      } catch (error) {
        if (form.isConnected) errorBox.textContent = error.message;
      } finally {
        this.saving = false;
        submit.disabled = false;
      }
    });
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
      add:Array.isArray(project.entries) || this.canEnable() ? `<button class="btn secondary" data-action="project-add" data-id="${project.id}">${icon('plus')}${t('projects_add_item')}</button>` : '',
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
    if (action === 'project-add') return Array.isArray(project.entries) ? this.resources.picker(project) : this.enable(id);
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

// Resolve references against the same private catalog used by the native editors.
class ProjectResourceCatalog {
  constructor() {
    this.space = pageControllers.home.mindspace;
    this.profiles = new Map((S.data.life?.profiles || []).filter(p => p.permission === 'owner').map(p => [p.item_id,p]));
    this.catalog = new Map();
    for (const goal of S.data.goals.items) this.register('goal','goal',goal);
    for (const item of this.space.allItems()) {
      if (item.kind === 'goal') continue;
      const profile = item.kind === 'life' && this.profiles.get(item.id);
      this.register('item',profile?.category_key === 'relationship' && profile.profile_kind !== 'group' ? 'relationship' : item.kind,item);
    }
    for (const habit of S.data.habits) if (habit.permission === 'owner') this.register('habit','habit',habit);
  }

  register(type,kind,source) {
    const key = type + '-' + source.id;
    this.catalog.set(key,{key,type,kind,source});
  }

  label(kind) {
    if (kind === 'relationship') return t('projects_relationship');
    if (kind === 'habit') return t('planner_habit');
    if (kind === 'habits') return t('projects_habit_list');
    return this.space.kindLabel(kind);
  }

  symbol(kind) {
    if (kind === 'relationship') return icon('sharing');
    if (kind === 'habit') return icon('habits');
    if (kind === 'files') return icon('book');
    return this.space.kindIcon(kind);
  }

  sourceLink(item, label, target = {}) {
    const location = item.kind === 'folder' ? {folder:item.id} : item.kind === 'diagram' ? {diagram:item.diagram_id} : {item:item.id};
    const query = new URLSearchParams({space:item.mindspace_id,...location,...target});
    return `<a class="text-btn" href="?${esc(query.toString())}" target="_blank" rel="noopener">${icon('web')}${esc(label)}</a>`;
  }

  preview(entry, projectId, large = false) {
    const {source,kind,type} = entry;
    const edit = type === 'item' ? this.sourceLink(source,t('projects_open'))
      : `<button class="text-btn" data-action="${type === 'goal' ? 'goal-edit' : 'edit-habit'}" data-id="${source.id}">${icon('edit')}${t(type === 'goal' ? 'goals_edit' : 'edit')}</button>`;
    const expand = large ? '' : `<button class="text-btn" data-action="project-expand" data-id="${projectId}">${icon('resize')}${t('projects_expand')}</button>`;
    return `<div class="project-preview-tools">${expand}${edit}</div>
      <div class="project-content" data-kind="${kind}" tabindex="0" role="region" aria-label="${esc(source.name)}">${this.content(entry)}</div>`;
  }

  content({source:item,kind}) {
    const text = value => value ? `<p class="preserve-lines">${esc(value)}</p>` : '';
    const list = rows => rows.length ? `<ul class="project-contents">${rows.map(row => `<li>${row}</li>`).join('')}</ul>` : '';
    const empty = `<p class="muted">${t('life_no_content')}</p>`;
    const habit = h => `<strong>${esc(h.name)}</strong> · ${goalLabel(h)}<p class="muted">${esc(scheduleLabel(h))}${h.scheduled_time ? ' · '+esc(h.scheduled_time.slice(0,5)) : ''}</p>${text(h.description)}`;
    switch (kind) {
      case 'goal': {
        this.report ??= new Map(goalsReport().map(goal => [goal.id,goal]));
        const activities = this.report.get(item.id)?.activities || [];
        return text(item.description) + `<h4>${t('goals_linked_tasks')} · ${activities.length}</h4>` + goalActivityList(activities);
      }
      case 'habit': return habit(item);
      case 'habits': return list(item.content.habit_ids.map(id => this.catalog.get('habit-'+id)?.source).filter(Boolean).map(habit)) || empty;
      case 'notes': return MindSpaceNotes.pages(item.content).map(page =>
        (page.date ? `<time>${esc(MindSpaceNotes.dateLabel(page.date))}</time>` : '') + text(page.text)).join('') || empty;
      case 'spreadsheet': return MindSpaceLinkTargets.preview(item,{readOnly:true});
      case 'kanban':
      case 'scrum': return this.readOnly(MindSpaceLinkTargets.preview(item));
      case 'diagram': {
        const diagram = S.data.diagrams.find(d => d.id === item.diagram_id);
        if (!diagram?.nodes?.some(node => node.text || node.image)) return empty;
        const {html,plan} = pageControllers.home.links.preview(diagram);
        return `<div class="diagram-link-preview" style="--diagram-width:${plan.width}px">${this.readOnly(html)}</div>`;
      }
      case 'folder': return list(this.space.allItems().filter(child => child.parent_id === item.id).map(child =>
        this.sourceLink(child,child.name) + `<small>${esc(this.space.kindLabel(child.kind))}</small>`)) || `<p class="muted">${t('ms_folder_empty')}</p>`;
      case 'files': {
        const library = new MindSpaceFiles(this.space);
        const files = list(MindSpaceLinkTargets.choices(item).map(file => {
          const image = file.kind === 'image' ? `<img loading="lazy" alt="" src="${esc(library.url(file,false,{id:item.id}))}">` : '';
          return image + this.sourceLink(item,file.label,{file:file.id});
        }));
        return `<button class="btn secondary" type="button" data-action="project-upload" data-id="${item.id}">${icon('plus')}${t('files_upload')}</button>
          ${files || `<p class="muted">${t('files_empty_hint')}</p>`}`;
      }
      case 'life':
      case 'relationship': {
        const profile = this.profiles.get(item.id);
        return (profile ? `<h4>${esc(pageControllers.life.categoryName(LifeData.profileCategory(profile)))}</h4>${text(profile.description)}` : '')
          + (list(MindSpaceLinkTargets.choices(item).map(event => this.sourceLink(item,event.label,{life_event:event.id}))) || empty);
      }
      default: return empty;
    }
  }

  upload(id) {
    const library = new MindSpaceFiles(this.space), user = S.user.id;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = MindSpaceFiles.accept;
    input.multiple = true;
    input.onchange = async () => {
      if (!input.files.length || S.user?.id !== user) return;
      try {
        library.limit = (await api('libraryEntries',null,{id})).upload_limit;
        if (S.user?.id !== user) return;
        await library.uploadBatch([...input.files],{ctx:{id},parent:null,onSaved:async () => {
          if (S.user?.id === user && S.view === 'projects') await refresh();
        }});
      } catch (error) { toast(error.message,true); }
    };
    input.click();
  }

  // The link picker normally makes every cell, card and node a selectable target.
  readOnly(html) {
    const template = document.createElement('template');
    template.innerHTML = html;
    for (const node of template.content.querySelectorAll('[data-link-target]')) {
      for (const attr of ['data-link-target','aria-pressed','tabindex','role']) node.removeAttribute(attr);
      if (node.tagName === 'BUTTON') node.disabled = true;
    }
    return template.innerHTML;
  }

  picker(project) {
    const used = new Set(project.entries.map(row => row.type+'-'+row.id));
    const entries = [...this.catalog.values()].filter(row => row.type !== 'goal' && !used.has(row.key));
    const kinds = ['diagram','kanban','spreadsheet','notes','relationship','life','habit','habits','files','folder']
      .filter(kind => kind === 'habit' || this.space.kinds().includes(kind === 'relationship' ? 'life' : kind));
    const choices = entries.map(({kind,key,source:item,type}) => {
      const path = type === 'habit' ? habitCategory(item) : [this.space.spaceName(item.mindspace_id),
        ...this.space.pathTo(item.parent_id,item.mindspace_id).map(folder => folder.name)].join(' / ');
      return `<button type="button" data-action="project-link" data-id="${project.id}" data-key="${key}">
        ${this.symbol(kind)}<span><strong>${esc(item.name)}</strong><small>${esc(this.label(kind))} · ${esc(path)}</small></span>${icon('plus')}</button>`;
    });
    openModal('projects_add_item',`<div class="project-picker">
      <h3>${t('projects_create_item')}</h3>
      <div class="project-kinds">${kinds.map(kind => `<button data-action="project-create" data-id="${project.id}" data-kind="${kind}">${this.symbol(kind)}${esc(this.label(kind))}</button>`).join('')}</div>
      <h3>${t('projects_existing')}</h3>
      ${entries.length ? field('search','projects_search','search') : ''}
      <div class="project-choices">${choices.join('')}</div>
      <p class="muted" ${entries.length ? 'hidden' : ''}>${t('projects_no_items')}</p>
      <div class="form-error" role="alert"></div>
    </div>`,true);
    const picker = $('#modal .project-picker');
    $('[name=search]',picker)?.addEventListener('input',event => {
      const query = event.target.value.trim().toLocaleLowerCase();
      const buttons = $$('.project-choices button',picker);
      for (const button of buttons) button.hidden = !button.textContent.toLocaleLowerCase().includes(query);
      $('.muted',picker).hidden = buttons.some(button => !button.hidden);
    });
  }

  create(project,kind) {
    if (kind === 'habit') {
      habitForm();
      const form = $('#modal [data-form=saveHabit]');
      if (form) form.dataset.projectId = project.id;
      return;
    }
    const life = pageControllers.life;
    const spaces = this.space.spaces();
    const types = life.types().filter(type => !type.archived && type.id !== 'relationship').map(type => [type.id,life.label(type)]);
    const extra = {
      spreadsheet:selectField('template','ms_sheet_templates',MindSpaceSheet.templates.map(key => [key,t('ms_template_'+key)]),'blank'),
      notes:textarea('initial_text','ms_kind_notes'),
      relationship:textarea('description','description'),
      life:selectField('category_key','life_type',types,'personal')+textarea('description','description'),
    }[kind] || '';
    const space = spaces.length > 1 ? selectField('space','ms_kind_space',spaces.map(s => [s.id,s.name]),spaces[0].id) : '';
    const back = `<button type="button" class="text-btn" data-action="project-add" data-id="${project.id}">← ${t('projects_types')}</button>`;
    openModal('ms_create',`<form class="project-form project-create">
      <h3>${this.symbol(kind)}${esc(this.label(kind))} · ${esc(project.name)}</h3>
      ${field('name','name','text','',{required:true,maxlength:120})}${extra}${space}
      <label class="field"><span>${t('ms_location')}</span><select name="parent">${this.space.folderOptions(null,null,spaces[0]?.id)}</select></label>
      ${formFooter('create',back)}</form>`);
    const form = $('#modal .project-create'), key = crypto.randomUUID();
    form.elements.space?.addEventListener('change',event => {
      form.elements.parent.innerHTML = this.space.folderOptions(null,null,Number(event.target.value));
    });
    form.addEventListener('submit',event => {
      event.preventDefault();
      void this.space.submit(form,async values => {
        const {space,parent,...fields} = Object.fromEntries(values);
        const create = {...fields,kind,client_key:key,language:S.language,
          mindspace_id:Number(space || spaces[0]?.id) || null,parent_id:Number(parent) || null};
        if (kind === 'diagram') create.initial_text = fields.name;
        if (kind === 'relationship') Object.assign(create,{kind:'life',category_key:'relationship'});
        await pageControllers.projects.attach(project.id,{type:'item',create});
      });
    });
  }
}
