const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

function fixture() {
  const events={}, moves=[], folderMoves=[], classes=new Set();
  const classList={add:(...names)=>names.forEach(name=>classes.add(name)),remove:(...names)=>names.forEach(name=>classes.delete(name))};
  const card={dataset:{goalId:'7'},isConnected:true,classList,querySelector:()=>({textContent:'Weekly goal'}),getBoundingClientRect:()=>({top:500,left:0,width:300,height:200}),setPointerCapture(){this.captured=true;},hasPointerCapture(){return this.captured;},releasePointerCapture(){this.captured=false;}};
  const handle={closest:selector=>selector==='[data-goal-id]'?card:selector==='[data-goal-handle]'?handle:null};
  const target={closest:selector=>selector==='[data-goal-id]'?card:null};
  const folder={dataset:{goalFolder:'9'},classList,querySelectorAll:()=>[]};
  const drop={closest:selector=>selector==='[data-goal-folder]'?folder:null};
  const document={addEventListener:(name,fn)=>{events[name]=fn;},querySelectorAll:()=>[card],querySelector:()=>null,body:{classList,append(){}},elementFromPoint:()=>drop,
    createElement:()=>({style:{},setAttribute(){},remove(){this.removed=true;}})};
  const context=vm.createContext({document,window:{addEventListener(){}},Date,Intl,requestAnimationFrame:()=>1,cancelAnimationFrame(){},mainScrollNavigation:{target:()=>null}});
  vm.runInContext(fs.readFileSync('view/global/ui.js','utf8')+'\nclass PageController {}\n'+fs.readFileSync('view/goals/goals.js','utf8')+'\nthis.result={S,page:new GoalsPage()};',context);
  const {S,page}=context.result;
  Object.assign(S,{view:'goals',user:{id:1},busy:false});
  page.move=(...args)=>moves.push(args);
  page.moveFolder=(...args)=>folderMoves.push(args);
  const pointer=(overrides={})=>({target,pointerType:'mouse',pointerId:1,isPrimary:true,button:0,clientX:100,clientY:100,preventDefault(){this.prevented=true;},...overrides});
  return {S,page,events,moves,folderMoves,card,handle,target,folder,drop,document,pointer};
}

test('first press starts goal drag after threshold, drops in folder and suppresses its click',()=>{
  const f=fixture();
  f.events.pointerdown(f.pointer());
  f.events.pointermove(f.pointer({clientX:103}));
  assert.equal(f.page.drag.started,undefined);
  assert.equal(f.card.captured,undefined);
  f.events.pointermove(f.pointer({clientX:130,clientY:180}));
  assert.equal(f.page.isEditing(),true);assert.equal(f.card.captured,true);
  f.events.pointerup(f.pointer({clientX:130,clientY:180}));
  assert.deepEqual(f.moves,[[7,9,null]]);
  assert.equal(f.page.drag,null);assert.equal(f.card.captured,false);
  assert.ok(f.page.suppressClickUntil>=Date.now());
});

test('ordinary clicks, cancelled drags and another account never move a goal',()=>{
  const f=fixture();
  f.events.pointerdown(f.pointer());f.events.pointerup(f.pointer());assert.deepEqual(f.moves,[]);
  f.events.pointerdown(f.pointer());f.events.pointermove(f.pointer({clientX:120}));
  f.events.pointercancel(f.pointer());f.events.pointerup(f.pointer());assert.deepEqual(f.moves,[]);
  f.events.pointerdown(f.pointer());f.events.pointermove(f.pointer({clientX:120}));
  f.S.user.id=2;f.events.pointerup(f.pointer());assert.deepEqual(f.moves,[]);
});

test('touch requires the handle, buttons stay clickable, and a self-drop does nothing',()=>{
  const f=fixture();
  f.events.pointerdown(f.pointer({pointerType:'touch'}));assert.equal(f.page.drag,undefined);
  f.events.pointerdown(f.pointer({pointerType:'touch',target:f.handle}));assert.equal(f.page.drag.id,7);
  f.events.pointermove(f.pointer({pointerType:'touch',target:f.handle,clientX:120}));
  f.document.elementFromPoint=()=>({closest:selector=>selector==='[data-goal-folder]'?f.folder:selector==='[data-goal-id]'?f.card:null});
  f.events.pointerup(f.pointer({pointerType:'touch',clientX:120}));assert.deepEqual(f.moves,[]);
  const button={closest:selector=>selector==='[data-goal-id]'?f.card:selector.includes('button,')?button:null};
  f.events.pointerdown(f.pointer({target:button}));assert.equal(f.page.drag,null);
});

