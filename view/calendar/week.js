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

function plannerWeekData(start,selected) {
  const dates = Array.from({length:7},(_,i) => shift(start,i));
  const slots = new Map(), entries = new Map();
  const scheduledKeys = new Set();
  const completed = new Set(S.data.calendar.completions.map(c => `${c.task_id}:${c.completed_on}`));
  for (const entry of plannerPendingEntries()) {
    if (!entry.pending_completed_on) entries.set(plannerEntryKey(entry),entry);
  }
  for (const task of S.data.calendar.tasks) {
    if (task.recurrence === 'once' && !plannerTime(task) && !completed.has(`${task.id}:${task.start_date}`)) {
      entries.set('task:'+task.id,{...task,kind:'task'});
    }
  }
  for (const date of dates) {
    for (const entry of plannerEntries(date)) {
      const key = plannerEntryKey(entry), time = plannerTime(entry);
      if (!time && entry.kind === 'task' && entry.completed) continue;
      entries.set(key,entry);
      if (!time && entry.kind === 'task') continue;
      scheduledKeys.add(key);
      const row = !time ? 'untimed' : time < '05:00' ? 'early' :
        time.slice(0,3) + (Number(time.slice(3)) < 30 ? '00' : '30');
      const slot = date+' '+row;
      if (!slots.has(slot)) slots.set(slot,[]);
      slots.get(slot).push(entry);
    }
  }
  const scheduled = [...scheduledKeys].map(key => entries.get(key));
  const list = [...entries.values()].filter(entry => !scheduledKeys.has(plannerEntryKey(entry)))
    .sort((a,b) => (a.start_date || '').localeCompare(b.start_date || '') || a.name.localeCompare(b.name,S.language));
  // Turning the page with a task selected must not put it back in the unscheduled list.
  if (selected && !entries.has(selected)) {
    const task = S.data.calendar.tasks.find(item => 'task:'+item.id === selected && item.recurrence === 'once');
    if (task) entries.set(selected,{...task,kind:'task'});
  }
  return {dates,slots,entries,scheduled,list};
}

// The grid and the list each own their selection, independently of the daily sheet.
class WeekFilter {
  tab = 'all';
  selected = new Set();

  matches(entry) {
    return !this.selected.size || plannerFilterKeys(entry,this.tab).some(key => this.selected.has(key));
  }

  choose(tab,key) {
    if (tab) {
      this.tab = tab;
      this.selected.clear();
    } else if (key === 'all') this.selected.clear();
    else if (this.selected.has(key)) this.selected.delete(key);
    else this.selected.add(key);
  }

  render(area,entries,colors) {
    const options = new Map();
    if (this.tab !== 'all') {
      for (const entry of entries) {
        for (const key of plannerFilterKeys(entry,this.tab)) {
          if (options.has(key)) continue;
          const option = this.tab === 'categories'
            ? {name:plannerCategoryName(entry,key),color:colors.get(key)}
            : plannerFilterOption(entry,key,this.tab);
          options.set(key,{key,...option});
        }
      }
    }
    for (const key of this.selected) if (!options.has(key)) this.selected.delete(key);
    const groups = [...options.values()].sort((a,b) => Number(a.key === 'none')-Number(b.key === 'none') || a.name.localeCompare(b.name,S.language));
    const target = area === 'grid' ? 'week-grid' : 'week-list';
    const label = t(area === 'grid' ? 'planner_week_show' : 'planner_week_organize');
    const arrow = direction => `<button class="week-filter-arrow" data-week-scroll="${direction}" aria-label="${esc(t('planner_categories_'+direction))}">${icon('chevron',direction === 'left' ? 'flip' : '')}</button>`;
    const chip = ({key,name,color}) => `<button class="planner-category-filter" data-week-option="${key}" style="--planner-color:${color}" aria-pressed="${key === 'all' ? !this.selected.size : this.selected.has(key)}" aria-controls="${target}" title="${esc(name)}">
      ${key === 'all' ? '' : plannerFilterIcon(this.tab)}<span class="planner-category-name">${esc(name)}</span></button>`;
    return `<div class="week-filters" data-week-filter="${area}">
      <div role="tablist" aria-label="${esc(label)}">
        ${Object.entries(WEEK_TABS).map(([key,text]) => `<button role="tab" data-week-tab="${key}" aria-controls="${target}" aria-selected="${key === this.tab}" tabindex="${key === this.tab ? 0 : -1}">${t(text)}</button>`).join('')}
      </div>
      ${this.tab === 'all' ? '' : `<div class="week-subtabs" role="group" aria-label="${esc(t(WEEK_TABS[this.tab]))}">
        ${arrow('left')}<div class="week-options">${chip({key:'all',name:t('planner_week_all'),color:'var(--purple)'})}${groups.map(chip).join('')}</div>${arrow('right')}
      </div>`}
    </div>`;
  }
}

