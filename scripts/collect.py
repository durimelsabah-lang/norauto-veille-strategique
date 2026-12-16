#!/usr/bin/env python3
"""Collecte des flux RSS publics et conserve les pistes non encore vérifiées."""

from __future__ import annotations

import hashlib
import html
import json
import calendar
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
from urllib.request import Request, urlopen

import feedparser

ROOT = Path(__file__).resolve().parents[1]
ARTICLES_PATH = ROOT / "data" / "articles.json"
SOURCES_PATH = ROOT / "data" / "sources.json"
USER_AGENT = "NorautoStrategicWatch/1.0 (educational RSS reader; public contact via repository)"
TRACKING_PARAMS = {"fbclid", "gclid", "mc_cid", "mc_eid"}
AUTOMOTIVE_TERMS = (
    "automobile", "automobiles", "automotive", "auto", "voiture", "voitures",
    "véhicule", "véhicules", "mécanique", "mécanicien", "garage", "garagiste",
    "atelier", "pneu", "pneus", "pneumatique", "réparation", "réparateur",
    "carrosserie", "pare-brise", "moteur", "mobilité", "centre auto",
    "centres auto", "centre autos", "centres autos", "concessionnaire",
    "conduite", "Norauto"
)
TECH_TERMS = (
    "innovation", "ia", "intelligence artificielle", "diagnostic", "digitalisation",
    "digital", "électronique", "électrique", "hybride", "équipement",
    "batterie", "recharge", "automatisé", "technologie"
)
COMMERCIAL_TERMS = (
    "prix", "promotion", "offre", "consommateur", "marché", "vente",
    "commercial", "fidélisation", "achat", "distribution", "service",
    "chiffre d'affaires", "part de marché"
)
REPUTATION_TERMS = (
    "avis client", "avis consommateur", "trustpilot", "satisfaction",
    "insatisfaction", "réputation", "commentaire", "note google", "review"
)
COMPETITOR_NAMES = ("Feu Vert", "Midas", "Speedy", "Euromaster", "Roady", "Oscaro")


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def isoformat(value: datetime) -> str:
    return value.replace(microsecond=0).isoformat().replace("+00:00", "Z")


def read_json(path: Path, default: dict) -> dict:
    try:
        with path.open(encoding="utf-8") as handle:
            data = json.load(handle)
        if not isinstance(data, dict):
            raise ValueError(f"{path} doit contenir un objet JSON.")
        return data
    except FileNotFoundError:
        return default


def write_json(path: Path, value: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".tmp")
    with temporary.open("w", encoding="utf-8") as handle:
        json.dump(value, handle, ensure_ascii=False, indent=2)
        handle.write("\n")
    temporary.replace(path)


def normalize_url(value: str) -> str:
    try:
        parts = urlsplit(value.strip())
        if parts.scheme not in {"http", "https"} or not parts.netloc:
            return ""
        query = [(key, val) for key, val in parse_qsl(parts.query, keep_blank_values=True)
                 if not key.lower().startswith("utm_") and key.lower() not in TRACKING_PARAMS]
        return urlunsplit((parts.scheme.lower(), parts.netloc.lower(), parts.path.rstrip("/"),
                           urlencode(query), ""))
    except (ValueError, AttributeError):
        return ""


def entry_id(entry: dict) -> str:
    canonical = normalize_url(entry.get("link", ""))
    identity = canonical or str(entry.get("id", "")).strip()
    if not identity:
        identity = f"{entry.get('title', '')}|{entry.get('published', '')}"
    return hashlib.sha256(identity.encode("utf-8")).hexdigest()


def plain_text(value: str) -> str:
    value = re.sub(r"<[^>]*>", " ", value or "")
    return re.sub(r"\s+", " ", html.unescape(value)).strip()


def parsed_date(entry: dict) -> str | None:
    for key in ("published_parsed", "updated_parsed", "created_parsed"):
        parsed = entry.get(key)
        if parsed:
            try:
                return isoformat(datetime.fromtimestamp(calendar.timegm(parsed), timezone.utc))
            except (OverflowError, OSError, TypeError, ValueError):
                continue
    return None


