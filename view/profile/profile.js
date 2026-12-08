function profilePage() {
  return renderTemplate('profile', {
    heading: heading(t('profile'), t('profile_subtitle')),
    avatar: esc(S.user.name.slice(0, 1)),
    userName: esc(S.user.name),
    email: esc(S.user.email),
    roles: S.user.roles.map((r) => badge(r)).join(''),
    lockIcon: icon('lock'),
    privacyMessage: t('private_promise'),
    preferencesLabel: t('preferences'),
    nameField: field('name', 'name', 'text', S.user.name, { required: true, maxlength: 100 }),
    languageField: selectField(
      'language',
      'language',
      [
        ['en', 'English'],
        ['es', 'Español'],
      ],
      S.language
    ),
    timezoneField: selectField(
      'timezone',
      'timezone',
      getTimezones().map((z) => [z, z]),
      S.user.timezone
    ),
    themeField: selectField(
      'theme',
      'theme',
      [
        ['light', t('light')],
        ['dark', t('dark')],
      ],
      S.user.theme
    ),
    languageHint: t('language_hint'),
    notificationsField: checkbox(
      'notifications_enabled',
      'notifications',
      Number(S.user.notifications_enabled) === 1
    ),
    notificationsHint: t('notifications_hint'),
    saveLabel: t('save'),
    calculatorSettings: S.user.calculator_available ? calculatorSettingsForm() : '',
    passwordLabel: t('change_password'),
    currentPasswordField: field('current_password', 'current_password', 'password', '', {
      autocomplete: 'current-password',
      required: true,
      maxlength: 72,
    }),
    passwordField: field('password', 'new_password', 'password', '', {
      autocomplete: 'new-password',
      required: true,
      minlength: 12,
      maxlength: 72,
    }),
    confirmPasswordField: field('confirm_password', 'confirm_password', 'password', '', {
      autocomplete: 'new-password',
      required: true,
      minlength: 12,
      maxlength: 72,
    }),
    passwordHint: t('password_hint'),
    changePasswordLabel: t('change_password'),
  });
}

function calculatorSettingsForm() {
  const enabled = !!S.user.calculator_enabled;
  const codeAttrs = { inputmode: 'numeric', pattern: '[0-9]{6,12}', minlength: 6, maxlength: 12, autocomplete: 'new-password' };
  return `<section class="card password-card calculator-settings"><h2>${t('calculator_mode')}</h2>
    <p class="field-help">${t('calculator_description')}</p>
    <form data-form="calculatorSettings">
      ${checkbox('calculator_enabled', 'calculator_enable', enabled)}
      <div data-calculator-fields${enabled ? '' : ' hidden'}>
        <div class="form-grid">
          ${field('calculator_code', enabled ? 'calculator_new_code' : 'calculator_code', 'password', '', { ...codeAttrs, ...(!enabled ? { disabled: true } : {}) })}
          ${field('confirm_calculator_code', 'calculator_confirm_code', 'password', '', { ...codeAttrs, ...(!enabled ? { disabled: true } : {}) })}
        </div>
        <p class="field-help">${t(enabled ? 'calculator_change_hint' : 'calculator_code_hint')}</p>
      </div>
      ${field('current_password', 'current_password', 'password', '', { autocomplete: 'current-password', required: true, maxlength: 72 })}
      <p class="field-help">${t('calculator_device_hint')}</p>
      <p class="field-help">${t('calculator_recovery_hint')}</p>
      <div class="form-error" role="alert"></div>
      <button class="btn primary" type="submit">${t('save')}</button>
    </form></section>`;
}

function getTimezones() {
  return (
    S.timezones || [
      ...new Set(
        [
          S.user?.timezone,
          'America/Bogota',
          'America/New_York',
          'America/Los_Angeles',
          'America/Mexico_City',
          'America/Argentina/Buenos_Aires',
          'Europe/Madrid',
          'Europe/London',
          'UTC',
        ].filter(Boolean)
      ),
    ]
  );
}

class ProfilePage extends PageController {
  constructor() {
    super([]);
    document.addEventListener('change', event => {
      if (event.target.name !== 'calculator_enabled') return;
      const form = event.target.closest('form');
      const fields = $('[data-calculator-fields]', form);
      if (!fields) return;
      fields.hidden = !event.target.checked;
      for (const input of $$('input', fields)) {
        input.disabled = !event.target.checked;
        input.required = event.target.checked && !S.user.calculator_enabled;
      }
    });
  }

  async handleAction(action, el, id) {
    switch (action) {
    }
  }
}
