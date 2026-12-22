'use strict';

function plannerRule(entry) {
  const rule = entry?.recurrence_rule;
  if (!rule) return {};
  if (typeof rule === 'string') { try { return JSON.parse(rule) || {}; } catch { return {}; } }
  return rule;
}

function plannerChoices(name, label, options, selected, cls = '') {
  return `<fieldset class="planner-choices ${cls}"><legend>${esc(t(label))}</legend><div>${options.map(([value,text]) => `<label><input type="checkbox" name="${name}" value="${value}" ${selected.includes(value) ? 'checked' : ''}><span>${esc(text)}</span></label>`).join('')}</div></fieldset>`;
}

function plannerMonthDates(start, selected) {
  const first = start.slice(0,7)+'-01', end = dateObj(first);
  end.setUTCMonth(end.getUTCMonth()+1,0);
  const last = end.getUTCDate();
  const choice = day => `<label${day === 1 ? ` style="grid-column:${dayNum(first)}"` : ''}><input type="checkbox" name="rule_month_days" value="${day}" ${selected.includes(day) ? 'checked' : ''}><span>${day}</span></label>`;
  return `<fieldset class="planner-choices planner-number-choices"><legend>${esc(t('planner_month_days'))}</legend>
    <p class="planner-month-reference">${esc(t('planner_month_reference',{month:fmt(first,{month:'long',year:'numeric'})}))}</p>
    <div>${[1,2,3,4,5,6,7].map(day=>`<abbr class="planner-date-weekday" title="${esc(dayLabel(day,true))}">${esc(dayLabel(day))}</abbr>`).join('')}${Array.from({length:last},(_,i)=>choice(i+1)).join('')}</div>
    ${last < 31 ? `<p class="field-help planner-extra-dates-label">${esc(t('planner_other_dates'))}</p><div>${Array.from({length:31-last},(_,i)=>choice(last+i+1)).join('')}</div>` : ''}
  </fieldset>`;
}

function plannerMonthInterval(count) {
  return count === 1 ? t('planner_monthly') : t('planner_every_months',{count});
}

function plannerScheduleField(name, label, type, value, attrs = {}) {
  const id = `planner-picker-${name}`, title = esc(t(label));
  return `<div class="planner-picker-field" data-planner-picker="${type}">
    ${field(name,label,type,value,{...attrs,'aria-haspopup':'dialog','aria-expanded':'false','aria-controls':id})}
    <button type="button" class="planner-picker-trigger" data-picker-toggle aria-label="${title}" aria-haspopup="dialog" aria-expanded="false" aria-controls="${id}">${icon(type === 'date' ? 'calendar' : 'clock')}</button>
    <div class="planner-picker-panel" data-planner-picker-panel id="${id}" role="dialog" aria-label="${title}" hidden></div>
  </div>`;
}

function plannerPickerTime(hour, minute, period) {
  return `${String(Number(hour) % 12 + (period === 'PM' ? 12 : 0)).padStart(2,'0')}:${String(minute).padStart(2,'0')}`;
}

function bindPlannerPickers(form) {
  bindPlannerPickers.controller?.abort();
  const controller = bindPlannerPickers.controller = new AbortController(), options = {signal:controller.signal};
  const dialog = form.closest('dialog');
  let active = null;
  const close = (focus = false) => {
    if (!active) return;
    const {panel,input,trigger} = active;
    active = null; panel.hidden = true; panel.innerHTML = '';
    input.setAttribute('aria-expanded','false'); trigger.setAttribute('aria-expanded','false');
    if (focus) input.focus({preventScroll:true});
  };
  const position = () => {
    if (!active) return;
    const {panel,input} = active, bounds = dialog.getBoundingClientRect(), anchor = input.getBoundingClientRect();
    const top = Math.max(bounds.top + 12, $('.modal-header',dialog).getBoundingClientRect().bottom + 8), bottom = Math.min(innerHeight - 12,bounds.bottom - 12);
    panel.style.width = `${Math.min(310,bounds.width - 28)}px`;
    panel.style.maxHeight = `${Math.max(100,bottom - top)}px`;
    const rect = panel.getBoundingClientRect();
    panel.style.left = `${Math.max(bounds.left + 14,Math.min(anchor.left,bounds.right - rect.width - 14))}px`;
    const y = anchor.bottom + 6 + rect.height <= bottom ? anchor.bottom + 6 : anchor.top - rect.height - 6;
    panel.style.top = `${Math.max(top,Math.min(y,bottom - rect.height))}px`;
  };
  const commit = value => {
    const input = active.input;
    input.value = value;
    close(true);
    input.dispatchEvent(new Event('input',{bubbles:true}));
    input.dispatchEvent(new Event('change',{bubbles:true}));
  };
  const footer = () => `<div class="planner-picker-footer">${!active.input.required ? `<button type="button" class="text-btn" data-picker-clear>${esc(t('planner_picker_clear'))}</button>` : '<span></span>'}${active.type === 'date' ? `<button type="button" class="text-btn" data-picker-today ${today() < active.min || today() > active.max ? 'disabled' : ''}>${esc(t('today'))}</button>` : `<button type="button" class="btn primary" data-picker-apply>${esc(t('planner_picker_apply'))}</button>`}</div>`;
  const paintDays = () => {
    const {panel,input,month,min,max} = active, first = month+'-01', offset = dayNum(first)-1;
    const date = dateObj(first); date.setUTCMonth(date.getUTCMonth()+1,0);
    $('[data-picker-month]',panel).value = String(Number(month.slice(5)));
    $('[data-picker-year]',panel).value = month.slice(0,4);
    $('[data-picker-prev]',panel).disabled = month <= min.slice(0,7);
    $('[data-picker-next]',panel).disabled = month >= max.slice(0,7);
    $('[data-picker-days]',panel).innerHTML = [1,2,3,4,5,6,7].map(day=>`<span>${esc(dayLabel(day))}</span>`).join('')
      + '<span aria-hidden="true"></span>'.repeat(offset)
      + Array.from({length:date.getUTCDate()},(_,index)=>{
        const value = `${month}-${String(index+1).padStart(2,'0')}`;
        return `<button type="button" data-picker-day="${value}" aria-label="${esc(fmt(value,{dateStyle:'full'}))}" aria-pressed="${value === input.value}" ${value === today() ? 'aria-current="date"' : ''} ${value < min || value > max ? 'disabled' : ''}>${index+1}</button>`;
      }).join('');
    position();
  };
  const changeMonth = (year,month) => {
    if (!Number.isInteger(year) || year < 1000 || year > 9998 || month < 1 || month > 12) return;
    active.month = `${year}-${String(month).padStart(2,'0')}`;
    active.month = [active.min.slice(0,7),active.month,active.max.slice(0,7)].sort()[1];
    paintDays();
  };
  const open = wrapper => {
    const input = $('input',wrapper), trigger = $('[data-picker-toggle]',wrapper), panel = $('[data-planner-picker-panel]',wrapper);
    if (input.disabled) return;
    if (active?.input === input) { close(true); return; }
    close();
    const type = wrapper.dataset.plannerPicker;
    active = {input,trigger,panel,type,min:input.min || '1000-01-01',max:input.max || '9998-12-31'};
    const heading = `<div class="planner-picker-heading"><strong>${esc(input.closest('label').querySelector('span').textContent)}</strong><button type="button" class="icon-btn" data-picker-close aria-label="${esc(t('close'))}">${icon('close')}</button></div>`;
    if (type === 'date') {
      active.month = [active.min,input.value || today(),active.max].sort()[1].slice(0,7);
      panel.innerHTML = heading + `<div class="planner-picker-month"><button type="button" class="icon-btn" data-picker-prev aria-label="${esc(t('previous'))}">${icon('chevron','flip')}</button><select data-picker-month aria-label="${esc(t('month'))}">${Array.from({length:12},(_,i)=>`<option value="${i+1}">${esc(fmt(`2026-${String(i+1).padStart(2,'0')}-01`,{month:'long'}))}</option>`).join('')}</select><input type="number" data-picker-year aria-label="${esc(t('ms_date_year'))}" min="1000" max="9998" step="1"><button type="button" class="icon-btn" data-picker-next aria-label="${esc(t('next'))}">${icon('chevron')}</button></div><div class="planner-picker-days" data-picker-days></div>` + footer();
    } else {
      const [hours,minutes] = (input.value || '00:00').split(':').map(Number);
      panel.innerHTML = heading + `<div class="planner-picker-clock"><label><span>${esc(t('planner_picker_hour'))}</span><select data-picker-hour>${Array.from({length:12},(_,i)=>`<option value="${i+1}" ${i+1 === (hours%12 || 12) ? 'selected' : ''}>${String(i+1).padStart(2,'0')}</option>`).join('')}</select></label><label><span>${esc(t('planner_picker_minute'))}</span><select data-picker-minute>${Array.from({length:60},(_,i)=>`<option value="${i}" ${i === minutes ? 'selected' : ''}>${String(i).padStart(2,'0')}</option>`).join('')}</select></label><label><span>AM / PM</span><select data-picker-period><option ${hours < 12 ? 'selected' : ''}>AM</option><option ${hours >= 12 ? 'selected' : ''}>PM</option></select></label></div>` + footer();
    }
    panel.hidden = false;
    input.setAttribute('aria-expanded','true'); trigger.setAttribute('aria-expanded','true');
    if (type === 'date') paintDays(); else position();
    (type === 'date' ? $('[data-picker-day][aria-pressed=true]:not(:disabled)',panel) || $('[data-picker-day]:not(:disabled)',panel) : $('[data-picker-hour]',panel))?.focus({preventScroll:true});
  };
  const applyTime = () => commit(plannerPickerTime($('[data-picker-hour]',active.panel).value,$('[data-picker-minute]',active.panel).value,$('[data-picker-period]',active.panel).value));
  form.addEventListener('click',event => {
    const wrapper = event.target.closest('[data-planner-picker]');
    if (!wrapper) return;
    if (event.target.closest('[data-picker-toggle]') || event.target === $('input',wrapper)) { event.preventDefault(); open(wrapper); return; }
    if (!active || !active.panel.contains(event.target)) return;
    const day = event.target.closest('[data-picker-day]');
    if (day && !day.disabled) { commit(day.dataset.pickerDay); return; }
    if (event.target.closest('[data-picker-close]')) { close(true); return; }
    if (event.target.closest('[data-picker-clear]')) { commit(''); return; }
    if (event.target.closest('[data-picker-today]')) { commit(today()); return; }
    if (event.target.closest('[data-picker-apply]')) { applyTime(); return; }
    const prev = event.target.closest('[data-picker-prev]'), next = event.target.closest('[data-picker-next]');
    if (prev || next) {
      const date = dateObj(active.month+'-01'); date.setUTCMonth(date.getUTCMonth()+(prev ? -1 : 1));
      changeMonth(date.getUTCFullYear(),date.getUTCMonth()+1);
    }
  },options);
  form.addEventListener('change',event => {
    if (active?.type === 'date' && event.target.matches('[data-picker-month],[data-picker-year]')) changeMonth(Number($('[data-picker-year]',active.panel).value),Number($('[data-picker-month]',active.panel).value));
  },options);
  form.addEventListener('input',event => {
    if (active?.type === 'date' && event.target.matches('[data-picker-year]') && /^\d{4}$/.test(event.target.value)) changeMonth(Number(event.target.value),Number($('[data-picker-month]',active.panel).value));
  },options);
  form.addEventListener('keydown',event => {
    if (active && event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true); return; }
    const input = event.target.closest('[data-planner-picker] > label > input');
    if (input && ['Enter',' ','ArrowDown'].includes(event.key)) { event.preventDefault(); open(input.closest('[data-planner-picker]')); return; }
    if (!active || !active.panel.contains(event.target)) return;
    if (event.key === 'Enter' && event.target.matches('input,select')) {
      event.preventDefault();
      if (active.type === 'time') applyTime();
      else changeMonth(Number($('[data-picker-year]',active.panel).value),Number($('[data-picker-month]',active.panel).value));
    }
    const day = event.target.closest('[data-picker-day]'), delta = {ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[event.key];
    if (day && delta) {
      event.preventDefault();
      const date = shift(day.dataset.pickerDay,delta);
      if (date >= active.min && date <= active.max) { active.month = date.slice(0,7); paintDays(); $(`[data-picker-day="${date}"]`,active.panel)?.focus({preventScroll:true}); }
    }
  },options);
  form.addEventListener('focusout',event => {
    if (active && event.relatedTarget && !active.panel.contains(event.relatedTarget) && event.relatedTarget !== active.input && event.relatedTarget !== active.trigger) close();
  },options);
  dialog.addEventListener('pointerdown',event => {
    if (!form.isConnected) { if (!isModalSuspended(form)) controller.abort(); return; }
    if (active && !event.target.closest('[data-planner-picker]')) close();
  },options);
  dialog.addEventListener('scroll',() => close(),options);
  window.addEventListener('resize',() => close(),options);
  dialog.addEventListener('close',() => controller.abort(),{...options,once:true});
  return close;
}

