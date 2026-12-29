# Patrigamini

**No direct train? Patrigamini finds the best way to get there, and books the whole trip in one step.**

![MongoDB](https://img.shields.io/badge/MongoDB-47A248?logo=mongodb&logoColor=white)
![Express](https://img.shields.io/badge/Express-000000?logo=express&logoColor=white)
![React](https://img.shields.io/badge/React_19-20232A?logo=react&logoColor=61DAFB)
![Node.js](https://img.shields.io/badge/Node.js-5FA04E?logo=nodedotjs&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-FF4438?logo=redis&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white)
![Vercel](https://img.shields.io/badge/Vercel-000000?logo=vercel&logoColor=white)
![Render](https://img.shields.io/badge/Render-46E3B7?logo=render&logoColor=black)
![Tests](https://img.shields.io/badge/tests-332_passing-brightgreen)

Patrigamini is a low-latency train reservation platform built with the MERN stack. It has a route planner based on Dijkstra's algorithm, AI search in plain English, and bookings that never sell the same seat twice.

**Live demo: [patrigamini.vercel.app](https://patrigamini.vercel.app)**. The free backend sleeps when nobody uses it, so the first page can take up to a minute to load.

## The problem

Imagine you live in **Udaipur** and need to reach **Bengaluru**. The direct train runs only two days a week. What do you do on the other five?

You could go to Ahmedabad first, because it is close and has a train to Bengaluru every day. But now the planning is your job:

- Which two trains connect, and is there enough time to change?
- Is it cheaper than the direct train? Is it faster?
- What if you book the first train, and the second one is already full?

Many people in smaller towns and cities know this problem. The route exists, but finding it and booking it safely is hard.

## The solution

Search **Udaipur → Bengaluru**, and Patrigamini does that work for you:

```mermaid
flowchart LR
    U((Udaipur)) -- "direct: Wed and Sat only<br/>37h 40m, ₹3,600" --> B((Bengaluru))
    U -- "every day<br/>5h 30m" --> A((Ahmedabad))
    A -- "every day" --> B
```

| Route | Days | Total time | Fare (3A) |
|---|---|---|---|
| Direct train | Wed, Sat | 37h 40m | ₹3,600 |
| **Change at Ahmedabad** | **Every day** | **32h 30m to 37h** | **₹2,300 to ₹2,500** |

The route with a change runs every day, and it is cheaper and faster too. Both trains are booked in one step. If either one is full, nothing is booked, so nobody is stranded halfway.

<sub>This example uses the app's simulated sample data, not a real railway timetable.</sub>

## What makes it special

### 1. Smart route planner (Dijkstra's algorithm)

Dijkstra's algorithm usually finds the shortest distance on a map. Here, the "distance" is what a passenger really cares about:

| Choice | What it minimises |
|---|---|
| **Cheapest** | Total fare |
| **Fastest** | Total time, including the wait between trains |
| **Fewest changes** | Number of trains |
| **Recommended** | A balance: fare 40%, time 35%, changes 15%, waiting 10% |

- **It follows real travel rules.** It checks running days, overnight trains, time to change, free seats on every part of the trip, and your budget.
- **It is fast.** A\* estimates skip routes that can't win. On a generated network of 2,000 trains, a typical search dropped from **452 ms to 55 ms**, about 8 times faster.
- **It gives alternatives.** Yen's algorithm finds the next-best routes, not just one answer.
- **Its answers are verified.** On 150 random networks, tests compare it with a brute-force check of every possible route, and the results match.

### 2. Low latency

I measured first, then removed what was slow:

| Action | Before | After | How |
|---|---:|---:|---|
| Book a ticket | 31.6 ms | **14.0 ms** | One disk write to wait for instead of three |
| Load the booking page | 0.60 ms | **0.15 ms** | One request instead of two, started before you click |
| Search among 50,000 trains | 32.9 ms | **0.55 ms** | A database index that matches the query |

Redis keeps repeated searches in memory and is refreshed after every booking, so old seat counts are never shown. The results page shows how long each search took.

<sub>Median server times on one laptop with a local database. Over the internet, network time is added. Run `npm run bench` to repeat the test.</sub>

### 3. AI search

Type a sentence instead of filling in a form:

> *"Cheapest way from Udaipur to Bangalore this Wednesday for 2 people in 3AC"*

The AI (an open model on Groq) turns it into stations, date, class, passengers and preferences, and knows that Bangalore means Bengaluru. **The AI only fills in the search.** Every value is checked by the server, and routes, fares and seats always come from the algorithm and the database, so the AI can't invent a train.

### 4. Safe booking

- **The last seat is sold once.** Checking and taking a seat is a single database step. In a test, 10 people tried to book 2 seats at the same moment, and exactly 2 succeeded.
- **All trains or none.** A trip with changes is one MongoDB transaction. In a test, 30 trips competed for 5 seats: 5 were booked, and the other 25 held no seats.
- **No double cancellation.** Cancelling the same trip several times at once returns its seats only once.

### 5. Two complete portals

| Passengers | Admins |
|---|---|
| Register, log in and search | Separate login and dark dashboard; invite new admins with one-time links |
| Book 1 to 6 people, with live seats and fares | Bookings, revenue and top trains |
| PNR status, My bookings and cancellation | Add and edit trains, stop by stop |
| Works on phone, tablet and desktop | Passenger chart for any train and date |

Passwords are hashed with bcrypt, sessions use secure httpOnly cookies, and passengers can only see their own bookings.

**New admins join by invite, as in real companies.** An admin enters an email on the Admins page and sends the one-time link. The link works once, only for that email, and for 48 hours, and it can be revoked. Only a hash of the link's secret is stored, and the secret never appears in any server log.

## Screenshots

| Search in plain English | Route planner: Udaipur to Bengaluru |
|---|---|
| ![Home page with AI search](docs/screenshots/01-home-ai-search.png) | ![Journey planner](docs/screenshots/02-journey-planner.png) |
| **Live seats and fares** | **Book both trains in one step** |
| ![Live seats](docs/screenshots/03-live-seats.png) | ![Book a journey](docs/screenshots/04-book-journey.png) |
| **Journey confirmed, with a PNR for each train** | **My bookings** |
| ![Journey confirmed](docs/screenshots/05-journey-confirmed.png) | ![My bookings](docs/screenshots/06-my-bookings.png) |
| **Admin dashboard** | **Admin: edit a route stop by stop** |
| ![Admin dashboard](docs/screenshots/07-admin-dashboard.png) | ![Stops editor](docs/screenshots/08-admin-stops-editor.png) |
| **Admin: invite a new admin with a one-time link** | |
| ![Admin invites](docs/screenshots/09-admin-invites.png) | |

| Phone: home | Phone: planner | Phone: booked journey |
|---|---|---|
| ![Home on a phone](docs/screenshots/10-phone-home.png) | ![Planner on a phone](docs/screenshots/11-phone-planner.png) | ![Journey on a phone](docs/screenshots/12-phone-journey.png) |

## Technologies

| Layer | Used |
|---|---|
| Frontend | React 19, React Router, Vite, CSS |
| Backend | Node.js, Express, express-validator, JWT, bcrypt |
| Database | MongoDB, Mongoose |
| Speed and AI (optional) | Redis, Groq API |
| Deployment | Vercel (website), Render (API), MongoDB Atlas, Docker, Docker Compose |
| Testing | Jest, Supertest, Postman |

## Architecture

```mermaid
flowchart LR
    React["React client"] -- "/api" --> Routes
    subgraph Express["Express API"]
        Routes --> Auth["Auth + validation"] --> Controllers --> Services
        Services --> Engine["Route engine<br/>(Dijkstra, A*, Yen)"]
        Services --> Models
    end
    Models --> MongoDB[(MongoDB)]
    Services -.-> Redis[(Redis cache)]
    Services -.-> Groq["Groq AI"]
```

Each layer has one job. The route engine is plain JavaScript with no database code, so it can be tested on its own. One error handler gives every error the same format. For the API reference, data models and design decisions, see the [technical notes](docs/TECHNICAL.md).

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

New admins join by invite: on the **Admins** page, enter their email and send them the one-time link (it works once, for that email only, for 48 hours). Optionally, `ADMIN_INVITE_CODE` (see `server/.env.example`) also turns on sign-up at `/admin/register` with a shared code.

Try **Delhi → Mumbai**, or **Udaipur → Bengaluru** (and back) for journeys with changes. Trains numbered 065xx are **simulated** and labelled so in the planner: their timetables and fares are invented.

## Run with Docker

Docker Compose starts the app, MongoDB (as a replica set) and Redis together, so you don't need to install Node.js, MongoDB or Redis. Run this in the project folder:

```bash
echo "JWT_SECRET=$(openssl rand -hex 48)" > .env    # add GROQ_API_KEY=... for AI search
docker compose up --build -d --wait
docker compose exec app node seed.js                # sample data and demo accounts
```

Open **http://localhost:5050** in Chrome or Firefox (Safari doesn't keep the login without HTTPS). Use the demo accounts above. `docker compose down` stops everything and keeps the data.

## Deployment

The live demo runs on two free services, each building its own folder of this repository:

| Part | Service | Folder | Settings |
|---|---|---|---|
| Website | Vercel | `client` | Vite preset, no environment variables |
| API | Render (Node) | `server` | Build `npm ci --omit=dev`, start `npm start`, health check `/api/health` |
| Database | MongoDB Atlas | | Network access must allow Render's addresses |

On Render, set `NODE_ENV=production`, `MONGO_URI`, `JWT_SECRET`, and optionally `GROQ_API_KEY` and `ADMIN_INVITE_CODE`. Vercel needs no secrets: `client/vercel.json` forwards every `/api` request to the API on Render. To the browser, website and API are one site, so the login cookies work in every browser, Safari included. The same file sends every other address to the React app, so refreshing any page works.

Every push to `main` deploys again automatically: Vercel rebuilds the website, and Render rebuilds the API when something in `server/` changed.

## Testing

```bash
cd server
npm test                        # 332 tests, no database needed
npm run concurrency             # 10 bookings at once for 2 seats (API must be running)
npm run concurrency:journeys    # 30 journeys at once for 5 seats (API must be running)
```

`docs/Patrigamini.postman_collection.json` has 64 requests with 86 checks on the API responses.

## AI development experience

**My approach: understand first, then use AI.**

1. **Understand.** Before coding, I worked out what problem to solve, what to build and how the main parts should work, such as the booking flow and the database. I did the same before adding the route planner: first the requirements and the plan, then the code.
2. **Start with Code0.** I used it for the server setup and the error handling, one small task at a time.
3. **Switch when it slowed down.** When I gave Code0 all the remaining features at once, it ran for about 2h45m without changing a file. I stopped it and moved to Claude Code, which built and tested most of the remaining features: booking, login, admin portal, caching, AI search and the journey planner.
4. **Come back to Code0 for a small task.** Later I used it again to write the error handling tests.

### Where I used Code0

| # | Activity | How Code0 helped | What I verified and changed | Outcome |
|---|---|---|---|---|
| 1 | Express and MongoDB setup | Generated `package.json`, `db.js`, `app.js` and `server.js` | Found that dotenv was never loaded, a stray export, and a `process.exit` in `db.js`; fixed them by hand | `/api/health` returns 200 |
| 2 | Central error handling | Wrote the central error handling; its second try was correct, after I rejected a diff that would have crashed the server | Stopped it leaking internal messages on 500 errors, added malformed-JSON handling, checked 404, 400 and 200 with curl | One error format across the API |
| 3 | Building all remaining features in one request | It did not: it ran for about 2h45m without changing a file | Checked the files and git log, then stopped it | Learned to give it small, specific tasks |
| 4 | Tests for error handling | Wrote `errorHandler.test.js`: an unknown URL returns 404 and malformed JSON returns 400 | It had also removed almost every route from `app.js`, while [its summary](docs/screenshots/code0-error-tests.png) reported only its own 2 passing tests. The full test suite showed 115 failures, so the tests were kept and `app.js` was restored | All 318 tests pass |

**What I learned:** AI works best when I already know what I want and how it should work. It is fast, but it can be confidently wrong, so every change needs a review and a test.

## Known limitations

- No payments, waitlist, seat numbers or password reset
- Invite links are copied and sent by hand: the server doesn't send emails
- A booking is cancelled for all its passengers, and a journey for all its trains
- A login token stays valid until it expires, even after logout
- Deactivate a train before changing its stations: a booking made at that same moment could keep the old route
