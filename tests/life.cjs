const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const context = vm.createContext({ S: { language: 'es' } });
vm.runInContext(fs.readFileSync('view/life/data.js', 'utf8') + '\nthis.LifeData = LifeData;', context);
const { LifeData } = context;
const root = { id: 'happy', name: 'Felicidad' };
const calm = { id: 'calm', name: 'Pacífico' };
const loving = { id: 'loving', name: 'Cariñoso' };
const hopeful = { id: 'hopeful', name: 'Esperanzado' };
const rating = (leaf, value) => ({ value, path: [root, calm, leaf] });
const events = [
  { id: 1, ratings: [rating(loving, 8), rating(hopeful, -2)] },
  { id: 2, ratings: [rating(loving, 0)] },
  { id: 3, ratings: [] }
];
test('Promedios, cero y ausencia de datos', () => {
  const line = LifeData.series(events)[0];
  assert.equal(line.values[1], 3);
  assert.equal(line.values[2], 0);
  assert.equal(line.values[3], undefined);
});
test('Exploración hasta el sentimiento concreto', () => {
  const leaves = LifeData.series(events, ['happy', 'calm']);
  assert.equal(leaves.length, 2);
  assert.equal(leaves[0].values[1], 8);
  assert.equal(leaves[1].values[1], -2);
  assert.equal(leaves[0].hasChildren, false);
});
test('Las escalas históricas siguen disponibles', () => {
  const profile = { scale_min: -1000, scale_max: 1000, events: [{ scale_min: -10, scale_max: 10 }] };
  assert.equal(LifeData.scales(profile).join(','), '-1000:1000,-10:10');
});
