"""Constants for the Marco integration."""

from datetime import timedelta
import logging
from typing import Final

DOMAIN: Final = "marco"
LOGGER = logging.getLogger(__package__)

# Marco allows 30 requests a minute with one token: this leaves room for actions.
SCAN_INTERVAL = timedelta(seconds=20)

# What Marco accepts in one message.
MAX_TITLE: Final = 120
MAX_MESSAGE: Final = 500
LEVELS: Final = ["info", "success", "warning", "urgent"]
