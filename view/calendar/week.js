'use strict';

const WEEK_TABS = {all:'planner_week_all',goals:'goals_label',categories:'categories',relationships:'planner_relationships'};
const WEEK_TIMES = Array.from({length:38},(_,i) => String(5+Math.floor(i/2)).padStart(2,'0') + (i%2 ? ':30' : ':00'));

function plannerWeekStart() {
  const requested = new URL(location.href).searchParams.get('week');
  if (/^\d{4}-\d\d-\d\d$/.test(requested) && requested >= '1000-01-01' && requested <= '9998-12-31'
      && Number.isFinite(+dateObj(requested)) && iso(dateObj(requested)) === requested) return monday(requested);
  return monday(today());
}

function plannerWeekNumber(start) {
  // ISO week 1 contains January 4 of the year of this week's Thursday.
  const first = monday(shift(start,3).slice(0,4)+'-01-04');
  return 1 + Math.round((dateObj(start) - dateObj(first)) / 604800000);
}

function plannerWeekData(start) {
  const dates = Array.from({length:7},(_,i) => shift(start,i));
  const slots = new Map(), entries = new Map();
  const completed = new Set(S.data.calendar.completions.map(c => `${c.task_id}:${c.completed_on}`));
  // Keep every one-off task within reach when turning to a different week.
  for (const task of S.data.calendar.tasks) {
    if (task.recurrence !== 'once') continue;
    entries.set('task:'+task.id,{...task,kind:'task',completed:completed.has(`${task.id}:${task.start_date}`)});
  }
  for (const entry of plannerPendingEntries()) entries.set(plannerEntryKey(entry),{...entry,completed:!!entry.pending_completed_on});
  for (const date of dates) {
    for (const entry of plannerEntries(date)) {
      const key = plannerEntryKey(entry), time = plannerTime(entry);
      if (!entries.has(key) || !entry.completed) entries.set(key,entry);
      if (!time) continue;
      // Keep exact minutes on the card, even when its time falls between two rows.
      const row = time < '05:00' ? 'early' : time.slice(0,3) + (Number(time.slice(3)) < 30 ? '00' : '30');
      const slot = date+' '+row;
      if (!slots.has(slot)) slots.set(slot,[]);
      slots.get(slot).push(entry);
    }
  }
  const rank = entry => entry.completed ? 5 : entry.recurrence === 'pending' ? 0 :
    !plannerTime(entry) ? 1 : entry.recurrence !== 'once' || dates.includes(entry.start_date) ? 2 : 3;
  const list = [...entries.values()].sort((a,b) => rank(a)-rank(b) ||
    (a.start_date || '').localeCompare(b.start_date || '') || plannerTime(a).localeCompare(plannerTime(b)) ||
    a.name.localeCompare(b.name,S.language));
  return {dates,slots,entries,list};
}

function plannerWeekGroups(list,tab,search) {
  const query = search.trim().toLocaleLowerCase(S.language);
  const groups = new Map();
  for (const entry of list) {
    const keys = tab === 'all' ? ['all'] : plannerFilterKeys(entry,tab);
    for (const key of keys) {
      if (!groups.has(key)) {
        const name = tab === 'all' ? '' : tab === 'categories' ? plannerCategoryName(entry,key) : plannerFilterOption(entry,key,tab).name;
        groups.set(key,{key,name,items:[]});
      }
      const group = groups.get(key);
      if (!query || (entry.name+' '+group.name).toLocaleLowerCase(S.language).includes(query)) group.items.push(entry);
    }
  }
  return [...groups.values()].filter(g => g.items.length).sort((a,b) =>
    Number(a.key === 'none') - Number(b.key === 'none') || a.name.localeCompare(b.name,S.language));
}

function plannerWeekTime(entry) {
  const start = entry.scheduled_time?.slice(0,5), end = entry.end_time?.slice(0,5);
  return start && end ? start+'–'+end : start || (end ? '→ '+end : t('planner_untimed'));
}

class PlannerWeek {
  tab = 'all';
  search = '';

