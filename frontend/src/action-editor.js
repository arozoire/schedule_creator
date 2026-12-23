// Desired-state action editor inspired by the weekly-schedule-card Quick Timer:
// mode buttons, sliders and option chips. HA executes; this only builds payloads.
import { uiEscape, check } from './forms.js';
import { t } from './i18n.js';

const escA = uiEscape;
export const APPLY_STATE = 'apply_state';
// End action that puts back the state captured when the slot started.
export const RESTORE_PREVIOUS = 'restore_previous';
const intersect = (states, key) => states.length ? (states[0].attributes?.[key] || []).filter((value) => states.every((s) => (s.attributes?.[key] || []).includes(value))) : [];
const every = (states, test) => states.length > 0 && states.every(test);
const features = (s) => s.attributes?.supported_features || 0;
// Choice that sends nothing for a preset, fan or swing mode. A preset applied
// after the temperature would replace it (generic_thermostat: "none" restores
// its saved one); fan and swing are only sent when chosen.
const KEEP_PRESET = '_keep';
const CLIMATE_CHOICES = ['fan_mode', 'preset_mode', 'swing_mode', 'swing_horizontal_mode'];
export const modeLabels = {off:'Spento',on:'Acceso',auto:'Auto',heat_cool:'Caldo/Freddo',cool:'Freddo',heat:'Caldo',dry:'Deumidifica',fan_only:'Ventola',open:'Apri',close:'Chiudi',stop:'Ferma',position:'Posizione',none:'Nessuna azione',restore:'Stato precedente',preset_only:'Solo preset',[KEEP_PRESET]:'Non cambiare',set:'Imposta',lock:'Blocca',unlock:'Sblocca',locked:'Bloccata',unlocked:'Sbloccata',jammed:'Inceppata'};
const modeIcons = {off:'power',on:'power',auto:'autorenew',heat_cool:'sun-snowflake',cool:'snowflake',heat:'fire',dry:'water-percent',fan_only:'fan',open:'arrow-up',close:'arrow-down',stop:'stop',position:'tune-vertical',none:'minus-circle-outline',restore:'history',preset_only:'tag-outline',set:'numeric',lock:'lock',unlock:'lock-open-variant'};
export const pretty = (value) => (modeLabels[value] ? t(modeLabels[value]) : null) || String(value).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
const round = (value, step) => Math.round(value / step) * step;
export const SELECT_DOMAINS = new Set(['select', 'input_select']);
// number / input_number: one value between the entity's own min and max.
export const NUMBER_DOMAINS = new Set(['number', 'input_number']);
// Covers and valves share open/close/stop/position commands and feature bits.
export const POSITION_ACTIONS = {
  cover: {open: 'open_cover', close: 'close_cover', stop: 'stop_cover', position: 'set_cover_position'},
  valve: {open: 'open_valve', close: 'close_valve', stop: 'stop_valve', position: 'set_valve_position'},
};

// Limits of each climate entity per HVAC mode, learned by the integration:
// a device may accept 25–55 °C when heating and 5–22 °C when cooling.
let learnedClimateLimits = {};
export function setClimateLimits(value) { learnedClimateLimits = value && typeof value === 'object' ? value : {}; }

// Temperature limits for the scheduled mode: the entity's own while it is in
// that mode, otherwise what was learned; unknown limits stay wide.
function climateLimits(caps, mode) {
  const per = caps.states.map((s) => s.state === mode ? {min: s.attributes?.min_temp, max: s.attributes?.max_temp, step: s.attributes?.target_temp_step} : learnedClimateLimits[s.entity_id]?.[mode]);
  if (!per.length || per.some((l) => !l || !Number.isFinite(Number(l.min)) || !Number.isFinite(Number(l.max)))) {
    const [min, max] = /F/.test(caps.unit) ? [40, 140] : [5, 60];
    return {min, max, step: caps.step, known: false};
  }
  return {min: Math.max(...per.map((l) => Number(l.min))), max: Math.min(...per.map((l) => Number(l.max))), step: Number(per[0].step) || caps.step, known: true};
}

