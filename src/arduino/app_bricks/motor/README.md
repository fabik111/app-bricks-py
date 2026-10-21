# Motor brick

Control motors by port: run for rotations, degrees or seconds, start, stop, speed and position.

## Overview

The Motor brick drives the motors connected to the MCU, chosen by port letter on every call: one port, `"A"`, or a group that runs together, `"A+B"`, as SPIKE's port picker allows. A run blocks until the motors finish, like the SPIKE motor blocks it is modelled on, so a program reads as a sequence of movements. The brick is a thin client: the sketch does the motor control and exposes a small set of Bridge functions, listed below.

It is the Python side of the `motor_*` blocks of the Blockly editor in `blockly/`.

## Features

- Run a motor in a direction for rotations, degrees or seconds
- Run to an absolute or relative position
- Start and stop, with brake, hold or coast
- Speed and acceleration presets per port
- Read position, relative position, speed and power, one port at a time
- Drive several motors together with a port group like `"A+B"`

## Usage

```python
from arduino.app_bricks.motor import Motor
from arduino.app_utils import App

motor = Motor()
motor.set_speed("A", 75)

def loop():
    motor.run("A", "clockwise", 1, "rotations")
    motor.run("A", "counterclockwise", 90, "degrees")
    print(motor.position("A"))

App.run(user_loop=loop)
```

## Sketch contract

The sketch has to provide these functions through the Bridge. Ports are letters, speeds and powers are signed percentages, degrees are signed. The run functions return at once and `motor_is_running` tells when the run is over.

| Function | Arguments | Returns |
|---|---|---|
| `motor_run_degrees` | `port, degrees, speed` | nothing |
| `motor_run_time` | `port, milliseconds, speed` | nothing |
| `motor_go_to_position` | `port, degrees, speed, direction` with direction `shortest`, `clockwise` or `counterclockwise` | nothing |
| `motor_start` | `port, speed` | nothing |
| `motor_start_power` | `port, power` | nothing |
| `motor_stop` | `port, mode` with mode `brake`, `hold` or `coast` | nothing |
| `motor_is_running` | `port` | `bool` |
| `motor_position` | `port` | `int`, 0 to 359 |
| `motor_relative_position` | `port` | `int` |
| `motor_set_relative_position` | `port, degrees` | nothing |
| `motor_speed` | `port` | `int`, percent |
| `motor_power` | `port` | `int`, percent |
| `motor_set_acceleration` | `port, acceleration, deceleration` in degrees per second squared | nothing |

No sketch ships with this proof of concept. The sketch is out of scope, a third party will implement it against an interface still to be defined, so this contract is a stand-in: when the real interface exists, only this brick and the Robot brick change, the blocks and the generated programs do not.
