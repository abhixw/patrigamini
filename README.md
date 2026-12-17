# Patrigamini

**Patrigamini is a low-latency train reservation platform**, built with the MERN stack (MongoDB, Express, React, Node.js). Searches are answered from memory in under a millisecond of server time, the booking page loads before you click, and a confirmed ticket is written to disk in one flush instead of three. Every claim below is measured, and you can re-run the measurements yourself (`npm run bench`).

Passengers search trains between cities (with a form, or by describing the trip in plain English to an AI search), see live seat availability, create an account, book tickets for up to 6 people, and check or cancel their own bookings. Admins use a **separate admin portal** (its own login page, layout and session) to manage trains, view passenger charts and see booking statistics.

The core problem it solves is **booking seats safely when many people book at once**: two passengers can never get the last seat, and a cancelled ticket always returns its seats exactly once.

![Search results](docs/screenshots/02-search-results.png)


## Low latency, measured

Latency is treated as a feature: each optimisation below removed a measured cost, and the benchmark that measured it is part of the repo.

| Operation | Before | After | What changed |
|-----------|-------:|------:|--------------|
| Create a booking (p50 / p95) | 31.6 / 37.9 ms | **14.0 / 17.5 ms** | One disk flush per booking instead of three (see below) |
| Booking page data | 0.60 ms, 2 requests in a row | **0.15 ms, 1 request** | New `/availability` endpoint; prefetched on hover, so usually **0 requests** after the click |
| Station suggestions | 0.54 ms, 4,317 bytes | **0.16 ms, 73 bytes** | Cached station list instead of the full train list; fetched once per visit, browser-cacheable |
| Route search on 50,000 trains | 32.9 ms (scans every train) | **0.55 ms** (reads 167) | Case-insensitive index (collation) instead of a `/^delhi$/i` regex |
| First page load, main JavaScript | 115.5 KB gzipped | **94.0 KB gzipped (−19%)** | Replaced axios with `fetch`; admin portal split into its own download |
| Search, served from cache | 0.27 ms | 0.28 ms | Already optimal (Redis); unchanged |
| Cached search under load | ~12,800 req/s | ~12,800 req/s | 50 concurrent clients, p50 3.2 ms; unchanged |

*How it was measured:* `npm run bench` against the API in production mode, 300 measured requests per operation after 20 warm-up requests, old and new versions run alternately three times on the same machine (MacBook, Node 26, local MongoDB 7 and Redis); the table shows the medians. These are **server-side** numbers over localhost: over the internet, add the network round trip, which is exactly the delay that prefetching hides on the booking page. The 50,000-train comparison was run on a throwaway database with the same query.

**What makes it fast**

