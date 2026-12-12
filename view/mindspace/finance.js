'use strict';

class MindSpaceFinance {
  constructor(editor) { this.editor = editor; this.states = new Map(); }
  get space() { return this.editor.space; }
  get sheet() { return this.space.draft; }
  state() {
    const key = `${this.space.generation}:${this.space.active.id}`;
    if (!this.states.has(key)) this.states.set(key, {tab:'movements',period:'month',from:'',to:'',project:'',chart:'overview',bank:''});
    return this.states.get(key);
  }
  static field(sheet, key) {
    if (!sheet.finance || !/^[A-Z]+[1-9][0-9]*$/.test(key) || Number(key.replace(/^[A-Z]+/,'')) < 2) return null;
    const column = key.replace(/\d+$/, '');
    return column === 'C' ? 'categories' : column === sheet.finance.type_column ? 'movement_types' : column === sheet.finance.project_column ? 'projects' : null;
  }
  static choices(sheet, field) {
    // Type dropdowns use their own lists. Historical and pasted labels still
    // appear in reports, without leaking income options into expense rows.
    if (['income_types','expense_types'].includes(field)) return sheet.finance[field] || [];
    const column = {categories:'C',movement_types:sheet.finance.type_column,projects:sheet.finance.project_column}[field];
    const names = field === 'projects' ? sheet.finance.projects.map(project => project.name) : field === 'movement_types'
      ? [...(sheet.finance.income_types || []),...sheet.finance.expense_types] : sheet.finance[field];
    const result = new Map();
    for (const name of [...names, ...Array.from({length:sheet.rows-1}, (_,i) => sheet.cells[`${column}${i+2}`] || '')]) {
      if (name.trim() && !result.has(name.trim().toLowerCase())) result.set(name.trim().toLowerCase(),name.trim());
    }
    return [...result.values()];
  }
  static movementKind(sheet, key, evaluator = new MindSpaceSheet(sheet)) {
    const row = key.replace(/^[A-Z]+/,'');
    const amounts = ['D','E'].map(column => {
      const raw = (sheet.cells[`${column}${row}`] || '').trim();
      try { return {filled:Boolean(raw),active:Boolean(raw) && MindSpaceSheet.cents(evaluator.value(`${column}${row}`)) !== 0}; }
      catch { return {filled:Boolean(raw),active:Boolean(raw)}; }
    });
    const [income,expense] = amounts.some(amount => amount.active) ? amounts.map(amount => amount.active) : amounts.map(amount => amount.filled);
    return income && expense ? 'mixed' : income ? 'income' : expense ? 'expense' : '';
  }
  typeError(key, evaluator) {
    if (MindSpaceFinance.field(this.sheet,key) !== 'movement_types') return '';
    const kind = MindSpaceFinance.movementKind(this.sheet,key,evaluator);
    if (kind === 'mixed') return t('ms_finance_separate_movements');
    if (!kind) return '';
    const name = (this.sheet.cells[key] || '').trim().toLowerCase();
    const matches = field => MindSpaceFinance.choices(this.sheet,field).some(option => option.toLowerCase() === name);
    return name && !matches(`${kind}_types`) && matches(kind === 'income' ? 'expense_types' : 'income_types') ? t('ms_finance_type_mismatch') : '';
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
    const typeNames = new Map(this.choices(sheet,'movement_types').map(name => [name.toLowerCase(),name]));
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
    return `<div class="ms-finance-tabs" role="tablist" aria-label="${esc(t('ms_finance_tabs'))}">${['movements','summary','projects','banks'].map(tab => `<button type="button" role="tab" id="ms-finance-tab-${tab}" aria-controls="ms-finance-panel" aria-selected="${state.tab === tab}" tabindex="${state.tab === tab ? 0 : -1}" data-action="ms-finance-tab" data-tab="${tab}">${esc(t(`ms_finance_${tab}`))}</button>`).join('')}</div>`;
  }
  choiceButton(key) {
    const field = MindSpaceFinance.field(this.sheet,key);
    return field && this.space.can('edit') ? `<button type="button" class="ms-finance-choice" data-action="ms-finance-choice" data-cell="${key}" aria-haspopup="dialog" aria-label="${esc(t(`ms_finance_choose_${field}`))}" title="${esc(t(`ms_finance_choose_${field}`))}">▾</button>` : '';
  }
  async tab(tab) {
    if (!['movements','summary','projects','banks'].includes(tab)) return;
    this.closeChoices(); this.state().tab = tab; this.editor.refresh();
    document.getElementById(`ms-finance-tab-${tab}`)?.focus({preventScroll:true});
  }
  event(type,event) {
    if (this.space.active?.kind !== 'spreadsheet' || !this.sheet?.finance) return false;
    const bankTab = event.target.closest?.('[data-ms-bank-tab]');
    if (bankTab && (type === 'click' || type === 'keydown' && ['ArrowLeft','ArrowRight','Home','End'].includes(event.key))) {
      const banks = this.sheet.finance.banks || [], index = banks.findIndex(bank => bank.id === bankTab.dataset.msBankTab);
      if (index < 0) return false;
      event.preventDefault();
      const next = type === 'click' ? index : event.key === 'Home' ? 0 : event.key === 'End' ? banks.length-1 : (index+(event.key === 'ArrowLeft' ? banks.length-1 : 1))%banks.length;
      this.state().bank = banks[next].id; this.editor.refresh();
      document.querySelector(`[data-ms-bank-tab="${banks[next].id}"]`)?.focus({preventScroll:true}); return true;
    }
    const bankAction = event.target.closest?.('[data-ms-bank-edit]');
    if (bankAction && type === 'click') { event.preventDefault(); void this.bankForm(bankAction.dataset.msBankEdit || null); return true; }
    const drill = event.target.closest?.('[data-ms-finance-drill]');
    if (drill && (type === 'click' || type === 'keydown' && ['Enter',' '].includes(event.key))) {
      const view = drill.dataset.msFinanceDrill;
      if (!['overview','income','other','expense'].includes(view)) return false;
      event.preventDefault(); this.state().chart = view; this.editor.refresh();
      document.querySelector(view === 'overview' ? '[data-ms-finance-drill="income"]' : '.ms-finance-chart-back')?.focus({preventScroll:true});
      return true;
    }
    if (type === 'keydown' && event.target.closest?.('.ms-finance-tabs') && ['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) {
      event.preventDefault();
      const tabs = ['movements','summary','projects','banks'], index = tabs.indexOf(this.state().tab);
      void this.tab(tabs[event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length-1 : (index+(event.key === 'ArrowLeft' ? tabs.length-1 : 1))%tabs.length]); return true;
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
    const kind = field === 'movement_types' ? MindSpaceFinance.movementKind(this.sheet,key) : '';
    const fields = field === 'movement_types' ? (['income','expense'].includes(kind) ? [`${kind}_types`] : ['income_types','expense_types']) : [field];
    const names = [], popup = document.createElement('div');
    this.popup = popup; this.popupAbort = new AbortController();
    const {signal} = this.popupAbort, id = this.space.active.id, generation = this.space.generation;
    popup.className = 'ms-finance-options'; popup.setAttribute('role','dialog'); popup.setAttribute('aria-label',t(`ms_finance_choose_${field}`));
    popup.innerHTML = `<button type="button" data-choice="-1">${esc(t('ms_finance_unassigned'))}</button>${kind === 'mixed' ? `<p class="ms-finance-choice-hint">${esc(t('ms_finance_separate_movements'))}</p>` : ''}${fields.map(listField => {
      const options = MindSpaceFinance.choices(this.sheet,listField).map(name => {
        const index = names.push(name)-1;
        return `<button type="button" data-choice="${index}" ${name === this.sheet.cells[key] ? 'aria-current="true"' : ''}>${esc(name)}</button>`;
      }).join('');
      return `${fields.length > 1 ? `<p class="ms-finance-choice-heading">${esc(t(`ms_finance_${listField}`))}</p>` : ''}${options}<button type="button" class="ms-finance-create" data-create="${listField}">${esc(t(`ms_finance_create_${listField}`))}</button>`;
    }).join('')}`;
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
      if (button.hasAttribute('data-create')) { this.closeChoices(); void this.create(button.dataset.create,key); return; }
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
      const name = String(values.get('name')).trim(), names = project ? this.sheet.finance.projects.map(value => value.name) : MindSpaceFinance.choices(this.sheet,['income_types','expense_types'].includes(field) ? 'movement_types' : field);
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
  async bankForm(bankId = null) {
    const space = this.space, id = space.active.id, generation = space.generation;
    if (!space.can('edit') || !await space.flush() || space.active?.id !== id || space.generation !== generation) return;
    const existing = (this.sheet.finance.banks || []).find(bank => bank.id === bankId);
    if (bankId && !existing) return;
    const newId = existing?.id || crypto.randomUUID();
    openModal(existing ? 'ms_finance_bank_edit' : 'ms_finance_bank_add', `<form id="ms-bank-form"><p class="ms-add-context">${esc(t('ms_finance_bank_form_hint'))}</p><label class="field"><span>${esc(t('ms_finance_bank_name'))}</span><input name="name" required maxlength="120" value="${esc(existing?.name || '')}" autocomplete="off"></label><label class="field"><span>${esc(t('ms_finance_bank_url'))}</span><input name="url" type="url" pattern="https://.*" maxlength="2000" placeholder="https://" value="${esc(existing?.url || '')}"></label>${formFooter(existing ? 'save' : 'create')}</form>`);
    const form = document.getElementById('ms-bank-form');
    form.addEventListener('submit',event => { event.preventDefault(); void space.submit(form,async values => {
      if (space.active?.id !== id || space.generation !== generation || !space.can('edit')) throw new Error(t('error_forbidden'));
      const banks = this.sheet.finance.banks || [], name = String(values.get('name')).trim(), url = String(values.get('url')).trim();
      if (!name) throw new Error(t('error_validation'));
      if (banks.some(bank => bank.id !== newId && bank.name.toLowerCase() === name.toLowerCase())) throw new Error(t('ms_finance_exists'));
      if (!existing && banks.length >= 20) throw new Error(t('ms_finance_bank_limit'));
      const before = JSON.parse(JSON.stringify(this.sheet)), selected = this.state().bank;
      const bank = {id:newId,name,url};
      this.sheet.finance.banks = existing ? banks.map(entry => entry.id === newId ? bank : entry) : [...banks,bank];
      this.state().bank = newId; space.changed();
      if (!await space.save()) {
        if (space.active?.id === id && space.generation === generation) { space.draft = before; this.state().bank = selected; }
        throw new Error(space.error || t('error_server'));
      }
      if (space.active?.id !== id || space.generation !== generation) return;
      closeModal(); this.editor.refresh(); document.querySelector(`[data-ms-bank-tab="${newId}"]`)?.focus({preventScroll:true});
    }); });
  }
  banksDashboard() {
    const banks = this.sheet.finance.banks || [], editable = this.space.can('edit');
    const selected = banks.find(bank => bank.id === this.state().bank) || banks[0];
    const add = `<button type="button" class="btn primary" data-ms-bank-edit="">${icon('plus')}${esc(t('ms_finance_bank_connect'))}</button>`;
    const header = `<header class="ms-banks-heading"><div><h2>${esc(t('ms_finance_banks'))}</h2><p>${esc(t('ms_finance_banks_hint'))}</p></div>${banks.length && editable ? add : ''}</header>`;
    if (!selected) return `${header}<section class="ms-bank-empty"><span class="ms-bank-mark" aria-hidden="true">↔</span><h3>${esc(t('ms_finance_banks_empty'))}</h3><p>${esc(t('ms_finance_banks_empty_hint'))}</p>${editable ? add : ''}</section>`;
    let url = '';
    try { const parsed = new URL(selected.url); if (parsed.protocol === 'https:' && !parsed.username && !parsed.password) url = parsed.href; } catch {}
    return `${header}<div class="ms-bank-tabs" role="tablist" aria-label="${esc(t('ms_finance_banks'))}">${banks.map(bank => `<button type="button" role="tab" id="ms-bank-tab-${esc(bank.id)}" aria-controls="ms-bank-panel" aria-selected="${bank.id === selected.id}" tabindex="${bank.id === selected.id ? 0 : -1}" data-ms-bank-tab="${esc(bank.id)}">${esc(bank.name)}</button>`).join('')}</div><section id="ms-bank-panel" role="tabpanel" aria-labelledby="ms-bank-tab-${esc(selected.id)}"><div class="ms-bank-connection"><div class="ms-bank-identity"><span class="ms-bank-mark" aria-hidden="true">${esc(selected.name.slice(0,1).toUpperCase())}</span><div><h3>${esc(selected.name)}</h3><span class="ms-bank-status">${esc(t('ms_finance_bank_pending'))}</span></div></div><p>${esc(t('ms_finance_bank_pending_hint'))}</p><div class="ms-bank-actions">${url ? `<a class="text-btn" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(t('ms_finance_bank_open'))} ↗</a>` : ''}${editable ? `<button type="button" class="text-btn" data-ms-bank-edit="${esc(selected.id)}">${esc(t('ms_finance_bank_edit'))}</button>` : ''}</div></div><section class="ms-finance-card ms-bank-register"><header class="ms-banks-heading"><h3>${esc(t('ms_finance_bank_register',{bank:selected.name}))}</h3><button type="button" class="btn" disabled aria-describedby="ms-bank-import-hint">${esc(t('ms_finance_bank_import'))}</button></header><p id="ms-bank-import-hint">${esc(t('ms_finance_bank_import_hint'))}</p><div class="ms-finance-table"><table><thead><tr>${['date','description','ms_ledger_income','ms_ledger_expense','ms_ledger_balance'].map(key => `<th scope="col">${esc(t(key))}</th>`).join('')}</tr></thead><tbody></tbody></table></div><p class="ms-bank-register-empty">${esc(t('ms_finance_bank_no_movements'))}</p></section></section>`;
  }
  totals(total) {
    return `<dl class="ms-finance-totals">${['income','expense','balance'].map(name => `<div><dt>${esc(t(name === 'balance' ? 'ms_finance_net' : `ms_ledger_${name}`))}</dt><dd>${esc(this.money(total[name]))}</dd></div>`).join('')}</dl>`;
  }
  static allocations(total) {
    // Round each 10% allocation to cents before summing B; refunds round symmetrically.
    const rounded = Number((BigInt(Math.abs(total.income))+5n)/10n);
    const tenth = rounded ? rounded*Math.sign(total.income) : 0;
    const other = tenth*3, general = total.income-other-total.expense;
    return {tenth,other,general,valid:Number.isSafeInteger(general)};
  }
  summaryTotals(total) {
    const {other,general} = MindSpaceFinance.allocations(total);
    const values = [['income',total.income],['other',other],['expense',total.expense],['general',general]];
    return `<dl class="ms-finance-totals ms-finance-summary-totals">${values.map(([name,amount]) => `<div data-ms-finance-total="${name}"><dt>${esc(t(`ms_finance_total_${name}`))}</dt><dd>${esc(this.money(amount))}</dd></div>`).join('')}</dl>`;
  }
  table(entries,label) {
    const balanceLabel = this.state().tab === 'summary' ? 'ms_finance_before_other' : 'ms_finance_net';
    return `<div class="ms-finance-table"><table><thead><tr><th scope="col">${esc(label)}</th>${['income','expense','balance'].map(name => `<th scope="col">${esc(t(name === 'balance' ? balanceLabel : `ms_ledger_${name}`))}</th>`).join('')}</tr></thead><tbody>${entries.map(([name,total]) => `<tr><th scope="row">${esc(name || t('ms_finance_unassigned'))}</th>${['income','expense','balance'].map(field => `<td>${esc(this.money(total[field]))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }
  summaryGroups(report, view) {
    if (view === 'overview') return [
      {id:'income',name:t('ms_finance_total_income'),amount:report.total.income,color:'#36a994'},
      {id:'other',name:t('ms_finance_total_other'),amount:MindSpaceFinance.allocations(report.total).other,color:'#659ad1'},
      {id:'expense',name:t('ms_finance_total_expense'),amount:report.total.expense,color:'#8d70d0'}
    ];
    if (view === 'other') return ['saving','debt','investment'].map((name,index) => ({name:t(`ms_finance_allocation_${name}`),amount:MindSpaceFinance.allocations(report.total).tenth,color:['#659ad1','#e9a25b','#36a994'][index]}));
    const names = MindSpaceFinance.choices(this.sheet,`${view}_types`), palette = ['#36a994','#659ad1','#8d70d0','#e9a25b','#cd76a0','#99a966'];
    return [...report.types].filter(([name,total]) => total[view] !== 0 || names.includes(name))
      .map(([name,total],index) => ({name:name || t('ms_finance_unassigned'),amount:total[view],color:palette[index%palette.length]}));
  }
  static donutPath(start, fraction) {
    const point = (radius,part) => [90+radius*Math.cos((part-.25)*Math.PI*2),90+radius*Math.sin((part-.25)*Math.PI*2)].join(',');
    if (fraction >= 1) return 'M90,10 A80,80 0 1,1 90,170 A80,80 0 1,1 90,10 L90,30 A60,60 0 1,0 90,150 A60,60 0 1,0 90,30 Z';
    const end = start+fraction, large = fraction > .5 ? 1 : 0;
    return `M${point(80,start)} A80,80 0 ${large},1 ${point(80,end)} L${point(60,end)} A60,60 0 ${large},0 ${point(60,start)} Z`;
  }
  summaryDistribution(report) {
    const view = this.state().chart || 'overview', overview = view === 'overview', groups = this.summaryGroups(report,view);
    const title = t(overview ? 'ms_finance_abc' : view === 'other' ? 'ms_finance_total_other' : `ms_finance_${view}_types`);
    const signed = groups.some(group => group.amount < 0), sum = groups.reduce((total,group) => total+group.amount,0);
    const center = this.money(overview ? MindSpaceFinance.allocations(report.total).general : sum);
    const centerLabel = t(overview ? 'ms_finance_total_general' : 'ms_finance_selected_total');
    const drill = group => group.id ? `data-ms-finance-drill="${group.id}"` : '';
    const accessibleName = group => `${group.name}: ${this.money(group.amount)}${group.id ? `. ${t('ms_finance_view_breakdown')}` : ''}`;
    const item = group => `<${group.id ? 'button type="button"' : 'div'} class="ms-finance-chart-item" ${drill(group)} style="--segment-color:${group.color}" ${group.id ? `aria-label="${esc(accessibleName(group))}"` : ''}><i aria-hidden="true"></i><span>${esc(group.name)}</span><strong>${esc(this.money(group.amount))}</strong>${group.id ? '<span aria-hidden="true">›</span>' : ''}</${group.id ? 'button' : 'div'}>`;
    let content;
    if (signed) {
      const max = Math.max(1,...groups.map(group => Math.abs(group.amount)));
      content = `<div class="ms-finance-signed-bars">${groups.map(group => `<div style="--segment-color:${group.color}">${item(group)}<div class="ms-finance-signed-track"><i style="left:${group.amount < 0 ? 50-Math.abs(group.amount)/max*50 : 50}%;width:${Math.abs(group.amount)/max*50}%"></i></div></div>`).join('')}</div>`;
    } else {
      let offset = 0;
      const arcs = groups.filter(group => group.amount > 0).map(group => {
        const fraction = group.amount/sum, path = MindSpaceFinance.donutPath(offset,fraction); offset += fraction;
        return `<path class="ms-finance-arc" d="${path}" fill="${group.color}" ${drill(group)} ${group.id ? `role="button" tabindex="0" aria-label="${esc(accessibleName(group))}"` : ''}><title>${esc(accessibleName(group))}</title></path>`;
      }).join('');
      content = `<div class="ms-finance-donut ms-finance-summary-donut" role="group" aria-label="${esc(title+'. '+centerLabel+': '+center)}"><svg viewBox="0 0 180 180" role="group" aria-label="${esc(title)}"><circle class="ms-finance-donut-track" cx="90" cy="90" r="70" fill="none" stroke-width="20"/>${arcs}</svg><div class="ms-finance-donut-center" aria-hidden="true"><span>${esc(centerLabel)}</span><strong>${esc(center)}</strong></div></div><ul class="ms-finance-distribution-legend ms-finance-summary-legend">${groups.map(group => `<li>${item(group)}</li>`).join('')}</ul>`;
    }
    return `<section class="ms-finance-card ms-finance-distribution" data-ms-finance-chart="${view}"><header class="ms-finance-chart-heading"><div><span class="ms-finance-eyebrow">${esc(t('ms_finance_distribution'))}</span><h3>${esc(title)}</h3></div>${overview ? '' : `<button type="button" class="text-btn ms-finance-chart-back" data-ms-finance-drill="overview">← ${esc(t('ms_finance_back_overview'))}</button>`}</header>${content}<div class="ms-finance-chart-footer"><p>${esc(t(overview ? 'ms_finance_drill_hint' : view === 'other' ? 'ms_finance_allocation_hint' : 'ms_finance_detail_hint'))}</p></div></section>`;
  }
  distributionChart(report) {
    const palette = ['#8d70d0','#36a994','#e9a25b','#659ad1','#cd76a0','#99a966'];
    const entries = [...report.types].filter(([,total]) => total.expense !== 0).sort((a,b) => Math.abs(b[1].expense)-Math.abs(a[1].expense));
    const signed = entries.some(([,total]) => total.expense < 0);
    let content;
    if (signed) {
      const max = Math.max(1,...entries.map(([,total]) => Math.abs(total.expense)));
      content = `<div class="ms-finance-signed-bars">${entries.map(([name,total],index) => `<div style="--segment-color:${palette[index%palette.length]}"><div class="ms-finance-bar-label"><span>${esc(name || t('ms_finance_unassigned'))}</span><strong>${esc(this.money(total.expense))}</strong></div><div class="ms-finance-signed-track"><i style="left:${total.expense < 0 ? 50-Math.abs(total.expense)/max*50 : 50}%;width:${Math.abs(total.expense)/max*50}%"></i></div></div>`).join('')}</div>`;
    } else {
      const groups = entries.slice(0,5).map(([name,total]) => ({name,amount:total.expense}));
      if (entries.length > 5) groups.push({name:t('ms_finance_other_types'),amount:entries.slice(5).reduce((sum,[,total]) => sum+total.expense,0)});
      let offset = 0;
      const arcs = groups.map((group,index) => {
        const percent = group.amount/report.total.expense*100, arc = `<circle cx="90" cy="90" r="70" pathLength="100" fill="none" stroke="${palette[index]}" stroke-width="19" stroke-dasharray="${percent} ${100-percent}" stroke-dashoffset="${-offset}" transform="rotate(-90 90 90)"/>`;
        offset += percent; return arc;
      }).join('');
      content = `<div class="ms-finance-donut" role="img" aria-label="${esc(t('ms_finance_by_type')+': '+this.money(report.total.expense))}"><svg viewBox="0 0 180 180" aria-hidden="true"><circle class="ms-finance-donut-track" cx="90" cy="90" r="70" fill="none" stroke-width="19"/>${arcs}</svg><div class="ms-finance-donut-center" aria-hidden="true"><span>${esc(t('ms_ledger_expense'))}</span><strong>${esc(this.money(report.total.expense))}</strong></div></div><ul class="ms-finance-distribution-legend">${groups.map((group,index) => `<li style="--segment-color:${palette[index]}"><i aria-hidden="true"></i><span>${esc(group.name || t('ms_finance_unassigned'))}</span><strong title="${esc(this.money(group.amount))}">${new Intl.NumberFormat(S.language === 'es' ? 'es-CO' : 'en-US',{style:'percent',maximumFractionDigits:1}).format(group.amount/report.total.expense)}</strong></li>`).join('')}${groups.length ? '' : `<li class="ms-finance-no-expenses">${esc(t('ms_finance_no_expenses'))}</li>`}</ul>`;
    }
    return `<section class="ms-finance-card ms-finance-distribution"><header class="ms-finance-chart-heading"><div><span class="ms-finance-eyebrow">${esc(t('ms_finance_distribution'))}</span><h3>${esc(t('ms_finance_by_type'))}</h3></div></header>${content}</section>`;
  }
  charts(report) { return `<div class="ms-finance-charts">${this.state().tab === 'summary' ? this.summaryDistribution(report) : this.distributionChart(report)}</div>`; }
  details(report) {
    const types = [...report.types], periods = [...report.periods];
    return `<section class="ms-finance-card"><h3>${esc(t('ms_finance_over_time'))}</h3>${this.table(periods,t('ms_finance_period'))}</section>${this.table(types,t('ms_finance_movement_type'))}${periods.length ? `<section class="ms-finance-card"><h3>${esc(t('ms_finance_type_period'))}</h3><div class="ms-finance-table ms-finance-breakdown"><table><thead><tr><th scope="col">${esc(t('ms_finance_period'))}</th>${types.map(([name]) => `<th scope="col">${esc(name || t('ms_finance_unassigned'))}</th>`).join('')}</tr></thead><tbody>${periods.map(([period]) => `<tr><th scope="row">${esc(period)}</th>${types.map(([name]) => `<td>${esc(this.money(report.breakdown.get(period)?.get(name) || 0))}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>` : ''}`;
  }
  dashboard() {
    const state = this.state(), projects = state.tab === 'projects';
    if (state.tab === 'banks') return this.banksDashboard();
    const filters = {...state,project:projects ? state.project : ''};
    const invalidRange = state.from && state.to && state.to < state.from;
    const report = invalidRange ? null : MindSpaceFinance.report(this.sheet,{...filters,projectsOnly:projects});
    const invalidAllocation = report && !projects && !report.errors.length && !MindSpaceFinance.allocations(report.total).valid;
    let body = invalidRange ? `<p role="alert" class="ms-finance-warning">${esc(t('error_date'))}</p>` : report.errors.length
      ? `<p role="alert" class="ms-finance-warning">${esc(t('ms_ledger_amount_error'))} ${esc(t('ms_finance_rows',{rows:report.errors.join(', ')}))}</p>` : invalidAllocation
      ? `<p role="alert" class="ms-finance-warning">${esc(t('ms_ledger_amount_error'))}</p>` : this.charts(report);
    body += `<section class="ms-finance-filter-panel" aria-label="${esc(t('ms_finance_filters'))}">${this.filters(projects)}</section>`;
    if (report?.missingDates.length) body += `<p class="ms-finance-warning">${esc(t('ms_finance_missing_dates',{rows:report.missingDates.join(', ')}))}</p>`;
    if (report && !report.errors.length && !invalidAllocation) body += projects ? this.totals(report.total) : this.summaryTotals(report.total);
    if (projects) {
      body += `<div class="ms-finance-project-header"><p>${esc(t('ms_finance_projects_hint'))}</p>${this.space.can('edit') ? `<button type="button" class="btn primary" data-action="ms-finance-project-new">${icon('plus')}${esc(t('ms_finance_create_projects'))}</button>` : ''}</div>`;
      if (!invalidRange) body += `<div class="ms-finance-projects">${this.sheet.finance.projects.filter(project => !state.project || project.name === state.project).map(project => {
        const report = MindSpaceFinance.report(this.sheet,{...filters,project:project.name});
        return `<article class="ms-finance-card"><h3>${esc(project.name)}</h3><p>${esc(project.description)}</p><small>${esc(project.start || '—')} → ${esc(project.end || '—')}</small>${report.errors.length ? `<p class="ms-finance-warning">${esc(t('ms_ledger_amount_error'))}</p>` : this.totals(report.total)}${this.space.can('edit') ? `<button type="button" class="text-btn" data-action="ms-finance-project-edit" data-project="${esc(project.name)}">${esc(t('ms_finance_edit_project'))}</button>` : ''}</article>`;
      }).join('')}</div>`;
    }
    if (!report || report.errors.length || invalidAllocation) return body;
    body += this.details(report);
    if (projects) body += `<section class="ms-finance-card"><h3>${esc(t('ms_finance_movements'))}</h3><div class="ms-finance-table"><table><thead><tr>${['date','description','ms_finance_project','ms_finance_movement_type','ms_ledger_income','ms_ledger_expense'].map(key => `<th>${esc(t(key))}</th>`).join('')}</tr></thead><tbody>${report.rows.map(row => `<tr><td>${esc(row.date)}</td><td>${esc(row.description)}</td><td>${esc(row.project)}</td><td>${esc(row.type || t('ms_finance_unassigned'))}</td><td>${esc(this.money(row.income))}</td><td>${esc(this.money(row.expense))}</td></tr>`).join('')}</tbody></table></div></section>`;
    return body;
  }
}
