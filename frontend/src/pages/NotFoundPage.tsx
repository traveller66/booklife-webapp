import { Link } from 'react-router';
import { Icon } from '../components/Icon';
import styles from './NotFoundPage.module.css';

export function NotFoundPage() {
  return (
    <section className={`container mist ${styles.page}`}>
      <span className="eyebrow">Page not found</span>
      <h1>This page has fluttered off.</h1>
      <p>The address may have a typo, or the page hasn’t been planted yet.</p>
      <Link to="/" className="btn btn-primary">
        <Icon name="arrowLeft" size={18} />
        Back to the garden
      </Link>
    </section>
  );
}
