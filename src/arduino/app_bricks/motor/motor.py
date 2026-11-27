# SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
#
# SPDX-License-Identifier: MPL-2.0

import time
from typing import Literal

from arduino.app_utils import Bridge, Logger, brick

logger = Logger("Motor")

type Direction = Literal["clockwise", "counterclockwise"]
type GoDirection = Literal["shortest", "clockwise", "counterclockwise"]
type RunUnit = Literal["rotations", "degrees", "seconds"]
type StopMode = Literal["brake", "hold", "coast"]
type Acceleration = Literal["slow", "medium", "fast"]
# A port is named by a letter or a number
type Port = str | int
# One port, "A", or a list of ports that run together, ["A", "B"]
type Ports = Port | list[Port]

# Acceleration and deceleration presets in degrees per second squared
ACCELERATIONS: dict[str, tuple[int, int]] = {"slow": (1000, 1000), "medium": (3000, 3000), "fast": (10000, 10000)}

POLL_INTERVAL = 0.02


def parse_ports(port: Ports) -> list[str]:
    """The upper-case names of the selected ports, without repeats, from one port or a list of ports."""
    names = [port] if isinstance(port, (str, int)) else list(port)
    ports = list(dict.fromkeys(str(name).strip().upper() for name in names))
    if not ports or not all(p.isalnum() for p in ports):
        raise ValueError(f"{port!r} does not name motor ports, use one port like 'A' or a list like ['A', 'B']")
    return ports