function capabilities(hass, ids) {
  const domain = ids[0]?.split('.')[0];
  const states = ids.map((id) => hass.states?.[id]).filter(Boolean);
  const numberLimit = (key, fallback, pick) => pick(...states.map((s) => Number(s.attributes?.[key] ?? fallback)));
  const caps = {domain, states, attrs: states[0]?.attributes || {}};
  if (domain === 'climate') {
    caps.modes = intersect(states, 'hvac_modes');
    caps.temperature = every(states, (s) => features(s) & 1 || s.attributes?.temperature != null);
    caps.range = !caps.temperature && every(states, (s) => features(s) & 2);
    caps.min = numberLimit('min_temp', 7, Math.max); caps.max = numberLimit('max_temp', 35, Math.min);
    caps.step = Number(caps.attrs.target_temp_step) || 0.5;
    caps.fan_modes = intersect(states, 'fan_modes');
    caps.preset_modes = intersect(states, 'preset_modes');
    caps.swing_modes = intersect(states, 'swing_modes');
    caps.swing_horizontal_modes = intersect(states, 'swing_horizontal_modes');
    caps.unit = caps.attrs.temperature_unit || hass.config?.unit_system?.temperature || '°C';
  } else if (NUMBER_DOMAINS.has(domain)) {
    caps.modes = ['set'];
    caps.min = numberLimit('min', 0, Math.max); caps.max = numberLimit('max', 100, Math.min);
    caps.step = Number(caps.attrs.step) || 1;
    caps.unit = caps.attrs.unit_of_measurement || '';
  } else if (domain === 'lock') {
    // Lock and unlock only: "open" (unlatch) stays available as a Pro action.
    caps.modes = ['lock', 'unlock'];
  } else if (SELECT_DOMAINS.has(domain)) {
    // A select offers its own options; the slot picks one of them.
    caps.modes = intersect(states, 'options');
  } else if (POSITION_ACTIONS[domain]) {
    caps.modes = [['open', 1], ['close', 2], ['position', 4], ['stop', 8]].filter(([, bit]) => every(states, (s) => features(s) & bit)).map(([mode]) => mode);
    if (!caps.modes.length) caps.modes = ['open', 'close'];
  } else {
    caps.modes = ['on', 'off'];
    if (domain === 'light') {
      const modes = states.map((s) => s.attributes?.supported_color_modes || []);
      caps.dimmable = states.length > 0 && modes.every((m) => m.some((x) => !['onoff', 'unknown'].includes(x)));
      caps.rgb = states.length > 0 && modes.every((m) => m.some((x) => ['hs', 'xy', 'rgb', 'rgbw', 'rgbww'].includes(x)));
      caps.kelvin = states.length > 0 && modes.every((m) => m.includes('color_temp'));
      caps.minK = numberLimit('min_color_temp_kelvin', 2000, Math.max); caps.maxK = numberLimit('max_color_temp_kelvin', 6500, Math.min);
    }
    if (domain === 'fan') {
      caps.speed = every(states, (s) => features(s) & 1);
      caps.preset_modes = intersect(states, 'preset_modes');
    }
  }
  return caps;
}