const weekMinutes = time => Number(time.slice(0,2))*60 + Number(time.slice(3,5));
const weekClock = minutes => String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');

// Only overlapping activities share the width of a day.
function plannerWeekBlocks(entries) {
  const blocks = entries.map(entry => {
    const start = weekMinutes(plannerTime(entry));
    const explicit = entry.scheduled_time && entry.end_time;
    const finish = explicit ? weekMinutes(entry.end_time) : start+30;
    const overnight = explicit && entry.recurrence === 'once' && entry.end_date && entry.end_date > entry.start_date;
    const end = overnight || finish < start ? 1440 : Math.min(1440,finish === start ? start+30 : finish);
    const extended = (overnight && (finish > 0 || entry.end_date > shift(entry.start_date,1))) || (finish > 0 && finish < start);
    return {entry,start,end,extended};
  }).sort((a,b) => a.start-b.start || b.end-a.end);
  let group = [], lanes = [], limit = 0;
  const close = () => { for (const block of group) block.count = lanes.length; };
  for (const block of blocks) {
    if (block.start >= limit) { close(); group = []; lanes = []; }
    const free = lanes.findIndex(end => end <= block.start);
    block.lane = free < 0 ? lanes.length : free;
    lanes[block.lane] = Math.max(block.start+15,block.end);
    limit = Math.max(limit,lanes[block.lane]);
    group.push(block);
  }
  close();
  return blocks;
}

function plannerWeekResize(start,end,edge,steps) {
  const minimum = Math.min(30,end-start);
  if (edge === 'start') start = Math.max(300,Math.min(end-minimum,start+steps*30));
  else end = Math.min(1440,Math.max(start+minimum,end+steps*30));
  return {start,end};
}

function plannerWeekTime(entry) {
  const start = entry.scheduled_time?.slice(0,5), end = entry.end_time?.slice(0,5);
  return start && end ? start+'–'+end : start || (end ? '→ '+end : t('planner_untimed'));
}

class PlannerWeek {
  filters = {grid:new WeekFilter(),list:new WeekFilter()};
  search = '';

