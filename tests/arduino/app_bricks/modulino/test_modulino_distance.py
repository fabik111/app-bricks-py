# SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
#
# SPDX-License-Identifier: MPL-2.0

"""Unit tests for ModulinoDistance, with the Bridge replaced by a fake board."""

import math
import threading

import pytest

from arduino.app_bricks.modulino import ModulinoDistance
from arduino.app_utils import Bridge, app_events

NAME = "distance_29"
WAIT = 2.0  # seconds, the most a test waits for a thread


class FakeBridge:
    """Answers the calls of a Modulino Distance and records the calls and the notifications."""

    def __init__(self):
        self.calls = []
        self.notifications = []
        self.provided = {}
        self.distance = 234.0

    def call(self, method, *params, timeout=10):
        self.calls.append((method, *params))
        if method == "create_modulino":
            return NAME
        if method == f"{NAME}:getDistance":
            return self.distance
        return True

    def notify(self, method, *params):
        self.notifications.append((method, *params))

    def provide(self, method, handler):
        self.provided[method] = handler

    def thresholds(self):
        return [call[1:] for call in self.calls if call[0] == f"{NAME}:setThreshold"]

    def subscriptions(self):
        return [n for n in self.notifications if n[0] == "poll_subscribe"]

    def send(self, state, distance_mm=100):
        """The board notifies a new state, on the bridge thread in the real app."""
        self.provided[f"{NAME}_callback"](state, distance_mm, 0)


@pytest.fixture
def bridge(monkeypatch):
    fake = FakeBridge()
    monkeypatch.setattr(Bridge, "call", fake.call)
    monkeypatch.setattr(Bridge, "notify", fake.notify)
    monkeypatch.setattr(Bridge, "provide", fake.provide)
    return fake


@pytest.fixture
def distance(bridge):
    sensor = ModulinoDistance()
    yield sensor
    sensor.stop()


class Recorder:
    """An event function that counts its runs and can be held running."""

    def __init__(self, hold=False):
        self.runs = 0
        self.ran = threading.Event()
        self.release = threading.Event()
        if not hold:
            self.release.set()

    def __call__(self):
        self.runs += 1
        self.ran.set()
        self.release.wait(WAIT)


def test_get_distance_in_each_unit(distance, bridge):
    assert distance.get_distance() == 234.0
    assert distance.get_distance("mm") == 234.0
    assert distance.get_distance("cm") == pytest.approx(23.4)
    assert distance.get_distance("inches") == 9.21


def test_get_distance_without_a_valid_measure_is_nan_in_every_unit(distance, bridge):
    bridge.distance = math.nan
    assert all(math.isnan(distance.get_distance(unit)) for unit in ("mm", "cm", "inches"))


def test_get_distance_checks_the_unit(distance):
    with pytest.raises(ValueError):
        distance.get_distance("m")
    with pytest.raises(TypeError):
        distance.get_distance(10)


def test_closer_than_alone_is_the_threshold_with_the_default_hysteresis(distance, bridge):
    @distance.on_closer_than(20, "cm")
    def near():
        pass

    assert bridge.thresholds() == [(200, 20)]
    assert bridge.subscriptions() == [("poll_subscribe", NAME, 20)]


def test_farther_than_alone_runs_at_its_value(distance, bridge):
    distance.on_farther_than(30, "cm", lambda: None)
    assert bridge.thresholds() == [(280, 20)]


def test_farther_than_sets_the_hysteresis_of_closer_than(distance, bridge):
    distance.on_closer_than(10, "cm", lambda: None)
    distance.on_farther_than(30, "cm", lambda: None)
    assert bridge.thresholds()[-1] == (100, 200)
    distance.on_closer_than(10, "cm", lambda: None)
    assert bridge.thresholds()[-1] == (100, 200)
    assert len(bridge.subscriptions()) == 1


def test_the_same_value_for_both_has_no_hysteresis(distance, bridge):
    distance.on_farther_than(20, "cm", lambda: None)
    distance.on_closer_than(20, "cm", lambda: None)
    assert bridge.thresholds()[-1] == (200, 0)


def test_farther_than_below_closer_than_is_refused(distance, bridge):
    distance.on_closer_than(30, "cm", lambda: None)
    with pytest.raises(ValueError):
        distance.on_farther_than(10, "cm", lambda: None)
    assert bridge.thresholds() == [(300, 20)]


