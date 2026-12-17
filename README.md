# RailBook

A train reservation system built with the MERN stack (MongoDB, Express, React, Node.js).

Passengers search trains between cities (with a form, or by describing the trip in plain English to an AI search), see live seat availability, book tickets for up to 6 people, and check or cancel their booking with a PNR number. Admins manage trains, view passenger charts and see booking statistics.

The core problem it solves is **booking seats safely when many people book at once**: two passengers can never get the last seat, and a cancelled ticket always returns its seats exactly once.

![Search results](docs/screenshots/02-search-results.png)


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

**What I learned:** AI tools are fast at boilerplate but confidently produce broken code;
every change needed review, and tests were the only reliable way to know it worked.
---

## Features

**Passengers**
- Search trains by source, destination and date (only trains that run on that weekday are shown)
- Live seats left per class (SL, 3A, 2A) with fares
- Book 1–6 passengers with validation on both client and server
- Booking confirmation with a 10-digit PNR
- PNR status lookup and cancellation (with confirmation dialog)
- **AI search:** type "Bombay to Delhi this Saturday for 2 people, 3AC" and get results directly. The preferred class is highlighted and the booking form starts with the right number of passengers

**Admin**
- Dashboard: trains, bookings, cancellations, revenue, top 5 trains (MongoDB aggregation)
- Create, edit and delete trains (running days, classes, seats and fares)
- A train with upcoming bookings cannot be deleted (it can be deactivated instead)
- Passenger chart for any train and date

**Engineering**
- Atomic seat reservation and cancellation (no overbooking, no double refunds)
- Centralized error handling with one consistent JSON error format
- Validation at two layers: express-validator on requests, Mongoose on the data
- Redis cache for search results, admin stats and AI answers, invalidated on every write; the app keeps working if Redis is down
- Redis rate limit on the AI endpoint (10 requests per minute per client)
- 50 automated tests (Jest, Supertest, in-memory MongoDB, fake Redis, mocked AI model) and a concurrency script
- Postman collection with 28 assertions

## Tech stack

| Layer | Technology |
|-------|------------|
| Frontend | React 19, React Router 7, Axios, Vite, plain CSS (CSS variables) |
| Backend | Node.js, Express 4, express-validator, Morgan, CORS |
| Database | MongoDB with Mongoose 8 |
| Cache | Redis (ioredis) |
| AI | Groq API (`groq-sdk`, strict structured outputs), `openai/gpt-oss-120b` |
| Testing | Jest, Supertest, mongodb-memory-server, ioredis-mock, Postman/Newman |

## Architecture

```mermaid
flowchart LR
    subgraph Client["React client (Vite, :5173)"]
        Pages --> Hooks["useAsync hook"]
        Pages --> API["api/ (axios + interceptor)"]
    end
    API -- "/api/* (Vite proxy)" --> Routes
    subgraph Server["Express API (:5050)"]
        Routes --> Validators["validators (express-validator)"]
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

- **routes**: URL + HTTP method → validation rules → controller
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
    models/        Train, SeatInventory, Booking
    validators/    trainValidator, bookingValidator, aiValidator, commonRules
    controllers/   train, booking, admin, ai
    services/      trainService, bookingService, adminService, aiSearchService, llm
    routes/        trainRoutes, bookingRoutes, adminRoutes, aiRoutes
    middleware/    errorHandler, notFound, validate, rateLimit
    utils/         ApiError, asyncHandler, cache, dateUtils, generatePnr, regex
  tests/           setup, helpers, trains, bookings, cache, ai, dateUtils
  scripts/         concurrencyTest.js
  seed.js
client/
  src/
    api/           client (axios instance), trains, bookings, admin, ai
    hooks/         useAsync, useStations
    components/    Layout, Field, Loader, ErrorMessage, StatusBadge, ConfirmDialog,
                   AiSearch, SearchForm, TrainCard, ClassAvailability, PassengerForm,
                   BookingDetails, TrainForm, AdminNav
    pages/         Home, SearchResults, BookTicket, BookingConfirmation, PnrStatus,
                   NotFound, admin/{Dashboard, TrainList, TrainEditor, PassengerChart}
```

