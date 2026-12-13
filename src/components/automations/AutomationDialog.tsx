import { useEffect, useId, useReducer, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Feedback';
import { Field, Input, Textarea } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { Spinner } from '@/components/ui/Spinner';
import { errorMessage, isUnavailable, parseAutomation } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import type { AutomationTemplate } from '@/lib/types';
import { saveAutomation, type AutomationTask } from './client';
import { createPhraseReader, formErrors, formPayload, formReducer, initForm, readWhen, type PhraseReader } from './form';
import { ScheduleBuilder } from './ScheduleBuilder';
import { dateText, describeSchedule, localTimeZone, wallClock } from './schedule';

interface AutomationDialogProps {
  open: boolean;
  onClose: () => void;
  /** The automation to edit; none to create one. */
  task?: AutomationTask | null;
  /** An example to start a new automation from. */
  template?: AutomationTemplate | null;
  /** Names of services the example needs that are not connected. */
  missingServices?: string[];
  onSaved: (task: AutomationTask, created: boolean) => void;
}

/**
 * Create or edit an automation. The parent gives each opening its own `key`,
 * so the form always starts from the task or example it was opened with.
 */
export function AutomationDialog({ open, onClose, task, template, missingServices = [], onSaved }: AutomationDialogProps) {
  const { t, lang } = useI18n();
  const formId = useId();
  const phraseStatusId = useId();

  // Times are the user's own; an automation made in another zone keeps its zone.
  const [localZone] = useState(localTimeZone);
  const timeZone = task?.timezone || localZone;
  const [openedAt] = useState(() => new Date());

  const [state, dispatch] = useReducer(formReducer, { task, template, now: openedAt, timeZone }, initForm);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const reader = useRef<PhraseReader | null>(null);
  useEffect(() => {
    const created = createPhraseReader({
      read: (phrase) => readWhen((text) => parseAutomation(text, timeZone, lang), phrase, lang),
      onChange: (value, reading) => dispatch({ type: 'understanding', value, parsed: reading?.parsed, timeZone }),
    });
    reader.current = created;
    return () => created.cancel();
  }, [timeZone, lang]);

  const errors = formErrors(state, openedAt, timeZone);
  const show = state.showErrors;
  const customSchedule = Boolean(task) && !state.sendSchedule;
  const { understanding } = state;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    dispatch({ type: 'submitted' });
    const payload = formPayload(state, new Date(), timeZone);
    if (!payload || saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      const saved = await saveAutomation(task?.id ?? null, payload, lang);
      onSaved(saved, !task);
    } catch (err) {
      setSaveError(isUnavailable(err) ? t('automations.error.offline') : errorMessage(err, t('automations.form.saveFailed')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t(task ? 'automations.form.editTitle' : 'automations.form.newTitle')}
      description={t('automations.form.intro')}
      maxWidthClassName="max-w-xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form={formId} disabled={saving}>
            {saving ? t('common.saving') : t(task ? 'automations.form.save' : 'automations.form.create')}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} noValidate className="flex flex-col gap-5">
        {missingServices.length > 0 && (
          <Notice tone="warning">
            {t('automations.templates.needs', { service: missingServices.join(', ') })}{' '}
            <Link to="/connections" className="font-medium underline underline-offset-2">
              {t('automations.templates.connect')}
            </Link>
          </Notice>
        )}

        <Field label={t('automations.form.name')} error={show && errors.name ? t('automations.problem.name') : undefined}>
          {(ids) => (
            <Input
              {...ids}
              data-autofocus
              value={state.name}
              maxLength={200}
              placeholder={t('automations.form.namePlaceholder')}
              onChange={(e) => dispatch({ type: 'name', value: e.target.value })}
            />
          )}
        </Field>

        <Field
          label={t('automations.form.prompt')}
          hint={t('automations.form.promptHint')}
          error={show && errors.prompt ? t('automations.problem.prompt') : undefined}
        >
          {(ids) => (
            <Textarea
              {...ids}
              rows={4}
              value={state.prompt}
              placeholder={t('automations.form.promptPlaceholder')}
              onChange={(e) => dispatch({ type: 'prompt', value: e.target.value })}
            />
          )}
        </Field>

        <fieldset className="flex min-w-0 flex-col gap-4">
          <legend className="mb-3 text-sm font-semibold text-fg">{t('automations.form.when')}</legend>

          {customSchedule && <Notice tone="info">{t('automations.form.customNotice')}</Notice>}

          <ScheduleBuilder
            state={state.builder}
            onChange={(patch) => dispatch({ type: 'builder', patch })}
            problems={show ? errors.schedule : []}
            timeZone={timeZone}
            zoneIsLocal={timeZone === localZone}
            now={openedAt}
            today={dateText(wallClock(openedAt, timeZone))}
          />

          <Field label={t('automations.form.describe')} hint={t('automations.form.describeHint')}>
            {(ids) => (
              <Input
                {...ids}
                aria-describedby={[ids['aria-describedby'], phraseStatusId].filter(Boolean).join(' ')}
                value={state.phrase}
                maxLength={300}
                autoComplete="off"
                placeholder={t('automations.form.describePlaceholder')}
                onChange={(e) => {
                  dispatch({ type: 'phrase', value: e.target.value });
                  reader.current?.update(e.target.value);
                }}
                onKeyDown={(e) => {
                  // Enter here is "read my sentence", not "save the automation".
                  if (e.key === 'Enter') e.preventDefault();
                }}
              />
            )}
          </Field>

          <div id={phraseStatusId} aria-live="polite" className="-mt-2 text-sm empty:hidden">
            {understanding.status === 'thinking' && (
              <p className="flex items-center gap-2 text-fg-muted">
                <Spinner className="h-4 w-4" /> {t('automations.describe.thinking')}
              </p>
            )}
            {understanding.status === 'understood' && (
              <p className="flex items-start gap-2 text-accent-text">
                <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <span>
                  {t('automations.describe.understood', { when: describeSchedule(understanding.schedule, t, timeZone) })}{' '}
                  <span className="text-fg-muted">{t('automations.describe.check')}</span>
                </span>
              </p>
            )}
            {understanding.status === 'unclear' && (
              <Notice tone="warning">
                <p className="font-medium">{t('automations.describe.unclear')}</p>
                <p className="mt-0.5">{understanding.message || t('automations.describe.unclearHint')}</p>
              </Notice>
            )}
            {understanding.status === 'unavailable' && <Notice>{t('automations.describe.unavailable')}</Notice>}
            {understanding.status === 'failed' && <Notice tone="warning">{t('automations.describe.failed')}</Notice>}
          </div>
        </fieldset>

        {saveError && <Notice tone="danger">{saveError}</Notice>}
      </form>
    </Modal>
  );
}