function plannerScheduleFields(entry = {}, kind = null) {
  const recurrence = entry.recurrence === 'pending' ? (kind === 'task' ? 'once' : 'weekly') : entry.recurrence || (kind === 'habit' ? 'weekly' : 'once');
  const start = entry.start_date || S.date || today(), rule = plannerRule(entry);
  const days = entry.recurrence !== 'pending' && Array.isArray(entry.schedule_days) ? entry.schedule_days : [dayNum(start)];
  const frequency = recurrence === 'once' ? 'weekly' : recurrence;
  return `<div class="planner-schedule" ${entry.recurrence === 'pending' ? 'hidden' : ''} ${kind ? 'data-quick-schedule' : ''} ${kind && recurrence !== 'once' && kind === 'task' ? 'data-legacy-repeat' : ''}>
    ${kind ? '' : `<fieldset class="planner-options"><legend>${t('planner_when')}</legend><label><input type="radio" name="schedule_mode" value="once" ${recurrence === 'once' ? 'checked' : ''}><span>${t('planner_once')}</span></label><label><input type="radio" name="schedule_mode" value="repeat" ${recurrence !== 'once' ? 'checked' : ''}><span>${t('planner_repeat')}</span></label></fieldset>`}
    <input type="hidden" name="recurrence" value="${recurrence}"><input type="hidden" name="recurrence_rule" value="">
    <div data-repeat-fields>
      <fieldset class="planner-frequency"><legend>${t('planner_frequency')}</legend><div>${['yearly','monthly','weekly','daily'].map(v => `<label><input type="radio" name="repeat_frequency" value="${v}" ${frequency === v ? 'checked' : ''}><span>${t('planner_'+v)}</span></label>`).join('')}</div></fieldset>
      <div data-week-fields>${daysField(days)}<button class="text-btn planner-weekdays" type="button" data-select-weekdays>${t('planner_weekdays')}</button></div>
      <div data-year-fields>
        ${selectField('month_preset','planner_month_spacing',[[0,t('planner_choose_months')],...[1,2,3,4,6,12].map(n=>[n,plannerMonthInterval(n)])],0)}
        ${plannerChoices('rule_months','planner_months',Array.from({length:12},(_,i)=>[i+1,fmt(`2026-${String(i+1).padStart(2,'0')}-01`,{month:'short'})]),rule.months || [Number(start.slice(5,7))],'planner-month-choices')}
      </div>
      <div data-month-interval>${selectField('rule_interval','planner_month_spacing',Array.from({length:12},(_,i)=>[i+1,plannerMonthInterval(i+1)]),rule.interval || 1)}</div>
      <div data-month-fields>
        <fieldset class="planner-month-mode"><legend>${t('planner_month_pattern')}</legend><div>${['dates','weekdays'].map(v => `<label><input type="radio" name="month_mode" value="${v}" ${(rule.month_mode || 'dates') === v ? 'checked' : ''}><span>${t('planner_month_'+v)}</span></label>`).join('')}</div></fieldset>
        <div data-month-dates>${plannerMonthDates(start,rule.month_days || [Number(start.slice(8))])}<p class="field-help">${t('planner_short_month')}</p></div>
        <div data-month-weekdays>${plannerChoices('rule_positions','planner_which_weeks',[1,2,3,4,5,-1].map(n=>[n,t('planner_position_'+n)]),rule.positions || [Math.ceil(Number(start.slice(8))/7)],'planner-position-choices')}${plannerChoices('rule_weekdays','days',[1,2,3,4,5,6,7].map(n=>[n,dayLabel(n)]),rule.weekdays || [dayNum(start)],'planner-weekday-choices')}</div>
      </div>
    </div>
    <fieldset class="planner-date-range"><legend>${t('planner_start')}</legend><div class="form-grid">${plannerScheduleField('start_date','start_date','date',start,{required:true,min:'1000-01-01',max:'9998-12-31'})}${plannerScheduleField('scheduled_time','planner_start_time','time',entry.scheduled_time?.slice(0,5) || '')}</div></fieldset>
    <fieldset class="planner-date-range"><legend>${t('planner_finish')}</legend><div class="form-grid">${plannerScheduleField('end_date','planner_end_date','date',entry.end_date || '',{min:start,max:'9998-12-31'})}${plannerScheduleField('end_time','planner_end_time','time',entry.end_time?.slice(0,5) || '')}</div></fieldset>
  </div>`;
}

function plannerPendingField(entry = {}) {
  return `<label class="planner-pending-option"><input type="checkbox" data-planner-pending ${entry.recurrence === 'pending' ? 'checked' : ''}><span><strong>${t('planner_pending')}</strong><small>${t('planner_pending_hint')}</small></span></label>`;
}

function bindPlannerSchedule(form) {
  const schedule = $('.planner-schedule',form), closePicker = bindPlannerPickers(form);
  const sync = () => {
    const pending = !!$('[data-planner-pending]',form)?.checked;
    if (pending) closePicker();
    schedule.hidden = pending;
    $$('input,select,button',schedule).forEach(input => { input.disabled = pending && !['recurrence','recurrence_rule'].includes(input.name); });
    const quick = schedule.hasAttribute('data-quick-schedule');
    const repeat = quick ? ($('[name=kind]:checked',form)?.value === 'habit' || schedule.hasAttribute('data-legacy-repeat')) : $('[name=schedule_mode]:checked',form).value === 'repeat';
    const frequency = $('[name=repeat_frequency]:checked',form).value;
    const monthMode = $('[name=month_mode]:checked',form).value;
    $('[name=recurrence]',form).value = pending ? 'pending' : repeat ? frequency : 'once';
    const visible = {repeat:repeat,week:repeat && frequency === 'weekly',year:repeat && frequency === 'yearly',month:repeat && ['monthly','yearly'].includes(frequency)};
    for (const [section,show] of Object.entries(visible)) $(`[data-${section}-fields]`,form).hidden = !show;
    $('[data-month-interval]',form).hidden = !repeat || frequency !== 'monthly';
    $('[data-month-dates]',form).hidden = monthMode !== 'dates';
    $('[data-month-weekdays]',form).hidden = monthMode !== 'weekdays';
    $('[name=end_date]',form).min = $('[name=start_date]',form).value;
    const selected = name => $$(`[name=${name}]:checked`,form).map(input=>Number(input.value));
    const rule = visible.month ? {month_mode:monthMode,...(monthMode === 'dates' ? {month_days:selected('rule_month_days')} : {positions:selected('rule_positions'),weekdays:selected('rule_weekdays')}),...(frequency === 'yearly' ? {months:selected('rule_months')} : {interval:Number($('[name=rule_interval]',form).value)})} : null;
    $('[name=recurrence_rule]',form).value = JSON.stringify(pending ? null : rule);
  };
  form.addEventListener('change',event => {
    if (event.target.closest('[data-planner-picker-panel]')) return;
    if (event.target.name === 'start_date' && event.target.value && event.target.validity.valid) {
      const selected = $$('[name=rule_month_days]:checked',form).map(input=>Number(input.value));
      $('.planner-number-choices',form).outerHTML = plannerMonthDates(event.target.value,selected);
    }
    if (event.target.name === 'month_preset' && Number(event.target.value)) {
      const interval = Number(event.target.value), startMonth = Number($('[name=start_date]',form).value.slice(5,7));
      $$('[name=rule_months]',form).forEach(input => { input.checked = ((Number(input.value)-startMonth+12)%12)%interval === 0; });
    }
    if (event.target.name === 'rule_months') $('[name=month_preset]',form).value = '0';
    sync();
  });
  $('[data-select-weekdays]',form).addEventListener('click',()=>{
    $$('[name=schedule_days]',form).forEach(input=>{input.checked=Number(input.value)<=5;}); sync();
  });
  sync();
  return sync;
}

