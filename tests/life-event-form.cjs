const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

// Exercise the real event-form listeners; only DOM rendering and HTTP are replaced.
async function fixture({ existing = false, group = false, memberCount = 2 } = {}) {
  const nodes = [
    { id: 'happy', parent_id: null, name: 'Felicidad' },
    { id: 'calm', parent_id: 'happy', name: 'Pacífico' },
    { id: 'loving', parent_id: 'calm', name: 'Cariñoso' },
    { id: 'sad', parent_id: null, name: 'Tristeza' }
  ];
  const original = { id: 42, version: 3, title: 'Original', scale_min: -10, scale_max: 10,
    ratings: [{ aspect_id: 'sad', value: -3, path: [nodes[3]] }] };
  let profile = { item_id: 7, permission: 'owner', scale_min: -10, scale_max: 10,
    profile_kind: group ? 'group' : 'individual',
    members: group ? Array.from({length:memberCount},(_,index)=>({item_id:101+index,name:['Ana','Trabajo','Reunión'][index]||`Integrante ${index+1}`,category_key:index?'area':'relationship'})) : [],
    catalog: { aspects: nodes }, events: existing ? [original] : [], resources: [] };
  const calls = [], listeners = {}, picker = { innerHTML: '', addEventListener() {} };
  const number = { value: '0', validity: { valid: true }, reportValidity: () => true };
  picker.querySelector = selector => selector === '[data-picker-number]' && picker.innerHTML.includes('data-picker-number') ? number : null;
  const ratings = { innerHTML: '' }, status = { textContent: '' }, error = { textContent: '' };
  const memberHosts=new Map();
  for(const member of profile.members){
    const handlers={},input={value:'0',validity:{valid:true},reportValidity:()=>true},note={value:''};
    const memberPicker={innerHTML:'',addEventListener(){}};
    memberPicker.querySelector=selector=>selector==='[data-picker-number]'&&memberPicker.innerHTML.includes('data-picker-number')?input:null;
    const host={addEventListener:(name,handler)=>{handlers[name]=handler;},querySelector:selector=>({'[data-life-ratings]':{innerHTML:''},'[data-life-aspect-picker]':memberPicker,'[data-group-note]':note})[selector]};
    memberHosts.set(member.item_id,{host,handlers,input,note,picker:memberPicker});
  }
  const fields = new Map([['title', 'Una experiencia'], ['occurred_on', '2026-11-29'], ['date_precision', 'day'], ['kind', 'experience'], ['description', 'Reflexión']]);
  const form = {
    dataset: {},
    addEventListener: (name, handler) => { listeners[name] = handler; },
    closest: () => ({ classList: { add() {} } }),
    reportValidity: () => true,
    querySelector: selector => selector.startsWith('[data-group-editor=') ? memberHosts.get(Number(selector.match(/\d+/)[0])).host : ({ '[data-life-ratings]': ratings, '[data-life-aspect-picker]': picker, '.life-save-status': status, '.form-error': error })[selector]
  };
  const state = { selected: 0, scale: '0:100', path: ['other'] };
  let failSave = false, submit;
  const context = vm.createContext({
    PageController: class {}, S: { language: 'es' }, structuredClone,
    crypto: { randomUUID: () => 'test-client-key' },
    t: key => key, esc: value => String(value), icon: () => '',
    field: () => '', selectField: () => '', textarea: () => '', today: () => '2026-11-29',
    FormData: function () { return new Map(fields); },
    closeModal: () => calls.push({ type: 'close' }),
    api: async (action, payload) => {
      calls.push({ type: 'save', action, payload: structuredClone(payload) });
      if (failSave) throw new Error('Network unavailable');
      const saved = { ...payload, id: payload.id || 91, version: payload.version + 1,
        scale_min: -10, scale_max: 10, ratings: payload.ratings.map(rating => ({ ...rating, path: rating.aspect_id === 'sad' ? [nodes[3]] : nodes.slice(0, 3) })) };
      return { ...profile, events: [saved], saved_event_id: saved.id };
    }
  });
  vm.runInContext(['data.js', 'emotion-wheel.js', 'rating-picker.js', 'groups.js', 'life.js'].map(file => fs.readFileSync(`view/life/${file}`, 'utf8')).join('\n') + '\nthis.LifePage = LifePage;', context);
  const page = Object.create(context.LifePage.prototype);
  page.current = () => profile;
  page.resources = () => [];
  page.state = () => state;
  page.apply = result => { profile = result; calls.push({ type: 'apply' }); };
  page.paint = () => calls.push({ type: 'paint' });
  page.addContent = async eventId => calls.push({ type: 'content', eventId });
  let formHTML;
  page.form = async (title, html, handler) => { formHTML = html; submit = handler; return form; };
  await page.eventForm(existing ? 42 : 0);
  const button = attributes => ({ dataset: { pickerNode: attributes['data-picker-node'] }, hasAttribute: key => Object.hasOwn(attributes, key) });
  const click = attributes => listeners.click({ target: { closest: selector => Object.keys(attributes).some(key => selector.includes(`[${key}]`)) ? button(attributes) : null } });
  let memberId=101;
  const activeClick=attributes=>group?memberHosts.get(memberId).handlers.click({target:{closest:selector=>Object.keys(attributes).some(key=>selector.includes(`[${key}]`))?button(attributes):null}}):click(attributes);
  return {
    memberHosts, calls, state, fields, status, error, number, picker, formHTML, click,
    changeKind(kind) { fields.set('kind', kind); listeners.change({ target: { name: 'kind', value: kind, matches: () => false } }); },
    changeMember(id) { memberId=id; },
    memberKind(id,kind) { memberHosts.get(id).handlers.change({target:{name:'',value:kind,matches:()=>true}}); },
    note(value) { memberHosts.get(memberId).note.value=value; listeners.input({}); },
    setFail: value => { failSave = value; },
    async select(value) { for (const id of ['happy', 'calm', 'loving']) await activeClick({ 'data-picker-node': id }); (group?memberHosts.get(memberId).input:number).value = String(value); },
    submit: (content = false) => submit(new Map(fields), form, button(content ? { 'data-life-event-content': '' } : {})),
    addRating: () => click({ 'data-picker-add': '' })
  };
}

