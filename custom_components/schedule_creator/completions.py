"""Durable completion intents for one-shot runtime controllers."""

from __future__ import annotations

from dataclasses import replace
from datetime import UTC, datetime, timedelta
from typing import TYPE_CHECKING, Any
from uuid import UUID, uuid5

from homeassistant.exceptions import HomeAssistantError

from .actions import (
    ACTION_RETRY_INTERVAL,
    MAX_ACTION_ATTEMPTS,
    TIMER_ACTION_PHASE,
    TIMER_END_PHASE,
    UNKNOWN_SENT_OUTCOME,
    async_call_service,
    async_execute_target_actions,
)
from .journal import JournalCoordinator
from .models import (
    RESTORE_PREVIOUS_ACTION,
    ConditionBranch,
    FrozenJsonValue,
    LeaseState,
    Occurrence,
    OccurrenceState,
    OperationKind,
    OperationState,
    PendingOperation,
    QuickTimer,
    QuickTimerMode,
    QuickTimerState,
    Snapshot,
    TargetAction,
)
from .notifications import async_execute_notifications, async_prepare_notifications
from .storage import RuntimeRepository, RuntimeStoreData
from .timer_resume import ResumeKind, timer_resume

if TYPE_CHECKING:
    from homeassistant.core import HomeAssistant

_COMPLETION_NAMESPACE = UUID("8d180d6c-f980-4c36-a5c7-0bfa750ba435")


# A slot cancelled by a configuration change ends like a completed one.
_ENDED_STATES = {OccurrenceState.COMPLETED, OccurrenceState.CANCELLED}

# A start sent but reported as failed (an error, a timeout, HA stopped while it
# ran) may still have reached the device, as a slow template switch script
# does: its end action is sent all the same (#100).
_SENT_START_FAILURES = {"service_failed", UNKNOWN_SENT_OUTCOME}


def _start_reached(operation: PendingOperation) -> bool:
    return operation.state is OperationState.SUCCEEDED or (
        operation.state is OperationState.FAILED_FINAL
        and operation.error_code in _SENT_START_FAILURES
    )


def _utc(value: datetime) -> datetime:
    if value.tzinfo is None or value.utcoffset() != timedelta(0):
        raise ValueError("now must be UTC")
    return value.astimezone(UTC)


def _restore_id(controller_id: str) -> str:
    return str(uuid5(_COMPLETION_NAMESPACE, f"quick_timer\0{controller_id}"))


def _schedule_end_id(controller_id: str, entity_id: str) -> str:
    return str(
        uuid5(_COMPLETION_NAMESPACE, f"schedule_end\0{controller_id}\0{entity_id}")
    )


def _condition_fallback_id(controller_id: str, entity_id: str, source_id: str) -> str:
    return str(
        uuid5(
            _COMPLETION_NAMESPACE,
            f"condition_fallback\0{controller_id}\0{entity_id}\0{source_id}",
        )
    )


