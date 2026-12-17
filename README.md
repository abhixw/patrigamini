# Patrigamini

A train reservation platform built with the MERN stack. It finds a way to travel even when there is no direct train, and books the whole journey in one step. Admins manage trains and bookings in a separate portal.

## Problem statement

**1. There is often no direct train.** Many towns, and even cities, have a direct train to a big city only on a few days a week, or none at all. On other days people have to travel through a better-connected city nearby, and work out by themselves which trains connect, how long the wait is and what it all costs. Patrigamini finds these connecting journeys, compares them, and books all the trains in one step.

For example, in the sample data the direct train from Udaipur to Bengaluru runs only on Wednesday and Saturday, but Ahmedabad is close and has a train to Bengaluru every day:

| Route from Udaipur | Days | Time | Fare (3A) |
|---|---|---|---|
| Direct | Wed, Sat | 37h 40m | ₹3,600 |
| Change at Ahmedabad | Every day | 32h 30m to 37h | ₹2,300 to ₹2,500 |

**2. Many people book the same seats at once.** Two passengers can never get the same last seat, a journey of several trains is booked completely or not at all, and a cancelled ticket returns its seats exactly once.

![Search results](docs/screenshots/02-search-results.png)

## Features

**Passengers**
- Search trains by station and date, with live seats and fares (SL, 3A, 2A)
- Journey planner: direct trains, or routes through other cities with up to 3 changes, ranked by price, time or number of changes
- Book 1–6 passengers, on one train or a whole connecting journey
- PNR status, My bookings and cancellation
- AI search in plain English ("Bombay to Delhi this Saturday for 2 people, 3AC")

**Admins** (`/admin`)
- Dashboard with bookings, cancellations and revenue
- Create, edit and delete trains, including every stop on the route
- Passenger chart for any train and date

## Technologies

| Layer | Used |
|---|---|
| Frontend | React 19, React Router, Vite, CSS |
| Backend | Node.js, Express, express-validator, JWT, bcrypt |
| Database | MongoDB, Mongoose |
| Optional | Redis (cache), Groq API (AI search) |
| Testing | Jest, Supertest, Postman |

## Architecture

```mermaid
flowchart LR
    React["React client"] -- "/api" --> Routes
    subgraph Express["Express API"]
        Routes --> Auth["Auth + validation"] --> Controllers --> Services --> Models
    end
    Models --> MongoDB[(MongoDB)]
    Services -.-> Redis[(Redis)]
    Services -.-> Groq["Groq API"]
```

Business rules live in `services`, and one error handler gives every error the same JSON format. The API reference, data models and design decisions are in the [technical notes](docs/TECHNICAL.md).

## Setup

You need Node.js 20.19+ (or 22.12+) and MongoDB (local or Atlas). Redis and a Groq API key are optional.

```bash
git clone https://github.com/abhixw/patrigamini.git
cd patrigamini/server
cp .env.example .env      # set MONGO_URI and JWT_SECRET (openssl rand -hex 48)
npm install
npm run seed              # sample data and demo accounts; replaces existing data

cd ../client
npm install
```

Booking several trains in one step uses MongoDB transactions, so it needs Atlas or a [local replica set](docs/TECHNICAL.md#booking-several-trains-all-or-nothing). Everything else works on any MongoDB.

## Run

```bash
cd server && npm run dev      # terminal 1: API on http://localhost:5050
cd client && npm run dev      # terminal 2: app on http://localhost:5173
```

| Portal | URL | Email | Password |
|---|---|---|---|
| Passenger | http://localhost:5173/login | `demo@patrigamini.com` | `Demo@1234` |
| Admin | http://localhost:5173/admin/login | `admin@patrigamini.com` | `Admin@1234` |

Try **Delhi → Mumbai**, or **Udaipur → Bengaluru** (and back) for journeys with changes. Trains numbered 065xx are **simulated** and labelled so in the planner: their timetables and fares are invented.

## Testing

```bash
cd server
npm test                        # 318 tests, no database needed
npm run concurrency             # 10 bookings at once for 2 seats (API must be running)
npm run concurrency:journeys    # 30 journeys at once for 5 seats (API must be running)
```

`docs/Patrigamini.postman_collection.json` has 64 requests with 86 checks on the API responses.

## Screenshots

| | |
|---|---|
| ![Journey planner](docs/screenshots/21-journey-planner.png) | ![Booked journey](docs/screenshots/22-journey-booked.png) |
| ![Booking form](docs/screenshots/03-booking-form.png) | ![My bookings](docs/screenshots/18-my-bookings.png) |
| ![Admin dashboard](docs/screenshots/07-admin-dashboard.png) | ![Stops editor](docs/screenshots/23-admin-stops-editor.png) |

## AI development experience

I used **Code0** for the server setup, the error handling and its tests, and tried it on one large task:

| # | Activity | How Code0 helped | What I verified and changed | Outcome |
|---|---|---|---|---|
| 1 | Express and MongoDB setup | Generated `package.json`, `db.js`, `app.js` and `server.js` | Found that dotenv was never loaded, a stray export, and a `process.exit` in `db.js`; fixed them by hand | `/api/health` returns 200 |
| 2 | Central error handling | Wrote the central error handling; its second try was correct, after I rejected a diff that would have crashed the server | Stopped it leaking internal messages on 500 errors, added malformed-JSON handling, checked 404, 400 and 200 with curl | One error format across the API |
| 3 | Building all remaining features in one request | It did not: it ran for about 2h45m without changing a file | Checked the files and git log, then stopped it | Learned to give it small, specific tasks |
| 4 | Tests for error handling | Wrote `errorHandler.test.js`: an unknown URL returns 404 and malformed JSON returns 400 | It had also removed almost every route from `app.js`, while [its summary](docs/screenshots/24-code0-error-tests.png) reported only its own 2 passing tests. The full test suite showed 115 failures, so the tests were kept and `app.js` was restored | All 318 tests pass |

**Other AI tool:** I used Claude Code to build and test the remaining features: booking, login, admin portal, caching, AI search and the journey planner.

**What I learned:** AI tools are fast at boilerplate but can be confidently wrong, so every change needs a review and a test.

## Known limitations

- No payments, waitlist, seat numbers or password reset
- A booking is cancelled for all its passengers, and a journey for all its trains
- A login token stays valid until it expires, even after logout
- Deactivate a train before changing its stations: a booking made at that same moment could keep the old route