function plannerForm(entry = null, defaults = {}) {
  const value = entry || defaults, kind = entry?.kind || defaults.kind || 'task';
  const canDelete = entry && (kind === 'task' || entry.permission === 'owner');
  const selectionsAvailable = S.data.calendar?.selections_available !== false;
  openModal(entry ? 'planner_edit' : 'planner_add', `<form id="planner-form">
    ${entry ? `<input type="hidden" name="id" value="${entry.id}">` : ''}
    ${field('name','planner_kind','text',value.name || '',{required:true,maxlength:190})}
    <fieldset class="planner-kind"><legend>${t('planner_activity_type')}</legend><div>${['habit','task'].map(v=>`<label><input type="radio" name="kind" value="${v}" ${v === kind ? 'checked' : ''} ${entry ? 'disabled' : ''}><span>${icon(v === 'habit' ? 'habits' : 'calendar')}<strong>${t('planner_'+v)}</strong><small>${t('planner_'+v+'_hint')}</small></span></label>`).join('')}</div></fieldset>
    ${plannerCategoryFields(value,!!entry)}
    ${goalPicker({...value,kind})}
    ${selectionsAvailable ? relationshipPicker(value.relationship_ids) : `<p class="field-help">${t('planner_selections_setup')}</p>`}
    ${activityPriorityFields(value)}
    ${plannerPendingField(value)}
    ${plannerScheduleFields(value,entry && kind === 'habit' && entry.recurrence === 'once' ? null : kind)}
    ${habitExceptionsFields(value)}
    <details class="planner-description" ${value.description ? 'open' : ''}><summary>${t('planner_optional_description')}</summary>${textarea('description','description',value.description || '')}</details>
    ${entry?.recurrence && !['once','pending'].includes(entry.recurrence) ? `<p class="field-help">${t('planner_edit_series')}</p>` : ''}
    ${formFooter('save',canDelete ? `<button type="button" class="text-btn danger" data-action="${kind === 'habit' ? 'planner-delete-habit' : 'planner-delete'}" data-id="${entry.id}">${icon('trash')}${t(kind === 'habit' ? 'planner_delete_habit' : 'planner_delete_task')}</button>` : '')}
  </form>`,true);
  $('#modal').classList.add('planner-dialog');
  const form = $('#planner-form');
  bindActivityPriority(form);
  bindPlannerSchedule(form);
  bindHabitExceptions(form);
  bindActivityPickers(form);
  bindPlannerCategories(form,value);
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    const submit=$('[type=submit]',form), errorBox=$('.form-error',form);
    if (submit.disabled) return;
    errorBox.textContent=''; submit.disabled=true;
    const fields=new FormData(form), data=Object.fromEntries(fields);
    Object.assign(data,activityPriorityData(form));
    data.kind=entry?.kind || data.kind;
    data.schedule_days=fields.getAll('schedule_days').map(Number);
    data.goal_ids=fields.getAll('goal_ids').map(Number);
    const choices = activityChecked($('[data-activity-picker=category_choices]',form)).map(input => input.value);
    if (data.kind === 'habit' || !selectionsAvailable) {
      data.category_choice = choices[0] || (data.kind === 'habit' ? 'default' : 'none');
      delete data.category_choices;
      delete data.relationship_ids;
    } else {
      data.category_choices = choices;
      data.relationship_ids = fields.getAll('relationship_ids').map(Number);
    }
    data.recurrence_rule=JSON.parse(data.recurrence_rule);
    if (entry?.kind === 'habit') for (const key of ['routine_id','goal','unit','section']) data[key]=entry[key];
    // Existing activities keep their link even if the original node or card was removed.
    const source=!entry ? defaults : null;
    if (source?.source_diagram_id) { data.source_diagram_id=source.source_diagram_id; data.source_node_key=source.source_node_key; }
    if (source?.source_item_id) { data.source_item_id=source.source_item_id; data.source_card_key=source.source_card_key; }
    try {
      Object.assign(data,habitExceptionsData(form));
      if (data.recurrence === 'weekly' && !data.schedule_days.length) throw new Error(t('error_schedule'));
      if (data.recurrence_rule && Object.values(data.recurrence_rule).some(v=>Array.isArray(v) && !v.length)) throw new Error(t('error_planner_selection'));
      if ((S.view === 'mindspaces' || S.sharedWorkspace) && !await pageControllers.home.mindspace.flush()) throw new Error(t('error_server'));
      await ajaxRequest.makeRequest('saveCalendarEntry',data,{},false);
      closeModal(); await refresh(); toast(t('planner_saved'));
    } catch(error) { if(form.isConnected) errorBox.textContent=error.message; else toast(error.message,true); }
    finally { submit.disabled=false; }
  });
}

function plannerTime(entry) {
  return (entry.scheduled_time || entry.end_time || '').slice(0,5);
}

function plannerEntries(date) {
  const habits = due(date).map(h => ({...h, kind:'habit', completed:done(h,date)}));
  const tasks = (S.data.calendar?.tasks || []).filter(task => scheduled(task,date)).map(task => ({...task,kind:'task',completed:(S.data.calendar.completions || []).some(c => Number(c.task_id) === Number(task.id) && c.completed_on === date)}));
  const entries = [...habits,...tasks].sort((a,b) => plannerTime(a).localeCompare(plannerTime(b)) || a.name.localeCompare(b.name));
  const saved = S.data.calendar?.orders?.[date], times = S.data.calendar?.order_times?.[date];
  if (!Array.isArray(saved) || !saved.length) return entries;

  // Keep confirmed moves. Insert new and rescheduled activities by time, even on a manually ordered day.
  const remaining = new Map(entries.map(entry => [plannerEntryKey(entry),entry])), placed = [];
  saved.forEach((key,index) => {
    const entry = remaining.get(key);
    if (!entry || (times && times[index] !== plannerTime(entry))) return;
    placed.push(entry);
    remaining.delete(key);
  });
  if (!placed.length) return entries;
  // Legacy orders have no schedule snapshot. Keep ties and untimed slots, but use today's hours.
  if (!times) {
    const timed = placed.filter(plannerTime).sort((a,b) => plannerTime(a).localeCompare(plannerTime(b)));
    let index = 0;
    placed.forEach((entry,i) => { if (plannerTime(entry)) placed[i] = timed[index++]; });
  }
  if (!remaining.size) return placed;
  const additions = [], untimed = [];
  for (const entry of remaining.values()) (plannerTime(entry) ? additions : untimed).push(entry);
  if (untimed.length) {
    const last = placed.findLastIndex(entry => !plannerTime(entry));
    placed.splice(last < 0 ? placed.length : last+1,0,...untimed);
  }
  const result = [];
  let next = 0;
  for (const entry of placed) {
    while (next < additions.length && plannerTime(additions[next]) < plannerTime(entry)) {
      result.push(additions[next++]);
    }
    result.push(entry);
  }
  return result.concat(additions.slice(next));
}

function plannerEntryKey(entry) { return `${entry.kind}:${entry.id}${entry.unfinished_date ? ':'+entry.unfinished_date : ''}`; }

const PLANNER_UNFINISHED_CATEGORY = 'unfinished';
const PLANNER_UNFINISHED_COLOR = '#B77943';
const PLANNER_FILTER_TABS = {categories:'categories',goals:'goals_label',relationships:'planner_relationships'};

// Keep the original occurrence date so completing an overdue task records the right day.
function plannerUnfinishedEntries() {
  const cutoff = today(), entries = [];
  const completed = new Set((S.data.calendar?.completions || []).map(c => `${Number(c.task_id)}:${c.completed_on}`));
  for (const task of S.data.calendar?.tasks || []) {
    if (!task.start_date || task.start_date >= cutoff || task.recurrence === 'pending') continue;
    const last = task.recurrence === 'once' ? task.start_date : [task.end_date || cutoff,shift(cutoff,-1)].sort()[0];
    for (let date = task.start_date; date <= last; date = shift(date,1)) {
      if (scheduled(task,date) && !completed.has(`${Number(task.id)}:${date}`)) entries.push({...task,kind:'task',completed:false,unfinished_date:date});
    }
  }
  return entries.sort((a,b) => a.unfinished_date.localeCompare(b.unfinished_date)
    || (a.scheduled_time || '').localeCompare(b.scheduled_time || '') || a.name.localeCompare(b.name));
}

function plannerSheetEntries(date) {
  return [...plannerEntries(date),...(date === today() ? plannerUnfinishedEntries() : [])];
}

function plannerMove(keys, source, target, after = false) {
  if (source === target || !keys.includes(source) || !keys.includes(target)) return keys;
  const moving = [...keys];
  moving.splice(moving.indexOf(source),1);
  moving.splice(moving.indexOf(target) + Number(after),0,source);
  return moving;
}

// Reorder the visible entries in their existing slots, preserving every hidden category.
function plannerMovedOrder(entries, visible, source, target, after = false) {
  const keys = entries.map(plannerEntryKey), selected = new Set(visible);
  const moving = plannerMove(keys.filter(key => selected.has(key)),source,target,after);
  let index = 0;
  return keys.map(key => selected.has(key) ? moving[index++] : key);
}

// Only warn about newly inverted pairs, never about an earlier confirmed exception.
function plannerTimeConflict(entries, order) {
  const positions = new Map(order.map((key,index) => [key,index]));
  let hiddenConflict = null;
  // Check the slots crossed by each displaced row, including any fixed, hidden rows.
  for (const [from,entry] of entries.entries()) {
    const to = positions.get(plannerEntryKey(entry)), time = plannerTime(entry);
    if (!time || from === to) continue;
    for (let i = Math.min(from,to); i <= Math.max(from,to); i++) {
      const other = entries[i], otherTime = plannerTime(other);
      if (!otherTime || time === otherTime) continue;
      const otherPosition = positions.get(plannerEntryKey(other));
      let pair;
      if (from < i && to > otherPosition && time < otherTime) pair = {earlier:entry,later:other};
      else if (from > i && to < otherPosition && time > otherTime) pair = {earlier:other,later:entry};
      else continue;
      // Prefer the activities the user can see over an intervening hidden time.
      if (!S.plannerHiddenCategories.includes(plannerCategoryKey(other))) return pair;
      hiddenConflict ||= pair;
    }
  }
  return hiddenConflict;
}

