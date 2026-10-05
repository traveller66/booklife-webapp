import { Link } from 'react-router';
import type { Tool } from '../content/site';
import { useToolName } from './account-context';
import { Icon } from './Icon';
import styles from './ToolCard.module.css';

const STATUS_LABEL: Record<Tool['status'], string> = {
  live: 'Ready',
  'coming-soon': 'Coming soon',
  planned: 'Planned',
};

/** One tool on the home page grid: icon, name, one line, and where it stands. */
export function ToolCard({ tool }: { tool: Tool }) {
  const toolName = useToolName();
  return (
    <Link to={`/${tool.slug}`} className={`card ${styles.card}`}>
      <span className={styles.iconWrap}>
        <Icon name={tool.icon} size={26} />
      </span>
      <span className={styles.text}>
        <span className={styles.name}>{toolName(tool)}</span>
        <span className={styles.tagline}>{tool.tagline}</span>
      </span>
      <span className={styles.foot}>
        <span className={`pill ${tool.status === 'live' ? '' : 'pill--blue'}`}>
          {STATUS_LABEL[tool.status]}
        </span>
        <Icon name="arrowRight" size={18} className={styles.arrow} />
      </span>
    </Link>
  );
}
