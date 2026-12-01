# SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
#
# SPDX-License-Identifier: MPL-2.0

"""Unit tests for the Robot brick, with the Bridge replaced by a recorder."""

import pytest

from arduino.app_bricks.robot import Robot
from arduino.app_utils import Bridge


@pytest.fixture
def calls(monkeypatch):
    recorded = []

    def call(method, *params, timeout=10):
        recorded.append((method, *params))
        return False if method == "robot_is_moving" else None

    monkeypatch.setattr(Bridge, "call", call)
    return recorded


# -- movement -------------------------------------------------------------


def test_start_tells_the_sketch_the_default_pair(calls):
    Robot().start()
    assert calls == [("robot_set_motors", "A", "B")]


def test_set_pair_is_sent_and_kept(calls):
    robot = Robot(pair=("c", "d"))
    robot.set_pair("e", "f")
    robot.start()
    assert calls == [("robot_set_motors", "E", "F"), ("robot_set_motors", "E", "F")]


def test_move_forward_sends_the_amount_and_waits(calls):
    Robot().move("forward", 3, "rotations")
    assert calls == [("robot_move", 0, 50, 3, "rotations"), ("robot_is_moving",)]


def test_move_back_is_a_negative_speed(calls):
    robot = Robot()
    robot.set_speed(80)
    robot.move("back", 90, "degrees")
    assert calls[0] == ("robot_move", 0, -80, 90, "degrees")


def test_inches_are_converted_to_cm(calls):
    robot = Robot()
    robot.move("forward", 10, "inches")
    robot.set_distance_per_rotation(5, "inches")
    robot.set_distance_per_rotation(17.5)
    assert calls[0] == ("robot_move", 0, 50, 25.4, "cm")
    assert calls[2:] == [("robot_set_distance_per_rotation", 12.7), ("robot_set_distance_per_rotation", 17.5)]


def test_steer_is_clamped(calls):
    Robot().steer(150, 1, "rotations")
    assert calls[0] == ("robot_move", 100, 50, 1, "rotations")


def test_start_moving_steer_and_stop(calls):
    robot = Robot()
    robot.set_stop_mode("hold")
    robot.start_steer(25)
    robot.start_moving("back")
    robot.stop_moving()
    robot.stop()
    assert calls == [("robot_start", 25, 50), ("robot_start", 0, -50), ("robot_stop", "hold"), ("robot_stop", "hold")]


def test_start_at_speeds(calls):
    Robot().start_at_speeds(30, -140)
    assert calls == [("robot_start_speeds", 30, -100)]


def test_set_acceleration_sends_the_preset(calls):
    Robot().set_acceleration("slow")
    assert calls == [("robot_set_acceleration", 1000, 1000)]


# -- events ---------------------------------------------------------------
