# Global delivery for OmniQR

Use `/cards.html` as the lightweight campaign destination. Visitors can choose a language,
make a card and share its style without sending the message or caption to the host. The full
English studio remains at `/`. The production build reports compressed bytes and fails if
the direct HTML, JS and CSS exceed 100 KiB for Cards, 260 KiB for Studio or 210 KiB for Unlock.
These figures exclude fonts, icons, service worker requests and optional features.

## Planning for one crore daily visits

Ten million visits over 86,400 seconds average about 116 visits per second. An illustrative
10× peak is 1,158 visits per second. Assuming ten requests per visit gives about 11,580 edge
requests per second at peak. With a measured 95% request hit rate, about 579 requests per
second would reach the origin. A cold cache can send the full peak to the origin. Ten million
cold Cards visits at 85 KB each would use about 850 GB for the direct files alone. Replace
these assumptions with regional request logs before budgeting. These estimates do not
measure concurrent users or guarantee service capacity.

## Image viewer

Publish `/image.html` with the same assets and HTTPS origin as the studio.
The viewer receives the thumbnail in the URL fragment. A site receiving this link
must be trusted, since scripts on that page can read the fragment. Keep the URL
stable after release so previously printed links remain usable.

## Release

1. Run `npm ci` and `npm run build`. Use the Docker image behind a TLS CDN or publish
   `apps/web/dist` to a static host. Configure the host to negotiate gzip per request. Never
   force gzip for browsers requesting identity encoding.
2. Publish fingerprinted assets first, then the HTML documents, then `sw.js`. Retain previous
   hashed assets for open sessions and rollback. For container deployments use a shared
   versioned asset store or include previous assets during the transition.
3. Cache successful `/assets/` responses for one year. Use a short shared HTML lifetime
   (for example 60 seconds), respect browser revalidation, and purge HTML on release.
   Bypass shared caching for `/sw.js`. Never cache errors under asset keys. Verify gzip
   negotiation, MIME types and cache headers at multiple edge locations.
4. Run `docker build -t omniqr .` and `docker run --rm -p 127.0.0.1:8080:80 omniqr`.
   From another terminal run `node scripts/check-delivery.mjs`. This bounded loopback
   smoke test checks the four pages, worker and JS/CSS. It cannot validate CDN throughput.
5. On authorized staging infrastructure, test regional warm and cold traffic at 1%, 10%,
   50% and 100% of the expected peak. Track p95 response time, 5xx rate, bandwidth, cache
   hit ratio and origin saturation. Stop on rising failures. Confirm bandwidth quotas and
   cost alerts before going live. Roll back HTML and the worker together if assets fail.
6. Keep logs free of message content, query strings and full referrers. Use aggregate route
   counts to compare visits to Cards and Studio. A static request count cannot establish
   completed exports or unique people. No tracking SDK is bundled.
