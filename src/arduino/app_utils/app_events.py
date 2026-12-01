# SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
#
# SPDX-License-Identifier: MPL-2.0

import threading
import time
from collections.abc import Callable

from .logger import Logger

logger = Logger("App")

type Handler = Callable[[], None]
# What a registration returns: a decorator that registers a function and returns it
type Decorator = Callable[[Handler], Handler]

POLL_INTERVAL = 0.02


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
        """Stops polling the conditions."""
        self._stopped.set()

    def _add[T](self, items: list[T], item: T) -> None:
        if not self._ignore():
            items.append(item)

    def clear(self) -> None:
        """Forgets every registered function."""
        self.stop()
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


def _spawn(handler: Handler) -> threading.Thread:
    """Runs an event handler in its own thread, logging an exception instead of losing it."""

    def run() -> None:
        try:
            handler()
        except SystemExit:
            # App.stop() ends the function that calls it this way
            pass
        except Exception:
            logger.exception(f"Error in {getattr(handler, '__name__', 'event handler')}")

    thread = threading.Thread(target=run, name=getattr(handler, "__name__", "event"), daemon=True)
    thread.start()
    return thread
