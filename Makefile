.PHONY: help serve deploy nginx verify hooks data

help:
	@echo "make hooks   - enable the pre-commit secret guard (.githooks)"
	@echo "make serve   - preview locally on http://localhost:8080"
	@echo "make deploy  - rsync public files to nl:/home/navid/projects/faal and verify"
	@echo "make nginx   - install/update the nginx site on nl (sudo on remote)"
	@echo "make verify  - curl the live site and key SEO files"
	@echo "make data    - rebuild data/hafez.json from the pinned Ganjoor snapshot"

hooks:
	git config core.hooksPath .githooks
	chmod +x .githooks/pre-commit
	@echo "pre-commit secret guard enabled"

data:
	python3 scripts/build-data.py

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
