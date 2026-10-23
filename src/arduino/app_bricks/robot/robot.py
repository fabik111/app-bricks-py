# SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
#
# SPDX-License-Identifier: MPL-2.0

import signal
import threading
import time
from collections.abc import Callable
from typing import Literal

from arduino.app_utils import Bridge, Logger, brick

logger = Logger("Robot")

type Direction = Literal["forward", "back"]
type MoveUnit = Literal["rotations", "degrees", "seconds", "cm", "inches"]
type DistanceUnit = Literal["cm", "inches"]
type StopMode = Literal["brake", "hold", "coast"]
type Acceleration = Literal["slow", "medium", "fast"]
type Handler = Callable[[], None]
# What a registration returns: the handler when given, else a decorator that takes it
type Registration = Handler | Callable[[Handler], Handler]

# Acceleration and deceleration in degrees per second squared, the SPIKE presets
ACCELERATIONS: dict[str, tuple[int, int]] = {"slow": (1000, 1000), "medium": (3000, 3000), "fast": (10000, 10000)}

POLL_INTERVAL = 0.02
CM_PER_INCH = 2.54


@brick
class Robot:
    """Drive a two-wheeled robot as a whole and run its program as events, like a SPIKE hub and its motor pair.

    Movement: move, steer, start and stop, with high-level commands the sketch running on the MCU turns into
    the motion of the two wheel motors, whose ports the brick tells it. Events: functions decorated with
    `when_program_starts`, `when_timer_after`, `when` and `when_event` run when `App.run()` starts the
    robot, each in its own thread, and `broadcast` triggers the `when_event` ones; `timer` counts the seconds
    since the start or the last `reset_timer`, and `stop_program` ends the app.

    The sketch exposes these Bridge functions (speeds are signed percentages, negative means backwards;
    steering goes from -100, spin left, through 0, straight, to 100, spin right; units are "rotations",
    "degrees", "seconds" or "cm", inches are converted to cm here):

    - `robot_set_motors(left, right)`: the ports of the left and right wheel motors
    - `robot_move(steering, speed, amount, unit)`: start a move of the given amount, returns at once
    - `robot_start(steering, speed)`: move until stopped
    - `robot_start_speeds(left, right)`: move with each wheel at its own speed, until stopped
    - `robot_stop(mode)`: stop with mode "brake", "hold" or "coast"
    - `robot_is_moving() -> bool`: whether a move started by `robot_move` is still in progress
    - `robot_set_distance_per_rotation(cm)`: the distance one wheel rotation covers, for moves in cm
    - `robot_set_acceleration(acceleration, deceleration)`: in degrees per second squared

    Moves block the caller until the robot finishes, as the SPIKE blocks do.
    """

    def __init__(self, pair: tuple[str, str] = ("A", "B"), speed: int = 50) -> None:
        """Create the brick.

        Args:
            pair (tuple[str, str]): The ports of the left and right wheel motors, A and B like SPIKE.
            speed (int): The speed in percent used by moves until `set_speed` changes it, 50 like SPIKE.
        """
        self._pair = (pair[0].upper(), pair[1].upper())
        self._speed = _clamp_percent(speed)
        self._stop_mode: StopMode = "brake"
        self._starts: list[Handler] = []
        self._watchers: list[tuple[Callable[[], bool], Handler]] = []  # (trigger, handler), the trigger is polled
        self._receivers: dict[str, list[Handler]] = {}
        self._timer_start = time.monotonic()
        self._running = threading.Event()

    # -- lifecycle, called by App.run() -------------------------------------

    def start(self) -> None:
        """Tells the sketch which motors drive the wheels, then runs the program's events."""
        Bridge.call("robot_set_motors", *self._pair)
        self._running.set()
        self._timer_start = time.monotonic()
        for handler in self._starts:
            _spawn(handler)
        if self._watchers:
            threading.Thread(target=self._watch, daemon=True).start()

    def stop(self) -> None:
        """Stops the events and the robot."""
        self._running.clear()
        self.stop_moving()

    # -- events ---------------------------------------------------------------
    # Each registration works as a decorator, `@robot.when(condition)`, and as a call, `robot.when(condition, handler)`.

    def when_program_starts(self, handler: Handler) -> Handler:
        """Run the function once when the program starts."""
        self._starts.append(handler)
        return handler

    def when_timer_after(self, seconds: float, handler: Handler | None = None) -> Registration:
        """Run the function each time the timer passes the given seconds."""
        return self.when(lambda: self.timer() > seconds, handler)

    def when(self, condition: Callable[[], bool], handler: Handler | None = None) -> Registration:
        """Run the function each time the condition turns true, as SPIKE does, not again while it still runs."""
        return self._register(self._watchers, (_rising_edge(condition)), handler)

    def when_changed(self, reading: Callable[[], object], handler: Handler | None = None) -> Registration:
        """Run the function each time the reading changes value."""
        return self._register(self._watchers, _change(reading), handler)

    def when_event(self, name: str, handler: Handler | None = None) -> Registration:
        """Run the function each time the event is broadcast."""
        return self._register(self._receivers.setdefault(name, []), None, handler)

    def broadcast(self, name: str, wait: bool = False) -> None:
        """Run every function registered for the event, in threads, waiting for them to finish if asked."""
        threads = [_spawn(handler) for handler in self._receivers.get(name, [])]
        if wait:
            for thread in threads:
                thread.join()

    def timer(self) -> float:
        """Seconds since the program started or the timer was reset."""
        return time.monotonic() - self._timer_start

    def reset_timer(self) -> None:
        """Restart the timer from zero."""
        self._timer_start = time.monotonic()

    def stop_program(self) -> None:
        """End the app, from any event."""
        signal.raise_signal(signal.SIGTERM)

    def _register(self, registry: list, trigger: Callable[[], bool] | None, handler: Handler | None) -> Registration:
        """Adds (trigger, handler) or just handler to a registry, now or through the returned decorator."""

        def add(fn: Handler) -> Handler:
            registry.append((trigger, fn) if trigger is not None else fn)
            return fn

        return add(handler) if handler is not None else add

    def _watch(self) -> None:
        """Polls the triggers and runs a handler each time its trigger fires, unless it is still running."""
        threads: list[threading.Thread | None] = [None] * len(self._watchers)
        while self._running.is_set():
            for i, (trigger, handler) in enumerate(self._watchers):
                running = threads[i] is not None and threads[i].is_alive()
                if trigger() and not running:
                    threads[i] = _spawn(handler)
            time.sleep(POLL_INTERVAL)

    # -- configuration ----------------------------------------------------

    def set_pair(self, left: str, right: str) -> None:
        """Set the ports of the left and right wheel motors."""
        self._pair = (left.upper(), right.upper())
        Bridge.call("robot_set_motors", *self._pair)

    def set_speed(self, percent: float) -> None:
        """Set the speed used by the next moves, in percent."""
        self._speed = _clamp_percent(percent)

    def set_distance_per_rotation(self, value: float, unit: DistanceUnit = "cm") -> None:
        """Set the distance one wheel rotation covers, used by moves in cm or inches."""
        Bridge.call("robot_set_distance_per_rotation", _cm(value, unit))

    def set_stop_mode(self, mode: StopMode) -> None:
        """Set how the robot holds when it stops: "brake", "hold" or "coast"."""
        self._stop_mode = mode

    def set_acceleration(self, level: Acceleration) -> None:
        """Set the acceleration preset: "slow", "medium" or "fast"."""
        acceleration, deceleration = ACCELERATIONS[level]
        Bridge.call("robot_set_acceleration", acceleration, deceleration)

    # -- moves, blocking --------------------------------------------------

    def move(self, direction: Direction, value: float, unit: MoveUnit) -> None:
        """Move straight in a direction for an amount of rotations, degrees, seconds, cm or inches, waiting for the end."""
        self.steer(0, value, unit, direction)

    def steer(self, steering: float, value: float, unit: MoveUnit, direction: Direction = "forward") -> None:
        """Move with a steering for an amount of rotations, degrees, seconds, cm or inches, waiting for the end."""
        amount, unit = (_cm(value, unit), "cm") if unit in ("cm", "inches") else (value, unit)
        Bridge.call("robot_move", _steering(steering), _sign(direction) * self._speed, amount, unit)
        self._wait()

    # -- moves, non blocking ----------------------------------------------

    def start_moving(self, direction: Direction = "forward") -> None:
        """Start moving straight in a direction, until `stop_moving`."""
        self.start_steer(0, direction)

    def start_steer(self, steering: float, direction: Direction = "forward") -> None:
        """Start moving with a steering, until `stop_moving`."""
        Bridge.call("robot_start", _steering(steering), _sign(direction) * self._speed)

    def start_at_speeds(self, left: float, right: float) -> None:
        """Start moving with the left and right wheels at their own signed speeds in percent, until `stop_moving`."""
        Bridge.call("robot_start_speeds", _clamp_percent(left), _clamp_percent(right))

    def stop_moving(self) -> None:
        """Stop the robot with the stop mode."""
        Bridge.call("robot_stop", self._stop_mode)

    # -- internals --------------------------------------------------------

    def _wait(self) -> None:
        """Block until the robot no longer reports a move in progress."""
        while Bridge.call("robot_is_moving"):
            time.sleep(POLL_INTERVAL)