  render() {
    this.start = plannerWeekStart();
    this.data = plannerWeekData(this.start);
    this.colors = plannerCategoryColors();
    const end = this.data.dates[6];
    const range = new Intl.DateTimeFormat(locale(),{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})
      .formatRange(dateObj(this.start),dateObj(end));
    const arrow = (dir,disabled) => `<button class="icon-btn" data-week-nav="${dir}" aria-label="${esc(t(dir+'_week'))}" ${disabled ? 'disabled' : ''}>${icon('chevron',dir === 'previous' ? 'flip' : '')}</button>`;
    const date = this.data.dates.includes(today()) ? today() : this.start;
    return `<section class="planner-week" aria-labelledby="week-title">
      <div class="week-toolbar">
        <div class="week-navigation">
          ${arrow('previous',this.start <= '1000-01-01')}
          <h1 id="week-title" aria-live="polite"><small>${t('planner_week_number',{number:plannerWeekNumber(this.start)})}</small>${esc(range)}</h1>
          ${arrow('next',end >= '9998-12-31')}
        </div>
        <button class="text-btn" data-week-nav="today">${t('today')}</button>
        <button class="btn secondary" data-action="planner-add" data-date="${date}" aria-label="${esc(t('planner_add'))}">${icon('plus')}<span>${t('planner_add')}</span></button>
      </div>
      <div class="week-selection" role="status" hidden><span></span><button class="text-btn" data-week-cancel>${t('cancel')}</button></div>
      ${this.table()}
      <section class="week-tasks" aria-labelledby="week-tasks-title">
        <div class="week-task-heading">
          <h2 id="week-tasks-title">${t('planner_sheet_title')} <small>${this.data.list.length}</small></h2>
          <p>${t('planner_week_hint')}</p>
        </div>
        <div class="week-filters">
          <div role="tablist" aria-label="${esc(t('planner_filter_by'))}">
            ${Object.entries(WEEK_TABS).map(([key,label]) => `<button role="tab" id="week-tab-${key}" data-week-tab="${key}" aria-controls="week-list" aria-selected="${key === this.tab}" tabindex="${key === this.tab ? 0 : -1}">${t(label)}</button>`).join('')}
          </div>
          <label class="week-search">${icon('search')}<input type="search" aria-label="${esc(t('planner_week_search'))}" placeholder="${esc(t('planner_week_search'))}" value="${esc(this.search)}"></label>
        </div>
        <div id="week-list" role="tabpanel" aria-labelledby="week-tab-${this.tab}">${this.list()}</div>
      </section>
    </section>`;
  }

  table() {
    const {dates,slots} = this.data;
    const headers = dates.map((date,i) => `<th scope="col" class="${date === today() ? 'is-today' : ''}">
      <span>${esc(dayLabel(i+1,true))}</span><time datetime="${date}" ${date === today() ? 'aria-current="date"' : ''}>${Number(date.slice(8))}</time>
    </th>`).join('');
    const times = dates.some(date => slots.has(date+' early')) ? ['early',...WEEK_TIMES] : WEEK_TIMES;
    const labels = dates.map(date => fmt(date,{dateStyle:'full'}));
    const rows = times.map(time => {
      const early = time === 'early';
      return `<tr class="${time.endsWith(':30') ? 'half' : ''}"><th scope="row">${early ? t('planner_week_early') : time}</th>
        ${dates.map((date,i) => {
          const tasks = slots.get(date+' '+time) || [];
          const enabled = !early && date >= '1000-01-01' && date <= '9998-12-31';
          const slot = enabled ? `<button class="week-slot" tabindex="${i === 0 && time === '05:00' ? 0 : -1}" aria-label="${esc(labels[i]+' · '+time)}"></button>` : '';
          return `<td class="${date === today() ? 'is-today' : ''}" ${enabled ? `data-week-slot data-date="${date}" data-time="${time}"` : ''}>${slot}${tasks.map(entry => this.card(entry,true)).join('')}</td>`;
        }).join('')}</tr>`;
    }).join('');
    return `<div class="week-scroll"><table aria-labelledby="week-title">
      <thead><tr><th scope="col">${t('planner_hour_column')}</th>${headers}</tr></thead>
      <tbody>${rows}</tbody>
      <tfoot><tr><th scope="row">24:00</th><td colspan="7"></td></tr></tfoot>
    </table></div>`;
  }

