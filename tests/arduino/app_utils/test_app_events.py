# SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
#
# SPDX-License-Identifier: MPL-2.0

"""The events of an app: functions that run when the app starts, on a condition, on the timer or on a broadcast."""

import signal
import sys
import threading
import time

import pytest

from arduino.app_utils import app as app_module
from arduino.app_utils import app_events
from arduino.app_utils.app import AppController
from arduino.app_utils.app_events import AppEvents


@pytest.fixture
def fast_poll(monkeypatch):
    monkeypatch.setattr(app_events, "POLL_INTERVAL", 0.001)


@pytest.fixture
def events():
    events = AppEvents()
    yield events
    events.clear()


def wait_for(predicate, timeout=1.0):
    deadline = time.monotonic() + timeout
    while not predicate():
        assert time.monotonic() < deadline, "timed out"
        time.sleep(0.001)


def test_app_start_handlers_run_in_threads_on_start(events):
    seen = []

    @events.on_start
    def first():
        seen.append(("first", threading.current_thread() is not threading.main_thread()))

    @events.on_start
    def second():
        seen.append(("second", True))

    events.start()
    wait_for(lambda: len(seen) == 2)
    assert sorted(seen) == [("first", True), ("second", True)]


def test_broadcast_runs_the_receivers_and_can_wait(events):
    seen = []

    @events.on_message("go")
    def on_go():
        seen.append("go")

    events.broadcast("other")
    events.broadcast("go", wait=True)
    assert seen == ["go"]


def test_on_condition_fires_on_the_rising_edge(events, fast_poll):
    flag = {"value": False}
    fired = []

    @events.on_condition(lambda: flag["value"])
    def on_flag():
        fired.append(1)

    events.start()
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


def test_on_timer_uses_the_timer(events, fast_poll, monkeypatch):
    now = {"t": 100.0}
    monkeypatch.setattr(app_events.time, "monotonic", lambda: now["t"])
    fired = []

    @events.on_timer(5)
    def on_timer():
        fired.append(events.timer())

    events.start()
    now["t"] = 103.0
    time.sleep(0.02)
    assert fired == []
    now["t"] = 106.0
    wait_for(lambda: fired == [6.0])
    events.reset_timer()
    assert events.timer() == 0.0


def test_a_failing_handler_is_logged_not_raised(events):
    @events.on_message("boom")
    def on_boom():
        raise RuntimeError("boom")

    events.broadcast("boom", wait=True)


def test_a_running_handler_is_not_started_again(events, fast_poll):
    flag = {"value": False}
    release = threading.Event()
    started = []

    @events.on_condition(lambda: flag["value"])
    def slow():
        started.append(1)
        release.wait()

    events.start()
    flag["value"] = True
    wait_for(lambda: len(started) == 1)
    flag["value"] = False
    time.sleep(0.02)
    flag["value"] = True
    time.sleep(0.02)
    assert started == [1], "the condition turned true again while the handler was running"
    release.set()


def test_a_condition_that_raises_counts_as_false_and_the_polling_goes_on(events, fast_poll, monkeypatch):
    logged = []
    monkeypatch.setattr(app_events.logger, "exception", logged.append)
    state = {"fail": True, "value": False}
    fired = []

    def condition():
        if state["fail"]:
            raise RuntimeError("sensor glitch")
        return state["value"]

    events.on_condition(condition, lambda: fired.append("condition"))
    events.on_condition(lambda: state["value"], lambda: fired.append("other"))
    events.start()
    time.sleep(0.02)
    assert len(logged) == 1, "the error is logged once, not at each poll"
    state["fail"] = False
    state["value"] = True
    wait_for(lambda: sorted(fired) == ["condition", "other"])


def test_a_registration_works_while_the_app_runs(events, fast_poll):
    fired = []
    events.start()
    time.sleep(0.02)
    events.on_condition(lambda: True, lambda: fired.append("condition"))
    events.on_timer(0, lambda: fired.append("timer"))
    wait_for(lambda: sorted(fired) == ["condition", "timer"])


