function habitsPage() {
  const groups = S.data.categories
    .map((c) => ({
      category: c,
      habits: S.data.habits.filter(
        (h) => h.permission === 'owner' && Number(h.category_id) === Number(c.id)
      ),
      tasks: (S.data.calendar?.tasks || []).filter(task=>activityCategoryKeys(task).includes(String(c.id))),
    }));
  return renderTemplate('habits', {
    heading: heading(
      t('categories'),
      t('planner_categories_intro'),
      `<div class="button-row">${button('new_category', 'new-category', 'secondary')}<button class="btn primary" data-action="planner-add">${icon('plus')}${t('planner_add')}</button></div>`
    ),
    categories: groups.length
      ? `<div class="category-grid habit-category-grid">${groups.map(({ category: c, habits, tasks }) => `<button class="category-card habit-category-tile" style="--category-color:${esc(c.color)}" data-action="filter-category" data-id="${c.id}"><span class="category-icon">${icon(c.icon)}</span><h2>${esc(categoryName(c))}</h2><p>${t('planner_category_counts', { habits:habits.length,tasks:tasks.length })}</p><span class="category-week-link">${t('planner_open_category')}${icon('chevron')}</span></button>`).join('')}</div>`
      : empty(
          'no_category_habits',
          'category_first_habit',
          button('choose_categories', 'manage-categories', 'secondary')
        ),
  });
}

function habitExceptionRow(rule = {}) {
  const start = rule.start_date || S.date || today(), weekly = !!rule.weekdays?.length;
  return `<fieldset class="habit-exception-row" data-exception-row>
    <legend>${t('habit_exception')}</legend>
    <div class="habit-exception-heading"><label>${t('habit_exception_type')}<select data-exception-type><option value="dates" ${!weekly ? 'selected' : ''}>${t('habit_exception_dates')}</option><option value="weekly" ${weekly ? 'selected' : ''}>${t('habit_exception_weekly')}</option></select></label><button type="button" class="icon-btn" data-exception-remove aria-label="${esc(t('habit_exception_remove'))}" title="${esc(t('habit_exception_remove'))}">${icon('trash')}</button></div>
    <div class="form-grid"><label>${t('start_date')}<input type="date" data-exception-start required min="1000-01-01" max="9998-12-31" value="${esc(start)}"></label><label>${t('habit_exception_until')}<input type="date" data-exception-end ${weekly ? '' : 'required'} min="${esc(start)}" max="9998-12-31" value="${esc(rule.end_date || '')}"><small class="field-help" data-exception-end-hint ${weekly ? '' : 'hidden'}>${t('habit_exception_no_end')}</small></label></div>
    <fieldset class="habit-exception-weekdays" ${weekly ? '' : 'hidden'}><legend>${t('habit_exception_select_days')}</legend><div>${[1,2,3,4,5,6,7].map(day=>`<label><input type="checkbox" data-exception-weekday value="${day}" ${rule.weekdays?.includes(day) ? 'checked' : ''}><span>${dayLabel(day)}</span></label>`).join('')}</div></fieldset>
  </fieldset>`;
}

function habitExceptionsFields(entry = {}) {
  const settings = entry.exceptions || {rules:[],included_dates:[]};
  return `<details class="habit-exceptions" data-habit-exceptions ${settings.rules.length ? 'open' : ''}>
    <summary>${t('habit_exceptions')}</summary><p class="field-help">${t('habit_exceptions_hint')}</p>
    <div class="habit-exception-presets">${['day','three','month','weekends','custom'].map(preset=>`<button type="button" class="btn secondary" data-exception-add="${preset}">${t('habit_exception_'+preset)}</button>`).join('')}</div>
    <div data-exception-rows>${settings.rules.map(habitExceptionRow).join('')}</div>
    <div class="habit-exception-included" ${settings.included_dates.length ? '' : 'hidden'}><p class="field-help">${t('habit_exception_included')}</p>${settings.included_dates.map(date=>`<span data-exception-included="${date}">${esc(fmt(date,{dateStyle:'medium'}))}<button type="button" class="icon-btn" data-exception-remove-include aria-label="${esc(t('habit_exception_exclude_again'))}">${icon('close')}</button></span>`).join('')}</div>
  </details>`;
}

