"""A profile switched back on during a slot runs that slot again (#83)."""

from test_quick_timer_handover import _Home, _start

from custom_components.schedule_creator.const import DOMAIN


async def _profile(home, active):
    await home.hass.services.async_call(
        DOMAIN, "set_profile", {"profile": "Home", "active": active}, blocking=True
    )
    await home.hass.async_block_till_done()


async def test_reactivated_profile_resumes_the_running_slot(
    hass, hass_ws_client, freezer
):
    """Off mid-slot: end action; on again in the same slot: start action again."""
    home = _Home(hass, freezer, _start())
    await home.setup(hass_ws_client, [(1, 6, 20, 18)])
    await home.move(1)  # 17:00 slot starts
    assert home.calls == [20]
    await home.move(2)
    await _profile(home, False)  # 18:40 profile off: the slot ends early
    assert home.calls == [20, 18]
    await _profile(home, True)  # profile on again: the slot runs again
    assert home.calls == [20, 18, 20]
    await home.move(3)  # nothing duplicated by the next replanning
    assert home.calls == [20, 18, 20]
    await home.move(6)  # 20:30 the slot ends normally
    assert home.calls == [20, 18, 20, 18]


async def test_profile_switched_twice_in_the_same_slot(hass, hass_ws_client, freezer):
    """Each new activation in the slot gets its own run."""
    home = _Home(hass, freezer, _start())
    await home.setup(hass_ws_client, [(1, 6, 20, 18)])
    await home.move(1)
    for _ in range(2):
        await _profile(home, False)
        await _profile(home, True)
    assert home.calls == [20, 18, 20, 18, 20]


# A schedule switched off and on again during its slot (#104): the same as a
# profile, whether by the service or by the schedule's switch entity.


async def _schedule(home, enabled):
    await home.hass.services.async_call(
        DOMAIN, "set_schedule", {"schedule": "20 °C", "enabled": enabled}, blocking=True
    )
    await home.hass.async_block_till_done()


async def test_reenabled_schedule_applies_the_running_slot_at_once(
    hass, hass_ws_client, freezer
):
    """AC heats: schedule off (end action), then on again: the slot right away."""
    home = _Home(hass, freezer, _start())
    await home.setup(hass_ws_client, [(1, 6, 20, 18)])
    await home.move(1)
    assert home.calls == [20]
    await home.move(2)
    await _schedule(home, False)
    assert home.calls == [20, 18]
    # Meanwhile an automation puts the room on "away" by hand.
    hass.states.async_set("climate.floor", "heat", {"temperature": 12})
    await _schedule(home, True)
    assert home.calls == [20, 18, 20]
    assert hass.states.get("climate.floor").attributes["temperature"] == 20
    await home.move(3)
    assert home.calls == [20, 18, 20]
    await home.move(6)
    assert home.calls == [20, 18, 20, 18]


async def test_schedule_without_end_action_sends_nothing_when_disabled(
    hass, hass_ws_client, freezer
):
    """Without an end action, off sends nothing; on again sends the slot."""
    home = _Home(hass, freezer, _start())
    await home.setup(hass_ws_client, [(1, 6, 20, None)])
    await home.move(1)
    await _schedule(home, False)
    assert home.calls == [20]
    await _schedule(home, True)
    assert home.calls == [20, 20]


async def test_schedule_switch_entity_does_the_same(hass, hass_ws_client, freezer):
    """The switch of the schedule, as automations use it, behaves the same."""
    home = _Home(hass, freezer, _start())
    await home.setup(hass_ws_client, [(1, 6, 20, 18)])
    await home.move(1)
    switch = next(
        state.entity_id
        for state in hass.states.async_all("switch")
        if state.entity_id.startswith("switch.schedule_creator_schedule_")
    )
    for service in ("turn_off", "turn_on"):
        await hass.services.async_call(
            "switch", service, {"entity_id": switch}, blocking=True
        )
        await hass.async_block_till_done()
    assert home.calls == [20, 18, 20]


async def test_reenabled_after_the_slot_waits_for_the_next(
    hass, hass_ws_client, freezer
):
    """Enabled again after its slot ended: nothing is replayed."""
    home = _Home(hass, freezer, _start())
    await home.setup(hass_ws_client, [(1, 3, 20, 18), (5, 7, 21, 18)])
    await home.move(1)
    await _schedule(home, False)
    await home.move(4)
    await _schedule(home, True)
    assert home.calls == [20, 18]
    await home.move(5)  # the next schedule runs as planned
    assert home.calls == [20, 18, 21]
