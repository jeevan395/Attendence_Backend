# Employee Attendance — Real-time Backend

Connects to your existing TiDB tables and pushes live updates over Socket.io.

## Tables used
- `sessions` — one row per login/logout session (session_id, emp_id, emp_name,
  login_date, login_time, logout_time, duration_seconds, source_file, duration_display).
  This is the source of truth for both views below.

## Setup

```bash
cd attendance-backend
npm install
cp .env.example .env
# edit .env with your real TiDB host, user, password, database name
npm start
```

Server runs on `http://localhost:4000` by default.

## REST endpoints

### Daily Summary
```
GET /api/summary?scope=today
GET /api/summary?scope=today&emp_id=EMP001
GET /api/summary?scope=all&from=2026-08-01&to=2026-09-04
GET /api/summary?scope=all&emp_id=EMP001
```
- `scope=today` → one row per employee, only today, first login / last logout / total time.
- `scope=all` → one row per employee per day, across whatever date range you pass
  (or everything if no `from`/`to`), newest day first. This is what the
  "Daily summary" vs "Overall history" dropdown should call — dropdown set to
  Today calls `scope=today`, dropdown set to Overall calls `scope=all`.

### Live Activity (today only, clears at midnight automatically since it's date-scoped)
```
GET /api/live
GET /api/live?emp_id=EMP001
GET /api/live?from_time=09:00&to_time=18:00
```
Returns every login and logout event today, newest first.

## Real-time (Socket.io)

The server polls the `sessions` table every 4 seconds and emits:

- `session:login` → `{ sessionId, empId, empName, time }`
- `session:logout` → `{ sessionId, empId, empName, time, durationSeconds }`

### Frontend example (socket.io-client)
```js
import { io } from "socket.io-client";
const socket = io("http://localhost:4000");

socket.on("session:login", (evt) => {
  // prepend to live activity list, mark employee card as Active
});

socket.on("session:logout", (evt) => {
  // prepend to live activity list, update employee card's total time
});
```

## Note on the polling approach
Since `sessions` has no `updated_at` column, real-time detection works by
polling and diffing against an in-memory snapshot (new session_id = login,
logout_time filled in = logout). This is simple and works with zero changes
to whatever system writes to your table. If you want push-based (zero-delay)
updates instead of a 4-second poll, the proper upgrade path is TiCDC
(TiDB's built-in change-data-capture) streaming to this server — happy to
wire that in later if the 4s polling delay isn't fast enough for you.

## Still open
- Confirm whether `logout_time` is truly stored as an empty string or as
  `NULL` / `0000-00-00 00:00:00` in your actual data — the queries handle
  all three, but worth verifying against a real row.
- `emp_login_logout_all` table wasn't used here since `sessions` already
  covers both views with better data types. Let me know if that table is
  used for something else you still need.
