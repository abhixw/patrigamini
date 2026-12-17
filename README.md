# RailBook

A train reservation system built with the MERN stack (MongoDB, Express, React, Node.js).

Passengers search trains between cities, see live seat availability, book tickets for up to 6 people, and check or cancel their booking with a PNR number. Admins manage trains, view passenger charts and see booking statistics.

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

**Admin**
- Dashboard: trains, bookings, cancellations, revenue, top 5 trains (MongoDB aggregation)
- Create, edit and delete trains (running days, classes, seats and fares)
- A train with upcoming bookings cannot be deleted (it can be deactivated instead)
- Passenger chart for any train and date

**Engineering**
- Atomic seat reservation and cancellation (no overbooking, no double refunds)
- Centralized error handling with one consistent JSON error format
- Validation at two layers: express-validator on requests, Mongoose on the data
- 36 automated tests (Jest, Supertest, in-memory MongoDB) and a concurrency script
- Postman collection with 28 assertions

## Tech stack

| Layer | Technology |
|-------|------------|
| Frontend | React 19, React Router 7, Axios, Vite, plain CSS (CSS variables) |
| Backend | Node.js, Express 4, express-validator, Morgan, CORS |
| Database | MongoDB with Mongoose 8 |
| Testing | Jest, Supertest, mongodb-memory-server, Postman/Newman |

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
        ErrorHandler["central errorHandler"]
    end
    Models --> DB[(MongoDB)]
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
    config/        db.js, constants.js
    models/        Train, SeatInventory, Booking
    validators/    trainValidator, bookingValidator, commonRules
    controllers/   train, booking, admin
    services/      trainService, bookingService, adminService
    routes/        trainRoutes, bookingRoutes, adminRoutes
    middleware/    errorHandler, notFound, validate
    utils/         ApiError, asyncHandler, dateUtils, generatePnr, regex
  tests/           setup, helpers, trains, bookings, dateUtils
  scripts/         concurrencyTest.js
  seed.js
client/
  src/
    api/           client (axios instance), trains, bookings, admin
    hooks/         useAsync, useStations
    components/    Layout, Field, Loader, ErrorMessage, StatusBadge, ConfirmDialog,
                   SearchForm, TrainCard, ClassAvailability, PassengerForm,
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

## Setup

**Prerequisites**
- Node.js 20.19+ or 22.12+ (required by Vite)
- MongoDB running locally on `mongodb://127.0.0.1:27017` (for example `brew services start mongodb-community@7.0` on macOS)

**Install**

```bash
git clone https://github.com/abhixw/railbook-mern.git
cd railbook-mern

cd server
cp .env.example .env      # PORT=5050, MONGO_URI=mongodb://127.0.0.1:27017/railbook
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
npm test                 # 36 tests, uses an in-memory MongoDB (never touches your data)
npm run concurrency      # needs the API running; proves no overbooking
```

What the tests cover: train CRUD and validation (400/404/409), validators running on update, weekday-aware search, seat decrement, overbooking (sequential and parallel), server-side fare, past and non-running dates, inactive trains, seat rollback when saving fails, PNR lookup, cancellation restoring seats, double cancellation (parallel), passenger chart order, admin stats, date utilities and PNR format.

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




## Known limitations and future improvements

- **No authentication:** admin pages are open. Next step: JWT login with an admin role.
- **No waitlist, RAC or payments.** A sold-out class simply cannot be booked.
- **One source and destination per train:** no intermediate stations or partial-route bookings.
- **Seats are counted, not assigned:** no coach/berth numbers or berth preferences.
- **Changing a class's total seats** affects only dates with no bookings yet. Existing seat counters keep their numbers.
- **Cancellation** refunds all passengers at once; there are no partial cancellations or cancellation charges.
- No transactions: the seat rollback is a compensating update. With a MongoDB replica set this could use a transaction instead.
