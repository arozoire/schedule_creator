# Changelog

After each update restart Home Assistant and reload the dashboard.

## 0.9.5

- **Number entities** (#117): `number` and `input_number` entities can be added
  to groups and set to a value at the start or the end of a slot ("previous
  state" too) and in the Quick Timer, with a slider between the entity's own
  minimum and maximum and in its step.
- **Pro guide** ([docs/pro.md](docs/pro.md)): how to write an action, a condition,
  a slot or a notification in JSON, with examples to copy, limits, errors and a
  prompt for AI assistants. Documentation only.

## 0.9.4

- **Locks** (#109): `lock` entities can be added to groups and scheduled with
  Lock / Unlock, at the start, at the end ("previous state" too) and in the
  Quick Timer. Conditions can test locked / unlocked / jammed. Unlatching
  ("open") stays available as a Pro action.
- **Climate preset and temperature together**: an ⓘ next to the preset explains
  which one wins. The preset is sent after the temperature, so on thermostats
  that tie a temperature to each preset (Eco, Away...) the preset's temperature
  applies; presets that change something else (power, ventilation) keep the
  temperature of the slot.
- **Editing a saved action no longer adds settings to it.** Changing only the
  temperature of a slot could also save the fan and swing the thermostat had at
  that moment, or a brightness for a light that only had "on". Fan and swing now
  start on "Keep as it is", for new slots too: choose them when the slot must
  set them. Other values the action does not have are behind "Also set".
- **Pro actions stay as you wrote them.** An action the controls cannot write
  back exactly, such as only a temperature without a mode, or any action while
  the thermostat is unavailable, opens as Pro with its JSON. Before, editing a
  temperature-only action also switched the thermostat to heating or cooling.
- **Editing the JSON ticks "Use JSON instead of the controls" by itself**: the
  text used to be ignored without a word when the box was not ticked.
- README: an animated tour from the first profile to a full week, and how to
  send an action the buttons do not offer (Pro action), such as unlatching a
  lock.

## 0.9.3

- **Climate: the preset is sent only when you choose it.** The editor used to
  pre-select the device's current preset (often "none") and save it with the
  temperature. Home Assistant applies the preset after the temperature, so a
  generic thermostat went back to its previous setpoint: a 15° slot stayed at
  20°. The preset now starts on "Keep as it is" and is not sent. Schedules
  saved before keep their preset: open them, choose "Keep as it is" under More
  options and save.

## 0.9.2

- **The end action runs even when the start was reported as failed** (#100): a
  device can apply a command that ends in an error or a timeout, as a template
  switch running a slow script does. The slot then stayed on, because its end
  action was only sent after a successful start. A start that was never sent
  (another slot held the device) still sends no end action.
- **Climate: "Preset only"** (#100): for thermostats with presets (Home, Away,
  Sleep...), a slot can change only the preset; mode, temperature and fan stay
  as they are on the device. Also at the end of a slot and in the Quick Timer.

## 0.9.1

- **A sensor that goes unavailable no longer switches a profile**: while an
  entity of the activation condition is unavailable, for example at start-up,
  the profile stays as it is (it used to switch off, and back on later).
- **Imported and restored profiles wait for you**: their automatic activation
  arrives paused and is resumed from the profile. Before, such a profile could
  switch itself on, and the others off, right after the import. It can also be
  paused by hand (Manage profiles and groups).
- The import preview shows the automatic activation of each profile and tells
  when its entity does not exist.
- A slot of the whole day (00:00–00:00) can be saved in the card.
- Saving a profile without changing its condition no longer switches it on
  again after another one was chosen by hand.

## 0.9.0

- **A profile as an extra day** (#89, thanks @mbrevda): in the editor of a
  profile with an activation condition, "Show as an extra day, next to Mon–Sun"
  makes it one more day of the week on the main card ("Shabbos", "Holiday",
  ...) in the views of the other profiles that drive the same devices, and a
  single day to fill in, whatever the weekday, in its own. Off by default:
  nothing changes until it is chosen, and only the view changes. Also
  `show_as_day` in the import file.

## 0.8.0

- **Duplicate profile** (Manage profiles and groups): copies the profile with
  its groups and schedules into a new, inactive profile, "Home (copy)", to make
  a variant (holidays, vacation) without building it again.
- **Automatic activation of a profile**: in the profile editor, a condition
  (same editor as the schedule conditions) switches the profile on while it is
  true and off when it turns false; then the profile chosen in "When the
  condition turns false, switch on" comes on (the editor proposes the profile
  in use; "No profile" is a choice too). Another automatic profile whose
  condition is still true comes back first (Shabbat during the holidays goes
  back to the holidays). Useful with a workday, holiday or calendar sensor
  instead of an automation. A profile switched by hand stays until the
  condition changes. Also `activation` and `release_to` (a profile name) in the
  import file (#89).

## 0.7.0

- **Quick Timer "At the end"**: the same Quick Timer card has a new choice,
  *Now* (as before) or *At the end*: the current state stays (for example
  heating switched on by hand) and the action runs when the timer ends, e.g.
  "off in 30 minutes". Schedules do not interrupt it; when it ends a slot
  running then leaves the new state alone (like a manual change) and the next
  slot applies as usual. Cancelling sends nothing; `resume` gives the device
  back to the running slot. Also in `schedule_creator.start_timer` with
  `mode: apply_at_end`, and as the card option `mode: apply_at_end`.
- HACS installs Schedule Creator from `schedule_creator.zip`, attached to each
  release by a workflow (smaller download, release download counts). Only
  releases are offered in HACS, not the development branch.

## 0.6.2

- **Profile switched back on during a slot** (#83, thanks @jophut): turning a
  profile off and on again while one of its slots should be running left the
  slot stopped. It now starts again (start action, shown as running) and ends
  normally. The same applies to a schedule disabled and enabled again mid-slot.

## 0.6.1

- **Conditional slot turning true again** (#81, thanks @Dantrej): when the
  condition of a slot went false and then true again inside the same slot, the
  slot showed as current but its start action was not sent the second time.
  It is now sent every time the condition turns true again.

## 0.6.0

- **Import schedules from a simple file** (Maintenance → Import schedules): a
  `schedule_creator.import` file lists profiles, groups and schedules without
  ids, revisions or dates, so an AI assistant can write it from your words or
  your automations ([guide](docs/ai-assistant.md)). Home Assistant fills in the
  rest, shows a preview, names the exact field of any mistake and adds
  everything in a new **inactive** profile: nothing existing is replaced.
- The *Import from Weekly Schedule Card* button is now *Import schedules* and
  takes both kinds of file.
- **Quick Timers win until they end.** Before, a slot starting during a timer
  took the device over. Now the timer keeps it; at its end the device takes
  the slot running then, otherwise what the schedules left (e.g. the end
  action of a slot that ended during the timer, no longer the state from
  before the timer), otherwise its previous state. The cards show this
  “afterwards” state while the timer runs.
- **One Quick Timer per device**: a second one is refused until the first ends
  or is cancelled.
- **Cancelling** a timer is the timer running out now, and
  `schedule_creator.resume` also ends a running timer on the entities.

## 0.5.2

- **Themes and card-mod** (#73, thanks @macfly92): the cards use the theme's
  card background (`--ha-card-background`, like native cards) and translucent
  inner surfaces, so glass / blur themes work; the content is drawn inside its
  own container, so styles added to `ha-card` by card-mod survive updates.

## 0.5.1

- **New schedule in the wrong group**: before choosing a profile or group by
  hand, “+ Schedule” could open a group of another profile. The view sorts
  profiles and groups by their order, the editor took the first stored one;
  both now use the same choice.

## 0.5.0

- The columns / rows switch of the main card moved up to the profile line, as
  two icons, leaving the week toolbar to the group tabs.

## 0.4.9

- **Select entities** (`select`, `input_select`) can be scheduled: a slot picks
  one of their options, for example start / stop / priority of a heat pump
  (#65).
- **The week as rows**: the main card switches between columns and rows
  (one row per weekday, one bar per schedule slot), the timeline card between
  one day per device and the whole week per schedule (#63). The switch is
  remembered on each browser; the initial view is a card option (`layout:
  rows`, `view: week`) in the visual editor.

## 0.4.8

- The time zone is taken from Home Assistant's cache instead of being read
  from disk in the event loop (HACS review).

## 0.4.7

- **Sturdier across Home Assistant updates**: if live updates stop working
  after a Home Assistant update, the cards keep working by reading the data
  every 30 seconds and say so, instead of showing only an error.
- Development: a weekly check runs the tests against the newest Home Assistant
  version, betas included, and opens an issue when something breaks; tests fail when
  Home Assistant reports a deprecated call, months before it is removed.

## 0.4.6

- **Home Assistant 2026.10**: the card did not get live updates on 2026.10
  (an option the integration used to follow changes was removed by Home
  Assistant). Validation now uses probatio, the engine of Home Assistant 2026.9+.

## 0.4.5

- **No more old card after reopening Home Assistant**: the Home Assistant
  service worker served the card loader from its cache, so each new visit
  showed the previous version until Ctrl+Shift+R. The loader now lives under
  `/api/`, which is always fetched; the old resource URL keeps working.
- **Slots ending at midnight**: on the time bar a slot ending at 00:00 is shown
  up to 24:00 and its start can still be dragged (before, both ends jumped to
  00:00).
- **Serpentine and ring**: devices always driven by the same schedules share
  one lane (“Left + Right”); a running Quick Timer gives a device its own lane.

## 0.4.4

- **Thermostat limits per mode**: devices that accept different temperatures
  by mode (for example a heat pump: 25–55 °C heating the water, 5–22 °C
  cooling) are no longer stuck on the limits of their current mode. The
  integration learns the limits of each mode when the device is in it and the
  editor uses those of the mode being scheduled; a mode never seen yet shows a
  wide range with a note.
- New icon and logo.

## 0.4.3

- **ESPHome displays**: a plan sensor per scheduled device
  (`sensor.schedule_creator_plan_<domain>_<object_id>`) with today, the week,
  the running and next slot and manual changes, all as plain text a display
  can read. See “ESPHome displays” in the README.
- **Resume** service: `schedule_creator.resume` sends the running slot again,
  for example after a manual change.

- **Valves**: at the end of a Quick Timer, or with the “previous state” end
  action, valves now go back to how they were. Home Assistant cannot restore a
  valve through a scene, so the valve services are called directly
  (position when the valve supports it, otherwise open / close).
- **Visual editors** for every card: title, language, devices shown and their
  order, maximum devices and the view of the main card (serpentine, ring),
  Quick Timer device, durations and default duration. No YAML needed.

## 0.4.2

- Delete button in the editor of existing schedules, profiles and groups.
- 0–100 % sliders show an icon and what each end means (fully closed / fully
  open, warm / cool light, fan off / maximum).
- The Quick Timer button left the main card: use the Quick Timer card.
  Running timers are still listed under Activity.
- The “manual commands” option is no longer shown (it was never applied).
- Profile and schedule switches are configuration entities and the next-slot
  sensor is diagnostic, so they stay out of automatic dashboards and favourites.

## 0.4.1

- **Automations and voice**: a switch per profile and per schedule, a
  next-slot sensor, services `set_profile`, `set_schedule`, `start_timer` and
  `cancel_timer`.
- **Languages**: English, French, German and Spanish besides Italian, following
  the Home Assistant user language (card option `language`).
- **Sunrise / sunset** slot boundaries with an offset in minutes.
- **Previous state** end action: puts the device back as it was at the start.
- **Statistics** at the bottom of each schedule: activations, slots blocked by
  the condition, last dates.
- Fixes: finished records are cleaned up after a week; deactivating a profile
  or changing a schedule acts on the slot in progress at once; device commands
  time out after 20 s and are retried; failed commands are shown in the card;
  cards show “waiting” when another schedule or timer has priority.
- Faster: cards redraw only when an entity they show changes; a sensor update
  that does not change a condition no longer recomputes everything.

## 0.4.0

- Import from a weekly-schedule-card backup, with a preview of each schedule.
- Valves are edited like covers.
- Serpentine and ring cards: the whole week of every active profile.
- Timeline card, Quick Timer card, main card redesign, conditions with
  hysteresis and delays, status notifications, backup / restore / RESET.