function bindHabitExceptions(form) {
  const panel = $('[data-habit-exceptions]',form);
  if (!panel) return;
  const sync = () => {
    const kind = $('[name=kind]:checked',form)?.value;
    panel.hidden = kind === 'task' || !!$('[data-planner-pending]',form)?.checked;
    $$('input,select,button',panel).forEach(input=>{input.disabled=panel.hidden;});
    $$('[data-exception-row]',panel).forEach(row=>{
      const weekly = $('[data-exception-type]',row).value === 'weekly';
      $('[data-exception-end]',row).required = !weekly;
      $('[data-exception-end]',row).min = $('[data-exception-start]',row).value;
      $('[data-exception-end-hint]',row).hidden = !weekly;
      $('.habit-exception-weekdays',row).hidden = !weekly;
    });
  };
  form.addEventListener('change',sync);
  panel.addEventListener('click',event=>{
    const add = event.target.closest('[data-exception-add]');
    if (add) {
      const preset = add.dataset.exceptionAdd, start = S.date || today();
      const monthEnd = dateObj(start); monthEnd.setUTCMonth(monthEnd.getUTCMonth()+1,0);
      const rule = {start_date:start,end_date:preset === 'three' ? shift(start,2) : preset === 'month' ? iso(monthEnd) : preset === 'weekends' ? null : start,weekdays:preset === 'weekends' ? [6,7] : []};
      $('[data-exception-rows]',panel).insertAdjacentHTML('beforeend',habitExceptionRow(rule));
      sync(); $('[data-exception-row]:last-child [data-exception-start]',panel)?.focus();
    }
    if (event.target.closest('[data-exception-remove]')) event.target.closest('[data-exception-row]').remove();
    if (event.target.closest('[data-exception-remove-include]')) event.target.closest('[data-exception-included]').remove();
  });
  sync();
}

function habitExceptionsData(form) {
  const panel = $('[data-habit-exceptions]',form);
  if (!panel || panel.hidden) return {};
  const rules = $$('[data-exception-row]',panel).map(row=>{
    const weekly = $('[data-exception-type]',row).value === 'weekly';
    const weekdays = weekly ? $$('[data-exception-weekday]:checked',row).map(input=>Number(input.value)) : [];
    if (weekly && !weekdays.length) throw new Error(t('error_schedule'));
    return {start_date:$('[data-exception-start]',row).value,end_date:$('[data-exception-end]',row).value || null,weekdays};
  });
  return {exceptions:{rules,included_dates:$$('[data-exception-included]',panel).map(el=>el.dataset.exceptionIncluded)}};
}

function habitExceptionsForm(h) {
  if (!h || h.permission === 'viewer') return;
  openModal('habit_exceptions',`<form data-form="saveHabitExceptions"><input type="hidden" name="id" value="${h.id}"><h3>${esc(h.name)}</h3>${habitExceptionsFields(h)}${formFooter()}</form>`,true);
  $('[data-habit-exceptions]',$('#modal')).open = true;
  bindHabitExceptions($('#modal form'));
}

function habitSkippedList(date) {
  const habits = skippedHabits(date);
  openModal('habit_skipped_title',`<p>${esc(fmt(date,{dateStyle:'full'}))}</p><p class="field-help">${t('habit_exceptions_hint')}</p><div class="habit-skipped-list">${habits.map(h=>`<article><strong>${esc(h.name)}</strong><div class="button-row"><button class="btn secondary" data-action="habit-restore-day" data-id="${h.id}" data-date="${date}">${t('habit_restore_day')}</button><button class="text-btn" data-action="habit-exceptions" data-id="${h.id}" data-date="${date}">${t('habit_exceptions')}</button></div></article>`).join('') || `<p>${t('habit_skipped_empty')}</p>`}</div>`,true);
}