  render() {
    this.start = plannerWeekStart();
    this.data = plannerWeekData(this.start,this.selected);
    this.colors = plannerCategoryColors();
    const end = this.data.dates[6];
    const range = new Intl.DateTimeFormat(locale(),{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})
      .formatRange(dateObj(this.start),dateObj(end));
    const arrow = (dir,disabled) => `<button class="icon-btn" data-week-nav="${dir}" aria-label="${esc(t(dir+'_week'))}" ${disabled ? 'disabled' : ''}>${icon('chevron',dir === 'previous' ? 'flip' : '')}</button>`;
    this.firstDay = this.data.dates.find(day => day >= '1000-01-01');
    const date = this.data.dates.includes(today()) ? today() : this.firstDay;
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
      ${this.filters.grid.render('grid',this.data.scheduled,this.colors)}
      <div class="week-selection" role="status" hidden>
        <span></span><button class="icon-btn" data-week-edit aria-label="${esc(t('planner_edit'))}">${icon('edit')}</button>
        <button class="text-btn" data-week-cancel>${t('cancel')}</button>
      </div>
      ${this.table()}
      <section class="week-tasks" aria-labelledby="week-tasks-title">
        <div class="week-task-heading">
          <h2 id="week-tasks-title">${t('planner_week_backlog')} <small>${this.data.list.length}</small></h2>
          <p>${t('planner_week_hint')}</p>
          <label class="week-search">${icon('search')}<input type="search" aria-label="${esc(t('planner_week_search'))}" placeholder="${esc(t('planner_week_search'))}" value="${esc(this.search)}"></label>
        </div>
        ${this.filters.list.render('list',this.data.list,this.colors)}
        <div id="week-list" role="tabpanel" aria-labelledby="week-tasks-title">${this.list()}</div>
      </section>
    </section>`;
  }

  table() {
    const {dates,slots} = this.data;
    const headers = dates.map((date,i) => `<th scope="col" class="${date === today() ? 'is-today' : ''}">
      <span>${esc(dayLabel(i+1,true))}</span><time datetime="${date}" ${date === today() ? 'aria-current="date"' : ''}>${Number(date.slice(8))}</time>
    </th>`).join('');
    const visible = new Map();
    for (const date of dates) {
      const items = row => (slots.get(date+' '+row) || []).filter(entry => this.filters.grid.matches(entry));
      for (const row of ['early','untimed']) {
        const extra = items(row);
        if (extra.length) visible.set(date+' '+row,extra.map(entry => this.card(entry,true)).join(''));
      }
      for (const block of plannerWeekBlocks(WEEK_TIMES.flatMap(items))) {
        const slot = date+' '+weekClock(Math.floor(block.start/30)*30);
        visible.set(slot,(visible.get(slot) || '')+this.card(block.entry,true,block));
      }
    }
    const times = [...['untimed','early'].filter(row => dates.some(date => visible.has(date+' '+row))),...WEEK_TIMES];
    const labels = dates.map(date => fmt(date,{dateStyle:'full'}));
    const rows = times.map(time => {
      const extra = time === 'early' || time === 'untimed';
      return `<tr class="${time.endsWith(':30') ? 'half' : ''}"><th scope="row">${extra ? t(time === 'early' ? 'planner_week_early' : 'planner_untimed') : time}</th>
        ${dates.map((date,i) => {
          const tasks = visible.get(date+' '+time) || '';
          const enabled = !extra && date >= '1000-01-01' && date <= '9998-12-31';
          const slot = enabled ? `<button class="week-slot" tabindex="${date === this.firstDay && time === '05:00' ? 0 : -1}" aria-label="${esc(labels[i]+' · '+time)}"></button>` : '';
          return `<td class="${date === today() ? 'is-today' : ''}" ${enabled ? `data-week-slot data-date="${date}" data-time="${time}"` : ''}>${slot}${tasks && extra ? `<div class="week-extra" data-week-extra="${time}">${tasks}</div>` : tasks}</td>`;
        }).join('')}</tr>`;
    }).join('');
    return `<div class="week-scroll" id="week-grid" role="tabpanel" aria-labelledby="week-title"><table aria-labelledby="week-title">
      <thead><tr><th scope="col">${t('planner_hour_column')}</th>${headers}</tr></thead>
      <tbody>${rows}</tbody>
      <tfoot><tr><th scope="row">24:00</th><td colspan="7"></td></tr></tfoot>
    </table></div>`;
  }

  list() {
    const query = this.search.trim().toLocaleLowerCase(S.language);
    return this.data.list.filter(entry => this.filters.list.matches(entry) && entry.name.toLocaleLowerCase(S.language).includes(query))
      .map(entry => this.card(entry,false)).join('') || `<p class="muted">${t(this.search ? 'no_results' : 'planner_week_empty')}</p>`;
  }

  card(entry,inGrid,block = null) {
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
    const style = block ? `;--offset:${(block.start%30)/30};--rows:${(block.end-block.start)/30};--lane:${block.lane};--lanes:${block.count}` : '';
    const resize = edge => `<button class="week-resize" data-week-edge="${edge}" aria-label="${esc(t('planner_week_resize_'+edge,{name:entry.name}))}" aria-keyshortcuts="ArrowUp ArrowDown" title="${esc(t('planner_week_resize_hint'))}"></button>`;
    return `<div class="week-activity${entry.completed ? ' is-done' : ''}" style="--task-color:${color}${style}" title="${caption}" ${block ? `data-start="${block.start}" data-end="${block.end}"` : ''}>
      <button class="week-item" ${movable ? `data-week-pick="${key}" aria-pressed="${key === this.selected}"` : action} aria-label="${caption}">
        ${movable ? `<span class="week-grip" aria-hidden="true">${icon('move')}</span>` : ''}
        <span class="week-caption"><strong>${esc(entry.name)}</strong><small>${esc(info)}</small></span>
      </button>
      ${block && movable && !block.extended ? resize('start')+resize('end') : ''}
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
    this.observer = new ResizeObserver(() => this.updateArrows());
    this.observer.observe(this.root);
    this.events = new AbortController();
    const options = {signal:this.events.signal};
    this.root.addEventListener('click',event => this.click(event),options);
    for (const strip of $$('.week-options',this.root)) {
      strip.addEventListener('scroll',() => this.updateArrows(),options);
    }
    this.updateArrows();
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
    this.observer?.disconnect();
    this.events?.abort();
    this.cancelDrag();
    this.top = this.grid?.scrollTop;
    this.left = this.grid?.scrollLeft;
    this.listTop = this.panel?.scrollTop;
    if (!S.user || S.view !== 'week' || S.mode !== 'personal') {
      this.filters = {grid:new WeekFilter(),list:new WeekFilter()};
      this.search = '';
      this.selected = null;
      this.top = this.left = this.listTop = 0;
    }
    this.root = this.panel = this.grid = this.data = null;
  }

