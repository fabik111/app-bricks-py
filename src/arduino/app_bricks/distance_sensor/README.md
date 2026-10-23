# Distance Sensor brick

Read an ultrasonic distance sensor by port, in cm, inches or percent.

## Overview

A placeholder. The brick exposes the API the SPIKE distance blocks need, `distance(port, unit)`, so the blocks editor can declare the sensor's blocks (`distance in cm`, `is closer than ... ?`, and the `when closer than ...` hat) and generate programs that use them. The implementation, a Bridge client of the sketch like the Motor brick, comes once the sensor hardware is chosen; until then every reading raises `NotImplementedError`.

## Usage

```python
from arduino.app_bricks.distance_sensor import DistanceSensor
from arduino.app_bricks.robot import Robot
from arduino.app_utils import App

robot = Robot()
distance_sensor = DistanceSensor()


@robot.when(lambda: distance_sensor.distance("A", "cm") < 10)
def when_close():
    robot.stop_moving()


App.run()
```