function habitForm(h = null, template = false) {
  if (!h && !S.data.categories.length) {
    chooseCategoryFirst();
    return;
  }
  const own = !h || h.permission === 'owner' || template;
  const options = S.data.categories.map((c) => [c.id, categoryName(c)]);
  const name = template && h?.translation_key ? t(h.translation_key) : h?.name || '';
  const routine = ['routine', 'categoryWeek'].includes(S.view)
    ? S.data.routines.find((r) => Number(r.id) === Number(S.filter.routine || S.routineId))
    : null;
  openModal(
    h && !template ? 'edit' : 'new_habit',
    `<form data-form="saveHabit">${h && !template ? `<input type="hidden" name="id" value="${h.id}">` : ''}${field('name', 'habit_name', 'text', name, { required: true, maxlength: 190 })}${textarea('description', 'description', h?.description || '')}<div class="form-grid">${selectField('category_id', 'category', options, h?.category_id || routine?.category_id || S.filter.category || options[0]?.[0])}${selectField(
      'routine_id',
      'routine',
      S.data.routines
        .filter(
          (r) =>
            Number(r.category_id) ===
            Number(h?.category_id || routine?.category_id || S.filter.category || options[0]?.[0])
        )
        .map((r) => [r.id, r.name]),
      h?.routine_id || routine?.id || '',
      t('no_routine')
    )}</div>${!S.sharedWorkspace ? goalPicker(template ? {} : {...h,kind:'habit'}) : ''}${activityPriorityFields(h || {})}${plannerPendingField(h || {})}<div class="form-grid">${field('goal', 'goal', 'number', h?.goal || 1, { required: true, min: 0.01, max: 999999, step: 0.01 })}${field('unit', 'unit', 'text', h?.unit || '', { maxlength: 40 })}</div>${plannerScheduleFields({...h, start_date: h?.start_date || routine?.start_date || today(), end_date: h?.end_date || routine?.end_date || '', recurrence: h?.recurrence || 'weekly'})}${habitExceptionsFields(template ? {} : h || {})}${field('section', 'section', 'text', h?.section || '', { maxlength: 150 })}<p class="info-line">${icon('lock')}${t('private_promise')}</p>${formFooter(h && !template ? 'save' : 'create', h && !template && h.permission === 'owner' ? `<button type="button" class="text-btn danger" data-action="planner-delete-habit" data-id="${h.id}">${t('planner_delete_habit')}</button>` : '')}</form>`,
    true
  );
  bindActivityPriority($('#modal form'));
  bindActivityPickers($('#modal form'));
  bindPlannerSchedule($('#modal form'));
  bindHabitExceptions($('#modal form'));
  if (!own) {
    $('[name=category_id]', $('#modal')).disabled = true;
    $('[name=routine_id]', $('#modal')).disabled = true;
  }
}

async function habitDetail(id) {
  const h = S.data.habits.find((h) => Number(h.id) === id);
  if (!h) return;
  const c = completion(h, S.date),
    can =
      h.permission !== 'viewer' &&
      scheduled(h, S.date) &&
      S.date <= today() &&
      h.status === 'active';
  const history = S.data.completions
    .filter((c) => Number(c.habit_id) === id)
    .slice(-20)
    .reverse();
  openModal(
    'habits',
    `<div class="detail-heading"><span class="category-icon" style="background:${esc(h.color)}">${icon(h.icon)}</span><div><h2>${esc(h.name)}</h2><p>${esc(habitCategory(h))} · ${esc(h.owner_name)}</p></div>${badge(h.permission === 'owner' ? 'private' : h.permission)}</div><p class="preserve-lines">${esc(h.description)}</p><div class="detail-facts"><span>${icon('calendar')}${esc(scheduleLabel(h))}</span><span>${icon('clock')}${h.scheduled_time?.slice(0, 5) || '—'}</span><span>${t('goal')}: ${goalLabel(h)}</span></div><div class="detail-actions">${h.permission !== 'viewer' ? `<button class="btn secondary" data-action="habit-exceptions" data-id="${h.id}">${t('habit_exceptions')}</button>` : ''}${['owner', 'editor'].includes(h.permission) ? `<button class="btn secondary" data-action="edit-habit" data-id="${h.id}">${icon('edit')}${t('edit')}</button>` : ''}${h.permission === 'owner' ? `<button class="btn secondary" data-action="share-habit" data-id="${h.id}">${icon('sharing')}${t('share_habit')}</button><button class="text-btn" data-action="archive-habit" data-id="${h.id}">${t(h.status === 'archived' ? 'restore' : 'archive')}</button>` : ''}<button class="text-btn" data-action="group" data-id="${h.id}">${t('group_progress')}</button></div>${can ? `<form class="progress-form" data-form="complete"><h3>${t('record_progress')} · ${fmt(S.date)}</h3><input type="hidden" name="habit_id" value="${h.id}"><input type="hidden" name="date" value="${S.date}">${field('amount', 'amount', 'number', c?.amount || h.goal, { required: true, min: 0, max: 999999, step: 0.01 })}${textarea('note', 'note', c?.note || '')}<p class="field-help">${t('notes_private')}</p>${formFooter()}</form>` : ''}<h3>${t('my_history')}</h3>${history.length ? `<div class="history-list">${history.map((c) => `<div><span>${fmt(c.completed_on, { year: 'numeric', month: 'short', day: 'numeric' })}</span><strong>${Number(c.amount)} / ${Number(c.goal_at_time)}</strong>${habitExcluded(h,c.completed_on) ? `<small>${t('habit_excluded_history')}</small>` : ''}${c.note ? `<p>${esc(c.note)}</p>` : ''}</div>`).join('')}</div>` : `<p class="muted">${t('no_history')}</p>`}`,
    true
  );
}

