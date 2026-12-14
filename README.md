# Nusuk Agent Directory

An independent, searchable directory of India's external agents from a saved
[public Nusuk Masar directory](https://masar.nusuk.sa/landing/services/details/2)
snapshot. This is not a live licence check or an endorsement.

**Live site:** https://firofame.github.io/nusuk-agents/

## Run locally

No dependencies or build step are required. Keep `index.html`, `directory-core.js` and
`data.json` together and serve the directory over HTTP:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open http://127.0.0.1:8000. Opening the HTML directly with `file://` will not
reliably load the dataset.

Search matches every word in any order across names (English and Arabic),
codes, cities, states, addresses, emails and phones; phone searches ignore
spacing and dashes. Filters are reflected in the URL, so filtered views can be
shared or bookmarked (e.g. `?state=Kerala&q=travels`).

## Tests

```sh
npm install
npm test            # data.json validation + search unit tests (Node only)
npx playwright install chromium
npm run test:e2e    # browser tests (desktop + mobile)
```

`directory-core.js` holds the validation, search and CSV logic shared by the
page and the tests. CI runs both suites on every pull request.

## Publish updates

GitHub Pages serves the repository root from the `main` branch. Commit and push
changes to `main` to deploy updates. The `.nojekyll` file enables direct static
file serving without Jekyll processing.

The site fetches `./data.json`, so it works under the `/nusuk-agents/` project
path. When updating the snapshot, preserve the dataset schema and metadata;
the site validates record totals and identifiers before displaying the data.
