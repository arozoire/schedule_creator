import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { JSDOM, VirtualConsole } from 'jsdom';
const bundle = readFileSync(new URL('../../custom_components/schedule_creator/frontend/schedule-creator-card.js',import.meta.url),'utf8');
const tick=()=>new Promise((r)=>setImmediate(r));
const services={cover:{open_cover:{},close_cover:{},set_cover_position:{}},switch:{turn_on:{},turn_off:{}},light:{turn_on:{},turn_off:{}},climate:{set_temperature:{},set_hvac_mode:{},set_fan_mode:{}},fan:{turn_on:{},turn_off:{},set_percentage:{},set_preset_mode:{}},select:{select_option:{}},automation:{trigger:{}},update:{install:{}}};
function setup() {
  const dom=new JSDOM('<body></body>',{url:'http://ha.local/lovelace/casa',runScripts:'dangerously',virtualConsole:new VirtualConsole()});
  dom.window.structuredClone=structuredClone;
  dom.window.confirm=()=>true;
  dom.window.eval(bundle);
  const states=Object.fromEntries([
    ['switch.a',{friendly_name:'Lampada test'}],['switch.outside',{friendly_name:'Fuori gruppo'}],['sensor.temperature',{unit_of_measurement:'°C',friendly_name:'Temperatura'}],['automation.test',{}],['update.test',{}],
    ['light.rgb',{supported_color_modes:['rgb','color_temp'],min_color_temp_kelvin:2000,max_color_temp_kelvin:6500}],
    ['climate.room',{hvac_modes:['heat','cool','off'],fan_modes:['low','high'],supported_features:9,min_temp:7,max_temp:30}],
    ['fan.room',{supported_features:9,preset_modes:['eco']}],
    ['cover.blind',{friendly_name:'Tenda',supported_features:15,current_position:20}],
    ['select.heat_pump_mode',{friendly_name:'Modo pompa',options:['start','stop','priority']}],
  ].map(([id,attributes])=>[id,{entity_id:id,attributes,state:'off'}]));
  const snapshot={revision:3,config:{profiles:[{id:'p',name:'Home',active:true}],groups:[{id:'g',profile_id:'p',name:'Room',entity_ids:['switch.a']}],schedules:[]},runtime_summary:{revision:6},quick_timers:[],operational:{}};
  const writes=[];
  const hass={user:{is_admin:true},states,services,config:{time_zone:'Europe/Rome'},connection:{subscribeMessage:()=>Promise.resolve(()=>{}),sendMessagePromise:(msg)=>{if(msg.type.endsWith('get_state'))return Promise.resolve(snapshot);writes.push(JSON.parse(JSON.stringify(msg)));return Promise.resolve({revision:4});}}};
  const card=dom.window.document.createElement('schedule-creator-card');card.setConfig({});card.hass=hass;dom.window.document.body.append(card);
  const root=card.shadowRoot;
  const click=(name)=>root.querySelector(`[data-command="${name}"]`).click();
  const pick=(name,value)=>{const node=root.querySelector(`[name="${name}"][value="${value}"]`);assert.ok(node,`missing ${name}=${value}`);node.checked=true;node.dispatchEvent(new dom.window.Event('change',{bubbles:true}));};
  const submit=()=>root.querySelector('form').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true}));
  const set=(name,value,event='change')=>{const node=root.querySelector(`[name="${name}"]`);assert.ok(node,`missing ${name}`);if(node.type==='checkbox')node.checked=value;else node.value=value;node.dispatchEvent(new dom.window.Event(event,{bubbles:true}));};
  return {dom,card,hass,snapshot,writes,root,click,set,pick,submit,close:()=>{card.remove();dom.window.close();}};
}
test('group lists controllable entities and search really hides nonmatches',async()=>{
 const t=setup();try {await tick();t.click('newGroup');
 assert.equal(t.root.querySelector('[name="entities"][value="sensor.temperature"]'),null);
 assert.equal(t.root.querySelector('[name="entities"][value="automation.test"]'),null);
 assert.equal(t.root.querySelector('[name="entities"][value="update.test"]'),null);
 assert.equal(t.root.querySelector('.sc-version').textContent,'v0.9.5');
 t.set('entity_search','lampada','input');
 const hidden=t.root.querySelector('[value="switch.outside"]').parentElement;
 assert.equal(hidden.hidden,true);
 assert.equal(hidden.style.getPropertyValue('display'),'none');
 assert.equal(hidden.style.getPropertyPriority('display'),'important');
 const search=t.root.querySelector('[name="entity_search"]');
 const enter=new t.dom.window.KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true});
 assert.equal(search.dispatchEvent(enter),false);
 assert.equal(enter.defaultPrevented,true);
 assert.ok(t.root.querySelector('[name="entity_search"]'));
 assert.equal(t.writes.length,0);
 t.card.render();
 assert.equal(t.root.querySelector('[value="switch.outside"]').parentElement.hidden,true);
 // Apply the shipped styles in the document to test the display override too.
 const style=t.dom.window.document.createElement('style');style.textContent=[...t.root.querySelectorAll('style')].map((n)=>n.textContent).join('');t.dom.window.document.head.append(style);
 const holder=t.dom.window.document.createElement('div');holder.className='sc-entities';holder.innerHTML=hidden.outerHTML;t.dom.window.document.body.append(holder);
 assert.equal(t.dom.window.getComputedStyle(holder.firstChild).display,'none');
 }finally{t.close();}
});
test('updating a group survives unsupported name getters on other form controls',async()=>{
 const t=setup();try {await tick();t.click('editGroup');
 const outside=t.root.querySelector('[name="entities"][value="switch.outside"]');
 outside.checked=true;outside.dispatchEvent(new t.dom.window.Event('input',{bubbles:true}));
 Object.defineProperty(t.dom.window.HTMLButtonElement.prototype,'name',{configurable:true,get(){throw new Error('Method not implemented.');}});
 t.root.querySelector('form').dispatchEvent(new t.dom.window.Event('submit',{bubbles:true,cancelable:true}));await tick();
 assert.equal(t.writes.length,1,t.root.querySelector('.sc-error-details textarea')?.value);
 assert.equal(t.writes[0].type,'schedule_creator/group/update');
 assert.deepEqual(t.writes[0].entity_ids,['switch.a','switch.outside']);
 assert.equal(t.root.querySelector('.sc-error'),null);
 }finally{t.close();}
});
test('schedule only offers group members and sends ON/OFF without temperature or JSON',async()=>{
 const t=setup();try {await tick();t.click('newSchedule');
 assert.deepEqual([...t.root.querySelectorAll('[name="entities"]')].map((n)=>n.value),['switch.a']);
 assert.equal(t.root.querySelector('[name="start_temperature"]'),null);
 t.set('name','Test','input');t.pick('end_mode','off');
 t.root.querySelector('form').dispatchEvent(new t.dom.window.Event('submit',{bubbles:true,cancelable:true}));await tick();
 assert.equal(t.writes.length,1,t.root.textContent);
 assert.deepEqual(t.writes[0].start_action,{domain:'switch',action:'turn_on',data:{}});
 assert.deepEqual(t.writes[0].end_action,{domain:'switch',action:'turn_off',data:{}});
 assert.equal(t.writes[0].profile_id,'p');assert.equal(t.writes[0].group_id,'g');
 }finally{t.close();}
});
test('schedule write error identifies command, gives recovery steps and keeps editor',async()=>{
 const t=setup();try {await tick();t.click('newSchedule');t.set('name','Test','input');
 const original=t.hass.connection.sendMessagePromise;
 t.hass.connection.sendMessagePromise=(msg)=>msg.type==='schedule_creator/schedule/create' ? Promise.reject({message:'method not implemented.'}) : original(msg);
 t.root.querySelector('form').dispatchEvent(new t.dom.window.Event('submit',{bubbles:true,cancelable:true}));await tick();
 const alert=t.root.querySelector('.sc-error').textContent;
 assert.match(alert,/Dettagli errore/);
 const details=t.root.querySelector('.sc-error-details textarea').value;
 assert.match(details,/schedule_creator\/schedule\/create/);
 assert.match(details,/Fase: invio comando WebSocket/);
 assert.doesNotMatch(alert,/riavvia/);
 assert.ok(t.root.querySelector('form[data-editor]'));
 assert.equal(t.root.querySelector('[name="name"]').value,'Test');
 }finally{t.close();}
});
test('local action failure exposes phase and stack, keeps draft and permits retry',async()=>{
 const t=setup();try {await tick();t.click('newSchedule');t.set('name','Presa test','input');
 const form=t.root.querySelector('form');const elements=form.elements;
 Object.defineProperty(form,'elements',{configurable:true,get(){return new Proxy(elements,{get(target,key){if(key==='start_mode')throw new Error('Method not implemented.');const value=target[key];return typeof value==='function'?value.bind(target):value;}});}});
 t.root.querySelector('form').dispatchEvent(new t.dom.window.Event('submit',{bubbles:true,cancelable:true}));await tick();
 assert.equal(t.writes.length,0);
 assert.equal(t.root.querySelector('[name="name"]').value,'Presa test');
 const details=t.root.querySelector('.sc-error-details textarea').value;
 assert.match(details,/Fase: lettura azione iniziale/);
 assert.match(details,/Traccia:\nError: Method not implemented/);
 assert.match(details,/Schedule Creator: 0.9.5/);
 assert.match(t.root.querySelector('.sc-error').textContent,/La bozza è conservata/);
 t.root.querySelector('form').dispatchEvent(new t.dom.window.Event('submit',{bubbles:true,cancelable:true}));await tick();
 assert.equal(t.writes.length,1);
 assert.equal(t.root.querySelector('.sc-error-details'),null);
 }finally{t.close();}
});
test('empty schedule name is explained before any write',async()=>{
 const t=setup();try {await tick();t.click('newSchedule');t.set('name','','input');
 t.root.querySelector('form').dispatchEvent(new t.dom.window.Event('submit',{bubbles:true,cancelable:true}));await tick();
 assert.equal(t.writes.length,0);
 assert.match(t.root.querySelector('.sc-error').textContent,/Inserisci un nome/);
 }finally{t.close();}
});
test('blurring the name before Save preserves the form and its submit button',async()=>{
 const t=setup();try {await tick();t.click('newSchedule');
 const form=t.root.querySelector('form');const submit=form.querySelector('[type="submit"]');
 t.set('name','Presa test','change');
 assert.equal(t.root.querySelector('form'),form);
 assert.equal(t.root.querySelector('[type="submit"]'),submit);
 assert.equal(t.card.draft.name,'Presa test');
 }finally{t.close();}
});
test('activity stays expanded as timer counts change',async()=>{
 const t=setup();try {await tick();
 const section=t.root.querySelector('.sc-operational');section.open=true;
 t.snapshot.quick_timers=[{id:'timer',entity_id:'switch.a',state:'active',expires_at:new Date(Date.now()+60000).toISOString()}];
 t.card.render();
 assert.equal(t.root.querySelector('.sc-operational').open,true);
 assert.match(t.root.querySelector('.sc-operational summary').textContent,/1 timer/);
 }finally{t.close();}
});
test('editors use one persistent dialog, preserve scroll and close on Escape',async()=>{
 const t=setup();try {await tick();
 const surface=t.root.querySelector('ha-card');const dialog=t.root.querySelector('dialog');
 for(const command of ['newProfile','newGroup','newSchedule']) {
   t.click(command);
   assert.equal(dialog.open,true);
   assert.ok(dialog.querySelector('form[data-editor]'));
   assert.equal(surface.querySelector('form'),null);
   t.set('name','Bozza','input');dialog.scrollTop=180;
   t.card.render();
   assert.equal(t.root.querySelector('dialog'),dialog);
   assert.equal(t.root.querySelector('ha-card'),surface);
   assert.equal(dialog.scrollTop,180);
   assert.equal(dialog.querySelector('[name="name"]').value,'Bozza');
   dialog.dispatchEvent(new t.dom.window.Event('cancel',{cancelable:true}));
   assert.equal(t.card.edit,null);
   assert.equal(dialog.open,false);
 }
 }finally{t.close();}
});
test('climate schedule sets a desired state at start and turns off at end',async()=>{
 const t=setup();try {await tick();
 t.snapshot.config.groups[0].entity_ids=['climate.room'];
 // The device is off: heat limits were learned, cool limits are not known yet.
 t.snapshot.climate_limits={'climate.room':{heat:{min:25,max:55}}};
 t.card.render();t.click('newSchedule');
 const temperature=t.root.querySelector('[name="start_temperature"]');
 assert.equal(temperature.min,'25');assert.equal(temperature.max,'55');
 t.pick('start_mode','cool');
 assert.equal(t.root.querySelector('[name="start_temperature"]').max,'60');
 assert.match(t.root.textContent,/non ancora noti/);
 t.hass.states['climate.room'].state='cool';t.card.render();
 assert.equal(t.root.querySelector('[name="start_temperature"]').min,'7');
 assert.equal(t.root.querySelector('[name="start_temperature"]').max,'30');
 t.set('start_temperature','24','input');
 t.root.querySelector('[data-command="stepValue"][data-id="start_temperature:1"]').click();
 assert.equal(t.root.querySelector('[name="start_temperature"]').value,'24.5');
 t.root.querySelector('[data-command="stepValue"][data-id="start_temperature:-1"]').click();
 assert.equal(t.root.querySelector('[name="start_temperature"]').value,'24');
 t.pick('start_fan_mode','low');t.pick('end_mode','off');
 assert.match(t.root.querySelector('[name="name"]').value,/Freddo 24°/);
 t.submit();await tick();
 assert.equal(t.writes.length,1,t.root.textContent);
 assert.deepEqual(t.writes[0].start_action,{domain:'climate',action:'apply_state',data:{state:'cool',temperature:24,fan_mode:'low'}});
 assert.deepEqual(t.writes[0].end_action,{domain:'climate',action:'apply_state',data:{state:'off'}});
 }finally{t.close();}
});
test('climate preset only sets the preset and leaves mode and temperature (#100)',async()=>{
 const t=setup();try {await tick();
 t.hass.states['climate.room'].attributes.preset_modes=['home','away','sleep'];
 t.snapshot.config.groups[0].entity_ids=['climate.room'];
 t.card.render();t.click('newSchedule');
 assert.ok(t.root.querySelector('[name="end_mode"][value="preset_only"]'));
 t.pick('start_mode','preset_only');
 assert.equal(t.root.querySelector('[name="start_temperature"]'),null);
 assert.equal(t.root.querySelector('[name="start_fan_mode"]'),null);
 t.pick('start_preset_mode','away');
 t.pick('end_mode','none');
 t.set('name','Preset');
 t.submit();await tick();
 assert.equal(t.writes.length,1,t.root.textContent);
 assert.deepEqual(t.writes[0].start_action,{domain:'climate',action:'set_preset_mode',data:{preset_mode:'away'}});
 }finally{t.close();}
});
test('climate preset is sent only when chosen: "none" would undo the temperature',async()=>{
 const t=setup();try {await tick();
 t.hass.states['climate.room'].attributes.preset_modes=['none','away','comfort'];
 t.hass.states['climate.room'].attributes.preset_mode='none';
 t.hass.states['climate.room'].state='heat';
 t.snapshot.config.groups[0].entity_ids=['climate.room'];
 t.card.render();t.click('newSchedule');
 assert.equal(t.root.querySelector('[name="start_preset_mode"]:checked').value,'_keep');
 t.pick('start_mode','heat');t.set('start_temperature','15','input');t.pick('end_mode','none');t.set('name','Night');
 t.submit();await tick();
 assert.equal(t.writes.length,1,t.root.textContent);
 assert.deepEqual(t.writes[0].start_action.data,{state:'heat',temperature:15});
 }finally{t.close();}
 const u=setup();try {await tick();
 u.hass.states['climate.room'].attributes.preset_modes=['none','away','comfort'];
 u.snapshot.config.groups[0].entity_ids=['climate.room'];
 u.card.render();u.click('newSchedule');
 u.pick('start_mode','heat');u.pick('start_preset_mode','comfort');u.pick('end_mode','none');u.set('name','Day');
 u.submit();await tick();
 assert.equal(u.writes[0].start_action.data.preset_mode,'comfort');
 }finally{u.close();}
});
test('a lock can be grouped and scheduled to lock and unlock (#109)',async()=>{
 const t=setup();try {await tick();
 t.hass.services.lock={lock:{},unlock:{},open:{}};
 t.hass.states['lock.front']={entity_id:'lock.front',state:'unlocked',attributes:{friendly_name:'Porta'}};
 t.card.render();t.click('newGroup');
 assert.ok(t.root.querySelector('[name="entities"][value="lock.front"]'));
 }finally{t.close();}
 const u=setup();try {await tick();
 u.hass.services.lock={lock:{},unlock:{},open:{}};
 u.hass.states['lock.front']={entity_id:'lock.front',state:'unlocked',attributes:{friendly_name:'Porta'}};
 u.snapshot.config.groups[0].entity_ids=['lock.front'];
 u.card.render();u.click('newSchedule');
 assert.equal(u.root.querySelector('[name="start_mode"]:checked').value,'lock');
 assert.deepEqual([...u.root.querySelectorAll('[name="start_mode"]')].map((n)=>n.value),['lock','unlock']);
 u.pick('end_mode','unlock');u.set('name','Notte');
 u.submit();await tick();
 assert.equal(u.writes.length,1,u.root.textContent);
 assert.deepEqual(u.writes[0].start_action,{domain:'lock',action:'lock',data:{}});
 assert.deepEqual(u.writes[0].end_action,{domain:'lock',action:'unlock',data:{}});
 }finally{u.close();}
});
test('a number entity is scheduled with a value between its limits (#117)',async()=>{
 const t=setup();try {await tick();
 t.hass.services.number={set_value:{}};
 t.hass.states['number.level']={entity_id:'number.level',state:'40',attributes:{friendly_name:'Livello',min:10,max:80,step:5,unit_of_measurement:'%'}};
 t.card.render();t.click('newGroup');
 assert.ok(t.root.querySelector('[name="entities"][value="number.level"]'));
 }finally{t.close();}
 const u=setup();try {await tick();
 u.hass.services.number={set_value:{}};
 u.hass.states['number.level']={entity_id:'number.level',state:'40',attributes:{friendly_name:'Livello',min:10,max:80,step:5,unit_of_measurement:'%'}};
 u.snapshot.config.groups[0].entity_ids=['number.level'];
 u.card.render();u.click('newSchedule');
 const range=u.root.querySelector('[name="start_value"]');
 assert.equal(range.min,'10');assert.equal(range.max,'80');assert.equal(range.step,'5');assert.equal(range.value,'40');
 u.set('start_value','65','input');u.pick('end_mode','restore');u.set('name','Livello');
 u.submit();await tick();
 assert.equal(u.writes.length,1,u.root.textContent);
 assert.deepEqual(u.writes[0].start_action,{domain:'number',action:'set_value',data:{value:65}});
 assert.deepEqual(u.writes[0].end_action,{domain:'number',action:'restore_previous',data:{}});
 }finally{u.close();}
});
test('existing climate preset only opens in the visual editor',async()=>{
 const t=setup();try {await tick();
 t.hass.states['climate.room'].attributes.preset_modes=['home','away','sleep'];
 t.snapshot.config.groups[0].entity_ids=['climate.room'];
 t.snapshot.config.schedules=[{id:'s',profile_id:'p',group_id:'g',name:'Clima',enabled:true,target_entity_ids:['climate.room'],time_slots:[{weekdays:[0],start:'08:00',end:'09:00'}],start_action:{id:'a',domain:'climate',action:'set_preset_mode',data:{preset_mode:'sleep'}},end_action:null,condition:null,override_policy:'cooperative',inclusion_dates:[],exclusion_dates:[],start_notification:null,end_notification:null}];
 t.card.render();t.click('editSchedule');
 assert.equal(t.root.querySelector('[name="start_mode"]:checked').value,'preset_only');
 assert.equal(t.root.querySelector('[name="start_preset_mode"]:checked').value,'sleep');
 assert.equal(t.root.querySelector('[name="start_pro"]').checked,false);
 }finally{t.close();}
});
test('existing climate set_temperature opens in the visual editor',async()=>{
 const t=setup();try {await tick();
 t.snapshot.config.groups[0].entity_ids=['climate.room'];
 t.snapshot.config.schedules=[{id:'s',profile_id:'p',group_id:'g',name:'Clima',enabled:true,target_entity_ids:['climate.room'],time_slots:[{weekdays:[0],start:'08:00',end:'09:00'}],start_action:{id:'a',domain:'climate',action:'set_temperature',data:{temperature:21,hvac_mode:'heat'}},end_action:{id:'b',domain:'climate',action:'set_hvac_mode',data:{hvac_mode:'off'}},condition:null,override_policy:'cooperative',inclusion_dates:[],exclusion_dates:[],start_notification:null,end_notification:null}];
 t.card.render();t.click('editSchedule');
 assert.equal(t.root.querySelector('[name="start_mode"]:checked').value,'heat');
 assert.equal(t.root.querySelector('[name="start_temperature"]').value,'21');
 assert.equal(t.root.querySelector('[name="end_mode"]:checked').value,'off');
 assert.equal(t.root.querySelector('[name="start_pro"]').checked,false);
 assert.equal(t.root.querySelector('[name="name"]').value,'Clima');
 }finally{t.close();}
});
test('cover schedule uses a percentage slider',async()=>{
 const t=setup();try {await tick();
 t.snapshot.config.groups[0].entity_ids=['cover.blind'];t.card.render();t.click('newSchedule');
 assert.equal(t.root.querySelector('[name="start_mode"]:checked').value,'position');
 assert.equal(t.root.querySelector('[name="start_position"]').value,'20');
 t.set('start_position','70','input');t.pick('end_mode','close');t.submit();await tick();
 assert.deepEqual(t.writes[0].start_action,{domain:'cover',action:'set_cover_position',data:{position:70}});
 assert.deepEqual(t.writes[0].end_action,{domain:'cover',action:'close_cover',data:{}});
 }finally{t.close();}
});
test('the week turns into rows and back, and a row bar opens its schedule',async()=>{
 const t=setup();try {await tick();
 const s={id:'m',profile_id:'p',group_id:'g',name:'Mattina',enabled:true,target_entity_ids:['switch.a'],time_slots:[{weekdays:[0,2],start:'06:00',end:'09:00'}],start_action:{domain:'switch',action:'turn_on',data:{}},end_action:null,condition:null,override_policy:'cooperative',inclusion_dates:[],exclusion_dates:[],start_notification:null,end_notification:null};
 t.card.adapter.state={...structuredClone(t.snapshot),config:{...structuredClone(t.snapshot.config),schedules:[s]}};t.card.render();
 assert.ok(t.root.querySelector('.sc-timeline'));
 t.root.querySelector('[data-command="setLayout"][data-id="rows"]').click();
 assert.equal(t.root.querySelector('.sc-timeline'),null);
 const rows=t.root.querySelectorAll('.wr-row');
 assert.equal(rows.length,7);
 assert.equal(rows[0].querySelectorAll('.wr-block').length,1);assert.equal(rows[1].querySelectorAll('.wr-block').length,0);
 rows[2].querySelector('.wr-block').click();
 assert.equal(t.root.querySelector('[name="name"]').value,'Mattina');
 }finally{t.close();}
});
test('a new schedule goes to the profile and group on screen, not the first stored',async()=>{
 const t=setup();try {await tick();
 // Stored order differs from display order (by "order"): Beta first, Alfa shown first.
 t.snapshot.config.profiles=[{id:'b',name:'Beta',active:false,order:1},{id:'a',name:'Alfa',active:true,order:0}];
 t.snapshot.config.groups=[{id:'gb',profile_id:'b',name:'Gruppo Beta',entity_ids:['switch.a'],order:0},{id:'ga',profile_id:'a',name:'Gruppo Alfa',entity_ids:['switch.a'],order:0}];
 t.card.render();
 assert.match(t.root.querySelector('.profile-chip.viewed').textContent,/Alfa/);
 t.click('newSchedule');t.submit();await tick();
 assert.equal(t.writes[0].profile_id,'a');assert.equal(t.writes[0].group_id,'ga');
 }finally{t.close();}
});
test('what card-mod puts in ha-card survives a re-render, and the theme card background is used',async()=>{
 const t=setup();try {await tick();
 const card=t.root.querySelector('ha-card');const mod=t.dom.window.document.createElement('card-mod');card.append(mod);
 t.card.render();
 assert.equal(mod.isConnected,true);assert.equal(t.root.querySelector('ha-card'),card);
 assert.ok(t.root.querySelector('.sc-root').children.length>0);
 assert.match(t.root.querySelector('style').textContent,/var\(--ha-card-background, var\(--card-background-color/);
 }finally{t.close();}
});
test('select entities schedule one of their options',async()=>{
 const t=setup();try {await tick();
 t.snapshot.config.groups[0].entity_ids=['select.heat_pump_mode'];t.card.render();t.click('newSchedule');
 assert.deepEqual([...t.root.querySelectorAll('[name="start_mode"]')].map((n)=>n.value),['start','stop','priority']);
 t.pick('start_mode','priority');t.pick('end_mode','stop');t.submit();await tick();
 assert.deepEqual(t.writes[0].start_action,{domain:'select',action:'select_option',data:{option:'priority'}});
 assert.deepEqual(t.writes[0].end_action,{domain:'select',action:'select_option',data:{option:'stop'}});
 }finally{t.close();}
});
test('name and notification texts are suggested until the user edits them',async()=>{
 const t=setup();try {await tick();t.click('newSchedule');
 const name=()=>t.root.querySelector('[name="name"]').value;
 assert.equal(name(),'Lampada test · Accendi · Tutti i giorni 08:00–09:00');
 t.set('slot_0_start','07:30','input');
 assert.equal(name(),'Lampada test · Accendi · Tutti i giorni 07:30–09:00');
 t.set('name','Mio nome','input');t.set('slot_0_start','06:00','input');
 assert.equal(name(),'Mio nome');
 t.click('suggestName');
 assert.equal(name(),'Lampada test · Accendi · Tutti i giorni 06:00–09:00');
 t.set('start_notification_enabled',true);
 assert.equal(t.root.querySelector('[name="start_notification_message"]').value,'Lampada test: Accendi alle 06:00');
 assert.equal(t.root.querySelector('[name="start_notification_title"]').value,name());
 t.submit();await tick();
 assert.equal(t.writes[0].start_notification.message,'Lampada test: Accendi alle 06:00');
 }finally{t.close();}
});
test('version mismatch explains reload or restart',async()=>{
 const t=setup();try {await tick();
 assert.match(t.root.querySelector('.sc-warning').textContent,/Riavvia Home Assistant/);
 t.card.adapter.state={...structuredClone(t.snapshot),integration_version:'0.9.5'};t.card.render();
 assert.equal(t.root.querySelector('.sc-warning'),null);
 t.card.adapter.state.integration_version='9.9.0';t.card.render();
 assert.match(t.root.querySelector('.sc-warning').textContent,/Ricarica la pagina/);
 }finally{t.close();}
});
test('RESET requires typing RESET and sends the confirmed revision',async()=>{
 const t=setup();try {await tick();t.click('newReset');
 assert.match(t.root.querySelector('dialog').textContent,/1 profili, 1 gruppi, 0 schedule/);
 t.set('confirm','reset','input');t.submit();await tick();
 assert.equal(t.writes.length,0);assert.match(t.root.querySelector('.sc-error').textContent,/RESET in maiuscolo/);
 t.set('confirm','RESET','input');t.submit();await tick();
 assert.deepEqual(t.writes[0],{type:'schedule_creator/reset',expected_revision:3,confirm:'RESET'});
 assert.match(t.root.querySelector('.sc-notice').textContent,/RESET completato/);
 }finally{t.close();}
});
test('restore previews the backup file and imports it',async()=>{
 const t=setup();try {await tick();t.click('newRestore');
 t.submit();await tick();assert.equal(t.writes.length,0);
 const backup={format:'schedule_creator.backup',format_version:1,integration_version:'0.3.5',exported_at:'2026-09-24T10:00:00Z',config:{schema_version:1,profiles:[{id:'p2'}],groups:[{id:'g2',entity_ids:['switch.missing']}],schedules:[]}};
 await t.card.readBackupFile({files:[{text:async()=>JSON.stringify(backup)}]});
 const text=t.root.querySelector('dialog').textContent;
 assert.match(text,/1 profili · 1 gruppi · 0 schedule/);assert.match(text,/switch\.missing/);
 t.submit();await tick();
 assert.equal(t.writes[0].type,'schedule_creator/backup/import');assert.deepEqual(t.writes[0].backup,backup);
 }finally{t.close();}
});
test('profile overview explains which profiles share entities',async()=>{
 const t=setup();try {await tick();
 const state=structuredClone(t.snapshot);
 state.config.profiles.push({id:'p2',name:'Vacanza',active:false,profile_type:'exclusive',order:0});
 state.config.profiles[0].order=1;state.config.profiles[0].profile_type='shared';
 state.config.groups.push({id:'g2',profile_id:'p2',name:'Tutto',entity_ids:['switch.a']});
 const base={enabled:true,target_entity_ids:['switch.a'],time_slots:[{weekdays:[0],start:'08:00',end:'09:00'}],start_action:{domain:'switch',action:'turn_on',data:{}},end_action:null};
 state.config.schedules=[{...base,id:'s1',profile_id:'p',group_id:'g',name:'A'},{...base,id:'s2',profile_id:'p2',group_id:'g2',name:'B'}];
 t.card.adapter.state=state;t.card.render();
 assert.deepEqual([...t.root.querySelectorAll('.profile-chip')].map((n)=>n.textContent),['Vacanza','Home']);
 const overview=t.root.querySelector('.sc-overview').textContent;
 assert.match(overview,/Lampada test · (Home, Vacanza|Vacanza, Home)/);
 assert.match(overview,/Possono essere attivi insieme/);
 }finally{t.close();}
});
test('conditions start from the entity and offer fitting comparisons',async()=>{
 const t=setup();try {await tick();t.click('newSchedule');t.set('name','Condizionato','input');t.click('addSlot');
 t.click('addCondition');
 assert.equal(t.root.querySelector('[name="condition_value"]'),null);
 t.set('condition_entity_id','sensor.temperature','input');
 assert.deepEqual([...t.root.querySelectorAll('[name="condition_operator"]')].map((n)=>n.value),['numeric_greater','numeric_greater_or_equal','numeric_less','numeric_less_or_equal','numeric_range','available']);
 assert.equal(t.root.querySelector('[name="condition_hysteresis"]').value,'0.5');
 t.set('condition_value','20','input');t.pick('condition_minimum_duration_seconds','300');
 t.click('addCondition');
 assert.ok(t.root.querySelector('[name="condition.0_value"]'));
 t.set('condition.1_entity_id','switch.a','input');
 assert.deepEqual([...t.root.querySelectorAll('[name="condition.1_value"]')].map((n)=>n.value),['on','off']);
 t.pick('condition.1_value','off');t.pick('condition_operator','or');
 t.set('start_notification_enabled',true);t.set('start_notification_message','Avvio','input');
 t.submit();await tick();
 assert.equal(t.writes.length,1,t.root.querySelector('.sc-error')?.textContent);
 const c=t.writes[0].condition;
 assert.equal(c.operator,'or');
 assert.deepEqual(c.children[0],{operator:'numeric_greater',entity_id:'sensor.temperature',value:20,lower:null,upper:null,children:[],minimum_duration_seconds:300,hysteresis:0.5});
 assert.deepEqual(c.children[1],{operator:'state_equals',entity_id:'switch.a',value:'off',lower:null,upper:null,children:[],minimum_duration_seconds:null,hysteresis:null});
 assert.equal(t.writes[0].time_slots.length,2);assert.equal(t.writes[0].start_notification.message,'Avvio');
 assert.deepEqual(t.writes[0].time_slots[1],{weekdays:[0,1,2,3,4,5,6],start:'09:00',end:'10:00'});
 }finally{t.close();}
});
test('removing one of two conditions collapses the group',async()=>{
 const t=setup();try {await tick();t.click('newSchedule');t.click('addCondition');t.set('condition_entity_id','switch.a','input');t.click('addCondition');
 t.root.querySelector('[data-command="removeCondition"][data-id="condition.1"]').click();
 assert.ok(t.root.querySelector('[name="condition_entity_id"]'));assert.equal(t.card.conditionDraft.entity_id,'switch.a');
 }finally{t.close();}
});
test('day shortcuts, snap and time bar with other schedules as magnets',async()=>{
 const t=setup();try {await tick();
 const other={id:'o',profile_id:'p',group_id:'g',name:'Mattina',enabled:true,target_entity_ids:['switch.a'],time_slots:[{weekdays:[0,1,2,3,4],start:'06:00',end:'07:30'}],start_action:{domain:'switch',action:'turn_on',data:{}},end_action:null,condition:null};
 t.card.adapter.state={...structuredClone(t.snapshot),config:{...structuredClone(t.snapshot.config),schedules:[other]}};t.card.render();
 t.click('newSchedule');
 t.root.querySelector('[data-command="slotDays"][data-id="0:weekend"]').click();
 assert.deepEqual([...t.root.querySelectorAll('[name="slot_0_days"]:checked')].map((n)=>n.value),['5','6']);
 assert.equal(t.root.querySelectorAll('.sc-tb-bg').length,0);
 t.root.querySelector('[data-command="slotDays"][data-id="0:workdays"]').click();
 const bar=t.root.querySelector('.sc-timebar');
 assert.equal(t.root.querySelectorAll('.sc-tb-bg').length,1);
 assert.equal(bar.dataset.magnets,'360,450');
 t.root.querySelector('[data-command="setSnap"][data-id="30"]').click();
 assert.equal(t.root.querySelector('.sc-timebar').dataset.snap,'30');
 t.set('slot_0_start','07:00','input');
 assert.equal(t.root.querySelector('.sc-tb-label').textContent,'07:00–09:00');
 // Ending at midnight keeps a normal bar whose start handle still moves.
 t.set('slot_0_end','00:00','input');
 assert.equal(t.root.querySelector('.sc-tb-label').textContent,'07:00–24:00');
 const pointer=(type,x)=>{const e=new t.dom.window.MouseEvent(type,{bubbles:true,composed:true,clientX:x,button:0});return e;};
 t.root.querySelector('.sc-timebar').getBoundingClientRect=()=>({width:1440});
 const handle=t.root.querySelector('.sc-tb-edit[data-slot-bar="0"] [data-handle="start"]');
 handle.dispatchEvent(pointer('pointerdown',0));
 t.root.querySelector('.sc-tb-edit[data-slot-bar="0"]').dispatchEvent(pointer('pointermove',0));
 assert.equal(t.root.querySelector('[name="slot_0_start"]').value,'07:00');
 assert.equal(t.root.querySelector('[name="slot_0_end"]').value,'00:00');
 }finally{t.close();}
});
test('magnet snap prefers nearby schedule edges over the grid',async()=>{
 const {magnetSnap}=await import('../src/schedule-editor.js');
 assert.equal(magnetSnap(452,[450],20,15),450);
 assert.equal(magnetSnap(500,[450],20,15),495);
});
test('group icon and colour are chosen from lists',async()=>{
 const t=setup();try {await tick();t.click('newGroup');t.set('name','Camera','input');
 t.pick('icon','mdi:bed');t.pick('color','#43a047');
 t.root.querySelector('[name="entities"][value="switch.a"]').checked=true;
 t.submit();await tick();
 assert.equal(t.writes[0].icon,'mdi:bed');assert.equal(t.writes[0].color,'#43a047');
 t.click('newGroup');t.set('name','Altro','input');
 const custom=t.root.querySelector('[data-color-custom]');custom.value='#123456';custom.dispatchEvent(new t.dom.window.Event('input',{bubbles:true}));
 t.submit();await tick();
 assert.equal(t.writes[1].color,'#123456');assert.equal(t.writes[1].icon,null);
 }finally{t.close();}
});
test('status notification and tap target are configured from the schedule editor',async()=>{
 const t=setup();try {await tick();t.click('newSchedule');
 t.set('status_notification',true);
 t.submit();await tick();
 assert.equal(t.writes[0].status_notification,true);
 t.click('newSchedule');
 const link=t.root.querySelector('[data-command="setNotificationUrl"]');
 assert.equal(link.dataset.id,'/lovelace/casa');link.click();await tick();
 assert.deepEqual(t.writes[1],{type:'schedule_creator/settings/update',expected_revision:3,notification_url:'/lovelace/casa'});
 }finally{t.close();}
});
test('renaming preserves opaque action data, draft revision and open options',async()=>{
 const t=setup();try {await tick();
 t.snapshot.config.groups[0].entity_ids=['light.rgb'];
 t.snapshot.config.schedules=[{id:'s',profile_id:'p',group_id:'g',name:'Light',enabled:true,target_entity_ids:['light.rgb'],time_slots:[{weekdays:[2],start:'12:00',end:'12:10'}],start_action:{id:'a',domain:'light',action:'turn_on',data:{brightness:137,transition:3}},end_action:null,condition:null,override_policy:'cooperative',inclusion_dates:[],exclusion_dates:[],start_notification:null,end_notification:null}];
 t.card.render();t.click('editSchedule');
 const options=t.root.querySelector('details[data-section="row-conditions"]');options.open=true;
 t.set('name','Renamed','input');t.snapshot.revision=9;t.card.render();
 assert.equal(t.root.querySelector('details[data-section="row-conditions"]').open,true);
 t.root.querySelector('form').dispatchEvent(new t.dom.window.Event('submit',{bubbles:true,cancelable:true}));await tick();
 assert.equal(t.writes[0].expected_revision,3);assert.equal(t.writes[0].name,'Renamed');
 assert.equal('start_action' in t.writes[0],false);
 }finally{t.close();}
});
test('agenda view: today column, now line, running tile and summaries',async()=>{
 const t=setup();try {await tick();
 const {haNow,temperatureColor}=await import('../src/schedule-creator-card.js').catch(()=>({}));
 const now=new Date();const day=(now.getDay()+6)%7;
 const hh=(m)=>`${String(Math.floor(m/60)).padStart(2,'0')}:${String(m%60).padStart(2,'0')}`;
 const minutes=now.getHours()*60+now.getMinutes();
 const s={id:'c',profile_id:'p',group_id:'g',name:'AC',enabled:true,target_entity_ids:['climate.room'],time_slots:[{weekdays:[day],start:hh(Math.max(0,minutes-30)),end:hh(Math.min(1439,minutes+30))}],start_action:{domain:'climate',action:'apply_state',data:{state:'cool',temperature:23}},end_action:{domain:'climate',action:'apply_state',data:{state:'off'}},condition:{operator:'state_equals',entity_id:'switch.a',value:'off',children:[]}};
 const st=structuredClone(t.snapshot);st.config.groups[0].entity_ids=['climate.room'];st.config.schedules=[s];
 st.operational={occurrences:[{id:'o',schedule_id:'c',state:'active',condition_branch:'true',end_utc:new Date(Date.now()+1800000).toISOString()}],leases:[]};
 t.hass.config.time_zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
 t.card.adapter.state=st;t.card.render();
 assert.match(t.root.querySelector('.sc-now-tile.is-running').textContent,/Freddo 23°/);
 assert.ok(t.root.querySelector('.sc-day-track.is-today .sc-now-line'));
 assert.ok(t.root.querySelector('.sc-day-track.is-today .sc-time-block.is-running'));
 assert.match(t.root.querySelector('.sc-sub').textContent,/1 fascia in corso/);
 st.operational.occurrences[0].condition_branch='false';t.card.render();
 assert.match(t.root.querySelector('.sc-now-tile.is-paused').textContent,/condizione non è soddisfatta/);
 t.click('editSchedule');
 assert.match(t.root.querySelector('[data-section="row-end"] summary').textContent,/Spento/);
 assert.match(t.root.querySelector('[data-section="row-conditions"] summary').textContent,/Lampada test/);
 assert.equal(t.root.querySelector('.sc-save').textContent,'Salva schedule');
 }finally{t.close();}
});
test('condition release delay is offered and saved',async()=>{
 const t=setup();try {await tick();t.click('newSchedule');t.click('addCondition');
 t.set('condition_entity_id','sensor.temperature','input');t.set('condition_value','500','input');
 t.pick('condition_minimum_duration_seconds','600');t.pick('condition_release_delay_seconds','900');
 t.submit();await tick();
 assert.equal(t.writes[0].condition.release_delay_seconds,900);
 assert.equal(t.writes[0].condition.minimum_duration_seconds,600);
 }finally{t.close();}
});
test('clicking free calendar space or the empty state starts a new schedule',async()=>{
 const t=setup();try {await tick();
 t.root.querySelector('button.sc-empty').click();
 assert.equal(t.card.edit[0],'schedule');t.card.closeEditor();
 const st=structuredClone(t.snapshot);st.config.schedules=[{id:'s',profile_id:'p',group_id:'g',name:'S',enabled:true,target_entity_ids:['switch.a'],time_slots:[{weekdays:[0],start:'06:00',end:'07:00'}],start_action:{domain:'switch',action:'turn_on',data:{}},end_action:null,condition:null}];
 t.card.adapter.state=st;t.card.render();
 const track=t.root.querySelector('.sc-day-track[data-day="2"]');
 track.getBoundingClientRect=()=>({top:0,height:480,left:0,width:60});
 track.dispatchEvent(new t.dom.window.MouseEvent('click',{bubbles:true,clientY:290}));
 assert.equal(t.card.edit[0],'schedule');
 assert.deepEqual(JSON.parse(JSON.stringify(t.card.slotDraft)),[{weekdays:[2],start:'14:30',end:'15:30'}]);
 assert.equal(t.root.querySelector('[name="slot_0_start"]').value,'14:30');
 }finally{t.close();}
});
test('duplicate profile names the copy and asks the server to copy it',async()=>{
 const t=setup();try {await tick();
 t.card.adapter.state={...structuredClone(t.snapshot),config:{...structuredClone(t.snapshot.config),profiles:[{id:'p',name:'Home',active:true},{id:'q',name:'Home (copia)',active:false}]}};t.card.render();
 t.click('duplicateProfile');await tick();
 assert.deepEqual(t.writes[0],{type:'schedule_creator/profile/duplicate',expected_revision:3,profile_id:'p',name:'Home (copia 2)'});
 }finally{t.close();}
});
test('profile editor saves an activation condition',async()=>{
 const t=setup();try {await tick();t.click('editProfile');
 assert.match(t.root.querySelector('.sc-activation').textContent,/si attiva solo a mano/);
 t.click('addCondition');t.set('condition_entity_id','switch.a','input');t.pick('condition_value','on');
 t.submit();await tick();
 assert.equal(t.writes[0].type,'schedule_creator/profile/update');
 assert.deepEqual(t.writes[0].activation,{operator:'state_equals',entity_id:'switch.a',value:'on',lower:null,upper:null,children:[],minimum_duration_seconds:null,hysteresis:null});
 assert.equal(t.writes[0].release_to,null);// only profile: nothing else to propose
 }finally{t.close();}
});
test('profile editor offers what comes on after the condition',async()=>{
 const t=setup();try {await tick();
 t.card.adapter.state={...structuredClone(t.snapshot),config:{...structuredClone(t.snapshot.config),profiles:[{id:'p',name:'Home',active:true},{id:'q',name:'Zona',active:false}]}};t.card.render();
 t.click('editProfile');
 assert.deepEqual([...t.root.querySelectorAll('[name="release_to"] option')].map((o)=>o.value),['q','']);
 assert.equal(t.root.querySelector('[name="release_to"]').value,'q');
 t.click('addCondition');t.set('condition_entity_id','switch.a','input');
 t.set('release_to','');t.submit();await tick();
 assert.equal(t.writes[0].release_to,null);
 }finally{t.close();}
});
function withDay(t,{show=true,active=false}={}) {
 const slot=(start,end)=>({weekdays:[0,1,2,3,4,5,6],start,end});
 const schedule=(id,profile_id,group_id,name,slots)=>({id,profile_id,group_id,name,enabled:true,target_entity_ids:['switch.a'],time_slots:slots,start_action:{domain:'switch',action:'turn_on',data:{}},end_action:null,condition:null});
 t.card.adapter.state={...structuredClone(t.snapshot),config:{profiles:[{id:'p',name:'Home',order:0,active:!active,profile_type:'exclusive'},{id:'s',name:'<Shabbos>',order:1,active,profile_type:'exclusive',activation:{operator:'state_equals',entity_id:'switch.a',value:'on',lower:null,upper:null,children:[],minimum_duration_seconds:null,hysteresis:null},release_to:'p',...(show?{show_as_day:true}:{})}],groups:[{id:'g',profile_id:'p',name:'Room',entity_ids:['switch.a']},{id:'gs',profile_id:'s',name:'Room',entity_ids:['switch.a']}],schedules:[schedule('h','p','g','Normale',[slot('08:00','09:00')]),schedule('x','s','gs','Festa',[slot('22:00','06:00')])]}};
 t.card.render();
}
const heads=(t)=>[...t.root.querySelectorAll('.sc-timeline-head strong')].map((n)=>n.textContent.replace(/ · .*/,''));
test('an automatic profile stays a plain profile until shown as a day',async()=>{
 const t=setup();try {await tick();withDay(t,{show:false});
 assert.equal(heads(t).length,7);assert.equal(t.root.querySelector('.is-extra'),null);
 t.root.querySelector('[data-profile="s"]').click();assert.equal(heads(t).length,7);
 t.click('newSchedule');assert.equal(t.root.querySelector('.sc-only-days'),null);
 }finally{t.close();}
});
test('a profile shown as a day is one column after Sunday, and alone in its own view',async()=>{
 const t=setup();try {await tick();withDay(t);
 assert.deepEqual(heads(t),['Lun','Mar','Mer','Gio','Ven','Sab','Dom','<Shabbos>']);
 const extra=t.root.querySelector('.sc-day-track.is-extra');
 assert.equal(extra.dataset.day,undefined);assert.ok(!extra.classList.contains('is-today'));
 assert.deepEqual([...extra.querySelectorAll('small')].map((n)=>n.textContent),['00:00–06:00','22:00–24:00']);
 withDay(t,{active:true});assert.ok(t.root.querySelector('.sc-day-track.is-extra').classList.contains('is-today'));
 t.click('setLayout');t.root.querySelector('[data-command="setLayout"][data-id="rows"]').click();
 assert.equal(t.root.querySelectorAll('.wr-row').length,8);assert.match(t.root.querySelector('.wr-row.is-extra .wr-day').textContent,/^<Shabbos>/);
 t.root.querySelector('[data-profile="s"]').click();
 assert.equal(t.root.querySelectorAll('.wr-row').length,1);
 t.root.querySelector('[data-command="setLayout"][data-id="columns"]').click();
 assert.deepEqual(heads(t),['<Shabbos>']);assert.equal(t.root.querySelector('.sc-day-track').dataset.day,'all');
 t.root.querySelector('.sc-day-track').dispatchEvent(new t.dom.window.MouseEvent('click',{bubbles:true,clientY:0}));
 assert.match(t.root.querySelector('[data-slot]').textContent,/Vale ogni volta che il profilo «<Shabbos>» è attivo/);
 assert.equal(t.root.querySelectorAll('[name="slot_0_days"]:checked').length,7);
 }finally{t.close();}
});
test('the extra-day choice appears with a condition and is saved',async()=>{
 const t=setup();try {await tick();t.click('editProfile');
 assert.equal(t.root.querySelector('[name="show_as_day"]'),null);
 t.click('addCondition');t.set('condition_entity_id','switch.a','input');t.set('show_as_day',true);
 assert.equal(t.root.querySelector('[name="show_as_day"]').checked,true);
 t.submit();await tick();assert.equal(t.writes[0].show_as_day,true);
 }finally{t.close();}
});
test('a paused automatic profile says so and can be resumed',async()=>{
 const t=setup();try {await tick();withDay(t);
 const profiles=t.card.adapter.state.config.profiles;profiles[1].activation_paused=true;t.card.selectedProfile='s';t.card.render();
 const banner=[...t.root.querySelectorAll('.sc-warning')].find((n)=>/in pausa/.test(n.textContent));
 banner.querySelector('button').click();await tick();
 assert.equal(t.writes[0].type,'schedule_creator/profile/update');assert.equal(t.writes[0].profile_id,'s');assert.equal(t.writes[0].activation_paused,false);
 }finally{t.close();}
});
test('a slot of the whole day can be saved, another empty one cannot',async()=>{
 const t=setup();try {await tick();t.click('newSchedule');t.set('name','Tutto il giorno','input');
 t.set('slot_0_start','08:00');t.set('slot_0_end','08:00');t.submit();await tick();
 assert.equal(t.writes.length,0);assert.match(t.root.querySelector('dialog .sc-error').textContent,/orari diversi/);
 t.set('slot_0_start','00:00');t.set('slot_0_end','00:00');t.submit();await tick();
 assert.equal(t.writes.length,1,t.root.querySelector('.sc-error')?.textContent);
 assert.deepEqual(t.writes[0].time_slots,[{weekdays:[0,1,2,3,4,5,6],start:'00:00',end:'00:00'}]);
 }finally{t.close();}
});
test('a thermostat preset next to the temperature has an ⓘ that explains which wins',async()=>{
 const t=setup();try {await tick();
 t.hass.states['climate.room'].attributes.preset_modes=['eco','boost'];
 t.snapshot.config.groups[0].entity_ids=['climate.room'];
 t.card.render();t.click('newSchedule');t.pick('start_mode','heat');
 const field=t.root.querySelector('[name="start_preset_mode"]')?.closest('.sc-field');
 assert.ok(field,'preset field');
 const info=field.querySelector('.sc-info');
 assert.ok(info);assert.equal(info.open,false);
 assert.match(info.querySelector('p').textContent,/vale quella del preset/);
 t.pick('start_mode','preset_only');
 assert.equal(t.root.querySelector('[name="start_preset_mode"]').closest('.sc-field').querySelector('.sc-info'),null);
 }finally{t.close();}
});
// Reopen a saved action, do something in the editor, save: what is written.
async function reopened(entity,action,change,attributes={}) {
 const t=setup();try {await tick();Object.assign(t.hass.states[entity].attributes,attributes);
 const config=structuredClone(t.snapshot.config);config.groups[0].entity_ids=[entity];
 config.schedules=[{id:'x',profile_id:'p',group_id:'g',name:'P',enabled:true,target_entity_ids:[entity],time_slots:[{weekdays:[0],start:'08:00',end:'09:00'}],start_action:{domain:entity.split('.')[0],...action},end_action:null,condition:null,inclusion_dates:[],exclusion_dates:[]}];
 t.card.adapter.state={...structuredClone(t.snapshot),config};t.card.render();
 t.root.querySelector('[data-command="editSchedule"][data-id="x"]').click();
 const pro=t.root.querySelector('[name="start_pro"]').checked;change(t);
 const proNow=t.root.querySelector('[name="start_pro"]').checked;t.submit();await tick();
 const saved=t.writes[0]?.start_action;
 return {pro,proNow,saved:saved&&[saved.action,saved.data]};
 }finally{t.close();}
}
const CLIMATE={fan_mode:'low',temperature:22,swing_modes:['off','on'],swing_mode:'off'};
const warmer=(t)=>t.set('start_temperature','16','input');
test('editing a saved climate action adds neither fan nor swing',async()=>{
 const r=await reopened('climate.room',{action:'apply_state',data:{state:'heat',temperature:15}},warmer,CLIMATE);
 assert.deepEqual(r,{pro:false,proNow:false,saved:['apply_state',{state:'heat',temperature:16}]});
 const chosen=await reopened('climate.room',{action:'apply_state',data:{state:'heat',temperature:15,fan_mode:'high'}},warmer,CLIMATE);
 assert.deepEqual(chosen.saved,['apply_state',{state:'heat',temperature:16,fan_mode:'high'}]);
});
test('an action the controls cannot write back stays Pro',async()=>{
 const json=(data,action='set_temperature')=>(t)=>t.set('start_json',JSON.stringify({domain:'climate',action,data}),'input');
 const only=await reopened('climate.room',{action:'set_temperature',data:{temperature:15}},json({temperature:16}),CLIMATE);
 assert.deepEqual(only,{pro:true,proNow:true,saved:['set_temperature',{temperature:16}]});
 for(const data of [{state:'dry'},{state:'heat',fan_mode:'turbo'},{state:'off',temperature:15}]) assert.equal((await reopened('climate.room',{action:'apply_state',data},()=>{},CLIMATE)).pro,true,JSON.stringify(data));
 const away=await reopened('climate.room',{action:'apply_state',data:{state:'heat',temperature:15}},()=>{},{hvac_modes:undefined,fan_modes:undefined});
 assert.equal(away.pro,true,'unavailable device');
});
test('writing in the JSON box ticks it, so the change is saved',async()=>{
 const r=await reopened('climate.room',{action:'apply_state',data:{state:'heat',temperature:15}},(t)=>t.set('start_json','{"domain":"climate","action":"apply_state","data":{"state":"heat","temperature":19}}','input'),CLIMATE);
 assert.deepEqual(r,{pro:false,proNow:true,saved:['apply_state',{state:'heat',temperature:19}]});
 const t=setup();try {await tick();t.click('newSchedule');t.set('pro_config','{}','input');assert.equal(t.root.querySelector('[name="pro_config_enabled"]').checked,true);}finally{t.close();}
});
test('a value missing from the saved action is added only when asked for',async()=>{
 const light=await reopened('light.rgb',{action:'turn_on',data:{}},(t)=>{assert.equal(t.root.querySelector('[name="start_brightness_pct"]'),null);t.set('start_color_mode','kelvin');});
 assert.deepEqual(light.saved,['turn_on',{color_temp_kelvin:3000}]);
 const dim=await reopened('light.rgb',{action:'turn_on',data:{}},(t)=>{t.set('start_with_brightness_pct',true);t.set('start_brightness_pct','40','input');});
 assert.deepEqual(dim.saved,['turn_on',{brightness_pct:40}]);
 const mode=await reopened('climate.room',{action:'apply_state',data:{state:'heat'}},(t)=>t.pick('start_fan_mode','high'),CLIMATE);
 assert.deepEqual(mode.saved,['apply_state',{state:'heat',fan_mode:'high'}]);
 const on=await reopened('climate.room',{action:'apply_state',data:{state:'off'}},(t)=>t.pick('start_mode','heat'),CLIMATE);
 assert.deepEqual(on.saved,['apply_state',{state:'heat',temperature:22}]);
 const fan=await reopened('fan.room',{action:'set_preset_mode',data:{preset_mode:'eco'}},(t)=>t.pick('start_preset_mode','eco'));
 assert.deepEqual(fan.saved,['turn_on',{preset_mode:'eco'}]);
});
