FLAGS = -trimpath -ldflags="-s -w"
.PHONY: build linux test check worker client container
test:
	go vet ./...
	go test -race ./...
worker:
	GOOS=js GOARCH=wasm go build $(FLAGS) -o worker/site.wasm ./cmd/edge
	cp "$$(go env GOROOT)/lib/wasm/wasm_exec.js" worker/
build: worker
check: test worker
	GOOS=js GOARCH=wasm go vet ./cmd/edge
	node --test tests/tracker.test.mjs tests/fingerprint.test.mjs
	node tests/worker.mjs
	WRANGLER_SEND_METRICS=false ./node_modules/.bin/wrangler deploy --dry-run --outdir dist/worker
	node tests/decisions.mjs
