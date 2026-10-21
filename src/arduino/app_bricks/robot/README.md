# Robot brick

Drive a two-wheeled robot as a whole: move, steer, start and stop, like a SPIKE motor pair.

## Overview

The Robot brick moves the robot with high-level commands, move forward 30 cm, turn with a steering of 50, stop. The robot has two wheel motors, left and right, whose ports the brick tells the sketch; the sketch running on the MCU turns each command into the motion of the two wheels. A move blocks until the robot finishes, like the SPIKE movement blocks it is modelled on. Distances can be given in rotations, degrees, seconds, cm or inches.

It is the Python side of the `robot_*` blocks of the Blockly editor in `blockly/`.

## Features

- Move straight forward or back for a given amount
- Steer from -100 (spin left) to 100 (spin right) for a given amount
- Start and stop, with brake, hold or coast
- Drive the left and right wheels at their own speeds
- Wheel motor ports, speed, distance per wheel rotation and acceleration presets

## Usage

```python
from arduino.app_bricks.robot import Robot
from arduino.app_utils import App

robot = Robot()
robot.set_pair("A", "B")
robot.set_speed(50)

def loop():
    robot.move("forward", 30, "cm")
    robot.steer(100, 180, "degrees")

App.run(user_loop=loop)
```

`App.run()` calls the brick's `start()`, which tells the sketch the wheel motor ports, and its `stop()` on shutdown, which stops the robot. The block methods are `start_moving` and `stop_moving`.

## Sketch contract

The sketch has to provide these functions through the Bridge. Speeds are signed percentages, negative means backwards. Steering goes from -100 (spin left) through 0 (straight) to 100 (spin right). Units are `rotations`, `degrees`, `seconds` or `cm`, the brick converts inches to cm. `robot_move` returns at once and `robot_is_moving` tells when the move is over.

| Function | Arguments | Returns |
|---|---|---|
| `robot_set_motors` | `left, right` port letters | nothing |
| `robot_move` | `steering, speed, amount, unit` | nothing |
| `robot_start` | `steering, speed` | nothing |
| `robot_start_speeds` | `left, right` | nothing |
| `robot_stop` | `mode` with mode `brake`, `hold` or `coast` | nothing |
| `robot_is_moving` | none | `bool` |
| `robot_set_distance_per_rotation` | `cm` | nothing |
| `robot_set_acceleration` | `acceleration, deceleration` in degrees per second squared | nothing |

No sketch ships with this proof of concept. The sketch is out of scope, a third party will implement it against an interface still to be defined, so this contract is a stand-in, see the Motor brick README.