// Translate a stored action into editable controls; null means "keep as Pro".
export function actionToUi(domain, action, caps) {
  if (!action) return {mode: 'none'};
  if (action.action === RESTORE_PREVIOUS) return {mode: 'restore'};
  const data = action.data || {};
  const keys = Object.keys(data);
  const only = (...allowed) => keys.every((key) => allowed.includes(key));
  if (action.domain !== domain) return null;
  if (domain === 'climate') {
    if (action.action === APPLY_STATE && only('state', 'temperature', 'target_temp_low', 'target_temp_high', 'fan_mode', 'preset_mode', 'swing_mode', 'swing_horizontal_mode')) return {...data, mode: data.state};
    if (action.action === 'set_hvac_mode' && only('hvac_mode')) return {mode: data.hvac_mode};
    // Only the preset (e.g. Home, Away, Sleep): mode and temperature stay as they are.
    if (action.action === 'set_preset_mode' && only('preset_mode') && caps.preset_modes.includes(data.preset_mode)) return {mode: 'preset_only', preset_mode: data.preset_mode};
    // Without a mode the device keeps its own: the controls always send one.
    if (action.action === 'set_temperature' && data.hvac_mode && only('temperature', 'target_temp_low', 'target_temp_high', 'hvac_mode')) {
      const {hvac_mode: mode, ...rest} = data;
      return {...rest, mode};
    }
    return null;
  }
  if (NUMBER_DOMAINS.has(domain)) return action.action === 'set_value' && only('value') && Number.isFinite(Number(data.value)) ? {mode: 'set', value: Number(data.value)} : null;
  if (domain === 'lock') return ['lock', 'unlock'].includes(action.action) && !keys.length ? {mode: action.action} : null;
  if (SELECT_DOMAINS.has(domain)) return action.action === 'select_option' && only('option') && caps.modes.includes(data.option) ? {mode: data.option} : null;
  if (POSITION_ACTIONS[domain]) {
    const mode = Object.keys(POSITION_ACTIONS[domain]).find((key) => POSITION_ACTIONS[domain][key] === action.action);
    return mode && only('position') ? {mode, position: data.position} : null;
  }
  if (action.action === 'turn_off' && !keys.length) return {mode: 'off'};
  if (domain === 'light' && action.action === 'turn_on' && only('brightness_pct', 'brightness', 'rgb_color', 'color_temp_kelvin')) {
    const brightness = data.brightness_pct ?? (data.brightness === undefined ? undefined : Math.round(data.brightness / 255 * 100));
    return {mode: 'on', brightness_pct: brightness, color_mode: data.rgb_color ? 'rgb' : data.color_temp_kelvin ? 'kelvin' : '', rgb_color: data.rgb_color, color_temp_kelvin: data.color_temp_kelvin};
  }
  if (domain === 'fan') {
    if (action.action === 'turn_on' && only('percentage', 'preset_mode')) return {mode: 'on', ...data};
    if (action.action === 'set_percentage' && only('percentage')) return {mode: 'on', percentage: data.percentage};
    if (action.action === 'set_preset_mode' && only('preset_mode')) return {mode: 'on', preset_mode: data.preset_mode};
    return null;
  }
  if (action.action === 'turn_on' && !keys.length) return {mode: 'on'};
  return null;
}

// Whether the controls can write this climate action back as it is: a mode or
// an option the device does not offer (or not now, when it is unavailable)
// would be replaced or dropped on the next save.
function climateFits(ui, caps) {
  if (['none', 'restore', 'preset_only'].includes(ui.mode)) return true;
  if (!caps.modes.includes(ui.mode)) return false;
  const given = (...keys) => keys.some((key) => ui[key] !== undefined);
  if (ui.mode === 'off') return !given('temperature', 'target_temp_low', 'target_temp_high', ...CLIMATE_CHOICES);
  if (given('temperature') && (!caps.temperature || ui.mode === 'fan_only')) return false;
  if (given('target_temp_low', 'target_temp_high') && (!caps.range || ui.mode === 'fan_only')) return false;
  return CLIMATE_CHOICES.every((key) => ui[key] === undefined || caps[`${key}s`].includes(ui[key]));
}

// Writing in a JSON box means using it: tick its checkbox.
export function useTypedJson(node) {
  const name = node.getAttribute?.('name') || '';
  const box = node.form?.elements[name === 'pro_config' ? 'pro_config_enabled' : name.endsWith('_json') ? name.replace(/_json$/, '_pro') : ''];
  if (!box || box.checked) return;
  box.checked = true;
  const fields = node.closest('.sc-action')?.querySelector('.sc-action-fields');
  if (fields) fields.hidden = true;
}

