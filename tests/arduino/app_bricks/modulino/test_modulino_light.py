# SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
#
# SPDX-License-Identifier: MPL-2.0

"""Unit tests for ModulinoLight, with the Bridge replaced by a fake board."""

import threading
import time

import pytest

from arduino.app_bricks.modulino import ModulinoLight, RGBColor
from arduino.app_bricks.modulino.modulino import _color_name
from arduino.app_utils import Bridge

NAME = "light_53"
WAIT = 2.0  # seconds, the most a test waits for a thread


class FakeBridge:
    """Answers the calls of a Modulino Light, with the color that the sensor sees."""

    def __init__(self):
        self.calls = []
        self.notifications = []
        self.color = (0, 0, 0)
        self.fail = False

    def call(self, method, *params, timeout=10):
        self.calls.append((method, *params))
        if method == "create_modulino":
            return NAME
        if method == f"{NAME}:getColor":
            if self.fail:
                return -1
            r, g, b = self.color
            return r << 16 | g << 8 | b
        return True

    def notify(self, method, *params):
        self.notifications.append((method, *params))

    def provide(self, method, handler):
        pass

    def color_reads(self):
        return sum(1 for call in self.calls if call[0] == f"{NAME}:getColor")


@pytest.fixture
def bridge(monkeypatch):
    fake = FakeBridge()
    monkeypatch.setattr(Bridge, "call", fake.call)
    monkeypatch.setattr(Bridge, "notify", fake.notify)
    monkeypatch.setattr(Bridge, "provide", fake.provide)
    monkeypatch.setattr(ModulinoLight, "POLL_INTERVAL_S", 0.005)
    return fake


@pytest.fixture
def light(bridge):
    sensor = ModulinoLight()
    yield sensor
    sensor.stop()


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


@pytest.mark.parametrize(
    ("color", "name"),
    [
        ((255, 0, 0), "red"),
        ((0, 255, 0), "green"),
        ((0, 0, 255), "blue"),
        ((255, 255, 0), "yellow"),
        ((0, 255, 255), "cyan"),
        ((255, 0, 255), "magenta"),
        ((255, 255, 255), "white"),
        ((200, 200, 210), "white"),  # light grey
        ((120, 30, 30), "red"),  # dark but not too dark
        ((255, 0, 40), "red"),  # hue near 360
        ((0, 0, 0), None),
        ((20, 10, 10), None),  # too dark
        ((128, 128, 128), None),  # grey
    ],
)
def test_color_name(color, name):
    assert _color_name(RGBColor(*color)) == name


def test_the_names_are_the_colors_of_the_class():
    names = {_color_name(RGBColor(r, g, b)) for r in range(0, 256, 15) for g in range(0, 256, 15) for b in range(0, 256, 15)}
    assert names == {*ModulinoLight.COLORS, None}


def test_get_color_name_reads_the_sensor(light, bridge):
    bridge.color = (0, 0, 200)
    assert light.get_color_name() == "blue"


def test_no_polling_without_an_event(light, bridge):
    time.sleep(0.05)
    assert bridge.color_reads() == 0


def test_on_color_runs_when_the_color_is_seen(light, bridge):
    red, blue = Recorder(), Recorder()
    light.on_color("red", red)
    light.on_color("blue", blue)
    bridge.color = (255, 0, 0)
    assert red.ran.wait(WAIT)
    assert blue.runs == 0
    bridge.color = (0, 0, 255)
    assert blue.ran.wait(WAIT)


def test_on_color_runs_again_only_after_another_color(light, bridge):
    red = Recorder()
    bridge.color = (255, 0, 0)
    light.on_color("red", red)
    assert red.ran.wait(WAIT)
    reads = bridge.color_reads()
    wait_until(lambda: bridge.color_reads() > reads + 3)
    assert red.runs == 1
    bridge.color = (0, 0, 0)
    reads = bridge.color_reads()
    wait_until(lambda: bridge.color_reads() > reads + 3)
    bridge.color = (255, 0, 0)
    wait_until(lambda: red.runs == 2)


def test_on_color_as_a_decorator_returns_the_function(light):
    @light.on_color("white")
    def seen():
        pass

    assert callable(seen) and seen.__name__ == "seen"


def test_a_failed_read_does_not_end_the_polling(light, bridge):
    green = Recorder()
    bridge.fail = True
    light.on_color("green", green)
    wait_until(lambda: bridge.color_reads() > 2)
    bridge.fail = False
    bridge.color = (0, 255, 0)
    assert green.ran.wait(WAIT)


def test_stop_ends_the_polling_and_forgets_the_events(light, bridge):
    red = Recorder()
    light.on_color("red", red)
    wait_until(lambda: bridge.color_reads() > 0)
    light.stop()
    reads = bridge.color_reads()
    bridge.color = (255, 0, 0)
    time.sleep(0.05)
    assert bridge.color_reads() == reads
    assert red.runs == 0
    assert bridge.notifications[-1] == ("delete_modulino", NAME)


@pytest.mark.parametrize(("color", "error"), [("orange", ValueError), ("Red", ValueError), (1, TypeError)])
def test_on_color_takes_a_color_of_the_list(light, color, error):
    with pytest.raises(error):
        light.on_color(color)