def polling_threads():
    return [thread for thread in threading.enumerate() if thread.name == "app-events"]


def test_the_polling_thread_starts_only_with_a_condition_or_a_timer(events, fast_poll):
    wait_for(lambda: polling_threads() == [])
    events.on_start(lambda: None)
    events.on_message("go", lambda: None)
    events.start()
    time.sleep(0.02)
    assert polling_threads() == [], "an app without a condition or a timer polls nothing"
    events.on_timer(1000, lambda: None)
    events.on_condition(lambda: False, lambda: None)
    assert len(polling_threads()) == 1, "one thread polls every condition and timer"
    events.stop()
    wait_for(lambda: polling_threads() == [])


def test_the_polling_thread_pauses_without_time_sleep_and_ends_at_once_on_stop(events, monkeypatch):
    # Some tests of the bricks replace time.sleep for the whole process: the polling must not depend on it
    sleeps = []
    monkeypatch.setattr(app_events.time, "sleep", sleeps.append)
    monkeypatch.setattr(app_events, "POLL_INTERVAL", 5.0)
    polled = threading.Event()

    def condition():
        polled.set()
        return False

    events.on_condition(condition, lambda: None)
    events.start()
    assert polled.wait(1.0), "the condition was not polled"
    (thread,) = polling_threads()
    events.stop()
    thread.join(1.0)
    assert not thread.is_alive(), "the thread waited for the end of its pause"
    assert sleeps == []


def test_on_start_after_the_start_warns_and_does_not_run(events, monkeypatch):
    warnings = []
    monkeypatch.setattr(app_events.logger, "warning", warnings.append)
    seen = []
    events.start()

    def late():
        seen.append("late")

    assert events.on_start(late) is late
    events.stop()
    events.start()
    time.sleep(0.02)
    assert seen == []
    assert len(warnings) == 1 and "late" in warnings[0]


def test_registrations_also_work_as_callbacks(events):
    seen = []
    events.on_message("go", lambda: seen.append("go"))
    events.broadcast("go", wait=True)
    assert seen == ["go"]

    def handler():
        pass

    assert events.on_message("go")(handler) is handler, "the decorator returns the function"


def test_clear_forgets_the_registered_functions(events):
    seen = []
    events.on_start(lambda: seen.append("start"))
    events.on_message("go", lambda: seen.append("go"))
    events.clear()
    events.start()
    events.broadcast("go", wait=True)
    time.sleep(0.02)
    assert seen == []


def test_the_app_runs_its_events_after_the_bricks_are_started(monkeypatch):
    app = AppController()
    order = []
    done = threading.Event()

    class Brick:
        def start(self):
            order.append("brick started")

        def stop(self):
            order.append("brick stopped")

    @app.on_start
    def on_start():
        order.append("app start function")
        done.set()

    @app.on_stop
    def on_stop():
        order.append("app stop function")

    def loop(user_loop=None):
        assert done.wait(1.0), "the app start function did not run"
        return 0

    app.register(Brick())
    monkeypatch.setattr(app, "loop", loop)
    monkeypatch.setattr(app, "_is_framework_managed", lambda: False)
    app.run()
    assert order == ["brick started", "app start function", "app stop function", "brick stopped"]


def test_a_slow_stop_function_is_left_behind_and_the_bricks_still_stop(monkeypatch):
    app = AppController()
    stopped = []
    release = threading.Event()

    class Brick:
        def stop(self):
            stopped.append("brick")

    app.on_stop(lambda: release.wait(5.0))
    app.register(Brick())
    monkeypatch.setattr(app_module, "SHUTDOWN_STOP_FUNCTIONS_BUDGET_S", 0.05)
    monkeypatch.setattr(app, "loop", lambda user_loop=None: 0)
    monkeypatch.setattr(app, "_is_framework_managed", lambda: False)
    started_at = time.monotonic()
    app.run()
    release.set()
    assert time.monotonic() - started_at < 1.0, "the shutdown waited for the stop function"
    assert stopped == ["brick"]


