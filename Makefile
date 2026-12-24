.PHONY: help serve deploy nginx verify hooks data fal fal-review fal-review-app fal-conflicts fal-status fal-sources fal-import fal-apks fal-review-import fal-gather fal-style-test fal-pages fal-layout fal-vision fal-retry fal-recover fal-join app-setup app-dev app-build app-build-fixtures app-fixtures app-fixtures-check preview verify-app corpus corpus-check audio-fetch audio-check audio-sync

help:
	@echo "make hooks   - enable the pre-commit secret guard (.githooks)"
	@echo "make serve   - preview locally on http://localhost:8080"
	@echo "make app-setup   - install the app's dependencies from the lockfile (npm ci)"
	@echo "make app-dev     - astro dev server for the site (http://localhost:4321/)"
	@echo "make app-build   - build the deployable static site (PUBLIC_CORPUS=static) into client/dist"
	@echo "make app-build-fixtures - build the fixtures app the suites use into client/dist"
	@echo "make app-fixtures - generate client fixtures from data/ (app-fixtures-check verifies only)"
	@echo "make corpus  - generate client/src/data/corpus.json from data/ (corpus-check verifies only)"
	@echo "make preview - the built site at http://localhost:8080/ (gzip, real CSP)"
	@echo "make verify-app - app: corpus-check, install, types, build, fixtures --check, size, measure, unit, contract, e2e, axe"
	@echo "make deploy  - rsync the static site to nl:/home/navid/projects/faal and verify"
	@echo "make nginx   - install/update the nginx site on nl (sudo on remote)"
	@echo "make verify  - check the live site: page head, SEO files, assets, ghazals and static data"
	@echo "make data    - rebuild data/hafez.json from the pinned Ganjoor snapshot"
	@echo "make audio-fetch - download self-hosted ghazal MP3s (default: soheil-ghassemi)"
	@echo "make audio-check - verify all 495 MP3s exist locally"
	@echo "make audio-sync  - rsync audio/ to nl:/home/navid/projects/faal/audio/"
	@echo "make fal     - data/faal-draft.json + hand edits -> data/faal.json"
	@echo "make fal-review FROM=31 TO=60 - write a review sheet for that range"
	@echo "make fal-review-app - review in the console (localhost:8765, and the LAN for a phone)"
	@echo "make fal-conflicts - words where the vision read and the page OCR disagree"
	@echo "make fal-status - what the data layer has, and what it still lacks"
	@echo "make fal-import  - download the Meikade pack -> data/import/"
	@echo "make fal-apks    - survey the APKs in ~/meykade/incoming -> data/import/"
	@echo "make fal-sources - compare every fal corpus we hold"
	@echo "make fal-gather  - one record per ghazal: every source, copies collapsed"
	@echo "make fal-pages   - split the scan leaf by leaf -> data/import/scan-pages.json"
	@echo "make fal-layout  - cut the scan by page geometry -> data/import/scan-layout.json"
	@echo "make fal-vision   - read every فال off the page image (needs FAAL_LLM_KEY)"
	@echo "make fal-retry    - re-read the فال pages that came out cut off or mid-sentence"
	@echo "make fal-recover  - read the leaves whose heading the OCR destroyed"
	@echo "make fal-join     - bind every فال to its ghazal, report the gaps"
	@echo "make fal-style-test - can a model hold a corpus voice? (needs FAAL_LLM_KEY)"
	@echo "make fal-review-import FROM=1 TO=25 - review sheet with the second copy beside each"

hooks:
	git config core.hooksPath .githooks
	chmod +x .githooks/pre-commit
	@echo "pre-commit secret guard enabled"

data:
	python3 scripts/build-data.py

fal:
	python3 scripts/faal-edit.py

fal-import:
	python3 scripts/import-meykade.py

fal-apks:
	python3 scripts/import-apks.py

fal-gather:
	python3 scripts/faal-gather.py

fal-pages:
	python3 scripts/faal-pages.py

fal-layout:
	@test -s /tmp/opencode/qaz.xml || curl -sL -o /tmp/opencode/qaz.xml \
	  https://archive.org/download/dhksmhs-01/DHKSMHS_01_djvu.xml
	python3 scripts/faal-layout.py --xml /tmp/opencode/qaz.xml

fal-vision:
	python3 scripts/faal-vision.py

fal-retry:
	python3 scripts/faal-vision.py --retry

fal-recover:
	python3 scripts/faal-recover.py

fal-drafts:
	python3 scripts/faal-repair.py --layout data/import/scan-layout.json

fal-join:
	python3 scripts/faal-join.py --write

