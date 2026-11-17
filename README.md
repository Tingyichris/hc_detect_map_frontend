# hcdmap-frontend

Standalone Vue 3 + Vite + TS dashboard and map editor for the sushi plate tracker.

```
npm install
npm run dev          # http://localhost:5173
npm run build        # -> dist/  (nginx serves it, see Dockerfile / nginx.conf)
```

Reads persisted state from `hcdmap-backend` over REST and the live plate feed from
`hcdmap-server` over WebSocket. See `CLAUDE.md`,
[`docs/frontend-architecture.md`](docs/frontend-architecture.md), and the other files in `docs/`.
