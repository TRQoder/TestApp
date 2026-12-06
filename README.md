# ClassTest

Mobile-first MERN web application for school teachers (classes 6–12) to conduct timed MCQ tests and students to attempt them with automatic answer persistence and immediate scoring.

## Architecture

- `client/`: React, Vite, Tailwind CSS, JavaScript
- `server/`: Node.js, Express, Mongoose, JavaScript
- Database: MongoDB

## Local Development

1. Install dependencies:
   ```bash
   npm --prefix server install
   npm --prefix client install
   ```
2. Configure environment variables in `server/.env` (see [server/.env.example](server/.env.example)):
   - `PORT=5000`
   - `MONGODB_URI=<your-mongodb-connection-string>`
   - `CLIENT_ORIGIN=http://localhost:5005`
   - `JWT_SECRET=<long-random-secret>`
   - `TEACHER_INVITE_CODE=` (optional; if set, required when registering as a teacher)
   - `PDF_MAX_SIZE_MB=20` (optional; max upload size in MB for PDF question papers, default `20`)
3. Start backend and frontend in separate terminals:
   ```bash
   npm run dev:server
   npm run dev:client
   ```

## Testing & Verification

- **Server test suite** (health, auth/RBAC, classrooms, test authoring/publishing, attempts/timer/expiry, scoring/results, E2E):
  ```bash
  npm --prefix server test
  ```
- **Client production build**:
  ```bash
  npm --prefix client run build
  ```
- **100-concurrent-user load test**:
  ```bash
  npm --prefix server run load-test
  ```

## Production Deployment

### Option A: Single-host Node deployment (Express serves `client/dist`)
1. Build the client bundle:
   ```bash
   npm --prefix client run build
   ```
2. Set environment variables on the server:
   - `NODE_ENV=production`
   - `MONGODB_URI=<production-mongodb-uri>`
   - `JWT_SECRET=<strong-random-secret>`
   - `CLIENT_ORIGIN=<https://your-domain.com>`
   - `TRUST_PROXY=true` (when behind Nginx, Render, Railway, or load balancer)
   - `SERVE_CLIENT=true`
   - `TEACHER_INVITE_CODE=<pilot-invite-code>` (recommended for school pilots)
3. Start the server:
   ```bash
   npm --prefix server start
   ```

### Option B: Separate frontend & backend hosts
- Deploy `client/dist` to any static host with `VITE_API_URL=https://api.your-domain.com/api`.
- Deploy `server/` with `SERVE_CLIENT=false`, `CLIENT_ORIGIN=https://your-frontend-domain.com`, `COOKIE_SAME_SITE=none` (requires HTTPS), and `TRUST_PROXY=true`.

### Database Operations
- Ensure MongoDB Atlas automated backups or scheduled `mongodump` snapshots are enabled and test restoration before launch.
- Verify `/api/health` returns HTTP `200` with `status: "ok"` and `database.ping: true`.
