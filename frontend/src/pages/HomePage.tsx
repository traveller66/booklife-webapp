import { Link } from 'react-router';
import { ForestCat } from '../components/ForestCat';
import { useTesni } from '../components/tesni-context';
import { Icon, type IconName } from '../components/Icon';
import { ToolCard } from '../components/ToolCard';
import { home, site, tools } from '../content/site';
import styles from './HomePage.module.css';

const JOURNEY_ICONS: IconName[] = ['seed', 'leaf', 'flower'];

export function HomePage() {
  const tesni = useTesni();
  return (
    <>
      <section className={`container mist ${styles.hero}`}>
        <span className="eyebrow">{home.eyebrow}</span>
        <h1 className={styles.headline}>{home.headline}</h1>
        <p className={styles.lede}>{home.lede}</p>
        <div className={styles.actions}>
          <Link to={home.primaryCta.to} className="btn btn-primary">
            {home.primaryCta.label}
            <Icon name="arrowRight" size={18} />
          </Link>
          <Link to={home.secondaryCta.to} className="btn btn-secondary">
            {home.secondaryCta.label}
          </Link>
        </div>
      </section>

      <section id="tools" className={`container ${styles.section}`} aria-labelledby="tools-heading">
        <div className={`mist ${styles.sectionHead}`}>
          <h2 id="tools-heading">{home.toolsHeading}</h2>
          <p>{home.toolsIntro}</p>
        </div>
        {/* Tesni walks along the top of the cards when called, so her layer sits just above them. */}
        <div className={styles.cards}>
          <ForestCat out={tesni.out} />
          <div className={styles.grid}>
            {tools.map((tool) => (
              <ToolCard key={tool.slug} tool={tool} />
            ))}
          </div>
        </div>
      </section>

      <section className={`container ${styles.section}`} aria-labelledby="journey-heading">
        <div className={`mist ${styles.sectionHead}`}>
          <h2 id="journey-heading">{home.journeyHeading}</h2>
        </div>
        <ol className={styles.journey}>
          {home.journey.map((step, i) => (
            <li key={step.title} className={`card ${styles.step}`}>
              <span className={styles.stepIcon}>
                <Icon name={JOURNEY_ICONS[i] ?? 'sparkle'} size={24} />
              </span>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className={`container ${styles.section}`}>
        <figure className={`card ${styles.quote}`}>
          <Icon name="sparkle" size={28} className={styles.quoteIcon} />
          <blockquote>
            <p>{home.quote.text}</p>
          </blockquote>
          <figcaption>{home.quote.by}</figcaption>
          <p className={styles.promise}>{site.promise}</p>
        </figure>
      </section>
    </>
  );
}
