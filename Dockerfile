### Multi-stage build: build frontend with Node, build Go binary, produce small final image
FROM node:18 AS node-builder
WORKDIR /app
COPY webui/package*.json webui/
COPY webui/tsconfig.json webui/
COPY webui/webpack.config.js webui/
COPY webui/src webui/src
RUN cd webui && npm install && npx webpack

FROM golang:1.25.0 AS go-builder
WORKDIR /app
# install sqlite dev for cgo build of github.com/mattn/go-sqlite3
RUN apt-get update && apt-get install -y build-essential libsqlite3-dev ca-certificates && rm -rf /var/lib/apt/lists/*
COPY go.mod go.sum ./
RUN go mod download
COPY . .
	# ensure build does not accidentally pick up a host DB file; create a clean empty DB in the image
	RUN touch /app/lightspeed.db
# copy frontend build from node stage
COPY --from=node-builder /app/web/static ./web/static
ENV CGO_ENABLED=1
RUN go build -o /lightspeed cmd/main.go

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y libsqlite3-0 ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=go-builder /lightspeed /usr/local/bin/lightspeed
## copy static assets to final image
COPY --from=go-builder /app/web/static /usr/local/share/lightspeed/web/static
# persist DB under /data; if none exists an empty file will be created at runtime
COPY --from=go-builder /app/lightspeed.db /data/lightspeed.db
WORKDIR /data
# ensure uploads directory exists in image and is owned appropriately
RUN mkdir -p /data/uploads && chmod 755 /data/uploads
VOLUME ["/data/uploads"]
EXPOSE 8080
USER 0
ENV LIGHTSPEED_STATIC_DIR=/usr/local/share/lightspeed/web/static
ENV LIGHTSPEED_UPLOAD_DIR=/data/uploads
CMD ["/usr/local/bin/lightspeed"]
