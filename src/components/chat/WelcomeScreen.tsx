import { useI18n } from '@/lib/i18n';
import { greetingKey } from '@/lib/greeting';

/** What an empty chat opens with: a different line each time, nothing else. */
export function WelcomeScreen({ sessionId }: { sessionId: string }) {
  const { t } = useI18n();
  return (
    <h1 className="text-balance px-4 text-center text-3xl font-semibold tracking-tight text-fg md:text-4xl">
      {t(greetingKey(sessionId))}
    </h1>
  );
}