def test_one_value_for_each_event(distance, bridge):
    distance.on_closer_than(10, "cm", lambda: None)
    with pytest.raises(ValueError):
        distance.on_closer_than(15, "cm", lambda: None)
    distance.on_farther_than(30, "cm", lambda: None)
    with pytest.raises(ValueError):
        distance.on_farther_than(40, "cm", lambda: None)


def test_the_value_and_the_function_are_checked(distance, bridge):
    with pytest.raises(ValueError):
        distance.on_closer_than(0, "cm")
    with pytest.raises(TypeError):
        distance.on_closer_than(True, "cm")
    with pytest.raises(ValueError):
        distance.on_closer_than(20, "m")
    with pytest.raises(TypeError):
        distance.on_closer_than(20, "cm")(42)
    assert bridge.thresholds() == []


def test_the_decorator_returns_the_function(distance):
    def near():
        pass

    assert distance.on_closer_than(20, "cm")(near) is near


def test_near_runs_the_closer_functions_and_far_the_farther_ones(distance, bridge):
    near_a, near_b, far = Recorder(), Recorder(), Recorder()
    distance.on_closer_than(10, "cm", near_a)
    distance.on_closer_than(10, "cm", near_b)
    distance.on_farther_than(30, "cm", far)

    bridge.send(ModulinoDistance.NEAR)
    assert near_a.ran.wait(WAIT) and near_b.ran.wait(WAIT)
    assert far.runs == 0

    bridge.send(ModulinoDistance.FAR)
    assert far.ran.wait(WAIT)


def test_a_function_does_not_run_again_while_it_runs(distance, bridge):
    near = Recorder(hold=True)
    distance.on_closer_than(10, "cm", near)
    bridge.send(ModulinoDistance.NEAR)
    assert near.ran.wait(WAIT)
    near.ran.clear()
    bridge.send(ModulinoDistance.FAR)
    bridge.send(ModulinoDistance.NEAR)
    assert not near.ran.wait(0.2)
    near.release.set()
    assert near.runs == 1


def test_a_function_given_twice_runs_once(distance, bridge):
    near = Recorder()
    distance.on_closer_than(10, "cm", near)
    distance.on_closer_than(10, "cm", near)
    bridge.send(ModulinoDistance.NEAR)
    assert near.ran.wait(WAIT)
    threading.Event().wait(0.1)  # time for a second run, if there were one
    assert near.runs == 1


def test_no_function_runs_once_the_app_is_stopping(distance, bridge):
    near = Recorder()
    distance.on_closer_than(10, "cm", near)
    app_events._app_stopping.set()
    bridge.send(ModulinoDistance.NEAR)
    assert not near.ran.wait(0.2)


def test_a_function_that_raises_runs_again(distance, bridge):
    threads = []

    def near():
        threads.append(threading.current_thread())
        raise RuntimeError("boom")

    distance.on_closer_than(10, "cm", near)
    for runs in (1, 2):
        bridge.send(ModulinoDistance.NEAR)
        _wait_for(lambda: len(threads) == runs)
        threads[-1].join(WAIT)  # ended by the exception, so the next event runs it again
    assert len(threads) == 2


def _wait_for(condition):
    done = threading.Event()
    for _ in range(int(WAIT / 0.01)):
        if condition():
            return
        done.wait(0.01)
    raise AssertionError("timed out")


def test_events_and_threshold_callback_exclude_each_other(distance, bridge):
    distance.on_closer_than(10, "cm", lambda: None)
    with pytest.raises(RuntimeError):
        distance.set_threshold_callback(100, lambda state, mm: None)

    distance.remove_threshold_callback()
    distance.set_threshold_callback(100, lambda state, mm: None)
    with pytest.raises(RuntimeError):
        distance.on_closer_than(10, "cm", lambda: None)

    distance.remove_threshold_callback()
    distance.on_closer_than(50, "cm", lambda: None)
    assert bridge.thresholds()[-1] == (500, 20)


def test_remove_forgets_the_values_of_the_events(distance, bridge):
    distance.on_closer_than(10, "cm", lambda: None)
    distance.remove_threshold_callback()
    distance.on_closer_than(15, "cm", lambda: None)
    assert bridge.thresholds()[-1] == (150, 20)
    assert len(bridge.subscriptions()) == 2