- **Cache first.** Searches, booking-page availability, station names, admin stats and AI answers are served from Redis. Every write bumps a version number, so a cached answer is never stale (tests prove it), and nothing has to be deleted.
- **One disk flush per booking.** A durable MongoDB write waits for the journal to reach the disk (about 9 ms here). The journal is a single ordered log, so when the *last* write of a request is flushed, every earlier write is flushed with it. The seat reservation therefore doesn't wait; the booking insert does. Before the passenger sees "confirmed", everything is on disk, exactly as before; it just takes one flush instead of three. The seat counter is created only when it is missing, saving a round trip on every other booking.
- **No waterfalls.** The booking page needs one request, not two in a row, and its two database reads run in parallel.
- **Work before the click.** Pointing at (or focusing, or touching) a **Book** button starts loading that page's data, so the page usually opens with nothing left to fetch.
- **Indexes that match the queries.** Station names match case-insensitively through a collation index, so search time depends on the number of matching trains, not on the size of the network.
- **Less to download.** No HTTP library (the browser's `fetch`), the admin portal is a separate file passengers never download, system fonts (no web-font requests), and in production one Express server delivers the app gzipped, with hashed files cached for a year.
- **Measured in the product.** Every API response carries a `Server-Timing` header (visible in DevTools), and the results page shows the real round trip of each search, for example *"Found in 2.3 ms"*, with the server's share in the tooltip.

## AI-assisted development

I used two AI tools. CodeZero (Frigga Labs) was used for the initial server setup and the
error-handling layer; after it proved unreliable for larger tasks, I used Claude Code to
implement the remaining features. I reviewed, tested and verified all of it myself.

| # | Activity | Tool | What happened | What I verified / changed |
|---|----------|------|---------------|---------------------------|
| 1 | Express + MongoDB setup | CodeZero | Generated package.json, db.js, app.js, server.js. Skipped the plan I asked for; server.js never loaded dotenv, had a stray export; db.js called process.exit. Its suggested fix was wrong. | Fixed all four by hand; confirmed /api/health returns 200. |
| 2 | Central error handling | CodeZero | First plan put files in the wrong folder; one diff would have crashed the server (app.use given path strings). I cancelled it with a reason and the retry was correct. Its errorHandler leaked err.message on 500s, and its own test script couldn't detect failures. | Rewrote the 500 branch, added malformed-JSON handling, verified with curl (404, 400, 200). |
| 3 | Large multi-task run | CodeZero | Asked it to implement all remaining tasks at once. It showed "working" for ~2h45m with no file changes and no error. | Checked the files and git log myself, stopped it, and switched tools. |
| 4 | Remaining backend + frontend | Claude Code | Implemented booking, search, cancellation, admin, React client, tests. | Ran 36 Jest tests; removed the atomic seat check to confirm the overbooking tests fail; ran the concurrency script (10 requests, 2 seats, exactly 2 succeed); clicked through every flow. |
| 5 | Debugging: server crash on start | Me + Claude Code | EADDRINUSE on port 5000. lsof showed macOS AirPlay Receiver (ControlCenter) owns it. | Moved the API to 5050 in .env, .env.example and server.js. |
| 6 | AI search + Redis caching | Claude Code | Added natural-language search (Groq API, gpt-oss-120b) and a Redis cache layer with version-based invalidation and a rate limit. | 50 Jest tests (fake Redis + mocked model); tried real sentences against Groq (aliases like Bombay/Calcutta, relative dates, a prompt-injection attempt); removed the cache invalidation to confirm the stale-data tests fail; checked X-Cache HIT/MISS on the live server. |
| 7 | Authentication + separate admin/user portals | Claude Code | Added register/login with bcrypt and JWT in httpOnly cookies, a separate cookie and login page per portal, role checks on every protected route, and booking ownership. | 68 Jest tests (including 18 auth tests); removed the ownership filter to confirm a test fails; Postman run with both sessions (44 requests, 53 assertions); browser run of both portals, including an open-redirect attempt. |
| 8 | Low-latency work | Claude Code | Wrote a benchmark first, found that a booking spent ~27 of its 32 ms waiting for three disk flushes, then cut flushes, round trips, payload and bundle size (table above). | Ran old and new versions alternately three times and reported medians, including the numbers that did not improve; checked the search plan with `explain()` (IXSCAN); 74 Jest tests plus new cache-staleness and endpoint tests; confirmed in the browser that the booking page makes no request after a hovered click. |
| 9 | Journey planner + multi-train booking | Claude Code | Added routes with stops, seats per leg, a route engine (no AI in route or fare calculations), the planner pages, all-or-nothing journey booking in a MongoDB transaction, and the admin stops editor. | 316 Jest tests, including a brute-force cross-check of the engine on 150 random networks; broke the code on purpose to see the tests fail; load test of simultaneous bookings and cancellations; Postman run (64 requests, 86 assertions); browser run at three screen sizes. |

**What I learned:** AI tools are fast at boilerplate but confidently produce broken code;
every change needed review, and tests were the only reliable way to know it worked.
---

## Features

**Passengers**
- Search trains by source, destination and date (only trains that run on that weekday are shown)
- Live seats left per class (SL, 3A, 2A) with fares
- **Journey planner:** direct trains and journeys with up to 3 changes, between stations or whole cities, ranked as Recommended, Cheapest, Fastest or Fewest changes. Class, passengers, changes, longest wait and budget are settings in the URL, so a search can be shared or bookmarked
- Book any stretch of a train's route and pay only for that part
- **Book a whole journey in one step:** every train is booked or none is. Each train gets its own PNR, all under one journey reference, and the journey is cancelled as a whole
- Book 1–6 passengers with validation on both client and server
- Register / log in (an account is needed to book; searching is open to everyone)
- Booking confirmation with a 10-digit PNR
- **My bookings** page, PNR status lookup and cancellation (with confirmation dialog). Passengers only ever see their own bookings
- **AI search:** type "Bombay to Delhi this Saturday for 2 people, 3AC" and get results directly. The preferred class is highlighted and the booking form starts with the right number of passengers. Preferences such as "cheapest", "at most 1 change" or "under 3000 each" set the journey planner

**Admin** (separate portal at `/admin`)
- Own login page, dark sidebar layout and session; admin accounts cannot be registered, only seeded
- Dashboard: trains, bookings, cancellations, revenue, top 5 trains (MongoDB aggregation)
- Create, edit and delete trains (running days, classes, seats and fares)
- Edit a train's route stop by stop: stations, arrival and departure, day, and the fare of each class. Its stations can't change while it has upcoming bookings
- A train with upcoming bookings cannot be deleted (it can be deactivated instead)
- Passenger chart for any train and date, including which account made each booking

**Design**
- Responsive on phones, tablets and desktops: the passenger menu folds into a menu button, the admin sidebar becomes a top bar, and data tables turn into stacked cards on small screens
- Home page with an AI search hero, popular routes and feature highlights; train cards show journey duration and next-day arrival
- Accessible forms (labels, inline errors read by screen readers), visible focus rings, reduced-motion support

**Engineering**
- Authentication: bcrypt password hashes, JWT in httpOnly cookies (one per portal), role checks on every protected API route, rate-limited login
- Atomic seat reservation and cancellation (no overbooking, no double refunds)
- MongoDB transactions for journeys of several trains, with a clear 503 on a server that has none
- Centralized error handling with one consistent JSON error format
- Validation at two layers: express-validator on requests, Mongoose on the data
- Redis cache for search results, admin stats and AI answers, invalidated on every write; the app keeps working if Redis is down
- Redis rate limit on the AI endpoint (10 requests per minute per client)
- Low latency by design and by measurement: one disk flush per booking, single-request pages with prefetch, collation indexes, gzip, `Server-Timing` on every response, and a repeatable benchmark (`npm run bench`)
- 316 automated tests (Jest, Supertest, in-memory MongoDB, fake Redis, mocked AI model), including a brute-force cross-check of the journey engine on 150 random networks, two concurrency scripts and two benchmarks (API latency, route search)
- Postman collection with 64 requests and 86 assertions, run as both a user and an admin

## Tech stack

| Layer | Technology |
|-------|------------|
| Frontend | React 19, React Router 7, Vite, `fetch` (no HTTP library), plain CSS (CSS variables), system fonts |
| Backend | Node.js, Express 4, express-validator, Morgan, CORS, cookie-parser, compression |
| Auth | jsonwebtoken (JWT, HS256), bcryptjs |
| Database | MongoDB with Mongoose 8 |
| Cache | Redis (ioredis) |
| AI | Groq API (`groq-sdk`, strict structured outputs), `openai/gpt-oss-120b` |
| Testing | Jest, Supertest, mongodb-memory-server, ioredis-mock, Postman/Newman |

## Architecture

```mermaid
flowchart LR
    subgraph Client["React client (Vite, :5173)"]
        Pages --> Hooks["useAsync hook"]
        Pages --> API["api/ (fetch client, prefetch)"]
        Pages --> AuthCtx["AuthContext + route guards"]
    end
    API -- "/api/* (Vite proxy) + session cookies" --> Routes
    subgraph Server["Express API (:5050)"]
        Routes --> Auth["middleware/auth (requireUser / requireAdmin)"]
        Auth --> Validators["validators (express-validator)"]
        Validators --> Controllers
        Controllers --> Services["services (business rules)"]
        Services --> Models["Mongoose models"]
        Services --> Cache["utils/cache"]
        Services --> LLM["services/llm"]
        ErrorHandler["central errorHandler"]
    end
    Models --> DB[(MongoDB)]
    Cache --> Redis[(Redis)]
    LLM --> Groq["Groq API"]
```

The backend is layered so each file has one job:

- **routes**: URL + HTTP method → auth check → validation rules → controller
- **middleware/auth**: reads the session cookie, verifies the JWT, loads the account, returns 401/403
- **validators**: reject bad input with a 400 before any business logic runs
- **controllers**: read the request, call a service, send `{ success: true, data }`
- **services**: all business rules (seat reservation, cancellation, search)
- **models**: schema-level validation and indexes
- **middleware/errorHandler**: turns every error into `{ success: false, error: { message, details } }`

`app.js` builds the Express app without starting it, and `server.js` connects to MongoDB and then listens. Tests import `app.js` directly, with no port or real database needed.

```
server/
  src/
    app.js, server.js
    config/        db.js, redis.js, constants.js
    models/        Train, Station, SeatInventory, Booking, Journey, User
    validators/    trainValidator, bookingValidator, journeyValidator, aiValidator, authValidator,
                   commonRules
    controllers/   train, booking, journey, admin, ai, auth
    services/      trainService, bookingService, seatService, segmentService, journeyService,
                   journeyBookingService, adminService, aiSearchService, llm, authService
    routes/        trainRoutes, bookingRoutes, journeyRoutes, adminRoutes, aiRoutes, authRoutes
    middleware/    auth, errorHandler, notFound, validate, rateLimit
    utils/         ApiError, asyncHandler, auth, cache, dateUtils, generatePnr, trainRoute,
                   transaction
    journeys/      route engine (pure, no database): network, search, objectives, heap, index
    migrations/    routeStops
  tests/           setup, helpers, auth, trains, trainRoutes, bookings, cache, ai, dateUtils,
                   journeys.engine (+ fixtures/simulatedNetwork), journeys.api, journeyBookings
  scripts/         concurrencyTest.js, journeyConcurrencyTest.js, benchmark.js,
                   benchmarkRoutes.js, migrate.js
  seed.js
client/
  src/
    api/           client (fetch wrapper), auth, trains (with prefetch), journeys, bookings,
                   admin, ai
    context/       AuthContext (user + admin sessions)
    hooks/         useAsync, useStations, usePassengerForm
    components/    Layout (passenger portal), AdminLayout (admin portal), RequireAuth,
                   AuthForm, Field, Loader, ErrorMessage, StatusBadge, ConfirmDialog,
                   AiSearch, SearchForm, TrainCard, ClassAvailability, JourneyPlanner,
                   JourneyFilters, JourneyCard, JourneyLegs, BookingForm, PassengerForm,
                   PassengerTable, BookingDetails, TrainForm, StopsEditor, ResponseTime
    pages/         Home, SearchResults, BookTicket, BookJourney, BookingConfirmation,
                   JourneyDetails, PnrStatus, MyBookings,
                   Login, Register, NotFound,
                   admin/{AdminLogin, Dashboard, TrainList, TrainEditor, PassengerChart}
```

## Data models

**Train**: `trainNumber` (5 digits, unique), `name`, `runningDays` (Mon–Sun, no repeats, counted on the day the train leaves its first stop), `classes[]` of `{ type: SL|3A|2A, totalSeats: 1–500, fare }` (no repeated type), `isActive`, and its route:

- `stops[]`, in order: `{ station, arrivalTime, departureTime, dayOffset, fares: { SL, 3A, 2A } }`. The first stop has only a departure and the last only an arrival. `dayOffset` is the day of the arrival counted from the origin day (0, 1, 2…), so multi-day trains and halts across midnight are exact. `fares` are **cumulative from the first stop** and configured per stop, so the fare between any two stops is the difference (not a share of the distance). The model checks that times and fares increase and that no station repeats.
- `source`, `destination`, `departureTime`, `arrivalTime` and each class's `fare` summarise the first and last stop. A train can be created either way: the simple way (these fields only, which becomes a two-stop route) or with `stops` (these fields are then derived). So search, the admin form and older API clients keep working. On a train with intermediate stops, the summary can't be changed directly, and the stations can't change while it has upcoming bookings.

**Station**: `name` (unique, case-insensitive), `code`, `city`, `minTransferMinutes` (default 30). A city can have several terminals (KSR Bengaluru and Yesvantpur are both in Bengaluru). Changing trains is only possible at the same station. A station name with no record counts as its own city.

**SeatInventory**: one live seat counter per train + journey date + class, holding **`legs[]`**: the seats still free between each pair of consecutive stops. A booking from stop *a* to stop *b* checks and takes seats on legs *a…b−1* in **one atomic update of one document**, so a seat freed when someone gets off can be sold again from there on, and the no-overbooking guarantee is the same as with a single counter. A **unique compound index** on `{ train, journeyDate, classType }` guarantees there is never more than one counter to book from. It is created lazily on the first booking for that date.

**User**: `name`, `email` (unique, stored lowercase), `passwordHash` (bcrypt, never returned by the API), `role` (`user` or `admin`).

**Booking**: `pnr` (10 digits, unique), `user` (who booked it), `train`, `journeyDate` (the day the train leaves its **first** stop; its seat counters are kept per that date), `boardingDate`, `fromStop`/`toStop` and `fromStation`/`toStation` (where the passenger gets on and off; bookings made before partial routes have none of these and cover the whole route), `classType`, `passengers[]` (1–6, each with name, age 1–120 and gender), `totalFare` (calculated on the server), `status` (CONFIRMED/CANCELLED), `contactPhone`, `cancelledAt`.

A booking that is one train of a journey also has `journey` and `journeySegment` (0 = first train).

**Journey**: `reference` (J and 9 digits, unique), `user`, `boardingDate` (of the first train), `classType`, `totalFare`, `status`, `cancelledAt`. Its trains are ordinary bookings, so passenger charts and statistics include them without any change (the dashboard therefore counts a three-train journey as three bookings).

Journey dates are stored as **midnight UTC** (for example `2026-12-19T00:00:00.000Z`), so a calendar day always maps to the same value whatever the server's time zone is. "Today" is the current date in **India (Asia/Kolkata)**, on both server and client.

## API reference

All responses are `{ success: true, data }` or `{ success: false, error: { message, details } }`.

**Access:** Public = anyone. User = logged in to the passenger portal. Admin = logged in to the admin portal. Signed out → `401`; signed in but the wrong portal (for example a user calling an admin route) → `403`.

| Method | Endpoint | Access | Description | Errors |
|--------|----------|--------|-------------|--------|
| GET | `/api/health` | Public | Health check | |
| POST | `/api/auth/register` | Public | Create a passenger account and log in | 400, 409 email in use, 429 |
| POST | `/api/auth/login` | Public | Passenger login (sets `patrigamini_user` cookie) | 400, 401, 429 |
| POST | `/api/auth/logout` | Public | Clear the passenger session | |
| GET | `/api/auth/me` | Public | Current passenger, or `null` | |
| POST | `/api/admin/auth/login` | Public | Admin login (sets `patrigamini_admin` cookie) | 400, 401, 429 |
| POST | `/api/admin/auth/logout` | Public | Clear the admin session | |
| GET | `/api/admin/auth/me` | Public | Current admin, or `null` | |
| GET | `/api/trains?source=&destination=` | Public | List trains (optional case-insensitive filters) | 400 |
| GET | `/api/trains/search?from=&to=&date=` | Public | Trains running that day, with seats left | 400 (bad/past date, >120 days) |
| GET | `/api/trains/stations` | Public | Station names for suggestions (cached, browser-cacheable for 5 min) | |
| GET | `/api/trains/:id/availability?date=` | Public | One train with seats left on that date (everything the booking page needs) | 400 (bad date, train doesn't run that day), 404 |
| GET | `/api/trains/:id` | Public | Get one train | 400 invalid id, 404 |
| POST | `/api/trains` | Admin | Create train | 400 validation, 409 duplicate number |
| PUT | `/api/trains/:id` | Admin | Update train (partial) | 400, 404, 409 |
| DELETE | `/api/trains/:id` | Admin | Delete train | 404, 409 upcoming bookings |
| POST | `/api/bookings` | User | Book seats on one train, the whole route or optional `from`/`to` stations (the owner is the logged-in user) | 400, 404 train, 409 not enough seats |
| GET | `/api/bookings/mine` | User | My bookings, newest first | |
| GET | `/api/bookings/pnr/:pnr` | User (own) or Admin | Booking by PNR | 400, 404 (also for another user's PNR) |
| PATCH | `/api/bookings/pnr/:pnr/cancel` | User (own) or Admin | Cancel booking | 400 past journey, 404, 409 already cancelled or part of a journey |
| GET | `/api/bookings?trainId=&date=` | Admin | Passenger chart | 400 |
| GET | `/api/admin/stats` | Admin | Dashboard statistics | |
| POST | `/api/journeys/search` | Public | Journeys between two stations or cities, direct and with changes: highlights (cheapest, fastest, fewest changes, balanced) and a list per objective. See below | 400, 429 |
| POST | `/api/journeys/quote` | Public | Re-check a journey of 1–4 train segments against live data: fares, seats, transfer times (never cached) | 400, 404 train, 429 |
| POST | `/api/journeys/book` | User | Book all 2–4 trains of a journey, or none: `{ classType, contactPhone, passengers[], segments: [{ trainId, date, from, to }] }` | 400 trains don't connect, 404 train, 409 a train is full, 503 no transactions |
| GET | `/api/journeys/:reference` | User (own) or Admin | A booked journey with its trains | 400, 404 |
| PATCH | `/api/journeys/:reference/cancel` | User (own) or Admin | Cancel every train of the journey | 400 already started, 404, 409 already cancelled, 503 |
| GET | `/api/stations` | Public | Stations trains call at, with code and city | |
| POST | `/api/ai/search` | Public | `{ "query": "..." }` → validated `{ from, to, date, passengers, classType, objective, maxBudget, maxChanges, maxWaitHours, missing, complete }` | 400, 429 rate limit, 502/503 AI unavailable |

Search, journey search, availability, stats and AI search responses carry an `X-Cache: HIT | MISS | OFF` header showing whether Redis answered. Every response carries `Server-Timing: app;dur=<ms>` with the server's processing time; a journey search that was computed also reports `timetable`, `seats` and `route` (engine) times.

Journey search request (only `from`, `to` and `date` are required; the rest shows the defaults and limits):

```jsonc
POST /api/journeys/search
{
  "from": "Bengaluru",            // a city (all its stations) or one station
  "to": "Udaipur",
  "date": "2026-12-21",           // the day of the first departure
  "classType": "SL",              // SL | 3A | 2A
  "passengers": 1,                // 1-6; seats must be free for all of them on every leg
  "objective": "BALANCED",        // CHEAPEST | FASTEST | FEWEST_CHANGES | BALANCED: which list is "journeys"
  "maxChanges": 2,                // 0-3
  "maxWaitMinutes": 360,          // 15-1440, per change
  "maxDurationMinutes": 4320,     // 60-4320, first departure to last arrival
  "minTransferMinutes": 0,        // 0-240; each station's own minimum applies anyway
  "maxBudget": null,              // per passenger
  "onlyAvailable": true,          // false: also list journeys with a sold-out leg, marked available: false
  "k": 5                          // journeys per list, 1-10
}
```

Each journey has `segments[]` (train, run date, from/to station and stop index, departure and arrival as `{ date, time }`, fare, seats left), `fare` (per passenger), `totalFare`, `durationMinutes`, `changes`, `waits[]` and `available`. `direct[]` lists every direct train, sold out or not. To book one segment, send its `trainId`, its departure date as `journeyDate`, and `from`/`to` to `POST /api/bookings`. Results are cached under the data version, so any booking, cancellation or train change makes them stale at once.

Example booking request:

```json
POST /api/bookings
{
  "trainId": "6b23...",
  "journeyDate": "2026-12-19",
  "classType": "3A",
  "contactPhone": "9876543210",
  "passengers": [
    { "name": "Asha Verma", "age": 34, "gender": "Female" },
    { "name": "Ravi Verma", "age": 36, "gender": "Male" }
  ]
}
```

## Key design decision: atomic seat reservation

The obvious way to book seats is wrong:

```js
// read, check, then save: RACE CONDITION
const inv = await SeatInventory.findOne(filter);
if (inv.availableSeats >= n) {
  inv.availableSeats -= n;   // two requests can both get here
  await inv.save();          // with the same starting count
}
```

If two requests read "1 seat left" at the same moment, both pass the check and both save, so the train is overbooked.

Patrigamini does the check and the update in **one atomic database operation**:

```js
const reserved = await SeatInventory.findOneAndUpdate(
  { ...filter, availableSeats: { $gte: n } },   // only matches if enough seats remain
  { $inc: { availableSeats: -n } },             // and decrements in the same operation
  { new: true }
);
if (!reserved) throw new ApiError(409, 'Not enough seats available');
```

MongoDB applies single-document updates atomically, so once the seats run out the filter stops matching and later requests get `null`, which becomes a 409. Related safeguards (all in `services/bookingService.js`):

- **Lazy inventory creation** uses an upsert with `$setOnInsert`, and retries once if two requests try to create the same counter at once (the unique index lets only one succeed).
- **Compensation:** if saving the booking fails after seats were reserved, the seats are given back. A standalone MongoDB has no multi-document transactions, so this is done explicitly.
- **Cancellation** is atomic too: `findOneAndUpdate({ pnr, status: 'CONFIRMED', journeyDate >= today })`. Two simultaneous cancels cannot both return the seats.
- **Fare** is always calculated on the server; any `totalFare` sent by the client is ignored.
- **PNR collisions** (unique index) are retried with a new random PNR up to 3 times.

**Proof:** `npm run concurrency` sets a class to 2 seats and fires 10 simultaneous booking requests at the running server:

```
Train 12216 Garib Rath Express, 3A, 2026-12-19: 2 seats left, sending 10 booking requests at the same time...

  201 Created:  2  (PNRs: 5917279785, 4837194167)
  409 Conflict: 8
  Seats left:   0

PASS: no overbooking.
```

The Jest suite also checks this (8 parallel requests on 3 seats → exactly 3 succeed). When the `$gte` condition is removed, those tests fail.

## Booking several trains: all or nothing

One train lives in one seat counter, so a single atomic update is enough. A journey touches several counters, and a failure halfway would leave a passenger with half a trip. So `services/journeyBookingService.js` runs one **MongoDB transaction** that:

1. re-checks the trains, the connections and the seats on the data the transaction itself sees (the same checks as a quote);
2. takes the seats on every train, with the same conditional update as a single booking;
3. writes the journey and one booking per train.

Any failure undoes all of it. If two bookings want the same counter, MongoDB aborts one and it runs again from step 1, so it sees the new seat count. It stops trying after 8 seconds, before the browser's 10-second timeout. Cancelling a journey is one transaction too, and one of its trains can't be cancelled alone (409).

**Transactions need a replica set** (a single node is enough; MongoDB Atlas always is one). On a standalone server, journey booking answers 503 and changes nothing; single-train booking does not use transactions and works everywhere. To turn a local server into a one-node replica set, add `replication: { replSetName: rs0 }` to `mongod.conf`, restart it, and run `rs.initiate()` once in `mongosh`.

`tests/journeyBookings.test.js` runs on a real one-node replica set: a full train books nothing; a failure after seats were taken gives them back; a PNR collision is retried; 8 journeys and 4 single bookings arriving together for 3 seats sell exactly 3; cancellations arriving together return the seats once; cached searches, seat counts and statistics are renewed by a journey booking and its cancellation.

**Proof:** `npm run concurrency:journeys` sends real requests to the running server. It creates two SIMULATED trains and a temporary user, and deletes them afterwards:

- 30 journeys at once, with 30 seats on the first train and 5 on the second: 5 booked, 25 refused, and the first train keeps exactly 25 free seats.
- Each of those 5 journeys cancelled 3 times at once: 5 succeed, 10 are refused, and every seat is back once.
- Booking time for 200 journeys of 2 trains each, with a seat for everybody:

| Trains | Requests at once | p50 | p95 | Journeys per second | Not booked |
|---|---|---|---|---|---|
| Spread over 50 days | 1 | 14.7 ms | 17.0 ms | 67 | 0 |
| Spread over 50 days | 10 | 22.4 ms | 30.2 ms | 430 | 0 |
| Spread over 50 days | 25 | 40.3 ms | 50.6 ms | 586 | 0 |
| Same two trains and day | 1 | 14.8 ms | 16.5 ms | 68 | 0 |
| Same two trains and day | 10 | 33.7 ms | 97.2 ms | 226 | 0 |
| Same two trains and day | 25 | 114.6 ms | 432.6 ms | 148 | 0 |

When everybody wants the same trains, bookings have to wait for each other and some are run again, so it gets slower but never wrong. *Measured once on a MacBook over localhost, with an in-memory-server replica set of one node and without Redis; compare the rows, not the absolute numbers.*

## Journey engine: connecting trains

`server/src/journeys/` plans journeys that may need more than one train, such as Bengaluru → Udaipur with no convenient direct train. It is plain JavaScript with no database or HTTP code, so it can be tested on its own and is deterministic: **no AI is involved in calculating routes, fares or times**. It is served by `POST /api/journeys/search` (see the API reference) and shown by the journey planner on the search results page.

**Serving it.** `services/journeyService.js` compiles the timetable from MongoDB once and keeps it in memory. A Redis `timetable-version` counter is bumped on every train change, so every server process rebuilds on its next search; the copy is also rebuilt after 60 s at most, which covers edits made outside the API. Seats for every train run in the search window come from **one** indexed query, then the engine runs. On the seeded data a search takes about 4 ms in the engine and about 2 ms when Redis already has the answer (measured with `Server-Timing` on the local API).

**Model.** The timetable is compiled once into a time-expanded graph for the travel window:

- `START`: the passenger before the journey
- `ON_BOARD(run, i)`: on a given day's run of a train as it leaves stop *i*
- `AT_STATION(station, time)`: standing on a platform

The edges are *board* (only a departure that leaves after the station's minimum transfer time and within the maximum wait), *stay on* and *get off*. A partial journey (a "label") carries its fare, trains used, first departure and total waiting. Every rule is checked while the edges are generated, so a journey that breaks one is never built:

- budget;
- maximum changes, wait and total duration;
- seats on every leg it rides (`legs[]`, see Data models);
- changes only within the same station (Mumbai Central and Bandra Terminus are different stations).

**Algorithms.**

| Piece | Role |
|---|---|
| Label-setting Dijkstra with A\* | Exact best journey per objective. One label per node is not enough under constraints, so a node keeps every label that no other label there dominates (no more fare, no more trains, no earlier first departure). |
| A\* lower bounds | A reverse Dijkstra on the station graph gives the minimum fare and minimum ride time still needed from each station, and a BFS gives the number of trains still needed. They never overestimate, so results are identical to plain Dijkstra, and labels that cannot finish within the limits are dropped early. |
| Yen's K-shortest paths | The next-best alternatives. Results that only differ by where you change between the same trains are shown once. |
| Greedy | Finds a feasible journey quickly, used **only** as an upper bound to prune the exact search, never as an answer. Measured below: it often misses the optimum. |
| BFS (per class) | Fewest trains needed, used for the bounds and for greedy. |
| Pareto + weighted score | **Balanced**: Pareto-optimal journeys first, then a min-max-normalised score of fare 40%, duration 35%, changes 15% and waiting 10%. |

Objectives are compared lexicographically:

- **Cheapest**: fare, then arrival, then trains.
- **Fastest**: door-to-door time, then trains, then fare.
- **Fewest changes**: trains, then time, then fare.

A journey that returns to a station it already passed is never offered. Getting off a train before a sold-out stretch and boarding *the same train* again further on is allowed, because that is a real way to travel.

**How it is verified.** `tests/journeys.engine.test.js` (178 tests):

- Scenarios on a hand-built SIMULATED Bengaluru → Udaipur network: direct vs connecting, cheapest vs fastest vs fewest changes, transfer time, maximum wait, overnight changes, budget, sold-out legs, partial routes, city vs station names, two terminals in one city, Yen alternatives, greedy failure modes.
- A property test on **150 seeded random networks** where every search result is compared with **brute-force enumeration** of all valid journeys. The top-k for each objective must be equal.
- Mutation checks: deliberately breaking the dominance rule, the A\* estimates, the bound or the loop filter makes these tests fail.

**Performance** (`npm run bench:routes`; generated SIMULATED corridor network of 300 stations, 2,000 trains and 19,613 stops; 60 random queries; each query runs Cheapest + Fastest + Fewest changes with k = 5, Balanced and the direct list; Node 26 on macOS, single thread):

| | p50 | p95 | max |
|---|---|---|---|
| Whole query, without A\* bounds | 452 ms | 4,724 ms | 7,285 ms |
| Whole query, **with A\* bounds** | **55 ms** | **147 ms** | **232 ms** |
| Partial journeys created, without → with | 1.25 M → 84 k | 11.4 M → 369 k | 17.3 M → 698 k |

Both rows use the same network and the same queries, and both found the same number of distinct journeys with no Yen safety cap reached. The timetable compiles in about 25 ms and takes 6.1 MB in memory. Greedy found a journey in 27 of the 60 queries (it can dead-end), never the cheapest, with a median fare 9.7% above it. That is why it is only a bound.

**Sample data is simulated.** The Bengaluru → Udaipur trains in `seed.js` (numbers 065xx) and in the test fixtures are made up to exercise the engine; they are labelled SIMULATED and are not real Indian Railways timetables, fares or live availability.

## Authentication and the two portals

**Two portals, two sessions.** The passenger site (`/`) and the admin portal (`/admin`) have separate login pages, separate layouts and separate session cookies (`patrigamini_user`, `patrigamini_admin`). The same browser can be signed in to both at once, and logging out of one doesn't affect the other. The admin session lasts 8 hours and the passenger session 7 days.

**How a request is checked** (`server/src/middleware/auth.js`):

1. Read the portal's cookie and verify the JWT signature and expiry (`HS256`, pinned so a token can't pick another algorithm).
2. Load the account from MongoDB on every request, so deleting an account or changing its role takes effect immediately, not when the token expires.
3. Check the role. No valid session → `401`. Valid session for the wrong portal → `403`. A user token copied into the admin cookie is still rejected, because the role comes from the database.

**Design choices**

- **httpOnly cookies, not localStorage.** Page JavaScript can't read the token, so an XSS bug can't steal it. `SameSite=Lax` stops other sites from sending the cookie with a cross-site POST (CSRF), and `Secure` is on in production.
- **Passwords** are hashed with bcrypt (cost 10). Login gives the same "Invalid email or password" for an unknown email, a wrong password and the wrong portal, and takes the same time either way (a dummy hash is compared when the email doesn't exist), so it doesn't reveal which emails are registered or which accounts are admins. Login and register are rate-limited to 10 per minute per client.
- **No admin sign-up.** Registration always creates a `user`, whatever the request body says. Admins are created by `npm run seed`.
- **Booking ownership is in the query.** A user's PNR lookup and cancel run with `{ pnr, user: <their id> }`, so another user's PNR returns `404`, not `403` (a 403 would confirm the PNR exists). The owner of a new booking always comes from the session, never from the request body.
- **The client guards are only for convenience.** `RequireUser` / `RequireAdmin` send signed-out visitors to the right login page and back afterwards (`?next=` is checked so it can't redirect to another site). The real protection is the server check on every API call. If a session expires while a page is open, the first `401` makes the app re-check and show the login page.

## Redis caching

`utils/cache.js` is a read-through cache: look in Redis, otherwise compute from MongoDB and store the result with a TTL.

| What | Key | TTL |
|------|-----|-----|
| Train search | `search:<from>:<to>:<date>:v<version>` (lower-cased, so "DELHI" and "delhi" share it) | 60 s |
| Admin stats | `stats:v<version>` | 30 s |
| Station list | `stations:v<version>` | 5 min |
| AI answers | `ai:search:<sha256 of query + today + stations>` | 6 h |

**Invalidation by version number.** Search results contain seat counts, so they must never be stale after a booking. Instead of finding and deleting keys, every data key includes a version number, and every write (booking, cancellation, rollback, train create/update/delete, seed) runs one atomic `INCR` on it. Older entries are simply never read again and expire on their own. The version is read *before* the database query, so a result computed during a write is stored under the old version and is never served afterwards. The TTL only bounds staleness from edits made outside the API (for example in Compass).

**Redis is optional.** Without `REDIS_URL`, or while Redis is down, every cache call falls back to MongoDB (`X-Cache: OFF`) and the app behaves exactly the same. Tests cover both a missing Redis and one whose commands throw.

## AI search

`POST /api/ai/search` sends the user's sentence to an LLM on **Groq** (`openai/gpt-oss-120b`, in `services/llm.js`) and asks for **strict structured output** that must match a JSON schema (`from`, `to`, `date`, `passengers`, `classType`, and the optional preferences `objective`, `maxBudget`, `maxChanges`, `maxWaitHours`), with `temperature: 0` for repeatable answers. The system prompt gives the model today's date in India and the list of stations and cities actually served, so it can resolve "this Saturday" and map "Bombay" to Mumbai or "Calcutta" to Kolkata.

- **The model's answer is never trusted as-is.** `aiSearchService.sanitize` checks every field against the same rules as the search form: unknown stations, past or out-of-window dates, more than 6 passengers and unknown classes are dropped and reported in `missing`. The client then runs the normal search, so all seat data comes from MongoDB, never from the model. An invalid preference is simply ignored. The model only fills in settings: routes are always calculated by the journey engine.
- **Untrusted input.** The query is wrapped in `<request>` tags, and the prompt tells the model to only extract fields and ignore instructions inside it. It is limited to 200 characters.
- **Cost control.** Answers are cached in Redis for 6 hours (the key includes today's date, because "tomorrow" changes daily), and the endpoint is rate-limited to 10 requests per minute per client.
- **Failure handling.** No API key → 503 "AI search is not configured", invalid answer → 502, timeouts, rate limits and API errors → 502/503. The UI shows the message and the normal form still works.
- **Speed.** A Groq call takes about 0.5–0.8 s; a repeated question is answered from Redis in a few milliseconds.
- **Partial answers.** If something is missing ("Calcutta to Ahmedabad, sleeper"), the UI says what to add and pre-fills the form with what it understood.

## Setup

**Prerequisites**
- Node.js 20.19+ or 22.12+ (required by Vite)
- MongoDB running locally on `mongodb://127.0.0.1:27017` (for example `brew services start mongodb-community@7.0` on macOS). Booking a journey of several trains also needs it to be a [one-node replica set](#booking-several-trains-all-or-nothing); everything else works without
- Optional: Redis on `redis://127.0.0.1:6379` (`brew install redis && brew services start redis`). Without it the app runs uncached.
- Optional: a free Groq API key for AI search (`GROQ_API_KEY` in `server/.env`, from console.groq.com). Without it AI search shows a "not configured" message and everything else works.

**Install**

```bash
git clone https://github.com/abhixw/railbook-mern.git
cd railbook-mern

cd server
cp .env.example .env      # then set JWT_SECRET (openssl rand -hex 48); add GROQ_API_KEY for AI search
npm install
npm run seed              # loads sample trains and stations, clears bookings, creates the demo accounts

cd ../client
npm install
```

**Sample data.** The seed loads 10 trains inspired by real routes (approximate timings and fares) and a **SIMULATED** Bengaluru → Udaipur network: 9 trains with intermediate stops between 14 real stations, with **invented** timetables, fares and seat counts. It is built to give journey search real choices: an expensive direct train, cheaper routes with changes, trains that run on different days, and two terminals in one city.

**Upgrading an existing database:** `npm run migrate` gives older trains their two stops and turns old seat counters into per-leg counters. It is safe to re-run. The server refuses to start while any data is still in the old format.

**Demo accounts** (created by the seed; change them with the `SEED_*` variables in `.env`):

| Portal | URL | Email | Password |
|--------|-----|-------|----------|
| Passenger | http://localhost:5173/login | `demo@patrigamini.com` | `Demo@1234` |
| Admin | http://localhost:5173/admin/login | `admin@patrigamini.com` | `Admin@1234` |

`JWT_SECRET` is required: the server refuses to start without one of at least 32 characters, and in production it also rejects the example value.

> On macOS, port 5000 is used by the AirPlay Receiver, which is why the API uses **5050**.

## Running

Two terminals:

```bash
# terminal 1: API on http://localhost:5050
cd server
npm run dev

# terminal 2: React app on http://localhost:5173
cd client
npm run dev
```

Open **http://localhost:5173**. The Vite dev server proxies `/api` to the backend, so no CORS setup is needed.

**Production mode** (one server, gzip, long-lived caching of the built files):

```bash
cd client && npm run build
cd ../server && NODE_ENV=production npm start     # app and API on http://localhost:5050
```

To try it: search **Delhi → Mumbai** for a Saturday (the daily Rajdhani and the Tue/Thu/Sat Garib Rath both appear), or for a Friday (only the Rajdhani appears). Clicking **Book** asks you to log in (use the demo account or register), then returns you to the booking form. The admin portal is linked in the footer, or open `/admin`.

## Testing

```bash
cd server
npm test                 # 316 tests: in-memory MongoDB, fake Redis, mocked AI model (no real services, no API cost)
npm run concurrency      # needs the API running; proves no overbooking (uses a temporary signed-in user)
npm run concurrency:journeys  # needs the API running and a replica set; journeys are all or nothing, with timings
npm run bench            # needs the API running; p50/p95/p99 latency per operation + throughput
npm run bench:routes     # no services needed; journey engine on a generated SIMULATED network
```

What the tests cover: registration (role can't be set by the client, duplicate email, weak password, hash never returned), login on each portal (generic 401, portals kept apart, rate limit), `/me`, logout, tampered and deleted-account tokens, 401/403 on protected routes, booking ownership (another user's PNR → 404, can't cancel it, admin can see it, owner taken from the session), My bookings; train CRUD and validation (400/404/409), validators running on update, weekday-aware search, seat decrement, overbooking (sequential and parallel), server-side fare, past and non-running dates, inactive trains, seat rollback when saving fails, PNR lookup, cancellation restoring seats, double cancellation (parallel), passenger chart order, admin stats, date utilities and PNR format; booking-page availability (one call, seats per class, non-running day, inactive train), station names and their cache header, the `Server-Timing` header; cache HIT/MISS, no stale seats after booking/cancel/train edit (search and booking-page availability), app working with Redis missing or failing; AI search field validation, AI answer caching, missing API key (503), invalid model output (502) and the rate limit (429).

**Postman:** import `docs/Patrigamini.postman_collection.json`. Requests save the created train id and PNR into collection variables, so run the collection in order (or `npx newman run docs/Patrigamini.postman_collection.json`). It has 64 requests and 86 assertions. Run `npm run seed` first: the Auth folder logs in the demo user and the admin, and Postman keeps both cookies for the rest of the run.

**Manual end-to-end:** every flow below was checked in the browser, and every page was screenshotted at 390px (phone), 768px (tablet) and 1280px (desktop) with no horizontal scrolling:
search → Book redirects to login → wrong password → login returns to the booking form → book (1–6 passengers, validation) → confirmation → PNR lookup → cancel → My bookings → register a new account (duplicate email rejected) → that account can't see the first user's PNR and is sent to the admin login at `/admin` → passenger account rejected by the admin login → admin login → dashboard → create/edit/delete train (duplicate number and source = destination rejected) → delete blocked by upcoming booking → passenger chart (shows who booked) → admin logout keeps the passenger signed in → `?next=//evil.example.com` is ignored → unknown URL shows 404 page.

## Screenshots

| | |
|---|---|
| ![Home](docs/screenshots/01-home.png) | ![Booking form](docs/screenshots/03-booking-form.png) |
| ![Confirmation](docs/screenshots/04-booking-confirmation.png) | ![Cancelled PNR](docs/screenshots/06-pnr-cancelled.png) |
| ![Admin dashboard](docs/screenshots/07-admin-dashboard.png) | ![Delete blocked](docs/screenshots/10-admin-delete-blocked.png) |
| ![Train form errors](docs/screenshots/09-admin-train-form-error.png) | ![Passenger chart](docs/screenshots/11-admin-passenger-chart.png) |
| ![Mobile results](docs/screenshots/12-mobile-results.png) | ![Mobile booking](docs/screenshots/13-mobile-booking-form.png) |
| ![AI search](docs/screenshots/14-ai-search.png) | ![AI search results](docs/screenshots/15-ai-results.png) |
| ![Passenger login](docs/screenshots/16-user-login.png) | ![Register](docs/screenshots/17-register.png) |
| ![My bookings](docs/screenshots/18-my-bookings.png) | ![Admin login](docs/screenshots/19-admin-login.png) |
| ![Mobile admin portal](docs/screenshots/20-mobile-admin.png) | ![Journey planner](docs/screenshots/21-journey-planner.png) |
| ![Booked journey](docs/screenshots/22-journey-booked.png) | ![Stops editor](docs/screenshots/23-admin-stops-editor.png) |




## Known limitations and future improvements

- **Sessions can't be revoked early:** logout deletes the cookie, but a copied token stays valid until it expires (7 days for passengers, 8 hours for admins). Short-lived access tokens with refresh tokens, or a server-side session store, would fix this.
- **No password reset, email verification or account settings** yet; admins can only be added through the seed script.
- **No waitlist, RAC or payments.** A sold-out class simply cannot be booked.
- **A journey is cancelled as a whole:** dropping one of its trains is not possible, and changing a journey means cancelling it and booking again.
- **Changing a train's stations** is checked against upcoming bookings just before it is saved. A booking made in that instant could still refer to the old route, so change a route when the train is deactivated.
- **Seats are counted, not assigned:** no coach/berth numbers or berth preferences.
- **Changing a class's total seats** affects only dates with no bookings yet. Existing seat counters keep their numbers.
- **Cancellation** refunds all passengers at once; there are no partial cancellations or cancellation charges.
- Single-train booking undoes a failed save with a compensating update rather than a transaction, so that it also works on a standalone MongoDB.
- **Benchmark scope:** the latency figures are from one machine over localhost. A production claim should be re-measured on the deployed servers, from the users' regions, where network round trips dominate.
- AI search understands one journey per request (no return trips or multi-city), and the rate limit is per IP, so users behind one network share it.
