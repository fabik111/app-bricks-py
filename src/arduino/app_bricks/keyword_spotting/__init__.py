# SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
#
# SPDX-License-Identifier: MPL-2.0

from collections.abc import Callable
from arduino.app_internal.core.audio import AudioDetector
from arduino.app_peripherals.microphone import BaseMicrophone
from arduino.app_utils import brick, Logger
from arduino.app_utils.app_events import Decorator

logger = Logger("KeywordSpotting")


@brick
class KeywordSpotting(AudioDetector):
    """KeywordSpotting module for classifying audio data to detect keywords using a specified model.

    Processes continuous audio input to classify and detect specific keywords or phrases
    using pre-trained models. Supports both framework-provided models and custom models
    trained on Edge Impulse platform.
    """

    def __init__(self, mic: BaseMicrophone | None = None, confidence: float = 0.8, debounce_sec: float = 2.0) -> None:
        """Initialize the KeywordSpotting class.

        Args:
            mic (BaseMicrophone): Microphone instance for audio input.
                If None, a default Microphone will be initialized.
            confidence (float): Confidence level for detection between 0.0 and 1.0.
                Default is 0.8 (80%). Higher values reduce false positives.
            debounce_sec (float): Minimum seconds between repeated detections
                of the same keyword. Default is 2.0 seconds.

        Raises:
            ValueError: If the model information cannot be retrieved or if the model parameters are incomplete.
        """
        super().__init__(mic=mic, confidence=confidence, debounce_sec=debounce_sec)
        self._detected = brick.event()

    def on_detect(self, keyword: str, callback: Callable[[], None] | None = None, wait: bool = True) -> Decorator:
        """Register a function to run when a specific keyword is detected.

        It works as a call, `on_detect("hey_arduino", callback)`, and as a decorator, `@on_detect("hey_arduino")`.
        Several functions can be registered for the same keyword.

        Each function runs in its own thread. By default, detection pauses until the function returns, and the
        audio heard meanwhile is discarded. A function may therefore handle the whole request
        that follows the keyword (record it, answer it) without being triggered again by that request.
        A function that runs for long or never returns keeps the detection paused: register it with `wait=False`.

        Args:
            keyword (str): The keyword to check for in the classification results.
                Must match the keyword as defined in the model.
            callback (Callable[[], None], optional): Function to run when the keyword is detected.
                Must take no parameters and return None. Without it, use the result as a decorator.
            wait (bool): True, the default, pauses detection until the function returns.
                False lets detection go on while the function runs.

        Raises:
            TypeError: If callback is not callable.
            ValueError: If callback cannot be called without arguments.
        """
        keyword = keyword.lower()
        # The labels can be missing from the information of a model
        model_labels: list[str] = getattr(self.model_info, "labels", None) or []
        labels = [label.lower() for label in model_labels]
        if labels and keyword not in labels:
            logger.warning(f"'{keyword}' is not a keyword of the model, so it is never detected. The model has: {', '.join(labels)}")
        if keyword not in self.handlers:
            self._register_handler(keyword, lambda: self._detected.fire(keyword))
        return self._detected.on(keyword, callback, wait=wait)

    def start(self) -> None:
        """Start the KeywordSpotting module and begin processing audio data.

        Begins continuous audio stream processing and keyword detection.
        """
        super().start()

    def stop(self) -> None:
        """Stop the KeywordSpotting module and release resources.

        Stops audio processing and releases microphone and model resources.
        """
        super().stop()
