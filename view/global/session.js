'use strict';

class SessionActivity {
  constructor() {
    this.lastActivity = Date.now();
    this.lastSentActivity = 0;
    this.timer = null;
    this.checking = false;
    for (const type of ['pointerdown', 'pointermove', 'keydown', 'input', 'wheel', 'touchstart']) {
      document.addEventListener(type, event => {
        if (event.isTrusted) this.record();
      }, {capture: true, passive: true});
    }
  }

  record() {
    if (document.hidden) return;
    this.lastActivity = Date.now();
    // Also cover local editing and navigation that do not make requests.
    if (S.user && this.lastActivity - this.lastSentActivity >= 10000) void this.check();
  }

  headers() {
    this.lastSentActivity = this.lastActivity;
    return {'X-Session-Idle-Seconds': String(Math.max(0, Math.floor((Date.now() - this.lastActivity) / 1000)))};
  }

  update(state) {
    clearTimeout(this.timer);
    this.timer = null;
    if (S.user && state) S.user.session_timeout_minutes = state.timeout_minutes;
    if (!state || state.expires_at === null) return;
    // Use the server clock, including activity from other tabs in this session.
    const remaining = Math.max(0, (state.expires_at - state.server_time) * 1000);
    this.timer = setTimeout(() => this.check(), remaining + 100);
  }

  async check() {
    if (!S.user || this.checking) return;
    this.checking = true;
    try {
      // A protected read lets the server enforce expiry and observe other tabs.
      await api('notifications');
    } catch (error) {
      if (error.status !== 401 && S.user) this.timer = setTimeout(() => this.check(), 5000);
    } finally {
      this.checking = false;
    }
  }
}

const sessionActivity = new SessionActivity();

function sessionSettings() {
  const minutes = Number(S.user.session_timeout_minutes ?? 1440), timed = minutes > 0;
  return `<section class="card session-settings" aria-labelledby="session-heading">
    <h2 id="session-heading">${t('session_heading')}</h2><p>${t('session_hint')}</p>
    <form data-form="settings" data-session-settings>
      <div class="form-grid">
        <label class="field"><span>${t('session_mode')}</span><select name="session_mode" data-session-mode>
          <option value="always" ${timed ? '' : 'selected'}>${t('session_always')}</option>
          <option value="timed" ${timed ? 'selected' : ''}>${t('session_timed')}</option>
        </select></label>
        <label class="field" data-session-minutes ${timed ? '' : 'hidden'}><span>${t('session_minutes')}</span>
          <input type="number" name="session_timeout_minutes" min="1" max="10080" step="1" value="${timed ? minutes : 30}" ${timed ? 'required' : 'disabled'} aria-describedby="session-help">
        </label>
      </div>
      <p class="field-help" id="session-help">${t(timed ? 'session_timed_hint' : 'session_always_hint')}</p>
      <div class="form-error" role="alert"></div><button type="submit" class="btn primary">${t('save')}</button>
    </form>
  </section>`;
}

document.addEventListener('change', event => {
  if (!event.target.matches?.('[data-session-mode]')) return;
  const form = event.target.closest('form'), timed = event.target.value === 'timed';
  form.querySelector('[data-session-minutes]').hidden = !timed;
  const input = form.querySelector('[name=session_timeout_minutes]');
  input.disabled = !timed;
  input.required = timed;
  form.querySelector('#session-help').textContent = t(timed ? 'session_timed_hint' : 'session_always_hint');
  if (timed) input.focus();
});
