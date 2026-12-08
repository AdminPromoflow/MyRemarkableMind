#!/usr/bin/env python3
"""Calculator authentication against a newly provisioned, isolated MySQL database."""
import http.cookiejar
import json
import os
import pathlib
import secrets
import subprocess
import time
import urllib.error
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
PHP = os.environ.get('PHP_BIN', 'php')
BASE = 'http://127.0.0.1:' + os.environ.get('CALCULATOR_TEST_PORT', '8796')
PASSWORD = 'Test-only-password-2026'
RUNTIME = ROOT / 'tests/.runtime/calculator'
RUNTIME.mkdir(parents=True, exist_ok=True)
env = dict(os.environ, RUTINA_DB_NAME='mi_rutina_test_calc_' + secrets.token_hex(4),
           RUTINA_DB_USER=os.environ.get('RUTINA_TEST_DB_USER', 'root'),
           RUTINA_DB_PASSWORD=os.environ.get('RUTINA_TEST_DB_PASSWORD', ''),
           RUTINA_APP_URL=BASE, RUTINA_SESSION_PATH=str(RUNTIME / 'sessions'),
           RUTINA_SECURE_COOKIES='0', RUTINA_MAIL_TRANSPORT='file')


def check(condition, message):
    assert condition, message
    print('PASS: ' + message, flush=True)


class Client:
    def __init__(self):
        self.jar = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar))
        self.csrf = None
        self.boot()

    def request(self, action, data=None, expected=200, csrf=True):
        headers = {} if data is None else {'Content-Type': 'application/json', 'X-CSRF-Token': self.csrf if csrf else 'invalid'}
        request = urllib.request.Request(BASE + '/api.php?action=' + action,
                                         data=None if data is None else json.dumps(data).encode(), headers=headers)
        try:
            response = self.opener.open(request)
        except urllib.error.HTTPError as error:
            response = error
        raw = response.read()
        assert response.status == expected, (action, response.status, raw[:300])
        payload = json.loads(raw)
        result = payload.get('result')
        if isinstance(result, dict) and 'csrf' in result:
            self.csrf = result['csrf']
        return result if expected == 200 else payload

    def boot(self):
        return self.request('bootstrap')

    def login(self, email='aleinarossui@gmail.com'):
        self.request('login', {'email': email, 'password': PASSWORD})
        return self.boot()

    def open(self):
        return self.opener.open(BASE + '/').read().decode()

    def save(self, code=None, enabled=True, **kwargs):
        data = dict(calculator_enabled=enabled, current_password=PASSWORD)
        if code is not None:
            data.update(calculator_code=code, confirm_calculator_code=code)
        data.update(kwargs)
        return self.request('calculatorSettings', data)


server = None
try:
    subprocess.run([PHP, 'tests/provision.php'], cwd=ROOT, env=env, check=True, stdout=subprocess.DEVNULL)
    subprocess.run([PHP, 'bin/migrate.php'], cwd=ROOT, env=env, check=True, stdout=subprocess.DEVNULL)
    log = open(RUNTIME / 'server.log', 'w')
    server = subprocess.Popen([PHP, '-S', BASE.removeprefix('http://'), 'router.php'], cwd=ROOT, env=env, stdout=log, stderr=log)
    for _ in range(50):
        try:
            urllib.request.urlopen(BASE, timeout=1)
            break
        except (OSError, urllib.error.URLError):
            time.sleep(.1)
    owner, fresh, second = Client(), Client(), Client()
    check(not fresh.boot()['calculator_mode'], 'Fresh browsers retain the ordinary login')
    fresh.request('calculatorSettings', {'calculator_enabled': True}, 401)
    owner.login()
    owner.request('calculatorSettings', {'calculator_enabled': True}, 419, csrf=False)
    owner.request('calculatorSettings', {'calculator_enabled': True, 'current_password': 'incorrect'}, 403)
    for code in ['12345', '1234567890123', 'abcdef', 123456]:
        owner.request('calculatorSettings', dict(calculator_enabled=True, calculator_code=code, confirm_calculator_code=code, current_password=PASSWORD), 422)
    owner.request('calculatorSettings', dict(calculator_enabled=True, calculator_code='001234', confirm_calculator_code='111111', current_password=PASSWORD), 422)
    owner.save('001234')
    check(owner.boot()['user']['calculator_enabled'], 'Enabling requires session, CSRF, current password and a confirmed numeric code')
    check('001234' not in json.dumps(owner.boot()), 'Bootstrap never exposes the code or its hash')
    cookie = next(c for c in owner.jar if c.name == 'rutina_calculator')
    check('HttpOnly' in cookie._rest and len(cookie.value) == 64, 'Browser association uses an opaque HttpOnly cookie')
    page = owner.open()
    check('<title>Calculator</title>' in page and not owner.boot()['user'], 'Opening the page displays the calculator and invalidates the server session')
    owner.request('data', expected=401)
    owner.request('calculatorLogin', {'code': '001234'}, 419, csrf=False)
    owner.request('calculatorLogin', {'code': '999999'}, 401)
    fresh.request('calculatorLogin', {'code': '001234'}, 401)
    owner.request('calculatorLogin', {'code': '001234'})
    uid = owner.boot()['user']['id']
    check(uid == 1, 'Only the paired browser and exact code including leading zeros sign in')
    second.login()
    check(second.boot()['calculator_mode'], 'Normal login pairs a second browser automatically')
    # Reset the configuration-attempt bucket after validation coverage.
    subprocess.run([PHP, '-r', 'require "controller/security/bootstrap.php"; database()->run("DELETE FROM rate_limits");'], cwd=ROOT, env=env, check=True)
    owner.save('987654')
    check(second.boot()['user'] is None, 'Changing the code revokes other authenticated sessions')
    second.request('calculatorLogin', {'code': '001234'}, 401)
    second.request('calculatorLogin', {'code': '987654'})
    owner.save(enabled=False)
    check(not owner.boot()['calculator_mode'] and not second.boot()['calculator_mode'], 'Disabling removes the code and every browser association')
    second.request('calculatorLogin', {'code': '987654'}, 401)
    owner.save('001234')
    owner.request('settings', {'session_timeout_minutes': 0})
    owner.open()
    check(owner.boot()['user'] is None, 'Calculator lock also prevents persistent-session restoration')
    owner.request('calculatorLogin', {'code': '001234'})
    owner.request('password', {'current_password': PASSWORD, 'password': 'Updated-test-password-2026'})
    check(not owner.boot()['user']['calculator_enabled'], 'Changing the regular password revokes calculator access')
    owner.request('calculatorSettings', dict(calculator_enabled=True, calculator_code='456789', confirm_calculator_code='456789', current_password='Updated-test-password-2026'))
    owner.open()
    owner.boot()
    for _ in range(8):
        owner.request('calculatorLogin', {'code': '000000'}, 401)
    owner.request('calculatorLogin', {'code': '456789'}, 429)
    check(owner.boot()['user'] is None, 'Repeated guesses are rate limited even when the next code is correct')
    if os.environ.get('PLAYWRIGHT_MODULE'):
        subprocess.run(['node', 'tests/calculator-browser.cjs', os.environ['PLAYWRIGHT_MODULE']], cwd=ROOT,
                       env=dict(env, CALCULATOR_TEST_URL=BASE), check=True)
    print('Calculator acceptance tests passed.', flush=True)
finally:
    if server:
        server.terminate()
        server.wait(timeout=5)
