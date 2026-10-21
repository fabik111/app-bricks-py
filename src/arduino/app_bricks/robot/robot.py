# SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
#
# SPDX-License-Identifier: MPL-2.0

import time
from typing import Literal

from arduino.app_utils import Bridge, Logger, brick

logger = Logger("Robot")

type Direction = Literal["forward", "back"]
type MoveUnit = Literal["rotations", "degrees", "seconds", "cm", "inches"]
type DistanceUnit = Literal["cm", "inches"]
type StopMode = Literal["brake", "hold", "coast"]
type Acceleration = Literal["slow", "medium", "fast"]

# Acceleration and deceleration in degrees per second squared, the SPIKE presets
ACCELERATIONS: dict[str, tuple[int, int]] = {"slow": (1000, 1000), "medium": (3000, 3000), "fast": (10000, 10000)}

POLL_INTERVAL = 0.02
CM_PER_INCH = 2.54


@brick
class Robot:
    """Drive a two-wheeled robot as a whole: move, steer, start and stop, like a SPIKE motor pair.

    The commands are high level and the sketch running on the MCU turns them into the motion of the two wheel
    motors, whose ports the brick tells it. The sketch exposes these Bridge functions (speeds are signed
    percentages, negative means backwards; steering goes from -100, spin left, through 0, straight, to 100,
    spin right; units are "rotations", "degrees", "seconds" or "cm", inches are converted to cm here):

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

    def start(self) -> None:
        """Called by App.run(): tells the sketch which motors drive the wheels."""
        Bridge.call("robot_set_motors", *self._pair)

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
        """Start moving straight in a direction, until `stop`."""
        self.start_steer(0, direction)

    def start_steer(self, steering: float, direction: Direction = "forward") -> None:
        """Start moving with a steering, until `stop`."""
        Bridge.call("robot_start", _steering(steering), _sign(direction) * self._speed)

    def start_at_speeds(self, left: float, right: float) -> None:
        """Start moving with the left and right wheels at their own signed speeds in percent, until `stop`."""
        Bridge.call("robot_start_speeds", _clamp_percent(left), _clamp_percent(right))

    def stop_moving(self) -> None:
        """Stop the robot with the stop mode."""
        Bridge.call("robot_stop", self._stop_mode)

    def stop(self) -> None:
        """Called by App.run() on shutdown: stops the robot."""
        self.stop_moving()

    # -- internals --------------------------------------------------------

    def _wait(self) -> None:
        """Block until the robot no longer reports a move in progress."""
        while Bridge.call("robot_is_moving"):
            time.sleep(POLL_INTERVAL)


def _cm(value: float, unit: str) -> float:
    return value * CM_PER_INCH if unit == "inches" else value


def _sign(direction: str) -> int:
    return -1 if direction == "back" else 1


def _steering(value: float) -> int:
    return max(-100, min(100, int(value)))


def _clamp_percent(value: float) -> int:
    return max(-100, min(100, int(value)))
