"""Client for Marco's webhook API (docs/API.md in Marco's repository)."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from aiohttp import ClientError, ClientSession, ClientTimeout
from yarl import URL

TIMEOUT = ClientTimeout(total=10)


class MarcoError(Exception):
    """Marco answered with an error."""


class MarcoConnectionError(MarcoError):
    """Marco could not be reached, or something else answers at that address."""


class MarcoAuthError(MarcoError):
    """The token is not valid."""


class MarcoScopeError(MarcoAuthError):
    """The token may not do this."""

    def __init__(self, scope: str) -> None:
        """Remember which permission is missing."""
        super().__init__(f"The token does not have the {scope} permission")
        self.scope = scope


@dataclass(frozen=True, kw_only=True)
class Target:
    """A screen or a carousel of Marco."""

    id: str
    name: str
    slug: str
    carousel: bool
    # the screens behind it: itself, or the carousel's
    screens: tuple[str, ...]
    online: bool
    last_seen: str | None
    # None while no display is connected
    night: bool | None
    privacy: bool
    # the screen it shows instead of its own content
    showing: str | None


@dataclass(frozen=True, kw_only=True)
class Calendar:
    """A calendar Marco reads."""

    id: str
    name: str
    problem: str | None
    last_success: str | None


@dataclass(frozen=True, kw_only=True)
class Status:
    """Everything the integration shows."""

    server_id: str
    version: str
    targets: dict[str, Target]
    calendars: list[Calendar]

    @property
    def screens(self) -> list[Target]:
        """The screens, without the carousels."""
        return [target for target in self.targets.values() if not target.carousel]


def parse_status(raw: dict[str, Any]) -> Status:
    """Build a Status from what GET /api/hooks/status answers."""
    targets = (
        Target(
            id=item["id"],
            name=item["name"],
            slug=item["slug"],
            carousel=item["kind"] == "carousel",
            screens=tuple(item["screens"]),
            online=item["online"],
            last_seen=item["lastSeen"],
            night=item["night"],
            privacy=item["privacy"],
            showing=item["showing"],
        )
        for item in raw["targets"]
    )
    return Status(
        server_id=raw["server"]["id"],
        version=raw["server"]["version"],
        targets={target.id: target for target in targets},
        calendars=[
            Calendar(
                id=item["id"],
                name=item["name"],
                problem=item["problem"],
                last_success=item["lastSuccess"],
            )
            for item in raw["calendars"]
        ],
    )


def normalize_url(value: str) -> str:
    """Turn what a person types into Marco's address: "192.168.1.50:3000/admin/" is fine.

    Raises ValueError when it is no address.
    """
    text = value.strip()
    if "://" not in text:
        text = f"http://{text}"
    url = URL(text)
    if url.scheme not in ("http", "https") or not url.host:
        raise ValueError(value)
    return str(url.origin())


def _problem(data: dict[str, Any]) -> str:
    """What Marco says is wrong: "invalid announcement (emoji: must be one emoji)"."""
    details = "; ".join(f"{item['path']}: {item['message']}" for item in data.get("details") or ())
    return f"{data.get('error')} ({details})" if details else str(data.get("error") or "")


class MarcoClient:
    """Talks to one Marco."""

    def __init__(self, session: ClientSession, url: str, token: str) -> None:
        """Remember where Marco is and the token to use."""
        self._session = session
        self._base = URL(url)
        self._headers = {"Authorization": f"Bearer {token}"}

    async def _request(
        self, method: str, path: str, body: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        """Call one endpoint. Redirects are refused: the token goes to this address only."""
        try:
            async with self._session.request(
                method,
                self._base / "api/hooks" / path,
                headers=self._headers,
                json=body,
                timeout=TIMEOUT,
                allow_redirects=False,
            ) as response:
                if response.status == 401:
                    raise MarcoAuthError("The token is not valid")
                try:
                    data = await response.json(content_type=None)
                except ValueError as err:
                    raise MarcoConnectionError("Not an answer from Marco") from err
                if not isinstance(data, dict):
                    raise MarcoConnectionError("Not an answer from Marco")
                if response.status == 403 and data.get("error") == "scope":
                    raise MarcoScopeError(str(data.get("scope")))
                if response.status == 404:
                    raise MarcoConnectionError("This Marco is too old, or not a Marco")
                if response.status != 200:
                    raise MarcoError(_problem(data) or str(response.status))
                return data
        except (ClientError, TimeoutError) as err:
            raise MarcoConnectionError(
                f"Could not reach Marco: {str(err) or type(err).__name__}"
            ) from err

    async def status(self) -> Status:
        """Read the state of every screen and calendar."""
        data = await self._request("GET", "status")
        try:
            return parse_status(data)
        except (KeyError, TypeError) as err:
            raise MarcoConnectionError("Not an answer from Marco") from err

    async def announce(
        self,
        *,
        message: str | None = None,
        title: str | None = None,
        icon: str | None = None,
        level: str | None = None,
        duration: int | None = None,
        sound: bool | None = None,
        screens: list[str] | None = None,
    ) -> int:
        """Show a message on the screens (all of them without `screens`). Returns how many displays got it."""
        body = {
            "title": title,
            "body": message,
            "emoji": icon,
            "style": level,
            "durationSec": duration,
            "sound": sound,
            "screens": screens,
        }
        data = await self._request(
            "POST", "announce", {key: value for key, value in body.items() if value is not None}
        )
        return int(data.get("delivered") or 0)

    async def reload(self, target: str) -> None:
        """Load the page again on the displays of a screen or carousel."""
        await self._request("POST", "reload", {"screens": [target]})

    async def identify(self, target: str) -> None:
        """Show the name of a screen or carousel on its displays."""
        await self._request("POST", "identify", {"screens": [target]})

    async def night(self, target: str, on: bool) -> None:
        """Turn night mode on or off until the screen's own schedule changes it."""
        await self._request("POST", "night", {"mode": "on" if on else "off", "screens": [target]})

    async def privacy(self, screens: list[str], on: bool) -> None:
        """Turn privacy mode on (until turned off) or off."""
        await self._request("POST", "privacy", {"mode": "on" if on else "off", "screens": screens})

    async def show(self, target: str, screen: str | None) -> None:
        """Make a screen or carousel show another screen, or its own content again (None)."""
        await self._request("POST", "show", {"target": target, "screen": screen})
