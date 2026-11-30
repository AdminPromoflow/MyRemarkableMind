const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const context = vm.createContext({});
vm.runInContext(fs.readFileSync('view/life/analysis-data.js', 'utf8') + '\nthis.LifeAnalysisData = LifeAnalysisData;', context);
const {LifeAnalysisData: Data} = context;
const root = {id: 'emotion-happy', name: 'Felicidad'};
const parent = {id: 'emotion-happy-calm', name: 'Pacífico'};
const leaf = {id: 'emotion-happy-loving', name: 'Cariñoso'};
const otherLeaf = {id: 'emotion-happy-hopeful', name: 'Esperanzado'};
const rating = (value, node = leaf) => ({value, aspect_id: node.id, path: [root, parent, node]});
const event = (id, value, options = {}) => ({
  id, title: `Event ${id}`, occurred_on: '2026-11-29', date_precision: 'day', kind: 'experience',
  scale_min: 0, scale_max: 10, ratings: value === null ? [] : [rating(value)], ...options
});
const profile = (item_id, events, options = {}) => ({item_id, name: `Profile ${item_id}`, scale_min: 0, scale_max: 10, events, ...options});
const build = (profiles, config = {}) => Data.build(profiles, {aspect_id: root.id, ...config});
const plain = value => JSON.parse(JSON.stringify(value));
const freeze = value => { Object.freeze(value); for (const item of Object.values(value)) if (item && typeof item === 'object') freeze(item); return value; };

test('different scales compare on a shared percentage without altering the original values', () => {
  const data = build([
    profile(1, [event(1, 8)]),
    profile(2, [event(2, 800, {scale_max: 1000})], {scale_max: 1000})
  ]);
  assert.deepEqual(plain(data.series.map(line => line.points[0].value)), [80, 80]);
  assert.equal(data.series[0].points[0].events[0].originalValue, 8);
  assert.equal(data.series[1].points[0].events[0].originalValue, 800);
  assert.deepEqual(plain(data.domain), [0, 100]);
  assert.equal(data.observations, 2);
});

test('negative values retain their sign, zero is a point and absent ratings stay absent', () => {
  const data = build([profile(1, [event(1, -5, {scale_min: -10}), event(2, 0), event(3, null)])]);
  assert.deepEqual(plain(data.series[0].points.map(point => point.value)), [-50, 0]);
  assert.deepEqual(plain(data.domain), [-100, 100]);
  assert.equal(data.totalEvents, 3); assert.equal(data.observations, 2);
  assert.equal(Data.relative(-1000, -1000, 0), -100);
  assert.equal(Data.relative(0, -1000, 0), 0);
  assert.equal(Data.relative(1, 1, 10), 10);
  assert.equal(Data.relative(-5, -10, -5), -50);
});

test('asymmetric ranges keep zero; each event average precedes relative conversion', () => {
  const data = build([profile(1, [event(1, 0, {scale_min: -5, ratings: [rating(-5), rating(5, otherLeaf)]})])]);
  assert.equal(data.series[0].points[0].value, 0);
  assert.equal(Data.relative(-5, -5, 10), -100);
  assert.equal(Data.relative(10, -5, 10), 100);
});

test('temporal averages give each event equal weight regardless of its number of labels', () => {
  const data = build([profile(1, [event(1, 10), event(2, 0, {ratings: [rating(0), rating(0, otherLeaf)]})])], {granularity: 'day'});
  const point = data.series[0].points[0];
  assert.equal(point.value, 50); assert.equal(point.count, 2);
  assert.equal(point.events.length, 2); assert.equal(point.key, 'day:2026-11-29');
});

test('floating-point averaging keeps boundary observations inside the declared scale', () => {
  for (let count = 1; count <= 30; count++) {
    const data = build([profile(1, [event(1, 10, {ratings: Array.from({length: count}, (_, i) => rating(10, {id: `leaf-${i}`}))})])]);
    assert.equal(data.observations, 1);
    assert.equal(data.series[0].points[0].value, 100);
  }
});

test('real calendar dates and inclusive date filters are shared by every profile', () => {
  const data = build([
    profile(1, [event(1, 1, {occurred_on: '2026-01-01'}), event(2, 9, {occurred_on: '2026-12-31'})]),
    profile(2, [event(3, 5, {occurred_on: '2026-12-31'})])
  ], {date_from: '2026-12-01', date_to: '2026-12-31'});
  assert.deepEqual(plain(data.dateDomain), ['2026-12-01', '2026-12-31']);
  assert.equal(data.totalEvents, 2);
  assert.equal(data.series[0].points[0].date, data.series[1].points[0].date);
  assert.equal(build([profile(1, [event(1, 1)])], {date_from: '2026-12-01', date_to: '2026-11-01'}).observations, 0);
});

