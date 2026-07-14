const test = require('node:test');
const assert = require('node:assert/strict');
const { aggregateNews, parseFeed } = require('./newsAggregation');

const RSS = `<?xml version="1.0"?><rss><channel><item>
  <title><![CDATA[A &amp; B]]></title>
  <link>https://example.com/story</link>
  <guid>story-1</guid>
  <pubDate>Mon, 13 Jul 2026 12:00:00 GMT</pubDate>
  <description><![CDATA[<p>A useful cinema story with enough detail.</p><img src="https://example.com/image.jpg" />]]></description>
</item></channel></rss>`;

test('RSS parsing normalizes content, dates, links, and images', () => {
    const articles = parseFeed(RSS, { name: 'Example', url: 'https://example.com/feed' }, new Date('2026-07-13T13:00:00Z'));
    assert.equal(articles.length, 1);
    assert.equal(articles[0].title, 'A & B');
    assert.equal(articles[0].sourceUrl, 'https://example.com/story');
    assert.equal(articles[0].imageUrl, 'https://example.com/image.jpg');
    assert.equal(articles[0].publishedAt, '1h ago');
});

test('aggregation returns the packaged regional snapshot when every live feed fails', async () => {
    const payload = await aggregateNews('bollywood', {
        fetchImpl: async () => ({ ok: false, headers: new Map(), text: async () => '' }),
        loadSnapshot: async () => ({
            generatedAt: '2026-07-12T00:00:00Z',
            data: [{
                id: 'fallback-1',
                title: 'Saved edition',
                summary: 'Saved summary.',
                content: 'Saved content.',
                imageUrl: 'https://example.com/poster.jpg',
                sourceName: 'Example',
                sourceUrl: 'https://example.com/saved',
                originalDate: '2026-07-12T00:00:00Z',
            }],
        }),
        now: new Date('2026-07-13T00:00:00Z'),
    });
    assert.equal(payload.stale, true);
    assert.equal(payload.region, 'bollywood');
    assert.equal(payload.data[0].title, 'Saved edition');
});

test('aggregation rejects unknown regions before making network requests', async () => {
    await assert.rejects(() => aggregateNews('unknown'), /Invalid news region/);
});
