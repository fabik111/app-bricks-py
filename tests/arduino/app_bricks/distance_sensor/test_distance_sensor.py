# SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
#
# SPDX-License-Identifier: MPL-2.0

"""The distance sensor is an API placeholder: it must build and say so when read."""

import pytest

from arduino.app_bricks.distance_sensor import DistanceSensor


def test_reading_is_not_implemented_yet():
    with pytest.raises(NotImplementedError):
        DistanceSensor().distance("A", "cm")
