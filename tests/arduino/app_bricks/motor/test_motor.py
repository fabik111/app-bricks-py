# SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
#
# SPDX-License-Identifier: MPL-2.0

"""Unit tests for the Motor brick, with the Bridge replaced by a recorder."""

import pytest

from arduino.app_bricks.motor import Motor
from arduino.app_bricks.motor.motor import parse_ports
from arduino.app_utils import Bridge


class FakeBridge:
    """Records every Bridge.call and answers readings with canned values."""

    def __init__(self):
        self.calls = []
        self.values = {"motor_is_running": False, "motor_position": 90, "motor_relative_position": 30, "motor_speed": 40, "motor_power": 55}

    def call(self, method, *params, timeout=10):
        self.calls.append((method, *params))
        return self.values.get(method)


@pytest.fixture
def bridge(monkeypatch):
    fake = FakeBridge()
    monkeypatch.setattr(Bridge, "call", fake.call)
    return fake


def test_parse_ports_accepts_one_port_or_a_list_of_ports():
    assert parse_ports("A") == ["A"]
    assert parse_ports(["a", "B"]) == ["A", "B"]
    assert parse_ports(["A", "a"]) == ["A"]
    assert parse_ports(1) == ["1"]
    assert parse_ports([1, 2]) == ["1", "2"]
    for wrong in ("A+B", "", []):
        with pytest.raises(ValueError):
            parse_ports(wrong)


def test_run_rotations_uses_default_speed_and_waits(bridge):
    Motor().run("A", "clockwise", 2, "rotations")
    assert bridge.calls == [("motor_run_degrees", "A", 720, 75), ("motor_is_running", "A")]


def test_run_counterclockwise_degrees_is_negative(bridge):
    motor = Motor()
    motor.set_speed("A", 30)
    motor.run("A", "counterclockwise", 90, "degrees")
    assert bridge.calls[0] == ("motor_run_degrees", "A", -90, 30)


def test_run_several_ports_starts_all_then_waits_for_all(bridge):
    Motor().run(["A", "B"], "counterclockwise", 1.5, "seconds")
    assert bridge.calls[:2] == [("motor_run_time", "A", 1500, -75), ("motor_run_time", "B", 1500, -75)]
    assert bridge.calls[2:] == [("motor_is_running", "A"), ("motor_is_running", "B")]


def test_run_polls_until_the_motor_stops(bridge, monkeypatch):
    monkeypatch.setattr("arduino.app_bricks.motor.motor.time.sleep", lambda s: None)
    answers = iter([True, True, False])
    original = bridge.call

    def call(method, *params, timeout=10):
        if method == "motor_is_running":
            bridge.calls.append((method, *params))
            return next(answers)
        return original(method, *params, timeout=timeout)

    monkeypatch.setattr(Bridge, "call", call)
    Motor().run("A", "clockwise", 1, "degrees")
    assert bridge.calls.count(("motor_is_running", "A")) == 3


def test_go_to_position_wraps_degrees(bridge):
    Motor().go_to_position("A", 370, "clockwise")
    assert bridge.calls[0] == ("motor_go_to_position", "A", 10, 75, "clockwise")


def test_go_to_relative_position_runs_the_difference(bridge):
    Motor().go_to_relative_position("A", 100, 60)
    assert ("motor_relative_position", "A") in bridge.calls
    assert ("motor_run_degrees", "A", 70, 60) in bridge.calls


def test_start_and_stop_use_speed_and_stop_mode(bridge):
    motor = Motor()
    motor.set_stop_mode("A", "coast")
    motor.start_motor("A", "counterclockwise")
    motor.start_at_power("A", 250)
    motor.stop_motor(["A", "B"])
    assert bridge.calls == [
        ("motor_start", "A", -75),
        ("motor_start_power", "A", 100),
        ("motor_stop", "A", "coast"),
        ("motor_stop", "B", "brake"),
    ]


def test_set_acceleration_sends_the_preset(bridge):
    Motor().set_acceleration("A", "fast")
    assert bridge.calls == [("motor_set_acceleration", "A", 10000, 10000)]


def test_readings_return_ints(bridge):
    motor = Motor()
    assert motor.position("A") == 90
    assert motor.relative_position("A") == 30
    assert motor.speed("A") == 40
    assert motor.power("A") == 55


def test_readings_need_a_single_port(bridge):
    with pytest.raises(ValueError):
        Motor().position(["A", "B"])
