import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import SearchForm from '../components/SearchForm';
import AiSearch from '../components/AiSearch';

// Builds the results URL. Passengers, preferred class and the original sentence are optional
// extras from AI search, carried along so later pages can use them.
const resultsUrl = ({ from, to, date, passengers, classType, q }) => {
  const params = new URLSearchParams({ from, to, date });
  if (passengers) params.set('passengers', passengers);
  if (classType) params.set('class', classType);
  if (q) params.set('q', q);
  return `/search?${params}`;
};

export default function Home() {
  const navigate = useNavigate();
  const [prefill, setPrefill] = useState(null);

  const handlePartial = (result) => {
    // Pre-fill the classic form with whatever the AI understood.
    setPrefill({
      from: result.from || '',
      to: result.to || '',
      ...(result.date && { date: result.date }),
    });
  };

  return (
    <>
      <section className="hero">
        <h1>Book your train journey</h1>
        <p>Search trains between cities, check seat availability and book in seconds.</p>
      </section>
      <AiSearch
        onComplete={(result, q) => navigate(resultsUrl({ ...result, q }))}
        onPartial={handlePartial}
      />
      <p className="divider">or search the classic way</p>
      <SearchForm
        key={JSON.stringify(prefill)}
        initialValues={prefill || undefined}
        onSearch={(values) => navigate(resultsUrl(values))}
      />
    </>
  );
}