async def async_prepare_quick_timer_restores(
    repository: RuntimeRepository, now: datetime
) -> RuntimeStoreData:
    """Prepare one safe restore intent for each completed applied Quick Timer."""

    prepared_at = _utc(now)

    def mutation(runtime: RuntimeStoreData) -> RuntimeStoreData | None:
        existing_ids = {operation.id for operation in runtime.pending_operations}
        successful_controllers = {
            operation.occurrence_id
            for operation in runtime.pending_operations
            if operation.kind is OperationKind.TARGET_ACTION
            and operation.state is OperationState.SUCCEEDED
        }
        snapshots = {snapshot.id: snapshot for snapshot in runtime.snapshots}
        active_entities = {
            lease.entity_id
            for lease in runtime.leases
            if lease.state is LeaseState.ACTIVE
        }
        candidates = tuple(
            (timer, snapshots[timer.snapshot_id])
            for timer in runtime.quick_timers
            if timer.mode is QuickTimerMode.APPLY_NOW
            and timer.state in {QuickTimerState.COMPLETED, QuickTimerState.CANCELLED}
            and timer.controller_id in successful_controllers
            and timer.snapshot_id is not None
            and timer.snapshot_id in snapshots
            and _restore_id(timer.controller_id) not in existing_ids
        )
        # An apply-at-end timer that ran out sends its action; a cancelled
        # one sends nothing (the current state stays).
        due = tuple(
            timer
            for timer in runtime.quick_timers
            if timer.mode is QuickTimerMode.APPLY_AT_END
            and timer.state is QuickTimerState.COMPLETED
            and _restore_id(timer.controller_id) not in existing_ids
        )
        if not candidates and not due:
            return None
        persisted_at = max(runtime.updated_at, prepared_at)
        operations = (
            *(
                _timer_end_operation(
                    runtime,
                    timer,
                    snapshot,
                    runtime.operation_counter + offset,
                    persisted_at,
                    timer.entity_id in active_entities,
                )
                for offset, (timer, snapshot) in enumerate(candidates, start=1)
            ),
            *(
                _timer_action_operation(
                    timer,
                    runtime.operation_counter + len(candidates) + offset,
                    persisted_at,
                )
                for offset, timer in enumerate(due, start=1)
            ),
        )
        return replace(
            runtime,
            revision=runtime.revision + 1,
            operation_counter=runtime.operation_counter + len(operations),
            pending_operations=(*runtime.pending_operations, *operations),
            updated_at=persisted_at,
        )

    return await repository.async_update_if_changed(mutation)


def _timer_action_operation(
    timer: QuickTimer, sequence: int, persisted_at: datetime
) -> PendingOperation:
    """The action of an apply-at-end timer, sent when it runs out."""

    return PendingOperation(
        id=_restore_id(timer.controller_id),
        sequence=sequence,
        occurrence_id=timer.controller_id,
        entity_id=timer.entity_id,
        kind=OperationKind.TARGET_ACTION,
        state=OperationState.PREPARED,
        payload={
            "phase": TIMER_ACTION_PHASE,
            "action_id": timer.action.id,
            "domain": timer.action.domain,
            "action": timer.action.action,
            "data": timer.action.data,
        },
        attempt_count=0,
        created_at=persisted_at,
        updated_at=persisted_at,
        next_retry_at=None,
        error_code=None,
    )


def _timer_end_operation(
    runtime: RuntimeStoreData,
    timer: QuickTimer,
    snapshot: Snapshot,
    sequence: int,
    persisted_at: datetime,
    owned: bool,
) -> PendingOperation:
    """The one operation that hands the entity back when its timer ends.

    A schedule that owns the entity again sends its own start action, so the
    operation is superseded; otherwise it applies what the entity would have
    without the timer (see ``timer_resume``), or restores the snapshot.
    """

    plan = timer_resume(runtime, timer, persisted_at)
    if owned or plan.kind is ResumeKind.SCHEDULE:
        return _timer_restore(timer, snapshot, sequence, persisted_at, superseded=True)
    if plan.action is not None:
        return PendingOperation(
            id=_restore_id(timer.controller_id),
            sequence=sequence,
            occurrence_id=timer.controller_id,
            entity_id=timer.entity_id,
            kind=OperationKind.TARGET_ACTION,
            state=OperationState.PREPARED,
            payload={
                "phase": TIMER_END_PHASE,
                "resume": plan.kind.value,
                "action_id": plan.action.id,
                "domain": plan.action.domain,
                "action": plan.action.action,
                "data": plan.action.data,
            },
            attempt_count=0,
            created_at=persisted_at,
            updated_at=persisted_at,
            next_retry_at=None,
            error_code=None,
        )
    return _timer_restore(timer, snapshot, sequence, persisted_at, superseded=False)