def classify_title(title: str, summary: str, default_category: str) -> tuple[str, list[str]]:
    text = f"{title} {summary}".casefold()
    competitors = [
        name for name in COMPETITOR_NAMES
        if (is_feu_vert_brand(text) if name == "Feu Vert" else name.casefold() in text)
    ]
    if any(term in text for term in ("avis client", "avis consommateur", "satisfaction", "insatisfaction", "trustpilot", "réputation")):
        category = "e-reputation"
    elif competitors or "norauto" in text:
        category = "concurrentielle"
    elif any(term in text for term in ("électrique", "hybride", "intelligence artificielle", "diagnostic", "innovation", "technologie", "digitalisation")):
        category = "technologique"
    elif any(term in text for term in ("prix", "promotion", "consommateur", "marché", "fidélisation", "vente")):
        category = "commerciale"
    else:
        category = default_category
    return category, competitors


def contains_any(text: str, terms: tuple[str, ...]) -> bool:
    return any(re.search(rf"(?<!\w){re.escape(term.casefold())}(?!\w)", text) for term in terms)


def is_feu_vert_brand(text: str) -> bool:
    brand_context = (
        "enseigne feu vert", "réseau feu vert", "centre auto feu vert",
        "centres auto feu vert", "feu vert lance", "feu vert ouvre",
        "feu vert annonce", "feu vert propose", "feu vert déploie",
        "feu vert recrute", "feu vert rachète", "feu vert vend",
        "chez feu vert", "feuvert.fr"
    )
    return "feu vert" in text and any(context in text for context in brand_context)


def is_relevant(title: str, summary: str, category: str) -> bool:
    text = f"{title} {summary}".casefold()
    has_auto_context = contains_any(text, AUTOMOTIVE_TERMS)
    has_tech_context = contains_any(text, TECH_TERMS)
    has_commercial_context = contains_any(text, COMMERCIAL_TERMS)
    has_reputation_context = contains_any(text, REPUTATION_TERMS)
    has_competitor = "norauto" in text or any(
        is_feu_vert_brand(text) if name == "Feu Vert" else name.casefold() in text
        for name in COMPETITOR_NAMES
    )
    if category == "technologique":
        return has_auto_context and has_tech_context
    if category == "concurrentielle":
        return has_competitor and (has_auto_context or has_commercial_context)
    if category == "e-reputation":
        return has_auto_context and has_reputation_context
    if category == "commerciale":
        return has_auto_context and has_commercial_context
    return False


def fetch_feed(url: str) -> bytes:
    request = Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml"})
    with urlopen(request, timeout=25) as response:
        if response.status < 200 or response.status >= 300:
            raise URLError(f"HTTP {response.status}")
        return response.read(5_000_000)


def make_candidate(entry: dict, feed: dict, consulted_at: str) -> dict | None:
    title = plain_text(entry.get("title", ""))
    url = normalize_url(entry.get("link", ""))
    if not title or not url:
        return None
    summary = plain_text(entry.get("summary", ""))
    if not summary and entry.get("content"):
        summary = plain_text(entry["content"][0].get("value", ""))
    if not is_relevant(title, summary, feed["category"]):
        return None
    category, competitors = classify_title(title, summary, feed["category"])
    author = plain_text(entry.get("author", ""))
    published_at = parsed_date(entry)
    source_info = entry.get("source") or {}
    publication_source = plain_text(source_info.get("title", "")) if isinstance(source_info, dict) else ""
    source = publication_source or plain_text(feed.get("name", ""))
    age_days = None
    if published_at:
        try:
            age_days = (now_utc() - datetime.fromisoformat(published_at.replace("Z", "+00:00"))).days
        except ValueError:
            pass
    return {
        "id": entry_id(entry),
        "title": title,
        "summary": summary[:1200],
        "author": author,
        "authorExpertise": "",
        "publishedAt": published_at,
        "consultedAt": consulted_at,
        "source": source,
        "url": url,
        "category": category,
        "competitors": competitors,
        "potentialImpact": "",
        "opportunities": [],
        "threats": [],
        "assessment": {
            "author": {"score": None, "reason": ""},
            "date": {"score": None, "reason": ""},
            "source": {"score": None, "reason": ""},
            "proposition": {"score": None, "reason": ""},
            "intention": {"score": None, "reason": ""}
        },
        "score": None,
        "verificationStatus": "pending",
        "archived": age_days is not None and age_days > 90
    }


