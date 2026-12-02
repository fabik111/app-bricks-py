# SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
#
# SPDX-License-Identifier: MPL-2.0

import inspect
import threading
import time
from collections.abc import Callable, Hashable, Sequence

from .logger import Logger

logger = Logger("App")

type Handler = Callable[[], None]
# What a registration returns: a decorator that registers a function and returns it
type Decorator = Callable[[Handler], Handler]
# The same for an event of a brick, whose functions can take the values of the event
type EventHandler = Callable[..., None]
type EventDecorator = Callable[[EventHandler], EventHandler]

POLL_INTERVAL = 0.02

# Set while the app shuts down: the events of the bricks run no function then
_app_stopping = threading.Event()


class AppEvents:
    """The events of an app: functions that run when the app starts or stops, when a condition turns true or
    when a message is broadcast, each in its own thread.

    Each registration works as a decorator, `@events.on_condition(condition)`, and as a call, `events.on_condition(condition, handler)`.
    A registration also works while the app runs, except for `on_start`.
    """

    def __init__(self, ignore: Callable[[], bool] = lambda: False) -> None:
        self._ignore = ignore  # Tells that a registration must be dropped, see AppController
        self._starts: list[Handler] = []
        self._stops: list[Handler] = []
        self._watchers: list[tuple[Callable[[], bool], Handler]] = []  # (trigger, handler), the trigger is polled
        self._receivers: dict[str, list[Handler]] = {}
        self._timer_start = time.monotonic()
        self._stopped = threading.Event()  # Set while the app does not run
        self._stopped.set()
        self._watching = False  # True once the polling thread of this start exists
        self._lock = threading.Lock()

    def start(self) -> None:
        """Runs the app start functions and starts to poll the conditions."""
        _app_stopping.clear()
        with self._lock:
            # A new flag at each start, so that the polling thread of an earlier start ends
            self._stopped = threading.Event()
            self._watching = False
        self._timer_start = time.monotonic()
        for handler in self._starts:
            _spawn(handler)
        self._watch_if_needed()

    def _watch_if_needed(self) -> None:
        """Starts the polling thread once the app runs and has a condition to poll, so an app without one has no such thread."""
        with self._lock:
            if not self._stopped.is_set() and self._watchers and not self._watching:
                self._watching = True
                threading.Thread(target=self._watch, args=(self._stopped,), name="app-events", daemon=True).start()

    def stop(self) -> None:
        """Stops polling the conditions and the events of the bricks."""
        _app_stopping.set()
        self._stopped.set()

    def _add[T](self, items: list[T], item: T) -> None:
        if not self._ignore():
            items.append(item)

    def clear(self) -> None:
        """Forgets every registered function."""
        self.stop()
        _app_stopping.clear()
        self._starts.clear()
        self._stops.clear()
        self._watchers.clear()
        self._receivers.clear()

    def on_start(self, handler: Handler) -> Handler:
        if self._ignore():
            return handler
        if not self._stopped.is_set():
            logger.warning(f"on_start was called after the app started: {getattr(handler, '__name__', 'the function')} will not run")
            return handler
        self._starts.append(handler)
        return handler

    def on_stop(self, handler: Handler) -> Handler:
        self._add(self._stops, handler)
        return handler

    def run_stops(self, deadline: float) -> None:
        """Runs the app stop functions together and waits for them until the deadline, a monotonic time."""
        threads = [_spawn(handler) for handler in self._stops]
        for thread in threads:
            thread.join(max(0.0, deadline - time.monotonic()))
        late = [thread.name for thread in threads if thread.is_alive()]
        if late:
            logger.warning(f"Still running at shutdown, left behind: {', '.join(late)}")

    def on_timer(self, seconds: float, handler: Handler | None = None) -> Decorator:
        return self.on_condition(lambda: self.timer() > seconds, handler)

    def on_condition(self, condition: Callable[[], bool], handler: Handler | None = None) -> Decorator:
        trigger = _rising_edge(condition)

        def add(fn: Handler) -> None:
            self._add(self._watchers, (trigger, fn))
            self._watch_if_needed()

        return _registration(add, handler)

    def on_message(self, name: str, handler: Handler | None = None) -> Decorator:
        return _registration(lambda fn: self._add(self._receivers.setdefault(name, []), fn), handler)

    def broadcast(self, name: str, wait: bool = False) -> None:
        threads = [_spawn(handler) for handler in self._receivers.get(name, [])]
        if wait:
            for thread in threads:
                thread.join()

    def timer(self) -> float:
        return time.monotonic() - self._timer_start

    def reset_timer(self) -> None:
        self._timer_start = time.monotonic()

    def _watch(self, stopped: threading.Event) -> None:
        """Polls the triggers and runs a handler each time its trigger fires, unless it is still running."""
        threads: dict[int, threading.Thread] = {}
        while not stopped.is_set():
            # A copy at each round, so that a trigger registered while the app runs is polled too
            for i, (trigger, handler) in enumerate(list(self._watchers)):
                if trigger() and not (i in threads and threads[i].is_alive()):
                    threads[i] = _spawn(handler)
            # The pause is a wait on the stop flag, so the thread ends at once when the app stops
            stopped.wait(POLL_INTERVAL)


