# Robot brick

Drive a two-wheeled robot as a whole and run its program as events, like a SPIKE hub and its motor pair.

## Overview

The Robot brick moves the robot with high-level commands, move forward 30 cm, turn with a steering of 50, stop. The robot has two wheel motors, left and right, whose ports the brick tells the sketch; the sketch running on the MCU turns each command into the motion of the two wheels. A move blocks until the robot finishes, like the SPIKE movement blocks it is modelled on. Distances can be given in rotations, degrees, seconds, cm or inches.

It also runs the program the SPIKE way: functions decorated from the robot instance are the event stacks, started by `App.run()` along with the bricks, so a program reads as a list of "when ... do ..." without threads in sight.

It is the Python side of the `robot_*` blocks and of the event, timer and broadcast blocks of the Blockly editor in `blockly/`.

## Features

- Move straight forward or back for a given amount
- Steer from -100 (spin left) to 100 (spin right) for a given amount
- Start and stop, with brake, hold or coast
- Drive the left and right wheels at their own speeds
- Wheel motor ports, speed, distance per wheel rotation and acceleration presets
- Events: `when_program_starts`, `when_timer_after`, `when`, `when_changed`, `when_event` and `broadcast`, usable as decorators or as callbacks, a timer, and `stop_program`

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

A program as events, the shape the blocks editor generates:

```python
from arduino.app_bricks.motor import Motor
from arduino.app_bricks.robot import Robot
from arduino.app_utils import App

robot = Robot()
motor = Motor()


@robot.when_program_starts
def run_motor():
    motor.run("A", "clockwise", 1, "rotations")


@robot.when_timer_after(5)
def after_five_seconds():
    robot.broadcast("stop")


@robot.when_event("stop")
def stop_motor():
    motor.stop_motor("A")
    robot.stop_program()


App.run()
```

`App.run()` calls the brick's `start()`, which tells the sketch the wheel motor ports and runs the events: each `when_program_starts` function in its own thread, and a watcher that runs a `when_timer_after` or `when` function each time its condition turns true. `broadcast` runs the `when_event` functions of that name, in threads, waiting for them when asked. Every registration also works as a plain call, `robot.when(lambda: distance_sensor.distance("A") < 10, stop_robot)`, for programs written by hand; sensors take part as predicates, the robot polls them. `stop()` on shutdown stops the robot. The block methods for moving are `start_moving` and `stop_moving`.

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
