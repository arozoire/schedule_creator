"""Duplicate a profile; switch a profile on and off by its own condition."""

from types import SimpleNamespace

from homeassistant import config_entries

from custom_components.schedule_creator.const import DOMAIN
from custom_components.schedule_creator.models import ConditionOperator
from custom_components.schedule_creator.profile_activation import (
    is_known,
    wanted_change,
)

FLAG = "input_boolean.shabbat"
HOLIDAY = "input_boolean.ferie"


def _condition(value="on", entity_id=FLAG):
    return {
        "operator": "state_equals",
        "entity_id": entity_id,
        "value": value,
        "lower": None,
        "upper": None,
        "children": [],
        "minimum_duration_seconds": None,
        "hysteresis": None,
    }


class _Admin:
    def __init__(self, hass, client):
        self.hass, self.client = hass, client

    @property
    def config(self):
        entry = self.hass.config_entries.async_entries(DOMAIN)[0]
        return entry.runtime_data.storage.config.data

    async def request(self, payload):
        payload = {"expected_revision": self.config.revision, **payload}
        await self.client.send_json_auto_id(payload)
        response = await self.client.receive_json(timeout=5)
        assert response["success"], response
        await self.hass.async_block_till_done()
        return response["result"]

    async def profile(self, name, profile_type="exclusive", **extra):
        result = await self.request(
            {
                "type": "schedule_creator/profile/create",
                "name": name,
                "profile_type": profile_type,
                **extra,
            }
        )
        return result["profile"]["id"]

    async def switch_on(self, profile_id):
        await self.request(
            {
                "type": "schedule_creator/profile/set_active",
                "profile_id": profile_id,
                "active": True,
            }
        )

    def active(self):
        names = {profile.id: profile.name for profile in self.config.profiles}
        return sorted(names[item] for item in self.config.active_profile_ids)

    async def flag(self, value, entity_id=FLAG):
        self.hass.states.async_set(entity_id, value)
        await self.hass.async_block_till_done()


async def _admin(hass, hass_ws_client):
    hass.states.async_set(FLAG, "off")
    hass.states.async_set(HOLIDAY, "off")
    hass.states.async_set("climate.floor", "heat", {"hvac_modes": ["heat", "off"]})
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}
    )
    await hass.config_entries.flow.async_configure(result["flow_id"], {})
    await hass.async_block_till_done()
    return _Admin(hass, await hass_ws_client(hass))


async def test_duplicate_copies_groups_and_schedules(hass, hass_ws_client):
    """The copy is switched off, at the end, with new ids everywhere."""
    admin = await _admin(hass, hass_ws_client)
    source = await admin.profile("Normale")
    await admin.request(
        {
            "type": "schedule_creator/profile/set_active",
            "profile_id": source,
            "active": True,
        }
    )
    group = await admin.request(
        {
            "type": "schedule_creator/group/create",
            "profile_id": source,
            "name": "Piano terra",
            "entity_ids": ["climate.floor"],
        }
    )
    await admin.request(
        {
            "type": "schedule_creator/schedule/create",
            "profile_id": source,
            "group_id": group["group"]["id"],
            "name": "Giorno",
            "enabled": True,
            "target_entity_ids": ["climate.floor"],
            "time_slots": [{"weekdays": [0, 1, 2], "start": "07:00", "end": "22:00"}],
            "start_action": {
                "domain": "climate",
                "action": "apply_state",
                "data": {"state": "heat", "temperature": 21, "id": "kept"},
            },
            "end_action": None,
            "condition": _condition(),
        }
    )
    result = await admin.request(
        {
            "type": "schedule_creator/profile/duplicate",
            "profile_id": source,
            "name": "Normale (copia)",
        }
    )
    copy = result["profile"]
    assert copy["name"] == "Normale (copia)"
    assert copy["active"] is False
    assert copy["order"] == 1
    config = admin.config
    groups = [item for item in config.groups if item.profile_id == copy["id"]]
    schedules = [item for item in config.schedules if item.profile_id == copy["id"]]
    original = next(item for item in config.schedules if item.profile_id == source)
    assert [item.name for item in groups] == ["Piano terra"]
    assert groups[0].id != group["group"]["id"]
    assert [item.name for item in schedules] == ["Giorno"]
    assert schedules[0].group_id == groups[0].id
    assert schedules[0].id != original.id
    assert schedules[0].time_slots[0].id != original.time_slots[0].id
    assert schedules[0].condition.id != original.condition.id
    assert schedules[0].start_action.data == original.start_action.data
    assert admin.active() == ["Normale"]


async def test_condition_switches_profile_and_gives_back(hass, hass_ws_client):
    """Shabbat on while the flag is on; the chosen Normale comes on after."""
    admin = await _admin(hass, hass_ws_client)
    normale = await admin.profile("Normale")
    await admin.request(
        {
            "type": "schedule_creator/profile/set_active",
            "profile_id": normale,
            "active": True,
        }
    )
    await admin.profile("Shabbat", activation=_condition(), release_to=normale)
    assert admin.active() == ["Normale"]
    await admin.flag("on")
    assert admin.active() == ["Shabbat"]
    await admin.flag("off")
    assert admin.active() == ["Normale"]
    await admin.flag("on")
    assert admin.active() == ["Shabbat"]