def _timer_restore(
    timer: QuickTimer,
    snapshot: Snapshot,
    sequence: int,
    persisted_at: datetime,
    *,
    superseded: bool,
) -> PendingOperation:
    return PendingOperation(
        id=_restore_id(timer.controller_id),
        sequence=sequence,
        occurrence_id=timer.controller_id,
        entity_id=timer.entity_id,
        kind=OperationKind.RESTORE,
        state=OperationState.SUPERSEDED if superseded else OperationState.PREPARED,
        payload={
            "snapshot_id": snapshot.id,
            "domain": snapshot.domain,
            "state": snapshot.state,
            "attributes": snapshot.attributes,
            "checksum": snapshot.checksum,
        },
        attempt_count=0,
        created_at=persisted_at,
        updated_at=persisted_at,
        next_retry_at=None,
        error_code="controller_replaced" if superseded else None,
    )


async def async_prepare_schedule_end_actions(
    repository: RuntimeRepository, now: datetime
) -> RuntimeStoreData:
    """Prepare explicit end actions only for schedules that applied their start."""

    prepared_at = _utc(now)

    def mutation(runtime: RuntimeStoreData) -> RuntimeStoreData | None:
        existing_ids = {operation.id for operation in runtime.pending_operations}
        successful_targets = {
            (operation.occurrence_id, operation.entity_id)
            for operation in runtime.pending_operations
            if operation.kind is OperationKind.TARGET_ACTION
            and _start_reached(operation)
            and operation.payload.get("phase")
            not in {"completion", TIMER_END_PHASE, TIMER_ACTION_PHASE}
        }
        active_entities = {
            lease.entity_id
            for lease in runtime.leases
            if lease.state is LeaseState.ACTIVE
        }
        snapshots = {
            (snapshot.occurrence_id, snapshot.entity_id): snapshot
            for snapshot in runtime.snapshots
        }
        candidates = tuple(
            (occurrence, entity_id, occurrence.frozen_schedule.end_action)
            for occurrence in runtime.occurrences
            if occurrence.state in _ENDED_STATES
            and occurrence.frozen_schedule.end_action is not None
            for entity_id in occurrence.frozen_schedule.target_entity_ids
            if (occurrence.id, entity_id) in successful_targets
            and _schedule_end_id(occurrence.id, entity_id) not in existing_ids
            and (
                occurrence.frozen_schedule.end_action.action != RESTORE_PREVIOUS_ACTION
                or (occurrence.id, entity_id) in snapshots
            )
        )
        if not candidates:
            return None
        persisted_at = max(runtime.updated_at, prepared_at)
        operations = tuple(
            PendingOperation(
                id=_schedule_end_id(occurrence.id, entity_id),
                sequence=runtime.operation_counter + offset,
                occurrence_id=occurrence.id,
                entity_id=entity_id,
                kind=(
                    OperationKind.RESTORE
                    if action.action == RESTORE_PREVIOUS_ACTION
                    else OperationKind.TARGET_ACTION
                ),
                state=(
                    OperationState.SUPERSEDED
                    if entity_id in active_entities
                    else OperationState.PREPARED
                ),
                payload=(
                    _restore_payload(snapshots[(occurrence.id, entity_id)])
                    if action.action == RESTORE_PREVIOUS_ACTION
                    else {
                        "phase": "schedule_end",
                        "action_id": action.id,
                        "domain": action.domain,
                        "action": action.action,
                        "data": action.data,
                    }
                ),
                attempt_count=0,
                created_at=persisted_at,
                updated_at=persisted_at,
                next_retry_at=None,
                error_code=(
                    "controller_replaced" if entity_id in active_entities else None
                ),
            )
            for offset, (occurrence, entity_id, action) in enumerate(
                candidates, start=1
            )
            if action is not None
        )
        operations_by_occurrence: dict[str, list[PendingOperation]] = {}
        for operation in operations:
            assert operation.occurrence_id is not None
            operations_by_occurrence.setdefault(operation.occurrence_id, []).append(
                operation
            )
        occurrences = tuple(
            replace(
                occurrence,
                pending_operation_ids=(
                    *occurrence.pending_operation_ids,
                    *(
                        operation.id
                        for operation in operations_by_occurrence.get(occurrence.id, ())
                    ),
                ),
                last_operation_id=operations_by_occurrence[occurrence.id][-1].id,
            )
            if occurrence.id in operations_by_occurrence
            else occurrence
            for occurrence in runtime.occurrences
        )
        return replace(
            runtime,
            revision=runtime.revision + 1,
            operation_counter=runtime.operation_counter + len(operations),
            occurrences=occurrences,
            pending_operations=(*runtime.pending_operations, *operations),
            updated_at=persisted_at,
        )

    return await repository.async_update_if_changed(mutation)