let plannerColorCache = {signature:'', colors:new Map()};
function plannerCategoryColors() {
  const categories = new Map([...(S.data.category_catalog || []),...(S.data.categories || [])].map(category => [String(Number(category.id)),category.color]));
  for (const entry of [...(S.data.calendar?.tasks || []),...(S.data.habits || [])]) {
    for (const key of activityCategoryKeys(entry)) if (!categories.has(key)) categories.set(key,entry.color);
  }
  const entries = [...categories].sort(([a],[b]) => a === 'none' ? -1 : b === 'none' ? 1 : a.localeCompare(b,'en',{numeric:true}));
  const signature = JSON.stringify(entries);
  if (plannerColorCache.signature === signature) return plannerColorCache.colors;
  const colors = plannerFilterColors(entries);
  plannerColorCache = {signature,colors};
  return colors;
}

function plannerFilterColors(entries) {
  const normalize = color => /^#[0-9a-f]{6}$/i.test(color || '') ? color.toUpperCase() : null;
  const reserved = new Set(entries.map(([,color]) => normalize(color))), used = new Set(['#87947A',PLANNER_UNFINISHED_COLOR]);
  const palette = ['#C75B7A','#498FB5','#E0A33F','#6AA56B','#9270BE','#DA7950','#42A59E','#BD6AA4','#889C41','#657EC5','#B58554','#499C81'];
  const colors = new Map(); let next = 0;
  const generated = index => {
    const hue = (index * 137.508) % 360, saturation = .58 + (Math.floor(index / 360) % 4) * .08, light = .52 + (Math.floor(index / 1440) % 4) * .06;
    const channel = n => { const k = (n + hue / 30) % 12; return Math.round(255 * (light - saturation * Math.min(light,1-light) * Math.max(-1,Math.min(k-3,9-k,1)))).toString(16).padStart(2,'0'); };
    return `#${channel(0)}${channel(8)}${channel(4)}`.toUpperCase();
  };
  for (const [key,preferred] of entries) {
    let color = normalize(preferred);
    if (!color || used.has(color)) {
      do { color = next < palette.length ? palette[next] : generated(next - palette.length); next++; }
      while (used.has(color) || reserved.has(color));
    }
    colors.set(key,color); used.add(color);
  }
  return colors;
}

function plannerCategoryName(entry,key) {
  const category = [...(S.data.categories || []),...(S.data.category_catalog || [])].find(item => String(item.id) === key);
  // Shared habits carry their category name and color even outside the personal catalog.
  return (category ? categoryName(category) : habitCategory(entry)) || t('planner_no_category');
}

function plannerEntryCategory(entry, key = activityCategoryKeys(entry)[0]) {
  return {
    name:plannerCategoryName(entry,key),
    color:plannerCategoryColors().get(key) || '#B8A4D4',
  };
}

function plannerEntryColor(entry) {
  return plannerEntryCategory(entry).color;
}

// Keep the palette stable across dates and resolve each activity's links once per data snapshot.
let plannerLinkedCache;
function plannerLinkedCatalog(tab = S.plannerFilterTab) {
  const goals = tab === 'goals';
  const items = goals ? S.data.goals?.items : S.data.life?.profiles;
  const links = S.data.goals?.links;
  const cache = plannerLinkedCache;
  if (cache && cache.tab === tab && cache.items === items && cache.count === items?.length
    && cache.links === links && cache.language === S.language) return cache;
  const options = new Map();
  for (const item of items || []) {
    if (!goals && (item.permission !== 'owner' || item.category_key !== 'relationship' || item.profile_kind === 'group')) continue;
    options.set(String(goals ? item.id : item.item_id),{name:item.name});
  }
  const colors = plannerFilterColors([...options.keys()].sort((a,b) => a-b).map(key => [key,null]));
  for (const [key,color] of colors) options.get(key).color = color;
  options.set('none',{name:t(goals ? 'planner_no_goal' : 'planner_no_relationship'),color:'#87947A'});
  plannerLinkedCache = {tab,items,count:items?.length,links,language:S.language,options,goalsByEntry:new Map()};
  return plannerLinkedCache;
}

function plannerFilterKeys(entry,tab = S.plannerFilterTab) {
  if (tab === 'categories') return activityCategoryKeys(entry);
  const {options,goalsByEntry} = plannerLinkedCatalog(tab);
  let ids = entry.relationship_ids || [];
  if (tab === 'goals') {
    const key = `${entry.kind || 'task'}:${entry.id}`;
    if (!goalsByEntry.has(key)) goalsByEntry.set(key,goalIdsForEntry(entry.kind ? entry : {...entry,kind:'task'}));
    ids = goalsByEntry.get(key);
  }
  const keys = ids.map(String).filter(key => options.has(key));
  return keys.length ? keys : ['none'];
}

function plannerFilterOption(entry,key,tab = S.plannerFilterTab) {
  return tab === 'categories' ? plannerEntryCategory(entry,key) : plannerLinkedCatalog(tab).options.get(key);
}

function plannerCategoryKey(entry) {
  // Keep one row and use the first visible option for its marker and group.
  const keys = plannerFilterKeys(entry);
  return keys.find(key => !S.plannerHiddenCategories.includes(key)) || keys[0];
}

function plannerCategoryStorageKey(tab = S.plannerFilterTab) {
  // Preserve the original key for existing category selections.
  const base = `planner-category-selection:${new URL(location.href).pathname}:${S.user.id}`;
  return tab === 'categories' ? base : base+':'+tab;
}

function restorePlannerCategorySelection(tab) {
  if (!tab && S.user) {
    try { tab = localStorage.getItem(plannerCategoryStorageKey('categories')+':tab'); } catch {}
  }
  S.plannerFilterTab = Object.hasOwn(PLANNER_FILTER_TABS,tab) ? tab : 'categories';
  const read = (suffix, pattern = /^(?:none|unfinished|[1-9][0-9]*)$/) => {
    if (!S.user) return [];
    try {
      const saved = JSON.parse(localStorage.getItem(plannerCategoryStorageKey()+suffix) || '[]');
      if (Array.isArray(saved)) return [...new Set(saved.filter(key => typeof key === 'string' && pattern.test(key)))];
    } catch {}
    return [];
  };
  S.plannerHiddenCategories = read('');
  S.plannerCategoryOrder = read(':order');
  S.plannerGroupOrder = read(':groups');
  S.plannerManualDays = read(':manual-days', /^\d{4}-\d{2}-\d{2}$/);
}

function savePlannerCategorySelection() {
  if (!S.user) return;
  try {
    const key = plannerCategoryStorageKey();
    localStorage.setItem(key, JSON.stringify(S.plannerHiddenCategories));
    localStorage.setItem(key+':order', JSON.stringify(S.plannerCategoryOrder));
    localStorage.setItem(key+':groups', JSON.stringify(S.plannerGroupOrder));
    localStorage.setItem(key+':manual-days', JSON.stringify(S.plannerManualDays));
  } catch {}
}

function plannerCategoryRanks(keys) {
  const ranks = new Map(keys.map((key,index) => [key,index]));
  return key => ranks.get(key) ?? keys.length;
}

function plannerFilterCategories(entries = plannerSheetEntries(S.date), date = S.date) {
  const categories = new Map();
  // Use the unfiltered sheet so a deselected option can be enabled again.
  for (const entry of entries) {
    for (const key of plannerFilterKeys(entry)) {
      if (!categories.has(key)) categories.set(key,{...plannerFilterOption(entry,key)});
      if (!entry.unfinished_date && !plannerTime(entry)) categories.get(key).hasUntimed = true;
    }
  }
  if (S.plannerFilterTab === 'categories' && date === today()) categories.set(PLANNER_UNFINISHED_CATEGORY,{name:t('planner_unfinished'),color:PLANNER_UNFINISHED_COLOR});
  const rank = plannerCategoryRanks(S.plannerCategoryOrder);
  return [...categories].map(([key,category]) => ({key,...category})).sort((a,b) => rank(a.key)-rank(b.key) || a.name.localeCompare(b.name,S.language));
}

function plannerGroupKeys(categories) {
  // Activating a filter should not make its button jump under the pointer.
  const rank = plannerCategoryRanks(S.plannerGroupOrder);
  return categories.map(category => category.key).sort((a,b) => rank(a)-rank(b));
}

function plannerRegroup(keys) {
  S.plannerGroupOrder = keys;
  S.plannerManualDays = S.plannerManualDays.filter(day => day !== S.date);
}

function plannerGroupedEntries(date, entries) {
  // Manual moves between groups last until the user explicitly regroups the sheet.
  if (S.plannerManualDays.includes(date) && S.data.calendar?.orders?.[date]?.length) return entries;
  const grouped = entry => !entry.unfinished_date && !plannerTime(entry) && !S.plannerHiddenCategories.includes(plannerCategoryKey(entry));
  const untimed = entries.filter(grouped);
  if (untimed.length < 2) return entries;
  const rank = plannerCategoryRanks(plannerGroupKeys(plannerFilterCategories(untimed,date)));
  untimed.sort((a,b) => rank(plannerCategoryKey(a))-rank(plannerCategoryKey(b)));
  let index = 0;
  return entries.map(entry => grouped(entry) ? untimed[index++] : entry);
}

function plannerNoteEntries(date) {
  // An overdue occurrence belongs to both filters, but occupies only one row.
  return plannerGroupedEntries(date,plannerSheetEntries(date)).filter(entry => !S.plannerHiddenCategories.includes(plannerCategoryKey(entry))
    || (S.plannerFilterTab === 'categories' && entry.unfinished_date && !S.plannerHiddenCategories.includes(PLANNER_UNFINISHED_CATEGORY)));
}

function plannerFlagIcon() {
  return '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="flag-cloth" d="M5 4c5-3 9 3 14 0v10c-5 3-9-3-14 0Z"/><path class="flag-pole" d="M5 3v18"/></svg>';
}

function plannerFilterIcon(tab = S.plannerFilterTab) {
  if (tab === 'goals') return icon('goals');
  if (tab === 'relationships') return icon('profile');
  return plannerFlagIcon();
}

function plannerFilterTabs() {
  return `<div class="planner-filter-tabs" role="tablist" aria-label="${esc(t('planner_filter_by'))}">
    ${Object.entries(PLANNER_FILTER_TABS).map(([tab,label]) => {
      const active = S.plannerFilterTab === tab;
      return `<button type="button" role="tab" id="planner-filter-${tab}" data-action="planner-filter-tab" data-filter-tab="${tab}" aria-selected="${active}" aria-controls="planner-filter-panel" tabindex="${active ? 0 : -1}">${esc(t(label))}</button>`;
    }).join('')}
  </div>`;
}