function defaults(caps, optional) {
  if (optional) return {mode: 'none'};
  const a = caps.attrs, current = caps.states[0]?.state;
  if (caps.domain === 'climate') {
    const mode = caps.modes.includes(current) && current !== 'off' ? current : caps.modes.find((m) => m !== 'off') || caps.modes[0];
    return {mode, temperature: a.temperature ?? round((caps.min + caps.max) / 2, caps.step), target_temp_low: a.target_temp_low ?? caps.min, target_temp_high: a.target_temp_high ?? caps.max, ...Object.fromEntries(CLIMATE_CHOICES.map((key) => [key, KEEP_PRESET]))};
  }
  if (NUMBER_DOMAINS.has(caps.domain)) {
    const value = Number(current);
    return {mode: 'set', value: Number.isFinite(value) ? Math.min(caps.max, Math.max(caps.min, value)) : caps.min};
  }
  if (caps.domain === 'lock') return {mode: 'lock'};
  if (SELECT_DOMAINS.has(caps.domain)) return {mode: caps.modes.includes(current) ? current : caps.modes[0]};
  if (POSITION_ACTIONS[caps.domain]) return {mode: caps.modes.includes('position') ? 'position' : caps.modes[0], position: a.current_position ?? 50};
  return {mode: 'on', brightness_pct: 100, percentage: a.percentage ?? 50};
}

// A small ⓘ that opens a short explanation next to a field label.
const infoTip = (text) => `<details class="sc-info"><summary aria-label="${escA(t('Informazioni'))}" title="${escA(t('Informazioni'))}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 10.5v6M12 7.2v.1" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg></summary><p>${escA(text)}</p></details>`;

function choices(name, label, values, selected, {primary = false, icons = false, info = ''} = {}) {
  if (!values.length) return '';
  return `<div class="sc-field"><span class="sc-field-label" id="${name}-label">${escA(label)}${info ? infoTip(info) : ''}</span><div class="sc-choices${primary ? ' sc-mode-buttons' : ''}" role="radiogroup" aria-labelledby="${name}-label">${values.map((v) => `<label class="sc-choice${String(v) === String(selected) ? ' is-selected' : ''}"><input type="radio" name="${name}" value="${escA(v)}" ${String(v) === String(selected) ? 'checked' : ''}>${icons ? `<ha-icon icon="mdi:${modeIcons[v] || 'tune'}" aria-hidden="true"></ha-icon>` : ''}<span>${escA(pretty(v))}</span></label>`).join('')}</div></div>`;
}

// What each end of a 0–100 slider means, with an icon: [icon, label] pairs.
export const RANGE_ENDS = {
  cover: [['window-shutter', 'Tutta chiusa'], ['window-shutter-open', 'Tutta aperta']],
  valve: [['valve-closed', 'Tutta chiusa'], ['valve-open', 'Tutta aperta']],
  brightness: [['lightbulb-outline', 'Minima'], ['lightbulb-on', 'Massima']],
  kelvin: [['weather-sunset', 'Luce calda'], ['snowflake', 'Luce fredda']],
  fan: [['fan-off', 'Spenta'], ['fan', 'Massima']],
};

export function rangeField(name, label, value, min, max, step = 1, unit = '', ends = null) {
  const v = Math.min(max, Math.max(min, Number(value ?? min)));
  const fill = max > min ? (v - min) / (max - min) * 100 : 0;
  return `<div class="sc-field sc-range"><div class="sc-range-head"><span class="sc-field-label" id="${name}-label">${escA(label)}</span><span class="sc-range-value"><input type="number" data-mirror="${name}" aria-labelledby="${name}-label" min="${min}" max="${max}" step="${step}" value="${v}">${escA(unit)}</span></div><input type="range" name="${name}" aria-labelledby="${name}-label" min="${min}" max="${max}" step="${step}" value="${v}" style="--sc-fill:${fill}%">${ends ? `<div class="sc-range-labels sc-range-ends">${ends.map(([icon, text], i) => `<span><ha-icon icon="mdi:${icon}" aria-hidden="true"></ha-icon>${i ? max : min}${escA(unit)} · ${escA(t(text))}</span>`).join('')}</div>` : `<div class="sc-range-labels" aria-hidden="true"><span>${min}</span><span>${max}</span></div>`}</div>`;
}

