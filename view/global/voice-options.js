'use strict';

// Keep the labels outside the app's forms and editors. In a modal, the dialog
// itself is the only interactive surface and is above every ordinary z-index.
class OptionNumbers {
  static controls = [
    'button', 'a[href]', 'input:not([type=hidden])', 'textarea', 'select', 'summary',
    '[contenteditable=true]', '[data-view]', '[data-action]', '[role=button]', '[role=link]',
    '[role=checkbox]', '[role=tab]', '[role=menuitem]', '[role=menuitemradio]', '[role=slider]',
  ].join(',');

  constructor() {
    this.layer = document.createElement('div');
    this.layer.className = 'voice-numbers';
    this.layer.setAttribute('aria-hidden', 'true');
    this.targets = new Map();
    this.observer = new MutationObserver(records => {
      if (records.some(record => !this.layer.contains(record.target))) this.schedule();
    });
    document.addEventListener('scroll', () => this.schedule(), {capture:true, passive:true});
    document.addEventListener('transitionend', () => this.schedule());
    window.addEventListener('resize', () => this.schedule());
    window.visualViewport?.addEventListener('resize', () => this.schedule());
    window.visualViewport?.addEventListener('scroll', () => this.schedule());
    document.addEventListener('click', event => {
      if (!event.target.closest('.voice-toggle')) this.hide();
    }, true);
    window.addEventListener('keydown', event => {
      const shortcut = event.altKey && event.shiftKey && event.code === 'KeyO';
      if (!shortcut && !(this.active && event.key === 'Escape')) return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) this.toggle();
    }, true);
  }

  toggle() { this.active ? this.hide() : this.show(); }

  show() {
    if (this.active) return;
    this.active = true;
    this.numbers = new WeakMap();
    this.next = 1;
    this.draw();
    this.observer.observe(document.body, {
      subtree:true, childList:true, attributes:true,
      attributeFilter:['class','style','open','hidden','inert','disabled','aria-disabled','aria-hidden'],
    });
  }

  hide() {
    if (!this.active) return;
    this.active = false;
    cancelAnimationFrame(this.frame);
    this.frame = null;
    this.observer.disconnect();
    this.layer.remove();
    this.layer.replaceChildren();
    this.targets.clear();
  }

  schedule() {
    if (!this.active || this.frame) return;
    this.frame = requestAnimationFrame(() => { this.frame = null; this.draw(); });
  }

  scope() {
    const dialog = $$('dialog[open]').at(-1);
    if (dialog) return dialog;
    if ($('.menu-open .sidebar-backdrop')?.getClientRects().length) return $('.sidebar');
    return document.body;
  }

  viewport() {
    const viewport = window.visualViewport;
    const left = viewport?.offsetLeft || 0, top = viewport?.offsetTop || 0;
    return {left, top, right:left + (viewport?.width || innerWidth), bottom:top + (viewport?.height || innerHeight)};
  }

  bounds(control, viewport) {
    if (control.matches(':disabled,.sidebar-backdrop') || control.closest('[hidden],[inert],[aria-disabled=true],[aria-hidden=true]')) return;
    // Some checkbox groups use transparent inputs over styled labels.
    const element = control.matches('.day-field input') ? control.closest('label') : control;
    const rect = element.getBoundingClientRect();
    const left = Math.max(rect.left, viewport.left), top = Math.max(rect.top, viewport.top);
    const right = Math.min(rect.right, viewport.right), bottom = Math.min(rect.bottom, viewport.bottom);
    if (right - left < 2 || bottom - top < 2) return;
    if (element.checkVisibility && !element.checkVisibility({checkOpacity:true, checkVisibilityCSS:true})) return;
    const hit = (x,y) => element.contains(document.elementFromPoint(x,y));
    const x = (left + right) / 2, y = (top + bottom) / 2;
    // Also catch partially visible items in scrolling panels and irregular SVG buttons.
    if (!hit(x,y) && !hit(left+1,y) && !hit(right-1,y) && !hit(x,top+1) && !hit(x,bottom-1)) return;
    return {left,top,right,bottom};
  }

  badge(number, control, rect, viewport, placed) {
    const badge = document.createElement('span');
    badge.textContent = number;
    const {left,top,right,bottom} = rect;
    // Wrapped task names share a line with the same small controls as short names.
    const small = bottom - top < 25 || (control.matches('.planner-note-name') && parseFloat(getComputedStyle(control).lineHeight) < 25);
    const height = small ? 15 : 20;
    const width = Math.max(height, String(number).length * (small ? 6.5 : 8) + (small ? 6 : 9));
    if (small) badge.className = 'compact';
    const x = (control.matches('.ms-sidebar-toggle') ? right : left) - width / 2;
    const y = (control.closest('.sidebar nav') ? (top + bottom) / 2 : top) - height / 2;
    const fit = (x,y) => ({
      x:Math.max(viewport.left+1, Math.min(x, viewport.right-width-1)),
      y:Math.max(viewport.top+1, Math.min(y, viewport.bottom-height-1)),
      width, height,
    });
    const free = p => !placed.some(q => p.y < q.y+q.height+1 && q.y < p.y+height+1 &&
      p.x < q.x+q.width+1 && q.x < p.x+width+1);
    // Try the corners first, then nearby gaps for dense toolbars and calendars.
    const positions = [fit(x,y)];
    if (right-left > 2*width) positions.push(fit(x+width+1,y));
    positions.push(fit(right-width/2,y),fit(x,bottom-height/2),fit(right-width/2,bottom-height/2));
    let point = positions.find(free);
    for (let distance = 1; !point && distance <= 3; distance++) {
      const dx = distance * (width+1), dy = distance * (height+1);
      point = [fit(x-dx,y),fit(x+dx,y),fit(x,y-dy),fit(x,y+dy)].find(free);
    }
    point ||= positions[0];
    placed.push(point);
    badge.style.left = point.x + 'px';
    badge.style.top = point.y + 'px';
    badge.style.width = width + 'px';
    return badge;
  }

  draw() {
    const root = this.scope(), viewport = this.viewport();
    const host = root.matches('dialog') ? root : document.body;
    if (this.layer.parentNode !== host) host.append(this.layer);
    this.targets.clear();
    const fragment = document.createDocumentFragment(), placed = [];
    for (const control of root.querySelectorAll(OptionNumbers.controls)) {
      const rect = this.bounds(control, viewport);
      if (!rect) continue;
      // Never reassign a spoken number to a different target during a scroll or DOM update.
      if (!this.numbers.has(control)) this.numbers.set(control, this.next++);
      const number = this.numbers.get(control);
      this.targets.set(number, control);
      fragment.append(this.badge(number, control, rect, viewport, placed));
    }
    this.layer.replaceChildren(fragment);
  }

  choose(number) {
    const control = this.targets.get(number);
    if (!control || !this.scope().contains(control) || !this.bounds(control, this.viewport())) return;
    this.hide();
    control.focus({preventScroll:true});
    if (control.matches('textarea,select,[contenteditable=true],input:not([type=checkbox],[type=radio],[type=button],[type=submit],[type=reset],[type=file],[type=color])')) return;
    if (control.click) control.click();
    else control.dispatchEvent(new MouseEvent('click', {bubbles:true, cancelable:true}));
  }
}

