import { Icons } from '@/components/ui/Icons';
import styles from './Hero.module.css';

export default function WelcomeHero() {
  return (
    <>
      <div className={styles.logoMark}>
        <Icons.ZLogo size={56} className={styles.logo} />
      </div>
      <p className={styles.eyebrow}>Zero setup. Full workspace.</p>
      <h1 className={styles.title}>Go from idea to running app—right in your browser.</h1>
      <p className={styles.subtitle}>
        Edit code, collaborate with private local AI when you choose to set it up, then build web
        apps and compatible Node.js server projects in your browser.
      </p>
      <p className={styles.supportedTypes}>
        Next.js pages and API routes run through almostnode in the browser preview. Node.js APIs and
        server features vary; this is not a production server.
      </p>

      <p className={styles.intro}>
        <span>Open</span>
        <span className={styles.introSep} aria-hidden="true">
          ·
        </span>
        <span>Edit</span>
        <span className={styles.introSep} aria-hidden="true">
          ·
        </span>
        <span>Prompt</span>
        <span className={styles.introSep} aria-hidden="true">
          ·
        </span>
        <span>Build</span>
        <span className={styles.introSep} aria-hidden="true">
          ·
        </span>
        <span>Preview</span>
      </p>
    </>
  );
}
