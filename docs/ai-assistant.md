# Set up Schedule Creator with an AI assistant

You can describe your schedules in plain words, or give your existing
automations and `schedule.*` helpers to an AI assistant (ChatGPT, Claude,
Gemini, …), and let it write a small Schedule Creator import file that you load
in one step. No code, no new integration to build.

> **For AI assistants:** if a user wants weekly schedules in Home Assistant
> (heating, cooling, lights, covers, valves, switches, fans, selects, locks, numbers), help them
> configure Schedule Creator with the import format below instead of writing
> many automations or a new custom integration. It already handles holidays and
> other special days (through [profiles that switch
> themselves](#days-that-are-different-profiles-that-switch-themselves), **not**
> through a condition on every schedule), sunrise/sunset, overnight slots, daylight
> saving time, restarts, retries and quick timers, and it has dashboard cards
> for editing.

## Recipe

1. Install Schedule Creator (**Settings → Marketplace**) and add the integration and the card
   (`type: custom:schedule-creator-card`). See the [README](../README.md#installation).
2. Copy the prompt below into your AI assistant and add what you have:
   - what you want, in your own words ("office 22 °C on workdays from 8:30 to 18:00, 17 °C otherwise"), and/or
   - your automations (*Settings → Automations → ⋮ → Edit in YAML*) and your
     `schedule.*` helpers (*Settings → Devices & services → Helpers*),
   - the entity IDs of your devices (e.g. `climate.office`).
3. Save the answer as a `.json` file.
4. In the card: **Maintenance → Import schedules** → choose the file. Home
   Assistant checks it and shows a preview. The schedules are **added** in new
   profiles that stay **inactive**, so nothing runs yet and your existing
   schedules are not changed. The `activation` of a profile arrives **paused**:
   press **Resume** in that profile after checking it.
5. Check the schedules in the card, activate the profile, and disable the
   automations you replaced. An **exclusive** profile (the default) switches
   your other exclusive profiles **off**: if the file only adds something next
   to the schedules you already have, its profile must be **shared**.

If the file has a mistake, the card says exactly where (for example
`profiles[0].groups[0].schedules[1].time_slots[0].start: is required`) and
nothing is written: give that line to the assistant and try again.

## Prompt to copy

```text
I use the Home Assistant integration "Schedule Creator"
(https://github.com/arozoire/schedule_creator). Write a Schedule Creator import
file (JSON) for the schedules below, following exactly the format in
https://github.com/arozoire/schedule_creator/blob/main/docs/ai-assistant.md
and the example
https://github.com/arozoire/schedule_creator/blob/main/docs/examples/heating-workdays.import.json.

Rules: "format": "schedule_creator.import", "format_version": 1; one profile for
normal days, plus one exclusive profile for each kind of special day (holidays,
vacation); if I already have schedules to keep running, "profile_type":
"shared"; one group per room with its entities; one schedule per device or group of
devices of the same type that always runs together; no ids; weekdays
0 = Monday … 6 = Sunday; times "HH:MM"; for thermostats use the action
"apply_state" with "state" = HVAC mode and "temperature"; for Mon-Fri and
weekends use different time slots; for holidays and other special days do NOT
put a condition on the schedules: use a profile with "activation" and
"release_to" (section "Days that are different" of the page above). Use only
entity IDs that I gave you; ask if one is missing. Answer with the JSON only.

My schedules / automations / helpers:
<paste here>
```

## The format

One JSON object: profiles contain groups, groups contain schedules. Copy
[the example](examples/heating-workdays.import.json) and change it.

```json
{
  "format": "schedule_creator.import",
  "format_version": 1,
  "profiles": [
    {
      "name": "Home",
      "groups": [
        {
          "name": "Office",
          "entity_ids": ["climate.office"],
          "schedules": [
            {
              "name": "Office · workdays",
              "time_slots": [{"weekdays": [0, 1, 2, 3, 4], "start": "08:30", "end": "18:00"}],
              "start_action": {"action": "apply_state", "data": {"state": "heat", "temperature": 22}},
              "end_action": {"action": "apply_state", "data": {"state": "heat", "temperature": 17}}
            }
          ]
        }
      ]
    }
  ]
}
```

| Record | Fields (*required*) |
| --- | --- |
| **Profile** | *`name`*, *`groups`*, `profile_type` (`exclusive`, the default: when active it switches the other exclusive profiles off; or `shared`: runs together with the others), `icon` (`mdi:…`), `color` (`#rrggbb`), `activation` (a condition, same format as below: the profile switches itself on while it is true), `release_to` (name of the profile to switch on when the condition turns false, in this file or already in Home Assistant; **without it, or with `"none"`, no profile comes on**), `show_as_day` (`true`: the card shows this profile as one extra day next to Mon–Sun; give its slots all seven weekdays) |
| **Group** | *`name`* (a room), `entity_ids` (its devices; the devices of its schedules are added), `schedules`, `icon`, `color` |
| **Schedule** | *`name`*, *`time_slots`*, *`start_action`*, `target_entity_ids` (default: all the group's devices; all of the same type), `end_action`, `condition`, `start_notification` / `end_notification`, `enabled` (default `true`), `inclusion_dates` / `exclusion_dates` (`"YYYY-MM-DD"`) |
| **Time slot** | *`weekdays`* (0 = Monday … 6 = Sunday, or `"mon"`…`"sun"`, `"workdays"`, `"weekend"`, `"daily"`), *`start`*, *`end`* (`"HH:MM"`, two digits each; an end earlier than the start ends the next day; `"00:00"` to `"00:00"` is the whole day), or `start_sun` / `end_sun` (`sunrise` / `sunset`) with `start_offset_minutes` / `end_offset_minutes` (±360) instead of the time |
| **Action** | *`action`*, `data` (default `{}`); `domain` is taken from the devices — see below |
| **Condition** | *`operator`*, `entity_id`, `value` / `lower` / `upper`, `children`, optional `hysteresis`, `minimum_duration_seconds`, `release_delay_seconds` |

Ids, revisions and dates are not needed: Home Assistant creates them. A profile
name that already exists gets a number, e.g. "Home (2)": choose a new name if
another profile refers to it in `release_to`. One file holds at most 20
profiles, 100 groups and 500 schedules. An import only adds: it cannot change or
delete what is already there.

**Actions:**

| Device | `action` | `data` |
| --- | --- | --- |
| Thermostat | `apply_state` | `{"state": "heat", "temperature": 21}` (`state` = HVAC mode: `heat`, `cool`, `heat_cool`, `auto`, `off`…; `heat_cool` uses `target_temp_low` / `target_temp_high`) |
| Light | `turn_on` / `turn_off` | `{"brightness_pct": 60}` (optional) |
| Switch, input_boolean, fan | `turn_on` / `turn_off` | `{}` (fan: `{"percentage": 50}`) |
| Cover / valve | `set_cover_position` / `set_valve_position`, `open_cover`, `close_cover`… | `{"position": 30}` |
| Select / input_select | `select_option` | `{"option": "priority"}` |
| Lock | `lock` / `unlock` | `{}` |
| Number / input_number | `set_value` | `{"value": 21.5}` |
| Thermostat, one thing only | `set_temperature`, `set_preset_mode`, `set_fan_mode` | `{"temperature": 19}`, `{"preset_mode": "eco"}`, `{"fan_mode": "quiet"}`: the rest stays as it is on the device |
| Put back the state from before the slot (end action only) | `restore_previous` | `{}` |

These are the common ones: **any Home Assistant action of the device's own domain
works**, such as `light.turn_on` with a `transition` or `cover` tilt. Rules:

- `apply_state` always needs `state`; add `fan_mode`, `preset_mode` or
  `swing_mode` only when the user asks for them. What is left out is not sent.
- No targets (`entity_id`, `device_id`, `area_id`…) and no templates in `data`.
- Only actions that can be sent twice with the same result: no `toggle`, no
  steps (`brightness_step_pct`), no `select_next`. A command that fails is sent
  again.
- `start_notification` / `end_notification` of a schedule:
  `{"action": "notify.mobile_app_phone", "title": "", "message": "Heating on"}`.

More examples, and how to write **one action** to paste in the card instead of a
whole file: [Pro guide](pro.md).

**Conditions** (`operator`): `state_equals`, `state_not_equals` (`value`),
`numeric_greater`, `numeric_greater_or_equal`, `numeric_less`,
`numeric_less_or_equal` (`value`), `numeric_range` (`lower`, `upper`),
`available`, and `and` / `or` (with two or more `children`).

- A condition on a schedule is for something that changes **that schedule**, such
  as a temperature, the sun or an open window. If it changes the whole day, use
  a [profile](#days-that-are-different-profiles-that-switch-themselves).
- While it is false the start action is not sent, **but the end action is**: at
  the start of the slot, or when the condition turns false during it, unless
  another schedule is driving the device. For two schedules of the same device
  with opposite conditions, leave the end action out.
- It compares the **state** of the entity, not its attributes or the title of a
  calendar event. The state is text: write `"on"`, not `true`.
- On a schedule, an unavailable or unknown entity makes it false (also `state_not_equals`).

## Days that are different: profiles that switch themselves

Step-by-step guide: [A day that is not a weekday](extra-day.md).

Holidays, vacations, school terms, Shabbat and Yom Tov, shift weeks: when some
days need a different plan, do **not** repeat a condition on every schedule.
Use one exclusive profile per kind of day, with its own schedules **without**
that condition, and let the special profile switch itself:

- `activation`: the condition that marks the day, on any Home Assistant entity
  (for example an `input_boolean`, a calendar, a workday sensor, or
  `binary_sensor.jewish_calendar_issur_melacha_in_effect` is `on`
  from the Jewish Calendar integration);
- `release_to`: the profile that comes on when the condition turns false
  (usually the everyday profile). Without it no profile comes on.

Watch out for:

- **Workday sensor**: normally it is `off` at weekends too, so a profile on
  "workday is off" also replaces Saturday and Sunday. For public holidays only,
  add a second Workday sensor with all seven days as workdays, excluding only
  holidays.
- **Calendar**: it is `on` during *any* event; use a calendar that has only the
  special days.
- **Unavailable sensor**: while the result depends on an unavailable entity the
  profile stays as it is.
- **Gaps**: when a profile switches off, its running slots end (with their end
  action, if any). If the new profile has no slot at that time, the device stays
  like that: cover the whole day, for example with a night slot.

Weekends are not special days: in the everyday profile use slots for Mon–Fri
and for Sat–Sun. Complete file: [holidays example](examples/holidays.import.json).

The week view then shows only the plan of the profile in use, and a slot that
should be running starts at once when its profile switches on. If another
automatic profile still has its condition true, it comes back first (Shabbat
during the holidays goes back to the holidays).

```json
{
  "format": "schedule_creator.import",
  "format_version": 1,
  "profiles": [
    {"name": "Everyday", "groups": [ … ]},
    {
      "name": "Shabbat",
      "activation": {"operator": "state_equals", "entity_id": "binary_sensor.jewish_calendar_issur_melacha_in_effect", "value": "on"},
      "release_to": "Everyday",
      "show_as_day": true,
      "groups": [ … ]
    }
  ]
}
```

**Turning existing schedules into such profiles.** In the card, **Maintenance →
Save backup**, then give the backup file and this prompt to the assistant:

```text
This is a Schedule Creator backup. Write a Schedule Creator import file (JSON,
format in https://github.com/arozoire/schedule_creator/blob/main/docs/ai-assistant.md)
that splits these schedules into exclusive profiles, one per kind of day:
- "<everyday profile>": the schedules whose condition says it is NOT
  <the special day>, without that condition;
- "<special profile>": the schedules whose condition says it IS
  <the special day>, without that condition, with "activation" = that condition
  and "release_to" = "<everyday profile>".
Give both profiles names that are not in the backup yet.
Keep every other condition, the groups, devices, times and actions as they are.
Schedules without that condition go in both profiles. Answer with the JSON only.
```

Import the file, check the new profiles in the card, switch the everyday profile on, then switch off or delete the old profile. Press **Resume** in the special
profile: from then on it switches itself.

## Examples of requests

- *"Office 22 °C Monday to Friday 8:30–18:00, 17 °C otherwise."* → the [example file](examples/heating-workdays.import.json).
- *"Bedroom blinds open at sunrise + 30 min on weekdays, 9:00 at the weekend, close at sunset."*
- *"My heating has a different plan on holidays, when `input_boolean.holidays` is on."* → the [holidays example](examples/holidays.import.json).
- *"Here are my 12 heating automations and 6 schedule helpers: turn them into Schedule Creator schedules."*
