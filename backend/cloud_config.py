"""Validate hosted-only configuration before accepting traffic."""

import os
import re
from dataclasses import dataclass
from urllib.parse import urlsplit

from psycopg.conninfo import conninfo_to_dict, make_conninfo


def database_url():
    value = os.environ.get("DATABASE_URL", "")
    if not value.startswith(("postgres://", "postgresql://")):
        raise RuntimeError("Set DATABASE_URL to a PostgreSQL connection URL.")
    options = conninfo_to_dict(value)
    if options.get("host") not in ("localhost", "127.0.0.1", "::1"):
        if options.get("sslmode", "require") not in ("require", "verify-ca", "verify-full"):
            raise RuntimeError("A remote PostgreSQL connection requires TLS.")
        options.setdefault("sslmode", "require")
    return make_conninfo(**options)


def items(variable):
    return {v.strip() for v in os.environ.get(variable, "").split(",") if v.strip()}


def valid_host(value):
    return (len(value) <= 253 and all(re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", label)
                                      for label in value.split(".")))


@dataclass(frozen=True)
class Settings:
    database: str
    origins: tuple[str, ...]
    hosts: tuple[str, ...]
    demo_enabled: bool

    @classmethod
    def from_env(cls):
        origins = items("FRAUDNET_APP_ORIGINS")
        hosts = items("FRAUDNET_API_HOSTS")
        for var in ("RENDER_EXTERNAL_HOSTNAME", "RAILWAY_PUBLIC_DOMAIN"):
            hosts.update(items(var))
        if not hosts or not all(valid_host(h) for h in hosts):
            raise RuntimeError("Configure exact API hostnames in FRAUDNET_API_HOSTS or the hosting provider.")
        if not origins:
            raise RuntimeError("Set FRAUDNET_APP_ORIGINS to the HTTPS app origin.")
        for origin in origins:
            parsed = urlsplit(origin)
            if (parsed.scheme != "https" or not valid_host(parsed.hostname or "")
                    or origin != "https://" + parsed.netloc or parsed.username is not None
                    or parsed.password is not None or "*" in origin):
                raise RuntimeError("Each app origin must be an exact HTTPS origin.")
            _ = parsed.port
        demo = os.environ.get("FRAUDNET_DEMO_ENABLED", "false").lower()
        if demo not in ("true", "false"):
            raise RuntimeError("FRAUDNET_DEMO_ENABLED must be true or false.")
        return cls(database_url(), tuple(sorted(origins)), tuple(sorted(hosts)), demo == "true")