class HabitsPage extends PageController {
  constructor() {
    super([
      'new-habit',
      'routine-new-habit',
      'edit-habit',
      'habit-detail',
      'toggle-habit',
      'habit-skip-day',
      'habit-restore-day',
      'habit-skipped-list',
      'habit-exceptions',
      'archive-habit',
      'templates',
      'use-template',
    ]);
  }

  async handleAction(action, el, id) {
    switch (action) {
      case 'habit-exceptions':
        if (el.dataset.date) S.date = el.dataset.date;
        habitExceptionsForm(S.data.habits.find(h=>Number(h.id) === id));
        break;
      case 'habit-skipped-list':
        habitSkippedList(el.dataset.date || S.date);
        break;
      case 'habit-skip-day':
      case 'habit-restore-day': {
        if (S.busy) return;
        S.busy = true; el.disabled = true;
        const date = el.dataset.date || S.date, excluded = action === 'habit-skip-day';
        try {
          await this.makeRequest('setHabitDayExcluded',{id,date,excluded});
          await refresh();
          if (!excluded) habitSkippedList(date);
          toast(t(excluded ? 'habit_skipped_toast' : 'habit_restored_toast'));
        } finally { S.busy = false; el.disabled = false; }
        break;
      }
      case 'new-habit':
      case 'routine-new-habit':
        habitForm();
        break;
      case 'edit-habit':
        habitForm(S.data.habits.find((h) => Number(h.id) === id));
        break;
      case 'habit-detail':
        if (el.dataset.date) S.date = el.dataset.date;
        await habitDetail(id);
        break;
      case 'toggle-habit': {
        if (S.busy) return;
        S.busy = true;
        el.disabled = true;
        try {
          const h = S.data.habits.find((h) => Number(h.id) === id),
            date = el.dataset.date || S.date;
          const completed = done(h, date);
          const old = completion(h, date);
          await this.makeRequest('complete', {
            habit_id: id,
            date,
            amount: completed ? 0 : Number(old?.goal_at_time || h.goal),
            note: old?.note || '',
          });
          await refresh();
          toast(t(completed ? 'undo_toast' : 'completed_toast'));
        } finally {
          S.busy = false;
          el.disabled = false;
        }
        break;
      }
      case 'archive-habit': {
        const h = S.data.habits.find((h) => Number(h.id) === id);
        if (h.status === 'active')
          confirmAction('archive_confirm', () =>
            mutate('archiveHabit', { id, status: 'archived' })
          );
        else await mutate('archiveHabit', { id, status: 'active' });
        break;
      }
      case 'templates':
        openModal(
          'choose_template',
          `<p class="muted">${t('template_hint')}</p><div class="template-list">${S.data.templates
            .filter(
              (x) => S.view !== 'categoryWeek' || Number(x.category_id) === Number(S.categoryId)
            )
            .map(
              (x) =>
                `<article><div><h3>${esc(x.translation_key ? t(x.translation_key) : x.name)}</h3><p>${goalLabel(x)}</p></div><button class="btn secondary" data-action="use-template" data-id="${x.id}">${t('use_template')}</button></article>`
            )
            .join('')}</div>`,
          true
        );
        break;
      case 'use-template':
        habitForm(
          S.data.templates.find((x) => Number(x.id) === id),
          true
        );
        break;
    }
  }
}
