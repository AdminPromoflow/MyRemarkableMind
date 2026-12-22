'use strict';

// A small spreadsheet evaluator. Cell contents are data; no JavaScript is executed.
class MindSpaceSheet {
  static clipboardType = 'application/x-myremarkablemind-cells+json';
  static clipboardText(rows) {
    return rows.map(row => row.map(value => {
      const text = value ?? '';
      return /[\t\r\n"]/.test(text) ? `"${text.replaceAll('"','""')}"` : text;
    }).join('\t')).join('\n');
  }
  static clipboardRows(text) {
    const rows = [], source = text.replace(/\r\n?/g, '\n');
    let row = [], value = '', quoted = false, closed = false;
    const field = () => {
      if (value.length > 2000 || row.length >= 52) throw new Error('ms_sheet_limit');
      row.push(value); value = ''; closed = false;
    };
    const line = () => {
      field();
      if (rows.length >= 200) throw new Error('ms_sheet_limit');
      rows.push(row); row = [];
    };
    for (let index = 0; index < source.length; index++) {
      const character = source[index];
      if (quoted) {
        if (character === '"' && source[index+1] === '"') { value += '"'; index++; }
        else if (character === '"') { quoted = false; closed = true; }
        else value += character;
      } else if (character === '\t') field();
      else if (character === '\n') line();
      else if (character === '"' && !value && !closed) quoted = true;
      else {
        if (closed) throw new Error('ms_clipboard_invalid');
        value += character;
      }
      if (value.length > 2000) throw new Error('ms_sheet_limit');
    }
    if (quoted) throw new Error('ms_clipboard_invalid');
    if (value || row.length || closed || !source.endsWith('\n')) line();
    return rows;
  }
  static clipboardData(data) {
    const custom = data.getData(this.clipboardType);
    if (custom) {
      try {
        const saved = JSON.parse(custom), rows = saved.rows;
        if (saved.version === 1 && Array.isArray(rows) && rows.length > 0 && rows.length <= 200
          && rows.every(row => Array.isArray(row) && row.length > 0 && row.length <= 52
            && row.every(value => value === null || (typeof value === 'string' && value.length <= 2000)))) return rows;
      } catch { /* Standard tab-separated text remains available across applications. */ }
    }
    return this.clipboardRows(data.getData('text/plain'));
  }
  static stylePresets = {
    default: {},
    heading: {background:'#5b427a',color:'#ffffff',bold:true,borders:'all',border_color:'#5b427a'},
    soft: {background:'#eee8f6',color:'#493663',borders:'bottom',border_color:'#b39bce'},
    success: {background:'#e1f3e9',color:'#24543c',borders:'bottom',border_color:'#63a580'},
    warning: {background:'#fff0ce',color:'#704b13',bold:true,borders:'all',border_color:'#d8ad54'}
  };
  static format(style = {}) {
    const text = [], border = [], color = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
    if (color(style.background)) text.push(`background-color:${style.background}`);
    if (color(style.color)) text.push(`color:${style.color}`);
    if (typeof style.bold === 'boolean') text.push(`font-weight:${style.bold ? 700 : 400}`);
    if (typeof style.italic === 'boolean') text.push(`font-style:${style.italic ? 'italic' : 'normal'}`);
    if (['left','center','right'].includes(style.align)) text.push(`text-align:${style.align}`);
    if ([12,13,14,16,18,20,24].includes(style.font_size)) text.push(`font-size:${style.font_size / 16}rem`, `height:${Math.max(32, style.font_size + 16)}px`);
    const ink = color(style.border_color) ? style.border_color : style.border_color === undefined ? 'var(--ink)' : 'var(--line)';
    if (style.borders === 'all') border.push(`border:1px solid ${ink}`);
    if (style.borders === 'outside') {
      for (const side of ['top','right','bottom','left']) {
        if (!Array.isArray(style.border_sides) || style.border_sides.includes(side)) border.push(`border-${side}:3px solid ${ink}`);
      }
    }
    if (style.borders === 'bottom') border.push(`border-bottom:2px solid ${ink}`);
    if (style.borders === 'none') border.push('border-color:transparent');
    return {text:text.join(';'), border:border.join(';')};
  }
  static templates = ['ledger', 'budget', 'inventory', 'projects', 'blank'];
  static calculated(sheet) { return ({ledger:'F', budget:'D', inventory:'E'})[sheet.template] || null; }
  static columnOrder(sheet) {
    const columns = Array.from({length:sheet.columns}, (_,index) => index);
    // Keep stored addresses stable for formulas, links and existing receipts.
    if (sheet.template === 'ledger' && sheet.invoice_column === 'G' && sheet.columns > 7) return [...columns.filter(column => column !== 6),6];
    return columns;
  }
  static minColumnWidth = 56;
  static maxColumnWidth = 800;
  static clampWidth(width) {
    return Math.min(this.maxColumnWidth, Math.max(this.minColumnWidth, Math.round(width)));
  }
  static columnWidth(sheet, letter) {
    const saved = sheet.column_widths?.[letter];
    if (Number.isInteger(saved)) return this.clampWidth(saved);
    if (sheet.template !== 'ledger') return 113;
    if (letter === sheet.invoice_column) return 181;
    if (sheet.finance && ['C',sheet.finance.type_column,sheet.finance.project_column].includes(letter)) return 201;
    return letter === 'B' ? 141 : 101;
  }
  static outline(sheet, keys) {
    // Neighbors follow the displayed columns, including receipts at the far right.
    const selected = new Set(keys), letters = this.columnOrder(sheet).map(this.column), edges = new Map();
    const contains = (column, number) => column && selected.has(`${column}${number}`);
    for (const key of keys) {
      const [row,col] = this.address(key), letter = this.column(col), index = letters.indexOf(letter);
      const sides = [];
      if (!contains(letter,row)) sides.push('top');
      if (!contains(letters[index+1],row+1)) sides.push('right');
      if (!contains(letter,row+2)) sides.push('bottom');
      if (!contains(letters[index-1],row+1)) sides.push('left');
      edges.set(key,sides);
    }
    return edges;
  }
  static invoiceCell(sheet, key) {
    const [row, col] = this.address(key);
    return sheet.template === 'ledger' && sheet.invoice_column === 'G' && col === 6 && row > 0 && row < sheet.rows;
  }
  static locked(sheet, key) {
    if (!sheet.template) return false;
    const [row, col] = this.address(key), width = ({ledger:sheet.invoice_column === 'G' ? 7 : 6, budget:4, inventory:5, projects:6})[sheet.template] || 0;
    return row === 0 ? col < width || [sheet.finance?.type_column,sheet.finance?.project_column].includes(this.column(col)) : this.invoiceCell(sheet, key) || this.column(col) === this.calculated(sheet);
  }
  static prepare(sheet) {
    for (let row = 2; row <= sheet.rows; row++) {
      if (sheet.template === 'ledger') sheet.cells[`F${row}`] = `=SUM(D2:D${row})-SUM(E2:E${row})`;
      if (sheet.template === 'budget') sheet.cells[`D${row}`] = `=B${row}-C${row}`;
      if (sheet.template === 'inventory') sheet.cells[`E${row}`] = `=C${row}*D${row}`;
    }
  }
  static dateCell(sheet, key) {
    const [row, col] = this.address(key);
    if (!row || row >= sheet.rows || col >= sheet.columns || this.locked(sheet, key)) return false;
    if (sheet.template === 'ledger' && col === 0) return true;
    if (sheet.template === 'projects' && [3,4].includes(col)) return true;
    return /^(date|fecha|start date|due date|fecha de inicio|fecha de vencimiento)$/.test(String(sheet.cells?.[`${this.column(col)}1`] || '').trim().toLowerCase());
  }
  static date(raw) {
    const source = String(raw || '').trim();
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(source), local = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(source);
    if (!iso && !local) return null;
    const [year, month, day] = iso ? iso.slice(1).map(Number) : [Number(local[3]), Number(local[2]), Number(local[1])];
    const date = new Date(Date.UTC(year, month - 1, day));
    if (year < 1000 || date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
    return {year, month, day, iso:`${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`};
  }
  static month(raw) {
    const date = this.date(raw);
    return date ? {key:date.iso.slice(0,7), month:date.month, year:date.year} : null;
  }
  static cents(value) {
    if (typeof value !== 'number') throw new Error('#VALUE!');
    const amount = Math.sign(value) * Math.round((Math.abs(value) + Number.EPSILON) * 100);
    if (!Number.isSafeInteger(amount)) throw new Error('#NUM!');
    return amount;
  }
  static column(index) {
    let name = '';
    for (let value = index + 1; value; value = Math.floor((value - 1) / 26)) name = String.fromCharCode(65 + (value - 1) % 26) + name;
    return name;
  }

  static address(key) {
    const match = /^([A-Z]+)([1-9]\d*)$/.exec(key);
    if (!match) throw new Error('#REF!');
    return [Number(match[2]) - 1, [...match[1]].reduce((n, letter) => n * 26 + letter.charCodeAt(0) - 64, 0) - 1];
  }

  constructor(sheet) { this.sheet = sheet; this.cache = new Map(); this.visiting = new Set(); }

  value(key) {
    if (this.cache.has(key)) return this.cache.get(key);
    const [row, col] = MindSpaceSheet.address(key);
    if (row >= this.sheet.rows || col >= this.sheet.columns) throw new Error('#REF!');
    if (this.visiting.has(key) || this.visiting.size > 100) throw new Error('#CYCLE!');
    const raw = this.sheet.cells?.[key] || '';
    const ledgerBalance = this.sheet.template === 'ledger' && col === 5 && row > 0;
    if (!ledgerBalance && !raw.startsWith('=')) return raw.trim() !== '' && Number.isFinite(Number(raw)) ? Number(raw) : raw;
    this.visiting.add(key);
    try {
      const result = ledgerBalance ? (this.moneyColumn('D', row + 1) - this.moneyColumn('E', row + 1)) / 100 : this.formula(raw.slice(1));
      if (ledgerBalance && !Number.isSafeInteger(Math.round(result * 100))) throw new Error('#NUM!');
      if (!Number.isFinite(result)) throw new Error('#NUM!');
      this.cache.set(key, result);
      return result;
    } finally { this.visiting.delete(key); }
  }

  display(key) {
    try {
      const [row, col] = MindSpaceSheet.address(key);
      if (row > 0 && MindSpaceSheet.column(col) === MindSpaceSheet.calculated(this.sheet)) {
        if (!Array.from({length:col}, (_,i) => this.sheet.cells[`${MindSpaceSheet.column(i)}${row + 1}`]?.trim()).some(Boolean)) return '';
        const value = this.value(key);
        return this.sheet.template === 'ledger' ? value.toFixed(2) : String(Number(value.toPrecision(12)));
      }
      const value = this.value(key);
      if (this.sheet.template === 'ledger' && row > 0 && [3,4].includes(col) && typeof value === 'number') return (MindSpaceSheet.cents(value) / 100).toFixed(2);
      return typeof value === 'number' ? String(Number(value.toPrecision(12))) : value;
    }
    catch (error) { return error.message.startsWith('#') ? error.message : '#ERROR!'; }
  }

  moneyColumn(column, end = this.sheet.rows) {
    let cents = 0;
    for (let row = 2; row <= end; row++) {
      const value = this.value(`${column}${row}`);
      if (value === '' || (typeof value === 'string' && !value.trim())) continue;
      const amount = MindSpaceSheet.cents(value);
      if (!Number.isSafeInteger(cents + amount)) throw new Error('#NUM!');
      cents += amount;
    }
    return cents;
  }
  ledgerSummary() {
    const result = {};
    for (const [name, column] of [['income', 'D'], ['expense', 'E']]) {
      try { result[name] = this.moneyColumn(column); }
      catch (error) { result[name] = error.message.startsWith('#') ? error.message : '#ERROR!'; }
    }
    result.balance = typeof result.income === 'number' && typeof result.expense === 'number' ? result.income - result.expense : '#VALUE!';
    if (typeof result.balance === 'number' && !Number.isSafeInteger(result.balance)) result.balance = '#NUM!';
    return result;
  }

  formula(source) {
    const tokens = source.toUpperCase().match(/\d+(?:\.\d*)?(?:E[+-]?\d+)?|\.\d+|[A-Z]+[1-9]\d*|[A-Z]+|[^\s]/g) || [];
    let cursor = 0;
    const numeric = value => {
      if (value === '') return 0;
      if (typeof value !== 'number') throw new Error('#VALUE!');
      return value;
    };
    const take = token => { if (tokens[cursor++] !== token) throw new Error('#ERROR!'); };
    const expression = () => {
      let value = product();
      while (['+', '-'].includes(tokens[cursor])) { const op = tokens[cursor++], right = product(); value = op === '+' ? value + right : value - right; }
      return value;
    };
    const product = () => {
      let value = atom();
      while (['*', '/'].includes(tokens[cursor])) {
        const op = tokens[cursor++], right = atom();
        if (op === '/' && right === 0) throw new Error('#DIV/0!');
        value = op === '*' ? value * right : value / right;
      }
      return value;
    };
    const atom = () => {
      const token = tokens[cursor++];
      if (token === '+' || token === '-') return (token === '-' ? -1 : 1) * atom();
      if (token === '(') { const value = expression(); take(')'); return value; }
      if (token && /^(?:\d|\.)/.test(token)) return Number(token);
      if (token && /^[A-Z]+[1-9]\d*$/.test(token)) return numeric(this.value(token));
      const name = ({ SUMA: 'SUM', PROMEDIO: 'AVERAGE', CONTAR: 'COUNT' })[token] || token;
      if (!['SUM', 'AVERAGE', 'MIN', 'MAX', 'COUNT'].includes(name)) throw new Error('#NAME?');
      take('(');
      const values = [];
      while (tokens[cursor] !== ')') {
        if (!tokens[cursor]) throw new Error('#ERROR!');
        if (/^[A-Z]+[1-9]\d*$/.test(tokens[cursor]) && tokens[cursor + 1] === ':') {
          const start = MindSpaceSheet.address(tokens[cursor]); cursor += 2;
          const end = MindSpaceSheet.address(tokens[cursor++]);
          if (end[0] >= this.sheet.rows || end[1] >= this.sheet.columns || start[0] >= this.sheet.rows || start[1] >= this.sheet.columns) throw new Error('#REF!');
          for (let row = Math.min(start[0], end[0]); row <= Math.max(start[0], end[0]); row++)
            for (let col = Math.min(start[1], end[1]); col <= Math.max(start[1], end[1]); col++) values.push(this.value(`${MindSpaceSheet.column(col)}${row + 1}`));
        } else values.push(expression());
        if (![',', ';'].includes(tokens[cursor])) break;
        cursor++;
      }
      take(')');
      const numbers = values.filter(value => typeof value === 'number');
      if (name === 'COUNT') return numbers.length;
      if (name === 'SUM') return numbers.reduce((a, b) => a + b, 0);
      if (!numbers.length) return 0;
      if (name === 'AVERAGE') return numbers.reduce((a, b) => a + b, 0) / numbers.length;
      return name === 'MIN' ? Math.min(...numbers) : Math.max(...numbers);
    };
    if (tokens.length > 600) throw new Error('#ERROR!');
    const value = expression();
    if (cursor !== tokens.length) throw new Error('#ERROR!');
    return value;
  }
}