function plannerCategoryFilters() {
  const categories = plannerFilterCategories();
  const arrow = direction => `<button type="button" class="planner-category-scroll" data-action="planner-categories-${direction}" aria-label="${esc(t(`planner_categories_${direction}`))}" aria-controls="planner-category-filters" hidden disabled>${icon('chevron',direction === 'left' ? 'flip' : '')}</button>`;
  const grip = categories.length > 1 ? `<span class="planner-category-grip" aria-hidden="true" title="${esc(t('planner_category_drag_hint'))}">⠿</span>` : '';
  return `<div class="planner-category-bar" id="planner-filter-panel" role="tabpanel" aria-labelledby="planner-filter-${S.plannerFilterTab}">${arrow('left')}<div class="planner-category-filters" id="planner-category-filters">
    ${categories.map(category => `<button type="button" class="planner-category-filter" data-action="planner-filter-category" data-category="${category.key}" style="--planner-color:${category.color}" aria-pressed="${!S.plannerHiddenCategories.includes(category.key)}" aria-controls="planner-note-entries" aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight" title="${esc(category.name)}">${category.key === PLANNER_UNFINISHED_CATEGORY ? icon('clock') : plannerFilterIcon()}<span class="planner-category-name">${esc(category.name)}</span>${grip}</button>`).join('')}
    </div>${arrow('right')}</div>`;
}

function plannerDiagramSource(entry, diagrams = S.data.diagrams || []) {
  if (S.sharedWorkspace || entry?.kind !== 'task' || !entry.source_diagram_id || !entry.source_node_key) return null;
  const diagram = diagrams.find(item => Number(item.id) === Number(entry.source_diagram_id));
  const node = diagram?.nodes?.find(item => item.id === entry.source_node_key);
  return node ? {diagram,node} : null;
}

function plannerDiagramReturn(entry, measure = false) {
  const source = plannerDiagramSource(entry);
  if (!source) return '';
  // Reserve the same width while measuring names for the daily sheet pagination.
  if (measure) return '<span class="planner-diagram-return" aria-hidden="true"></span>';
  const {diagram,node} = source, topic = node.text || t('diagram_link_untitled');
  const label = t('diagram_link_return_to', {name:`${diagram.name} · ${topic}`});
  const details = [{diagram:diagram.name,topic}];
  return `<span class="planner-diagram-return"><button type="button" class="diagram-topic-link" data-action="planner-open-diagram" data-id="${Number(entry.id)}"
    data-topic-link-details="${esc(JSON.stringify(details))}" aria-label="${esc(label)}">
    <span class="diagram-link-direction" aria-hidden="true">←</span></button></span>`;
}

function plannerPendingCheck(entry, group = 'category') {
  const checked = !!entry.pending_completed_on;
  return `<button type="button" class="planner-pending-check" role="checkbox" id="pending-check-${entry.id}-${group}"
    data-action="planner-complete" data-pending="true" data-id="${entry.id}" aria-checked="${checked}"
    aria-label="${esc(t('planner_pending_check',{name:entry.name}))}" title="${esc(t(checked ? 'planner_pending_undo' : 'planner_pending_done'))}">
    <span>${checked ? icon('check') : ''}</span></button>`;
}

function plannerEntry(entry, date, compact = false) {
  const isHabit = entry.kind === 'habit', color = plannerEntryColor(entry);
  const pending = !isHabit && entry.recurrence === 'pending';
  const completed = pending ? !!entry.pending_completed_on : entry.completed;
  return `<article class="planner-entry ${completed ? 'is-done' : ''} ${isHabit ? 'is-habit' : 'is-task'} ${compact ? 'compact' : ''}" style="--planner-color:${color}">
    ${pending ? plannerPendingCheck(entry) : compact ? '' : `<button class="planner-check" data-action="${isHabit ? 'toggle-habit' : 'planner-complete'}" data-id="${entry.id}" data-date="${date}" aria-label="${esc(t('record_progress') + ': ' + entry.name)}" aria-pressed="${entry.completed}" ${date > today() ? 'disabled' : ''}>${entry.completed ? icon('check') : ''}</button>`}
    <button class="planner-entry-content" data-action="${isHabit ? (entry.permission === 'owner' ? 'planner-edit-habit' : 'habit-detail') : 'planner-edit'}" data-id="${entry.id}" data-date="${date}"><strong>${esc(entry.name)}</strong><span>${entry.scheduled_time ? entry.scheduled_time.slice(0,5) + ' · ' : ''}${t('planner_'+entry.kind)}</span></button>${plannerDiagramReturn(entry)}${activityPriorityFlags(entry)}${isHabit && !compact ? habitSkipButton(entry,date) : ''}
  </article>`;
}

const PLANNER_NOTE_LINES = 15;

// A long name consumes as many ruled lines as it needs, without splitting a task between pages.
function plannerNotePages(entries, lineCounts = []) {
  const pages = [[]]; let used = 0;
  entries.forEach((entry,index) => {
    const lines = Math.min(PLANNER_NOTE_LINES,Math.max(1,lineCounts[index] || 1));
    if (used + lines > PLANNER_NOTE_LINES) { pages.push([]); used = 0; }
    pages[pages.length-1].push({entry,lines,number:index+1}); used += lines;
  });
  return pages;
}

function plannerNoteTurn(date, page, pageCount, direction) {
  if (direction > 0 && page + 1 < pageCount) return {date,page:page+1};
  if (direction < 0 && page > 0) return {date,page:page-1};
  const next = shift(date,direction);
  if (next < '1000-01-01' || next > '9998-12-31') return {date,page};
  return {date:next,page:direction < 0 ? -1 : 0};
}

function plannerNoteSchedule(entry, measure = false) {
  const start = entry.scheduled_time?.slice(0,5) || '', end = entry.end_time?.slice(0,5) || '';
  const hours = start && end ? `${start}–${end}` : start || (end ? `→ ${end}` : '');
  const unfinished = entry.unfinished_date ? t('planner_unfinished') : '';
  const summary = unfinished ? `<span class="planner-unfinished-indicator" role="img" aria-label="${esc(unfinished)}" title="${esc(unfinished)}">${icon('clock')}</span> ${esc(fmt(entry.unfinished_date,{day:'numeric',month:'short',year:'numeric'}))}` : hours ? esc(hours) : icon('clock');
  if (measure) return `<span class="planner-note-schedule"><span class="planner-note-time">${summary}</span></span>`;
  const tooltipId = `planner-schedule-${plannerEntryKey(entry).replaceAll(':','-')}`;
  const detail = (date,time) => [date ? fmt(date,{day:'numeric',month:'short',year:'numeric'}) : t('planner_no_date'),time || t('planner_untimed')].join(' · ');
  const finish = entry.end_date || end ? detail(entry.end_date,end) : t('planner_no_end');
  return `<span class="planner-note-schedule">
    <button type="button" class="planner-note-time" data-action="planner-schedule-details" aria-label="${esc((unfinished ? unfinished + '. ' : '') + t('planner_schedule_details',{name:entry.name}))}" aria-describedby="${tooltipId}">${summary}</button>
    <span class="planner-note-schedule-tooltip" role="tooltip" id="${tooltipId}"><span><strong>${esc(t('planner_start'))}</strong><span>${esc(detail(entry.unfinished_date || entry.start_date,start))}</span></span><span><strong>${esc(t('planner_finish'))}</strong><span>${esc(finish)}</span></span></span>
  </span>`;
}

function plannerNoteRow(entry, date, lines = 1, measure = false, number = 1) {
  date = entry.unfinished_date || date;
  const isHabit = entry.kind === 'habit', key = plannerEntryKey(entry);
  const category = plannerFilterOption(entry,plannerCategoryKey(entry)), tooltipId = `planner-category-${key.replaceAll(':','-')}`;
  const keys = measure ? [] : plannerFilterKeys(entry);
  const names = keys.length < 2 ? category.name : keys.map(id =>
    S.plannerFilterTab === 'categories' ? plannerCategoryName(entry,id) : plannerFilterOption(entry,id).name).join(' · ');
  const label = S.plannerFilterTab === 'categories' ? 'category' : PLANNER_FILTER_TABS[S.plannerFilterTab];
  const edit = isHabit ? (entry.permission === 'owner' ? 'planner-edit-habit' : 'habit-detail') : 'planner-edit';
  const disabled = date > today() || (isHabit && entry.permission === 'viewer');
  return `<div class="planner-note-row ${entry.completed ? 'is-done' : ''}" ${entry.unfinished_date ? 'data-planner-unfinished' : ''} style="--planner-color:${category.color};--note-lines:${lines}" ${measure ? 'data-note-measure' : `data-note-entry="${key}"`}>
    <span class="planner-note-number">${number}</span>
    ${measure ? '<span class="planner-note-check"></span>' : `<button class="planner-note-check" data-action="${isHabit ? 'toggle-habit' : 'planner-complete'}" data-id="${entry.id}" data-date="${date}" aria-label="${esc(t('record_progress')+': '+entry.name)}" aria-pressed="${entry.completed}" ${disabled ? 'disabled' : ''}>${entry.completed ? icon('check') : ''}</button>`}
    <span class="planner-note-category">${measure ? '' : `<button type="button" class="planner-note-flag" aria-label="${esc(t(label))}" aria-describedby="${tooltipId}">${plannerFilterIcon()}</button><span class="planner-note-category-tooltip" role="tooltip" id="${tooltipId}">${esc(names)}</span>`}</span>
    ${measure ? `<span class="planner-note-name">${esc(entry.name)}</span>` : `<button class="planner-note-name" data-action="${edit}" data-id="${entry.id}" data-date="${date}" ${entry.unfinished_date ? '' : `title="${esc(t('planner_drag_hint'))}"`}>${esc(entry.name)}</button>`}
    ${plannerDiagramReturn(entry,measure)}
    ${plannerNoteSchedule(entry,measure)}
    ${activityPriorityFlags(entry,!measure)}
    ${isHabit ? habitSkipButton(entry,date,measure) : ''}
    ${measure || entry.unfinished_date ? '<span class="planner-drag-handle"></span>' : `<button type="button" class="planner-drag-handle" data-planner-drag aria-label="${esc(t('planner_reorder', {name:entry.name}))}" title="${esc(t('planner_drag_hint'))}"><span aria-hidden="true">⠿</span></button>`}
  </div>`;
}

function plannerNoteSheet() {
  const filters = plannerCategoryFilters(), entries = plannerNoteEntries(S.date);
  return `<button class="planner-note-back" data-action="planner-calendar-toggle" aria-label="${esc(t('planner_open_month'))}" title="${esc(t('planner_open_month'))}">${icon('chevron','flip')}</button>
    <time class="planner-note-date" datetime="${S.date}">${esc(fmt(S.date,{day:'numeric',month:'short',year:'numeric'}))}</time>
    <h2 class="planner-note-title" id="planner-note-title" tabindex="-1">${esc(t('planner_sheet_title'))}</h2>
    ${plannerFilterTabs()}
    ${filters}
    <div class="planner-note-lines" id="planner-note-entries" aria-live="polite" aria-label="${esc(fmt(S.date,{dateStyle:'full'}))}"></div>
    <div class="planner-note-measure" aria-hidden="true">${entries.map((entry,index) => plannerNoteRow(entry,S.date,1,true,index+1)).join('')}</div>
    <button class="planner-note-arrow previous" data-action="planner-note-prev" aria-label="${esc(t('planner_previous_sheet'))}">${icon('chevron','flip')}</button>
    <button class="planner-note-arrow next" data-action="planner-note-next" aria-label="${esc(t('planner_next_sheet'))}">${icon('chevron')}</button>
    <span class="planner-note-page" aria-live="polite"></span>`;
}

function plannerNoteMonth() {
  const first = (S.plannerMonth || S.date.slice(0,7))+'-01', start = monday(first);
  return `<button class="planner-note-back" data-action="planner-calendar-toggle" aria-label="${esc(t('planner_back_note'))}" title="${esc(t('planner_back_note'))}">${icon('chevron','flip')}</button>
    <button class="planner-note-today" data-action="today">${t('today')}</button>
    <h2 class="planner-note-title month-title" id="planner-note-title" tabindex="-1">${t('planner_month')}</h2>
    <div class="planner-note-calendar">
      <div class="planner-month-navigation">
        <button class="icon-btn" data-action="planner-month-prev" aria-label="${esc(t('previous'))}" ${first === '1000-01-01' ? 'disabled' : ''}>${icon('chevron','flip')}</button>
        <input type="month" id="planner-note-month" value="${first.slice(0,7)}" min="1000-01" max="9998-12" aria-label="${esc(t('select_date'))}">
        <button class="icon-btn" data-action="planner-month-next" aria-label="${esc(t('next'))}" ${first === '9998-12-01' ? 'disabled' : ''}>${icon('chevron')}</button>
      </div>
      <div class="planner-month-weekdays">${[1,2,3,4,5,6,7].map(n=>`<span>${esc(dayLabel(n))}</span>`).join('')}</div>
      <div class="planner-note-month-grid">${Array.from({length:42},(_,i)=>{
        const date = shift(start,i), count = plannerEntries(date).length;
        return `<button class="planner-month-date ${date.slice(0,7) !== first.slice(0,7) ? 'outside' : ''} ${date === S.date ? 'selected' : ''} ${date === today() ? 'is-today' : ''}" data-action="planner-note-date" data-date="${date}" aria-label="${esc(fmt(date,{dateStyle:'full'})+' · '+t('planner_count',{count}))}" ${date === today() ? 'aria-current="date"' : ''} ${date < '1000-01-01' || date > '9998-12-31' ? 'disabled' : ''}><span>${Number(date.slice(8))}</span>${count ? '<i aria-hidden="true"></i>' : ''}</button>`;
      }).join('')}</div>
    </div>`;
}

function calendarPage() {
  return renderTemplate('calendar', {
    skipped:skippedHabits(S.date).length ? `<button class="text-btn" data-action="habit-skipped-list" data-date="${S.date}">${t('habit_skipped_count',{count:skippedHabits(S.date).length})}</button>` : '',
    title:esc(t('calendar')), addLabel:t('planner_add'), addIcon:icon('plus'), todayLabel:t('today'),
    mode:S.plannerMode || 'note', content:S.plannerMode === 'month' ? plannerNoteMonth() : plannerNoteSheet(),
  });
}

function plannerPendingEntries() {
  return [
    ...(S.data.calendar?.tasks || []).map(entry => ({...entry,kind:'task'})),
    ...(S.data.habits || []).filter(entry => entry.status === 'active' && entry.permission !== 'viewer').map(entry => ({...entry,kind:'habit'})),
  ].filter(entry => entry.recurrence === 'pending').sort((a,b) => a.name.localeCompare(b.name,S.language));
}

function plannerPendingRow(entry, group) {
  const task = entry.kind === 'task', done = task && entry.pending_completed_on;
  const edit = task ? 'planner-edit' : entry.permission === 'owner' ? 'planner-edit-habit' : 'habit-detail';
  const caption = done ? t('planner_pending_completed',{date:fmt(done,{dateStyle:'medium'})}) : t('planner_'+entry.kind);
  return `<div class="planner-pending-row${done ? ' is-done' : ''}">
    ${task ? plannerPendingCheck(entry,group) : icon('habits')}
    <button type="button" class="planner-pending-entry" data-action="${edit}" data-id="${entry.id}">
      <span><strong>${esc(entry.name)}</strong><small>${esc(caption)}</small></span>${activityPriorityFlags(entry,false)}${icon('chevron')}
    </button>
  </div>`;
}

function plannerPendingsPage() {
  const groups = new Map();
  for (const entry of plannerPendingEntries()) {
    for (const key of activityCategoryKeys(entry)) {
      if (!groups.has(key)) groups.set(key,{key,...plannerEntryCategory(entry,key),entries:[]});
      groups.get(key).entries.push(entry);
    }
  }
  const add = `<button class="btn primary" data-action="planner-add" data-pending="true">${icon('plus')}${t('planner_add')}</button>`;
  return renderTemplate('pendings', {
    heading:heading(t('planner_pendings'),t('planner_pendings_intro'),add),
    content:groups.size ? [...groups.values()].sort((a,b) => a.name.localeCompare(b.name,S.language)).map(group => `<section class="planner-pending-group" style="--planner-color:${group.color}"><h2>${plannerFlagIcon()}<span>${esc(group.name)}</span><small>${group.entries.length}</small></h2><div class="planner-pending-list">${group.entries.map(entry => plannerPendingRow(entry,group.key)).join('')}</div></section>`).join('') : empty('planner_no_pendings','planner_no_pendings_hint',add),
  });
}

class CalendarPage extends PageController {
  constructor() {
    super(['date-prev','date-next','today','pick-date','calendar-date','planner-calendar-toggle','planner-month-prev','planner-month-next','planner-note-date','planner-note-prev','planner-note-next','planner-filter-tab','planner-filter-category','planner-categories-left','planner-categories-right','planner-schedule-details','planner-add','planner-edit','planner-delete','planner-delete-habit','planner-edit-habit','planner-complete','planner-open-diagram']);
    for (const type of ['pointerover','focusin']) document.addEventListener(type,event => {
      const schedule = event.target.closest?.('.planner-note-schedule');
      if (schedule && !schedule.contains(event.relatedTarget)) schedule.classList.remove('is-dismissed');
    });
    document.addEventListener('scroll',event => {
      if (event.target.matches?.('.planner-category-filters')) this.updateCategoryArrows();
    }, true);
    document.addEventListener('change',event => {
      if (event.target.id !== 'planner-note-month' || !/^\d{4}-\d{2}$/.test(event.target.value) || !event.target.validity.valid) return;
      S.plannerMonth = event.target.value; render(); $('#planner-note-month')?.focus({preventScroll:true});
    });
    document.addEventListener('keydown',async event => {
      if (event.key === 'Escape' && this.drag) { event.preventDefault(); this.cancelDrag(); return; }
      if (event.key === 'Escape') {
        $$('.planner-note-schedule').forEach(schedule => schedule.classList.add('is-dismissed'));
      }
      if (event.target.matches?.('.planner-filter-tabs [role=tab]') && ['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) {
        event.preventDefault();
        const tabs = $$('.planner-filter-tabs [role=tab]');
        const index = tabs.indexOf(event.target) + (event.key === 'ArrowRight' ? 1 : -1);
        const next = event.key === 'Home' ? tabs[0] : event.key === 'End' ? tabs.at(-1) : tabs[(index+tabs.length)%tabs.length];
        next.click();
        return;
      }
      const filter = event.target.closest?.('.planner-category-filter[data-category]');
      if (filter && event.altKey && ['ArrowLeft','ArrowRight'].includes(event.key)) {
        event.preventDefault();
        const right = event.key === 'ArrowRight', target = right ? filter.nextElementSibling : filter.previousElementSibling;
        if (target) this.reorderCategory(filter.dataset.category,target.dataset.category,right);
        return;
      }
      const row = event.target.closest?.('[data-note-entry]');
      if (row && !row.hasAttribute('data-planner-unfinished') && event.altKey && ['ArrowUp','ArrowDown'].includes(event.key)) {
        event.preventDefault();
        const entries = plannerNoteEntries(S.date).filter(entry => !entry.unfinished_date), keys = entries.map(plannerEntryKey), index = keys.indexOf(row.dataset.noteEntry);
        const target = keys[index + (event.key === 'ArrowUp' ? -1 : 1)];
        if (target) await this.reorder(row.dataset.noteEntry,target,event.key === 'ArrowDown');
        return;
      }
      if (event.target.matches?.('.planner-section-tabs [role=tab]') && ['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) {
        event.preventDefault();
        const views = Object.keys(plannerSections);
        const index = views.indexOf(S.view) + (event.key === 'ArrowRight' ? 1 : -1);
        const view = event.key === 'Home' ? views[0] : event.key === 'End' ? views.at(-1) : views[(index+views.length)%views.length];
        await navigate(view); $(`#planner-section-${view}`).focus(); return;
      }
    });
    document.addEventListener('pointerdown',event => {
      this.suppressClickUntil = 0;
      const focused = document.activeElement;
      if (focused?.matches('.planner-note-time') && !focused.closest('.planner-note-schedule').contains(event.target)) focused.blur();
      this.startDrag(event);
    });
    document.addEventListener('pointermove',event => this.moveDrag(event), {passive:false});
    document.addEventListener('pointerup',event => {
      if (!this.drag || event.pointerId !== this.drag.pointerId) return;
      const drag = this.drag;
      this.cancelDrag();
      if (!drag.started || !drag.target || drag.date !== S.date || drag.user !== S.user?.id) return;
      if (drag.category) this.reorderCategory(drag.key,drag.target,drag.after);
      else void this.reorder(drag.key,drag.target,drag.after);
    });
    document.addEventListener('pointercancel',event => { if (event.pointerId === this.drag?.pointerId) this.cancelDrag(); });
    document.addEventListener('click',event => {
      if (Date.now() < (this.suppressClickUntil || 0) && event.target.closest?.('.planner-note')) {
        event.preventDefault(); event.stopImmediatePropagation();
      }
    }, true);
  }

  unmount() {
    this.week?.unmount();
    this.week = null;
    this.cancelDrag();
    this.noteObserver?.disconnect();
    this.noteObserver = null;
    this.layoutNote = null;
  }

  isEditing() { return !!this.drag?.started || !!this.savingOrder || !!this.week?.isEditing(); }

  async openDiagramSource(id) {
    if (S.busy || S.sharedWorkspace || this.isEditing()) return;
    const userId = S.user?.id, view = S.view, date = S.date;
    S.busy = true;
    try {
      const data = await this.makeRequest('data');
      if (S.user?.id !== userId || S.view !== view || S.date !== date || S.sharedWorkspace) return;
      const task = data.calendar?.tasks.find(entry => Number(entry.id) === id);
      const source = plannerDiagramSource(task && {...task,kind:'task'}, data.diagrams || []);
      if (!source) throw new Error(t('error_planner_diagram_missing'));
      S.data = data;
      await pageControllers.home.openDiagram(source.diagram.id, source.node.id);
    } finally {
      if (S.user?.id === userId) S.busy = false;
    }
  }

  revealTask(id) {
    const key = `task:${Number(id)}`;
    const page = this.notePages?.findIndex(rows => rows.some(({entry}) => plannerEntryKey(entry) === key));
    if (!(page >= 0)) return;
    S.plannerPage = page;
    this.layoutNote?.();
    const row = $(`[data-note-entry="${key}"]`);
    row?.classList.add('is-linked-task');
    row?.querySelector('.planner-note-name')?.focus({preventScroll:true});
    row?.scrollIntoView({block:'nearest'});
  }

  updateCategoryArrows() {
    const bar = $('.planner-category-bar'), filters = $('.planner-category-filters');
    if (!bar || !filters) return;
    // Measure against the full bar before reserving room for the arrows.
    const overflow = filters.scrollWidth > bar.clientWidth + 1;
    bar.classList.toggle('is-overflowing',overflow);
    const left = $('[data-action="planner-categories-left"]',bar), right = $('[data-action="planner-categories-right"]',bar);
    left.hidden = left.disabled = !overflow || filters.scrollLeft <= 1;
    right.hidden = right.disabled = !overflow || filters.scrollLeft >= filters.scrollWidth - filters.clientWidth - 1;
    S.plannerCategoryScroll = filters.scrollLeft;
  }

  startDrag(event) {
    if (S.view !== 'calendar' || S.busy || this.savingOrder || event.button !== 0 || event.isPrimary === false) return;
    const filter = event.target.closest?.('.planner-category-filter');
    const row = filter || event.target.closest?.('.planner-note-name,[data-planner-drag]')?.closest('[data-note-entry]');
    if (!row || row.hasAttribute('data-planner-unfinished')) return;
    if (filter && !filter.querySelector('.planner-category-grip')) return;
    if (event.pointerType !== 'mouse' && !event.target.closest('[data-planner-drag],.planner-category-grip')) return;
    this.cancelDrag();
    this.drag = {category:!!filter, key:filter ? filter.dataset.category : row.dataset.noteEntry, row, note:row.closest('.planner-note'), date:S.date, user:S.user?.id,
      pointerId:event.pointerId, startX:event.clientX, startY:event.clientY};
  }

  moveDrag(event) {
    const drag = this.drag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (!drag.started && Math.hypot(event.clientX-drag.startX,event.clientY-drag.startY) < 6) return;
    event.preventDefault();
    if (!drag.started) {
      drag.started = true;
      const rect = drag.row.getBoundingClientRect();
      drag.offsetX = drag.startX - rect.left; drag.offsetY = Math.min(drag.startY - rect.top,30);
      const ghost = document.createElement('div');
      ghost.className = 'planner-drag-preview'; ghost.setAttribute('aria-hidden','true');
      if (drag.category) ghost.classList.add('planner-category-preview');
      ghost.textContent = drag.row.querySelector(drag.category ? '.planner-category-name' : '.planner-note-name').textContent;
      ghost.style.width = `${rect.width}px`;
      ghost.style.borderLeftColor = drag.row.style.getPropertyValue('--planner-color');
      document.body.append(ghost); drag.ghost = ghost;
      drag.row.classList.add('is-dragging'); document.body.classList.add('planner-is-dragging');
      drag.note.setPointerCapture?.(event.pointerId);
    }
    drag.ghost.style.left = `${event.clientX-drag.offsetX}px`; drag.ghost.style.top = `${event.clientY-drag.offsetY}px`;
    this.dragTarget(event.clientX,event.clientY);
  }

  dragTarget(x, y) {
    const drag = this.drag;
    if (!drag?.started) return;
    $$('[data-planner-drop]').forEach(row=>row.removeAttribute('data-planner-drop'));
    drag.target = null;
    if (drag.category) return this.categoryDragTarget(drag,x,y);
    const arrow = document.elementFromPoint(x,y)?.closest('.planner-note-arrow');
    const direction = arrow?.classList.contains('next') ? 1 : arrow ? -1 : 0;
    if (direction !== drag.turn) {
      clearTimeout(drag.turnTimer); drag.turn = direction;
      const next = (S.plannerPage || 0) + direction;
      if (direction && next >= 0 && next < (this.notePages?.length || 0)) drag.turnTimer = setTimeout(()=>{
        if (this.drag !== drag) return;
        S.plannerPage = next; this.layoutNote?.(); drag.turn = 0; this.dragTarget(x,y);
      },650);
    }
    const list = $('#planner-note-entries'), rect = list?.getBoundingClientRect();
    if (!rect || x < rect.left-20 || x > rect.right+20 || y < rect.top-12 || y > rect.bottom+12 || arrow) return;
    const rows = $$('[data-note-entry]:not([data-planner-unfinished])',list).filter(row=>row.dataset.noteEntry !== drag.key);
    const target = rows.find(row=>{const box=row.getBoundingClientRect();return y < box.top+box.height/2;}) || rows.at(-1);
    if (!target) return;
    const box = target.getBoundingClientRect();
    drag.target = target.dataset.noteEntry; drag.after = y >= box.top+box.height/2;
    target.setAttribute('data-planner-drop',drag.after ? 'after' : 'before');
  }

  categoryDragTarget(drag, x, y) {
    clearTimeout(drag.turnTimer);
    const filters = drag.row.parentElement, rect = filters.getBoundingClientRect();
    if (x < rect.left-28 || x > rect.right+28 || y < rect.top-20 || y > rect.bottom+20) return;
    // Keep moving along an overflowing strip while the pointer rests at either end.
    const step = x < rect.left+14 ? -12 : x > rect.right-14 ? 12 : 0;
    if (step && (step < 0 ? filters.scrollLeft > 0 : filters.scrollLeft+filters.clientWidth < filters.scrollWidth)) {
      drag.turnTimer = setTimeout(() => {
        if (this.drag !== drag) return;
        filters.scrollLeft += step;
        this.dragTarget(x,y);
      },35);
    }
    const buttons = $$('.planner-category-filter',filters).filter(button => button !== drag.row);
    const center = button => { const box = button.getBoundingClientRect(); return box.left+box.width/2; };
    const target = buttons.find(button => x < center(button)) || buttons.at(-1);
    if (!target) return;
    drag.target = target.dataset.category;
    drag.after = x >= center(target);
    target.setAttribute('data-planner-drop',drag.after ? 'after' : 'before');
  }

  cancelDrag() {
    const drag = this.drag;
    if (!drag) return;
    clearTimeout(drag.turnTimer);
    if (drag.note.hasPointerCapture?.(drag.pointerId)) drag.note.releasePointerCapture(drag.pointerId);
    drag.ghost?.remove(); drag.row.classList.remove('is-dragging');
    document.body.classList.remove('planner-is-dragging');
    $$('[data-planner-drop]').forEach(row=>row.removeAttribute('data-planner-drop'));
    if (drag.started) this.suppressClickUntil = Date.now()+350;
    this.drag = null;
  }

  reorderCategory(source, target, after) {
    if (S.busy || this.savingOrder) return;
    const categories = plannerFilterCategories(), keys = categories.map(category => category.key);
    const moved = plannerMove(keys,source,target,after);
    if (moved.every((key,index) => key === keys[index])) return;
    // Preserve the positions of filters that only occur on other dates.
    const all = [...new Set([...S.plannerCategoryOrder,...keys])];
    let index = 0;
    S.plannerCategoryOrder = all.map(key => keys.includes(key) ? moved[index++] : key);
    if (!S.plannerHiddenCategories.includes(source) && categories.find(item => item.key === source)?.hasUntimed) {
      plannerRegroup([...S.plannerCategoryOrder]);
      S.plannerPage = 0;
    }
    savePlannerCategorySelection();
    render();
    const button = $(`.planner-category-filter[data-category="${source}"]`);
    button?.focus({preventScroll:true});
    button?.scrollIntoView({block:'nearest',inline:'nearest'});
  }

  async reorder(source, target, after) {
    if (S.busy || this.savingOrder) return;
    const date = S.date, user = S.user?.id, entries = plannerGroupedEntries(date,plannerEntries(date));
    const visible = entries.filter(entry => !S.plannerHiddenCategories.includes(plannerCategoryKey(entry)));
    const order = plannerMovedOrder(entries,visible.map(plannerEntryKey),source,target,after);
    if (order.every((key,index)=>key === plannerEntryKey(entries[index]))) return;
    const conflict = plannerTimeConflict(entries,order);
    if (conflict) {
      const {earlier,later} = conflict;
      return confirmAction('planner_time_conflict', () => {
        closeModal();
        if (S.user?.id === user && S.view === 'calendar' && S.date === date && !S.busy) return this.saveOrder(entries,order,source);
      }, {earlier:earlier.name, earlierTime:plannerTime(earlier), later:later.name, laterTime:plannerTime(later)});
    }
    return this.saveOrder(entries,order,source);
  }

  async saveOrder(entries, order, source) {
    const date = S.date, user = S.user?.id, calendar = S.data.calendar;
    const previous = calendar.orders?.[date], previousTimes = calendar.order_times?.[date];
    const byKey = new Map(entries.map(entry => [plannerEntryKey(entry),entry]));
    const untimed = entry => !plannerTime(entry) && !S.plannerHiddenCategories.includes(plannerCategoryKey(entry));
    const groups = entries.filter(untimed).map(plannerCategoryKey);
    const movedGroups = order.map(key => byKey.get(key)).filter(untimed).map(plannerCategoryKey);
    const manual = !S.plannerManualDays.includes(date) && groups.some((key,index) => key !== movedGroups[index]);
    if (manual) S.plannerManualDays.push(date);
    calendar.orders ||= {}; calendar.orders[date] = order;
    calendar.order_times ||= {}; calendar.order_times[date] = order.map(key => plannerTime(byKey.get(key)));
    this.savingOrder = true; S.busy = true;
    const show = () => {
      if (S.user?.id !== user || S.view !== 'calendar' || S.date !== date) return;
      render();
      const page = this.notePages?.findIndex(rows=>rows.some(({entry})=>plannerEntryKey(entry)===source));
      if (page >= 0) { S.plannerPage = page; this.layoutNote?.(); }
      $(`[data-note-entry="${source}"] [data-planner-drag]`)?.focus({preventScroll:true});
    };
    show();
    try {
      await this.makeRequest('saveCalendarOrder',{date,order});
      if (S.user?.id === user) {
        if (manual) savePlannerCategorySelection();
        toast(t('planner_order_saved'));
      }
    } catch (error) {
      if (S.user?.id === user) {
        if (previous) S.data.calendar.orders[date] = previous; else delete S.data.calendar.orders[date];
        if (previousTimes) S.data.calendar.order_times[date] = previousTimes; else delete S.data.calendar.order_times[date];
        if (manual) S.plannerManualDays = S.plannerManualDays.filter(day => day !== date);
        show(); toast(error.message,true);
      }
    } finally {
      this.savingOrder = false;
      S.busy = false;
    }
  }

  mount() {
    this.unmount();
    if (S.view === 'week') {
      this.week = plannerWeek;
      return this.week.mount();
    }
    const note = $('.planner-note[data-mode="note"]');
    if (!note) return;
    const entries = plannerNoteEntries(S.date);
    const categories = plannerFilterCategories();
    const emptyMessage = categories.length && S.plannerHiddenCategories.length ? t(categories.some(category => !S.plannerHiddenCategories.includes(category.key)) ? 'planner_category_empty' : 'planner_categories_none') : '';
    const layout = () => {
      if (!note.isConnected) return;
      const lineHeight = $('.planner-note-lines',note).getBoundingClientRect().height / PLANNER_NOTE_LINES;
      const counts = $$('[data-note-measure] .planner-note-name',note).map(el => Math.max(1,Math.ceil((el.getBoundingClientRect().height-1)/lineHeight)));
      this.notePages = plannerNotePages(entries,counts);
      const last = this.notePages.length-1;
      S.plannerPage = S.plannerPage === -1 ? last : Math.min(last,Math.max(0,S.plannerPage || 0));
      const content = this.notePages[S.plannerPage].map(({entry,lines,number})=>plannerNoteRow(entry,S.date,lines,false,number)).join('') || (emptyMessage ? `<p class="planner-note-empty">${esc(emptyMessage)}</p>` : '');
      const list = $('.planner-note-lines',note);
      if (list.innerHTML !== content) list.innerHTML = content;
      const pageLabel = t('planner_sheet_count',{page:S.plannerPage+1,count:this.notePages.length});
      $('.planner-note-page',note).textContent = this.notePages.length > 1 ? pageLabel : '';
      note.setAttribute('aria-label',`${fmt(S.date,{dateStyle:'full'})} · ${pageLabel}`);
      $('[data-action="planner-note-prev"]',note).disabled = S.date === '1000-01-01' && S.plannerPage === 0;
      $('[data-action="planner-note-next"]',note).disabled = S.date === '9998-12-31' && S.plannerPage === last;
    };
    this.layoutNote = layout;
    layout();
    const filters = $('.planner-category-filters',note), scroll = S.plannerCategoryScroll;
    this.updateCategoryArrows();
    filters.scrollLeft = scroll;
    this.updateCategoryArrows();
    let width = note.clientWidth;
    this.noteObserver = new ResizeObserver(() => {
      if (note.clientWidth !== width) { width = note.clientWidth; layout(); }
      this.updateCategoryArrows();
    });
    this.noteObserver.observe(note);
    this.noteObserver.observe(filters);
  }

  async handleAction(action, el, id) {
    if (action === 'planner-open-diagram') return this.openDiagramSource(id);
    if (action === 'planner-schedule-details') {
      el.closest('.planner-note-schedule').classList.remove('is-dismissed');
      el.focus({preventScroll:true});
      return;
    }
    if (['planner-categories-left','planner-categories-right'].includes(action)) {
      const filters = $('.planner-category-filters');
      if (filters) filters.scrollBy({left:(action.endsWith('right') ? 1 : -1) * Math.max(100,filters.clientWidth * .75),
        behavior:typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
      return;
    }
    if (action === 'planner-filter-tab') {
      const tab = el.dataset.filterTab;
      if (!Object.hasOwn(PLANNER_FILTER_TABS,tab) || tab === S.plannerFilterTab || this.isEditing()) return;
      restorePlannerCategorySelection(tab);
      try { if (S.user) localStorage.setItem(plannerCategoryStorageKey('categories')+':tab',tab); } catch {}
      S.plannerCategoryScroll = 0;
      S.plannerPage = 0;
      render();
      $('#planner-filter-'+tab)?.focus({preventScroll:true});
      return;
    }
    if (action === 'planner-filter-category') {
      const category = el.dataset.category;
      const categories = plannerFilterCategories();
      const filter = categories.find(item => item.key === category);
      if (!filter) return;
      S.plannerCategoryScroll = $('.planner-category-filters')?.scrollLeft || 0;
      if (S.plannerHiddenCategories.includes(category)) {
        S.plannerHiddenCategories = S.plannerHiddenCategories.filter(key => key !== category);
        if (filter.hasUntimed) {
          const keys = new Set([...S.plannerGroupOrder,...plannerGroupKeys(categories)]);
          keys.delete(category);
          plannerRegroup([...keys,category]);
        }
      } else S.plannerHiddenCategories = [...S.plannerHiddenCategories,category];
      savePlannerCategorySelection();
      S.plannerPage = 0;
      render();
      $(`.planner-category-filter[data-category="${category}"]`)?.focus({preventScroll:true});
      return;
    }
    if (action === 'planner-add') return plannerForm(null,{start_date:el.dataset.date || S.date,scheduled_time:el.dataset.time || '',category_id:el.dataset.category || null,...(el.dataset.pending === 'true' || S.view === 'pendings' ? {recurrence:'pending'} : {})});
    if (action === 'planner-edit-habit') {
      const habit = S.data.habits.find(h => Number(h.id) === id);
      if (habit?.permission === 'owner') plannerForm({...habit, kind:'habit'});
      return;
    }
    if (action === 'planner-delete-habit') return confirmAction('planner_delete_habit_confirm', async () => { await mutate('deleteHabit',{id}); });
    if (action === 'planner-edit') {
      const task = S.data.calendar?.tasks.find(e => Number(e.id) === id);
      if (task) plannerForm({...task,kind:'task'});
      return;
    }
    if (action === 'planner-delete') return confirmAction('planner_delete_confirm', async () => { await mutate('deleteCalendarTask',{id}); });
    if (action === 'planner-complete') {
      if (S.busy) return;
      S.busy = true; el.disabled = true;
      try {
        if (el.dataset.pending === 'true') {
          const task = S.data.calendar.tasks.find(item => Number(item.id) === id && item.recurrence === 'pending');
          if (!task) return;
          await api('completeCalendarTask',{id,pending:true,completed:!task.pending_completed_on});
          const scroll = $('#main')?.scrollTop;
          await refresh();
          const check = document.getElementById(el.id);
          if (check) {
            if (scroll) $('#main').scrollTop = scroll;
            check.focus({preventScroll:true});
          }
          return;
        }
        const entry = plannerEntries(el.dataset.date).find(e => e.kind === 'task' && Number(e.id) === id);
        if (entry) { await api('completeCalendarTask',{id,date:el.dataset.date,completed:!entry.completed}); await refresh(); }
      } finally { S.busy = false; if (el.isConnected) el.disabled = false; }
      return;
    }
    let focus = null;
    if (action === 'planner-calendar-toggle') {
      S.plannerMode = S.plannerMode === 'month' ? 'note' : 'month';
      S.plannerMonth = S.date.slice(0,7); focus = '#planner-note-title';
    }
    if (['planner-month-prev','planner-month-next'].includes(action)) {
      const date = dateObj((S.plannerMonth || S.date.slice(0,7))+'-01');
      date.setUTCMonth(date.getUTCMonth()+(action.endsWith('next') ? 1 : -1));
      const month = iso(date).slice(0,7);
      if (month >= '1000-01' && month <= '9998-12') S.plannerMonth = month;
      focus = `[data-action="${action}"]`;
    }
    if (['planner-note-prev','planner-note-next'].includes(action)) {
      const next = plannerNoteTurn(S.date,S.plannerPage || 0,this.notePages?.length || 1,action.endsWith('next') ? 1 : -1);
      S.date = next.date; S.plannerPage = next.page; focus = `[data-action="${action}"]`;
    }
    if (['pick-date','calendar-date','planner-note-date'].includes(action)) {
      S.date = el.dataset.date; S.plannerPage = 0; S.plannerMode = 'note';
      if (action !== 'pick-date') S.view = 'calendar';
      focus = '#planner-note-title';
    }
    if (action === 'today') { S.date = today(); S.plannerPage = 0; S.plannerMode = 'note'; }
    if (['date-prev','date-next'].includes(action)) { S.date = shift(S.date,action === 'date-next' ? 1 : -1); S.plannerPage = 0; }
    S.month = S.date.slice(0,7); render();
    if (focus) $(focus)?.focus({preventScroll:true});
  }
}