async def test_hand_switch_wins_until_the_condition_changes(hass, hass_ws_client):
    """Away switched on by hand during Shabbat stays when the flag goes off."""
    admin = await _admin(hass, hass_ws_client)
    normale = await admin.profile("Normale")
    away = await admin.profile("Away")
    await admin.request(
        {
            "type": "schedule_creator/profile/set_active",
            "profile_id": normale,
            "active": True,
        }
    )
    await admin.profile("Shabbat", activation=_condition())
    await admin.flag("on")
    await admin.request(
        {
            "type": "schedule_creator/profile/set_active",
            "profile_id": away,
            "active": True,
        }
    )
    assert admin.active() == ["Away"]
    await admin.flag("off")
    assert admin.active() == ["Away"]


async def test_condition_already_true_when_saved(hass, hass_ws_client):
    """Adding the condition while it is true switches the profile on at once."""
    admin = await _admin(hass, hass_ws_client)
    shabbat = await admin.profile("Shabbat")
    await admin.flag("on")
    await admin.request(
        {
            "type": "schedule_creator/profile/update",
            "profile_id": shabbat,
            "activation": _condition(),
            "show_as_day": True,
        }
    )
    assert admin.active() == ["Shabbat"]
    assert admin.config.profiles[0].show_as_day is True
    await admin.request(
        {
            "type": "schedule_creator/profile/update",
            "profile_id": shabbat,
            "activation": None,
        }
    )
    await admin.flag("off")
    assert admin.active() == ["Shabbat"]


def test_wanted_change_rules():
    """First evaluation follows a true condition; later only changes act."""
    on = SimpleNamespace(active=True, restore_profile_ids=())
    by_hand = SimpleNamespace(active=True, restore_profile_ids=None)
    off = SimpleNamespace(active=False, restore_profile_ids=None)
    assert wanted_change(off, True, None) is True
    assert wanted_change(on, False, None) is False
    assert wanted_change(by_hand, False, None) is None
    assert wanted_change(off, True, True) is None
    assert wanted_change(by_hand, False, True) is False
    assert wanted_change(off, False, True) is None


async def test_ended_automatic_profile_is_skipped(hass, hass_ws_client):
    """Holidays end during Shabbat: Normale comes on, not the holidays."""
    admin = await _admin(hass, hass_ws_client)
    normale = await admin.profile("Normale")
    await admin.switch_on(normale)
    await admin.profile(
        "Ferie", activation=_condition(entity_id=HOLIDAY), release_to=normale
    )
    await admin.profile("Shabbat", activation=_condition(), release_to=normale)
    await admin.flag("on", HOLIDAY)
    assert admin.active() == ["Ferie"]
    await admin.flag("on")
    assert admin.active() == ["Shabbat"]
    await admin.flag("off", HOLIDAY)
    assert admin.active() == ["Shabbat"]
    await admin.flag("off")
    assert admin.active() == ["Normale"]


async def test_automatic_profiles_nest(hass, hass_ws_client):
    """Shabbat during the holidays: the holidays (still true) come back first."""
    admin = await _admin(hass, hass_ws_client)
    normale = await admin.profile("Normale")
    await admin.switch_on(normale)
    await admin.profile(
        "Ferie", activation=_condition(entity_id=HOLIDAY), release_to=normale
    )
    await admin.profile("Shabbat", activation=_condition(), release_to=normale)
    await admin.flag("on", HOLIDAY)
    await admin.flag("on")
    await admin.flag("off")
    assert admin.active() == ["Ferie"]
    await admin.flag("off", HOLIDAY)
    assert admin.active() == ["Normale"]


async def test_release_to_a_chosen_profile(hass, hass_ws_client):
    """The chosen profile comes on, even after a hand switch-on of Shabbat."""
    admin = await _admin(hass, hass_ws_client)
    away = await admin.profile("Away")
    await admin.switch_on(await admin.profile("Normale"))
    shabbat = await admin.profile("Shabbat", activation=_condition(), release_to=away)
    await admin.switch_on(shabbat)
    await admin.flag("on")
    await admin.flag("off")
    assert admin.active() == ["Away"]


async def test_release_to_nothing(hass, hass_ws_client):
    """"No profile" (null, or "none" from older clients): nothing comes on."""
    admin = await _admin(hass, hass_ws_client)
    await admin.switch_on(await admin.profile("Normale"))
    await admin.profile("Shabbat", activation=_condition())
    await admin.profile(
        "Ferie", activation=_condition(entity_id=HOLIDAY), release_to="none"
    )
    await admin.flag("on")
    await admin.flag("off")
    assert admin.active() == []
    await admin.flag("on", HOLIDAY)
    await admin.flag("off", HOLIDAY)
    assert admin.active() == []