  list() {
    const groups = plannerWeekGroups(this.data.list,this.tab,this.search);
    return groups.map(group => `<div class="week-group">
      ${group.name ? `<h3>${esc(group.name)} <small>${group.items.length}</small></h3>` : ''}
      <div class="week-cards">${group.items.map(entry => this.card(entry,false)).join('')}</div>
    </div>`).join('') || `<p class="muted">${t(this.search ? 'no_results' : 'planner_empty')}</p>`;
  }

  card(entry,inGrid) {
    const key = plannerEntryKey(entry);
    const color = this.colors.get(activityCategoryKeys(entry)[0]) || '#87947A';
    const edit = entry.kind === 'task' ? 'planner-edit' : entry.permission === 'owner' ? 'planner-edit-habit' : 'habit-detail';
    const movable = edit !== 'habit-detail' && !entry.pending_completed_on;
    let info = plannerWeekTime(entry);
    if (!inGrid) {
      if (entry.recurrence === 'pending') info = t('planner_pending');
      else {
        const when = entry.recurrence === 'once' ? fmt(entry.start_date,{day:'numeric',month:'short',year:'numeric'}) : t('planner_'+entry.recurrence);
        info = when+' · '+info;
      }
      if (entry.kind === 'habit') info = t('planner_habit')+' · '+info;
    }
    const caption = esc(entry.name+' · '+info);
    const action = `data-action="${edit}" data-id="${entry.id}"`;
    return `<div class="week-activity${entry.completed ? ' is-done' : ''}" style="--task-color:${color}" title="${caption}">
      <button class="week-item" ${movable ? `data-week-pick="${key}" aria-pressed="${key === this.selected}"` : action} aria-label="${caption}">
        ${movable ? `<span class="week-grip" aria-hidden="true">${icon('move')}</span>` : ''}
        <span class="week-caption"><strong>${esc(entry.name)}</strong><small>${esc(info)}</small></span>
      </button>
      ${movable && !inGrid ? `<button class="icon-btn" ${action} aria-label="${esc(t('edit')+' · '+entry.name)}">${icon('edit')}</button>` : ''}
    </div>`;
  }

  mount() {
    this.root = $('.planner-week');
    if (!this.root) return;
    this.grid = $('.week-scroll',this.root);
    this.panel = $('#week-list',this.root);
    this.grid.scrollTop = this.top || 0;
    this.grid.scrollLeft = this.left || 0;
    this.panel.scrollTop = this.listTop || 0;
    if (this.selected) this.select(this.selected);
    this.events = new AbortController();
    const options = {signal:this.events.signal};
    this.root.addEventListener('click',event => this.click(event),options);
    $('.week-search input',this.root).addEventListener('input',event => {
      this.search = event.target.value;
      this.panel.innerHTML = this.list();
      this.panel.scrollTop = 0;
    },options);
    this.root.addEventListener('keydown',event => this.keydown(event),options);
    this.root.addEventListener('pointerdown',event => this.begin(event),options);
    this.root.addEventListener('pointermove',event => this.move(event),options);
    this.root.addEventListener('pointerup',event => this.end(event),options);
    for (const type of ['pointercancel','lostpointercapture']) {
      this.root.addEventListener(type,event => {
        if (event.pointerId === this.drag?.id) this.cancelDrag();
      },options);
    }
    window.addEventListener('blur',() => this.cancelDrag(),options);
    document.addEventListener('keydown',event => {
      if (event.key !== 'Escape' || $('#modal').open) return;
      if (this.drag) this.cancelDrag();
      else if (this.selected) this.select(null);
    },options);
  }

  unmount() {
    this.events?.abort();
    this.cancelDrag();
    this.top = this.grid?.scrollTop;
    this.left = this.grid?.scrollLeft;
    this.listTop = this.panel?.scrollTop;
    if (!S.user || S.view !== 'week' || S.mode !== 'personal') {
      this.tab = 'all';
      this.search = '';
      this.selected = null;
      this.top = this.left = this.listTop = 0;
    }
    this.root = this.panel = this.grid = this.data = null;
  }

  isEditing() {
    return !!this.drag || !!this.saving || document.activeElement?.matches('.week-search input');
  }

