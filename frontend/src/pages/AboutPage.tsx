import { Link } from 'react-router';
import { about, roadmap, stageNames } from '../content/site';
import styles from './AboutPage.module.css';

export function AboutPage() {
  return (
    <>
      <section className={`container mist ${styles.intro}`}>
        <span className="eyebrow">About</span>
        <h1>{about.headline}</h1>
        {about.paragraphs.map((text) => (
          <p key={text}>{text}</p>
        ))}
      </section>

      <section id="roadmap" className={`container ${styles.roadmap}`} aria-labelledby="roadmap-heading">
        <div className={`mist ${styles.roadmapHead}`}>
          <h2 id="roadmap-heading">{about.roadmapHeading}</h2>
          <p>{about.roadmapIntro}</p>
        </div>

        <ol className={styles.stages}>
          {roadmap.map((group, i) => (
            <li key={group.stage} className={`card ${styles.stage}`}>
              <div className={styles.stageHead}>
                <span className={styles.stageNumber}>{i + 1}</span>
                <div>
                  <h3>{stageNames[group.stage]}</h3>
                  <p>{group.intro}</p>
                </div>
              </div>
              <ul className={styles.items}>
                {group.items.map((item) => (
                  <li key={item.name} className={styles.item}>
                    {item.slug ? (
                      <Link to={`/${item.slug}`} className={styles.itemName}>
                        {item.name}
                      </Link>
                    ) : (
                      <span className={styles.itemName}>
                        {item.name} <span className="pill">Planned</span>
                      </span>
                    )}
                    <p>{item.blurb}</p>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
