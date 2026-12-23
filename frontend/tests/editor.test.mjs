import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clean, messageFor } from '../src/editor.js';
import { readAction, describeAction } from '../src/action-editor.js';
import { ScheduleCreatorStateAdapter } from '../src/state-adapter.js';
const tick = () => new Promise((resolve) => setImmediate(resolve));
test('nested changes preserve advanced fields and remove server IDs', () => {
  assert.deepEqual(clean({ id:'a', condition:{id:'b',children:[{id:'c',value:'on'}]},end_action:null }), {condition:{children:[{value:'on'}]},end_action:null});
});
test('action data exclude entity targets', () => {
  const elements = { start_pro:{checked:false},start_mode:{value:'on'},start_percentage:{value:'45'} };
  assert.deepEqual(readAction({elements},'start','fan'), {domain:'fan',action:'turn_on',data:{percentage:45}});
  elements.start_pro.checked = true; elements.start_json = { value:'{"domain":"fan","action":"turn_on","data":{"entity_id":"fan.a"}}' };
  assert.throws(() => readAction({elements},'start','fan'), /target/);
});
test('writes use separate revisions and block double submits', async () => {
  const calls = []; let resolve;
  const adapter = new ScheduleCreatorStateAdapter(() => {});
  adapter.connect({ connection: {subscribeMessage:()=>Promise.resolve(()=>{}),sendMessagePromise(m){calls.push(m);if(m.type.endsWith('get_state')) return Promise.resolve({revision:3,runtime_summary:{revision:11}});return new Promise((r)=>{resolve=r;});}} });
  await tick();
  const pending = adapter.mutate('profile/create',{name:'A'});
  assert.equal(await adapter.mutate('profile/create',{name:'B'}),false);
  assert.equal(calls.filter((m)=>m.type.endsWith('/create')).length,1);
  assert.equal(calls.at(-1).expected_revision,3);
  resolve({}); await pending;
  const timer = adapter.mutate('quick_timer/create',{entity_id:'switch.a'},{runtime:true});
  assert.equal(calls.at(-1).expected_revision,11);
  resolve({}); await timer; adapter.disconnect();
});
test('disconnect ignores stale write failure', async () => {
  let reject;
  const adapter = new ScheduleCreatorStateAdapter(() => {});
  adapter.connect({ connection: {subscribeMessage:()=>Promise.resolve(()=>{}),sendMessagePromise:(m)=>m.type.endsWith('get_state')?Promise.resolve({revision:3,runtime_summary:{revision:4}}):new Promise((_,fail)=>{reject=fail;})} });
  await tick();const pending=adapter.mutate('profile/create',{name:'A'});
  adapter.disconnect();reject({code:'revision_conflict'});
  assert.equal(await pending,false);assert.equal(adapter.writeError,null);
});
test('a render failure before sending releases busy and identifies the local phase',async()=>{
 const calls=[];let fail=false;
 const adapter=new ScheduleCreatorStateAdapter(()=>{if(fail){fail=false;throw new Error('Method not implemented.');}});
 adapter.connect({connection:{subscribeMessage:()=>Promise.resolve(()=>{}),sendMessagePromise:(msg)=>{calls.push(msg);return Promise.resolve({revision:1,runtime_summary:{revision:1}});}}});
 await tick();fail=true;
 assert.equal(await adapter.mutate('schedule/create',{name:'Test'}),false);
 assert.equal(adapter.busy,false);
 assert.equal(calls.filter((m)=>m.type.endsWith('/create')).length,0);
 assert.match(adapter.writeError.phase,/prima dell’invio/);
 assert.equal(adapter.writeError.acknowledged,false);
 assert.match(adapter.writeError.stack,/Method not implemented/);
 adapter.disconnect();
});
test('post-save rendering failure is distinguished from a rejected save',async()=>{
 const adapter=new ScheduleCreatorStateAdapter(()=>{});
 adapter.connect({connection:{subscribeMessage:()=>Promise.resolve(()=>{}),sendMessagePromise:()=>Promise.resolve({revision:1,runtime_summary:{revision:1}})}});
 await tick();adapter.refresh=async()=>{throw new Error('Method not implemented.');};
 await adapter.mutate('schedule/create',{name:'Test'});
 assert.equal(adapter.writeError.acknowledged,true);
 assert.match(messageFor(adapter.writeError),/ha confermato il salvataggio/);
 adapter.disconnect();
});
test('climate desired state becomes one apply_state action', () => {
  const elements = { start_pro:{checked:false},start_mode:{value:'cool'},start_temperature:{value:'23'},start_fan_mode:{value:'quiet'},start_swing_mode:{value:'off'} };
  const action = readAction({elements},'start','climate');
  assert.deepEqual(action, {domain:'climate',action:'apply_state',data:{state:'cool',temperature:23,fan_mode:'quiet',swing_mode:'off'}});
  assert.equal(describeAction(action), 'Freddo 23° ventola quiet');
  assert.deepEqual(readAction({elements:{start_mode:{value:'off'},start_temperature:{value:'23'}}},'start','climate'), {domain:'climate',action:'apply_state',data:{state:'off'}});
  assert.equal(readAction({elements:{end_mode:{value:'none'}}},'end','climate'), null);
});
test('climate preset only becomes set_preset_mode without mode or temperature', () => {
  const action = readAction({elements:{start_mode:{value:'preset_only'},start_preset_mode:{value:'away'},start_temperature:{value:'23'},start_fan_mode:{value:'low'}}},'start','climate');
  assert.deepEqual(action, {domain:'climate',action:'set_preset_mode',data:{preset_mode:'away'}});
  assert.equal(describeAction(action), 'Preset Away');
  assert.throws(() => readAction({elements:{start_mode:{value:'preset_only'}}},'start','climate'), /preset/);
});
test('climate preset left on "keep" is not sent', () => {
  assert.deepEqual(readAction({elements:{start_mode:{value:'heat'},start_temperature:{value:'15'},start_preset_mode:{value:'_keep'}}},'start','climate'), {domain:'climate',action:'apply_state',data:{state:'heat',temperature:15}});
});
test('number actions set one value', () => {
  assert.deepEqual(readAction({elements:{start_mode:{value:'set'},start_value:{value:'21.5'}}},'start','input_number'), {domain:'input_number',action:'set_value',data:{value:21.5}});
  assert.throws(() => readAction({elements:{start_mode:{value:'set'},start_value:{value:''}}},'start','number'), /valore/);
  assert.equal(describeAction({domain:'number',action:'set_value',data:{value:21.5}}), 'Valore 21.5');
});
test('lock actions use lock and unlock', () => {
  assert.deepEqual(readAction({elements:{start_mode:{value:'lock'}}},'start','lock'), {domain:'lock',action:'lock',data:{}});
  assert.deepEqual(readAction({elements:{end_mode:{value:'unlock'}}},'end','lock'), {domain:'lock',action:'unlock',data:{}});
  assert.equal(describeAction({domain:'lock',action:'lock',data:{}}), 'Blocca');
});
test('cover position and light brightness use native services', () => {
  assert.deepEqual(readAction({elements:{start_mode:{value:'position'},start_position:{value:'35'}}},'start','cover'), {domain:'cover',action:'set_cover_position',data:{position:35}});
  assert.deepEqual(readAction({elements:{start_mode:{value:'close'}}},'start','cover'), {domain:'cover',action:'close_cover',data:{}});
  assert.deepEqual(readAction({elements:{start_mode:{value:'on'},start_brightness_pct:{value:'60'}}},'start','light'), {domain:'light',action:'turn_on',data:{brightness_pct:60}});
});
