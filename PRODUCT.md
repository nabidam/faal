# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

The primary visitor is a Persian speaker on a phone, most often at a decision or a hard
moment, looking for an answer. They read Persian comfortably and know classical poetry
without being scholars of it. They want one ghazal of Hafez and its فال, read calmly and end
to end; they are not looking for a divan to browse, a poet's biography, or a poem index.

The نیّت is held in silence and is never typed, sent, or stored. A visit is a single event,
not a session that leaves a trace.

## Product Purpose

فال حافظ at `https://faal.navidam.ir/`: the visitor opens the book, makes a نیّت, and reads
one whole ghazal with its own فال on a page that reads like the manuscript the text came
from. The result can leave the site only as an image the visitor makes.

Success is one complete draw — a whole ghazal, its فال, a calm reading — with nothing
remembered afterwards: no account, no history, no stored نیّت, no draw URL to return to.

## Positioning

The text is the claim. The فال texts are read from the scanned «تعبیر غزل» appendix of a
printed divan and bound to their own ghazal; every entry carries a `source` (`recovered` or
`authored`) and a `reviewed` date, and nothing unreviewed publishes. A neighbouring فال site
cannot truthfully copy that, because it would need the same historical witness and the same
editorial pass — the rewrites circulating in other apps are exactly what this product refuses.

## Operating Context

- The draw happens on a phone, often one-handed, at 390×844; desktop is a secondary surface.
- The ritual is silence and intent first, then the book opening, then the poem. There is no
  search box, no browse-by-radif, no list of previous draws.
- The text base is a pinned Ganjoor snapshot (495 غزل with metre and مصراع-level verses) and
  a reviewed فال set; the service draws uniformly over ghazals that have a reviewed فال.
- The repository holds the editorial machinery: review sheets, `source`/`reviewed` per entry,
  the scanned print's identification, and the source survey. Corpus decisions are recorded in
  [docs/DECISION.md](docs/DECISION.md) and [docs/DATA.md](docs/DATA.md).
- The app runs at `/` and is indexable (2026-12-20); the coming-soon page is retired and
  `/app/…` answers 301 to `/`. The draw service stays behind `/api/v1/`. No per-ghazal pages
  exist — a draw stays URL-less.

## Capabilities and Constraints

Confirmed as non-negotiable:

- **No user data.** The نیّت is never sent or stored; no accounts, no history, no favorites,
  no cookies, no analytics, no client address kept by the service.
- **Only reviewed فال text publishes.** A `source` and a `reviewed` date are required per
  entry; the loader refuses an unreviewed or malformed corpus rather than serve it.
- **Persian only, RTL, calm literary voice.** `fa-IR`, correct Persian typography, no
  marketing hype, no exclamation marks, no emoji.

Current implementation facts, which future work should treat as the incumbent system rather
than as product promises:

- The site is one Astro build served from `client/dist` at `/`; the draw is one ASGI
  callable with no framework.
- All assets are self-hosted: no CDN, no Google Fonts link, no third-party request. Supplied
  artwork is used unaltered, and master recordings stay out of git.
- A draw is dynamic and URL-less; there is no per-ghazal route and no browse surface.
- The app is `index, follow` with a canonical URL, JSON-LD and a one-URL sitemap.
- Audio: a recitation per ghazal is documented in [README.md](README.md) and
  [docs/ROADMAP.md](docs/ROADMAP.md) as a launch requirement, but no rights are held in
  writing yet and no audio ships. Treat it as planned, not present.

Open decisions:

- Whether a ghazal ever gets a crawlable page; that needs the reviewed corpus and a
  deliberate loss of the one-door model.
- Which historical witness to trust for the ghazals this print cannot cover: the held print
  is a ~۴۴۰-ghazal selection, so it can never cover all 495.
- Review progress: most فال entries are drafted but unreviewed, so the published pool is
  smaller than the corpus.
- Audio rights and the shape of the recording.

Out of scope unless the product direction changes: accounts, history, favorites, search,
divan browsing, word glossary, PDF, نیّت input, template upload, runtime corpus fetching,
analytics, cookies.

## Brand Commitments

- Name: فال حافظ; domain `faal.navidam.ir`.
- Voice: calm, literary, respectful. Short sentences. No hype, no urgency, no promises the
  فال does not make, no modern psychology vocabulary in فال text.
- No contact or social links: the owner explicitly declined them.
- No countdowns, newsletters, or "because landing pages have them" furniture.
- The verse is Hafez, public domain, and keeps its attribution.

## Evidence on Hand

- `data/hafez.json` — 692 records from a pinned Ganjoor commit; rebuilt by `make data`, never
  hand-edited.
- `data/faal.json` and the review sheets — drafted and partly reviewed فال texts with
  `source` and `reviewed`, plus the identified print (فال حافظ، انتشارات قلم، چاپ سوم ۱۳۷۹).
- `docs/SOURCES.md`, `docs/IMPORT.md`, `docs/DECISION.md` — the source survey and extraction
  record, including the apps whose text is a rewrite and must not be copied.
- `specs/001-client/PLAN.md`, `specs/002-server/PLAN.md` — the frozen draw contract and the
  kernel journey.
- `client/media-src/` — supplied master artwork and footage; every image in the app is a
  supplied asset.

Absences future work must not fill by invention: no testimonials, no customer logos, no press
coverage, no benchmark numbers, no usage statistics, no audio recording rights.

## Product Principles

1. **The text is the title deed.** A beautiful draw of an invented فال is worthless. Nothing
   unreviewed reaches a reader, and provenance is part of the product, not paperwork.
2. **A draw is an event, not a record.** Nothing is remembered: no account, no history, no
   نیّت, no URL. The absence of memory is the promise, not a missing feature.
3. **One draw, not a divan.** The product gives a whole ghazal and its فال, not a browsable
   corpus. Refusing browsing is what keeps the reading complete and the ritual intact.
4. **The manuscript is the interface.** The poem is real text on a page shaped like the print
   it came from — not a card inside a widget, not an image of a poem.
5. **Quiet is the register.** No urgency, no gamification, no growth furniture. If a feature
   needs to raise its voice to work, it does not belong here.

## Accessibility & Inclusion

The repo's standing standard: WCAG 2.1 AA, axe-core clean, readable at 200% zoom, keyboard
reachable controls with a visible focus ring, and all motion disabled under
`prefers-reduced-motion: reduce`. Persian text is the only script in the interface, with
Persian digits in the UI. No product-specific accessibility need beyond this was established
in the interview.
