import { tesni as copy } from '../content/site';
import { useTesni } from './tesni-context';
import styles from './TesniButton.module.css';

/**
 * In the header of the home page beside Jot, for someone signed in: "Call
 * Tesni" brings the cat running onto the Workshop cards, "Spray Tesni"
 * sends her running off (Rick's words, 2026-10-06). Away on every load. The words say what a press will do, so
 * the button needs no pressed state besides. `onPress` runs after (the menu
 * sheet closes itself with it, so the reader sees her come or go).
 */
export function TesniButton({ onPress }: { onPress?: () => void }) {
  const { out, toggle } = useTesni();
  return (
    <button
      type="button"
      className={styles.button}
      data-out={out}
      onClick={() => {
        toggle();
        onPress?.();
      }}
    >
      {out ? copy.spray : copy.call}
    </button>
  );
}