// Big value with − / + like the weekly-schedule-card editor (climate temperature).
export function stepperField(name, label, value, min, max, step, unit = '') {
  const v = Math.min(max, Math.max(min, Number(value ?? min)));
  return `<div class="sc-field sc-stepper"><span class="sc-field-label" id="${name}-label">${escA(label)}</span><div class="sc-stepper-row"><button type="button" class="sc-step" data-command="stepValue" data-id="${name}:-1" aria-label="${t('Diminuisci')}">−</button><span class="sc-stepper-value"><input type="number" name="${name}" aria-labelledby="${name}-label" min="${min}" max="${max}" step="${step}" value="${v}" inputmode="decimal"><span>${escA(unit)}</span></span><button type="button" class="sc-step" data-command="stepValue" data-id="${name}:1" aria-label="${t('Aumenta')}">+</button></div><div class="sc-range-labels" aria-hidden="true"><span>${min}</span><span>${max}</span></div></div>`;
}

// What a Quick Timer hands its device back to, as Home Assistant plans it now.
export function describeResume(timer) {
  const resume = timer.resume;
  if (resume?.action) return `${describeAction(resume.action)}${resume.schedule_name ? ` (${resume.schedule_name})` : ''}`;
  return timer.previous ? describeState(timer.previous, timer.entity_id.split('.')[0]) : t('lo stato precedente');
}
export function describeState(state, domain) {
  if (!state) return '';
  const a = state.attributes || {};
  const parts = [{open: t('Aperta'), closed: t('Chiusa'), opening: t('In apertura'), closing: t('In chiusura')}[state.state] || pretty(state.state)];
  if (!['off', 'unknown', 'unavailable'].includes(state.state)) {
    if (domain === 'climate' && a.temperature != null && state.state !== 'fan_only') parts.push(`${a.temperature}${a.temperature_unit || '°C'}`);
    if (domain === 'climate' && a.fan_mode) parts.push(pretty(a.fan_mode));
    if (domain === 'light' && a.brightness != null) parts.push(`${Math.round(a.brightness / 255 * 100)}%`);
    if (domain === 'fan' && a.percentage != null) parts.push(`${a.percentage}%`);
    if (POSITION_ACTIONS[domain] && a.current_position != null) parts.push(`${a.current_position}%`);
  }
  return parts.join(' · ');
}

