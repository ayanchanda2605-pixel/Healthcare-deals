"""Talks to the protected Cloudflare endpoints. The pipeline never touches the database directly."""
import logging
import time

import requests

from backend import config

log = logging.getLogger("ingest")


class IngestClient:
    def __init__(self, base_url: str | None = None, secret: str | None = None):
        url = (base_url or config.INGEST_URL).rstrip("/")
        self.import_url = url
        self.state_url = url.rsplit("/", 1)[0] + "/state"
        self.headers = {"Authorization": f"Bearer {secret or config.INGEST_SECRET}", "Content-Type": "application/json"}

    def _request(self, method: str, url: str, **kw):
        delay = 2
        for attempt in range(1, config.MAX_RETRIES + 1):
            try:
                r = requests.request(method, url, headers=self.headers, timeout=60, **kw)
                if r.status_code == 401:
                    raise RuntimeError("Ingest secret rejected (401). Check INGEST_SECRET in GitHub and Cloudflare match.")
                if r.status_code < 500:
                    r.raise_for_status()
                    return r.json()
                log.warning("server error %s (attempt %s)", r.status_code, attempt)
            except requests.RequestException as e:
                log.warning("request failed: %s (attempt %s)", e, attempt)
            time.sleep(delay)
            delay *= 2
        raise RuntimeError(f"{method} {url} failed after retries")

    def get_state(self) -> dict:
        return self._request("GET", self.state_url)

    def send(self, articles: list[dict], transactions: list[dict], state: dict | None = None) -> dict:
        return self._request("POST", self.import_url, json={"articles": articles, "transactions": transactions,
                                                             "ingestion_state": state or {}})

    def get_enrichment_targets(self, limit: int = 15) -> list[dict]:
        base = self.import_url.rsplit("/", 1)[0]  # .../internal/import -> .../internal
        r = self._request("GET", f"{base}/enrich?limit={limit}")
        return r.get("data", [])

    def send_entity_description(self, entity_id: int, description: str) -> bool:
        base = self.import_url.rsplit("/", 1)[0]
        r = self._request("POST", f"{base}/enrich", json={"entity_id": entity_id, "description": description})
        return bool(r.get("updated"))