def main() -> int:
    article_data = read_json(ARTICLES_PATH, {"lastSuccessfulRefresh": None, "items": []})
    source_data = read_json(SOURCES_PATH, {"lastRefresh": None, "feeds": [], "sources": []})
    items = article_data.get("items", [])
    if not isinstance(items, list):
        raise ValueError("Le champ items de data/articles.json doit être une liste.")
    retained_items = [
        item for item in items
        if isinstance(item, dict)
        and item.get("id")
        and (
            item.get("verificationStatus") == "verified"
            or is_relevant(item.get("title", ""), item.get("summary", ""), item.get("category", ""))
        )
    ]
    by_id = {item["id"]: item for item in retained_items}
    feeds = source_data.get("feeds", [])
    if not isinstance(feeds, list):
        raise ValueError("Le champ feeds de data/sources.json doit être une liste.")
    refreshed_at = isoformat(now_utc())
    new_items = 0
    successful_feeds = 0

    for feed in feeds:
        if not feed.get("url") or feed.get("category") not in {"technologique", "concurrentielle", "e-reputation", "commerciale"}:
            feed["status"] = "error"
            feed["lastChecked"] = refreshed_at
            feed["error"] = "Configuration de flux invalide."
            print(f"Flux ignoré : configuration invalide ({feed.get('id', 'sans identifiant')}).", file=sys.stderr)
            continue
        try:
            parsed = feedparser.parse(fetch_feed(feed["url"]))
            if parsed.bozo and not parsed.entries:
                raise ValueError(str(parsed.bozo_exception))
            successful_feeds += 1
            feed["status"] = "ok"
            feed["lastChecked"] = refreshed_at
            feed["itemsFetched"] = len(parsed.entries)
            feed.pop("error", None)
            for entry in parsed.entries:
                candidate = make_candidate(entry, feed, refreshed_at)
                if candidate and candidate["id"] not in by_id:
                    by_id[candidate["id"]] = candidate
                    new_items += 1
        except (HTTPError, URLError, TimeoutError, OSError, ValueError) as error:
            feed["status"] = "error"
            feed["lastChecked"] = refreshed_at
            feed["error"] = str(error)[:300]
            print(f"Flux indisponible ({feed.get('name', feed['url'])}) : {error}", file=sys.stderr)

    ordered = sorted(
        by_id.values(),
        key=lambda item: item.get("publishedAt") or "",
        reverse=True
    )
    for item in ordered:
        published = item.get("publishedAt")
        if published:
            try:
                item["archived"] = (now_utc() - datetime.fromisoformat(published.replace("Z", "+00:00"))).days > 90
            except ValueError:
                pass

    # A failed feed does not erase previously collected data or the last successful refresh timestamp.
    if successful_feeds:
        article_data["lastSuccessfulRefresh"] = refreshed_at
        source_data["lastSuccessfulRefresh"] = refreshed_at
    article_data["items"] = ordered
    source_data["lastRefresh"] = refreshed_at
    source_data["feeds"] = feeds
    write_json(ARTICLES_PATH, article_data)
    write_json(SOURCES_PATH, source_data)
    print(f"Collecte terminée : {new_items} nouvelle(s) piste(s), {len(ordered)} au total, {successful_feeds}/{len(feeds)} flux accessibles.")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as error:  # Fail the workflow on invalid data or an unexpected programming error.
        print(f"Échec de la collecte : {error}", file=sys.stderr)
        raise