export function actionForm(prefix, label, hass, ids, value, optional, draft = {}) {
  const caps = capabilities(hass, ids);
  const {domain} = caps;
  if (!domain) return `<fieldset><legend>${label}</legend><p>${t('Seleziona prima un’entità.')}</p></fieldset>`;
  let parsed = value === undefined || value === null ? (optional ? {mode: 'none'} : null) : actionToUi(domain, value, caps);
  if (value && parsed && domain === 'climate' && !climateFits(parsed, caps)) parsed = null;
  const base = {...defaults(caps, false), ...(value ? parsed || {} : optional ? {mode: 'none'} : {})};
  const get = (key) => draft[`${prefix}_${key}`] ?? base[key];
  const pro = (draft[`${prefix}_pro`] ?? (value && !parsed ? 'on' : '')) === 'on';
  const modes = [...(optional ? ['none', 'restore'] : []), ...caps.modes, ...(domain === 'climate' && caps.preset_modes.length ? ['preset_only'] : [])];
  const mode = modes.includes(get('mode')) ? get('mode') : modes[0];
  const fields = [], more = [];
  const name = (key) => `${prefix}_${key}`;
  // A value the saved action does not have stays out of it until asked for.
  const unlessOmitted = (keys, title, html) => {
    if (!value || !parsed || parsed.mode !== mode || keys.some((key) => parsed[key] !== undefined)) return html;
    const on = draft[name(`with_${keys[0]}`)] === 'on';
    return `${check(name(`with_${keys[0]}`), t('Imposta anche: {name}', {name: title}), on)}${on ? html : ''}`;
  };
  fields.push(choices(name('mode'), domain === 'climate' ? t('Modalità HVAC') : POSITION_ACTIONS[domain] || domain === 'lock' || NUMBER_DOMAINS.has(domain) ? t('Comando') : SELECT_DOMAINS.has(domain) ? t('Opzione') : t('Stato'), modes, mode, {primary: true, icons: true}));
  if (domain === 'climate' && mode === 'preset_only') {
    fields.push(`<p class="sc-meta">${escA(t('Cambia solo il preset: modalità, temperatura e ventola restano come sono sul dispositivo.'))}</p>`);
    fields.push(choices(name('preset_mode'), 'Preset', caps.preset_modes, caps.preset_modes.includes(get('preset_mode')) ? get('preset_mode') : caps.preset_modes[0]));
  }
  if (domain === 'climate' && !['none', 'off', 'restore', 'preset_only'].includes(mode)) {
    const limits = climateLimits(caps, mode);
    Object.assign(caps, {min: limits.min, max: limits.max, step: limits.step});
    if (!limits.known && mode !== 'fan_only') fields.push(`<p class="sc-meta">${escA(t('Limiti di temperatura per «{mode}» non ancora noti: li imparo quando il dispositivo è in questo modo. Intanto {min}–{max} {unit}.', {mode: pretty(mode), min: limits.min, max: limits.max, unit: caps.unit}))}</p>`);
    if (mode !== 'fan_only' && caps.temperature) fields.push(unlessOmitted(['temperature'], t('Temperatura'), stepperField(name('temperature'), t('Temperatura'), get('temperature'), caps.min, caps.max, caps.step, caps.unit)));
    if (mode !== 'fan_only' && caps.range) fields.push(unlessOmitted(['target_temp_low', 'target_temp_high'], t('Temperatura'), `${stepperField(name('target_temp_low'), t('Minima'), get('target_temp_low'), caps.min, caps.max, caps.step, caps.unit)}${stepperField(name('target_temp_high'), t('Massima'), get('target_temp_high'), caps.min, caps.max, caps.step, caps.unit)}`));
    const keepOr = (values) => (values.length ? [KEEP_PRESET, ...values] : []);
    fields.push(choices(name('fan_mode'), t('Ventola'), keepOr(caps.fan_modes), get('fan_mode')));
    if (caps.preset_modes.length) more.push(choices(name('preset_mode'), 'Preset', [KEEP_PRESET, ...caps.preset_modes], get('preset_mode') ?? KEEP_PRESET, {info: t('Il preset viene inviato dopo la temperatura. Se il termostato lega una temperatura a ogni preset (Eco, Away…), vale quella del preset. Se il preset cambia altro (potenza, ventilazione), vale la temperatura impostata qui.')}));
    more.push(choices(name('swing_mode'), 'Swing', keepOr(caps.swing_modes), get('swing_mode')));
    more.push(choices(name('swing_horizontal_mode'), t('Swing orizzontale'), keepOr(caps.swing_horizontal_modes), get('swing_horizontal_mode')));
  }
  if (domain === 'light' && mode === 'on') {
    if (caps.dimmable) fields.push(unlessOmitted(['brightness_pct'], t('Luminosità'), rangeField(name('brightness_pct'), t('Luminosità'), get('brightness_pct') ?? 100, 1, 100, 1, '%', RANGE_ENDS.brightness)));
    const colors = [['', t('Non cambiare colore')], ...(caps.rgb ? [['rgb', t('Colore')]] : []), ...(caps.kelvin ? [['kelvin', t('Temperatura colore')]] : [])];
    const colorMode = get('color_mode') || '';
    if (colors.length > 1) fields.push(`<label>${t('Colore')}<select name="${name('color_mode')}">${colors.map(([v, text]) => `<option value="${v}" ${v === colorMode ? 'selected' : ''}>${text}</option>`).join('')}</select></label>`);
    if (colorMode === 'rgb') fields.push(`<label>${t('Colore')}<input name="${name('color')}" type="color" value="${escA(draft[name('color')] ?? (base.rgb_color ? '#' + base.rgb_color.map((v) => v.toString(16).padStart(2, '0')).join('') : '#ffffff'))}"></label>`);
    if (colorMode === 'kelvin') fields.push(rangeField(name('color_temp_kelvin'), t('Temperatura colore'), get('color_temp_kelvin') ?? 3000, caps.minK, caps.maxK, 50, 'K', RANGE_ENDS.kelvin));
  }
  if (domain === 'fan' && mode === 'on') {
    if (caps.speed) fields.push(unlessOmitted(['percentage'], t('Velocità'), rangeField(name('percentage'), t('Velocità'), get('percentage') ?? 50, 0, 100, 1, '%', RANGE_ENDS.fan)));
    fields.push(choices(name('preset_mode'), 'Preset', caps.preset_modes, get('preset_mode')));
  }
  if (NUMBER_DOMAINS.has(domain) && mode === 'set') fields.push(rangeField(name('value'), t('Valore'), get('value'), caps.min, caps.max, caps.step, caps.unit));
  if (POSITION_ACTIONS[domain] && mode === 'position') fields.push(rangeField(name('position'), t('Posizione'), get('position') ?? 50, 0, 100, 1, '%', RANGE_ENDS[domain]));
  const extra = more.filter(Boolean);
  const current = caps.states.length === 1 ? `<p class="sc-current">${t('Stato attuale')} <strong>${escA(describeState(caps.states[0], domain))}</strong></p>` : '';
  const json = draft[name('json')] ?? JSON.stringify(value ? {domain: value.domain, action: value.action, data: value.data} : {domain, action: domain === 'climate' ? APPLY_STATE : POSITION_ACTIONS[domain]?.open || 'turn_on', data: domain === 'climate' ? {state: mode} : {}}, null, 2);
  return `<fieldset class="sc-action" data-action="${prefix}" data-domain="${escA(domain)}"><legend>${label}</legend>${current}${pro ? `<p>${t('Azione personalizzata conservata in modalità Pro.')}</p>` : ''}<div class="sc-action-fields" ${pro ? 'hidden' : ''}>${fields.join('')}${extra.length ? `<details class="sc-more" data-section="${prefix}-more"><summary>${t('Altre opzioni')}</summary>${extra.join('')}</details>` : ''}</div>${pro ? `<div class="sc-pro-open"><strong>${t('Pro · azione personalizzata')}</strong>` : `<details data-section="${prefix}-pro"><summary>${t('Pro · azione personalizzata')}</summary>`}${check(name('pro'), t('Usa JSON al posto dei controlli'), pro)}${pro ? '' : `<p class="sc-meta">${t('Azione già rappresentata dai controlli qui sopra: la spunta serve solo per scriverla a mano e si mette da sola quando modifichi il JSON.')}</p>`}<label>${t('Azione JSON')}<textarea name="${name('json')}" rows="${pro ? 8 : 4}">${escA(json)}</textarea></label>${pro ? '</div>' : '</details>'}</fieldset>`;
}

