'use client';

import { useEffect, useRef, useState, type SyntheticEvent } from 'react';

import { apiWrite } from '../../shared/client-api';
import { useIdempotencyKeys } from '../../shared/use-idempotency-keys';
import { reportedCaseCategories } from '../../cases/domain/contracts';

const categoryLabels: Readonly<Record<(typeof reportedCaseCategories)[number], string>> = {
  ACCOUNT_ACCESS_OR_SECURITY: 'Account access or security',
  BILLING_CLARIFICATION: 'Billing clarification',
  BUG_REPORT: 'Bug report',
  DELIVERY_OR_ORDER_ISSUE: 'Delivery or order issue',
  FEATURE_REQUEST: 'Feature request',
  OTHER: 'I’m not sure / other',
  REFUND_REQUEST: 'Refund request',
};

interface Draft {
  readonly description: string;
  readonly orderReference: string;
  readonly problem: string;
  readonly reportedCategory: (typeof reportedCaseCategories)[number];
  readonly subject: string;
}

interface Result {
  readonly caseId: string;
  readonly caseNumber?: string;
}

interface GuidedCaseFormProperties {
  readonly tenantSlug: string;
  readonly variant?: 'drawer' | 'page';
}

export const GuidedCaseForm = ({ tenantSlug, variant = 'page' }: GuidedCaseFormProperties) => {
  const idempotencyKeys = useIdempotencyKeys();
  const [draft, setDraft] = useState<Draft>({
    description: '',
    orderReference: '',
    problem: '',
    reportedCategory: 'OTHER',
    subject: '',
  });
  const [errorMessage, setErrorMessage] = useState<string>();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState<Result>();
  const [step, setStep] = useState(1);
  const headingReference = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (step > 1) headingReference.current?.focus();
  }, [step]);

  useEffect(() => {
    const savedQuestion = window.sessionStorage.getItem('northstar-support-question');
    if (savedQuestion !== null) {
      setDraft((current) => ({ ...current, problem: savedQuestion }));
      window.sessionStorage.removeItem('northstar-support-question');
    }
  }, []);

  const update = <K extends keyof Draft>(field: K, value: Draft[K]) => {
    setDraft((current) => ({ ...current, [field]: value }));
  };

  const next = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(undefined);
    if (step === 1 && (draft.problem.trim().length < 10 || draft.problem.length > 2_000)) {
      setErrorMessage('Describe what happened using at least 10 characters.');
      return;
    }
    if (step === 2 && (draft.subject.trim().length < 3 || draft.subject.length > 160)) {
      setErrorMessage('Add a subject using at least 3 characters.');
      return;
    }
    setStep((current) => Math.min(current + 1, 3));
  };

  const save = async (submit: boolean) => {
    const description = `${draft.problem.trim()}\n\n${draft.description.trim()}`.trim();
    if (description.length > 5_000) {
      setErrorMessage('Shorten the case details to 5,000 characters or fewer.');
      return;
    }
    const intent = submit ? 'submit-guided-case' : 'save-guided-draft';
    setIsSubmitting(true);
    setErrorMessage(undefined);
    try {
      const data = await apiWrite<Result>('/api/cases', {
        description,
        idempotencyKey: idempotencyKeys.get(intent),
        orderReference: draft.orderReference,
        reportedCategory: draft.reportedCategory,
        subject: draft.subject,
        submit,
        tenantSlug,
      });
      idempotencyKeys.clear(intent);
      setResult(data);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'The case could not be saved.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (result !== undefined) {
    return (
      <div className="case-success" role="status">
        <span className="success-mark" aria-hidden="true">
          ✓
        </span>
        <p className="eyebrow">Case created</p>
        <h3>{result.caseNumber ?? 'Your case is ready'}</h3>
        <p>You can follow updates and reply from your case timeline.</p>
        <a className="button primary" href={`/${tenantSlug}/support/cases/${result.caseId}`}>
          View case
        </a>
      </div>
    );
  }

  return (
    <section
      className={`contact-panel${variant === 'drawer' ? ' contact-panel-drawer' : ''}`}
      aria-labelledby="contact-title"
    >
      {variant === 'drawer' ? null : (
        <div className="assistant-mark" aria-hidden="true">
          N
        </div>
      )}
      <p className={variant === 'drawer' ? 'drawer-step' : 'eyebrow'}>Step {step} of 3</p>
      <h2 id="contact-title" ref={headingReference} tabIndex={-1}>
        {step === 1
          ? 'Tell us what happened'
          : step === 2
            ? 'Add the useful details'
            : 'Review your case'}
      </h2>
      <p className="panel-note">This creates a trackable support case, not a live chat.</p>

      {step === 1 ? (
        <form className="stack-form" noValidate onSubmit={next}>
          <label>
            What do you need help with?
            <textarea
              aria-describedby={errorMessage === undefined ? undefined : 'guided-case-error'}
              aria-invalid={errorMessage === undefined ? undefined : true}
              maxLength={2_000}
              minLength={10}
              onChange={(event) => {
                update('problem', event.target.value);
              }}
              required
              rows={5}
              value={draft.problem}
            />
          </label>
          {errorMessage === undefined ? null : (
            <p className="form-alert" id="guided-case-error" role="alert">
              {errorMessage}
            </p>
          )}
          <label>
            Best matching category
            <select
              onChange={(event) => {
                update('reportedCategory', event.target.value as Draft['reportedCategory']);
              }}
              value={draft.reportedCategory}
            >
              {reportedCaseCategories.map((category) => (
                <option key={category} value={category}>
                  {categoryLabels[category]}
                </option>
              ))}
            </select>
          </label>
          <button className="button primary" type="submit">
            Continue
          </button>
        </form>
      ) : null}

      {step === 2 ? (
        <form className="stack-form" noValidate onSubmit={next}>
          <label>
            Subject
            <input
              aria-describedby={errorMessage === undefined ? undefined : 'guided-case-error'}
              aria-invalid={errorMessage === undefined ? undefined : true}
              maxLength={160}
              minLength={3}
              onChange={(event) => {
                update('subject', event.target.value);
              }}
              required
              value={draft.subject}
            />
          </label>
          {errorMessage === undefined ? null : (
            <p className="form-alert" id="guided-case-error" role="alert">
              {errorMessage}
            </p>
          )}
          <label>
            Order or transaction reference <span className="optional">Optional</span>
            <input
              maxLength={100}
              onChange={(event) => {
                update('orderReference', event.target.value);
              }}
              value={draft.orderReference}
            />
          </label>
          <label>
            Anything else we should know? <span className="optional">Optional</span>
            <textarea
              maxLength={3_000}
              onChange={(event) => {
                update('description', event.target.value);
              }}
              rows={4}
              value={draft.description}
            />
          </label>
          <div className="button-row">
            <button
              className="button secondary"
              onClick={() => {
                setStep(1);
              }}
              type="button"
            >
              Back
            </button>
            <button className="button primary" type="submit">
              Review case
            </button>
          </div>
        </form>
      ) : null}

      {step === 3 ? (
        <div className="review-card">
          <dl>
            <div>
              <dt>Category</dt>
              <dd>{categoryLabels[draft.reportedCategory]}</dd>
            </div>
            <div>
              <dt>Subject</dt>
              <dd>{draft.subject}</dd>
            </div>
            <div>
              <dt>Your issue</dt>
              <dd>{draft.problem}</dd>
            </div>
            {draft.orderReference.length === 0 ? null : (
              <div>
                <dt>Reference</dt>
                <dd>{draft.orderReference}</dd>
              </div>
            )}
          </dl>
          {errorMessage === undefined ? null : (
            <p className="form-alert" role="alert">
              {errorMessage}
            </p>
          )}
          <div className="button-row wrap">
            <button
              className="button secondary"
              disabled={isSubmitting}
              onClick={() => {
                setStep(2);
              }}
              type="button"
            >
              Edit details
            </button>
            <button
              className="button secondary"
              disabled={isSubmitting}
              onClick={() => {
                void save(false);
              }}
              type="button"
            >
              Save draft
            </button>
            <button
              className="button primary"
              disabled={isSubmitting}
              onClick={() => {
                void save(true);
              }}
              type="button"
            >
              {isSubmitting ? 'Creating…' : 'Submit case'}
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
};