async def async_prepare_condition_fallbacks(
    repository: RuntimeRepository, now: datetime
) -> RuntimeStoreData:
    """Prepare one fallback for each applied conditional-control episode."""

    prepared_at = _utc(now)

    def mutation(runtime: RuntimeStoreData) -> RuntimeStoreData | None:
        existing_ids = {operation.id for operation in runtime.pending_operations}
        active_entities = {
            lease.entity_id
            for lease in runtime.leases
            if lease.state is LeaseState.ACTIVE
        }
        snapshots = {
            (snapshot.occurrence_id, snapshot.entity_id): snapshot
            for snapshot in runtime.snapshots
        }
        successful: dict[tuple[str | None, str | None], PendingOperation] = {}
        for operation in runtime.pending_operations:
            if (
                operation.kind is OperationKind.TARGET_ACTION
                and operation.state is OperationState.SUCCEEDED
                and operation.payload.get("phase")
                not in {"schedule_end", "condition_fallback", TIMER_END_PHASE}
            ):
                key = operation.occurrence_id, operation.entity_id
                previous = successful.get(key)
                if previous is None or operation.sequence > previous.sequence:
                    successful[key] = operation

        candidates: list[
            tuple[Occurrence, str, str, TargetAction | None, Snapshot | None]
        ] = []
        for occurrence in runtime.occurrences:
            if (
                occurrence.state
                not in {OccurrenceState.ACTIVE, OccurrenceState.SUSPENDED}
                or occurrence.condition_branch is not ConditionBranch.FALSE
                or occurrence.frozen_schedule.condition is None
            ):
                continue
            for entity_id in occurrence.frozen_schedule.target_entity_ids:
                applied = successful.get((occurrence.id, entity_id))
                end_action = occurrence.frozen_schedule.end_action
                if (
                    end_action is not None
                    and end_action.action == RESTORE_PREVIOUS_ACTION
                ):
                    end_action = None
                if applied is None:
                    if end_action is None:
                        continue
                    source_id = "initial_false"
                else:
                    source_id = applied.id
                operation_id = _condition_fallback_id(
                    occurrence.id, entity_id, source_id
                )
                if operation_id in existing_ids:
                    continue
                action = end_action
                snapshot = snapshots.get((occurrence.id, entity_id))
                if action is None and snapshot is None:
                    continue
                candidates.append((occurrence, entity_id, source_id, action, snapshot))
        if not candidates:
            return None

        persisted_at = max(runtime.updated_at, prepared_at)
        operations: list[PendingOperation] = []
        for offset, candidate in enumerate(candidates, start=1):
            occurrence, entity_id, source_id, action, snapshot = candidate
            controller_id = occurrence.id
            operation_id = _condition_fallback_id(controller_id, entity_id, source_id)
            payload: dict[str, FrozenJsonValue]
            if action is not None:
                payload = {
                    "phase": "condition_fallback",
                    "source_operation_id": source_id,
                    "action_id": action.id,
                    "domain": action.domain,
                    "action": action.action,
                    "data": action.data,
                }
                kind = OperationKind.TARGET_ACTION
            else:
                assert snapshot is not None
                payload = {
                    "phase": "condition_fallback",
                    "source_operation_id": source_id,
                    "snapshot_id": snapshot.id,
                    "domain": snapshot.domain,
                    "state": snapshot.state,
                    "attributes": snapshot.attributes,
                    "checksum": snapshot.checksum,
                }
                kind = OperationKind.RESTORE
            operations.append(
                PendingOperation(
                    id=operation_id,
                    sequence=runtime.operation_counter + offset,
                    occurrence_id=controller_id,
                    entity_id=entity_id,
                    kind=kind,
                    state=(
                        OperationState.SUPERSEDED
                        if entity_id in active_entities
                        else OperationState.PREPARED
                    ),
                    payload=payload,
                    attempt_count=0,
                    created_at=persisted_at,
                    updated_at=persisted_at,
                    next_retry_at=None,
                    error_code=(
                        "controller_replaced" if entity_id in active_entities else None
                    ),
                )
            )

        operations_by_occurrence: dict[str, list[PendingOperation]] = {}
        for operation in operations:
            assert operation.occurrence_id is not None
            operations_by_occurrence.setdefault(operation.occurrence_id, []).append(
                operation
            )
        occurrences = tuple(
            replace(
                occurrence,
                pending_operation_ids=(
                    *occurrence.pending_operation_ids,
                    *(
                        operation.id
                        for operation in operations_by_occurrence.get(occurrence.id, ())
                    ),
                ),
                last_operation_id=operations_by_occurrence[occurrence.id][-1].id,
            )
            if occurrence.id in operations_by_occurrence
            else occurrence
            for occurrence in runtime.occurrences
        )
        return replace(
            runtime,
            revision=runtime.revision + 1,
            operation_counter=runtime.operation_counter + len(operations),
            occurrences=occurrences,
            pending_operations=(*runtime.pending_operations, *operations),
            updated_at=persisted_at,
        )

    return await repository.async_update_if_changed(mutation)


