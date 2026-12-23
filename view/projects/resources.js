'use strict';

// Resolve references against the same private catalog used by the native editors.
class ProjectResources {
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
