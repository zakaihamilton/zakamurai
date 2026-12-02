import { useEffect, useRef } from 'react';
import { Icons } from '@/components/ui/Icons';
import styles from './FindReplaceBar.module.css';
import type { FindReplaceBarProps } from './types';

export default function FindReplaceBar({
  showFind,
  setShowFind,
  findQuery,
  setFindQuery,
  replaceQuery,
  setReplaceQuery,
  matches,
  matchIndex,
  setMatchIndex,
  handleFind,
  handleReplace,
  handleReplaceAll,
}: FindReplaceBarProps) {
  const findInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (showFind) {
      findInputRef.current?.focus();
    }
  }, [showFind]);

  if (!showFind) return null;

  return (
    <div className={styles.findBar}>
      <div className={styles.findRow}>
        <input
          ref={findInputRef}
          placeholder="Find..."
          value={findQuery}
          onChange={(e) => setFindQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleFind();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              setShowFind(false);
            }
          }}
          className={styles.findInput}
          aria-label="Find in file"
        />
        <div className={styles.findStats}>
          {matches.length > 0 ? `${matchIndex + 1} / ${matches.length}` : 'No results'}
        </div>
        <button
          type="button"
          onClick={() => setMatchIndex((i) => (matches.length > 0 ? (i + 1) % matches.length : -1))}
          className={styles.findBtn}
          aria-label="Next match"
        >
          <Icons.ChevronDown />
        </button>
        <button
          type="button"
          onClick={() =>
            setMatchIndex((i) =>
              matches.length > 0 ? (i - 1 + matches.length) % matches.length : -1,
            )
          }
          className={styles.findBtn}
          aria-label="Previous match"
        >
          <Icons.ChevronUp />
        </button>
        <button
          type="button"
          onClick={() => setShowFind(false)}
          className={styles.findBtn}
          aria-label="Close find and replace"
        >
          <Icons.Close />
        </button>
      </div>
      <div className={styles.findRow}>
        <input
          placeholder="Replace with..."
          value={replaceQuery}
          onChange={(e) => setReplaceQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleReplace();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              setShowFind(false);
            }
          }}
          className={styles.findInput}
          aria-label="Replace with"
        />
        <button type="button" onClick={handleReplace} className={styles.replaceBtn}>
          Replace
        </button>
        <button type="button" onClick={handleReplaceAll} className={styles.replaceBtn}>
          All
        </button>
      </div>
    </div>
  );
}
