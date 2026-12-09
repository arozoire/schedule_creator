"""Administrative profile mutations for Schedule Creator."""

from __future__ import annotations

from collections.abc import Callable, Mapping
from dataclasses import replace
from datetime import datetime
from typing import Any
from uuid import uuid4

import probatio as vol
from homeassistant.components.websocket_api.connection import ActiveConnection
from homeassistant.components.websocket_api.decorators import (
    async_response,
    require_admin,
    websocket_command,
)
from homeassistant.core import HomeAssistant

from .models import (
    RELEASE_NONE,
    ConditionNode,
    Group,
    IntegrationConfig,
    Profile,
    ProfileType,
    Schedule,
)
from .mutation_api import ConfigMutation, MutationClientError, async_mutate_config
from .schedule_api import _condition

_REVISION = vol.All(int, vol.Range(min=0))
_PROFILE_ID = vol.All(str, vol.Length(min=1))
_NAME = vol.All(str, vol.Length(min=1))
_PROFILE_TYPE = vol.In(tuple(item.value for item in ProfileType))
_OPTIONAL_TEXT = vol.Any(None, str)
_ORDER = vol.All(int, vol.Range(min=0))
_ACTIVATION = vol.Any(None, dict)
_RELEASE = vol.Any(None, str)


def _release_to(
    config: IntegrationConfig, profile_id: str, value: str | None
) -> str | None:
    """None (the replaced profiles), RELEASE_NONE, or another profile's id."""

    if value is None or value == RELEASE_NONE:
        return value
    if value == profile_id or all(item.id != value for item in config.profiles):
        raise MutationClientError("not_found", "Profile to switch on was not found.")
    return value


def _activation(value: object) -> ConditionNode | None:
    """A client condition tree with server-owned node ids, or None."""

    return None if value is None else ConditionNode.from_dict(_condition(value))


def _profile(config: IntegrationConfig, profile_id: str) -> Profile:
    try:
        return next(item for item in config.profiles if item.id == profile_id)
    except StopIteration as err:
        raise MutationClientError("not_found", "Profile was not found.") from err


def _replace_profile(
    config: IntegrationConfig, updated: Profile, now: datetime
) -> IntegrationConfig:
    profiles = tuple(
        updated
        if profile.id == updated.id
        else (
            replace(
                profile,
                active=False,
                restore_profile_ids=None,
                revision=profile.revision + 1,
                updated_at=max(profile.updated_at, now),
            )
            if updated.active
            and updated.profile_type is ProfileType.EXCLUSIVE
            and profile.active
            and profile.profile_type is ProfileType.EXCLUSIVE
            else profile
        )
        for profile in config.profiles
    )
    return replace(
        config,
        revision=config.revision + 1,
        profiles=profiles,
        active_profile_ids=tuple(
            profile.id for profile in profiles if profile.active
        ),
        updated_at=max(config.updated_at, now),
    )


async def _mutate(
    hass: HomeAssistant,
    connection: ActiveConnection,
    msg: dict[str, Any],
    mutation: Callable[[IntegrationConfig, datetime], IntegrationConfig],
    response: Callable[[IntegrationConfig], dict[str, Any]],
) -> None:
    await async_mutate_config(
        hass,
        connection,
        msg,
        mutation,
        response,
        invalid_message="Profile data is invalid.",
        internal_message="Unable to update Schedule Creator profiles.",
    )


