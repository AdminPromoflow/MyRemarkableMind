const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

function fixture() {
  const events={}, moves=[], classes=new Set();
  const classList={add:(...names)=>names.forEach(name=>classes.add(name)),remove:(...names)=>names.forEach(name=>classes.delete(name))};
  const card={dataset:{goalId:'7'},isConnected:true,classList,querySelector:()=>({textContent:'Weekly goal'}),setPointerCapture(){this.captured=true;},hasPointerCapture(){return this.captured;},releasePointerCapture(){this.captured=false;}};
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
  const pointer=(overrides={})=>({target,pointerType:'mouse',pointerId:1,isPrimary:true,button:0,clientX:100,clientY:100,preventDefault(){this.prevented=true;},...overrides});
  return {S,page,events,moves,card,handle,target,folder,drop,document,pointer};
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
  const target={dataset:{goalId:'8'},getBoundingClientRect:()=>({top:100,height:200})};
  const next={dataset:{goalId:'10'}};
  f.page.dragId=7; f.folder.querySelectorAll=()=>[target,f.card,next];
  const event={target:{closest:()=>target},clientY:110};
  assert.equal(f.page.dropTarget(event,f.folder).before,8);
  assert.equal(f.page.dropTarget({...event,clientY:280},f.folder).before,10);
});
