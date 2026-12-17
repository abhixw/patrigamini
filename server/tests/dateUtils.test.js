const {
  toJourneyDate,
  getWeekday,
  isPastDate,
  isBeyondDays,
  todayUtc,
  addDays,
} = require('../src/utils/dateUtils');
const generatePnr = require('../src/utils/generatePnr');

describe('dateUtils', () => {
  it('stores a journey date at midnight UTC', () => {
    expect(toJourneyDate('2026-12-17').toISOString()).toBe('2026-12-17T00:00:00.000Z');
  });

  it('rejects malformed and impossible dates', () => {
    expect(toJourneyDate('17-12-2026')).toBeNull();
    expect(toJourneyDate('2026-02-30')).toBeNull();
    expect(toJourneyDate(undefined)).toBeNull();
  });

  it('returns the weekday in UTC', () => {
    expect(getWeekday(toJourneyDate('2026-12-17'))).toBe('Thu');
    expect(getWeekday(toJourneyDate('2026-12-20'))).toBe('Sun');
  });

  it('treats today as not past, and checks the booking window boundary', () => {
    expect(isPastDate(todayUtc())).toBe(false);
    expect(isPastDate(addDays(todayUtc(), -1))).toBe(true);
    expect(isBeyondDays(addDays(todayUtc(), 120), 120)).toBe(false);
    expect(isBeyondDays(addDays(todayUtc(), 121), 120)).toBe(true);
  });
});

describe('generatePnr', () => {
  it('always returns 10 digits that do not start with 0', () => {
    for (let i = 0; i < 1000; i += 1) {
      expect(generatePnr()).toMatch(/^[1-9]\d{9}$/);
    }
  });
});
