# A day that is not a weekday (Shabbos, holidays, vacation)

How to add a "day 8" next to Monday–Sunday: a day with its own schedule, that
applies whenever a condition is true, whatever the weekday. Needs Schedule
Creator **0.9.0** or later.

This page is written so that you can give it to your AI assistant and let it
guide you.

## Prompt to copy

```text
Read https://github.com/arozoire/schedule_creator/blob/main/docs/extra-day.md
and guide me, one step at a time, waiting for my answer after each step, to add
an extra day to Schedule Creator in Home Assistant.
My special day is: <for example Shabbos / Yom Tov>
The entity that tells when it applies: <for example
binary_sensor.jewish_calendar_issur_melacha_in_effect is on>
My schedules are attached (Maintenance → Save backup): <attach the file>
```

## For the assistant: how it works

- The special day is a **profile** with an **activation condition**. While the
  condition is true the profile is active, otherwise it is not.
- Both the everyday profile and the special profile are **exclusive**: only one
  is active, so the special day replaces the normal one. When the condition
  turns false, the profile in `release_to` (the everyday one) comes back.
- **"Show as an extra day"** (`show_as_day`) is only a display choice, off by
  default: in the everyday profile's week, the special profile is then one more
  column or row after Sunday.
- The condition is written once, on the profile. Its schedules do not need it,
  and neither do the everyday ones (no "is it not Shabbos?" either).
- Its slots use **all seven weekdays**, so the weekday does not matter.

Ask for, or find in the backup: the entity that marks the day and its value,
the devices, and what they must do on that day. Do not invent entity IDs. Do
not write automations: they are not needed.

There are two ways. Few schedules: guide the user **by hand**. Many schedules
that already exist: write an **import file**.

## By hand

Everything is in the main card (`type: custom:schedule-creator-card`), as an
administrator.

1. Open **Manage profiles and groups**, select the everyday profile at the top
   and choose **Edit profile**: **Type** must be **Exclusive**. Save.
2. Choose **Duplicate profile**. A copy appears, switched off: select it, choose
   **Edit profile** and rename it, for example *Shabbos / Yom Tov*.
3. In the same editor, under **Automatic activation**, press **+ Condition** and
   enter the entity and its value (for example
   `binary_sensor.jewish_calendar_issur_melacha_in_effect` is *On / Yes*).
4. Under **When the condition turns false, switch on**, choose the everyday
   profile.
5. Tick **Show as an extra day, next to Mon–Sun** (it appears once there is a
   condition). Save.
6. Still in the special profile: delete the schedules that are only for normal
   days, change the others to the plan of the special day, and remove from them
   the condition about the special day. Leave every slot on all weekdays.
7. Back in the everyday profile: delete the schedules that are only for the
   special day and remove the condition about it from the others. Make sure the
   everyday profile is active.

**Check:** the everyday profile's week shows an extra column or row with the
name of the special day. When the condition turns true the special profile
becomes active by itself.

## With an import file

Write one JSON file, following
[this tested example](examples/extra-day.import.json) and the format in
[ai-assistant.md](ai-assistant.md#the-format):

- an everyday profile: the schedules that run on normal days, without the
  condition about the special day;
- a special profile: the schedules of the special day, without that condition,
  with `activation`, `release_to` (the name of the everyday profile) and
  `show_as_day: true`;
- a schedule that today runs on both kinds of day goes in both profiles;
- keep all other conditions, devices, times and actions as they are;
- give both profiles names that do not exist yet in the backup: a name already
  in use gets a number when imported, and `release_to` could point to the old
  profile.

Then guide the user:

1. Keep the backup file: it can put everything back (**Restore backup**).
2. **Maintenance → Import schedules**, choose the file, read the preview, confirm.
   If there is an error, the card says which line: correct the file.
3. Check the new profiles in the card. Until now the old profile still runs.
4. Select the new everyday profile and **Activate profile**. If the old profile
   is still active, deactivate it.
5. Select the special profile and press **Resume**: imported automatic
   activations arrive paused (since 0.9.1).
6. When everything works, delete the old profile's schedules and groups, then
   the old profile.

## Good to know

- **Public holidays with the Workday sensor.** Normally it is off at weekends
  too. Use a second Workday sensor with all seven days as workdays, excluding
  only holidays: then it is off on holidays only.
- **A calendar** counts as on during any event: use one that has only the special
  days. Conditions read the state, not the title of the event.
- **No gaps.** When the day changes, the running slots of the old profile end
  (with their end action, if any) and the slots of the new one that should be
  running start. If the new profile has none at that time, the device stays as it
  is.
- **More than one kind of day.** Make one profile for each, for example *Erev*
  (the eve sensor is on **and** the Shabbos sensor is off) or *Vacation* (a
  calendar or an `input_boolean`). If another one's condition is still true when
  a special day ends, that one comes back first.
- **The hours around the start and the end.** A day that lasts 25 hours, such as
  Shabbos, has the same clock time twice: 16:30 on Friday evening and 16:30 on
  Saturday. A slot at that time runs on both. If they must differ, keep a
  condition on those slots, or use **Only on some weekdays** in the slot.
- **Future days are not drawn**: the card shows the plan of the special day, not
  the dates on which it will happen.
- **The extra day is on the main card only.** The other cards show the active
  profiles as a normal week.

## If something is wrong

| Problem | Check |
| --- | --- |
| No "Show as an extra day" choice | The profile has no activation condition yet, or the version is older than 0.9.0 (restart Home Assistant and reload the page after the update) |
| The extra column does not appear | The special profile has no schedule for the devices of the group on screen; select another group |
| The special profile does not switch on | If the profile says that its automatic activation is paused, press **Resume**. In **Developer tools → States**, the entity must have exactly the value in the condition; the profile reacts when it changes |
| Normal schedules also run on the special day | Both profiles must be **Exclusive** |
| No profile is active after the special day | Choose the everyday profile in **When the condition turns false, switch on** |
