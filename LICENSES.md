# Fonts and third-party assets

All fonts are self-hosted as `woff2` in `client/public/assets/fonts`, split into `arabic`
and `latin` subsets via `unicode-range` in `client/src/styles/base.css`.

| File | Family | Weight | Upstream | License |
| --- | --- | --- | --- | --- |
| `vazirmatn-arabic-*.woff2`, `vazirmatn-latin-*.woff2` | Vazirmatn | 300 / 400 / 700 | https://github.com/rastikerdar/vazirmatn | SIL Open Font License 1.1 |
| `lalezar-arabic-400.woff2`, `lalezar-latin-400.woff2` | Lalezar | 400 | https://fonts.google.com/specimen/Lalezar | SIL Open Font License 1.1 |
| `mirza-arabic-400.woff2` | Mirza | 400 | https://fonts.google.com/specimen/Mirza | SIL Open Font License 1.1 |

SIL OFL 1.1 permits embedding, redistribution and commercial use, provided the fonts are
not sold on their own and any derivative keeps the same license. The files here are
unmodified subset binaries as published by Fontsource (`@fontsource/vazirmatn`,
`@fontsource/lalezar`) and Google Fonts (Mirza, fetched 2026-09-14).

**Font licensing is cleared.** The owner has confirmed that the licence for every face
used here is held and that they carry the copyright responsibility for the typefaces
shipped with the site. No font in this repository is an unlicensed third-party copy: each
one is either an SIL OFL binary from its upstream project or a face the owner supplied
with the rights in hand. `mirza-arabic-400.woff2` is the Mirza family above, not a renamed
commercial face.

The Hafez couplet on the page is public domain (14th century), and the poem corpus is
taken from the pinned Ganjoor snapshot (`docs/DATA.md`); the فال texts are ours and carry
their own `source` and `reviewed` fields.

The geometric mark in `client/public/assets/img/favicon.svg` and the frame corners are original vector
art drawn for this project.