async def test_shared_automatic_profile_leaves_the_others(hass, hass_ws_client):
    """A shared profile only switches itself."""
    admin = await _admin(hass, hass_ws_client)
    await admin.switch_on(await admin.profile("Normale"))
    await admin.profile("Luci", "shared", activation=_condition())
    await admin.flag("on")
    assert admin.active() == ["Luci", "Normale"]
    await admin.flag("off")
    assert admin.active() == ["Normale"]


async def test_unavailable_sensor_leaves_the_profile(hass, hass_ws_client):
    """The sensor going away and coming back switches nothing."""
    admin = await _admin(hass, hass_ws_client)
    normale = await admin.profile("Normale")
    await admin.switch_on(normale)
    await admin.profile("Shabbat", activation=_condition(), release_to=normale)
    await admin.flag("on")
    assert admin.active() == ["Shabbat"]
    revision = admin.config.revision
    for state in ("unavailable", "unknown", "on"):
        await admin.flag(state)
        assert admin.active() == ["Shabbat"]
    hass.states.async_remove(FLAG)
    await hass.async_block_till_done()
    await admin.flag("on")
    assert admin.config.revision == revision
    await admin.flag("unavailable")
    await admin.flag("off")  # ended meanwhile
    assert admin.active() == ["Normale"]


async def test_restart_with_an_unavailable_sensor(hass, hass_ws_client):
    """After a reload the profile waits for the sensor."""
    admin = await _admin(hass, hass_ws_client)
    normale = await admin.profile("Normale")
    await admin.switch_on(normale)
    await admin.profile("Shabbat", activation=_condition(), release_to=normale)
    await admin.flag("on")
    hass.states.async_set(FLAG, "unavailable")
    entry = hass.config_entries.async_entries(DOMAIN)[0]
    assert await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    assert admin.active() == ["Shabbat"]
    await admin.flag("off")
    assert admin.active() == ["Normale"]


async def test_paused_activation_waits_for_the_user(hass, hass_ws_client):
    """Restored and imported profiles do nothing until resumed."""
    admin = await _admin(hass, hass_ws_client)
    normale = await admin.profile("Normale")
    shabbat = await admin.profile(
        "Shabbat", activation=_condition(), release_to=normale
    )
    await admin.flag("on")
    assert admin.active() == ["Shabbat"]
    await admin.client.send_json_auto_id({"type": "schedule_creator/backup/export"})
    backup = (await admin.client.receive_json(timeout=5))["result"]
    await admin.request({"type": "schedule_creator/backup/import", "backup": backup})
    assert admin.active() == []
    restored = next(item for item in admin.config.profiles if item.id == shabbat)
    assert restored.activation_paused is True
    await admin.flag("off")
    await admin.flag("on")
    assert admin.active() == []
    await admin.switch_on(normale)
    await admin.request(
        {
            "type": "schedule_creator/profile/update",
            "profile_id": shabbat,
            "activation_paused": False,
        }
    )
    assert admin.active() == ["Shabbat"]
    await admin.request(
        {
            "type": "schedule_creator/profile/update",
            "profile_id": shabbat,
            "activation_paused": True,
        }
    )
    await admin.flag("off")
    assert admin.active() == ["Shabbat"]


async def test_saving_the_same_condition_changes_nothing(hass, hass_ws_client):
    """Renaming during Shabbat does not undo a profile chosen by hand."""
    admin = await _admin(hass, hass_ws_client)
    away = await admin.profile("Away")
    shabbat = await admin.profile("Shabbat", activation=_condition())
    await admin.flag("on")
    await admin.switch_on(away)
    await admin.request(
        {
            "type": "schedule_creator/profile/update",
            "profile_id": shabbat,
            "name": "Shabbat / Yom Tov",
            "activation": _condition(),
        }
    )
    assert admin.active() == ["Away"]


def test_result_known_despite_an_unavailable_entity():
    """Only a result that depends on the missing entity is unknown."""

    def leaf(item, operator=ConditionOperator.STATE_EQUALS):
        return SimpleNamespace(id=item, entity_id=item, operator=operator, children=())

    def group(operator):
        return SimpleNamespace(
            id="g", entity_id=None, operator=operator, children=(leaf("a"), leaf("b"))
        )

    missing = {"a": None, "b": "on"}
    both = group(ConditionOperator.AND)
    either = group(ConditionOperator.OR)
    assert is_known(both, missing, {"a": False, "b": False})
    assert not is_known(both, missing, {"a": False, "b": True})
    assert is_known(either, missing, {"a": False, "b": True})
    assert not is_known(either, missing, {"a": False, "b": False})
    assert not is_known(leaf("a"), missing, {"a": False})
    assert is_known(leaf("a", ConditionOperator.AVAILABLE), missing, {"a": False})
