.PHONY: help serve deploy nginx verify hooks data fal fal-review fal-status fal-sources fal-import fal-apks fal-review-import fal-gather fal-style-test fal-pages fal-layout

help:
	@echo "make hooks   - enable the pre-commit secret guard (.githooks)"
	@echo "make serve   - preview locally on http://localhost:8080"
	@echo "make deploy  - rsync public files to nl:/home/navid/projects/faal and verify"
	@echo "make nginx   - install/update the nginx site on nl (sudo on remote)"
	@echo "make verify  - curl the live site and key SEO files"
	@echo "make data    - rebuild data/hafez.json from the pinned Ganjoor snapshot"
	@echo "make fal     - data/faal-draft.json + hand edits -> data/faal.json"
	@echo "make fal-review FROM=31 TO=60 - write a review sheet for that range"
	@echo "make fal-status - what the data layer has, and what it still lacks"
	@echo "make fal-import  - download the Meikade pack -> data/import/"
	@echo "make fal-apks    - survey the APKs in ~/meykade/incoming -> data/import/"
	@echo "make fal-sources - compare every fal corpus we hold"
	@echo "make fal-gather  - one record per ghazal: every source, copies collapsed"
	@echo "make fal-pages   - split the scan leaf by leaf -> data/import/scan-pages.json"
	@echo "make fal-layout  - cut the scan by page geometry -> data/import/scan-layout.json"
	@echo "make fal-drafts  - repair every geometry-cut فال (needs FAAL_LLM_KEY)"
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
	@test -s /tmp/qaz.xml || curl -sL -o /tmp/qaz.xml \
	  https://archive.org/download/dhksmhs-01/DHKSMHS_01_djvu.xml
	python3 scripts/faal-layout.py --xml /tmp/qaz.xml

fal-drafts:
	python3 scripts/faal-repair.py --layout data/import/scan-layout.json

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

serve:
	python3 -m http.server 8080

deploy:
	./scripts/deploy.sh

nginx:
	./scripts/install-nginx.sh

verify:
	@curl -fsS -o /dev/null -w 'page     %{http_code}  %{time_total}s\n' https://faal.navidam.ir/
	@curl -fsS -o /dev/null -w 'robots   %{http_code}\n' https://faal.navidam.ir/robots.txt
	@curl -fsS -o /dev/null -w 'sitemap  %{http_code}\n' https://faal.navidam.ir/sitemap.xml
	@curl -fsS -o /dev/null -w 'og image %{http_code}\n' https://faal.navidam.ir/assets/img/og.png
