const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const context = vm.createContext({ PageController: class {} });
vm.runInContext(fs.readFileSync('view/auth/calculator.js', 'utf8') + '\nthis.Engine = CalculatorEngine;', context);
function run(keys) {
  const engine = new context.Engine();
  for (const key of keys) engine.input(key);
  return engine;
}
test('basic and chained arithmetic, repeated equals, decimals and zero division', () => {
  assert.equal(run('12+3=').display, '15');
  assert.equal(run('8-13=').display, '-5');
  assert.equal(run('6*7=').display, '42');
  assert.equal(run('8/4=').display, '2');
  assert.equal(run('2+3*4=').display, '20');
  assert.equal(run('2+3==').display, '8');
  assert.equal(run('0.1+0.2=').display, '0.3');
  assert.equal(run('8/0=').display, 'Error');
  assert.equal(run('8/0=2+3=').display, '5');
  assert.equal(run('6+-2=').display, '4');
});
test('percent, sign, editing and clear behave as calculator operations', () => {
  assert.equal(run('200+10%=').display, '220');
  assert.equal(run('200*10%=').display, '20');
  assert.equal(run(['4', 'sign', '*', '2', '=']).display, '-8');
  assert.equal(run(['1', '2', 'backspace', '3']).display, '13');
  assert.equal(run(['9', '/', '0', '=', 'clear']).display, '0');
});
test('only manually entered integer strings can be codes, preserving leading zeros', () => {
  assert.equal(run('001234').code, '001234');
  assert.equal(run('123456').code, '123456');
  for (const keys of ['123450+6=', '123456%', '123456.', '123456=', '123456+']) {
    assert.equal(run(keys).code, '', keys);
  }
  assert.equal(run(['1','2','3','4','5','6','sign']).code, '');
  assert.equal(run(['0','0','1','2','3','4','backspace','5']).code, '001235');
  assert.equal(run('2+2=001234').code, '001234');
});
