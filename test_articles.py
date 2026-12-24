from datetime import datetime
import json
import unittest
from unittest.mock import patch
import articles
import research


class ArticleTests(unittest.TestCase):
    def test_article_window(self):
        start = datetime.fromisoformat('2026-12-23T21:00:00+00:00')
        end = datetime.fromisoformat('2026-12-24T18:00:00+00:00')
        def read(**extra):
            item = dict(articleBody='Micron published quarterly earnings. '+'Unrelated sentence. '*10,
                        datePublished='2026-12-24T16:30:00Z', **{'@type':'NewsArticle'})
            item.update(extra)
            body = '<script type="application/ld+json">'+json.dumps(item)+'</script>'
            return articles.excerpt(body.encode(), 'Micron', start, end)
        self.assertEqual(read(), 'Micron published quarterly earnings.')
        self.assertIsNone(read(dateModified='2026-12-24T18:05:00Z'))
        self.assertIsNone(read(articleBody='Unrelated facts. '*15))
        self.assertIsNone(read(datePublished='2026-12-23T14:05:00Z'))

    def test_direct_publishers_only(self):
        self.assertTrue(articles.allowed('https://finance.yahoo.com/news/test'))
        self.assertFalse(articles.allowed('https://example.org/news/test'))
        self.assertFalse(articles.allowed('https://finance.yahoo.com/other'))

    def test_early_close_and_failure(self):
        def story(time):
            return ('Micron earnings','https://finance.yahoo.com/news/story','Publisher',
                    datetime.fromisoformat('2026-12-24T'+time+'+00:00').timestamp())
        with patch('research.candidates',return_value=[story('18:00:00'),story('18:00:01')]), \
             patch('articles.build_opener',side_effect=OSError):
            items=research.news('MU','yahoo','2026-12-23','2026-12-24',deep=True)
            self.assertEqual(len(items),1)
            self.assertNotIn('excerpt',items[0])
