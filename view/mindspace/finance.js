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
  static chartScale(periods) {
    const values = periods.flatMap(([,total]) => [total.income,total.expense]);
    const minimum = Math.min(0,...values), maximum = Math.max(0,...values);
    const target = Math.max(1,(maximum-minimum)/4), magnitude = 10 ** Math.floor(Math.log10(target));
    const step = [1,2,2.5,5,10].map(value => value*magnitude).find(value => value >= target);
    const low = Math.floor(minimum/step)*step, high = Math.max(low+step,Math.ceil(maximum/step)*step);
    const y = value => (high-value)/(high-low)*100;
    const ticks = Array.from({length:Math.round((high-low)/step)+1},(_,i) => ({value:high-i*step,y:y(high-i*step)}));
    const points = periods.map(([period,total],i) => ({period,...total,x:(i+.5)/periods.length*100,incomeY:y(total.income),expenseY:y(total.expense)}));
    return {ticks,points,zero:y(0)};
  }
  periodLabel(period) {
    if (/^\d{4}-Q\d$/.test(period)) return period.replace('-Q',S.language === 'es' ? ' · T' : ' · Q');
    if (/^\d{4}$/.test(period)) return period;
    const date = new Date(`${period.length === 7 ? period+'-01' : period}T00:00:00Z`);
    return new Intl.DateTimeFormat(S.language === 'es' ? 'es-CO' : 'en-US',{month:'short',year:'2-digit',...(period.length > 7 ? {day:'numeric'} : {}),timeZone:'UTC'}).format(date);
  }
  flowChart(report) {
    const periods = [...report.periods], scale = MindSpaceFinance.chartScale(periods), state = this.state();
    const scope = [state.tab === 'projects' ? state.project || t('ms_finance_all_projects') : '',t(`ms_finance_${state.period}`),state.from || state.to ? `${state.from || '…'} — ${state.to || '…'}` : t('ms_finance_all_dates')].filter(Boolean).join(' · ');
    const id = `ms-flow-${this.space.active.id}-${state.tab}`;
    const series = ['income','expense'].map(field => {
      if (scale.points.length === 1) {
        const point = scale.points[0], top = Math.min(point[`${field}Y`],scale.zero)*2.4;
        return `<rect x="${field === 'income' ? 340 : 530}" y="${top}" width="130" height="${Math.abs(point[`${field}Y`]-scale.zero)*2.4}" rx="6" fill="var(--flow-${field})" fill-opacity=".85"/>`;
      }
      const points = scale.points.map(point => `${point.x*10},${point[`${field}Y`]*2.4}`).join(' ');
      const area = scale.points.length > 1 ? `<polygon points="${scale.points[0].x*10},${scale.zero*2.4} ${points} ${scale.points.at(-1).x*10},${scale.zero*2.4}" fill="url(#${id}-${field})"/>` : '';
      return `${area}<polyline class="ms-finance-line ms-finance-line-${field}" points="${points}" fill="none" vector-effect="non-scaling-stroke"/>`;
    }).join('');
    const axisNumber = value => new Intl.NumberFormat(S.language === 'es' ? 'es-CO' : 'en-US',{notation:'compact',maximumFractionDigits:2}).format(value/100);
    const plot = `<div class="ms-finance-timeline"><div class="ms-finance-y-axis" aria-hidden="true">${scale.ticks.map(tick => `<span style="top:${tick.y}%">${esc(axisNumber(tick.value))}</span>`).join('')}</div><div class="ms-finance-plot-scroll"><div class="ms-finance-plot-content" style="min-width:${Math.max(0,periods.length > 5 ? periods.length*72 : 0)}px"><div class="ms-finance-plot">
      <div class="ms-finance-grid" aria-hidden="true">${scale.ticks.map(tick => `<i class="${tick.value === 0 ? 'is-zero' : ''}" style="top:${tick.y}%"></i>`).join('')}</div>
      <svg class="ms-finance-flow-svg" viewBox="0 0 1000 240" preserveAspectRatio="none" aria-hidden="true"><defs>${['income','expense'].map(field => `<linearGradient id="${id}-${field}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" class="ms-finance-gradient-${field}" stop-opacity=".24"/><stop offset="100%" class="ms-finance-gradient-${field}" stop-opacity=".02"/></linearGradient>`).join('')}</defs>${series}</svg>
      ${scale.points.map((point,index) => `<button type="button" class="ms-finance-period-point" style="left:${index/periods.length*100}%;width:${100/periods.length}%;--income-y:${point.incomeY}%;--expense-y:${point.expenseY}%" aria-label="${esc(`${point.period} · ${t('ms_ledger_income')}: ${this.money(point.income)} · ${t('ms_ledger_expense')}: ${this.money(point.expense)}`)}">${scale.points.length > 1 ? '<i class="ms-finance-dot ms-finance-dot-income"></i><i class="ms-finance-dot ms-finance-dot-expense"></i>' : ''}<span class="ms-finance-tooltip ${index === 0 ? 'is-first' : index === periods.length-1 ? 'is-last' : ''}" aria-hidden="true"><strong>${esc(this.periodLabel(point.period))}</strong><span>${esc(t('ms_ledger_income'))}<b>${esc(this.money(point.income))}</b></span><span>${esc(t('ms_ledger_expense'))}<b>${esc(this.money(point.expense))}</b></span></span></button>`).join('')}
      </div><div class="ms-finance-x-axis" aria-hidden="true">${periods.map(([period]) => `<span>${esc(this.periodLabel(period))}</span>`).join('')}</div></div></div></div>`;
    return `<section class="ms-finance-card ms-finance-flow-card" aria-label="${esc(t('ms_finance_over_time'))}"><header class="ms-finance-chart-heading"><div><span class="ms-finance-eyebrow">${esc(t('ms_finance_cash_flow'))}</span><h3>${esc(t('ms_finance_over_time'))}</h3><p>${esc(scope)}</p></div><span class="ms-finance-count">${esc(t('ms_finance_movement_count',{count:report.rows.length}))}</span></header><div class="ms-finance-legend"><span>${esc(t('ms_ledger_income'))}</span><span>${esc(t('ms_ledger_expense'))}</span></div>${periods.length ? plot : `<div class="ms-finance-chart-empty"><span aria-hidden="true">↗</span><p>${esc(t('ms_finance_empty'))}</p></div>`}<p class="ms-finance-chart-caption">${esc(t('ms_finance_chart_hint'))}</p></section>`;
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
      content = `<div class="ms-finance-donut" role="img" aria-label="${esc(t('ms_finance_by_type')+': '+this.money(report.total.expense))}"><svg viewBox="0 0 180 180" aria-hidden="true"><circle class="ms-finance-donut-track" cx="90" cy="90" r="70" fill="none" stroke-width="19"/>${arcs}</svg><div class="ms-finance-donut-center" aria-hidden="true"><span>${esc(t('ms_ledger_expense'))}</span><strong>${esc(this.money(report.total.expense))}</strong></div></div><ul class="ms-finance-distribution-legend">${groups.map((group,index) => `<li style="--segment-color:${palette[index]}"><i aria-hidden="true"></i><span>${esc(group.name || t('ms_finance_unassigned'))}</span><strong title="${esc(this.money(group.amount))}">${new Intl.NumberFormat(S.language === 'es' ? 'es-CO' : 'en-US',{style:'percent',maximumFractionDigits:1}).format(group.amount/report.total.expense)}</strong></li>`).join('')}</ul>${groups.length ? '' : `<p class="ms-finance-no-expenses">${esc(t('ms_finance_no_expenses'))}</p>`}`;
    }
    return `<section class="ms-finance-card ms-finance-distribution"><header class="ms-finance-chart-heading"><div><span class="ms-finance-eyebrow">${esc(t('ms_finance_distribution'))}</span><h3>${esc(t('ms_finance_by_type'))}</h3></div></header>${content}</section>`;
  }
  charts(report) { return `<div class="ms-finance-charts">${this.flowChart(report)}${this.distributionChart(report)}</div>`; }
  details(report) {
    const types = [...report.types], periods = [...report.periods];
    return `<section class="ms-finance-card"><h3>${esc(t('ms_finance_over_time'))}</h3>${this.table(periods,t('ms_finance_period'))}</section>${this.table(types,t('ms_finance_expense_type'))}${periods.length ? `<section class="ms-finance-card"><h3>${esc(t('ms_finance_type_period'))}</h3><div class="ms-finance-table ms-finance-breakdown"><table><thead><tr><th scope="col">${esc(t('ms_finance_period'))}</th>${types.map(([name]) => `<th scope="col">${esc(name || t('ms_finance_unassigned'))}</th>`).join('')}</tr></thead><tbody>${periods.map(([period]) => `<tr><th scope="row">${esc(period)}</th>${types.map(([name]) => `<td>${esc(this.money(report.breakdown.get(period)?.get(name) || 0))}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>` : ''}`;
  }
  dashboard() {
    const state = this.state(), projects = state.tab === 'projects';
    const filters = {...state,project:projects ? state.project : ''};
    const invalidRange = state.from && state.to && state.to < state.from;
    const report = invalidRange ? null : MindSpaceFinance.report(this.sheet,{...filters,projectsOnly:projects});
    let body = invalidRange ? `<p role="alert" class="ms-finance-warning">${esc(t('error_date'))}</p>` : report.errors.length
      ? `<p role="alert" class="ms-finance-warning">${esc(t('ms_ledger_amount_error'))} ${esc(t('ms_finance_rows',{rows:report.errors.join(', ')}))}</p>` : this.charts(report);
    body += `<section class="ms-finance-filter-panel" aria-label="${esc(t('ms_finance_filters'))}">${this.filters(projects)}</section>`;
    if (report?.missingDates.length) body += `<p class="ms-finance-warning">${esc(t('ms_finance_missing_dates',{rows:report.missingDates.join(', ')}))}</p>`;
    if (report && !report.errors.length) body += this.totals(report.total);
    if (projects) {
      body += `<div class="ms-finance-project-header"><p>${esc(t('ms_finance_projects_hint'))}</p>${this.space.can('edit') ? `<button type="button" class="btn primary" data-action="ms-finance-project-new">${icon('plus')}${esc(t('ms_finance_create_projects'))}</button>` : ''}</div>`;
      if (!invalidRange) body += `<div class="ms-finance-projects">${this.sheet.finance.projects.filter(project => !state.project || project.name === state.project).map(project => {
        const report = MindSpaceFinance.report(this.sheet,{...filters,project:project.name});
        return `<article class="ms-finance-card"><h3>${esc(project.name)}</h3><p>${esc(project.description)}</p><small>${esc(project.start || '—')} → ${esc(project.end || '—')}</small>${report.errors.length ? `<p class="ms-finance-warning">${esc(t('ms_ledger_amount_error'))}</p>` : this.totals(report.total)}${this.space.can('edit') ? `<button type="button" class="text-btn" data-action="ms-finance-project-edit" data-project="${esc(project.name)}">${esc(t('ms_finance_edit_project'))}</button>` : ''}</article>`;
      }).join('')}</div>`;
    }
    if (!report || report.errors.length) return body;
    body += this.details(report);
    if (projects) body += `<section class="ms-finance-card"><h3>${esc(t('ms_finance_movements'))}</h3><div class="ms-finance-table"><table><thead><tr>${['date','description','ms_finance_project','ms_finance_expense_type','ms_ledger_income','ms_ledger_expense'].map(key => `<th>${esc(t(key))}</th>`).join('')}</tr></thead><tbody>${report.rows.map(row => `<tr><td>${esc(row.date)}</td><td>${esc(row.description)}</td><td>${esc(row.project)}</td><td>${esc(row.type || t('ms_finance_unassigned'))}</td><td>${esc(this.money(row.income))}</td><td>${esc(this.money(row.expense))}</td></tr>`).join('')}</tbody></table></div></section>`;
    return body;
  }
}
