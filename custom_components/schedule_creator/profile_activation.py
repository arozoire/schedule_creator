"""Profiles switched on and off by their own activation condition.

A profile with ``activation`` switches on when the condition turns true and
off when it turns false; then the profile chosen in ``release_to`` comes on
(see ``profile_auto_activation``).
Only changes of the condition act: a profile switched by hand stays as it is
until the condition changes again. While an entity is unavailable and the
result depends on it the profile stays as it is. A paused activation is
ignored. Evaluation memory (durations, hysteresis)
lives in memory only, like the schedule conditions.
"""

from __future__ import annotations

import logging
from collections.abc import Iterable, Mapping
from datetime import UTC, datetime
from typing import TYPE_CHECKING

from homeassistant.const import STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.core import callback
from homeassistant.helpers.event import (
    async_track_point_in_utc_time,
    async_track_state_change_event,
)

from .condition_runtime import condition_entity_ids
from .conditions import ConditionEvaluation, evaluate_condition
from .const import EVENT_CONFIG_UPDATED
from .models import ConditionNode, ConditionOperator, IntegrationConfig, Profile
from .mutation_api import MutationClientError, async_commit_config
from .profile_api import profile_auto_activation

if TYPE_CHECKING:
    from homeassistant.core import (
        CALLBACK_TYPE,
        Event,
        EventStateChangedData,
        HomeAssistant,
    )

    from .storage import ConfigRepository

_LOGGER = logging.getLogger(__name__)


def _states(hass: HomeAssistant, condition: ConditionNode) -> dict[str, str | None]:
    values: dict[str, str | None] = {}
    for entity_id in condition_entity_ids(condition):
        state = hass.states.get(entity_id)
        values[entity_id] = (
            None
            if state is None or state.state in {STATE_UNAVAILABLE, STATE_UNKNOWN}
            else state.state
        )
    return values


def is_known(
    node: ConditionNode,
    states: Mapping[str, str | None],
    results: Mapping[str, bool],
) -> bool:
    """Whether the result does not depend on an unavailable entity."""

    def value(item: ConditionNode) -> bool | None:
        if item.operator in {ConditionOperator.AND, ConditionOperator.OR}:
            decisive = item.operator is ConditionOperator.OR
            children = [value(child) for child in item.children]
            if decisive in children:
                return decisive
            return None if None in children else not decisive
        if (
            item.operator is not ConditionOperator.AVAILABLE
            and states.get(item.entity_id or "") is None
        ):
            return None
        return results[item.id]

    return value(node) is not None


def wanted_change(profile: Profile, result: bool, previous: bool | None) -> bool | None:
    """The active state to set now, or None to leave the profile alone.

    ``previous`` is None the first time (start-up, condition just edited): the
    profile follows a true condition, and a false one only switches it off when
    the condition had switched it on.
    """

    if previous is None:
        if result and not profile.active:
            return True
        if not result and profile.active and profile.restore_profile_ids is not None:
            return False
        return None
    if result == previous or result == profile.active:
        return None
    return result


class ProfileActivationCoordinator:
    """Follow the activation conditions of the profiles."""

    def __init__(self, hass: HomeAssistant, config: ConfigRepository) -> None:
        self._hass = hass
        self._config = config
        self._results: dict[str, bool] = {}
        self._evaluations: dict[str, ConditionEvaluation] = {}
        self._conditions: dict[str, ConditionNode] = {}
        self._unsubscribers: list[CALLBACK_TYPE] = []
        self._cancel_states: CALLBACK_TYPE | None = None
        self._cancel_deadline: CALLBACK_TYPE | None = None
        self._active = False

    @callback
    def start(self) -> None:
        """Evaluate now and follow state and configuration changes."""

        self._active = True
        self._unsubscribers.append(
            self._hass.bus.async_listen(EVENT_CONFIG_UPDATED, self._config_changed)
        )
        self._hass.async_create_task(self.async_refresh(datetime.now(UTC)))

    @callback
    def shutdown(self) -> None:
        """Stop every listener and forget the evaluation memory."""

        self._active = False
        for unsubscribe in self._unsubscribers:
            unsubscribe()
        self._unsubscribers.clear()
        self._cancel_listeners()
        self._results.clear()
        self._evaluations.clear()
        self._conditions.clear()

    def _cancel_listeners(self) -> None:
        if self._cancel_states is not None:
            self._cancel_states()
            self._cancel_states = None
        if self._cancel_deadline is not None:
            self._cancel_deadline()
            self._cancel_deadline = None

    @callback
    def _config_changed(self, _event: Event) -> None:
        self._hass.async_create_task(self.async_refresh(datetime.now(UTC)))

    async def _state_changed(self, event: Event[EventStateChangedData]) -> None:
        await self.async_refresh(event.time_fired.astimezone(UTC))

    async def _deadline(self, now: datetime) -> None:
        await self.async_refresh(now.astimezone(UTC))

    async def async_refresh(self, now: datetime) -> None:
        """Evaluate every activation condition and switch what changed."""

        if not self._active:
            return
        config: IntegrationConfig | None = self._config.data
        if config is None:
            return
        profiles = {
            profile.id: profile
            for profile in config.profiles
            if profile.activation is not None and not profile.activation_paused
        }
        for profile_id in set(self._results) | set(self._conditions):
            profile = profiles.get(profile_id)
            edited = self._conditions.get(profile_id) != (
                None if profile is None else profile.activation
            )
            if profile is None or edited:
                # Removed or edited: start again as on the first evaluation.
                self._results.pop(profile_id, None)
                self._evaluations.pop(profile_id, None)
                self._conditions.pop(profile_id, None)
        changes: list[tuple[str, bool]] = []
        for profile in profiles.values():
            assert profile.activation is not None
            states = _states(self._hass, profile.activation)
            evaluation = evaluate_condition(
                profile.activation, states, now, self._evaluations.get(profile.id)
            )
            if not is_known(
                profile.activation,
                states,
                {node.node_id: node.result for node in evaluation.nodes},
            ):
                continue  # a sensor is unavailable: leave the profile as it is
            wanted = wanted_change(
                profile, evaluation.result, self._results.get(profile.id)
            )
            self._evaluations[profile.id] = evaluation
            self._results[profile.id] = evaluation.result
            self._conditions[profile.id] = profile.activation
            if wanted is not None:
                changes.append((profile.id, wanted))
        self._listen(profiles.values(), now)
        for profile_id, wanted in changes:
            true_ids = frozenset(
                item for item, result in self._results.items() if result
            )
            try:
                await async_commit_config(
                    self._hass, profile_auto_activation(profile_id, wanted, true_ids)
                )
            except ValueError:
                continue  # already as wanted
            except MutationClientError:
                return  # unloading
            except Exception:
                _LOGGER.exception("Unable to switch profile %s", profile_id)

    def _listen(self, profiles: Iterable[Profile], now: datetime) -> None:
        self._cancel_listeners()
        if not self._active:
            return
        entity_ids: set[str] = set()
        for profile in profiles:
            if profile.activation is not None:
                entity_ids.update(condition_entity_ids(profile.activation))
        if entity_ids:
            self._cancel_states = async_track_state_change_event(
                self._hass, entity_ids, self._state_changed
            )
        deadline = min(
            (
                node.ready_at
                for evaluation in self._evaluations.values()
                for node in evaluation.nodes
                if node.ready_at is not None and node.ready_at > now
            ),
            default=None,
        )
        if deadline is not None:
            self._cancel_deadline = async_track_point_in_utc_time(
                self._hass, self._deadline, deadline
            )