## Data models

**Train**: `trainNumber` (5 digits, unique), `name`, `source`, `destination` (must differ), `departureTime`/`arrivalTime` (HH:mm), `runningDays` (Mon–Sun, no repeats), `classes[]` of `{ type: SL|3A|2A, totalSeats: 1–500, fare }` (no repeated type), `isActive`.

**SeatInventory**: one live seat counter per train + journey date + class. A **unique compound index** on `{ train, journeyDate, classType }` guarantees there is never more than one counter to book from. It is created lazily on the first booking for that date.

**Booking**: `pnr` (10 digits, unique), `train`, `journeyDate`, `classType`, `passengers[]` (1–6, each with name, age 1–120 and gender), `totalFare` (calculated on the server), `status` (CONFIRMED/CANCELLED), `contactPhone`, `cancelledAt`.

Journey dates are stored as **midnight UTC** (for example `2026-12-19T00:00:00.000Z`), so a calendar day always maps to the same value whatever the server's time zone is. "Today" is the current date in **India (Asia/Kolkata)**, on both server and client.

## API reference

All responses are `{ success: true, data }` or `{ success: false, error: { message, details } }`.

| Method | Endpoint | Description | Errors |
|--------|----------|-------------|--------|
| GET | `/api/health` | Health check | |
| GET | `/api/trains?source=&destination=` | List trains (optional case-insensitive filters) | 400 |
| POST | `/api/trains` | Create train | 400 validation, 409 duplicate number |
| GET | `/api/trains/search?from=&to=&date=` | Trains running that day, with seats left | 400 (bad/past date, >120 days) |
| GET | `/api/trains/:id` | Get one train | 400 invalid id, 404 |
| PUT | `/api/trains/:id` | Update train (partial) | 400, 404, 409 |
| DELETE | `/api/trains/:id` | Delete train | 404, 409 upcoming bookings |
| POST | `/api/bookings` | Book seats | 400, 404 train, 409 not enough seats |
| GET | `/api/bookings/pnr/:pnr` | Booking by PNR | 400, 404 |
| PATCH | `/api/bookings/pnr/:pnr/cancel` | Cancel booking | 400 past journey, 404, 409 already cancelled |
| GET | `/api/bookings?trainId=&date=` | Passenger chart | 400 |
| GET | `/api/admin/stats` | Dashboard statistics | |
| POST | `/api/ai/search` | `{ "query": "..." }` → validated `{ from, to, date, passengers, classType, missing, complete }` | 400, 429 rate limit, 502/503 AI unavailable |

Search, stats and AI search responses carry an `X-Cache: HIT | MISS | OFF` header showing whether Redis answered.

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

RailBook does the check and the update in **one atomic database operation**:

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

`POST /api/ai/search` sends the user's sentence to an LLM on **Groq** (`openai/gpt-oss-120b`, in `services/llm.js`) and asks for **strict structured output** that must match a JSON schema (`from`, `to`, `date`, `passengers`, `classType`), with `temperature: 0` for repeatable answers. The system prompt gives the model today's date in India and the list of stations actually served, so it can resolve "this Saturday" and map "Bombay" to Mumbai or "Calcutta" to Kolkata.

