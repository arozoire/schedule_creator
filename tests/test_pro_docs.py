"""The examples of docs/pro.md must be accepted: people and AIs copy them."""

import json
import re
from datetime import UTC, datetime
from importlib import import_module
from pathlib import Path
from typing import Any

import pytest
from homeassistant.util.yaml import load_yaml_dict

from custom_components.schedule_creator.file_import import imported_file_config
from custom_components.schedule_creator.models import IntegrationConfig

ROOT = Path(__file__).parents[1]
EMPTY = {
    "schema_version": 1,
    "revision": 1,
    "profiles": [],
    "active_profile_ids": [],
    "groups": [],
    "schedules": [],
    "settings": {"timezone_source": "home_assistant"},
    "migration_metadata": {"source": None},
    "updated_at": "2026-01-01T00:00:00Z",
}

EXAMPLES = [
    json.loads(block)
    for block in re.findall(
        r"```json\r?\n(.*?)```",
        (ROOT / "docs" / "pro.md").read_text(encoding="utf-8"),
        re.DOTALL,
    )
]
ACTIONS = [item for item in EXAMPLES if "action" in item]
CONFIGS = [item for item in EXAMPLES if "action" not in item]
CONFIG_KEYS = {"time_slots", "condition", "start_notification", "end_notification"}


def _import(schedule: dict[str, Any], entity_id: str) -> None:
    group = {
        "name": "Room",
        "entity_ids": [entity_id],
        "schedules": [
            {
                "name": "Example",
                "time_slots": [{"weekdays": [0], "start": "08:00", "end": "09:00"}],
                **schedule,
            }
        ],
    }
    document = {
        "format": "schedule_creator.import",
        "format_version": 1,
        "profiles": [{"name": "Home", "groups": [group]}],
    }
    imported_file_config(
        IntegrationConfig.from_dict(EMPTY), document, datetime.now(UTC)
    )


def _fields(fields: dict[str, Any]) -> set[str]:
    """Names of the fields of an action, those in sections included."""

    names: set[str] = set()
    for name, field in fields.items():
        if isinstance(field, dict) and "fields" in field:
            names |= _fields(field["fields"])
        else:
            names.add(name)
    return names


def test_the_page_has_examples() -> None:
    """Both boxes are shown."""
    assert len(ACTIONS) >= 10
    assert len(CONFIGS) >= 4


@pytest.mark.parametrize("action", ACTIONS, ids=lambda item: item["action"])
def test_action_examples(action: dict[str, Any]) -> None:
    """Every action is valid here and exists in Home Assistant."""
    assert set(action) == {"domain", "action", "data"}
    _import({"start_action": action}, f"{action['domain']}.example")
    if action["action"] == "apply_state":
        return
    module = import_module(f"homeassistant.components.{action['domain']}")
    assert module.__file__ is not None
    services = load_yaml_dict(str(Path(module.__file__).parent / "services.yaml"))
    assert action["action"] in services
    service = services[action["action"]] or {}
    assert set(action["data"]) <= _fields(service.get("fields") or {})


@pytest.mark.parametrize("config", CONFIGS, ids=lambda item: "-".join(item))
def test_configuration_examples(config: dict[str, Any]) -> None:
    """Every example of the second box is valid."""
    assert set(config) <= CONFIG_KEYS
    action = {"domain": "switch", "action": "turn_on", "data": {}}
    _import({"start_action": action, **config}, "switch.example")