def _restore_payload(snapshot: Snapshot) -> dict[str, FrozenJsonValue]:
    return {
        "phase": "schedule_end",
        "snapshot_id": snapshot.id,
        "domain": snapshot.domain,
        "state": snapshot.state,
        "attributes": snapshot.attributes,
        "checksum": snapshot.checksum,
    }


def _due_restores(
    runtime: RuntimeStoreData, now: datetime
) -> tuple[PendingOperation, ...]:
    return tuple(
        operation
        for operation in runtime.pending_operations
        if operation.kind is OperationKind.RESTORE
        and (
            operation.state is OperationState.PREPARED
            or (
                operation.state is OperationState.RETRY_WAIT
                and operation.next_retry_at is not None
                and operation.next_retry_at <= now
            )
        )
    )


_VALVE_SET_POSITION = 4


def restore_request(
    entity_id: str, snapshot: Snapshot
) -> tuple[str, str, dict[str, Any]] | None:
    """Service call that puts an entity back as captured in its snapshot."""

    if entity_id.split(".", 1)[0] != "valve":
        return (
            "scene",
            "apply",
            {"entities": {entity_id: {**snapshot.attributes, "state": snapshot.state}}},
        )
    # HA has no reproduce_state for valves: scene.apply would leave them as
    # they are, so the valve services are called directly.
    position = snapshot.attributes.get("current_position")
    features = snapshot.attributes.get("supported_features")
    if (
        isinstance(position, int | float)
        and not isinstance(position, bool)
        and isinstance(features, int)
        and features & _VALVE_SET_POSITION
    ):
        return (
            "valve",
            "set_valve_position",
            {"entity_id": entity_id, "position": round(position)},
        )
    if snapshot.state in {"open", "opening"}:
        return "valve", "open_valve", {"entity_id": entity_id}
    if snapshot.state in {"closed", "closing"}:
        return "valve", "close_valve", {"entity_id": entity_id}
    return None