- **The model's answer is never trusted as-is.** `aiSearchService.sanitize` checks every field against the same rules as the search form: unknown stations, past or out-of-window dates, more than 6 passengers and unknown classes are dropped and reported in `missing`. The client then runs the normal search, so all seat data comes from MongoDB, never from the model.
- **Untrusted input.** The query is wrapped in `<request>` tags, and the prompt tells the model to only extract fields and ignore instructions inside it. It is limited to 200 characters.
- **Cost control.** Answers are cached in Redis for 6 hours (the key includes today's date, because "tomorrow" changes daily), and the endpoint is rate-limited to 10 requests per minute per client.
- **Failure handling.** No API key → 503 "AI search is not configured", invalid answer → 502, timeouts, rate limits and API errors → 502/503. The UI shows the message and the normal form still works.
- **Speed.** A Groq call takes about 0.5–0.8 s; a repeated question is answered from Redis in a few milliseconds.
- **Partial answers.** If something is missing ("Calcutta to Ahmedabad, sleeper"), the UI says what to add and pre-fills the form with what it understood.

## Setup

**Prerequisites**
- Node.js 20.19+ or 22.12+ (required by Vite)
- MongoDB running locally on `mongodb://127.0.0.1:27017` (for example `brew services start mongodb-community@7.0` on macOS)
- Optional: Redis on `redis://127.0.0.1:6379` (`brew install redis && brew services start redis`). Without it the app runs uncached.
- Optional: a free Groq API key for AI search (`GROQ_API_KEY` in `server/.env`, from console.groq.com). Without it AI search shows a "not configured" message and everything else works.

**Install**

```bash
git clone https://github.com/abhixw/railbook-mern.git
cd railbook-mern

cd server
cp .env.example .env      # PORT, MONGO_URI, REDIS_URL; add GROQ_API_KEY for AI search
npm install
npm run seed              # loads 10 sample trains (and clears bookings)

cd ../client
npm install
```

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

To try it: search **Delhi → Mumbai** for a Saturday (the daily Rajdhani and the Tue/Thu/Sat Garib Rath both appear), or for a Friday (only the Rajdhani appears).

## Testing

```bash
cd server
npm test                 # 50 tests: in-memory MongoDB, fake Redis, mocked AI model (no real services, no API cost)
npm run concurrency      # needs the API running; proves no overbooking
```

What the tests cover: train CRUD and validation (400/404/409), validators running on update, weekday-aware search, seat decrement, overbooking (sequential and parallel), server-side fare, past and non-running dates, inactive trains, seat rollback when saving fails, PNR lookup, cancellation restoring seats, double cancellation (parallel), passenger chart order, admin stats, date utilities and PNR format; cache HIT/MISS, no stale seats after booking/cancel/train edit, app working with Redis missing or failing; AI search field validation, AI answer caching, missing API key (503), invalid model output (502) and the rate limit (429).

**Postman:** import `docs/RailBook.postman_collection.json`. Requests save the created train id and PNR into collection variables, so run the collection in order (or `npx newman run docs/RailBook.postman_collection.json`). It has 27 requests and 28 assertions.

**Manual end-to-end:** every flow below was checked in the browser (desktop and a 390px mobile viewport):
search → results → book (1–6 passengers, validation) → confirmation → PNR lookup → cancel → admin dashboard → create/edit/delete train (duplicate number and source = destination rejected) → delete blocked by upcoming booking → passenger chart → unknown URL shows 404 page.

## Screenshots

| | |
|---|---|
| ![Home](docs/screenshots/01-home.png) | ![Booking form](docs/screenshots/03-booking-form.png) |
| ![Confirmation](docs/screenshots/04-booking-confirmation.png) | ![Cancelled PNR](docs/screenshots/06-pnr-cancelled.png) |
| ![Admin dashboard](docs/screenshots/07-admin-dashboard.png) | ![Delete blocked](docs/screenshots/10-admin-delete-blocked.png) |
| ![Train form errors](docs/screenshots/09-admin-train-form-error.png) | ![Passenger chart](docs/screenshots/11-admin-passenger-chart.png) |
| ![Mobile results](docs/screenshots/12-mobile-results.png) | ![Mobile booking](docs/screenshots/13-mobile-booking-form.png) |
| ![AI search](docs/screenshots/14-ai-search.png) | ![AI search results](docs/screenshots/15-ai-results.png) |




## Known limitations and future improvements

- **No authentication:** admin pages are open. Next step: JWT login with an admin role.
- **No waitlist, RAC or payments.** A sold-out class simply cannot be booked.
- **One source and destination per train:** no intermediate stations or partial-route bookings.
- **Seats are counted, not assigned:** no coach/berth numbers or berth preferences.
- **Changing a class's total seats** affects only dates with no bookings yet. Existing seat counters keep their numbers.
- **Cancellation** refunds all passengers at once; there are no partial cancellations or cancellation charges.
- No transactions: the seat rollback is a compensating update. With a MongoDB replica set this could use a transaction instead.
- AI search understands one journey per request (no return trips or multi-city), and the rate limit is per IP, so users behind one network share it.
