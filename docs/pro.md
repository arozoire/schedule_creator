# Pro: write it yourself in JSON

The buttons of the card cover what most people need. **Pro** is the door behind
them: a small JSON box for the action, the condition or the time slot that the
buttons do not offer. You do not need it to use Schedule Creator, and you can
always go back to the buttons.

This page is for people who like to experiment and for AI assistants that help
them. Everything here is copy and paste.

- [Try it in two minutes](#try-it-in-two-minutes)
- [How an action is written](#how-an-action-is-written)
- [Examples to copy](#examples-to-copy)
- [From Developer tools to Pro](#from-developer-tools-to-pro)
- [Limits and traps](#limits-and-traps)
- [The second box: slots, conditions, notifications](#the-second-box-slots-conditions-notifications)
- [If something is wrong](#if-something-is-wrong)
- [Ask an AI assistant](#ask-an-ai-assistant)

## Try it in two minutes

<img src="images/pro.png" alt="Start action of a thermostat opened as Pro: the box is ticked and the JSON sets only the temperature" width="320" align="right">

1. Open a schedule, or create one. Under **At the start** open
   **Pro · custom action**. The end action (**At the end**) and the Quick Timer
   card have the same box.
2. It already contains the current action as JSON. Replace it with one of the
   [examples](#examples-to-copy) for the same type of device.
3. **Use JSON instead of the controls** ticks itself as you type. Save.

To test an action without waiting for the slot, send it from the **Quick Timer
card** for one minute: the device then goes back to its schedule or to its
previous state.

**To go back to the buttons**, untick the box, choose what you want and save.

**Why is the box empty when I open the schedule again?** Because the buttons can
show that action exactly, for example *heat at 15 °C*. Nothing is lost: it is
the same action. The box stays ticked only for what the buttons cannot show.

<br clear="right">

## How an action is written

```json
{"domain": "climate", "action": "set_temperature", "data": {"temperature": 19}}
```

| Field | What it is |
| --- | --- |
| `domain` | The type of device: the part of the entity ID before the dot (`climate.office` → `climate`) |
| `action` | A Home Assistant action of that domain, without the domain in front (`set_temperature`, not `climate.set_temperature`) |
| `data` | Its options. Use `{}` when there are none, do not leave it out |

The devices are the ones selected in the schedule: do not write them again. Each
selected device gets its own command.

Two names exist only in Schedule Creator:

| `action` | What it does |
| --- | --- |
| `apply_state` | Brings a thermostat to a complete state in one go: `state` (the HVAC mode, always required) plus any of `temperature`, `target_temp_low` / `target_temp_high`, `fan_mode`, `preset_mode`, `swing_mode`, `swing_horizontal_mode`, `humidity`. What you leave out is not sent. The buttons for thermostats write this one |
| `restore_previous` | Puts back the state from before the slot. End action only; it is the **Previous state** button |

## Examples to copy

Values such as `"quiet"`, `"eco"` or `"Sunset"` depend on your device: look
them up in **Developer tools → States**, in attributes like `fan_modes`,
`preset_modes` or `effect_list`.

### Thermostats and air conditioners

Only the temperature; mode and fan stay as they are:

```json
{"domain": "climate", "action": "set_temperature", "data": {"temperature": 19}}
```

Only the fan:

```json
{"domain": "climate", "action": "set_fan_mode", "data": {"fan_mode": "quiet"}}
```

Switch on in the mode it had last time:

```json
{"domain": "climate", "action": "turn_on", "data": {}}
```

Everything together. This one opens again as buttons, because they can show it:

```json
{"domain": "climate", "action": "apply_state", "data": {"state": "cool", "temperature": 24, "fan_mode": "quiet", "swing_mode": "off"}}
```

Only the preset needs no JSON: use the **Preset only** button.

### Lights

Slowly up to 80 % in ten minutes (`transition` is in seconds, for lights that
support it):

```json
{"domain": "light", "action": "turn_on", "data": {"brightness_pct": 80, "color_temp_kelvin": 3000, "transition": 600}}
```

Slowly off:

```json
{"domain": "light", "action": "turn_off", "data": {"transition": 300}}
```

An effect:

```json
{"domain": "light", "action": "turn_on", "data": {"effect": "Sunset"}}
```

### Blinds and covers

Tilt the slats halfway, without moving the blind:

```json
{"domain": "cover", "action": "set_cover_tilt_position", "data": {"tilt_position": 50}}
```

### Fans

Start swinging:

```json
{"domain": "fan", "action": "oscillate", "data": {"oscillating": true}}
```

### Locks

Unlatch the door, on locks that support it:

```json
{"domain": "lock", "action": "open", "data": {}}
```

> An unlatched door can be pushed open. Think twice before scheduling it. If the
> lock asks for a code, remember that a `code` written here is stored in plain
> text, also in your backups.

### Selects

The first option of the list, whatever it is called:

```json
{"domain": "select", "action": "select_first", "data": {}}
```

## From Developer tools to Pro

Any action that works in **Developer tools → Actions** can become a Pro action,
if it belongs to the same type of device. Try it there first, then switch to
YAML and translate it:

```yaml
action: light.turn_on
target:
  entity_id: light.bedroom
data:
  brightness_pct: 30
  transition: 60
```

becomes

```json
{"domain": "light", "action": "turn_on", "data": {"brightness_pct": 30, "transition": 60}}
```

1. Split `action` at the dot: the first part is `domain`, the second `action`.
2. Drop `target`: the schedule knows its devices.
3. Copy `data`, with double quotes around names and text, and no comma after
   the last item.

## Limits and traps

- **Same type of device only.** A thermostat schedule sends `climate` actions: no
  scripts, scenes or notifications. For those, let an automation react to the
  device or to the schedule, or use the schedule's
  [notifications](#the-second-box-slots-conditions-notifications).
- **One action at the start, one at the end.** For a thermostat,
  `apply_state` puts several settings into one.
- **Write where to arrive, not how to move.** An action that gets an error is
  tried again, up to three times in all, and the start action is sent again when
  a condition becomes true again during the slot. So avoid `toggle`,
  `brightness_step_pct`, `select_next` and the like: sent twice, they end up
  somewhere else. `turn_on` or `brightness_pct: 60` can be sent twice safely.
- **No templates.** `{{ … }}` is not calculated, it is sent as text. To depend
  on a sensor, use a condition.
- **No targets in `data`**: `entity_id`, `device_id`, `area_id` and similar are
  refused.
- **The card checks the form, not the meaning.** A misspelt option is saved and
  fails when the slot starts; you find it under **Activity**. That is why the
  one-minute test is worth it.
- **Only the temperature, thermostat switched off.** `set_temperature` without a
  mode does not choose one: many devices stay off. If the slot must also switch
  the heating on, use the buttons (or `apply_state`).

## The second box: slots, conditions, notifications

At the bottom of the schedule editor, **Pro · JSON configuration** holds the
rest of the schedule. Most of it has buttons too. The box is useful for rules
inside rules, odd durations, or to copy a setup from one schedule to another.

```json
{
  "time_slots": [
    {"weekdays": [0, 1, 2, 3, 4], "start": "07:00", "end": "22:00"}
  ],
  "condition": null,
  "start_notification": null,
  "end_notification": null
}
```

When **Use JSON for conditions, slots and notifications** is ticked, what is
written here wins over the controls above. So keep only the parts you want to
write by hand and delete the others: **a part you delete stays as the controls
show it, a part set to `null` is removed** (`time_slots` cannot be `null`).
Devices, name, actions and included or excluded dates are not in this box.

### Slots

Weekdays go from 0 (Monday) to 6 (Sunday). An end earlier than the start ends
the next day. This one goes from 30 minutes before sunset to 23:30, every day;
with the sun, `start` is still required but only indicative:

```json
{
  "time_slots": [
    {"weekdays": [0, 1, 2, 3, 4, 5, 6], "start": "19:00", "start_sun": "sunset", "start_offset_minutes": -30, "end": "23:30"}
  ]
}
```

### Conditions

*Someone is home, and it is cold either inside or outside*: an `or` inside an
`and`.

```json
{
  "condition": {
    "operator": "and",
    "children": [
      {"operator": "state_equals", "entity_id": "person.anna", "value": "home"},
      {
        "operator": "or",
        "children": [
          {"operator": "numeric_less", "entity_id": "sensor.living_room_temperature", "value": 19, "hysteresis": 0.5},
          {"operator": "numeric_less", "entity_id": "sensor.outdoor_temperature", "value": 5, "hysteresis": 1}
        ]
      }
    ]
  }
}
```

*The window has been closed for two and a half minutes*, and one open for less
than 20 seconds does not count:

```json
{
  "condition": {
    "operator": "state_equals",
    "entity_id": "binary_sensor.window",
    "value": "off",
    "minimum_duration_seconds": 150,
    "release_delay_seconds": 20
  }
}
```

| Field | Use |
| --- | --- |
| `operator` | `state_equals`, `state_not_equals`, `numeric_greater`, `numeric_greater_or_equal`, `numeric_less`, `numeric_less_or_equal`, `numeric_range`, `available`, `and`, `or` |
| `entity_id` | The entity to look at (not with `and` / `or`) |
| `value` | Text for the `state_…` operators (`"on"`, not `true`), a number for the `numeric_…` ones |
| `lower`, `upper` | Only for `numeric_range` |
| `children` | Two to sixteen rules, only for `and` / `or` |
| `hysteresis` | Margin around a number, so that it does not flip back and forth |
| `minimum_duration_seconds` | How long it must hold before it counts as true |
| `release_delay_seconds` | How long it must fail before it counts as false |

**Remember:** while the condition is false the start action is not sent, but the
end action is. For holidays and other special days do not use a condition here:
use a [profile that switches itself](extra-day.md).

### Notifications

`action` is the full name this time, with the dot. All three fields are needed;
`title` may be empty. The text is fixed, without templates. The message goes out
after the command has worked.

```json
{
  "start_notification": {
    "action": "notify.mobile_app_phone",
    "title": "Heating",
    "message": "The living room is warming up"
  }
}
```

## If something is wrong

| Message or problem | Cause |
| --- | --- |
| *Unexpected token…*, *invalid JSON* | Not valid JSON: usually single quotes, a comma after the last item or a missing bracket |
| *Invalid Pro action for the selected entities* | `domain` is not the one of the selected devices, or `action` or `data` is missing |
| *The target is already set by the selected entities* | Remove `entity_id`, `device_id` or `area_id` from `data` |
| *apply_state requires the "state" field* | Add the mode, for example `"state": "heat"` |
| *Invalid Pro fields* | The second box accepts only `time_slots`, `condition`, `start_notification`, `end_notification` |
| *Invalid data: check entities, slots and action settings* | Home Assistant refused a field: compare its name and value with this page |
| It is saved, but the device does nothing | Open **Activity** to see whether the command failed, then try the same action in **Developer tools → Actions** |
| It works there but not in the slot | The slot may be held back by its condition, or the profile is not active |

## Ask an AI assistant

Copy this and fill in the last three lines:

```text
Read https://github.com/arozoire/schedule_creator/blob/main/docs/pro.md and
write one Pro action for Schedule Creator (Home Assistant).
Answer with one line of JSON, {"domain": …, "action": …, "data": …}, that I can
paste in "Pro · custom action", then explain it in one sentence. If the normal
buttons of the card can do it, tell me that instead.
My device (entity ID): <for example climate.office>
Its attributes (Developer tools → States): <paste them>
What it must do: <for example only lower the fan, leave the rest>
```

### Rules for the assistant

1. **Buttons first.** Mode, temperature, fan, swing, preset, brightness, colour,
   position, speed, option, lock and unlock, a number value all have controls. Suggest Pro only
   for what they cannot do.
2. **Whole schedules are another job.** To create schedules from scratch or from
   automations, write an [import file](ai-assistant.md), not Pro boxes. The same
   actions, conditions and notifications work inside it.
3. `domain` = the domain of the entity; `action` without the domain; `data`
   always present, `{}` if empty; never a target in `data`; no templates.
4. Use actions and fields that exist in Home Assistant for that domain, plus
   `apply_state` (thermostats) and `restore_previous` (end action).
5. Take modes, presets and effects from the attributes the user gave you. If one
   is missing, ask; do not invent it.
6. Choose actions that can be sent twice with the same result: no `toggle`, no
   steps, no "next".
7. To change one thing and leave the rest alone, use the specific action
   (`set_temperature`, `set_fan_mode`), not `apply_state`, which always sets the
   mode.
8. Suggest the one-minute test with the Quick Timer card. Not for locks, garage
   doors and other things where a wrong command matters: there, explain what it
   will do and let the user decide.