class VoiceOptions {
  constructor() {
    this.Recognition = window.isSecureContext && (window.SpeechRecognition || window.webkitSpeechRecognition);
    this.storageKey = 'voice-options:' + location.pathname;
    this.overlay = new OptionNumbers();
    this.button = document.createElement('button');
    this.button.className = 'icon-btn voice-toggle';
    this.button.type = 'button';
    this.button.innerHTML = this.Recognition ? icon('microphone') : '#';
    this.button.addEventListener('click', () => {
      if (!this.Recognition) return this.overlay.toggle();
      if (this.enabled) return this.disable();
      this.enabled = true;
      this.paint();
      this.listen(true);
    });
    document.addEventListener('visibilitychange', () => document.hidden ? this.pause() : this.listen());
    window.addEventListener('pagehide', () => this.pause());
    window.addEventListener('pageshow', () => this.listen());
  }

  sync() {
    const account = String(S.user?.id ?? 'guest');
    if (!this.account) {
      try { this.enabled = !!this.Recognition && sessionStorage.getItem(this.storageKey) === account; } catch {}
    } else if (this.account !== account && this.account !== 'guest') this.disable();
    this.account = account;
    if (this.enabled && this.started) this.remember();
    const sibling = $('.notification-btn, .auth-language .lang-switch, .calculator-menu');
    sibling?.before(this.button);
    this.paint();
    this.listen();
  }

