const request = require('supertest');
const app = require('../src/app');
const llm = require('../src/services/llm');
const { createTestTrain, nextRunningDate } = require('./helpers');

// The real Groq API is never called in tests: llm.extractSearch is replaced with a mock
// that returns what the model would return for the query.
const aiSearch = (query) => request(app).post('/api/ai/search').send({ query });

describe('AI search', () => {
  let date;

  beforeEach(async () => {
    const train = await createTestTrain(); // Delhi -> Mumbai
    date = nextRunningDate(train);
  });

  it('turns a sentence into validated search fields', async () => {
    const spy = jest.spyOn(llm, 'extractSearch').mockResolvedValue({
      from: 'Delhi',
      to: 'Mumbai',
      date,
      passengers: 2,
      classType: '3A',
      objective: 'CHEAPEST',
      maxBudget: 1500,
      maxChanges: 1,
      maxWaitHours: 4,
    });

    const res = await aiSearch('Delhi to Bombay on that day, me and my wife, 3AC, cheapest, under 1500 each, one change, 4h wait max');

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      from: 'Delhi',
      to: 'Mumbai',
      date,
      passengers: 2,
      classType: '3A',
      objective: 'CHEAPEST',
      maxBudget: 1500,
      maxChanges: 1,
      maxWaitHours: 4,
      missing: [],
      complete: true,
    });
    // The model receives the query, today's date and the list of real stations.
    expect(spy).toHaveBeenCalledWith(
      expect.objectContaining({ stations: ['Delhi', 'Mumbai'], todayIso: expect.any(String) })
    );
  });

  it('gives the model a calendar, so it never has to work out a weekday itself', async () => {
    const spy = jest.spyOn(llm, 'extractSearch').mockResolvedValue({ from: 'Delhi', to: 'Mumbai', date });
    await aiSearch('delhi to mumbai this wednesday');

    const { calendar, todayIso, weekday } = spy.mock.calls[0][0];
    expect(calendar).toHaveLength(14);
    expect(calendar[0]).toBe(`${weekday} ${todayIso}`);
    calendar.forEach((day) => {
      const [name, iso] = day.split(' ');
      expect(new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' })).toBe(name);
    });
  });

  it('caches answers so the same question does not call the model twice', async () => {
    const spy = jest.spyOn(llm, 'extractSearch').mockResolvedValue({
      from: 'Delhi', to: 'Mumbai', date, passengers: 0, classType: 'ANY',
    });

    const first = await aiSearch('delhi to mumbai');
    const second = await aiSearch('  Delhi   to MUMBAI ');

    expect(first.headers['x-cache']).toBe('MISS');
    expect(second.headers['x-cache']).toBe('HIT');
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('does not trust the model: unknown stations, past dates and bad numbers are dropped', async () => {
    jest.spyOn(llm, 'extractSearch').mockResolvedValue({
      from: 'delhi', // wrong case is fixed to the real station name
      to: 'Chennai', // not a station we serve
      date: '2020-01-01', // in the past
      passengers: 9, // more than 6
      classType: 'ANY',
      objective: 'ANY',
      maxBudget: 0, // not stated
      maxChanges: 7, // more than 3
      maxWaitHours: 48, // more than a day
    });

    const res = await aiSearch('delhi to chennai on 1 jan 2020 for 9 people');

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      from: 'Delhi',
      to: null,
      date: null,
      passengers: null,
      classType: null,
      objective: null,
      maxBudget: null,
      maxChanges: null,
      maxWaitHours: null,
      missing: ['to', 'date'],
      complete: false,
    });
  });

  it('returns 400 for an empty or very short query', async () => {
    const res = await aiSearch('a');
    expect(res.status).toBe(400);
  });

  it('returns 503 with a clear message when no API key is configured', async () => {
    // Not mocked: GROQ_API_KEY is not set in tests, so the real module refuses before any network call.
    const saved = process.env.GROQ_API_KEY;
    delete process.env.GROQ_API_KEY;

    const res = await aiSearch('Delhi to Mumbai tomorrow');
    if (saved) process.env.GROQ_API_KEY = saved;

    expect(res.status).toBe(503);
    expect(res.body.error.message).toMatch(/not configured/);
  });

  it('returns 502 when the model answer is not valid JSON', async () => {
    jest.spyOn(llm, 'extractSearch').mockRejectedValue(new SyntaxError('Unexpected token'));

    const res = await aiSearch('Delhi to Mumbai tomorrow');

    expect(res.status).toBe(502);
    expect(res.body.error.message).not.toMatch(/Unexpected token/); // no internals leaked
  });

  it('rate-limits each client to 10 AI searches per minute', async () => {
    jest.spyOn(llm, 'extractSearch').mockResolvedValue({
      from: 'Delhi', to: 'Mumbai', date, passengers: 1, classType: 'ANY',
    });

    const statuses = [];
    for (let i = 0; i < 11; i += 1) {
      statuses.push((await aiSearch(`delhi to mumbai ${i}`)).status);
    }

    expect(statuses.slice(0, 10).every((s) => s === 200)).toBe(true);
    expect(statuses[10]).toBe(429);
  });
});