def _restore_snapshot(
    runtime: RuntimeStoreData, operation: PendingOperation
) -> Snapshot | None:
    snapshot_id = operation.payload.get("snapshot_id")
    checksum = operation.payload.get("checksum")
    if not isinstance(snapshot_id, str) or not isinstance(checksum, str):
        return None
    return next(
        (
            snapshot
            for snapshot in runtime.snapshots
            if snapshot.id == snapshot_id
            and snapshot.checksum == checksum
            and snapshot.occurrence_id == operation.occurrence_id
            and snapshot.entity_id == operation.entity_id
        ),
        None,
    )


def _sendable_restore(runtime: RuntimeStoreData, operation: PendingOperation) -> bool:
    if any(
        lease.entity_id == operation.entity_id and lease.state is LeaseState.ACTIVE
        for lease in runtime.leases
    ):
        return False
    if operation.payload.get("phase") != "condition_fallback":
        return True
    return any(
        occurrence.id == operation.occurrence_id
        and occurrence.state in {OccurrenceState.ACTIVE, OccurrenceState.SUSPENDED}
        and occurrence.condition_branch is ConditionBranch.FALSE
        for occurrence in runtime.occurrences
    )


async def async_execute_restores(
    hass: HomeAssistant, repository: RuntimeRepository, now: datetime
) -> RuntimeStoreData:
    """Execute due restores through scene reproduction and journal boundaries."""

    wall_clock = _utc(now)
    journal = JournalCoordinator(repository)
    operation_ids = tuple(
        operation.id for operation in _due_restores(repository.data, wall_clock)
    )
    for operation_id in operation_ids:
        operation = next(
            (
                item
                for item in repository.data.pending_operations
                if item.id == operation_id
            ),
            None,
        )
        if operation is None or operation not in _due_restores(
            repository.data, wall_clock
        ):
            continue
        if not _sendable_restore(repository.data, operation):
            active_controller = any(
                lease.entity_id == operation.entity_id
                and lease.state is LeaseState.ACTIVE
                for lease in repository.data.leases
            )
            await journal.async_supersede(
                operation.id,
                now=wall_clock,
                error_code=(
                    "controller_replaced" if active_controller else "fallback_obsolete"
                ),
            )
            continue
        snapshot = _restore_snapshot(repository.data, operation)
        if snapshot is None or operation.entity_id is None:
            await journal.async_fail_final(
                operation.id, now=wall_clock, error_code="invalid_snapshot"
            )
            continue
        request = restore_request(operation.entity_id, snapshot)
        if request is None:
            await journal.async_fail_final(
                operation.id, now=wall_clock, error_code="invalid_snapshot"
            )
            continue
        sent = await journal.async_mark_sent(operation.id, wall_clock)
        try:
            await async_call_service(
                hass,
                request[0],
                request[1],
                service_data=request[2],
                blocking=True,
            )
        except (HomeAssistantError, TimeoutError):
            if sent.attempt_count >= MAX_ACTION_ATTEMPTS:
                await journal.async_fail_final(
                    operation.id,
                    now=wall_clock,
                    error_code="restore_failed",
                )
            else:
                await journal.async_schedule_retry(
                    operation.id,
                    now=wall_clock,
                    retry_at=wall_clock + ACTION_RETRY_INTERVAL,
                    error_code="restore_error",
                )
            continue
        await journal.async_mark_succeeded(operation.id, wall_clock)
    return repository.data


class CompletionCoordinator:
    """Prepare and execute safe completion operations."""

    def __init__(self, hass: HomeAssistant, runtime: RuntimeRepository) -> None:
        self._hass = hass
        self._runtime = runtime

    async def async_refresh(self, now: datetime) -> RuntimeStoreData:
        """Prepare and execute all currently eligible completion operations."""

        await async_prepare_quick_timer_restores(self._runtime, now)
        await async_prepare_schedule_end_actions(self._runtime, now)
        await async_prepare_condition_fallbacks(self._runtime, now)
        await async_execute_restores(self._hass, self._runtime, now)
        await async_execute_target_actions(self._hass, self._runtime, now)
        await async_prepare_notifications(self._runtime, now)
        return await async_execute_notifications(self._hass, self._runtime, now)