@brick
class Motor:
    """Control motors by port: run for rotations, degrees or seconds, start, stop, speed and position.

    Commands take one port, "A", or a list of ports, ["A", "B"], in which case the motors run together and a
    run waits for all of them. Readings take one port.

    The brick is a thin client of the sketch running on the MCU, which drives the motors and exposes these
    Bridge functions (speeds and powers are signed percentages, degrees are signed, ports are names sent as text, a letter or a number):

    - `motor_run_degrees(port, degrees, speed)`: start a run of the given degrees, returns at once
    - `motor_run_time(port, milliseconds, speed)`: start a timed run, returns at once
    - `motor_go_to_position(port, degrees, speed, direction)`: start a run to an absolute position, direction is
      "shortest", "clockwise" or "counterclockwise", returns at once
    - `motor_start(port, speed)`: run until stopped, speed regulated
    - `motor_start_power(port, power)`: run until stopped, unregulated
    - `motor_stop(port, mode)`: stop with mode "brake", "hold" or "coast"
    - `motor_is_running(port) -> bool`: whether a run started by one of the calls above is still in progress
    - `motor_position(port) -> int`: absolute position in degrees, 0 to 359
    - `motor_relative_position(port) -> int` and `motor_set_relative_position(port, degrees)`: the relative counter
    - `motor_speed(port) -> int` and `motor_power(port) -> int`: the current speed and power in percent
    - `motor_set_acceleration(port, acceleration, deceleration)`: in degrees per second squared

    Runs block the caller until the motors finish.
    """

    def __init__(self, default_speed: int = 75) -> None:
        """Create the brick.

        Args:
            default_speed (int): The speed in percent used by runs until `set_speed` changes it, 75 by default.
        """
        self._speeds: dict[str, int] = {}
        self._default_speed = default_speed
        self._stop_modes: dict[str, StopMode] = {}

    # -- configuration ----------------------------------------------------

    def set_speed(self, port: Ports, percent: float) -> None:
        """Set the speed used by the next runs of these motors, in percent."""
        for p in parse_ports(port):
            self._speeds[p] = _clamp_percent(percent)

    def set_stop_mode(self, port: Ports, mode: StopMode) -> None:
        """Set how these motors hold when they stop: "brake", "hold" or "coast"."""
        for p in parse_ports(port):
            self._stop_modes[p] = mode

    def set_acceleration(self, port: Ports, level: Acceleration) -> None:
        """Set the acceleration preset of these motors: "slow", "medium" or "fast"."""
        acceleration, deceleration = ACCELERATIONS[level]
        for p in parse_ports(port):
            Bridge.call("motor_set_acceleration", p, acceleration, deceleration)

    def set_relative_position(self, port: Ports, degrees: float) -> None:
        """Set the relative position counter of these motors."""
        for p in parse_ports(port):
            Bridge.call("motor_set_relative_position", p, int(degrees))

    # -- runs, blocking ---------------------------------------------------

    def run(self, port: Ports, direction: Direction, value: float, unit: RunUnit) -> None:
        """Run these motors in a direction for an amount of rotations, degrees or seconds, waiting for the end."""
        ports = parse_ports(port)
        sign = _sign(direction)
        if unit == "seconds":
            for p in ports:
                Bridge.call("motor_run_time", p, int(value * 1000), sign * self._speed(p))
        else:
            degrees = int(value * 360) if unit == "rotations" else int(value)
            for p in ports:
                Bridge.call("motor_run_degrees", p, sign * degrees, self._speed(p))
        self._wait(ports)

    def go_to_position(self, port: Ports, degrees: float, direction: GoDirection = "shortest") -> None:
        """Run these motors to an absolute position in degrees, waiting for the end."""
        ports = parse_ports(port)
        for p in ports:
            Bridge.call("motor_go_to_position", p, int(degrees) % 360, self._speed(p), direction)
        self._wait(ports)

    def go_to_relative_position(self, port: Ports, degrees: float, speed: float) -> None:
        """Run these motors to a relative position in degrees at a speed in percent, waiting for the end."""
        ports = parse_ports(port)
        for p in ports:
            Bridge.call("motor_run_degrees", p, int(degrees) - self.relative_position(p), _clamp_percent(speed))
        self._wait(ports)

    # -- runs, non blocking -----------------------------------------------

    def start_motor(self, port: Ports, direction: Direction = "clockwise") -> None:
        """Start these motors in a direction at the set speed, until `stop_motor`."""
        for p in parse_ports(port):
            Bridge.call("motor_start", p, _sign(direction) * self._speed(p))

    def start_at_power(self, port: Ports, percent: float) -> None:
        """Start these motors at a signed power in percent, until `stop_motor`."""
        for p in parse_ports(port):
            Bridge.call("motor_start_power", p, _clamp_percent(percent))

    def stop_motor(self, port: Ports) -> None:
        """Stop these motors with their stop mode."""
        for p in parse_ports(port):
            Bridge.call("motor_stop", p, self._stop_modes.get(p, "brake"))

    # -- readings ---------------------------------------------------------

    def position(self, port: Port) -> int:
        """The absolute position of the motor in degrees, 0 to 359."""
        return int(Bridge.call("motor_position", _single(port)))  # pyright: ignore[reportArgumentType]

    def relative_position(self, port: Port) -> int:
        """The relative position counter of the motor in degrees."""
        return int(Bridge.call("motor_relative_position", _single(port)))  # pyright: ignore[reportArgumentType]

    def speed(self, port: Port) -> int:
        """The current speed of the motor in percent."""
        return int(Bridge.call("motor_speed", _single(port)))  # pyright: ignore[reportArgumentType]

    def power(self, port: Port) -> int:
        """The current power of the motor in percent."""
        return int(Bridge.call("motor_power", _single(port)))  # pyright: ignore[reportArgumentType]

    # -- internals --------------------------------------------------------

    def _speed(self, port: str) -> int:
        return self._speeds.get(port, self._default_speed)

    def _wait(self, ports: list[str]) -> None:
        """Block until none of the motors reports a run in progress."""
        for p in ports:
            while Bridge.call("motor_is_running", p):
                time.sleep(POLL_INTERVAL)


def _sign(direction: str) -> int:
    return -1 if direction == "counterclockwise" else 1


def _clamp_percent(value: float) -> int:
    return max(-100, min(100, int(value)))


def _single(port: Ports) -> str:
    if not isinstance(port, (str, int)):
        raise ValueError(f"{port!r} is a list of ports, a reading needs exactly one port like 'A'")
    return parse_ports(port)[0]
