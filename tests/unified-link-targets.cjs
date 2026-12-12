const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
function setup(url='http://localhost/?item=4&life_event=9') {
  const context=vm.createContext({URL,location:{href:url},S:{data:{habits:[]}},t:key=>key,
    esc:value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;'),
    PageController:class{},document:{addEventListener(){}},pageControllers:{},toast:()=>{}});
  for(const path of ['view/mindspace/sheet.js','view/mindspace/link-targets.js','view/home/diagram-links.js','view/life/life.js','view/mindspace/files.js'])vm.runInContext(fs.readFileSync(path,'utf8'),context);
  return {context,Targets:vm.runInContext('MindSpaceLinkTargets',context),Links:vm.runInContext('DiagramLinks',context),Life:vm.runInContext('LifePage',context),Files:vm.runInContext('MindSpaceFiles',context)};
}
function navigationFixture(item) {
  const {context,Links}=setup();
  const catalog={items:[item]}, requests=[], arrivals=[], errors=[];
  const home={generation:1, saving:false, hasChanges:()=>false, finishBeforeSwitch:async()=>true,
    makeRequest:async action=>{requests.push(action);if(action!=='mindspace')throw new Error('Dashboard unavailable');return catalog;},
    mindspace:{go:async(...args)=>arrivals.push(args)},showStatus:message=>errors.push(message)};
  const links=Object.assign(Object.create(Links.prototype),{home,busy:false});
  return {context,links,home,catalog,requests,arrivals,errors};
}
test('whole-sheet and cell links open with a fresh document catalog when the dashboard is unavailable',async()=>{
  const item={id:4,mindspace_id:7,kind:'spreadsheet',content:{rows:20,columns:9,cells:{B3:'123'}}};
  for(const target of [null,{type:'cell',id:'B3'}]) {
    const {context,links,requests,arrivals,errors,catalog}=navigationFixture(item);
    await links.follow({item_id:4,target});
    assert.deepEqual(requests,['mindspace']);
    assert.deepEqual(arrivals,[[item,7,target]]);
    assert.deepEqual(errors,[]);
    assert.equal(context.S.data.mindspace,catalog);
    assert.equal(links.busy,false);
  }
});
test('document links revalidate removed documents and cells against the fresh catalog',async()=>{
  for(const target of [null,{type:'cell',id:'B21'}]) {
    const fixture=navigationFixture({id:4,kind:'spreadsheet',content:{rows:20,columns:9}});
    if(target===null)fixture.catalog.items=[];
    await fixture.links.follow({item_id:4,target});
    assert.deepEqual(fixture.arrivals,[]);
    assert.deepEqual(fixture.errors,['error_diagram_link_missing']);
    assert.equal(fixture.links.busy,false);
  }
});
test('folder and main-space links open the complete destination after refreshing its name and location',async()=>{
  const folder={id:4,mindspace_id:7,kind:'folder',parent_id:5,name:'Renamed folder'};
  const fixture=navigationFixture(folder);
  await fixture.links.follow({item_id:4,target:null});
  assert.deepEqual(fixture.arrivals,[[folder,7,null]]);
  fixture.catalog.spaces=[{id:9,name:'Empty space'}];
  await fixture.links.follow({space_id:9});
  assert.deepEqual(fixture.arrivals,[[folder,7,null],[null,9]]);
  assert.deepEqual(fixture.requests,['mindspace','mindspace']);
  assert.deepEqual(fixture.errors,[]);
  assert.equal(fixture.context.S.data.mindspace,fixture.catalog);
  assert.equal(fixture.links.busy,false);
});
test('missing spaces and parent spaces outside a folder share cannot be followed',async()=>{
  for(const shared of [false,true]) {
    const fixture=navigationFixture({id:4,kind:'folder'});
    fixture.catalog.spaces=shared ? [{id:9,name:'Private parent'}] : [];
    if(shared)fixture.context.S.sharedWorkspace={root_id:4};
    await fixture.links.follow({space_id:9});
    assert.deepEqual(fixture.arrivals,[]);
    assert.deepEqual(fixture.errors,['error_diagram_link_missing']);
    assert.equal(fixture.links.busy,false);
  }
});
test('folder and space previews show only immediate contents and use distinct whole-destination labels',()=>{
  const {context,Targets}=setup();
  context.S.data.mindspace={items:[
    {id:4,kind:'folder',mindspace_id:7,parent_id:null,name:'<Folder>'},
    {id:5,kind:'notes',mindspace_id:7,parent_id:4,name:'Inside'},
    {id:6,kind:'notes',mindspace_id:7,parent_id:5,name:'Nested'},
    {id:7,kind:'notes',mindspace_id:8,parent_id:null,name:'Other space'},
    {id:8,kind:'notes',mindspace_id:8,parent_id:4,name:'Invalid parent'}]};
  const root=Targets.preview({id:7,kind:'space'}),folder=Targets.preview(context.S.data.mindspace.items[0]);
  assert.match(root,/&lt;Folder>/);assert.doesNotMatch(root,/Inside|Nested|Other space|Invalid parent/);
  assert.match(folder,/Inside/);assert.doesNotMatch(folder,/Folder|Nested|Other space|Invalid parent/);
  assert.equal(Targets.label({kind:'folder'},null),'ms_link_whole_folder');
  assert.equal(Targets.label({kind:'space'},null),'ms_link_whole_space');
});
test('document navigation waits for saves and ignores a response from an abandoned editor',async()=>{
  const fixture=navigationFixture({id:4,kind:'notes'});
  fixture.home.finishBeforeSwitch=async()=>false;
  await fixture.links.follow({item_id:4,target:null});
  assert.deepEqual(fixture.requests,[]);
  fixture.home.finishBeforeSwitch=async()=>true;
  fixture.home.makeRequest=async()=>{fixture.home.generation++;return fixture.catalog;};
  await fixture.links.follow({item_id:4,target:null});
  assert.deepEqual(fixture.arrivals,[]);
  assert.equal(fixture.context.S.data.mindspace,undefined);
});
test('habit targets still refresh the habit catalog before validating a specific habit',async()=>{
  for(const habits of [[{id:9,permission:'owner',name:'Read'}],[]]) {
    const fixture=navigationFixture({id:4,mindspace_id:7,kind:'habits',content:{habit_ids:[9]}});
    fixture.home.makeRequest=async action=>{fixture.requests.push(action);return {mindspace:fixture.catalog,habits};};
    await fixture.links.follow({item_id:4,target:{type:'habit',id:'9'}});
    assert.deepEqual(fixture.requests,['data']);
    assert.equal(fixture.arrivals.length,habits.length);
    assert.equal(fixture.errors.length,habits.length ? 0 : 1);
  }
});
test('all document kinds remain valid whole destinations; internal events and files belong to their document',()=>{
  const {Targets}=setup();
  for(const kind of ['folder','notes','spreadsheet','kanban','habits','life','files','goal'])assert.equal(Targets.valid({kind},null),true);
  const life={kind:'life',link_targets:[{id:9,name:'A milestone',occurred_on:'2026-12-11'}]};
  const files={kind:'files',link_targets:[{id:8,parent_id:null,kind:'folder',name:'Photos'},{id:9,parent_id:8,kind:'image',name:'Photo <1>'}]};
  assert.equal(Targets.valid(life,{type:'event',id:'9'}),true);
  assert.equal(Targets.valid(files,{type:'file',id:'9'}),true);
  for(const target of [{type:'file',id:'9'},{type:'event',id:'8'},{type:'event',id:9},{type:'event',id:'09'}])assert.equal(Targets.valid(life,target),false);
  assert.equal(Targets.valid(files,{type:'event',id:'9'}),false);
  assert.equal(Targets.choices(files)[1].label,'Photos / Photo <1>');
  assert.match(Targets.preview(life),/data-link-target="9"/);
  assert.match(Targets.preview(files),/Photo &lt;1>/);
});
test('destination tree keeps nested library entries and board cards under their actual columns',()=>{
  const {Links}=setup();
  const files={key:'item:5',kind:'files',link_targets:[{id:1,parent_id:null,kind:'folder',name:'Parent'},{id:2,parent_id:1,kind:'folder',name:'Nested'},{id:3,parent_id:2,kind:'pdf',name:'Receipt'}]};
  const parts=Links.destinationParts(files);
  assert.equal(parts.length,1);assert.equal(parts[0].children[0].children[0].part.id,'3');
  const picker=Object.create(Links.prototype);picker.home={mindspace:{kindIcon:()=>''}};
  const html=picker.destinationTreeHtml(parts,'part:item:5:file:3',item=>item.name);
  assert.match(html,/data-link-document="item:5" data-link-part="3" data-link-type="file" aria-pressed="true"/);
  const board=Links.destinationParts({key:'item:6',kind:'kanban',content:{cards:[{id:'card1',title:'Task',status:'todo'}]}});
  assert.equal(board[0].part.id,'backlog');assert.equal(board[0].children[0].part.id,'card1');
  assert.equal(board[1].children.length,0);
});
test('life event arrivals clear filters that could hide the event and do not override subsequent browsing',()=>{
  const {Life}=setup();const life=Object.create(Life.prototype),state={tab:'notes',mode:'panorama',year:'2020',search:'hidden',kind:'plan',groupMember:'8'};
  life.state=()=>state;
  life.prepareLinkArrival({item_id:4,events:[{id:9}]});
  assert.deepEqual(state,{tab:'history',mode:'diary',year:'',search:'',kind:'',groupMember:'all',selected:9});
  state.tab='about';life.prepareLinkArrival({item_id:4,events:[{id:9}]});assert.equal(state.tab,'about');
});
test('file arrival opens the right nested folder and reader once, while folder arrival stays in the library',async()=>{
  for(const [id,folder,opened] of [['3',2,3],['2',2,null]]){
    const {Files}=setup(`http://localhost/?item=5&file=${id}`);const files=new Files({});let read=null,painted=0;
    Object.assign(files,{key:'owner:5',entries:[{id:2,parent_id:1,kind:'folder'},{id:3,parent_id:2,kind:'image'}],root:{querySelector:()=>null},paint:()=>painted++,reader:async entry=>{read=entry.id;}});
    await files.arrive();await files.arrive();assert.equal(files.folderId,folder);assert.equal(read,opened);assert.equal(painted,1);
  }
});
