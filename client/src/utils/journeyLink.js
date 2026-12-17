// The journey booking page's URL holds the whole choice (one `train` value per train), so it
// survives a refresh and the trip through the login page.
const SEPARATOR = '|';

export const bookJourneyUrl = (journey, passengers) => {
  const params = new URLSearchParams({ class: journey.segments[0].classType });
  if (passengers > 1) params.set('passengers', passengers);
  journey.segments.forEach((s) =>
    params.append('train', [s.trainId, s.departureAt.date, s.from.station, s.to.station].join(SEPARATOR))
  );
  return `/book-journey?${params}`;
};

// The trains in the URL, or null if it isn't a journey of 2 to 4 trains.
export const segmentsFromParams = (params) => {
  const segments = params.getAll('train').map((value) => {
    const [trainId, date, from, to] = value.split(SEPARATOR);
    return { trainId, date, from, to };
  });
  const complete = segments.every((s) => s.trainId && s.date && s.from && s.to);
  return complete && segments.length >= 2 && segments.length <= 4 ? segments : null;
};
