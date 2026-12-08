class CalculatorEngine {
  constructor() { this.clear(); }

  clear() {
    this.display = '0';
    this.left = null;
    this.operator = null;
    this.fresh = true;
    this.code = '';
    this.repeat = null;
  }

  number(value) {
    if (!Number.isFinite(value)) return 'Error';
    return String(Number(value.toPrecision(12)));
  }

  calculate(left, right, operator) {
    return this.number({ '+': () => left + right, '-': () => left - right,
      '*': () => left * right, '/': () => right === 0 ? NaN : left / right }[operator]());
  }

  input(key) {
    if (/^[0-9]$/.test(key) || key === '.') {
      if (this.fresh || this.display === 'Error') {
        this.display = key === '.' ? '0.' : key;
        this.code = this.operator === null && key !== '.' ? key : '';
        this.fresh = false;
        this.repeat = null;
      } else if (this.display.replace(/[-.]/g, '').length < 15) {
        if (key === '.' && this.display.includes('.')) return;
        this.display += key;
        this.code = this.code && key !== '.' ? this.code + key : '';
      }
      return;
    }
    if (key === 'clear') { this.clear(); return; }
    if (key === 'backspace') {
      if (!this.fresh) {
        this.display = this.display.slice(0, -1);
        this.code = this.code.slice(0, -1);
        if (!this.display || this.display === '-') { this.display = '0'; this.fresh = true; }
      }
      return;
    }
    this.code = '';
    if (this.display === 'Error') return;
    if (key === 'sign') {
      if (Number(this.display) !== 0) this.display = this.display.startsWith('-') ? this.display.slice(1) : '-' + this.display;
      return;
    }
    if (key === '%') {
      let value = Number(this.display) / 100;
      if (this.operator === '+' || this.operator === '-') value *= this.left;
      this.display = this.number(value);
      this.fresh = false;
      return;
    }
    if (['+', '-', '*', '/'].includes(key)) {
      if (this.operator && !this.fresh) this.display = this.calculate(this.left, Number(this.display), this.operator);
      this.left = Number(this.display);
      this.operator = key;
      this.fresh = true;
      return;
    }
    if (key === '=') {
      if (this.operator) {
        const right = Number(this.display);
        this.display = this.calculate(this.left, right, this.operator);
        this.repeat = { operator: this.operator, right };
      } else if (this.repeat) {
        this.display = this.calculate(Number(this.display), this.repeat.right, this.repeat.operator);
      }
      this.left = null;
      this.operator = null;
      this.fresh = true;
    }
  }
}

function showCalculator() {
  return !S.user && S.calculatorMode && !S.calculatorBypass && !S.setupToken && !S.resetToken;
}

function calculatorPage() {
  const keys = [
    ['clear', 'AC', 'utility', 'calculator_clear'], ['sign', '+/−', 'utility', 'calculator_sign'], ['%', '%', 'utility', 'calculator_percent'], ['/', '÷', 'operator', 'calculator_divide'],
    ['7', '7'], ['8', '8'], ['9', '9'], ['*', '×', 'operator', 'calculator_multiply'],
    ['4', '4'], ['5', '5'], ['6', '6'], ['-', '−', 'operator', 'calculator_subtract'],
    ['1', '1'], ['2', '2'], ['3', '3'], ['+', '+', 'operator', 'calculator_add'],
    ['0', '0', 'zero'], ['.', S.language === 'es' ? ',' : '.'], ['=', '=', 'operator', 'calculator_equals'],
  ];
  return `<main class="calculator-screen"><section class="calculator" aria-label="${esc(t('calculator_title'))}">
    <div class="calculator-top"><h1>${esc(t('calculator_title'))}</h1><button type="button" class="calculator-menu" data-action="calculator-menu" aria-label="${esc(t('calculator_options'))}" aria-expanded="false" aria-controls="calculator-options">•••</button></div>
    <div id="calculator-options" class="calculator-options" hidden><button type="button" data-action="calculator-login">${esc(t('calculator_regular_login'))}</button></div>
    <output class="calculator-display" aria-live="polite" aria-atomic="true">0</output>
    <div class="calculator-keys">${keys.map(([key, label, style = '', title = label]) => `<button type="button" class="calculator-key ${style}" data-action="calculator-key" data-key="${key}" aria-label="${esc(t(title))}"${style === 'operator' && key !== '=' ? ' aria-pressed="false"' : ''}>${label}</button>`).join('')}</div>
    <p class="calculator-status" role="status"></p>
  </section></main>`;
}

class CalculatorPage extends PageController {
  constructor() {
    super(['calculator-key', 'calculator-menu', 'calculator-login', 'calculator-return']);
    this.engine = new CalculatorEngine();
    this.pending = false;
    document.addEventListener('keydown', event => {
      if (!showCalculator() || event.ctrlKey || event.metaKey || event.altKey || event.target.closest('input, textarea, select')) return;
      // Native button activation handles Enter/Space when a key has focus.
      if ((event.key === 'Enter' || event.key === ' ') && event.target.closest('button')) return;
      const key = { Enter: '=', Escape: 'clear', Backspace: 'backspace', Delete: 'clear', ',': '.' }[event.key] || event.key;
      if (!/^[0-9.+*/%=-]$/.test(key) && !['clear', 'backspace'].includes(key)) return;
      event.preventDefault();
      void this.press(key);
    });
  }

  reset() { this.engine.clear(); }

  paint() {
    const output = $('.calculator-display');
    if (!output) return;
    output.textContent = this.engine.display.replace('.', S.language === 'es' ? ',' : '.');
    output.classList.toggle('compact', output.textContent.length > 9);
    output.classList.toggle('small', output.textContent.length > 13);
    for (const button of $$('.calculator-key[aria-pressed]')) {
      button.setAttribute('aria-pressed', String(this.engine.operator === button.dataset.key && this.engine.fresh));
    }
  }

  async press(key) {
    if (this.pending) return;
    const code = key === '=' && /^[0-9]{6,12}$/.test(this.engine.code) ? this.engine.code : null;
    this.engine.input(key);
    this.paint();
    const status = $('.calculator-status');
    if (status) status.textContent = '';
    if (!code) return;
    this.pending = true;
    $('.calculator')?.setAttribute('aria-busy', 'true');
    try {
      const result = await api('calculatorLogin', { code });
      S.csrf = result.csrf;
      this.reset();
      S.mode = 'personal';
      S.view = 'home';
      S.calculatorBypass = false;
      history.replaceState(null, '', location.pathname);
      await bootstrap();
    } catch (error) {
      // Unmatched numbers remain ordinary calculator input.
      if (error.status !== 401 && $('.calculator-status')) {
        $('.calculator-status').textContent = error.status === 429 ? t('calculator_wait') : t('connection_error');
      }
    } finally {
      this.pending = false;
      $('.calculator')?.removeAttribute('aria-busy');
    }
  }

  async handleAction(action, el) {
    if (this.pending) return;
    if (action === 'calculator-key') { await this.press(el.dataset.key); return; }
    if (action === 'calculator-menu') {
      const options = $('#calculator-options');
      options.hidden = !options.hidden;
      el.setAttribute('aria-expanded', String(!options.hidden));
      return;
    }
    S.calculatorBypass = action === 'calculator-login';
    S.authMode = 'login';
    this.reset();
    render();
  }
}
