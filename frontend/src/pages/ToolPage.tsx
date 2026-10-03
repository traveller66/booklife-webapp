import { Link, useParams } from 'react-router';
import { Icon } from '../components/Icon';
import { findTool, site, stageNames } from '../content/site';
import { NotFoundPage } from './NotFoundPage';
import styles from './ToolPage.module.css';

/**
 * One page for every tool. Phase 1 shows what the tool will do; phase 2
 * replaces this with the tool itself, one at a time, keeping the route.
 */
export function ToolPage() {
  const { slug = '' } = useParams();
  const tool = findTool(slug);
  if (!tool) return <NotFoundPage />;

  return (
    <article className={`container ${styles.page}`}>
      <Link to="/#tools" className={styles.back}>
        <Icon name="arrowLeft" size={18} />
        The workshop
      </Link>

      <header className={`mist ${styles.head}`}>
        <span className={styles.icon}>
          <Icon name={tool.icon} size={34} />
        </span>
        <div>
          <span className="eyebrow">{stageNames[tool.stage]}</span>
          <h1>{tool.name}</h1>
          <p className={styles.tagline}>{tool.tagline}</p>
        </div>
      </header>

      <div className={`card ${styles.body}`}>
        <span className="pill pill--honey">
          <Icon name="sparkle" size={14} />
          {tool.status === 'live' ? 'Ready to use' : 'Coming in phase 2'}
        </span>
        <p className={styles.summary}>{tool.summary}</p>
        <h2>What it will do</h2>
        <ul className={styles.features}>
          {tool.features.map((feature) => (
            <li key={feature}>{feature}</li>
          ))}
        </ul>
        <p className={styles.promise}>{site.promise}</p>
      </div>
    </article>
  );
}