@require_admin
@websocket_command(
    {
        vol.Required("type"): "schedule_creator/profile/create",
        vol.Required("expected_revision"): _REVISION,
        vol.Required("name"): _NAME,
        vol.Required("profile_type"): _PROFILE_TYPE,
        vol.Optional("icon", default=None): _OPTIONAL_TEXT,
        vol.Optional("color", default=None): _OPTIONAL_TEXT,
        vol.Optional("order", default=0): _ORDER,
        vol.Optional("activation", default=None): _ACTIVATION,
        vol.Optional("release_to", default=None): _RELEASE,
    }
)
@async_response
async def websocket_create_profile(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Create one inactive profile with a server-owned identity."""

    profile_id = str(uuid4())

    def mutation(config: IntegrationConfig, now: datetime) -> IntegrationConfig:
        profile = Profile(
            id=profile_id,
            revision=1,
            name=msg["name"],
            profile_type=ProfileType(msg["profile_type"]),
            active=False,
            icon=msg["icon"],
            color=msg["color"],
            order=msg["order"],
            created_at=now,
            updated_at=now,
            activation=_activation(msg["activation"]),
            release_to=_release_to(config, profile_id, msg["release_to"]),
        )
        return replace(
            config,
            revision=config.revision + 1,
            profiles=(*config.profiles, profile),
            updated_at=max(config.updated_at, now),
        )

    await _mutate(
        hass,
        connection,
        msg,
        mutation,
        lambda config: {
            "revision": config.revision,
            "profile": _profile(config, profile_id).to_dict(),
        },
    )


@require_admin
@websocket_command(
    {
        vol.Required("type"): "schedule_creator/profile/update",
        vol.Required("expected_revision"): _REVISION,
        vol.Required("profile_id"): _PROFILE_ID,
        vol.Optional("name"): _NAME,
        vol.Optional("profile_type"): _PROFILE_TYPE,
        vol.Optional("icon"): _OPTIONAL_TEXT,
        vol.Optional("color"): _OPTIONAL_TEXT,
        vol.Optional("order"): _ORDER,
        vol.Optional("activation"): _ACTIVATION,
        vol.Optional("release_to"): _RELEASE,
    }
)
@async_response
async def websocket_update_profile(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Update editable profile fields and advance its record revision."""

    editable = {"name", "profile_type", "icon", "color", "order"}

    def mutation(config: IntegrationConfig, now: datetime) -> IntegrationConfig:
        current = _profile(config, msg["profile_id"])
        changes = {key: msg[key] for key in editable if key in msg}
        if "profile_type" in changes:
            changes["profile_type"] = ProfileType(changes["profile_type"])
        if "activation" in msg:
            changes["activation"] = _activation(msg["activation"])
            if changes["activation"] is None:
                changes["restore_profile_ids"] = None
        if "release_to" in msg:
            changes["release_to"] = _release_to(
                config, current.id, msg["release_to"]
            )
        if not changes:
            raise ValueError("no profile fields supplied")
        updated = replace(
            current,
            **changes,
            revision=current.revision + 1,
            updated_at=max(current.updated_at, now),
        )
        return _replace_profile(config, updated, now)

    await _mutate(
        hass,
        connection,
        msg,
        mutation,
        lambda config: {
            "revision": config.revision,
            "profile": _profile(config, msg["profile_id"]).to_dict(),
        },
    )


@require_admin
@websocket_command(
    {
        vol.Required("type"): "schedule_creator/profile/delete",
        vol.Required("expected_revision"): _REVISION,
        vol.Required("profile_id"): _PROFILE_ID,
    }
)
@async_response
async def websocket_delete_profile(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Delete a profile only when no group or schedule still references it."""

    def mutation(config: IntegrationConfig, now: datetime) -> IntegrationConfig:
        profile_id = msg["profile_id"]
        _profile(config, profile_id)
        if any(item.profile_id == profile_id for item in config.groups) or any(
            item.profile_id == profile_id for item in config.schedules
        ):
            raise MutationClientError(
                "profile_in_use", "Profile still owns groups or schedules."
            )
        return replace(
            config,
            revision=config.revision + 1,
            profiles=tuple(item for item in config.profiles if item.id != profile_id),
            active_profile_ids=tuple(
                item for item in config.active_profile_ids if item != profile_id
            ),
            updated_at=max(config.updated_at, now),
        )

    await _mutate(
        hass,
        connection,
        msg,
        mutation,
        lambda config: {
            "revision": config.revision,
            "deleted_profile_id": msg["profile_id"],
        },
    )


def _switched(
    config: IntegrationConfig,
    now: datetime,
    wanted: Mapping[str, bool],
    restore: Mapping[str, tuple[str, ...] | None] | None = None,
    keep: frozenset[str] = frozenset(),
) -> IntegrationConfig:
    """Profiles switched on or off.

    A switched profile forgets what to restore, unless it is in ``keep``
    (switched by a condition: it still knows what it had replaced).
    """

    restore = restore or {}
    profiles: list[Profile] = []
    for profile in config.profiles:
        active = wanted.get(profile.id, profile.active)
        if active is profile.active and profile.id not in restore:
            profiles.append(profile)
            continue
        profiles.append(
            replace(
                profile,
                active=active,
                restore_profile_ids=(
                    restore[profile.id]
                    if profile.id in restore
                    else profile.restore_profile_ids
                    if profile.id in keep
                    else None
                ),
                revision=profile.revision + 1,
                updated_at=max(profile.updated_at, now),
            )
        )
    if tuple(profiles) == config.profiles:
        raise ValueError("profile already has requested active state")
    return replace(
        config,
        revision=config.revision + 1,
        profiles=tuple(profiles),
        active_profile_ids=tuple(profile.id for profile in profiles if profile.active),
        updated_at=max(config.updated_at, now),
    )


def _exclusive_others(config: IntegrationConfig, selected: Profile) -> list[str]:
    if selected.profile_type is not ProfileType.EXCLUSIVE:
        return []
    return [
        profile.id
        for profile in config.profiles
        if profile.id != selected.id
        and profile.active
        and profile.profile_type is ProfileType.EXCLUSIVE
    ]


def profile_activation(profile_id: str, wanted: bool) -> ConfigMutation:
    """Activate or deactivate a profile; exclusive profiles switch each other off."""

    def mutation(config: IntegrationConfig, now: datetime) -> IntegrationConfig:
        selected = _profile(config, profile_id)
        changes = {selected.id: wanted}
        if wanted:
            changes.update(dict.fromkeys(_exclusive_others(config, selected), False))
        if all(
            profile.active is changes.get(profile.id, profile.active)
            for profile in config.profiles
        ):
            raise ValueError("profile already has requested active state")
        return _switched(config, now, changes)

    return mutation


def _given_back(
    ids: tuple[str, ...],
    known: Mapping[str, Profile],
    false_ids: frozenset[str],
    seen: set[str],
) -> list[str]:
    """Exclusive profiles to bring back; an automatic one whose condition is
    already false hands over what it had replaced itself."""

    result: list[str] = []
    for item in ids:
        if item in seen or item not in known:
            continue
        seen.add(item)
        profile = known[item]
        if profile.activation is not None and item in false_ids:
            result += _given_back(
                profile.restore_profile_ids or (), known, false_ids, seen
            )
        elif profile.profile_type is ProfileType.EXCLUSIVE:
            result.append(item)
    return result


def profile_auto_activation(
    profile_id: str, wanted: bool, false_ids: frozenset[str] = frozenset()
) -> ConfigMutation:
    """Switch a profile by its activation condition.

    On: it remembers the exclusive profiles it switches off. Off: what its
    ``release_to`` says comes on, by default the profiles it had replaced
    (skipping automatic ones whose condition, in ``false_ids``, is false), unless
    another exclusive profile was switched on meanwhile.
    """

    def mutation(config: IntegrationConfig, now: datetime) -> IntegrationConfig:
        selected = _profile(config, profile_id)
        if selected.active is wanted:
            raise ValueError("profile already has requested active state")
        if wanted:
            others = _exclusive_others(config, selected)
            return _switched(
                config,
                now,
                {selected.id: True, **dict.fromkeys(others, False)},
                {selected.id: tuple(others)},
                frozenset(others),
            )
        changes = {selected.id: False}
        known = {profile.id: profile for profile in config.profiles}
        exclusive = selected.profile_type is ProfileType.EXCLUSIVE
        if exclusive and _exclusive_others(config, selected):
            return _switched(config, now, changes)  # chosen by hand meanwhile
        release = selected.release_to
        back: list[str] = []
        if release is not None and release != RELEASE_NONE:
            if release in known and release != selected.id:
                back = [release]
        elif release is None and exclusive:
            back = _given_back(
                selected.restore_profile_ids or (), known, false_ids, {selected.id}
            )
        changes.update(dict.fromkeys(back, True))
        return _switched(config, now, changes, keep=frozenset(back))

    return mutation


def _new_ids(value: Any) -> Any:
    """Copy of a record tree where every persisted record gets a new id."""

    if isinstance(value, list):
        return [_new_ids(item) for item in value]
    if not isinstance(value, dict):
        return value
    copied = {key: _new_ids(item) for key, item in value.items()}
    # Only records (with a schema version) own ids; action data is user data.
    if "schema_version" in copied and "id" in copied:
        copied["id"] = str(uuid4())
    return copied


def profile_duplication(profile_id: str, copy_id: str, name: str) -> ConfigMutation:
    """Copy a profile with its groups and schedules, switched off, at the end."""

    def mutation(config: IntegrationConfig, now: datetime) -> IntegrationConfig:
        source = _profile(config, profile_id)
        copy = replace(
            source,
            id=copy_id,
            name=name,
            active=False,
            activation=None,
            restore_profile_ids=None,
            release_to=None,
            order=max((item.order for item in config.profiles), default=0) + 1,
            revision=1,
            created_at=now,
            updated_at=now,
        )
        group_ids: dict[str, str] = {}
        groups: list[Group] = []
        for group in config.groups:
            if group.profile_id != source.id:
                continue
            group_ids[group.id] = str(uuid4())
            groups.append(
                replace(
                    group,
                    id=group_ids[group.id],
                    profile_id=copy_id,
                    revision=1,
                    created_at=now,
                    updated_at=now,
                )
            )
        schedules: list[Schedule] = []
        for schedule in config.schedules:
            if schedule.profile_id != source.id:
                continue
            data = _new_ids(schedule.to_dict())
            data.update(
                profile_id=copy_id,
                group_id=group_ids[schedule.group_id],
                revision=1,
            )
            schedules.append(
                replace(Schedule.from_dict(data), created_at=now, updated_at=now)
            )
        return replace(
            config,
            revision=config.revision + 1,
            profiles=(*config.profiles, copy),
            groups=(*config.groups, *groups),
            schedules=(*config.schedules, *schedules),
            updated_at=max(config.updated_at, now),
        )

    return mutation


@require_admin
@websocket_command(
    {
        vol.Required("type"): "schedule_creator/profile/duplicate",
        vol.Required("expected_revision"): _REVISION,
        vol.Required("profile_id"): _PROFILE_ID,
        vol.Required("name"): _NAME,
    }
)
@async_response
async def websocket_duplicate_profile(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Copy a profile, its groups and schedules into a new inactive profile."""

    copy_id = str(uuid4())
    await _mutate(
        hass,
        connection,
        msg,
        profile_duplication(msg["profile_id"], copy_id, msg["name"].strip()),
        lambda config: {
            "revision": config.revision,
            "profile": _profile(config, copy_id).to_dict(),
        },
    )


@require_admin
@websocket_command(
    {
        vol.Required("type"): "schedule_creator/profile/set_active",
        vol.Required("expected_revision"): _REVISION,
        vol.Required("profile_id"): _PROFILE_ID,
        vol.Required("active"): bool,
    }
)
@async_response
async def websocket_set_profile_active(
    hass: HomeAssistant, connection: ActiveConnection, msg: dict[str, Any]
) -> None:
    """Activate a profile, enforcing exclusivity among exclusive profiles."""

    mutation = profile_activation(msg["profile_id"], msg["active"])

    await _mutate(
        hass,
        connection,
        msg,
        mutation,
        lambda config: {
            "revision": config.revision,
            "profiles": [profile.to_dict() for profile in config.profiles],
            "active_profile_ids": list(config.active_profile_ids),
        },
    )


PROFILE_COMMANDS = (
    websocket_create_profile,
    websocket_update_profile,
    websocket_delete_profile,
    websocket_set_profile_active,
    websocket_duplicate_profile,
)
