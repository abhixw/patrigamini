import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import SearchForm from '../components/SearchForm';
import AiSearch from '../components/AiSearch';
import { addDaysIso, todayIso } from '../utils/date';

const SORT_FOR_OBJECTIVE = { CHEAPEST: 'cheapest', FASTEST: 'fastest', FEWEST_CHANGES: 'fewest-changes' };

// Builds the results URL. Everything after the date is an optional extra from AI search: the
// passengers, class and journey planner settings it understood, and the original sentence.
const resultsUrl = ({ from, to, date, passengers, classType, objective, maxBudget, maxChanges, maxWaitHours, q }) => {
  const params = new URLSearchParams({ from, to, date });
  if (passengers) params.set('passengers', passengers);
  if (classType) params.set('class', classType);
  if (objective) params.set('sort', SORT_FOR_OBJECTIVE[objective]);
  if (maxBudget) params.set('budget', maxBudget);
  if (Number.isInteger(maxChanges)) params.set('changes', maxChanges); // 0 = direct only
  if (maxWaitHours) params.set('wait', maxWaitHours);
  if (q) params.set('q', q);
  return `/search?${params}`;
};

const POPULAR_ROUTES = [
  ['Delhi', 'Mumbai'],
  ['Mumbai', 'Delhi'],
  ['Delhi', 'Kolkata'],
  ['Jaipur', 'Delhi'],
  ['Delhi', 'Ahmedabad'],
  ['Kolkata', 'Ahmedabad'],
];

const FEATURES = [
  {
    title: 'Built for low latency',
    text: 'Searches are answered from an in-memory cache and the booking page loads before you click. Every result shows how fast it came back.',
    icon: 'M13 2L4 14h7l-1 8 9-12h-7l1-8z',
  },
  {
    title: 'Live seat availability',
    text: 'See the seats left in every class before you book, updated with every booking.',
    icon: 'M3 12h4l3 8 4-16 3 8h4',
  },
  {
    title: 'Never overbooked',
    text: 'Seats are reserved in a single atomic step, so two people can never get the same last seat.',
    icon: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z',
  },
  {
    title: 'Search in plain English',
    text: 'Type "Bombay to Delhi this Saturday for 2" and the AI fills in the search for you.',
    icon: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z',
  },
];

export default function Home() {
  const navigate = useNavigate();
  const [prefill, setPrefill] = useState(null);
  const formRef = useRef(null);

  const handlePartial = (result) => {
    // Pre-fill the classic form with whatever the AI understood.
    setPrefill({
      from: result.from || '',
      to: result.to || '',
      ...(result.date && { date: result.date }),
    });
  };

  const pickRoute = (from, to) => {
    setPrefill({ from, to, date: addDaysIso(todayIso(), 1) });
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  return (
    <>
      <section className="hero-panel">
        <div className="hero-copy">
          <span className="eyebrow">Low-latency train booking</span>
          <h1>Book your train journey</h1>
          <p>
            Live seat availability in milliseconds. Search, book and manage your trips on a platform
            built for speed.
          </p>
        </div>
        <AiSearch
          onComplete={(result, q) => navigate(resultsUrl({ ...result, q }))}
          onPartial={handlePartial}
        />
        <p className="divider">
          <span>or search the classic way</span>
        </p>
        <div ref={formRef}>
          <SearchForm
            key={JSON.stringify(prefill)}
            initialValues={prefill || undefined}
            onSearch={(values) => navigate(resultsUrl(values))}
          />
        </div>
      </section>

      <section className="section">
        <h2>Popular routes</h2>
        <div className="route-grid">
          {POPULAR_ROUTES.map(([from, to]) => (
            <button
              key={`${from}-${to}`}
              type="button"
              className="route-chip"
              onClick={() => pickRoute(from, to)}
            >
              <span>{from}</span>
              <span className="route-arrow" aria-hidden="true">
                →
              </span>
              <span>{to}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="section feature-grid">
        {FEATURES.map((f) => (
          <div key={f.title} className="feature">
            <span className="feature-icon" aria-hidden="true">
              <svg
                viewBox="0 0 24 24"
                width="22"
                height="22"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d={f.icon} />
              </svg>
            </span>
            <h3>{f.title}</h3>
            <p>{f.text}</p>
          </div>
        ))}
      </section>
    </>
  );
}