  isEditing() {
    return !!this.drag || !!this.saving || document.activeElement?.matches('.week-search input');
  }

  updateArrows() {
    if (!this.root) return;
    for (const row of $$('.week-subtabs',this.root)) {
      const strip = $('.week-options',row);
      row.classList.toggle('overflow',strip.scrollWidth > row.clientWidth+1);
      const [left,right] = $$('[data-week-scroll]',row);
      left.disabled = strip.scrollLeft <= 1;
      right.disabled = strip.scrollWidth-strip.clientWidth-strip.scrollLeft <= 1;
    }
  }

  filter(button) {
    const bar = button.closest('[data-week-filter]'), area = bar.dataset.weekFilter;
    const {weekScroll,weekTab,weekOption} = button.dataset;
    const strip = $('.week-options',bar);
    if (weekScroll) {
      strip.scrollBy({left:strip.clientWidth*.8*(weekScroll === 'left' ? -1 : 1),behavior:'smooth'});
      return;
    }
    const offset = strip?.scrollLeft || 0;
    this.filters[area].choose(weekTab,weekOption);
    if (area === 'list') this.panel.scrollTop = 0;
    render();
    const newBar = $(`[data-week-filter="${area}"]`,this.root);
    if (weekOption) $('.week-options',newBar).scrollLeft = offset;
    const focus = $(weekTab ? `[data-week-tab="${weekTab}"]` : `[data-week-option="${weekOption}"]`,newBar);
    focus?.focus({preventScroll:true});
    focus?.scrollIntoView({block:'nearest',inline:'nearest'});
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
    if (button.closest('[data-week-filter]')) return this.filter(button);
    const {weekNav,weekPick} = button.dataset;
    if (button.hasAttribute('data-week-edit')) {
      const entry = this.data.entries.get(this.selected);
      this.select(null);
      if (entry) plannerForm(entry);
    } else if (weekNav) {
      const date = weekNav === 'today' ? monday(today()) : shift(this.start,weekNav === 'next' ? 7 : -7);
      const url = new URL(location.href);
      url.searchParams.set('week', date < '1000-01-01' ? '1000-01-01' : date);
      history.replaceState(null,'',url.href);
      render();
      $(`[data-week-nav="${weekNav}"]`)?.focus({preventScroll:true});
    } else if (weekPick || button.hasAttribute('data-week-cancel')) {
      this.select(weekPick && this.selected !== weekPick ? weekPick : null);
      if (this.selected) {
        $('.week-selection',this.root).scrollIntoView({block:'nearest'});
        if (!event.detail) this.focusSlot(button.closest('[data-week-slot]') || $('.week-slot[tabindex="0"]',this.grid)?.closest('td'));
      }
    } else if (button.matches('.week-slot')) {
      const cell = button.closest('td');
      if (this.selected) this.place(this.selected,cell.dataset);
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
      const tabs = $$('[data-week-tab]',event.target.closest('[role=tablist]'));
      const i = tabs.indexOf(event.target) + (key === 'ArrowRight' ? 1 : -1);
      (key === 'Home' ? tabs[0] : key === 'End' ? tabs.at(-1) : tabs[(i+tabs.length)%tabs.length]).click();
    }
    if (event.target.matches('[data-week-edge]') && ['ArrowUp','ArrowDown'].includes(key)) {
      event.preventDefault();
      if (S.busy || event.repeat) return;
      const handle = this.resizeInfo(event.target);
      this.finishResize(handle,plannerWeekResize(handle.start,handle.end,handle.edge,key === 'ArrowUp' ? -1 : 1));
      return;
    }
    if (!event.target.matches('.week-slot') || !key.startsWith('Arrow')) return;
    event.preventDefault();
    const cell = event.target.closest('td'), row = cell.parentElement;
    const vertical = key === 'ArrowDown' ? row.nextElementSibling : row.previousElementSibling;
    if (key === 'ArrowLeft' || key === 'ArrowRight') this.focusSlot(row.cells[cell.cellIndex+(key === 'ArrowRight' ? 1 : -1)]);
    else this.focusSlot(vertical?.cells[cell.cellIndex]);
  }

