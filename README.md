# Schedule Creator

<img src="custom_components/schedule_creator/brand/icon.png" alt="" width="96" align="right">

[![Home Assistant Marketplace](https://img.shields.io/badge/Home_Assistant-Marketplace-41BDF5.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=arozoire&repository=schedule_creator&category=integration)
[![Release](https://img.shields.io/github/v/release/arozoire/schedule_creator)](https://github.com/arozoire/schedule_creator/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/arozoire/schedule_creator/total)](https://github.com/arozoire/schedule_creator/releases)

<a href="https://www.buymeacoffee.com/arozoire" target="_blank"><img src="https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png" alt="Buy Me A Coffee" height="40"></a>

Weekly schedules, conditions and quick timers for Home Assistant, run by a native
integration instead of dashboard helpers. Schedules keep running when no dashboard
is open, survive restarts and come with five Lovelace cards.

Schedule Creator is the server-side successor of
[weekly-schedule-card](https://github.com/arozoire/weekly-schedule-card). The two
can live side by side; schedules can be imported from the old card's backup
(see [Moving from weekly-schedule-card](#moving-from-weekly-schedule-card)).

> The cards speak **English, Italian, French, German and Spanish**, following the
> language of each Home Assistant user (add `language: en` to a card to force
> one). The screenshots below come from the repository preview
> (`frontend/preview.html`) with demo data, not from a real installation.

![From a first profile to a full week: profile, group, schedule, the week, the serpentine and ring cards](docs/images/tour.gif)

## Ask your AI assistant

Describe your schedules in plain words – or paste your existing automations and
`schedule.*` helpers – into ChatGPT, Claude or Gemini with
[this prompt](docs/ai-assistant.md#prompt-to-copy). It writes a Schedule Creator
import file that you load from **Maintenance → Import schedules**: preview
first, added in new profiles that stay inactive until you switch them on (an
automatic activation arrives paused). No need to write automations or a
new integration. Full guide and format: [docs/ai-assistant.md](docs/ai-assistant.md).

## Common questions

**How do I make a heating schedule with different times on workdays and at the
weekend or on holidays?** Weekdays and weekends: one schedule per room with
separate slots for Mon–Fri and Sat–Sun. Holidays: duplicate the profile, change
the copy to the holiday plan and give it an **Automatic activation** (a
calendar, a workday sensor, an `input_boolean`): it replaces the everyday
profile while the condition is true
([step by step](docs/extra-day.md)). No condition to repeat on every schedule.

**Can other people at home change the times and temperatures easily?** If they
are Home Assistant administrators, yes: tap a slot in the week, drag the time
bar, press + / − on the temperature, save – also on a phone. Other users can
only look.

**I have many automations and `schedule.*` helpers. How do I move?** Let an AI
assistant convert them once with the [recipe](docs/ai-assistant.md), check the
preview, activate the profile and disable the old automations.

**I use weekly-schedule-card.** Import its backup from the card: see
[Moving from weekly-schedule-card](#moving-from-weekly-schedule-card). Schedules
made only with Scheduler have no import: let an AI assistant convert them with
the [recipe](docs/ai-assistant.md).

**Does it keep running without a dashboard, after a restart, across daylight
saving time?** Yes: the integration runs the schedules in Home Assistant, keeps
a journal of every command with retries, and resolves local times on each day.

**Can it send an action the buttons do not offer, such as unlatching a door?**
Yes, with a Pro action. In the start or end action of the schedule open
**Pro · custom action**, tick **Use JSON instead of the controls** and write the
action, for example `{"domain": "lock", "action": "open", "data": {}}`
(unlatch, on locks that support it). Any Home Assistant action of the device's
domain works; the target is the schedule's devices, so no `entity_id` in
`data`. Editing the JSON ticks the box by itself. Examples to copy, limits and a
prompt for your AI assistant: [Pro guide](docs/pro.md).

When you open the schedule again, the box is ticked only if the buttons cannot
show that action. For example *heat at 15 °C* comes back as buttons, with the
box empty: nothing is lost, it is the same action. *Only 15 °C, whatever the
mode* (`{"domain": "climate", "action": "set_temperature", "data":
{"temperature": 15}}`) stays JSON.

**Does a thermostat slot also set the fan and the swing?** Only if you choose
them: "Keep as it is" sends nothing and leaves the device as it is. The same
goes for the preset.

**Can automations or voice assistants use it?** Yes: switches for profiles and
schedules, sensors and services – see
[Automations, scripts and voice](#automations-scripts-and-voice).

## Highlights

- **Profiles and groups** – organise the house by habits (home, away, night) and
  rooms. Exclusive profiles switch each other off; shared ones run together.
  **Duplicate** a profile to start a variant, and let a profile switch itself
  on and off with a condition (holidays, vacation, a calendar or workday
  sensor).
- **Weekly time slots** – drag a slot on a 24 h bar that shows the other
  schedules of the same devices and snaps to their edges. Weekday / weekend
  shortcuts, several slots per schedule, overnight slots, and start or end at
  sunrise / sunset with an offset.
- **Desired-state actions** – climate mode, temperature, fan and swing in one
  step; a thermostat preset (Eco, Boost, a power level…) alone with **Preset
  only**, or together with the temperature: it is sent last, so on thermostats
  that tie a temperature to each preset the preset's temperature wins (the ⓘ
  next to it in the editor says so); brightness, cover position and fan speed as percentage sliders; an
  optional action at the end of the slot, or "previous state" to put the
  device back as it was when the slot started. `select` / `input_select`
  entities pick one of their options; locks lock or unlock;
  `number` / `input_number` entities take a value between their limits. Thermostat limits follow the mode being
  scheduled (for example 25–55 °C heating water, 5–22 °C cooling).
- **The week as columns or rows** – one switch turns the week around: a column
  per day, or a row per day with a bar for each schedule slot.
- **Conditions** – pick an entity first, then only the comparisons that fit it
  (numbers with units, on/off, options). Hysteresis plus *become true after* and
  *become false after* delays stop devices from flapping.
- **Live status** – "now" tiles, today's column with a now line, running and
  paused slots, temperature-coloured climate blocks, optional persistent
  notification for the whole slot.
- **Quick timers** – "cool to 23° for 30 minutes": schedules do not interrupt
  it; at the end the device takes the schedule running then (or what the
  schedules left), otherwise its previous state. Or the other way round:
  "switch the heating off in 30 minutes" keeps the current state and sends the
  action when the timer ends.
- **Safe by design** – every command goes through a durable journal with
  retries and a timeout; nothing is replayed blindly after a restart, and
  failed commands are shown in the card.
- **Statistics** – activations and slots blocked by the condition, at the
  bottom of each schedule.
- **Backup, restore and RESET** from the card.
- **Automation friendly** – switches for profiles and schedules, a next-slot
  sensor and services to switch profiles or start timers from automations.
- **ESPHome displays** – a plan sensor per device with today, the week and the
  running slot as plain text a microcontroller can read.
- **Visual card editors** – every option of every card without YAML.
- **Import schedules** – load a simple import file (for example written by an
  AI assistant) or a weekly-schedule-card backup, review what each schedule
  becomes and add it in new, inactive profiles.

## Screenshots

| Schedule editor (phone) | Start action | Select entity | Conditions |
| --- | --- | --- | --- |
| ![Slot editor with time bar and day shortcuts](docs/images/editor.png) | ![Climate start action with mode buttons and temperature stepper](docs/images/action.png) | ![A select entity: the slot picks one of its options](docs/images/select.png) | ![Lux condition with hysteresis and delays](docs/images/conditions.png) |

| Timeline card | Quick Timer card |
| --- | --- |
| ![Per-device timeline across active profiles](docs/images/timeline.png) | ![Quick Timer card for a climate entity](docs/images/quicktimer.png) |

| Serpentine card | Ring card |
| --- | --- |
| ![The whole week as a serpentine, one lane per device](docs/images/serpentine.png) | ![The whole week as a ring, one ring per device](docs/images/ring.png) |

## Installation

<!-- ha-marketplace:exclude-start -->
[![Open in the Marketplace](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=arozoire&repository=schedule_creator&category=integration)

In Home Assistant open **Settings → Marketplace**, search for **Schedule
Creator** (or use the button above), select **Install** and restart Home
Assistant.

The Marketplace is built into Home Assistant since 2026.11. On an older version
(2026.9.2 or newer) search for it in HACS, download it and restart.

<!-- ha-marketplace:exclude-end -->
After installing it:

1. Go to **Settings → Devices & services → Add integration** and add
   **Schedule Creator**.
2. Add a card to a dashboard (**Add card → Manual**):

   ```yaml
   type: custom:schedule-creator-card
   title: Schedule Creator
   ```

The cards load automatically; you do not need to add a Lovelace resource.
An existing resource pointing to `/schedule_creator/frontend/schedule-creator-card.js`
keeps working.

## Cards

All five cards ship in the same file and share the same backend data.

### Main card

```yaml
type: custom:schedule-creator-card
title: Schedule Creator   # optional
layout: rows              # optional: start with the week as rows
```

Create profiles, groups and schedules, see what is running now and manage
backups. Editing requires an administrator; other users get a read-only view.

**Duplicate profile** copies a profile with its groups and schedules into a new,
inactive profile ("Home (copy)"), to make a holiday or vacation variant.

**Automatic activation** (profile editor): the profile switches on while a
condition is true, for example `input_boolean.holidays` is `on`, and off when it
turns false. Then the profile you choose in "When the condition turns
false, switch on" comes on (the editor proposes the profile in use; "No
profile" is a choice too). If another automatic profile still has its condition
true, that one comes back first: Shabbat during the holidays goes back to the
holidays. Switching profiles by hand still works: the condition only acts when
it changes. With **Show as an extra day, next to Mon–Sun** (off by default) the
main card shows that profile as one more day of the week, such as "Holiday",
instead of a separate week: [step by step](docs/extra-day.md). A slot that should be running starts at once when its profile
switches on.

The two icons at the right of the profile line switch the week between
**columns** (one per day) and **rows** (one per day, a bar for each slot;
overlapping slots stack). The choice is remembered on each browser.

![The week as rows: one row per day, a bar for each slot](docs/images/rows.png)

Every card has a visual editor in the dashboard editor; the YAML below is
only for reference.

### Timeline card

```yaml
type: custom:schedule-creator-timeline-card
title: Today                               # optional
entities: [climate.bedroom, cover.bedroom] # optional filter and order
view: week                                 # optional: start on the week view
```

One 24 h row per device for the selected weekday, combining the schedules of
**all active profiles**, with the current status next to each row. Read-only.
The **Day | Week** switch shows instead the whole week, one row per weekday with
a bar for each schedule slot.

![Timeline card, week view: the schedules of the active profiles](docs/images/week.png)

### Serpentine and ring cards

```yaml
type: custom:schedule-creator-serpentine-card   # or custom:schedule-creator-ring-card
title: The week                          # optional
entities: [climate.bedroom, cover.bedroom] # optional filter and order
max_lanes: 6                             # optional, up to 8
edit_path: /lovelace/schedules           # optional: view that holds the main card
```

The whole week of **all active profiles** at a glance, one lane per device.
The **serpentine** runs Monday left to right, Tuesday right to left and so on:
midnight sits in the U-turn, so overnight slots follow the curve instead of
being cut. The **ring** has seven day sectors clockwise from the top and one
ring per device, with what is happening now in the centre.

Tap a slot to see its details. **Edit** opens it in the main card on the same
view, or goes to `edit_path` and opens it there.

### Quick Timer card

```yaml
type: custom:schedule-creator-quick-timer-card
entity: climate.bedroom   # optional: without it the card offers a searchable list
presets: [5, 15, 30, 60]  # optional, minutes
mode: apply_at_end        # optional: preselect "At the end"
```

**When**: *Now* runs the action during the timer, then the device goes back to
the schedules. *At the end* keeps the current state (for example heating you
switched on by hand) and runs the action when the timer ends: "off in 30
minutes". Choose the action and how long (presets, slider or "until" a time). While a timer runs the card shows a countdown and a
cancel button, and what the device goes back to at the end (updated as
schedules come and go). One timer per device; cancelling is the timer running
out now. Cancelling an *At the end* timer sends nothing: the device stays as it
is.

## Automations, scripts and voice

Every profile and schedule is also a switch, so they work in automations,
dashboards and voice assistants (expose them to Assist to say “turn on
Profile Holiday”):

| Entity | Meaning |
| --- | --- |
| `switch.schedule_creator_profile_<name>` | Profile active. Turning an exclusive profile on switches the other exclusive ones off. |
| `switch.schedule_creator_schedule_<name>` | Schedule enabled. Attributes: profile, devices, `running`. |
| `sensor.schedule_creator_next_slot` | Start of the next slot of an active profile, with schedule and devices. |
| `sensor.schedule_creator_plan_<domain>_<object_id>` | Week plan of one scheduled device, for displays: see [ESPHome displays](#esphome-displays). |

Services (profiles and schedules by name or ID):

```yaml
# Everyone left: switch to the Away profile
action: schedule_creator.set_profile
data:
  profile: Away

# Pause one schedule
action: schedule_creator.set_schedule
data:
  schedule: Bedroom blind · Open
  enabled: false

# Cool the bedroom for 30 minutes, then put it back as it was
action: schedule_creator.start_timer
data:
  entity_id: climate.bedroom
  duration: "00:30:00"
  action: apply_state
  data: {state: cool, temperature: 23}

# Keep the heating as it is, switch it off in 30 minutes
action: schedule_creator.start_timer
data:
  entity_id: climate.living_room
  duration: "00:30:00"
  mode: apply_at_end
  action: apply_state
  data: {state: "off"}

action: schedule_creator.cancel_timer
data:
  entity_id: climate.bedroom

# Put back the running slot after a manual change
action: schedule_creator.resume
data:
  entity_id: climate.bedroom
```

A manual change during a slot is left alone until the schedule's next command;
`resume` sends the running slot again at once (and ends a Quick Timer on the
entity). Switching a schedule or a profile **off** during a slot ends the slot:
its end action is sent, if it has one. Switching it **on** again during the slot
sends the start action at once, without waiting for the next slot.

## ESPHome displays

Every device used by a schedule gets a plan sensor with a stable entity ID,
`sensor.schedule_creator_plan_<domain>_<object_id>` (for example
`sensor.schedule_creator_plan_climate_bioclimatica`). It only covers enabled
schedules of **active** profiles, with dates, exceptions and sunrise/sunset
already resolved. The state is `running`, `idle` or `none`.

All attributes are plain strings that a microcontroller can split. A slot is

```text
<start>-<end>@<state>[:<number>]#<k>      e.g. 390-510@heat:21#0
```

with local minutes from midnight (0–1440), the state it applies (`heat`, `off`,
`on`, `open`…, or the action name such as `turn_on`; `set` for a temperature
without mode), the main value (temperature, position, brightness % or fan %)
and the index of its schedule in `schedules`. A slot over midnight appears on
both days.

| Attribute | Content |
| --- | --- |
| `today` | Today's slots separated by `\|` |
| `week` | Monday to Sunday of the current week separated by `/` (days may be empty) |
| `week_start` | Date of that Monday |
| `schedules`, `profile` | Schedule names (`\|`) and active profiles (` + `) |
| `current`, `current_blocked` | Running slot, and `on` when its condition blocks it |
| `after` | What happens at its end: `state[:number]`, `restore` or `none` |
| `next_start`, `next` | Start (ISO) and token of the next slot |
| `manual` | `on` when the device no longer shows what the running slot applied |
| `truncated` | `on` when a day had more than 12 slots (the first 12 are kept) |
| `updated` | Time of the last computation |

```yaml
text_sensor:
  - platform: homeassistant
    id: bio_today
    entity_id: sensor.schedule_creator_plan_climate_bioclimatica
    attribute: today
  - platform: homeassistant
    id: bio_week
    entity_id: sensor.schedule_creator_plan_climate_bioclimatica
    attribute: week
# button: homeassistant.action → schedule_creator.resume
#         data: {entity_id: climate.bioclimatica}
```

Italian: [docs/display-esphome.md](docs/display-esphome.md).

## How it works

- **Priority** – a quick timer owns its device until it ends, even when slots
  start or end meanwhile. At its end the device takes the slot running then;
  otherwise what the schedules left (for example the end action of a slot that
  ended during the timer); otherwise the state from before the timer. Between
  slots of the same device the one that started last wins; on a tie a
  conditional schedule beats a plain one. A manual change stays until the next
  command of a schedule, or until the end of a running timer. An *At the end*
  timer holds the device the same way, then its action is like a manual
  change: a slot running at that moment leaves it, the next slot applies.
  Only schedules of active profiles run.
- **Conditions** – they belong to one schedule; for a whole different day use a
  profile with automatic activation. While a condition is false the end action
  runs (if any), also at the start of a slot that never ran;
  when it becomes true again the start action is applied. Example for sun
  blinds: lux > 500, hysteresis 100, become true after 10 min, become false after
  15 min, start action *close*, end action *open*.
- **Notifications** – start/end notifications with suggested text, an optional
  persistent status notification during the slot, and a dashboard path opened
  when a notification is tapped in the companion app.

## Moving from weekly-schedule-card

weekly-schedule-card is no longer developed. Save its configuration, import it
here as an inactive profile, check it, stop the old card and activate the new
profile. Step by step:
[English guide](docs/migrating-from-weekly-schedule-card.md) ·
[guida in italiano](docs/migrazione-da-weekly-schedule-card.md).

## Updating

After an update restart Home Assistant (new Python code is only loaded on
restart) and reload the dashboard. The card compares its version with the
running integration and tells you whether a page reload or a restart is still
needed. No cache clearing or `?v=` parameters are required.

## Documentation

- [Set up with an AI assistant](docs/ai-assistant.md) – recipe, prompt and file format
- [Pro: write it yourself in JSON](docs/pro.md) – examples, limits and a prompt for one action
- [A day that is not a weekday](docs/extra-day.md) – holidays, Shabbos, vacation
- [Changelog](CHANGELOG.md)
- [Card and installation details](docs/frontend.md) (Italian)
- Translations: `frontend/src/i18n-strings.js` (Italian text is the key)
- [WebSocket API](docs/websocket-api.md)
- [Storage schema and journal](docs/storage-schema.md)
- [Development hand-off notes](docs/ai-handoff.md) (Italian)

## Development

```bash
cd frontend
npm ci
npm run build   # writes custom_components/schedule_creator/frontend/schedule-creator-card.js
npm test
```

Python checks run in CI (`ruff`, `mypy`, `pytest` with
`pytest-homeassistant`). To refresh the screenshots, serve the
repository root on port 8765, start a Chromium browser with
`--remote-debugging-port=9333` and run `node frontend/screenshots.mjs`. The tour
at the top: `node frontend/tour.mjs 9333 <dir>`, then `python frontend/tour.py <dir>`.

## License

[MIT](LICENSE)