test('Save includes a pending leaf and preserves existing ratings without Add this rating', async () => {
  const f = await fixture({ existing: true });
  await f.select(8); await f.submit();
  const payload = f.calls.find(call => call.type === 'save').payload;
  assert.deepEqual(payload.ratings, [{ aspect_id: 'sad', value: -3 }, { aspect_id: 'loving', value: 8 }]);
  assert.equal(payload.id, 42); assert.equal(payload.version, 3);
  assert.equal(f.state.selected, 42); assert.equal(f.state.scale, '-10:10'); assert.equal(f.state.path.length, 0);
  assert.deepEqual(f.calls.map(call => call.type), ['save', 'apply', 'paint', 'close']);
});

test('Group Save includes pending feelings and notes for several members without mixing their values', async () => {
  const f = await fixture({ group: true });
  f.changeMember(101); f.note('Con Ana'); await f.select(0);
  f.changeMember(102); f.note('En el trabajo'); await f.select(-4);
  await f.submit();
  const payload = f.calls[0].payload;
  assert.deepEqual(payload.ratings, []);
  assert.deepEqual(payload.participants, [
    { member_id: 101, kind: 'experience', description: 'Con Ana', ratings: [{ aspect_id: 'loving', value: 0 }] },
    { member_id: 102, kind: 'experience', description: 'En el trabajo', ratings: [{ aspect_id: 'loving', value: -4 }] }
  ]);
});

test('Group retries preserve all observations and Add content uses the saved group event', async () => {
  const f = await fixture({ group: true });
  f.changeMember(101); await f.select(8); f.changeMember(102); f.note('Solo una nota');
  f.setFail(true); await assert.rejects(f.submit(true), /Network unavailable/);
  f.setFail(false); await f.submit(true);
  const saves = f.calls.filter(call => call.type === 'save');
  assert.deepEqual(saves[0].payload.participants, saves[1].payload.participants);
  assert.equal(saves[1].payload.participants[1].ratings.length, 0);
  assert.equal(f.calls.at(-1).eventId, 91);
});

test('Groups render one independent chart per member for one, three and five members',async()=>{
  for(const memberCount of [1,3,5]){
    const f=await fixture({group:true,memberCount});
    assert.equal((f.formHTML.match(/data-group-editor=/g)||[]).length,memberCount);
    assert.ok(!f.formHTML.includes('data-group-subject'));
    for(let index=0;index<memberCount;index++){
      f.changeMember(101+index);f.note(`Nota ${index+1}`);await f.select(index-2);
    }
    await f.submit();
    const members=f.calls[0].payload.participants;
    assert.equal(members.length,memberCount);
    assert.deepEqual(members.map(member=>member.ratings[0].value),Array.from({length:memberCount},(_,index)=>index-2));
  }
});

test('Changing one member’s event type preserves the other charts and restores that member’s draft',async()=>{
  const f=await fixture({group:true,memberCount:3});
  f.changeMember(101);await f.select(7);
  f.changeMember(102);await f.select(-4);
  f.memberKind(101,'reflection');
  assert.ok(f.memberHosts.get(101).picker.innerHTML.includes('life_graph_unconfigured'));
  assert.ok(f.memberHosts.get(102).picker.innerHTML.includes('data-picker-number'));
  assert.equal(f.memberHosts.get(102).input.value,'-4');
  f.memberKind(101,'experience');
  f.memberKind(103,'plan');f.changeMember(103);f.note('Plan separado');
  await f.submit();
  assert.deepEqual(f.calls[0].payload.participants.map(p=>[p.member_id,p.kind,p.ratings[0]?.value]),[[101,'experience',7],[102,'experience',-4],[103,'plan',undefined]]);
});

