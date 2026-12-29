const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const { PORTALS } = require('../src/utils/auth');
const {
  TEST_PASSWORD,
  createUser,
  cookieFor,
  adminCookie,
  createTestTrain,
  bookingData,
} = require('./helpers');

const USER_COOKIE = PORTALS.user.cookie;
const ADMIN_COOKIE = PORTALS.admin.cookie;

// The Set-Cookie header line for one cookie name, or undefined.
const setCookie = (res, name) => (res.headers['set-cookie'] || []).find((c) => c.startsWith(`${name}=`));

const register = (body) => request(app).post('/api/auth/register').send(body);
const validRegistration = (overrides = {}) => ({
  name: 'Asha Verma',
  email: 'asha@example.com',
  password: 'Secret123',
  ...overrides,
});

describe('Authentication', () => {
  describe('POST /api/auth/register', () => {
    it('creates a user, signs them in with an httpOnly cookie and never returns the hash', async () => {
      const res = await register(validRegistration({ email: 'Asha@Example.com' }));

      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({ name: 'Asha Verma', email: 'asha@example.com', role: 'user' });
      expect(res.body.data.passwordHash).toBeUndefined();

      const cookie = setCookie(res, USER_COOKIE);
      expect(cookie).toMatch(/HttpOnly/);
      expect(cookie).toMatch(/SameSite=Lax/);

      const stored = await User.findOne({ email: 'asha@example.com' }).select('+passwordHash');
      expect(stored.passwordHash).not.toBe('Secret123'); // stored as a bcrypt hash
    });

    it('ignores a role sent by the client: nobody can register as admin', async () => {
      const res = await register(validRegistration({ role: 'admin' }));
      expect(res.status).toBe(201);
      expect(res.body.data.role).toBe('user');
    });

    it('returns 409 for an email that is already registered (any capitalisation)', async () => {
      await register(validRegistration());
      const res = await register(validRegistration({ email: 'ASHA@example.com' }));
      expect(res.status).toBe(409);
      expect(res.body.error.details[0]).toMatchObject({ path: 'email' });
    });

    it('returns 400 for a bad email or a weak password', async () => {
      const res = await register(validRegistration({ email: 'not-an-email', password: 'short' }));
      expect(res.status).toBe(400);
      const fields = res.body.error.details.map((d) => d.path);
      expect(fields).toEqual(expect.arrayContaining(['email', 'password']));
    });
  });

  describe('POST /api/admin/auth/register', () => {
    const CODE = 'test-admin-invite-code-0123456789';
    const registerAdmin = (body) => request(app).post('/api/admin/auth/register').send(body);
    const validAdmin = (overrides = {}) => validRegistration({ email: 'staff@example.com', inviteCode: CODE, ...overrides });

    beforeEach(() => {
      process.env.ADMIN_INVITE_CODE = CODE;
    });
    afterEach(() => {
      delete process.env.ADMIN_INVITE_CODE;
    });

    it('creates an admin with the right invite code and signs them in to the admin portal only', async () => {
      const res = await registerAdmin(validAdmin());

      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({ email: 'staff@example.com', role: 'admin' });
      expect(res.body.data.passwordHash).toBeUndefined();
      expect(setCookie(res, ADMIN_COOKIE)).toMatch(/HttpOnly/);
      expect(setCookie(res, USER_COOKIE)).toBeUndefined();

      // The new admin can log in to the admin portal and use admin routes.
      const login = await request(app)
        .post('/api/admin/auth/login')
        .send({ email: 'staff@example.com', password: 'Secret123' });
      expect(login.status).toBe(200);
      const cookie = setCookie(login, ADMIN_COOKIE).split(';')[0];
      const stats = await request(app).get('/api/admin/stats').set('Cookie', cookie);
      expect(stats.status).toBe(200);
    });

    it('refuses a wrong or missing invite code and creates nothing', async () => {
      const wrong = await registerAdmin(validAdmin({ inviteCode: 'not-the-code-0123456789' }));
      const missing = await registerAdmin(validAdmin({ inviteCode: undefined }));

      expect(wrong.status).toBe(403);
      expect(wrong.body.error.details[0]).toMatchObject({ path: 'inviteCode' });
      expect(setCookie(wrong, ADMIN_COOKIE)).toBeUndefined();
      expect(missing.status).toBe(400);
      expect(missing.body.error.details.map((d) => d.path)).toContain('inviteCode');
      expect(await User.countDocuments()).toBe(0);
    });

    it('is turned off when the server has no invite code, or one too short to be safe', async () => {
      delete process.env.ADMIN_INVITE_CODE;
      const off = await registerAdmin(validAdmin());
      expect(off.status).toBe(403);
      expect((await request(app).get('/api/admin/auth/register')).body.data).toEqual({ enabled: false });

      process.env.ADMIN_INVITE_CODE = 'short';
      const short = await registerAdmin(validAdmin({ inviteCode: 'short' }));
      expect(short.status).toBe(403);
      expect(await User.countDocuments()).toBe(0);

      process.env.ADMIN_INVITE_CODE = CODE;
      expect((await request(app).get('/api/admin/auth/register')).body.data).toEqual({ enabled: true });
    });

    it('does not reveal registered emails without the code, and never turns a passenger into an admin', async () => {
      const passenger = await createUser({ email: 'staff@example.com' });

      const withoutCode = await registerAdmin(validAdmin({ inviteCode: 'not-the-code-0123456789' }));
      expect(withoutCode.status).toBe(403); // not 409: the email check happens only after the code

      const withCode = await registerAdmin(validAdmin());
      expect(withCode.status).toBe(409);
      expect((await User.findById(passenger._id)).role).toBe('user');
    });

    it('keeps the passenger sign-up for passengers only, even if it is sent an invite code', async () => {
      const res = await register(validRegistration({ role: 'admin', inviteCode: CODE }));
      expect(res.status).toBe(201);
      expect(res.body.data.role).toBe('user');
    });
  });

  describe('login', () => {
    it('logs a user in to the user portal', async () => {
      const user = await createUser();
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: user.email, password: TEST_PASSWORD });

      expect(res.status).toBe(200);
      expect(res.body.data.email).toBe(user.email);
      expect(setCookie(res, USER_COOKIE)).toBeTruthy();
    });

    it('gives the same 401 message for a wrong password and an unknown email', async () => {
      const user = await createUser();
      const wrongPassword = await request(app)
        .post('/api/auth/login')
        .send({ email: user.email, password: 'Wrong1234' });
      const unknownEmail = await request(app)
        .post('/api/auth/login')
        .send({ email: 'nobody@test.com', password: 'Wrong1234' });

      expect(wrongPassword.status).toBe(401);
      expect(unknownEmail.status).toBe(401);
      expect(wrongPassword.body.error.message).toBe(unknownEmail.body.error.message);
      expect(setCookie(wrongPassword, USER_COOKIE)).toBeUndefined();
    });

    it('keeps the portals separate: a user cannot use the admin login, an admin cannot use the user login', async () => {
      const user = await createUser();
      const admin = await createUser({ role: 'admin' });

      const userAtAdmin = await request(app)
        .post('/api/admin/auth/login')
        .send({ email: user.email, password: TEST_PASSWORD });
      const adminAtUser = await request(app)
        .post('/api/auth/login')
        .send({ email: admin.email, password: TEST_PASSWORD });
      const adminAtAdmin = await request(app)
        .post('/api/admin/auth/login')
        .send({ email: admin.email, password: TEST_PASSWORD });

      expect(userAtAdmin.status).toBe(401);
      expect(adminAtUser.status).toBe(401);
      expect(adminAtAdmin.status).toBe(200);
      expect(setCookie(adminAtAdmin, ADMIN_COOKIE)).toBeTruthy();
      expect(setCookie(adminAtAdmin, USER_COOKIE)).toBeUndefined();
    });

    it('rate-limits repeated login attempts', async () => {
      const attempts = [];
      for (let i = 0; i < 11; i += 1) {
        attempts.push(
          await request(app).post('/api/auth/login').send({ email: 'x@test.com', password: 'Wrong1234' })
        );
      }
      expect(attempts[9].status).toBe(401);
      expect(attempts[10].status).toBe(429);
    });
  });

  describe('session checks', () => {
    it('GET /me returns the signed-in account, or null when signed out', async () => {
      const user = await createUser();

      const signedIn = await request(app).get('/api/auth/me').set('Cookie', cookieFor(user, 'user'));
      const signedOut = await request(app).get('/api/auth/me');

      expect(signedIn.body.data.email).toBe(user.email);
      expect(signedOut.status).toBe(200);
      expect(signedOut.body.data).toBeNull();
    });

    it('logout clears the cookie', async () => {
      const res = await request(app).post('/api/auth/logout');
      expect(res.status).toBe(200);
      expect(setCookie(res, USER_COOKIE)).toMatch(/Expires=Thu, 01 Jan 1970/);
    });

    it('rejects a tampered token and a token for a deleted account', async () => {
      const user = await createUser();
      const valid = cookieFor(user, 'user');
      const tampered = `${valid.slice(0, -2)}xx`;

      const tamperedRes = await request(app).get('/api/bookings/mine').set('Cookie', tampered);
      await User.deleteOne({ _id: user._id });
      const deletedRes = await request(app).get('/api/bookings/mine').set('Cookie', valid);

      expect(tamperedRes.status).toBe(401);
      expect(deletedRes.status).toBe(401);
    });
  });

  describe('route protection', () => {
    it('returns 401 when signed out', async () => {
      const train = await createTestTrain();
      const responses = await Promise.all([
        request(app).post('/api/bookings').send(bookingData(train)),
        request(app).get('/api/bookings/mine'),
        request(app).get('/api/admin/stats'),
        request(app).delete(`/api/trains/${train._id}`),
      ]);
      responses.forEach((res) => expect(res.status).toBe(401));
    });

    it('returns 403 when a user tries an admin route', async () => {
      const user = cookieFor(await createUser(), 'user');
      const train = await createTestTrain();

      const stats = await request(app).get('/api/admin/stats').set('Cookie', user);
      const edit = await request(app).put(`/api/trains/${train._id}`).set('Cookie', user).send({ name: 'X' });

      expect(stats.status).toBe(403);
      expect(edit.status).toBe(403);
    });

    it('rejects a user token placed in the admin cookie', async () => {
      const user = await createUser();
      const forged = cookieFor(user, 'user').replace(`${USER_COOKIE}=`, `${ADMIN_COOKIE}=`);

      const res = await request(app).get('/api/admin/stats').set('Cookie', forged);

      expect(res.status).toBe(403);
    });

    it('keeps search public', async () => {
      const res = await request(app).get('/api/trains');
      expect(res.status).toBe(200);
    });
  });

  describe('booking ownership', () => {
    it('lets users see and cancel only their own bookings; admins can see any', async () => {
      const train = await createTestTrain();
      const owner = cookieFor(await createUser(), 'user');
      const stranger = cookieFor(await createUser(), 'user');
      const admin = await adminCookie();

      const { body } = await request(app).post('/api/bookings').set('Cookie', owner).send(bookingData(train));
      const { pnr } = body.data;

      const strangerView = await request(app).get(`/api/bookings/pnr/${pnr}`).set('Cookie', stranger);
      const strangerCancel = await request(app).patch(`/api/bookings/pnr/${pnr}/cancel`).set('Cookie', stranger);
      const adminView = await request(app).get(`/api/bookings/pnr/${pnr}`).set('Cookie', admin);
      const ownerView = await request(app).get(`/api/bookings/pnr/${pnr}`).set('Cookie', owner);

      expect(strangerView.status).toBe(404); // 404, not 403: doesn't reveal that the PNR exists
      expect(strangerCancel.status).toBe(404);
      expect(adminView.status).toBe(200);
      expect(ownerView.status).toBe(200);
      expect(ownerView.body.data.status).toBe('CONFIRMED'); // the stranger's cancel did nothing
    });

    it('GET /mine lists only the signed-in user\'s bookings, newest first', async () => {
      const train = await createTestTrain();
      const me = cookieFor(await createUser(), 'user');
      const other = cookieFor(await createUser(), 'user');

      const first = await request(app).post('/api/bookings').set('Cookie', me).send(bookingData(train));
      const second = await request(app).post('/api/bookings').set('Cookie', me).send(bookingData(train));
      await request(app).post('/api/bookings').set('Cookie', other).send(bookingData(train));

      const res = await request(app).get('/api/bookings/mine').set('Cookie', me);

      expect(res.status).toBe(200);
      expect(res.body.data.map((b) => b.pnr)).toEqual([second.body.data.pnr, first.body.data.pnr]);
    });

    it('takes the booking owner from the session, not from the request body', async () => {
      const train = await createTestTrain();
      const me = await createUser();
      const victim = await createUser();

      const res = await request(app)
        .post('/api/bookings')
        .set('Cookie', cookieFor(me, 'user'))
        .send({ ...bookingData(train), user: victim._id.toString(), userId: victim._id.toString() });

      expect(res.status).toBe(201);
      const victimBookings = await request(app).get('/api/bookings/mine').set('Cookie', cookieFor(victim, 'user'));
      expect(victimBookings.body.data).toHaveLength(0);
    });
  });
});