  resizeInfo(source) {
    const block = source.closest('.week-activity');
    const {start,end} = block.dataset;
    return {block,key:$('[data-week-pick]',block).dataset.weekPick,date:block.closest('td').dataset.date,
      start:Number(start),end:Number(end),edge:source.dataset.weekEdge};
  }

  finishResize(handle,range) {
    if (range.start === handle.start && range.end === handle.end) return;
    this.place(handle.key,{date:handle.date,time:weekClock(range.start),until:weekClock(range.end)},handle.edge);
  }

  begin(event) {
    this.suppressClick = false;
    const source = event.target.closest('[data-week-pick],[data-week-edge]');
    if (!source || !event.isPrimary || event.button !== 0 || S.busy) return;
    const edge = source.dataset.weekEdge;
    if (!edge && event.pointerType !== 'mouse' && !event.target.closest('.week-grip')) return;
    source.setPointerCapture(event.pointerId);
    this.drag = {id:event.pointerId,source,key:source.dataset.weekPick,x:event.clientX,y:event.clientY};
    const block = source.closest('.week-activity[data-start]');
    if (block && !edge) {
      const height = block.closest('tr').getBoundingClientRect().height;
      this.drag.grabRows = Math.floor((event.clientY-block.getBoundingClientRect().top)/height);
    }
    if (edge) Object.assign(this.drag,this.resizeInfo(source),{
      origin:event.clientY+this.grid.scrollTop,row:source.closest('tr').getBoundingClientRect().height,
    });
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
      if (drag.edge) drag.block.classList.add('is-resizing');
      else {
        this.grid.classList.add('is-moving');
        drag.source.classList.add('is-dragging');
      }
      document.body.append(drag.preview);
      drag.frame = requestAnimationFrame(() => this.autoScroll());
    }
    drag.x = event.clientX;
    drag.y = event.clientY;
    drag.movedAt = performance.now();
    this.highlight();
  }

  dropCell(x,y) {
    const cell = document.elementFromPoint(x,y)?.closest('[data-week-slot]');
    if (!cell || !this.drag.grabRows) return cell;
    // Keep the grabbed part of a long activity under the pointer.
    const row = cell.parentElement;
    const target = row.parentElement.rows[row.sectionRowIndex-this.drag.grabRows]?.cells[cell.cellIndex];
    return target?.hasAttribute('data-week-slot') ? target : null;
  }

  highlight() {
    const drag = this.drag;
    let caption;
    if (drag.edge) {
      const steps = Math.round((drag.y+this.grid.scrollTop-drag.origin)/drag.row);
      drag.range = plannerWeekResize(drag.start,drag.end,drag.edge,steps);
      const {start,end} = drag.range;
      drag.block.style.setProperty('--offset', (start-drag.start+drag.start%30)/30);
      drag.block.style.setProperty('--rows', (end-start)/30);
      const hours = weekClock(start)+'–'+weekClock(end);
      $('small',drag.block).textContent = hours;
      caption = hours;
    } else {
      const cell = this.dropCell(drag.x,drag.y);
      if (cell !== drag.cell) {
        drag.cell?.classList.remove('is-target');
        cell?.classList.add('is-target');
        drag.cell = cell;
      }
      const when = cell ? dayLabel(cell.cellIndex)+' '+cell.dataset.time+' · ' : '';
      caption = when+this.data.entries.get(drag.key).name;
    }
    if (drag.preview.textContent !== caption) {
      drag.preview.textContent = caption;
      drag.width = drag.preview.offsetWidth;
    }
    drag.preview.style.left = Math.max(4,Math.min(drag.x+12,innerWidth-drag.width-6))+'px';
    drag.preview.style.top = (drag.y > 60 ? drag.y-48 : drag.y+18)+'px';
  }

  autoScroll() {
    const drag = this.drag;
    if (!drag?.preview) return;
    drag.frame = requestAnimationFrame(() => this.autoScroll());
    // Crossing the bottom edge on the way up from the task list must not move the target.
    if (performance.now() - drag.movedAt < 300) return;
    const {x,y} = drag, box = this.grid.getBoundingClientRect();
    const top = this.grid.scrollTop, left = this.grid.scrollLeft, page = window.scrollY;
    if (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) {
      const edge = (point,min,max) => point < min+18 ? -8 : point > max-18 ? 8 : 0;
      this.grid.scrollBy(drag.edge ? 0 : edge(x,box.left+$('th',this.grid).offsetWidth,box.right),edge(y,box.top+$('thead',this.grid).offsetHeight,box.bottom));
    }
    if (y < 35 && box.top < 0) window.scrollBy(0,-10);
    if (y > innerHeight-35 && box.bottom > innerHeight) window.scrollBy(0,10);
    if (left !== this.grid.scrollLeft || top !== this.grid.scrollTop || page !== window.scrollY) this.highlight();
  }

  end(event) {
    const drag = this.drag;
    if (drag?.id !== event.pointerId) return;
    const cell = this.dropCell(event.clientX,event.clientY);
    this.cancelDrag();
    if (drag.range) {
      const bounds = this.grid.getBoundingClientRect();
      if (event.clientX >= bounds.left && event.clientX <= bounds.right && event.clientY >= bounds.top && event.clientY <= bounds.bottom) {
        this.finishResize(drag,drag.range);
      }
    }
    else if (drag.preview && cell && cell !== drag.source.closest('td')) this.place(drag.key,cell.dataset);
  }

  cancelDrag() {
    const drag = this.drag;
    if (!drag) return;
    this.drag = null;
    cancelAnimationFrame(drag.frame);
    drag.preview?.remove();
    drag.cell?.classList.remove('is-target');
    this.grid.classList.remove('is-moving');
    if (drag.edge) {
      drag.block.classList.remove('is-resizing');
      drag.block.style.setProperty('--offset',(drag.start%30)/30);
      drag.block.style.setProperty('--rows',(drag.end-drag.start)/30);
      $('small',drag.block).textContent = plannerWeekTime(this.data.entries.get(drag.key));
    }
    drag.source.classList.remove('is-dragging');
    if (drag.source.hasPointerCapture(drag.id)) drag.source.releasePointerCapture(drag.id);
  }

  place(key,{date,time,until},edge) {
    const entry = this.data.entries.get(key);
    if (!entry || S.busy) return;
    const repeating = !['once','pending'].includes(entry.recurrence);
    if (repeating && !scheduled(entry,date)) return toast(t('planner_week_repeat_day'),true);
    this.select(null);
    if (!until && (repeating || date === entry.start_date) && time === plannerTime(entry)) return;
    const from = {};
    for (const field of ['recurrence','start_date','scheduled_time','end_date','end_time']) from[field] = entry[field] ?? null;
    const save = () => this.save({id:entry.id,kind:entry.kind,from,date,time,until},edge);
    const newHabit = entry.kind === 'habit' && entry.recurrence === 'pending';
    if (newHabit || repeating) {
      return confirmAction(newHabit ? 'planner_week_start_habit' : until ? 'planner_week_resize_series' : 'planner_week_move_series',() => {
        closeModal();
        return save();
      },{name:entry.name,date:fmt(date,{dateStyle:'full'}),time,until});
    }
    return save();
  }

  async save(payload,edge) {
    if (S.busy) return;
    S.busy = this.saving = true;
    const user = S.user.id;
    try {
      await api('moveCalendarEntry',payload);
      if (user !== S.user?.id) return;
      await refresh();
      if (S.view !== 'week' || !this.grid) return;
      const key = payload.kind+':'+payload.id;
      const target = $(`[data-date="${payload.date}"] [data-week-pick="${key}"]`,this.grid);
      if (!target) return toast(t('planner_week_hidden'));
      const handle = edge && $(`[data-week-edge="${edge}"]`,target.closest('.week-activity'));
      const focus = handle || target;
      focus.focus({preventScroll:true});
      focus.scrollIntoView({block:'nearest',inline:'nearest'});
      toast(t('planner_week_saved',{date:fmt(payload.date,{weekday:'short',day:'numeric',month:'short'}),time:payload.time+(payload.until ? '–'+payload.until : '')}));
    } catch (error) {
      if (error.status === 409 && user === S.user?.id) await refresh().catch(() => {});
      toast(error.message,true);
    } finally {
      S.busy = this.saving = false;
    }
  }
}

const plannerWeek = new PlannerWeek();