export function readAction(form, prefix, domain) {
  const el = (key) => form.elements[`${prefix}_${key}`];
  // Radio groups come back as RadioNodeList; plain objects are accepted in tests.
  const val = (key) => el(key)?.value;
  const num = (key) => (val(key) === undefined || val(key) === '' ? undefined : Number(val(key)));
  if (el('pro')?.checked) {
    const a = JSON.parse(val('json'));
    if (!a || a.domain !== domain || !a.action || !a.data || typeof a.data !== 'object' || Array.isArray(a.data)) throw new Error(t('Azione Pro non valida per le entità selezionate.'));
    if (['entity_id', 'device_id', 'area_id'].some((k) => k in a.data)) throw new Error(t('Il target è già definito dalle entità selezionate.'));
    if (a.action === APPLY_STATE && typeof a.data.state !== 'string') throw new Error(t('apply_state richiede il campo "state".'));
    return {domain: a.domain, action: a.action, data: a.data};
  }
  const mode = val('mode');
  if (mode === 'none') return null;
  if (mode === 'restore') return {domain, action: RESTORE_PREVIOUS, data: {}};
  if (!mode) throw new Error(t('Scegli cosa deve fare il dispositivo.'));
  const data = {};
  const put = (key, value) => { if (value !== undefined && value !== '') data[key] = value; };
  let action;
  if (domain === 'climate' && mode === 'preset_only') {
    if (!val('preset_mode')) throw new Error(t('Scegli un preset.'));
    return {domain, action: 'set_preset_mode', data: {preset_mode: val('preset_mode')}};
  }
  if (domain === 'climate') {
    action = APPLY_STATE; data.state = mode;
    if (mode !== 'off') {
      if (mode !== 'fan_only') { put('temperature', num('temperature')); put('target_temp_low', num('target_temp_low')); put('target_temp_high', num('target_temp_high')); }
      for (const key of ['fan_mode', 'preset_mode', 'swing_mode', 'swing_horizontal_mode']) if (val(key) !== KEEP_PRESET) put(key, val(key));
    }
  } else if (NUMBER_DOMAINS.has(domain)) {
    action = 'set_value'; put('value', num('value'));
    if (data.value === undefined) throw new Error(t('Inserisci un valore numerico valido.'));
  } else if (domain === 'lock') {
    action = mode === 'unlock' ? 'unlock' : 'lock';
  } else if (SELECT_DOMAINS.has(domain)) {
    action = 'select_option'; data.option = mode;
  } else if (POSITION_ACTIONS[domain]) {
    action = POSITION_ACTIONS[domain][mode];
    if (mode === 'position') put('position', num('position'));
  } else {
    action = mode === 'off' ? 'turn_off' : 'turn_on';
    if (mode === 'on' && domain === 'light') {
      put('brightness_pct', num('brightness_pct'));
      if (val('color_mode') === 'rgb' && val('color')) data.rgb_color = val('color').slice(1).match(/../g).map((v) => parseInt(v, 16));
      if (val('color_mode') === 'kelvin') put('color_temp_kelvin', num('color_temp_kelvin'));
    }
    if (mode === 'on' && domain === 'fan') { put('percentage', num('percentage')); put('preset_mode', val('preset_mode')); }
  }
  if (!action) throw new Error(t('Comando non disponibile per questo dispositivo.'));
  if (/^set_(cover|valve)_position$/.test(action) && data.position === undefined) throw new Error(t('Indica la posizione richiesta.'));
  if (Object.values(data).some((v) => typeof v === 'number' && !Number.isFinite(v))) throw new Error(t('Inserisci un valore numerico valido.'));
  return {domain, action, data};
}

