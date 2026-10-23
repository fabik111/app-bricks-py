# SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
#
# SPDX-License-Identifier: MPL-2.0

"""Unit tests for the Robot brick, with the Bridge replaced by a recorder."""

import threading
import time

import pytest

from arduino.app_bricks.robot import Robot
from arduino.app_bricks.robot import robot as robot_module
from arduino.app_utils import Bridge


@pytest.fixture
def calls(monkeypatch):
    recorded = []

    def call(method, *params, timeout=10):
        recorded.append((method, *params))
        return False if method == "robot_is_moving" else None

    monkeypatch.setattr(Bridge, "call", call)
    return recorded


@pytest.fixture
def fast_poll(monkeypatch):
    monkeypatch.setattr(robot_module, "POLL_INTERVAL", 0.001)


def wait_for(predicate, timeout=1.0):
    deadline = time.monotonic() + timeout
    while not predicate():
        assert time.monotonic() < deadline, "timed out"
        time.sleep(0.001)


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


def test_program_start_handlers_run_in_threads_on_start(calls):
    robot = Robot()
    seen = []

    @robot.when_program_starts
    def first():
        seen.append(("first", threading.current_thread() is not threading.main_thread()))

    @robot.when_program_starts
    def second():
        seen.append(("second", True))

    robot.start()
    wait_for(lambda: len(seen) == 2)
    assert sorted(seen) == [("first", True), ("second", True)]
    robot.stop()


def test_broadcast_runs_the_receivers_and_can_wait(calls):
    robot = Robot()
    seen = []

    @robot.when_event("go")
    def on_go():
        seen.append("go")

    robot.broadcast("other")
    robot.broadcast("go", wait=True)
    assert seen == ["go"]


def test_when_fires_on_the_rising_edge(calls, fast_poll):
    robot = Robot()
    flag = {"value": False}
    fired = []

    @robot.when(lambda: flag["value"])
    def on_flag():
        fired.append(1)

    robot.start()
    time.sleep(0.02)
    assert fired == []
    flag["value"] = True
    wait_for(lambda: len(fired) == 1)
    time.sleep(0.02)
    assert fired == [1], "a condition that stays true fires once"
    flag["value"] = False
    time.sleep(0.02)
    flag["value"] = True
    wait_for(lambda: len(fired) == 2)
    robot.stop()


def test_when_timer_after_uses_the_timer(calls, fast_poll, monkeypatch):
    now = {"t": 100.0}
    monkeypatch.setattr(robot_module.time, "monotonic", lambda: now["t"])
    robot = Robot()
    fired = []

    @robot.when_timer_after(5)
    def on_timer():
        fired.append(robot.timer())

    robot.start()
    now["t"] = 103.0
    time.sleep(0.02)
    assert fired == []
    now["t"] = 106.0
    wait_for(lambda: fired == [6.0])
    robot.reset_timer()
    assert robot.timer() == 0.0
    robot.stop()


def test_a_failing_handler_is_logged_not_raised(calls):
    robot = Robot()

    @robot.when_event("boom")
    def on_boom():
        raise RuntimeError("boom")

    robot.broadcast("boom", wait=True)


def test_a_running_handler_is_not_started_again(calls, fast_poll):
    robot = Robot()
    flag = {"value": False}
    release = threading.Event()
    started = []

    @robot.when(lambda: flag["value"])
    def slow():
        started.append(1)
        release.wait()

    robot.start()
    flag["value"] = True
    wait_for(lambda: len(started) == 1)
    flag["value"] = False
    time.sleep(0.02)
    flag["value"] = True
    time.sleep(0.02)
    assert started == [1], "the condition turned true again while the handler was running"
    release.set()
    robot.stop()


def test_registrations_also_work_as_callbacks(calls):
    robot = Robot()
    seen = []
    robot.when_event("go", lambda: seen.append("go"))
    robot.broadcast("go", wait=True)
    assert seen == ["go"]

    def handler():
        pass

    assert robot.when(lambda: False, handler) is handler, "the callback form returns the handler"


def test_when_changed_fires_on_each_new_value(calls, fast_poll):
    robot = Robot()
    reading = {"value": 0}
    seen = []
    robot.when_changed(lambda: reading["value"], lambda: seen.append(reading["value"]))
    robot.start()
    time.sleep(0.02)
    assert seen == [], "the first reading is the baseline"
    reading["value"] = 1
    wait_for(lambda: seen == [1])
    reading["value"] = 2
    wait_for(lambda: seen == [1, 2])
    robot.stop()
