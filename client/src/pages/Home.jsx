import { useNavigate } from 'react-router-dom';
import SearchForm from '../components/SearchForm';

export default function Home() {
  const navigate = useNavigate();

  const handleSearch = (values) => {
    navigate(`/search?${new URLSearchParams(values)}`);
  };

  return (
    <>
      <section className="hero">
        <h1>Book your train journey</h1>
        <p>Search trains between cities, check seat availability and book in seconds.</p>
      </section>
      <SearchForm onSearch={handleSearch} />
    </>
  );
}