def _rising_edge(condition: Callable[[], bool]) -> Callable[[], bool]:
    """A trigger that fires once each time the condition turns true."""
    was_true = False

    def fires() -> bool:
        nonlocal was_true
        is_true = bool(condition())
        fired = is_true and not was_true
        was_true = is_true
        return fired

    return fires


def _change(reading: Callable[[], object]) -> Callable[[], bool]:
    """A trigger that fires each time the reading differs from its previous value."""
    last: list[object] = []

    def fires() -> bool:
        value = reading()
        changed = bool(last) and value != last[0]
        last[:] = [value]
        return changed

    return fires


def _spawn(handler: Handler) -> threading.Thread:
    """Runs an event handler in its own thread, logging an exception instead of losing it."""

    def run() -> None:
        try:
            handler()
        except Exception:
            logger.exception(f"Error in {handler.__name__}")

    thread = threading.Thread(target=run, name=handler.__name__, daemon=True)
    thread.start()
    return thread


def _cm(value: float, unit: str) -> float:
    return value * CM_PER_INCH if unit == "inches" else value


def _sign(direction: str) -> int:
    return -1 if direction == "back" else 1


def _steering(value: float) -> int:
    return max(-100, min(100, int(value)))


def _clamp_percent(value: float) -> int:
    return max(-100, min(100, int(value)))