class BrickEvent:
    """An event of a brick: the functions to run when the brick fires it, each in its own thread.

    A brick creates it with `brick.event()`, registers functions with `on` and fires it from its own thread.
    Several functions can share a key. A function does not run again while it still runs, and no function
    runs once the app is stopping.

    An event can have values, such as the objects that were detected. The brick declares their names,
    `brick.event(values=["detections"])`, and gives them to `fire`. A function takes all of them or none.
    """

    def __init__(self, values: Sequence[str] = ()) -> None:
        """
        Args:
            values (Sequence[str]): The names of the values that `fire` gives to the functions. An event has no values by default.

        Raises:
            TypeError: If the values are not a list of names.
        """
        if isinstance(values, str) or not all(isinstance(value, str) for value in values):  # pyright: ignore[reportUnnecessaryIsInstance]
            raise TypeError("The values of an event are declared as a list of names.")
        self._values = tuple(values)
        # For each key, the functions with two flags: it takes the values, the brick waits for it
        self._handlers: dict[Hashable, dict[EventHandler, tuple[bool, bool]]] = {}
        self._threads: dict[tuple[Hashable, EventHandler], threading.Thread] = {}  # The last run of a function for a key
        self._lock = threading.Lock()

    def on(self, key: Hashable, handler: EventHandler | None = None, wait: bool = False) -> EventDecorator:
        """Registers a function for a key of the event, such as the keyword to detect.

        Args:
            key (Hashable): What the function waits for. `fire` runs the functions of the key that it is given.
            handler (callable, optional): The function to run. Without it, use the result as a decorator.
            wait (bool): True makes `fire` return only when this function has finished, so the brick pauses meanwhile.
                A brick that offers this choice to its users must work in both cases.

        Raises:
            TypeError: If the handler is not callable.
            ValueError: If the handler can be called neither with the values of the event nor without arguments.
        """

        def add(fn: EventHandler) -> None:
            if not callable(fn):
                raise TypeError("An event function must be callable.")
            takes_values = self._takes_values(fn)
            with self._lock:
                # A function given twice for a key is registered once, or it would run twice at the same time
                self._handlers.setdefault(key, {}).setdefault(fn, (takes_values, wait))

        def register(fn: EventHandler) -> EventHandler:
            add(fn)
            return fn

        if handler is not None:
            register(handler)
        return register

    def _takes_values(self, fn: EventHandler) -> bool:
        """Tells whether the function takes the values of the event, or raises if it fits neither form."""
        signature = inspect.signature(fn)
        if self._values and _accepts(signature, len(self._values)):
            return True
        if _accepts(signature, 0):
            return False
        if self._values:
            raise ValueError(f"An event function must be callable without arguments, or with the values of the event: {', '.join(self._values)}.")
        raise ValueError("An event function must be callable without arguments.")

    def fire(self, key: Hashable, *values: object) -> None:
        """Runs the functions registered for the key, unless the app is stopping.

        It returns at once, unless a function was registered with `wait`: then it returns when those functions have finished.

        Args:
            key (Hashable): The key of the functions to run.
            *values (object): The values of the event, as many as the event declares.

        Raises:
            TypeError: If the number of values is not the one that the event declares.
        """
        if len(values) != len(self._values):
            got = f"fire() got {len(values)} value{'' if len(values) == 1 else 's'}"
            if not self._values:
                # The brick gives values that it did not declare: the message says how to declare them
                raise TypeError(f"{got}, but this event declares none. Declare their names where the event is created: brick.event(values=[...]).")
            raise TypeError(f"{got}, but this event declares {len(self._values)}: {', '.join(self._values)}.")
        if _app_stopping.is_set():
            return
        with self._lock:
            handlers = [
                (fn, takes_values, wait)
                for fn, (takes_values, wait) in self._handlers.get(key, {}).items()
                if not ((key, fn) in self._threads and self._threads[key, fn].is_alive())
            ]
            threads = [_spawn(fn, *(values if takes_values else ())) for fn, takes_values, _ in handlers]
            self._threads.update({(key, fn): thread for (fn, _, _), thread in zip(handlers, threads)})
        for (_, _, wait), thread in zip(handlers, threads):
            # A function that never returns must not keep the brick from stopping with the app
            while wait and thread.is_alive() and not _app_stopping.is_set():
                thread.join(POLL_INTERVAL)


def _accepts(signature: inspect.Signature, count: int) -> bool:
    """Tells whether a function with this signature can be called with that many positional arguments."""
    try:
        signature.bind(*[None] * count)
    except TypeError:
        return False
    return True


def _registration(add: Callable[[Handler], None], handler: Handler | None) -> Decorator:
    """Registers the handler when it is given, and returns the decorator that registers one."""

    def register(fn: Handler) -> Handler:
        add(fn)
        return fn

    if handler is not None:
        register(handler)
    return register


def _rising_edge(condition: Callable[[], bool]) -> Callable[[], bool]:
    """A trigger that fires once each time the condition turns true. A condition that raises counts as false."""
    was_true = False
    failed = False

    def fires() -> bool:
        nonlocal was_true, failed
        try:
            is_true = bool(condition())
        except Exception:
            # Logged once, not at each poll, until the condition works again
            if not failed:
                logger.exception("Error in a condition, taken as false")
            failed = True
            is_true = False
        else:
            failed = False
        fired = is_true and not was_true
        was_true = is_true
        return fired

    return fires


def _spawn(handler: EventHandler, *values: object) -> threading.Thread:
    """Runs an event handler in its own thread, logging an exception instead of losing it."""

    def run() -> None:
        try:
            handler(*values)
        except SystemExit:
            # App.stop() ends the function that calls it this way
            pass
        except Exception:
            logger.exception(f"Error in {getattr(handler, '__name__', 'event handler')}")

    thread = threading.Thread(target=run, name=getattr(handler, "__name__", "event"), daemon=True)
    thread.start()
    return thread
