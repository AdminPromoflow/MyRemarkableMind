'use strict';

class MindSpaceFinance {
  constructor(editor) { this.editor = editor; this.states = new Map(); }
  get space() { return this.editor.space; }
  get sheet() { return this.space.draft; }
  state() {
    const key = `${this.space.generation}:${this.space.active.id}`;
    if (!this.states.has(key)) this.states.set(key, {tab:'movements',period:'month',from:'',to:'',project:''});
    return this.states.get(key);
  }
  static field(sheet, key) {
    if (!sheet.finance || !/^[A-Z]+[1-9][0-9]*$/.test(key) || Number(key.replace(/^[A-Z]+/,'')) < 2) return null;
    const column = key.replace(/\d+$/, '');
    return column === 'C' ? 'categories' : column === sheet.finance.type_column ? 'expense_types' : column === sheet.finance.project_column ? 'projects' : null;
  }
  static choices(sheet, field) {
    const column = {categories:'C',expense_types:sheet.finance.type_column,projects:sheet.finance.project_column}[field];
    const names = field === 'projects' ? sheet.finance.projects.map(project => project.name) : sheet.finance[field];
    const result = new Map();
    for (const name of [...names, ...Array.from({length:sheet.rows-1}, (_,i) => sheet.cells[`${column}${i+2}`] || '')]) {
      if (name.trim() && !result.has(name.trim().toLowerCase())) result.set(name.trim().toLowerCase(),name.trim());
    }
    return [...result.values()];
  }
  static period(date, grouping) {
    if (grouping === 'year') return date.iso.slice(0,4);
    if (grouping === 'quarter') return `${date.year}-Q${Math.ceil(date.month/3)}`;
    if (grouping === 'week') {
      const monday = new Date(`${date.iso}T00:00:00Z`);
      monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay()+6)%7);
      return monday.toISOString().slice(0,10);
    }
    return date.iso.slice(0,7);
  }
  static report(sheet, {period='month',from='',to='',project='',projectsOnly=false} = {}) {
    const evaluator = new MindSpaceSheet(sheet), types = new Map(), periods = new Map();
    const empty = () => ({income:0,expense:0,balance:0,count:0});
    const result = {total:empty(),types,periods,breakdown:new Map(),rows:[],missingDates:[],errors:[]};
    const typeNames = new Map(this.choices(sheet,'expense_types').map(name => [name.toLowerCase(),name]));
    const projectNames = new Map(this.choices(sheet,'projects').map(name => [name.toLowerCase(),name]));
    for (const name of typeNames.values()) types.set(name,empty());
    const add = (target,income,expense) => {
      target.income += income; target.expense += expense; target.balance = target.income-target.expense; target.count++;
      if (![target.income,target.expense,target.balance].every(Number.isSafeInteger)) throw new Error('#NUM!');
    };
    for (let row=2; row<=sheet.rows; row++) {
      if (!(sheet.cells[`D${row}`] || '').trim() && !(sheet.cells[`E${row}`] || '').trim()) continue;
      const rawProject = (sheet.cells[`${sheet.finance.project_column}${row}`] || '').trim();
      const projectName = projectNames.get(rawProject.toLowerCase()) || rawProject;
      if (project && projectName.toLowerCase() !== project.trim().toLowerCase() || projectsOnly && !projectName) continue;
      const date = MindSpaceSheet.date(sheet.cells[`A${row}`]);
      if (!date) { result.missingDates.push(row); continue; }
      if (from && date.iso < from || to && date.iso > to) continue;
      const rawType = (sheet.cells[`${sheet.finance.type_column}${row}`] || '').trim();
      const type = typeNames.get(rawType.toLowerCase()) || rawType;
      const bucket = this.period(date,period);
      try {
        const money = column => { const value = evaluator.value(`${column}${row}`); return value === '' || typeof value === 'string' && !value.trim() ? 0 : MindSpaceSheet.cents(value); };
        const income = money('D'), expense = money('E');
        if (!types.has(type)) types.set(type,empty());
        if (!periods.has(bucket)) periods.set(bucket,empty());
        add(result.total,income,expense); add(types.get(type),income,expense); add(periods.get(bucket),income,expense);
        if (!result.breakdown.has(bucket)) result.breakdown.set(bucket,new Map());
        const breakdown = result.breakdown.get(bucket), amount = (breakdown.get(type) || 0)+expense;
        if (!Number.isSafeInteger(amount)) throw new Error('#NUM!');
        breakdown.set(type,amount);
        result.rows.push({row,date:date.iso,type,project:projectName,income,expense,description:sheet.cells[`B${row}`] || ''});
      } catch { result.errors.push(row); }
    }
    result.periods = new Map([...periods].sort(([a],[b]) => a.localeCompare(b)));
    result.rows.sort((a,b) => a.date.localeCompare(b.date) || a.row-b.row);
    return result;
  }
  money(value) { return new Intl.NumberFormat(S.language === 'es' ? 'es-CO' : 'en-US',{minimumFractionDigits:2,maximumFractionDigits:2}).format(value/100); }
  tabs() {
    const state = this.state();
    return `<div class="ms-finance-tabs" role="tablist" aria-label="${esc(t('ms_finance_tabs'))}">${['movements','summary','projects'].map(tab => `<button type="button" role="tab" id="ms-finance-tab-${tab}" aria-controls="ms-finance-panel" aria-selected="${state.tab === tab}" tabindex="${state.tab === tab ? 0 : -1}" data-action="ms-finance-tab" data-tab="${tab}">${esc(t(`ms_finance_${tab}`))}</button>`).join('')}</div>`;
  }
  choiceButton(key) {
    const field = MindSpaceFinance.field(this.sheet,key);
    return field && this.space.can('edit') ? `<button type="button" class="ms-finance-choice" data-action="ms-finance-choice" data-cell="${key}" aria-haspopup="dialog" aria-label="${esc(t(`ms_finance_choose_${field}`))}" title="${esc(t(`ms_finance_choose_${field}`))}">▾</button>` : '';
  }
  async tab(tab) {
    if (!['movements','summary','projects'].includes(tab)) return;
    this.closeChoices(); this.state().tab = tab; this.editor.refresh();
    document.getElementById(`ms-finance-tab-${tab}`)?.focus({preventScroll:true});
  }
  event(type,event) {
    if (this.space.active?.kind !== 'spreadsheet' || !this.sheet?.finance) return false;
    if (type === 'keydown' && event.target.closest?.('.ms-finance-tabs') && ['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) {
      event.preventDefault();
      const tabs = ['movements','summary','projects'], index = tabs.indexOf(this.state().tab);
      void this.tab(tabs[event.key === 'Home' ? 0 : event.key === 'End' ? 2 : (index+(event.key === 'ArrowLeft' ? 2 : 1))%3]); return true;
    }
    const filter = event.target.dataset?.msFinanceFilter;
    if (filter && type === 'change') {
      this.state()[filter] = event.target.value; this.editor.refresh();
      document.querySelector(`[data-ms-finance-filter="${filter}"]`)?.focus({preventScroll:true}); return true;
    }
    if (type === 'keydown' && event.target.dataset?.msCell && (event.key === 'Enter' || event.altKey && event.key === 'ArrowDown') && MindSpaceFinance.field(this.sheet,event.target.dataset.msCell)) {
      event.preventDefault(); void this.openChoices(event.target.dataset.msCell,event.target); return true;
    }
    return false;
  }
  closeChoices() { this.popup?.remove(); this.popup = null; this.popupAbort?.abort(); }
  async openChoices(key, anchor) {
    if (!this.space.can('edit')) return;
    const field = MindSpaceFinance.field(this.sheet,key);
    if (!field) return;
    this.closeChoices(); this.editor.selectCell(key);
    const names = MindSpaceFinance.choices(this.sheet,field), popup = document.createElement('div');
    this.popup = popup; this.popupAbort = new AbortController();
    const {signal} = this.popupAbort, id = this.space.active.id, generation = this.space.generation;
    popup.className = 'ms-finance-options'; popup.setAttribute('role','dialog'); popup.setAttribute('aria-label',t(`ms_finance_choose_${field}`));
    popup.innerHTML = `<button type="button" data-choice="-1">${esc(t('ms_finance_unassigned'))}</button>${names.map((name,index) => `<button type="button" data-choice="${index}" ${name === this.sheet.cells[key] ? 'aria-current="true"' : ''}>${esc(name)}</button>`).join('')}<button type="button" class="ms-finance-create" data-create>${esc(t(`ms_finance_create_${field}`))}</button>`;
    document.body.append(popup);
    const position = () => {
      if (!anchor.isConnected) { this.closeChoices(); return; }
      const rect = anchor.getBoundingClientRect();
      popup.style.left = `${Math.max(8,Math.min(rect.left,window.innerWidth-popup.offsetWidth-8))}px`;
      popup.style.top = `${rect.bottom+4+popup.offsetHeight < window.innerHeight ? rect.bottom+4 : Math.max(8,rect.top-popup.offsetHeight-4)}px`;
    };
    position();
    popup.addEventListener('click', event => {
      const button = event.target.closest('button'); if (!button) return;
      if (this.space.active?.id !== id || this.space.generation !== generation || !this.space.can('edit')) { this.closeChoices(); return; }
      if (button.hasAttribute('data-create')) { this.closeChoices(); void this.create(field,key); return; }
      const name = names[Number(button.dataset.choice)] || '';
      this.sheet.cells[key] = name; if (!name) delete this.sheet.cells[key];
      this.space.changed(); this.closeChoices(); this.editor.recalculate(); this.editor.focusCell(key);
    });
    popup.addEventListener('keydown', event => {
      const buttons = [...popup.querySelectorAll('button')], index = buttons.indexOf(document.activeElement);
      if (event.key === 'Escape') { event.preventDefault(); this.closeChoices(); this.editor.focusCell(key); }
      if (['ArrowUp','ArrowDown','Home','End'].includes(event.key)) { event.preventDefault(); buttons[event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length-1 : (index+(event.key === 'ArrowUp' ? buttons.length-1 : 1))%buttons.length]?.focus(); }
      if (event.key === 'Tab') this.closeChoices();
    });
    document.addEventListener('pointerdown',event => { if (!popup.contains(event.target)) this.closeChoices(); },{signal});
    window.addEventListener('resize',position,{signal});
    document.addEventListener('scroll',event => { if (!popup.contains(event.target)) position(); },{signal,capture:true});
    popup.querySelector('[aria-current],button')?.focus({preventScroll:true});
  }
  async create(field,key=null,projectName=null) {
    const space = this.space, id = space.active.id, generation = space.generation;
    if (!space.can('edit') || !await space.flush() || space.active?.id !== id || space.generation !== generation) return;
    const project = field === 'projects', existing = projectName ? this.sheet.finance.projects.find(p => p.name === projectName) : null;
    openModal(existing ? 'ms_finance_edit_project' : `ms_finance_create_${field}`, `<form id="ms-finance-form"><label class="field"><span>${esc(t('name'))}</span><input name="name" required maxlength="120" value="${esc(existing?.name || '')}"></label>${project ? `<label class="field"><span>${esc(t('description'))}</span><textarea name="description" maxlength="2000">${esc(existing?.description || '')}</textarea></label><div class="form-grid"><label class="field"><span>${esc(t('start_date'))}</span><input type="date" name="start" value="${esc(existing?.start || '')}"></label><label class="field"><span>${esc(t('end_date'))}</span><input type="date" name="end" value="${esc(existing?.end || '')}"></label></div>` : ''}${formFooter(existing ? 'save' : 'create')}</form>`);
    const form = document.getElementById('ms-finance-form');
    form.addEventListener('submit',event => { event.preventDefault(); void space.submit(form,async values => {
      if (space.active?.id !== id || space.generation !== generation || !space.can('edit')) throw new Error(t('error_forbidden'));
      const name = String(values.get('name')).trim(), names = project ? this.sheet.finance.projects.map(value => value.name) : MindSpaceFinance.choices(this.sheet,field);
      if (!name) throw new Error(t('error_validation'));
      if (names.some(value => value.toLowerCase() === name.toLowerCase() && value !== existing?.name)) throw new Error(t('ms_finance_exists'));
      const list = this.sheet.finance[field];
      if (!existing && list.length >= 200) throw new Error(t('ms_finance_limit'));
      const before = JSON.parse(JSON.stringify(this.sheet)), previousProject = this.state().project;
      if (project) {
        const start = values.get('start') || null, end = values.get('end') || null;
        if (start && end && end < start) throw new Error(t('error_date'));
        const entry = {name,description:String(values.get('description')),start,end};
        if (existing) {
          list[list.findIndex(value => value.name === existing.name)] = entry;
          for (let row=2;row<=this.sheet.rows;row++) { const address = `${this.sheet.finance.project_column}${row}`; if ((this.sheet.cells[address] || '').trim().toLowerCase() === existing.name.toLowerCase()) this.sheet.cells[address] = name; }
        } else list.push(entry);
        this.state().project = name;
      } else list.push(name);
      if (key) this.sheet.cells[key] = name;
      space.changed();
      if (!await space.save()) {
        if (space.active?.id === id && space.generation === generation) { space.draft = before; this.state().project = previousProject; }
        throw new Error(space.error || t('error_server'));
      }
      if (space.active?.id !== id || space.generation !== generation) return;
      closeModal(); this.editor.refresh(); if (key) this.editor.focusCell(key);
    }); });
  }
  filters(projects) {
    const state = this.state();
    return `<div class="ms-finance-filters"><label>${esc(t('ms_finance_group'))}<select data-ms-finance-filter="period">${['week','month','quarter','year'].map(period => `<option value="${period}" ${period === state.period ? 'selected' : ''}>${esc(t(`ms_finance_${period}`))}</option>`).join('')}</select></label><label>${esc(t('start_date'))}<input type="date" data-ms-finance-filter="from" value="${esc(state.from)}"></label><label>${esc(t('end_date'))}<input type="date" data-ms-finance-filter="to" value="${esc(state.to)}"></label>${projects ? `<label>${esc(t('ms_finance_project'))}<select data-ms-finance-filter="project"><option value="">${esc(t('ms_finance_all_projects'))}</option>${MindSpaceFinance.choices(this.sheet,'projects').map(name => `<option value="${esc(name)}" ${state.project === name ? 'selected' : ''}>${esc(name)}</option>`).join('')}</select></label>` : ''}</div>`;
  }
  totals(total) {
    return `<dl class="ms-finance-totals">${['income','expense','balance'].map(name => `<div><dt>${esc(t(name === 'balance' ? 'ms_finance_net' : `ms_ledger_${name}`))}</dt><dd>${esc(this.money(total[name]))}</dd></div>`).join('')}</dl>`;
  }
  table(entries,label) {
    return `<div class="ms-finance-table"><table><thead><tr><th scope="col">${esc(label)}</th>${['income','expense','balance'].map(name => `<th scope="col">${esc(t(name === 'balance' ? 'ms_finance_net' : `ms_ledger_${name}`))}</th>`).join('')}</tr></thead><tbody>${entries.map(([name,total]) => `<tr><th scope="row">${esc(name || t('ms_finance_unassigned'))}</th>${['income','expense','balance'].map(field => `<td>${esc(this.money(total[field]))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }
  charts(report) {
    const types = [...report.types], periods = [...report.periods];
    const maxExpense = Math.max(1,...types.map(([,total]) => Math.abs(total.expense)));
    const maxFlow = Math.max(1,...periods.flatMap(([,total]) => [Math.abs(total.income),Math.abs(total.expense)]));
    return `<div class="ms-finance-charts"><section class="ms-finance-card"><h3>${esc(t('ms_finance_by_type'))}</h3><div class="ms-finance-bars">${types.map(([name,total]) => `<div><div class="ms-finance-bar-label"><span>${esc(name || t('ms_finance_unassigned'))}</span><strong>${esc(this.money(total.expense))}</strong></div><div class="ms-finance-track"><i style="width:${Math.abs(total.expense)/maxExpense*100}%" class="${total.expense < 0 ? 'is-negative' : ''}"></i></div></div>`).join('')}</div></section><section class="ms-finance-card"><h3>${esc(t('ms_finance_over_time'))}</h3><p class="ms-finance-legend"><span>${esc(t('ms_ledger_income'))}</span><span>${esc(t('ms_ledger_expense'))}</span></p><div class="ms-finance-timeline" role="img" aria-label="${esc(t('ms_finance_chart_hint'))}">${periods.map(([name,total]) => `<div class="ms-finance-period"><div class="ms-finance-columns">${['income','expense'].map(field => `<i class="ms-flow-${field}${total[field]<0 ? ' is-negative' : ''}" style="height:${Math.abs(total[field])/maxFlow*100}%" title="${esc(`${name} · ${t(`ms_ledger_${field}`)}: ${this.money(total[field])}`)}"></i>`).join('')}</div><span>${esc(name)}</span></div>`).join('')}</div>${this.table(periods,t('ms_finance_period'))}</section></div>${this.table(types,t('ms_finance_expense_type'))}${periods.length ? `<section class="ms-finance-card"><h3>${esc(t('ms_finance_type_period'))}</h3><div class="ms-finance-table ms-finance-breakdown"><table><thead><tr><th scope="col">${esc(t('ms_finance_period'))}</th>${types.map(([name]) => `<th scope="col">${esc(name || t('ms_finance_unassigned'))}</th>`).join('')}</tr></thead><tbody>${periods.map(([period]) => `<tr><th scope="row">${esc(period)}</th>${types.map(([name]) => `<td>${esc(this.money(report.breakdown.get(period)?.get(name) || 0))}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>` : ''}`;
  }
  dashboard() {
    const state = this.state(), projects = state.tab === 'projects';
    const filters = {...state,project:projects ? state.project : ''};
    let body = this.filters(projects);
    if (projects) {
      body += `<div class="ms-finance-project-header"><p>${esc(t('ms_finance_projects_hint'))}</p>${this.space.can('edit') ? `<button type="button" class="btn primary" data-action="ms-finance-project-new">${icon('plus')}${esc(t('ms_finance_create_projects'))}</button>` : ''}</div>`;
      const selected = this.sheet.finance.projects.filter(project => !state.project || project.name === state.project);
      body += `<div class="ms-finance-projects">${selected.map(project => {
        const report = MindSpaceFinance.report(this.sheet,{...filters,project:project.name});
        return `<article class="ms-finance-card"><h3>${esc(project.name)}</h3><p>${esc(project.description)}</p><small>${esc(project.start || '—')} → ${esc(project.end || '—')}</small>${report.errors.length ? `<p class="ms-finance-warning">${esc(t('ms_ledger_amount_error'))}</p>` : this.totals(report.total)}${this.space.can('edit') ? `<button type="button" class="text-btn" data-action="ms-finance-project-edit" data-project="${esc(project.name)}">${esc(t('ms_finance_edit_project'))}</button>` : ''}</article>`;
      }).join('')}</div>`;
    }
    if (state.from && state.to && state.to < state.from) return body+`<p role="alert" class="ms-finance-warning">${esc(t('error_date'))}</p>`;
    const report = MindSpaceFinance.report(this.sheet,{...filters,projectsOnly:projects});
    if (report.missingDates.length) body += `<p class="ms-finance-warning">${esc(t('ms_finance_missing_dates',{rows:report.missingDates.join(', ')}))}</p>`;
    if (report.errors.length) return body+`<p role="alert" class="ms-finance-warning">${esc(t('ms_ledger_amount_error'))} ${esc(t('ms_finance_rows',{rows:report.errors.join(', ')}))}</p>`;
    body += this.totals(report.total);
    if (!report.rows.length) body += `<p class="ms-empty">${esc(t('ms_finance_empty'))}</p>`;
    body += this.charts(report);
    if (projects) body += `<section class="ms-finance-card"><h3>${esc(t('ms_finance_movements'))}</h3><div class="ms-finance-table"><table><thead><tr>${['date','description','ms_finance_project','ms_finance_expense_type','ms_ledger_income','ms_ledger_expense'].map(key => `<th>${esc(t(key))}</th>`).join('')}</tr></thead><tbody>${report.rows.map(row => `<tr><td>${esc(row.date)}</td><td>${esc(row.description)}</td><td>${esc(row.project)}</td><td>${esc(row.type || t('ms_finance_unassigned'))}</td><td>${esc(this.money(row.income))}</td><td>${esc(this.money(row.expense))}</td></tr>`).join('')}</tbody></table></div></section>`;
    return body;
  }
}