fal-style-test:
	python3 scripts/faal-style-test.py

fal-sources:
	python3 scripts/faal-sources.py

fal-status:
	python3 scripts/faal-status.py

fal-review-import:
	python3 scripts/faal-review-import.py --from $(or $(FROM),1) --to $(or $(TO),25) \
		--out data/review-import-$(or $(FROM),1)-$(or $(TO),25).md

fal-review:
	python3 scripts/faal-review.py --from $(or $(FROM),1) --to $(or $(TO),30) \
		--out data/review-$(or $(FROM),1)-$(or $(TO),30).md

# The console writes data/review-decisions.json only; `make fal` folds those decisions
# into data/faal.json. Serving only from review/, so nothing here is ever deployed.
fal-review-app:
	python3 scripts/faal-review-server.py --open

fal-conflicts:
	python3 scripts/faal-conflicts.py --limit $(or $(LIMIT),25)

serve:
	python3 scripts/preview.py

deploy:
	./scripts/deploy.sh

nginx:
	./scripts/install-nginx.sh

# The live site, not a local build: the page's head (indexable, canonical,
# JSON-LD), the SEO files, the hashed assets and templates under the same CSP,
# a real 404 for a missing hashed asset, the old /app/ redirect, and the draw
# door. It fails loudly — run it after `make deploy`.
verify:
	python3 scripts/verify-live.py

# --- app (client/) ----------------------------------------------------------
# `client/` is the site: `client/dist` is what the domain root serves. There is
# no separate root page to keep in step.

APP := client

app-setup:
	cd $(APP) && npm ci

app-dev:
	cd $(APP) && npm run dev

# Three modes, one seam (client/src/corpus/index.ts). `app-build` is the
# deployable static site: `PUBLIC_CORPUS=static` draws from the build-time
# `/data/index.json` + `/data/ghazals/<n>.json` shards with zero backend.
# `app-build-fixtures` is the build the existing e2e suites use.
app-build:
	cd $(APP) && PUBLIC_CORPUS=static npm run build

app-build-fixtures:
	cd $(APP) && npm run build

# `make corpus` regenerates `client/src/data/corpus.json` from `data/`.
# `make corpus-check` writes nothing and fails if the committed file is stale.
corpus:
	python3 scripts/build_corpus.py

corpus-check:
	python3 scripts/build_corpus.py --check

# `make app-fixtures` regenerates client/src/fixtures/corpus.json and the
# test-only stress fixture from data/. `make app-fixtures-check` writes nothing
# and fails if the committed fixture is stale — that is the form to use in
# scripts and docs. `make app-fixtures --check` keeps working because GNU make
# reads `--check` as its own -L, but that alias is a coincidence of MAKEFLAGS
# (any `-L`, e.g. `make -L app-fixtures`, lands in the same branch), so the
# named target is the honest one.
app-fixtures:
	@if printf '%s' "$(MAKEFLAGS)" | grep -q L; then \
		python3 scripts/app_fixtures.py --check; \
	else \
		python3 scripts/app_fixtures.py; \
	fi

app-fixtures-check:
	python3 scripts/app_fixtures.py --check

preview:
	python3 scripts/preview.py --compress

# The verification contract: corpus is current, install from the lockfile,
# type-check, build, prove the fixtures are current, then run each suite.
verify-app:
	python3 scripts/build_corpus.py --check
	cd $(APP) && npm ci
	cd $(APP) && npm run check
	cd $(APP) && npm run build
	python3 scripts/app_fixtures.py --check
	@for name in size measure test:unit test:contract test:e2e a11y; do \
		if (cd $(APP) && node -e "process.exit((require('./package.json').scripts || {})['$$name'] ? 0 : 1)"); then \
			echo "run:  $$name"; \
			(cd $(APP) && npm run "$$name") || exit $$?; \
		else \
			echo "skip: $$name (not yet)"; \
		fi; \
	done

# --- audio (gitignored, self-hosted at /audio/<voice>/ghazal-NNN.mp3) -------
AUDIO_VOICE ?= soheil-ghassemi
AUDIO_DEST ?= nl:/home/navid/projects/faal/audio/

audio-fetch:
	python3 scripts/fetch-audio.py --voice $(AUDIO_VOICE)

audio-check:
	python3 scripts/fetch-audio.py --voice $(AUDIO_VOICE) --check

audio-sync:
	python3 scripts/fetch-audio.py --voice $(AUDIO_VOICE) --check
	rsync -az --size-only --chmod=D755,F644 --exclude='*.part' audio/ $(AUDIO_DEST)
