import { useRef } from 'react';
import ErrorMessage from './ErrorMessage';
import JourneyCard from './JourneyCard';
import JourneyFilters from './JourneyFilters';
import Loader from './Loader';
import ResponseTime from './ResponseTime';
import { formatFare } from '../utils/format';
import { changesText, formatDuration } from '../utils/route';

// One tab per way of ranking. `highlight` is the API's name for that list's best journey.
const TABS = [
  {
    sort: 'recommended',
    list: 'BALANCED',
    highlight: 'balanced',
    label: 'Recommended',
    summary: (j) => `${formatFare(j.fare)} · ${formatDuration(j.durationMinutes)}`,
  },
  { sort: 'cheapest', list: 'CHEAPEST', highlight: 'cheapest', label: 'Cheapest', summary: (j) => formatFare(j.fare) },
  {
    sort: 'fastest',
    list: 'FASTEST',
    highlight: 'fastest',
    label: 'Fastest',
    summary: (j) => formatDuration(j.durationMinutes),
  },
  {
    sort: 'fewest-changes',
    list: 'FEWEST_CHANGES',
    highlight: 'fewestChanges',
    label: 'Fewest changes',
    summary: (j) => changesText(j.changes),
  },
];

const badgesFor = (journey, highlights) =>
  TABS.filter((tab) => highlights[tab.highlight]?.id === journey.id).map((tab) => tab.label);

// The journey planner: settings, one tab per ranking, and the journeys of the chosen tab.
// search is the useAsync state of the request; listedTrainIds are the trains already shown in
// the page's own train list, so a direct train isn't repeated here.
export default function JourneyPlanner({ search, options, onChange, listedTrainIds }) {
  const tabRefs = useRef([]);
  const { data: result, error, loading, reload } = search;
  const plan = result?.data;
  const activeIndex = Math.max(TABS.findIndex((tab) => tab.sort === options.sort), 0);
  const active = TABS[activeIndex];

  // Tabs pattern: arrow keys move on from the focused tab, Tab moves on to the list.
  const handleTabKey = (event, index) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = (index + step + TABS.length) % TABS.length;
    onChange({ sort: TABS[next].sort });
    tabRefs.current[next]?.focus();
  };

  let content;
  if (loading) {
    content = <Loader text="Planning journeys..." />;
  } else if (error) {
    content = <ErrorMessage error={error} onRetry={reload} />;
  } else if (plan) {
    const journeys = plan.lists[active.list];
    const shownIds = new Set(journeys.map((j) => j.id));
    const otherDirect = plan.direct.filter(
      (j) => !shownIds.has(j.id) && !listedTrainIds.has(j.segments[0].trainId)
    );
    const hasChanges = journeys.some((j) => j.changes > 0);

    content = (
      <>
        {journeys.length === 0 ? (
          <div className="empty-state">
            <h3>No journeys match these settings</h3>
            <p>Try another date or class, more changes, a longer wait or a higher budget.</p>
          </div>
        ) : (
          <>
            <div className="journey-tabs" role="tablist" aria-label="Rank journeys by">
              {TABS.map((tab, index) => {
                const best = plan.highlights[tab.highlight];
                const selected = index === activeIndex;
                return (
                  <button
                    key={tab.sort}
                    ref={(element) => {
                      tabRefs.current[index] = element;
                    }}
                    type="button"
                    role="tab"
                    id={`tab-${tab.sort}`}
                    aria-selected={selected}
                    aria-controls="journey-list"
                    tabIndex={selected ? 0 : -1}
                    className="journey-tab"
                    onClick={() => onChange({ sort: tab.sort })}
                    onKeyDown={(event) => handleTabKey(event, index)}
                  >
                    <span className="journey-tab-label">{tab.label}</span>
                    {best && <span className="journey-tab-value">{tab.summary(best)}</span>}
                  </button>
                );
              })}
            </div>
            <div id="journey-list" role="tabpanel" aria-labelledby={`tab-${active.sort}`}>
              {hasChanges && (
                <p className="meta">
                  On a journey with changes, each train is booked separately and has its own PNR.
                  Check that every train still has seats before you book the first one.
                </p>
              )}
              {journeys.map((journey) => (
                <JourneyCard
                  key={journey.id}
                  journey={journey}
                  passengers={options.passengers}
                  badges={badgesFor(journey, plan.highlights)}
                />
              ))}
            </div>
          </>
        )}

        {otherDirect.length > 0 && (
          <section className="journey-direct">
            <h3>More direct trains</h3>
            <p className="meta">
              No change of train. You pay only for your part of the route; sold-out trains are
              listed too, and your change, wait and budget settings do not apply here.
            </p>
            {otherDirect.map((journey) => (
              <JourneyCard key={journey.id} journey={journey} passengers={options.passengers} />
            ))}
          </section>
        )}
      </>
    );
  }

  return (
    <section className="journey-planner" aria-labelledby="planner-title">
      <div className="results-meta">
        <h2 id="planner-title">Journey planner</h2>
        {!loading && plan && <ResponseTime totalMs={result.totalMs} serverMs={result.serverMs} />}
      </div>
      <p className="meta">Direct trains and journeys with changes, ranked from the timetable.</p>
      <JourneyFilters options={options} onChange={onChange} />
      {content}
    </section>
  );
}
