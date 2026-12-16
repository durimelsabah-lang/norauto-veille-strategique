import json
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch

import scripts.collect as collector


class ReliabilityScoringTests(unittest.TestCase):
    def test_title_repeated_as_rss_summary_is_not_treated_as_article_summary(self):
        self.assertTrue(
            collector.summary_is_redundant(
                "GlassGlass mise sur l’IA pour réparer davantage de pare-brise - Auto Infos",
                "GlassGlass mise sur l’IA pour réparer davantage de pare-brise Auto Infos",
            )
        )
        self.assertFalse(
            collector.summary_is_redundant(
                "GlassGlass mise sur l’IA pour réparer davantage de pare-brise",
                "L’entreprise adapte ses outils de diagnostic pour traiter plus efficacement les vitrages automobiles.",
            )
        )

    def test_generic_google_news_description_is_not_kept_as_article_summary(self):
        article = {
            "summary": "Comprehensive up-to-date news coverage, aggregated from sources all over the world by Google News.",
            "summaryQuality": "description de la page",
            "contentAccess": "limited",
            "contentLength": 11,
            "assessment": {
                key: {"score": 1.0, "reason": "Initial reason.", "evidence": ""}
                for key in ("author", "date", "source", "proposition", "intention")
            },
            "score": 5.0,
            "analysisNotes": "Analyse par règles.",
        }
        collector.sanitize_cached_article(article)
        self.assertEqual(article["contentAccess"], "inaccessible")
        self.assertEqual(article["summaryQuality"], "résumé indisponible")
        self.assertNotIn("Google News", article["summary"])
        self.assertEqual(article["assessment"]["proposition"]["score"], 0.5)
        self.assertEqual(article["score"], 4.5)

    def test_missing_author_and_inaccessible_content_receive_conservative_scores(self):
        self.assertEqual(collector.score_author({"author": ""})[0], 0.5)
        self.assertEqual(
            collector.score_proposition(
                {"contentAccess": "inaccessible", "summary": "Résumé RSS court"}, ""
            )[0],
            0.5,
        )

    def test_publication_date_uses_the_defined_freshness_bands(self):
        fixed_now = datetime(2026, 12, 16, tzinfo=timezone.utc)
        with patch.object(collector, "now_utc", return_value=fixed_now):
            self.assertEqual(
                collector.score_publication_date({"publishedAt": "2026-12-10T00:00:00Z"})[0],
                2.0,
            )
            self.assertEqual(
                collector.score_publication_date({"publishedAt": "2026-11-16T00:00:00Z"})[0],
                1.5,
            )
            self.assertEqual(
                collector.score_publication_date({"publishedAt": "2026-09-17T00:00:00Z"})[0],
                1.0,
            )
            self.assertEqual(
                collector.score_publication_date({"publishedAt": "2026-01-01T00:00:00Z"})[0],
                0.5,
            )
            self.assertEqual(collector.score_publication_date({})[0], 0.0)

    def test_all_criteria_are_scored_and_total_is_their_sum(self):
        article = {
            "id": "article-1",
            "title": "Diagnostic automobile",
            "summary": "Un résumé factuel.",
            "author": "",
            "publishedAt": "2026-12-15T00:00:00Z",
            "source": "Source inconnue",
            "url": "https://example.org/article",
            "category": "technologique",
            "verificationStatus": "pending",
        }
        collector.analyse_article(
            article,
            {
                "content": "Texte éditorial avec 25 % de résultats, selon une étude.",
                "access": "full",
                "author": "",
                "publishedAt": None,
                "url": article["url"],
                "description": "",
                "error": "",
            },
            [article],
            [],
        )
        self.assertEqual(set(article["assessment"]), {"author", "date", "source", "proposition", "intention"})
        self.assertTrue(all(collector.valid_score(item["score"]) is not None for item in article["assessment"].values()))
        self.assertEqual(article["score"], round(sum(item["score"] for item in article["assessment"].values()), 1))
        self.assertTrue(all(item["reason"] for item in article["assessment"].values()))

    def test_ai_cannot_override_a_score_without_matching_evidence(self):
        article = {
            "id": "article-2",
            "author": "",
            "summary": "Résumé RSS",
            "assessment": {
                key: {"score": 0.5, "reason": "Règle prudente.", "evidence": ""}
                for key in ("author", "date", "source", "proposition", "intention")
            },
            "score": 2.5,
            "analysisMethod": "rules",
        }
        result = {
            "id": "article-2",
            "authorScore": 2,
            "authorReason": "Expert reconnu.",
            "authorEvidence": "preuve inventée sans correspondance",
            "propositionScore": 2,
            "propositionReason": "Contenu bien documenté.",
            "propositionEvidence": "preuve inventée sans correspondance",
        }
        self.assertFalse(collector.apply_ai_result(article, result, "Texte source réel.", "test-model"))
        self.assertEqual(article["assessment"]["author"]["score"], 0.5)
        self.assertEqual(article["assessment"]["proposition"]["score"], 0.5)

    def test_public_fetch_rejects_private_and_non_http_urls(self):
        self.assertFalse(collector.is_public_http_url("http://127.0.0.1/private"))
        self.assertFalse(collector.is_public_http_url("file:///etc/passwd"))
        self.assertFalse(collector.is_public_http_url("http://169.254.169.254/latest/meta-data/"))


