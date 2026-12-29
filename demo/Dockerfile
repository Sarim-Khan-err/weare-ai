# Build from the repo root: docker build -f demo/Dockerfile -t dot-demo .
FROM denoland/deno:2.9.8
WORKDIR /app
COPY backend/supabase/functions/_shared backend/supabase/functions/_shared
COPY demo/server.ts demo/server.ts
COPY demo/public demo/public
RUN deno cache demo/server.ts
USER deno
EXPOSE 8088
CMD ["run", "--cached-only", "--allow-net", "--allow-env", "--allow-read=/app/demo/public", "demo/server.ts"]