def test_the_app_registers_and_broadcasts_events():
    app = AppController()
    seen = []

    @app.on_message("go")
    def on_go():
        seen.append(app.timer() >= 0)

    app.broadcast("go", wait=True)
    assert seen == [True]


def test_stop_sends_the_stop_signal_to_the_main_thread(monkeypatch):
    sent = []
    monkeypatch.setattr(signal, "pthread_kill", lambda thread_id, signum: sent.append((thread_id, signum)))
    app = AppController()
    app.stop()
    app.stop()
    assert sent == [(threading.main_thread().ident, signal.SIGTERM)], "only the first stop sends the signal"


def test_stop_from_an_event_ends_the_function_that_calls_it(monkeypatch):
    sent = []
    monkeypatch.setattr(signal, "pthread_kill", lambda thread_id, signum: sent.append((thread_id, signum)))
    app = AppController()
    seen = []

    @app.on_message("stop")
    def stops():
        seen.append("before")
        app.stop()
        seen.append("after")

    app.broadcast("stop", wait=True)
    app.broadcast("stop", wait=True)
    assert seen == ["before", "before"], "a later stop ends its function too"
    assert sent == [(threading.main_thread().ident, signal.SIGTERM)]


@pytest.mark.parametrize("with_loop_function", [False, True])
def test_stop_ends_the_loop_where_a_signal_cannot_reach_the_main_thread(monkeypatch, with_loop_function):
    # As on Windows: the signal is raised in the calling thread, and the main thread never sees it
    raised = []
    monkeypatch.setattr(app_module.sys, "platform", "win32")
    monkeypatch.setattr(signal, "raise_signal", raised.append)
    app = AppController()
    app.on_message("stop", app.stop)
    turns = []

    def user_loop():
        turns.append(1)
        if len(turns) == 1:
            app.broadcast("stop", wait=True)

    if not with_loop_function:
        threading.Timer(0.05, lambda: app.broadcast("stop")).start()
    # loop() installs its own handler for the stop signal
    monkeypatch.setattr(signal, "signal", lambda signum, handler: None)
    started_at = time.monotonic()
    code = app.loop(user_loop if with_loop_function else None)
    assert code == 128 + signal.SIGTERM
    assert time.monotonic() - started_at < 0.9, "the loop did not wait for its next wake-up"
    assert raised == [signal.SIGTERM]
    assert turns == ([1] if with_loop_function else [])


def test_a_script_run_again_by_a_framework_does_not_register_again(monkeypatch):
    app = AppController()
    seen = []
    app.on_message("go", lambda: seen.append("first run"))
    monkeypatch.setattr(app, "_running", True)
    monkeypatch.setattr(app, "_is_framework_managed", lambda: True)
    monkeypatch.setitem(sys.modules, "streamlit", object())
    app.on_message("go", lambda: seen.append("second run"))
    app.on_start(lambda: seen.append("start"))
    app.on_stop(lambda: seen.append("stop"))
    app.on_timer(0, lambda: seen.append("timer"))
    events = app._events
    assert (len(events._starts), len(events._stops), len(events._watchers), len(events._receivers["go"])) == (0, 0, 0, 1)
    app.broadcast("go", wait=True)
    assert seen == ["first run"]


def test_stop_does_nothing_while_the_app_shuts_down(monkeypatch):
    raised = []
    monkeypatch.setattr(signal, "pthread_kill", lambda thread_id, signum: raised.append(signum))
    app = AppController()
    # A stop function that asks to stop again must not interrupt the shutdown
    app.on_stop(app.stop)
    monkeypatch.setattr(app, "loop", lambda user_loop=None: 0)
    monkeypatch.setattr(app, "_is_framework_managed", lambda: False)
    app.run()
    assert raised == []