class CollectionIntegrationTests(unittest.TestCase):
    def test_collects_deduplicates_analyzes_and_preserves_dates(self):
        rss = """<?xml version="1.0"?>
        <rss version="2.0"><channel><title>Test</title>
        <item><title>Midas propose un service de diagnostic automobile</title>
        <link>https://publisher.example/article-1?utm_source=rss</link>
        <description>Une étude documente ce service pour les voitures.</description>
        <author>Camille Martin</author><pubDate>Tue, 15 Dec 2026 10:00:00 GMT</pubDate>
        <source>Auto Infos</source></item>
        <item><title>Midas propose un service de diagnostic automobile</title>
        <link>https://publisher.example/article-1</link>
        <description>Une étude documente ce service pour les voitures.</description>
        <author>Camille Martin</author><pubDate>Tue, 15 Dec 2026 10:00:00 GMT</pubDate>
        <source>Auto Infos</source></item></channel></rss>""".encode("utf-8")
        feed = {
            "id": "test-feed",
            "name": "Test RSS",
            "url": "https://feeds.example/rss",
            "category": "concurrentielle",
            "status": "not_checked",
            "lastChecked": None,
            "itemsFetched": 0,
        }
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            articles_path = root / "articles.json"
            sources_path = root / "sources.json"
            articles_path.write_text(json.dumps({"lastSuccessfulRefresh": None, "items": []}), encoding="utf-8")
            sources_path.write_text(json.dumps({"feeds": [feed], "sources": [{"name": "Auto Infos", "type": "Presse spécialisée"}]}), encoding="utf-8")
            with (
                patch.object(collector, "ARTICLES_PATH", articles_path),
                patch.object(collector, "SOURCES_PATH", sources_path),
                patch.object(collector, "fetch_feed", return_value=rss),
                patch.object(
                    collector,
                    "fetch_article_content",
                    return_value={
                        "content": "Une étude de diagnostic automobile fait état de résultats mesurables.",
                        "access": "full",
                        "author": "",
                        "publishedAt": None,
                        "url": "https://publisher.example/article-1",
                        "description": "",
                        "error": "",
                    },
                ),
                patch.dict("os.environ", {"AI_API_KEY": ""}),
            ):
                collector.main()
            result = json.loads(articles_path.read_text(encoding="utf-8"))
            self.assertEqual(len(result["items"]), 1)
            article = result["items"][0]
            self.assertEqual(article["verificationStatus"], "analyzed")
            self.assertEqual(article["assessment"]["author"]["score"], 1.0)
            self.assertEqual(article["score"], round(sum(item["score"] for item in article["assessment"].values()), 1))
            self.assertEqual(article["analysisMethod"], "rules")
            self.assertTrue(result["lastSuccessfulRefresh"])


if __name__ == "__main__":
    unittest.main()