  click(event) {
    const button = event.target.closest('button');
    if (!button) return;
    if (this.suppressClick && event.detail) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (button.dataset.action || S.busy) return;
    const {weekNav,weekTab,weekPick} = button.dataset;
    if (weekNav) {
      const date = weekNav === 'today' ? monday(today()) : shift(this.start,weekNav === 'next' ? 7 : -7);
      const url = new URL(location.href);
      url.searchParams.set('week', date < '1000-01-01' ? '1000-01-01' : date);
      history.replaceState(null,'',url.href);
      render();
      $(`[data-week-nav="${weekNav}"]`)?.focus({preventScroll:true});
    } else if (weekTab) {
      this.tab = weekTab;
      for (const tab of $$('[data-week-tab]',this.root)) {
        tab.tabIndex = tab === button ? 0 : -1;
        tab.setAttribute('aria-selected',String(tab === button));
      }
      this.panel.setAttribute('aria-labelledby',button.id);
      this.panel.innerHTML = this.list();
      this.panel.scrollTop = 0;
      button.focus({preventScroll:true});
    } else if (weekPick || button.hasAttribute('data-week-cancel')) {
      this.select(weekPick && this.selected !== weekPick ? weekPick : null);
      if (this.selected) {
        this.grid.scrollIntoView({block:'nearest'});
        if (!event.detail) this.focusSlot(button.closest('td') || $('.week-slot[tabindex="0"]',this.grid)?.closest('td'));
      }
    } else if (button.matches('.week-slot')) {
      const cell = button.closest('td');
      if (this.selected) this.place(this.selected,cell);
      else plannerForm(null,{start_date:cell.dataset.date,scheduled_time:cell.dataset.time});
    }
  }

  select(key) {
    const entry = this.data.entries.get(key);
    this.selected = entry ? key : null;
    const bar = $('.week-selection',this.root);
    bar.hidden = !entry;
    $('span',bar).textContent = entry ? t('planner_week_select',{name:entry.name}) : '';
    for (const button of $$('[data-week-pick]',this.root)) {
      button.setAttribute('aria-pressed',String(button.dataset.weekPick === this.selected));
    }
  }

  focusSlot(cell) {
    const next = cell?.querySelector('.week-slot');
    if (!next) return;
    $('.week-slot[tabindex="0"]',this.grid)?.setAttribute('tabindex','-1');
    next.tabIndex = 0;
    next.focus({preventScroll:true});
    next.scrollIntoView({block:'nearest',inline:'nearest'});
  }

  keydown(event) {
    const key = event.key;
    if (event.target.matches('[data-week-tab]') && ['ArrowLeft','ArrowRight','Home','End'].includes(key)) {
      event.preventDefault();
      const tabs = $$('[data-week-tab]',this.root);
      const i = tabs.indexOf(event.target) + (key === 'ArrowRight' ? 1 : -1);
      (key === 'Home' ? tabs[0] : key === 'End' ? tabs.at(-1) : tabs[(i+tabs.length)%tabs.length]).click();
    }
    if (!event.target.matches('.week-slot') || !key.startsWith('Arrow')) return;
    event.preventDefault();
    const cell = event.target.closest('td'), row = cell.parentElement;
    const vertical = key === 'ArrowDown' ? row.nextElementSibling : row.previousElementSibling;
    if (key === 'ArrowLeft' || key === 'ArrowRight') this.focusSlot(row.cells[cell.cellIndex+(key === 'ArrowRight' ? 1 : -1)]);
    else this.focusSlot(vertical?.cells[cell.cellIndex]);
  }

  begin(event) {
    this.suppressClick = false;
    const source = event.target.closest('[data-week-pick]');
    if (!source || !event.isPrimary || event.button !== 0 || S.busy) return;
    if (event.pointerType !== 'mouse' && !event.target.closest('.week-grip')) return;
    source.setPointerCapture(event.pointerId);
    this.drag = {id:event.pointerId,source,key:source.dataset.weekPick,x:event.clientX,y:event.clientY};
  }

  move(event) {
    const drag = this.drag;
    if (!drag || drag.id !== event.pointerId) return;
    if (!drag.preview) {
      if (Math.hypot(event.clientX-drag.x,event.clientY-drag.y) < 5) return;
      this.suppressClick = true;
      drag.preview = document.createElement('div');
      drag.preview.className = 'week-preview';
      drag.preview.setAttribute('aria-hidden','true');
      drag.source.classList.add('is-dragging');
      document.body.append(drag.preview);
      drag.frame = requestAnimationFrame(() => this.autoScroll());
    }
    drag.x = event.clientX;
    drag.y = event.clientY;
    this.highlight();
  }

