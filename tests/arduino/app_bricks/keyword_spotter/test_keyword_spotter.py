# SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
#
# SPDX-License-Identifier: MPL-2.0

import threading
import time
from unittest.mock import MagicMock

import pytest
from arduino.app_bricks.keyword_spotting import KeywordSpotting
from arduino.app_utils import app_events


@pytest.fixture(autouse=True)
def mock_dependencies(monkeypatch: pytest.MonkeyPatch):
    """Mock out docker-compose lookups and image helpers."""
    fake_compose = {"services": {"models-runner": {"ports": ["${BIND_ADDRESS:-127.0.0.1}:8100:8100"]}}}
    monkeypatch.setattr("arduino.app_internal.core.load_brick_compose_file", lambda cls: fake_compose)
    monkeypatch.setattr("arduino.app_internal.core.resolve_address", lambda host: "127.0.0.1")
    monkeypatch.setattr("arduino.app_internal.core.parse_docker_compose_variable", lambda x: [(None, None), (None, "8200")])

    class FakeResp:
        status_code = 200

        def json(self):
            return {
                "project": {
                    "deploy_version": 84,
                    "id": 412592,
                    "impulse_id": 1,
                    "impulse_name": "Time series data, Audio (MFCC), Neural Network (Keras) #1",
                    "name": "Tutorial: Responding to your voice",
                    "owner": "Edge Impulse Inc.",
                },
                "modelParameters": {
                    "has_visual_anomaly_detection": False,
                    "axis_count": 1,
                    "frequency": 16000,
                    "has_anomaly": 0,
                    "has_object_tracking": False,
                    "image_channel_count": 0,
                    "image_input_frames": 0,
                    "image_input_height": 0,
                    "image_input_width": 0,
                    "image_resize_mode": "none",
                    "inferencing_engine": 4,
                    "input_features_count": 15488,
                    "interval_ms": 0.0625,
                    "label_count": 3,
                    "labels": ["helloworld", "noise", "unknown"],
                    "model_type": "classification",
                    "sensor": 1,
                    "slice_size": 3872,
                    "thresholds": [],
                    "use_continuous_mode": True,
                    "sensorType": "microphone",
                },
            }

    def fake_get(
        self,
        url: str,
        method: str = "GET",
        data: dict | str = None,
        json: dict = None,
        headers: dict = None,
        timeout: int = 5,
    ):
        return FakeResp()

    # Mock the model info request to return a fake response
    monkeypatch.setattr("arduino.app_utils.http.get", lambda url, **kwargs: fake_get(None, url))


@pytest.fixture
def classifier():
    """Fixture to create an instance of KeywordSpotting.

    Returns:
        KeywordSpotting: An instance of the KeywordSpotting class.
    """
    return KeywordSpotting()


@pytest.fixture
def spotter():
    """A KeywordSpotting with a stand-in microphone, enough to register functions."""
    # An app that another test shut down must not keep the functions from running
    app_events._app_stopping.clear()
    return KeywordSpotting(mic=MagicMock())


def test_on_detect_runs_every_function_of_the_keyword(spotter: KeywordSpotting):
    seen = []

    spotter.on_detect("HelloWorld", lambda: seen.append("call"))

    @spotter.on_detect("helloworld")
    def decorated():
        seen.append("decorator")

    spotter.on_detect("noise", lambda: seen.append("noise"))

    # What the detection loop calls when it hears the keyword
    spotter.handlers["helloworld"]()
    assert sorted(seen) == ["call", "decorator"]


def test_detection_waits_for_the_functions_of_the_keyword(spotter: KeywordSpotting):
    seen = []

    @spotter.on_detect("helloworld")
    def slow():
        time.sleep(0.05)
        seen.append("done")

    spotter.handlers["helloworld"]()
    assert seen == ["done"]


def test_detection_does_not_wait_for_a_function_that_asks_it_not_to(spotter: KeywordSpotting):
    release = threading.Event()
    started = threading.Event()

    @spotter.on_detect("helloworld", wait=False)
    def endless():
        started.set()
        release.wait(5)

    started_at = time.monotonic()
    spotter.handlers["helloworld"]()
    assert started.wait(1)
    assert time.monotonic() - started_at < 1, "the detection waited for the function"
    release.set()


def test_on_detect_warns_about_a_keyword_that_the_model_does_not_have(spotter: KeywordSpotting, monkeypatch: pytest.MonkeyPatch):
    warnings = []
    monkeypatch.setattr("arduino.app_bricks.keyword_spotting.logger.warning", warnings.append)
    spotter.model_info.labels = ["Hey_Arduino", "noise"]

    spotter.on_detect("HEY_ARDUINO", lambda: None)
    assert warnings == []

    spotter.on_detect("hello", lambda: None)
    assert len(warnings) == 1 and "'hello'" in warnings[0] and "hey_arduino, noise" in warnings[0]

    for unknown in ([], None):
        spotter.model_info.labels = unknown
        spotter.on_detect("anything", lambda: None)
    del spotter.model_info.labels
    spotter.on_detect("anything", lambda: None)
    assert len(warnings) == 1, "no warning when the labels of the model are not known"


def test_on_detect_refuses_a_function_with_arguments(spotter: KeywordSpotting):
    with pytest.raises(ValueError):
        spotter.on_detect("helloworld", lambda x: None)
    with pytest.raises(TypeError):
        spotter.on_detect("helloworld", "not a function")
