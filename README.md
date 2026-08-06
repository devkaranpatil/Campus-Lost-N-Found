# Campus Lost & Found

Phase 1 scaffold: React + TypeScript frontend, Express + TypeScript backend, MongoDB connection.

## Structure

```
campus-lost-found/
├── backend/     Express + TypeScript API
└── frontend/    React + TypeScript (Vite)
```

## Setup

### Backend

```bash
cd backend
npm install
cp .env.example .env   # then fill in MONGO_URI, JWT_SECRET, etc.
npm run dev
```

Runs on `http://localhost:5000`. Health check: `http://localhost:5000/api/health`.

### Frontend

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

Runs on `http://localhost:5173`.

## Two-Laptop Demo Setup

1. Both laptops on the same Wi-Fi network.
2. On the laptop running the backend, find its LAN IP:
   - Windows: `ipconfig`
   - Mac/Linux: `ifconfig` or `ip addr`
3. On **both** laptops' frontend `.env`, set:
   ```
   VITE_API_BASE_URL=http://<backend-laptop-LAN-IP>:5000/api
   ```
4. In the backend `.env`, set `FRONTEND_URL` to include both frontend origins, comma-separated, e.g.:
   ```
   FRONTEND_URL=http://192.168.1.42:5173,http://192.168.1.55:5173
   ```
5. Restart both dev servers after changing `.env` files (Vite/tsx don't hot-reload env changes).

Auth uses a header (`Authorization: Bearer <token>`), not cookies - the access token is kept in memory and the refresh token in `localStorage`. This is what makes the LAN setup above actually work: cookies scoped with `SameSite=Lax` (the safe default for same-origin `localhost` dev) are silently dropped by the browser on cross-origin requests, which is exactly what two different LAN IPs look like. Bearer tokens don't have that restriction, so no HTTPS/cert setup is needed for the demo.

For reliability, consider deploying the backend to Render/Railway and the DB to MongoDB Atlas ahead of the actual demo, so networking isn't a live variable.

## Phase 1 Verification Checklist

- [ ] `cd backend && npm run dev` logs `MongoDB connected: ...` and `Server running on port 5000`
- [ ] Visiting `http://localhost:5000/api/health` in a browser returns a JSON status message
- [ ] `cd frontend && npm run dev` starts without errors
- [ ] Visiting `http://localhost:5173` shows the "Campus Lost & Found" page with a **green "connected"** badge (proves frontend → backend → CORS all work)
- [ ] Stopping the backend and refreshing the frontend shows a **red "error"** badge (proves error handling works, not just the happy path)

Once all boxes are checked, we're ready for Phase 2 (Authentication).
