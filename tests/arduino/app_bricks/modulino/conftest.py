# SPDX-FileCopyrightText: Copyright (C) Arduino s.r.l. and/or its affiliated companies
#
# SPDX-License-Identifier: MPL-2.0

import pytest

from arduino.app_utils import app_events


@pytest.fixture(autouse=True)
def app_not_stopping():
    """An app that another test shut down must not keep the events of the Modulini from running."""
    app_events._app_stopping.clear()
    yield
    app_events._app_stopping.clear()
