const request = require('supertest');
const app = require('../src/app');

describe('Error handling middleware', () => {
  describe('404 for unknown routes', () => {
    it('returns 404 with success:false and error.message/error.details for any unknown path', async () => {
      const res = await request(app).get('/api/nonexistent');
      expect(res.status).toBe(404);
      expect(res.body).toHaveProperty('success', false);
      expect(res.body).toHaveProperty('error');
      expect(res.body.error).toHaveProperty('message');
      expect(res.body.error).toHaveProperty('details');
    });
  });

  describe('400 for malformed JSON to POST /api/auth/login', () => {
    it('returns 400 with success:false and error.message/error.details when body is invalid JSON', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .set('Content-Type', 'application/json')
        .send('not valid json{{{');
      expect(res.status).toBe(400);
      expect(res.body).toHaveProperty('success', false);
      expect(res.body).toHaveProperty('error');
      expect(res.body.error).toHaveProperty('message');
      expect(res.body.error).toHaveProperty('details');
    });
  });
});
