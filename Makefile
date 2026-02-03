.PHONY: astro astro-preview build routing install test clear-cache

astro:
	cd astro-app && npm run dev

astro-preview:
	cd astro-app && npm run preview

build:
	cd astro-app && npm run build

routing:
	cd routing-server && node server.js

install:
	cd astro-app && npm install
	cd routing-server && npm install

test:
	./test.sh

clear-cache:
	rm -rf storage/pages storage/cache-metadata storage/static
	mkdir -p storage/pages storage/cache-metadata storage/static
	@echo "Storage cleared."
	@curl -s -X POST http://localhost:3000/__clear-cache 2>/dev/null && echo "In-memory cache cleared (routing server was running)." || echo "In-memory cache: routing server not running (start it with 'make routing' to clear next time)."
