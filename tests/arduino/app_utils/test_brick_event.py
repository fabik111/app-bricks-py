# SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
#
# SPDX-License-Identifier: MPL-2.0

"""The events of a brick: the framework runs the functions registered for them, each in its own thread."""

import threading
import time

import pytest

from arduino.app_utils import app_events, brick
from arduino.app_utils.app_events import AppEvents


@pytest.fixture(autouse=True)
def app_not_stopping():
    """An app that another test shut down must not keep the events of this test from running."""
    app_events._app_stopping.clear()
    yield
    app_events._app_stopping.clear()


def wait_for(predicate, timeout=1.0):
    deadline = time.monotonic() + timeout
    while not predicate():
        assert time.monotonic() < deadline, "timed out"
        time.sleep(0.001)


def test_fire_runs_every_function_of_the_key_in_its_own_thread():
    event = brick.event()
    seen = []

    @event.on("a")
    def first():
        seen.append(("first", threading.current_thread().name))

    event.on("a", lambda: seen.append(("second", "")))
    event.on("b", lambda: seen.append(("other key", "")))

    event.fire("a")
    wait_for(lambda: len(seen) == 2)
    assert sorted(seen) == [("first", "first"), ("second", "")]


def test_fire_does_not_wait_for_a_slow_function():
    event = brick.event()
    release = threading.Event()
    event.on("a", lambda: release.wait(1))

    started_at = time.monotonic()
    event.fire("a")
    assert time.monotonic() - started_at < 0.5
    release.set()


def test_a_function_does_not_run_again_while_it_still_runs():
    event = brick.event()
    release = threading.Event()
    runs = []

    @event.on("a")
    def slow():
        runs.append(1)
        release.wait(1)

    event.fire("a")
    wait_for(lambda: runs)
    event.fire("a")
    release.set()
    wait_for(lambda: not event._threads["a", slow].is_alive())
    assert runs == [1]

    event.fire("a")
    wait_for(lambda: len(runs) == 2)


def test_a_function_given_twice_for_a_key_runs_once():
    event = brick.event()
    runs = []

    def handler():
        runs.append(1)
        time.sleep(0.02)

    event.on("a", handler, wait=True)
    event.on("a", handler, wait=True)
    event.fire("a")
    assert runs == [1]


def test_a_function_of_two_keys_runs_for_each_key():
    event = brick.event()
    release = threading.Event()
    runs = []

    def handler():
        runs.append(1)
        release.wait(1)

    event.on("a", handler)
    event.on("b", handler)
    event.fire("a")
    event.fire("b")
    wait_for(lambda: len(runs) == 2)
    release.set()


def test_fire_returns_when_the_functions_to_wait_for_have_finished():
    event = brick.event()
    release = threading.Event()
    seen = []

    @event.on("a", wait=True)
    def slow():
        time.sleep(0.05)
        seen.append("done")

    # fire does not wait for this one, as an endless stack of blocks asks
    event.on("a", lambda: release.wait(5))

    started_at = time.monotonic()
    event.fire("a")
    assert seen == ["done"]
    assert time.monotonic() - started_at < 1
    release.set()


def test_an_error_in_a_function_is_logged_and_the_others_still_run(monkeypatch):
    event = brick.event()
    seen = []
    logged = []
    monkeypatch.setattr(app_events.logger, "exception", logged.append)

    @event.on("a", wait=True)
    def broken():
        raise RuntimeError("boom")

    event.on("a", lambda: seen.append("ok"), wait=True)

    event.fire("a")
    assert seen == ["ok"]
    assert logged == ["Error in broken"]


def test_no_function_runs_once_the_app_is_stopping():
    events = AppEvents()
    event = brick.event()
    seen = []
    event.on("a", lambda: seen.append("ran"), wait=True)

    events.start()
    event.fire("a")
    events.stop()
    event.fire("a")
    assert seen == ["ran"]


def test_fire_gives_up_waiting_when_the_app_stops():
    events = AppEvents()
    events.start()
    event = brick.event()
    release = threading.Event()
    event.on("a", lambda: release.wait(5), wait=True)

    threading.Timer(0.05, events.stop).start()
    started_at = time.monotonic()
    event.fire("a")
    assert time.monotonic() - started_at < 1
    release.set()


def test_an_event_gives_its_values_to_the_functions_that_take_them():
    event = brick.event(values=["label", "confidence"])
    seen = []

    @event.on("detected", wait=True)
    def with_values(label, confidence):
        seen.append((label, confidence))

    @event.on("detected", wait=True)
    def without_values():
        seen.append("no values")

    event.on("detected", lambda *values: seen.append(values), wait=True)
    event.fire("detected", "cat", 0.9)
    assert sorted(seen, key=str) == [("cat", 0.9), ("cat", 0.9), "no values"]


def test_a_function_must_take_all_the_values_of_the_event_or_none():
    event = brick.event(values=["label", "confidence"])
    with pytest.raises(ValueError, match="label, confidence"):
        event.on("detected", lambda label: None)
    with pytest.raises(ValueError, match="label, confidence"):
        event.on("detected", lambda label, confidence, extra: None)
    event.on("detected", lambda label, confidence=None: None)


def test_fire_must_give_the_values_that_the_event_declares():
    event = brick.event(values=["label"])
    with pytest.raises(TypeError, match=r"got 0 values, but this event declares 1: label\."):
        event.fire("detected")
    with pytest.raises(TypeError, match=r"got 2 values, but this event declares 1: label\."):
        event.fire("detected", "cat", 0.9)


def test_fire_tells_a_brick_that_forgot_to_declare_its_values_how_to_declare_them():
    with pytest.raises(TypeError, match=r"got 1 value, but this event declares none.*brick\.event\(values=\[\.\.\.\]\)"):
        brick.event().fire("detected", "cat")


def test_the_values_of_an_event_are_declared_as_a_list_of_names():
    with pytest.raises(TypeError, match="list of names"):
        brick.event(values="label")
    with pytest.raises(TypeError, match="list of names"):
        brick.event(values=[1])


def test_a_function_must_be_callable_and_take_no_arguments():
    event = brick.event()
    with pytest.raises(TypeError):
        event.on("a", "not a function")
    with pytest.raises(ValueError):
        event.on("a", lambda x: None)
    with pytest.raises(ValueError):
        event.on("a")(lambda x: None)
