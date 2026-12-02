# SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
#
# SPDX-License-Identifier: MPL-2.0

"""Unit tests for ModulinoPixels, with the Bridge replaced by a fake board."""

import pytest

from arduino.app_bricks.modulino import ModulinoPixels, RGBColor
from arduino.app_utils import Bridge

NAME = "pixels_6c"


class FakeBridge:
    """Answers the calls of a Modulino Pixels and records them."""

    def __init__(self):
        self.calls = []

    def call(self, method, *params, timeout=10):
        self.calls.append((method, *params))
        if method == "create_modulino":
            return NAME
        return True

    def notify(self, method, *params):
        pass

    def sets(self):
        return [call[1:] for call in self.calls if call[0] == f"{NAME}:set"]


@pytest.fixture
def bridge(monkeypatch):
    fake = FakeBridge()
    monkeypatch.setattr(Bridge, "call", fake.call)
    monkeypatch.setattr(Bridge, "notify", fake.notify)
    return fake


@pytest.fixture
def pixels(bridge):
    modulino = ModulinoPixels()
    yield modulino
    modulino.stop()


def test_set_all_colors_sets_every_led(pixels, bridge):
    pixels.set_all_colors(RGBColor(0, 255, 0))
    assert bridge.sets() == [(idx, 0, 255, 0, 25) for idx in range(ModulinoPixels.LED_COUNT)]


def test_set_all_colors_takes_a_tuple_and_a_brightness(pixels, bridge):
    pixels.set_all_colors((255, 0, 255), 60)
    assert bridge.sets() == [(idx, 255, 0, 255, 60) for idx in range(ModulinoPixels.LED_COUNT)]


@pytest.mark.parametrize(
    ("color", "brightness", "error"),
    [((255, 0), 25, TypeError), ((256, 0, 0), 25, ValueError), ((0, 0, 0), 101, ValueError)],
)
def test_set_all_colors_checks_before_any_led_changes(pixels, bridge, color, brightness, error):
    with pytest.raises(error):
        pixels.set_all_colors(color, brightness)
    assert bridge.sets() == []