  paint() {
    const label = t(!this.Recognition ? 'voice_manual' : this.enabled ? 'voice_disable' : 'voice_enable');
    this.button.title = label;
    this.button.setAttribute('aria-label', label);
    if (this.Recognition) this.button.setAttribute('aria-pressed', String(!!this.enabled));
  }

  remember() {
    try {
      if (this.enabled) sessionStorage.setItem(this.storageKey, this.account);
      else sessionStorage.removeItem(this.storageKey);
    } catch {} // Private browsing may disable storage. In-page navigation still works.
  }

  dismissHint() {
    const notice = $('#toast');
    if (notice.textContent === this.hint) notice.classList.remove('show');
  }

  pause() {
    clearTimeout(this.restart);
    this.restart = null;
    this.dismissHint();
    this.overlay.hide();
    const recognition = this.recognition;
    this.recognition = null;
    recognition?.abort();
  }

  disable(error) {
    this.enabled = this.started = false;
    this.remember();
    this.pause();
    this.paint();
    if (error) toast(t(error), true);
  }

  listen(announce = false) {
    if (!this.enabled || document.hidden || this.recognition || this.restart) return;
    try {
      const recognition = this.recognition = new this.Recognition();
      // The command is English even when the application is set to Spanish.
      recognition.lang = 'en-US';
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.onstart = () => {
        if (this.recognition !== recognition) return;
        this.started = true;
        this.remember();
        if (announce) {
          this.hint = t('voice_listening');
          toast(this.hint);
        }
      };
      this.partialOptions = null;
      recognition.onresult = event => {
        if (this.recognition === recognition && !document.hidden) this.results(event);
      };
      recognition.onerror = event => {
        if (this.recognition !== recognition || event.error === 'no-speech') return;
        this.disable(['not-allowed','service-not-allowed'].includes(event.error) ? 'voice_blocked' : 'voice_unavailable');
      };
      recognition.onend = () => {
        if (this.recognition !== recognition) return;
        this.recognition = null;
        // Browsers can end a continuous session after a period of silence.
        this.restart = setTimeout(() => { this.restart = null; this.listen(); }, 350);
      };
      recognition.start();
    } catch { this.disable('voice_unavailable'); }
  }

  results({results, resultIndex = 0}) {
    if (this.partialOptions >= results.length) this.partialOptions = null;
    for (let i = resultIndex; i < results.length; ++i) {
      const result = results[i];
      // A final transcript must not reopen hints dismissed after an interim result.
      if (this.partialOptions === i) {
        if (result.isFinal) this.partialOptions = null;
        continue;
      }
      const text = result[0].transcript.toLowerCase().trim().replace(/[.!?,]+$/, '').replace(/[-\s]+/g, ' ');
      if (/\boptions\b/.test(text)) {
        if (!result.isFinal) this.partialOptions = i;
        this.dismissHint();
        this.overlay.show();
      } else if (result.isFinal && this.overlay.active) {
        // Never click in response to a partial number or a number inside a sentence.
        const number = VoiceOptions.number(text);
        if (text === 'hide') this.overlay.hide();
        else if (this.overlay.targets.has(number)) this.overlay.choose(number);
        else continue;
      } else continue;
      sessionActivity.record();
    }
  }

  static number(text) {
    if (/^[1-9]\d*$/.test(text)) return Number(text);
    const units = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
    const tens = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
    let hundreds = 0;
    const prefix = text.match(/^(\w+) hundred(?: (?:and )?(.+))?$/);
    if (prefix) {
      hundreds = units.indexOf(prefix[1]) * 100;
      if (hundreds < 100 || hundreds > 900) return;
      if (!prefix[2]) return hundreds;
      text = prefix[2];
    }
    if (units.includes(text)) return hundreds + units.indexOf(text);
    const [ten, unit, extra] = text.split(' ');
    const last = unit ? units.indexOf(unit) : 0;
    if (!extra && tens.includes(ten) && last >= 0 && last < 10) return hundreds + (tens.indexOf(ten) + 2) * 10 + last;
  }
}

const voiceOptions = new VoiceOptions();
