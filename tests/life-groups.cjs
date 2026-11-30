const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const context=vm.createContext({S:{language:'es'},structuredClone});
vm.runInContext(['data.js','groups.js'].map(file=>fs.readFileSync(`view/life/${file}`,'utf8')).join('\n')+'\nthis.Draft=LifeGroupDraft;this.Data=LifeData;',context);
const {Draft,Data}=context;
context.PageController=class {};
context.t=key=>key;context.esc=value=>String(value);
vm.runInContext(fs.readFileSync('view/life/life.js','utf8')+'\nthis.Page=LifePage;',context);
const profile={members:[{item_id:1,name:'Ana',category_key:'relationship'},{item_id:2,name:'Trabajo',category_key:'area'}]};
const rating=value=>({aspect_id:'loving',value,path:[{id:'happy',name:'Felicidad'},{id:'loving',name:'Cariñoso'}]});

test('Each member keeps their own rating for the same feeling, including zero and negative values',()=>{
  const draft=new Draft(profile);
  draft.set('experience',1,[rating(0)]);draft.set('experience',2,[rating(-4)]);
  draft.notes.set(1,'Una conversación');draft.notes.set(2,'Una reunión');
  const payload=JSON.parse(JSON.stringify(draft.payload('experience')));
  assert.deepEqual(payload.ratings,[]);
  assert.deepEqual(payload.participants.map(p=>[p.member_id,p.description,p.ratings[0].value]),[[1,'Una conversación',0],[2,'Una reunión',-4]]);
  draft.kinds.set(1,'reflection');
  assert.equal(draft.payload().participants[0].ratings.length,0);
  assert.equal(draft.payload().participants[1].ratings[0].value,-4);
  draft.kinds.set(1,'experience');
  assert.equal(draft.payload('experience').participants[1].ratings[0].value,-4);
});

test('Removed members in saved events remain editable without becoming current members',()=>{
  const event={kind:'experience',participants:[{member_id:9,name:'Antes',category_key:'trigger',description:'Recuerdo',ratings:[rating(5)]}]};
  const draft=new Draft(profile,event);
  assert.equal(draft.members.get(9).name,'Antes');assert.equal(draft.payload('experience').participants[0].member_id,9);
  draft.get('experience',9)[0].value=7;assert.equal(event.participants[0].ratings[0].value,5);
});

test('Member chart averages only the chosen feeling within each event and leaves absent observations empty',()=>{
  const events=[{id:1,participants:[{member_id:1,name:'Ana',ratings:[rating(0),rating(8)]},{member_id:2,name:'Trabajo',ratings:[rating(-3)]}]},
    {id:2,participants:[{member_id:2,name:'Trabajo',ratings:[rating(0)]}]},
    {id:3,participants:[{member_id:1,name:'Ana',ratings:[{aspect_id:'fear',value:10,path:[{id:'fear'}]}]}]}];
  const lines=Data.groupSeries(events,'happy');
  assert.equal(lines.length,2);assert.equal(lines[0].values[1],4);assert.equal(lines[0].values[2],undefined);
  assert.equal(lines[0].values[3],undefined);assert.equal(lines[1].values[1],-3);assert.equal(lines[1].values[2],0);
  assert.notEqual(lines[0].color,lines[1].color);
});

test('Recipient preview shows only members with shared observations and repairs stale member and aspect filters',()=>{
  const page=Object.create(context.Page.prototype),state={mode:'panorama',groupMember:'1',groupAspect:'removed'};
  const group={item_id:10,permission:'owner',profile_kind:'group',members:[{item_id:1,name:'Private member'}],catalog:{types:[],aspects:[]},events:[
    {is_shared:false,participants:[{member_id:1,name:'Private member',ratings:[rating(8)]}]},
    {is_shared:true,participants:[{member_id:2,name:'Visible member',category_key:'area',ratings:[rating(3)]}]}
  ]};
  page.recipientPreview=true;page.state=()=>state;
  const filters=page.groupHistoryFilters(group),members=page.groupMembersPanel(group);
  assert.ok(!filters.includes('Private member'));assert.ok(!members.includes('Private member'));
  assert.ok(filters.includes('Visible member'));assert.ok(members.includes('Visible member'));
  assert.equal(state.groupMember,'all');assert.equal(state.groupAspect,'happy');
});

test('Selecting a member in the group chart opens that member’s observations instead of an emotion branch',async()=>{
  const page=Object.create(context.Page.prototype),state={groupMember:'all',path:['happy']};let paints=0;
  page.current=()=>({profile_kind:'group'});page.state=()=>state;page.paint=()=>paints++;
  await page.handleAction('life-drill',{dataset:{node:'member-2',child:'false'}},0);
  assert.equal(state.groupMember,'2');assert.equal(state.path.length,0);assert.equal(paints,1);
});

test('Event type filters use each member’s own type and retain legacy event types',()=>{
  const page=Object.create(context.Page.prototype),state={groupMember:'all',kind:'reflection'};
  page.state=()=>state;
  const group={item_id:10,profile_kind:'group',events:[{id:1,kind:'experience',description:'',ratings:[],participants:[
    {member_id:1,name:'Ana',kind:'reflection',description:'Reflexión',ratings:[]},
    {member_id:2,name:'Trabajo',description:'Experiencia anterior',ratings:[rating(3)]}
  ]}]};
  assert.equal(page.events(group)[0].participants.length,1);
  assert.equal(page.events(group)[0].participants[0].member_id,1);
  state.groupMember='2';assert.equal(page.events(group).length,0);
  state.kind='experience';assert.equal(page.events(group)[0].ratings[0].value,3);
  assert.equal(group.events[0].participants.length,2,'Filtering never changes the saved event');
});