test('drop anchors distinguish before and after without including the source',()=>{
  const f=fixture();
  const target={dataset:{goalId:'8'},getBoundingClientRect:()=>({top:100,left:0,width:300,height:200})};
  const next={dataset:{goalId:'10'},getBoundingClientRect:()=>({top:320,left:0,width:300,height:200})};
  f.page.dragId=7; f.folder.querySelectorAll=()=>[target,f.card,next];
  const event={target:{closest:()=>target},clientY:110};
  assert.equal(f.page.dropTarget(event,f.folder).before,8);
  assert.equal(f.page.dropTarget({...event,clientY:280},f.folder).before,10);
  next.getBoundingClientRect=()=>({top:100,left:320,width:300,height:200});
  assert.equal(f.page.dropTarget({...event,clientX:20,clientY:280},f.folder).before,8,'Left half of a grid card inserts before even near its bottom');
  assert.equal(f.page.dropTarget({...event,clientX:280,clientY:110},f.folder).before,10,'Right half inserts after even near its top');
});

test('folder drag starts from its opening button, reorders horizontally and never moves a goal',()=>{
  const f=fixture();
  f.card.dataset.goalFolderId='7';f.card.getBoundingClientRect=()=>({top:100,left:0,width:120,height:130});
  f.folder.dataset.goalFolderId='9';f.folder.getBoundingClientRect=()=>({top:100,left:140,width:120,height:130});
  const next={dataset:{goalFolderId:'10'},getBoundingClientRect:()=>({top:100,left:280,width:120,height:130})};
  const grid={querySelectorAll:()=>[f.card,f.folder,next]};
  const open={matches:()=>true,closest:selector=>selector==='[data-goal-folder-id]'?f.card:selector.startsWith('button,')?open:null};
  f.document.elementFromPoint=()=>({closest:selector=>selector==='[data-goal-folder-id]'||selector==='[data-goal-folder]'?f.folder:selector==='.goal-folder-grid'?grid:null});
  f.events.pointerdown(f.pointer({target:open}));
  f.events.pointermove(f.pointer({target:open,clientX:155,clientY:170}));
  assert.equal(f.page.drag.kind,'folder');assert.equal(f.card.captured,true);
  assert.equal(f.page.pointerTarget(150,170).before,9);
  assert.equal(f.page.pointerTarget(250,170).before,10);
  f.events.pointerup(f.pointer({clientX:150,clientY:170}));
  assert.deepEqual(f.folderMoves,[[7,9]]);assert.deepEqual(f.moves,[]);
  assert.ok(f.page.suppressClickUntil>=Date.now(),'Releasing a drag must not open the folder');
  open.matches=()=>false;
  f.events.pointerdown(f.pointer({target:open}));assert.equal(f.page.drag,null,'Editing a folder must remain clickable');
});

test('folder keyboard reordering accepts horizontal arrows without opening a folder',()=>{
  const f=fixture();
  f.S.data={goals:{items:[],folders:[{id:7},{id:9},{id:10}]}};
  const handle={dataset:{goalFolderHandle:'9'},closest:selector=>selector==='[data-goal-folder-handle]'?handle:null};
  f.events.keydown({target:handle,altKey:true,key:'ArrowLeft',preventDefault(){}});
  f.events.keydown({target:handle,altKey:true,key:'ArrowRight',preventDefault(){}});
  assert.deepEqual(f.folderMoves,[[9,7],[9,null]]);
});

test('folder keyboard reordering stays within the current parent',()=>{
  const f=fixture();
  f.S.data={goals:{items:[],folders:[{id:3},{id:7,parent_id:3},{id:4},{id:9,parent_id:3},{id:10,parent_id:3},{id:11,parent_id:4}]}};
  const handle={dataset:{goalFolderHandle:'9'},closest:selector=>selector==='[data-goal-folder-handle]'?handle:null};
  f.events.keydown({target:handle,altKey:true,key:'ArrowLeft',preventDefault(){}});
  f.events.keydown({target:handle,altKey:true,key:'ArrowRight',preventDefault(){}});
  handle.dataset.goalFolderHandle='7';
  f.events.keydown({target:handle,altKey:true,key:'ArrowLeft',preventDefault(){}});
  assert.deepEqual(f.folderMoves,[[9,7],[9,null]]);
});