test('An incomplete member chart identifies the member and blocks Save without losing the other drafts',async()=>{
  const f=await fixture({group:true});
  f.changeMember(101);await f.select(8);
  const second=f.memberHosts.get(102);
  await second.handlers.click({target:{closest:()=>({dataset:{pickerNode:'happy'},hasAttribute:key=>key==='data-picker-node'})}});
  await assert.rejects(f.submit(),/Trabajo: life_finish_rating/);
  assert.equal(f.calls.length,0);
  f.changeMember(102);await f.select(2);await f.submit();
  assert.deepEqual(f.calls[0].payload.participants.map(p=>p.ratings[0].value),[8,2]);
});

test('Attachments are placed after the feelings and visibility, just before Delete event', async () => {
  const f = await fixture({ existing: true });
  assert.ok(f.formHTML.indexOf('life-event-attachments') > f.formHTML.indexOf('name="is_shared"'));
  assert.ok(f.formHTML.indexOf('life-event-attachments') < f.formHTML.indexOf('data-action="life-event-delete"'));
});

test('Inactive rings cannot be selected, and changing a root replaces the whole branch', async () => {
  const f = await fixture();
  await f.click({ 'data-picker-node': 'loving' });
  assert.ok(!f.picker.innerHTML.includes('data-picker-number'));
  await f.select(7);
  await f.click({ 'data-picker-node': 'sad' });
  await f.click({ 'data-picker-node': 'loving' }); // Now inactive, even if dispatched directly.
  f.number.value = '2';
  await f.submit();
  assert.deepEqual(f.calls[0].payload.ratings, [{ aspect_id: 'sad', value: 2 }]);
});

test('Other event types start empty and changing back restores the experience draft', async () => {
  const f = await fixture(); await f.select(9);
  for (const kind of ['reflection', 'achievement', 'plan']) {
    f.changeKind(kind);
    assert.ok(f.picker.innerHTML.includes('life_graph_unconfigured'));
    assert.ok(!f.picker.innerHTML.includes('life-emotion-wheel'));
    assert.ok(f.picker.innerHTML.includes('data-picker-manage'));
  }
  f.changeKind('experience'); await f.submit();
  assert.deepEqual(f.calls[0].payload.ratings, [{ aspect_id: 'loving', value: 9 }]);
});

test('Saving another event type excludes the experience draft', async () => {
  const f = await fixture(); await f.select(9); f.changeKind('reflection'); await f.submit();
  assert.equal(f.calls[0].payload.kind, 'reflection');
  assert.deepEqual(f.calls[0].payload.ratings, []);
});

test('Add content saves the selected rating and uses the newly persisted event id', async () => {
  const f = await fixture(); await f.select(6); await f.submit(true);
  assert.equal(f.calls[0].payload.id, 0);
  assert.equal(f.calls[0].payload.ratings[0].value, 6);
  assert.deepEqual(f.calls.map(call => call.type), ['save', 'apply', 'paint', 'close', 'content']);
  assert.equal(f.calls.at(-1).eventId, 91);
});

test('A failed save keeps the pending rating for retry and never opens content', async () => {
  const f = await fixture(); await f.select(-7); f.setFail(true);
  await assert.rejects(f.submit(true), /Network unavailable/);
  assert.deepEqual(f.calls.map(call => call.type), ['save']);
  f.setFail(false); await f.submit(true);
  assert.deepEqual(f.calls.filter(call => call.type === 'save').map(call => call.payload.ratings), [
    [{ aspect_id: 'loving', value: -7 }], [{ aspect_id: 'loving', value: -7 }]
  ]);
  assert.equal(f.calls.at(-1).eventId, 91);
});

test('Adding a rating autoupdates the chart and final Save does not duplicate it', async () => {
  const f = await fixture(); await f.select(4); await f.addRating();
  assert.deepEqual(f.calls.map(call => call.type), ['save', 'apply', 'paint']);
  assert.equal(f.status.textContent, 'ms_saved');
  await f.submit();
  const saves = f.calls.filter(call => call.type === 'save');
  assert.equal(saves[1].payload.id, 91); assert.equal(saves[1].payload.version, 1);
  assert.equal(saves[1].payload.ratings.length, 1);
});

test('Zero and negative pending intensities remain numeric observations', async () => {
  for (const value of [0, -10, -2]) {
    const f = await fixture(); await f.select(value); await f.submit();
    assert.equal(f.calls[0].payload.ratings[0].value, value);
    assert.equal(typeof f.calls[0].payload.ratings[0].value, 'number');
  }
});
