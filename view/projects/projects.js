'use strict';

class ProjectsPage extends PageController {
  constructor() {
    super(['project-new','project-edit','project-delete','project-choose','project-up','project-down','project-remove']);
  }

  view() {
    const projects = S.data.projects;
    if (!projects) return heading(t('projects'),t('projects_setup'));
    const create = `<button class="btn primary" data-action="project-new">${icon('plus')}${t('projects_new')}</button>`;
    const title = heading(t('projects'),t('projects_intro'),projects.length ? create : '');
    if (!projects.length) return title + renderTemplate('projects-empty',{
      branch:icon('branch'), check:icon('check'), title:t('projects_empty'), hint:t('projects_empty_hint'), create,
    });
    const goals = new Map(S.data.goals.items.map(goal => [Number(goal.id),goal]));
    return title + `<div class="projects-list">${projects.map(project =>
      this.diagram(project,project.goal_ids.map(id => goals.get(id)).filter(Boolean))
    ).join('')}</div>`;
  }

  diagram(project, goals) {
    const count = goals.length, achieved = goals.filter(goal => goal.status === 'completed').length;
    return renderTemplate('project',{
      id:project.id, name:esc(project.name), pencil:icon('edit'), edit:esc(t('projects_edit')+' · '+project.name),
      summary:count ? goalFolderCount(count)+' · '+goalAchievedLabel(achieved) : t('projects_no_goals'),
      progress:count ? `<div class="project-track" aria-hidden="true"><i style="width:${100*achieved/count}%"></i></div>` : '',
      chooseIcon:icon(count ? 'goals' : 'plus'), choose:t(count ? 'projects_choose' : 'projects_add'),
      branches:count ? `<ol class="project-branches" aria-label="${esc(t('goals_label'))}">${goals.map((goal,index) =>
        this.row(project.id,goal,index,count)).join('')}</ol>` : '',
    });
  }

  row(projectId, goal, index, count) {
    const done = goal.status === 'completed';
    const control = (action, symbol, disabled = false) => {
      const label = esc(t('projects_'+action)+' · '+goal.name);
      return `<button class="icon-btn" data-action="project-${action}" data-id="${projectId}" aria-label="${label}" title="${label}" ${disabled ? 'disabled' : ''}>${symbol}</button>`;
    };
    return renderTemplate('project-goal',{
      id:goal.id, name:esc(goal.name), edit:esc(t('goals_edit')+' · '+goal.name),
      state:done ? 'is-achieved' : '', symbol:icon(done ? 'check' : 'goals'),
      date:goal.target_date ? `<time datetime="${esc(goal.target_date)}">${esc(fmt(goal.target_date,{dateStyle:'medium'}))}</time>` : '',
      status:t(done ? 'goals_achieved' : 'goals_active'),
      controls:control('up',icon('chevronDown','flip'),index === 0) +
        control('down',icon('chevronDown'),index === count-1) +
        control('remove',icon('close')+`<span>${t('projects_remove')}</span>`),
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

  async handleAction(action, el, id) {
    if (this.saving) return;
    if (action === 'project-new') return this.form();
    const project = S.data.projects.find(item => item.id === id);
    if (!project) return;
    if (action === 'project-edit') return this.form(project);
    if (action === 'project-choose') return this.form(project,true);
    if (action === 'project-delete') return confirmAction('projects_delete_confirm',() => mutate('deleteProject',{id}),{name:project.name});

    const goal = Number(el.closest('[data-project-goal]').dataset.projectGoal);
    const user = S.user.id, remove = action === 'project-remove';
    const scroll = mainScrollNavigation.target()?.scrollTop || 0;
    this.saving = true;
    try {
      if (remove) await this.makeRequest('changeProjectGoals',{id,remove_ids:[goal]});
      else await this.makeRequest('moveProjectGoal',{id,goal_id:goal,direction:action === 'project-up' ? 'up' : 'down'});
      if (S.user?.id !== user) return;
      await refresh();
      if (S.view !== 'projects' || S.user?.id !== user) return;
      const scroller = mainScrollNavigation.target();
      if (scroller) scroller.scrollTop = scroll;
      const root = `[data-project="${id}"]`, row = `${root} [data-project-goal="${goal}"]`;
      const next = $(`${row} [data-action="${action}"]:enabled`) || $(`${row} .project-goal`) || $(`${root} [data-action="project-choose"]`);
      next?.focus({preventScroll:true});
      if (!remove) next?.scrollIntoView({block:'nearest'});
      toast(t(remove ? 'projects_removed' : 'saved'));
    } finally {
      this.saving = false;
    }
  }
}