  highlight() {
    const drag = this.drag;
    const cell = document.elementFromPoint(drag.x,drag.y)?.closest('[data-week-slot]');
    if (cell !== drag.cell) {
      drag.cell?.classList.remove('is-target');
      cell?.classList.add('is-target');
      drag.cell = cell;
    }
    const when = cell ? dayLabel(cell.cellIndex)+' '+cell.dataset.time+' · ' : '';
    drag.preview.textContent = when+this.data.entries.get(drag.key).name;
    drag.preview.style.left = Math.max(4,Math.min(drag.x+12,innerWidth-drag.preview.offsetWidth-6))+'px';
    drag.preview.style.top = (drag.y > 60 ? drag.y-48 : drag.y+18)+'px';
  }

  autoScroll() {
    const drag = this.drag;
    if (!drag?.preview) return;
    const {x,y} = drag, box = this.grid.getBoundingClientRect();
    const top = this.grid.scrollTop, left = this.grid.scrollLeft, page = window.scrollY;
    if (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) {
      const edge = (point,min,max) => point < min+18 ? -8 : point > max-18 ? 8 : 0;
      this.grid.scrollBy(edge(x,box.left+$('th',this.grid).offsetWidth,box.right),edge(y,box.top+$('thead',this.grid).offsetHeight,box.bottom));
    }
    if (y < 35 && box.top < 0) window.scrollBy(0,-10);
    if (y > innerHeight-35 && box.bottom > innerHeight) window.scrollBy(0,10);
    if (left !== this.grid.scrollLeft || top !== this.grid.scrollTop || page !== window.scrollY) this.highlight();
    drag.frame = requestAnimationFrame(() => this.autoScroll());
  }

  end(event) {
    const drag = this.drag;
    if (drag?.id !== event.pointerId) return;
    const cell = document.elementFromPoint(event.clientX,event.clientY)?.closest('[data-week-slot]');
    this.cancelDrag();
    if (drag.preview && cell && cell !== drag.source.closest('td')) this.place(drag.key,cell);
  }

  cancelDrag() {
    const drag = this.drag;
    if (!drag) return;
    this.drag = null;
    cancelAnimationFrame(drag.frame);
    drag.preview?.remove();
    drag.cell?.classList.remove('is-target');
    drag.source.classList.remove('is-dragging');
    if (drag.source.hasPointerCapture(drag.id)) drag.source.releasePointerCapture(drag.id);
  }

  place(key,cell) {
    const entry = this.data.entries.get(key);
    if (!entry || S.busy) return;
    const {date,time} = cell.dataset;
    const repeating = !['once','pending'].includes(entry.recurrence);
    if (repeating && !scheduled(entry,date)) return toast(t('planner_week_repeat_day'),true);
    this.select(null);
    if ((repeating || date === entry.start_date) && time === plannerTime(entry)) return;
    const from = {};
    for (const field of ['recurrence','start_date','scheduled_time','end_date','end_time']) from[field] = entry[field] ?? null;
    const save = () => this.save({id:entry.id,kind:entry.kind,from,date,time});
    const newHabit = entry.kind === 'habit' && entry.recurrence === 'pending';
    if (newHabit || repeating) {
      return confirmAction(newHabit ? 'planner_week_start_habit' : 'planner_week_move_series',() => {
        closeModal();
        return save();
      },{name:entry.name,date:fmt(date,{dateStyle:'full'}),time});
    }
    return save();
  }

  async save(payload) {
    if (S.busy) return;
    S.busy = this.saving = true;
    const user = S.user.id;
    try {
      await api('moveCalendarEntry',payload);
      if (user !== S.user?.id) return;
      await refresh();
      if (S.view !== 'week' || !this.grid) return;
      const target = $(`[data-date="${payload.date}"][data-time="${payload.time}"]`,this.grid);
      this.focusSlot(target);
      toast(t('planner_week_saved',{date:fmt(payload.date,{weekday:'short',day:'numeric',month:'short'}),time:payload.time}));
    } catch (error) {
      if (error.status === 409 && user === S.user?.id) await refresh().catch(() => {});
      toast(error.message,true);
    } finally {
      S.busy = this.saving = false;
    }
  }
}

const plannerWeek = new PlannerWeek();