// Short human text used for suggested names and notification messages.
export function describeAction(action) {
  if (!action) return '';
  if (action.action === RESTORE_PREVIOUS) return t('Stato precedente');
  const d = action.data || {};
  if (action.action === APPLY_STATE) {
    const parts = [pretty(d.state)];
    if (d.temperature != null) parts.push(`${d.temperature}°`);
    if (d.target_temp_low != null && d.target_temp_high != null) parts.push(`${d.target_temp_low}–${d.target_temp_high}°`);
    if (d.fan_mode) parts.push(t('ventola {mode}', {mode: pretty(d.fan_mode).toLowerCase()}));
    return parts.join(' ');
  }
  if (action.domain === 'climate' && action.action === 'set_preset_mode') return `Preset ${pretty(d.preset_mode)}`;
  const base = {turn_on: t('Accendi'), turn_off: t('Spegni'), open_cover: t('Apri'), close_cover: t('Chiudi'), stop_cover: t('Ferma'), set_cover_position: t('Posizione {value}%', {value: d.position}), open_valve: t('Apri'), close_valve: t('Chiudi'), stop_valve: t('Ferma'), set_valve_position: t('Posizione {value}%', {value: d.position}), set_hvac_mode: pretty(d.hvac_mode), set_temperature: `${d.temperature ?? ''}°`, set_percentage: t('Velocità {value}%', {value: d.percentage}), select_option: d.option == null ? '' : pretty(d.option), lock: t('Blocca'), unlock: t('Sblocca'), set_value: t('Valore {value}', {value: d.value})}[action.action] || pretty(action.action);
  const extra = d.brightness_pct != null ? ` ${d.brightness_pct}%` : d.percentage != null && action.action === 'turn_on' ? ` ${d.percentage}%` : '';
  return base + extra;
}
