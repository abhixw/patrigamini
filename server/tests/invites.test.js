const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const AdminInvite = require('../src/models/AdminInvite');
const { PORTALS } = require('../src/utils/auth');
const { hashToken } = require('../src/services/inviteService');
const { createUser, cookieFor, userCookie } = require('./helpers');

const ADMIN_COOKIE = PORTALS.admin.cookie;
const setCookie = (res, name) => (res.headers['set-cookie'] || []).find((c) => c.startsWith(`${name}=`));

const signedInAdmin = async () => {
  const admin = await createUser({ role: 'admin', name: 'Head Admin' });
  return { admin, cookie: cookieFor(admin, 'admin') };
};
const invite = (cookie, email = 'new.staff@example.com') =>
  request(app).post('/api/admin/invites').set('Cookie', cookie).send({ email });
const check = (token) => request(app).post('/api/admin/auth/invite/check').send({ token });
const accept = (token, overrides = {}) =>
  request(app)
    .post('/api/admin/auth/invite/accept')
    .send({ token, name: 'New Staff', password: 'Secret123', ...overrides });

describe('Admin invites', () => {
  it('an admin invites an email; the link creates that admin once and signs them in', async () => {
    const { cookie } = await signedInAdmin();
    const created = await invite(cookie, 'New.Staff@Example.com');

    expect(created.status).toBe(201);
    const { token, invite: inv } = created.body.data;
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(inv).toMatchObject({ email: 'new.staff@example.com', status: 'PENDING', invitedBy: { name: 'Head Admin' } });
    expect(inv.tokenHash).toBeUndefined();
    const hours = (new Date(inv.expiresAt) - new Date(inv.createdAt)) / 36e5;
    expect(hours).toBeCloseTo(48, 1);

    // Only the hash is stored.
    const stored = await AdminInvite.findById(inv._id).select('+tokenHash');
    expect(stored.tokenHash).toBe(hashToken(token));
    expect(stored.tokenHash).not.toContain(token);

    expect((await check(token)).body.data).toMatchObject({ email: 'new.staff@example.com' });

    // The email comes from the invite: one sent in the body is ignored.
    const res = await accept(token, { email: 'attacker@example.com' });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ email: 'new.staff@example.com', role: 'admin' });
    expect(setCookie(res, ADMIN_COOKIE)).toMatch(/HttpOnly/);
    expect(await User.exists({ email: 'attacker@example.com' })).toBeNull();

    const login = await request(app)
      .post('/api/admin/auth/login')
      .send({ email: 'new.staff@example.com', password: 'Secret123' });
    expect(login.status).toBe(200);

    // Used: the same link no longer works, and the list shows who used it.
    expect((await accept(token)).status).toBe(404);
    expect((await check(token)).status).toBe(404);
    const list = await request(app).get('/api/admin/invites').set('Cookie', cookie);
    expect(list.body.data[0]).toMatchObject({ status: 'USED', usedBy: { name: 'New Staff' } });
  });

  it('only a signed-in admin can create, list or revoke invites', async () => {
    const passenger = await userCookie();
    expect((await request(app).post('/api/admin/invites').send({ email: 'a@example.com' })).status).toBe(401);
    expect((await invite(passenger)).status).toBe(403);
    expect((await request(app).get('/api/admin/invites').set('Cookie', passenger)).status).toBe(403);
    expect(await AdminInvite.countDocuments()).toBe(0);
  });

  it('refuses an email that already has an account, so a passenger is never made an admin', async () => {
    const { cookie } = await signedInAdmin();
    await createUser({ email: 'passenger@example.com' });
    const res = await invite(cookie, 'passenger@example.com');
    expect(res.status).toBe(409);
    expect(res.body.error.details[0]).toMatchObject({ path: 'email' });
  });

  it('rejects expired, revoked and made-up links with the same message', async () => {
    const { cookie } = await signedInAdmin();
    const expired = (await invite(cookie, 'late@example.com')).body.data;
    await AdminInvite.updateOne({ _id: expired.invite._id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    const revoked = (await invite(cookie, 'gone@example.com')).body.data;
    const rev = await request(app).patch(`/api/admin/invites/${revoked.invite._id}/revoke`).set('Cookie', cookie);
    expect(rev.status).toBe(200);
    expect(rev.body.data.status).toBe('REVOKED');

    const results = await Promise.all([
      accept(expired.token),
      accept(revoked.token),
      accept('x'.repeat(43)),
    ]);
    results.forEach((r) => expect(r.status).toBe(404));
    expect(new Set(results.map((r) => r.body.error.message)).size).toBe(1);
    expect(await User.countDocuments({ role: 'admin' })).toBe(1); // only the inviting admin

    // A revoked or expired invite can't be revoked again.
    expect((await request(app).patch(`/api/admin/invites/${expired.invite._id}/revoke`).set('Cookie', cookie)).status).toBe(409);
  });

  it('a new invite for the same email replaces the pending one', async () => {
    const { cookie } = await signedInAdmin();
    const first = (await invite(cookie)).body.data;
    const second = (await invite(cookie)).body.data;
    expect((await check(first.token)).status).toBe(404);
    expect((await check(second.token)).status).toBe(200);
  });

  it('the same link submitted twice at once creates only one admin', async () => {
    const { cookie } = await signedInAdmin();
    const { token } = (await invite(cookie)).body.data;
    const results = await Promise.all([accept(token), accept(token), accept(token)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 404, 404]);
    expect(await User.countDocuments({ email: 'new.staff@example.com' })).toBe(1);
  });

  it('a weak password keeps the invite usable', async () => {
    const { cookie } = await signedInAdmin();
    const { token } = (await invite(cookie)).body.data;
    const weak = await accept(token, { password: 'short' });
    expect(weak.status).toBe(400);
    expect((await accept(token)).status).toBe(201);
  });

  it('if the email registered as a passenger after the invite, the invite fails and stays unused', async () => {
    const { cookie } = await signedInAdmin();
    const { token, invite: inv } = (await invite(cookie)).body.data;
    await createUser({ email: 'new.staff@example.com' });
    const res = await accept(token);
    expect(res.status).toBe(409);
    expect((await AdminInvite.findById(inv._id)).usedAt).toBeNull();
    expect((await User.findOne({ email: 'new.staff@example.com' })).role).toBe('user');
  });
});
