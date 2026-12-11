const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const context = vm.createContext({Intl,Date,S:{language:'es'},t:(key,args)=>key+(args?.rows || ''),esc:value=>String(value).replaceAll('<','&lt;').replaceAll('"','&quot;'),icon:()=>''});
const Sheet = vm.runInContext(fs.readFileSync('view/mindspace/sheet.js','utf8')+'\nMindSpaceSheet;',context);
const Finance = vm.runInContext(fs.readFileSync('view/mindspace/finance.js','utf8')+'\nMindSpaceFinance;',context);
function sheet() { return {template:'ledger',invoice_column:'G',rows:12,columns:9,finance:{type_column:'H',project_column:'I',categories:['Vivienda'],expense_types:['Gastos fijos','Ahorros','Inversiones'],projects:[{name:'Estudio',start:'2026-01-01',end:null,description:'Obras'}]},cells:{A2:'2025-12-29',D2:'100.005',H2:'Ahorros',A3:'01/01/2026',E3:'0.105',H3:'Gastos fijos',I3:'Estudio',A4:'2026-04-01',E4:'=E3*2',H4:'Personalizado',I4:'Estudio',A5:'2026-04-30',E5:'-1',A6:'2026-05-01',D6:'250',C6:'Nueva',A7:'2026-04-02',E7:'2',H7:'Inversiones'}}; }
const plain = value => JSON.parse(JSON.stringify(value));
test('periods group Monday weeks across years, calendar quarters, leap dates and years',()=>{
 assert.equal(Finance.period(Sheet.date('2026-01-01'),'week'),'2025-12-29');
 assert.equal(Finance.period(Sheet.date('2026-01-04'),'week'),'2025-12-29');
 assert.equal(Finance.period(Sheet.date('2026-01-05'),'week'),'2026-01-05');
 assert.equal(Finance.period(Sheet.date('2028-02-29'),'month'),'2028-02');
 assert.equal(Finance.period(Sheet.date('2026-03-31'),'quarter'),'2026-Q1');
 assert.equal(Finance.period(Sheet.date('2026-04-01'),'quarter'),'2026-Q2');
 assert.equal(Finance.period(Sheet.date('2026-12-31'),'year'),'2026');
});
test('reports round each movement to cents, evaluate formulas, retain custom/unassigned types and never mutate cells',()=>{
 const s=sheet(), before=JSON.stringify(s), report=Finance.report(s);
 assert.deepEqual(plain(report.total),{income:35001,expense:132,balance:34869,count:6});
 assert.equal(report.types.get('Personalizado').expense,21);
 assert.equal(report.types.get('').expense,-100);
 assert.equal(report.periods.get('2026-04').expense,121);
 assert.equal(JSON.stringify(s),before);
 assert.equal(report.errors.length,0);
});
test('inclusive date filters compare ISO dates and aggregate multiple months or years',()=>{
 const report=Finance.report(sheet(),{from:'2026-01-01',to:'2026-04-01',period:'quarter'});
 assert.equal(report.total.expense,32); assert.equal(report.total.count,2);
 assert.deepEqual([...report.periods.keys()],['2026-Q1','2026-Q2']);
 assert.equal(report.breakdown.get('2026-Q1').get('Gastos fijos'),11);
 assert.equal(report.breakdown.get('2026-Q2').get('Personalizado'),21);
 assert.equal(Finance.report(sheet(),{from:'2030-01-01'}).total.count,0);
});
test('project filtering preserves cross-project formula dependencies and excludes unassigned personal transactions',()=>{
 const s=sheet();s.cells.E4='=D2/2';s.cells.I3=' estudio ';s.cells.H3=' gastos fijos ';
 const all=Finance.report(s,{projectsOnly:true}), selected=Finance.report(s,{project:'Estudio'});
 assert.equal(all.total.count,2);assert.equal(all.total.expense,5011);assert.equal(all.types.get('Gastos fijos').expense,11);
 assert.deepEqual(plain(all.total),plain(selected.total));
 assert.equal(Finance.report(s,{project:'Unknown'}).total.count,0);
});
test('invalid or missing dates are reported separately; invalid money and overflow block a trustworthy report',()=>{
 const s=sheet();s.cells.E8='oops';s.cells.A8='2026-02-01';s.cells.E9='5';s.cells.A9='2026-02-30';s.cells.E10='3';
 let report=Finance.report(s);assert.deepEqual([...report.errors],[8]);assert.deepEqual([...report.missingDates],[9,10]);
 s.cells.E8='9007199254740992';report=Finance.report(s);assert.deepEqual([...report.errors],[8]);
 const finance=new Finance({space:{active:{id:1,kind:'spreadsheet'},generation:1,draft:s,can:()=>true}});finance.state().tab='summary';
 const html=finance.dashboard();assert.match(html,/role="alert"/);assert.doesNotMatch(html,/ms-finance-distribution/);
});
test('choices include pasted values, are case-insensitive, safe for object-like names, and headers stay protected',()=>{
 const s=sheet();s.cells.C8='vivienda';s.cells.C9='__proto__';
 assert.deepEqual([...Finance.choices(s,'categories')],['Vivienda','Nueva','__proto__']);
 assert.equal(Finance.field(s,'H12'),'expense_types');assert.equal(Finance.field(s,'I2'),'projects');assert.equal(Finance.field(s,'H1'),null);
 for (const cell of ['H1','I1','G2','F2']) assert.equal(Sheet.locked(s,cell),true);
 for (const cell of ['C2','H2','I2']) assert.equal(Sheet.locked(s,cell),false);
});
test('readers can render three tabs and financial filters but cannot create or edit projects',()=>{
 const s=sheet();s.finance.projects[0].name='<img onerror="bad">';
 const finance=new Finance({space:{active:{id:1,kind:'spreadsheet'},generation:1,draft:s,can:()=>false}});finance.state().tab='projects';
 assert.equal((finance.tabs().match(/role="tab"/g)||[]).length,3);
 const html=finance.dashboard();assert.match(html,/data-ms-finance-filter="period"/);
 assert.doesNotMatch(html,/data-action="ms-finance-project/);assert.doesNotMatch(html,/<img/);
 assert.equal(finance.choiceButton('H2'),'');
});

test('distribution keeps refunds signed and handles empty or positive expenses without invalid percentages',()=>{
 const s=sheet(),finance=new Finance({space:{active:{id:1,kind:'spreadsheet'},generation:1,draft:s,can:()=>true}});
 const signed=finance.distributionChart(Finance.report(s));
 assert.match(signed,/ms-finance-signed-bars/);assert.doesNotMatch(signed,/ms-finance-donut/);
 assert.match(signed,/-1,00/);
 const empty=finance.distributionChart(Finance.report(s,{from:'2030-01-01'}));
 assert.match(empty,/ms_finance_no_expenses/);assert.doesNotMatch(empty,/NaN|Infinity/);
 const positive=finance.distributionChart(Finance.report(s,{projectsOnly:true}));
 assert.match(positive,/ms-finance-donut/);assert.doesNotMatch(positive,/ms-finance-signed-bars|NaN|Infinity/);
 assert.match(positive,/34,4\s*%/);assert.match(positive,/65,6\s*%/);
});
