# SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
#
# SPDX-License-Identifier: MPL-2.0

from typing import Literal

from arduino.app_utils import Logger, brick

logger = Logger("DistanceSensor")

type DistanceUnit = Literal["cm", "inches", "%"]

MESSAGE = "The distance sensor brick is an API placeholder for the blocks editor, it has no implementation yet"


@brick
class DistanceSensor:
    """Read an ultrasonic distance sensor by port, in cm, inches or percent of its range.

    A placeholder: the API is what the SPIKE distance blocks need, so the blocks editor can declare and generate
    them, and the implementation (a Bridge client of the sketch, like the Motor brick) will follow once the
    sensor hardware is chosen. Every reading raises NotImplementedError until then.
    """

    def __init__(self) -> None:
        """Create the brick."""

    def distance(self, port: str, unit: DistanceUnit = "cm") -> float:
        """The distance measured by the sensor on the port, in the unit."""
        raise NotImplementedError(MESSAGE)