test('ISO weeks start on Monday in UTC and cross year boundaries correctly', () => {
  assert.equal(Data.dateBucket('2026-11-29', 'week'), '2026-11-23');
  assert.equal(Data.dateBucket('2026-11-30', 'week'), '2026-11-30');
  assert.equal(Data.dateBucket('2027-01-01', 'week'), '2026-12-28');
  const data = build([profile(1, [event(1, 8)])], {date_from: '2026-11-29', date_to: '2026-11-29', granularity: 'week'});
  assert.deepEqual(plain(data.dateDomain), ['2026-11-23', '2026-11-23']);
});

test('monthly groups preserve original dates and approximate precision without inventing observations', () => {
  const source = event(1, 7, {occurred_on: '2026-11-01', date_precision: 'month'});
  const data = build([profile(1, [source, event(2, 9, {occurred_on: '2026-11-29'})])], {granularity: 'month'});
  assert.equal(data.series[0].points.length, 1);
  assert.equal(data.series[0].points[0].date, '2026-11-01');
  assert.equal(data.series[0].points[0].value, 80);
  assert.equal(data.series[0].points[0].events[0].date_precision, 'month');
  assert.equal(build([profile(1, [source])], {date_from: '2026-11-02'}).observations, 0);
});

test('original mode excludes incompatible scales and reports those exclusions', () => {
  const profiles = [profile(1, [event(1, 8), event(2, 800, {scale_max: 1000}), event(3, null)])];
  const data = build(profiles, {scale_mode: 'original', scale_key: '0:10'});
  assert.equal(data.series[0].points[0].value, 8);
  assert.equal(data.excludedScaleCount, 1); assert.equal(data.observations, 1); assert.equal(data.totalEvents, 3);
  assert.deepEqual(plain(data.domain), [0, 10]);
  assert.deepEqual(plain(Data.scales(profiles)), ['0:10', '0:1000']);
});

test('matching uses aspect identity and includes descendants without merging identical names', () => {
  const foreign = {id: 'custom-other', name: root.name};
  const data = build([profile(1, [event(1, 8), event(2, 9, {ratings: [{value: 9, path: [foreign]}]})])], {aspect_id: parent.id});
  assert.equal(data.observations, 1); assert.equal(data.series[0].points[0].value, 80);
  const aspects = Data.aspects([profile(1, [event(1, 8), event(2, 9, {ratings: [{value: 9, path: [foreign]}]})])]);
  assert.equal(aspects.filter(node => node.name === root.name).length, 2);
  assert.equal(aspects.find(node => node.id === leaf.id).parent_id, parent.id);
});

test('catalog labels take precedence while historical snapshots retain removed aspects', () => {
  const aspects = Data.aspects([profile(1, [event(1, 8)], {catalog: {aspects: [{...root, name: 'Current label', parent_id: null}]}})]);
  assert.equal(aspects.find(node => node.id === root.id).name, 'Current label');
  assert.ok(aspects.some(node => node.id === leaf.id));
});

test('invalid dates, nonfinite values and out-of-scale values cannot create chart points', () => {
  const profiles = [profile(1, [event(1, NaN), event(2, Infinity), event(3, '8'), event(4, 11), event(5, 3, {occurred_on: '2026-02-31'}), event(6, 3, {scale_max: 0})])];
  assert.equal(build(profiles).observations, 0);
  assert.equal(Data.validDate('2024-02-29'), '2024-02-29');
  assert.equal(Data.validDate('2026-02-29'), null);
  assert.equal(Data.relative(8, 10, 0), null);
});

test('selection, empty series and duplicate input stay deterministic without mutating data', () => {
  const p1 = profile(1, [event(1, 8), event(1, 8)]), p2 = profile(2, [event(2, null)]);
  const profiles = freeze([p1, p2, p1]);
  const before = JSON.stringify(profiles);
  const data = build(profiles, {profile_ids: [2, 1], granularity: 'day'});
  assert.equal(data.series.length, 2); assert.equal(data.observations, 1); assert.equal(data.totalEvents, 2);
  assert.equal(data.series[1].points.length, 0);
  assert.equal(JSON.stringify(profiles), before);
  assert.equal(build(profiles, {profile_ids: []}).series.length, 0);
  assert.deepEqual(plain(build([], {}).dateDomain), [null, null]);
});
