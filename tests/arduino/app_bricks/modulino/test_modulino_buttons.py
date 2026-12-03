# SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
#
# SPDX-License-Identifier: MPL-2.0

"""Unit tests for ModulinoButtons, with the Bridge replaced by a fake board."""

import threading
import time

import pytest

from arduino.app_bricks.modulino import ModulinoButtons
from arduino.app_utils import Bridge

NAME = "buttons_7c"
WAIT = 2.0  # seconds, the most a test waits for a thread


class FakeBridge:
    """Answers the calls of a Modulino Buttons and records the calls and the notifications."""

    def __init__(self):
        self.calls = []
        self.notifications = []
        self.provided = {}

    def call(self, method, *params, timeout=10):
        self.calls.append((method, *params))
        if method == "create_modulino":
            return NAME
        return True

    def notify(self, method, *params):
        self.notifications.append((method, *params))

    def provide(self, method, handler):
        self.provided[method] = handler

    def subscriptions(self):
        return [n for n in self.notifications if n[0] == "poll_subscribe"]

    def unsubscriptions(self):
        return [n for n in self.notifications if n[0] == "poll_unsubscribe"]

    def send(self, a, b, c):
        """The board notifies the state of the buttons, on the bridge thread in the real app."""
        self.provided[f"{NAME}_callback"](a, b, c)


@pytest.fixture
def bridge(monkeypatch):
    fake = FakeBridge()
    monkeypatch.setattr(Bridge, "call", fake.call)
    monkeypatch.setattr(Bridge, "notify", fake.notify)
    monkeypatch.setattr(Bridge, "provide", fake.provide)
    return fake


@pytest.fixture
def buttons(bridge):
    modulino = ModulinoButtons()
    yield modulino
    modulino.stop()


class Recorder:
    """An event function that counts its runs."""

    def __init__(self):
        self.runs = 0
        self.ran = threading.Event()

    def __call__(self):
        self.runs += 1
        self.ran.set()


def wait_until(condition):
    deadline = time.monotonic() + WAIT
    while not condition():
        assert time.monotonic() < deadline, "timed out"
        time.sleep(0.005)


def test_on_press_runs_only_for_its_button(buttons, bridge):
    a, b = Recorder(), Recorder()
    buttons.on_press("A", a)
    buttons.on_press("B", b)
    assert bridge.subscriptions() == [("poll_subscribe", NAME, 10)]
    bridge.send(1, 0, 0)
    assert a.ran.wait(WAIT)
    time.sleep(0.05)
    assert (a.runs, b.runs) == (1, 0)


def test_on_press_as_a_decorator_returns_the_function(buttons):
    @buttons.on_press("C")
    def pressed():
        pass

    assert callable(pressed) and pressed.__name__ == "pressed"


def test_on_release_runs_when_the_button_goes_up(buttons, bridge):
    pressed, released = Recorder(), Recorder()
    buttons.on_press("A", pressed)
    buttons.on_release("A", released)
    bridge.send(1, 0, 0)
    assert pressed.ran.wait(WAIT)
    assert released.runs == 0
    bridge.send(0, 0, 0)
    assert released.ran.wait(WAIT)
    assert pressed.runs == 1


def test_a_change_of_another_button_does_not_run_the_event_again(buttons, bridge):
    a = Recorder()
    buttons.on_press("A", a)
    bridge.send(1, 0, 0)
    assert a.ran.wait(WAIT)
    bridge.send(1, 1, 0)
    time.sleep(0.05)
    assert a.runs == 1


def test_is_pressed_follows_the_notifications(buttons, bridge):
    assert buttons.is_pressed("B") is False
    assert len(bridge.subscriptions()) == 1
    bridge.send(0, 1, 0)
    wait_until(lambda: buttons.is_pressed("B"))
    assert buttons.is_pressed("A") is False
    assert len(bridge.subscriptions()) == 1


def test_the_callback_and_the_events_share_one_subscription(buttons, bridge):
    a = Recorder()
    states = []
    buttons.on_press("A", a)
    buttons.set_on_change_callback(lambda *state: states.append(state))
    bridge.send(1, 0, 1)
    assert a.ran.wait(WAIT)
    wait_until(lambda: states == [(1, 0, 1)])
    assert len(bridge.subscriptions()) == 1


def test_removing_the_callback_keeps_the_events(buttons, bridge):
    a = Recorder()
    buttons.on_press("A", a)
    buttons.set_on_change_callback(lambda *state: None)
    buttons.remove_on_change_callback()
    assert bridge.unsubscriptions() == []
    bridge.send(1, 0, 0)
    assert a.ran.wait(WAIT)


def test_removing_the_only_callback_stops_the_notifications(buttons, bridge):
    buttons.set_on_change_callback(lambda *state: None)
    buttons.remove_on_change_callback()
    assert bridge.unsubscriptions() == [("poll_unsubscribe", NAME)]
    buttons.set_on_change_callback(lambda *state: None)
    assert len(bridge.subscriptions()) == 2


def test_stop_forgets_the_state(buttons, bridge):
    assert buttons.is_pressed("A") is False
    bridge.send(1, 0, 0)
    wait_until(lambda: buttons.is_pressed("A"))
    buttons.stop()
    buttons.start()
    assert buttons.is_pressed("A") is False


@pytest.mark.parametrize(("button", "error"), [("D", ValueError), ("a", ValueError), (0, TypeError)])
def test_a_button_is_a_b_or_c(buttons, button, error):
    with pytest.raises(error):
        buttons.is_pressed(button)
    with pytest.raises(error):
        buttons.on_press(button)
    with pytest.raises(error):
        buttons.on_release(button)


def test_set_leds(buttons, bridge):
    buttons.set_leds(True, False, True)
    assert bridge.calls[-1] == (f"{NAME}:setLeds", True, False, True)
