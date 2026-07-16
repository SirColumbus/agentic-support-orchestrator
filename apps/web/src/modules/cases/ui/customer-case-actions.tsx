'use client';

import { useRouter } from 'next/navigation';
import { useState, type SyntheticEvent } from 'react';

import { apiWrite } from '../../shared/client-api';
import { readFormString } from '../../shared/form-value';
import { useIdempotencyKeys } from '../../shared/use-idempotency-keys';
import { reportedCaseCategories } from '../domain/contracts';

interface CustomerCaseActionsProperties {
  readonly caseId: string;
  readonly initialDescription: string;
  readonly initialOrderReference: string;
  readonly initialReportedCategory: (typeof reportedCaseCategories)[number];
  readonly initialSubject: string;
  readonly stateVersion: number;
  readonly status: string;
}

export const CustomerCaseActions = ({
  caseId,
  initialDescription,
  initialOrderReference,
  initialReportedCategory,
  initialSubject,
  stateVersion,
  status,
}: CustomerCaseActionsProperties) => {
  const idempotencyKeys = useIdempotencyKeys();
  const router = useRouter();
  const [errorMessage, setErrorMessage] = useState<string>();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const command = async (
    path: string,
    body: Readonly<Record<string, unknown>>,
  ): Promise<boolean> => {
    setErrorMessage(undefined);
    setIsSubmitting(true);
    try {
      await apiWrite(path, {
        ...body,
        expectedStateVersion: stateVersion,
        idempotencyKey: idempotencyKeys.get(path),
      });
      idempotencyKeys.clear(path);
      router.refresh();
      return true;
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'The request could not be completed.',
      );
      return false;
    } finally {
      setIsSubmitting(false);
    }
  };

  const editDraft = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setErrorMessage(undefined);
    setIsSubmitting(true);
    try {
      await apiWrite(
        `/api/cases/${caseId}`,
        {
          description: readFormString(form, 'description'),
          expectedStateVersion: stateVersion,
          idempotencyKey: idempotencyKeys.get('edit-case-draft'),
          orderReference: readFormString(form, 'orderReference'),
          reportedCategory: readFormString(form, 'reportedCategory'),
          subject: readFormString(form, 'subject'),
        },
        'PUT',
      );
      idempotencyKeys.clear('edit-case-draft');
      router.refresh();
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'The request could not be completed.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const sendText = async (event: SyntheticEvent<HTMLFormElement>, path: string, field: string) => {
    event.preventDefault();
    const form = event.currentTarget;
    const succeeded = await command(path, {
      [field]: readFormString(new FormData(form), field),
      internal: false,
    });
    if (succeeded) form.reset();
  };

  return (
    <section className="case-actions" aria-labelledby="case-actions-title">
      <h2 id="case-actions-title">What you can do</h2>
      {status === 'DRAFT' ? (
        <form
          className="stack-form surface-form"
          onSubmit={(event) => {
            void editDraft(event);
          }}
        >
          <label>
            Subject
            <input
              defaultValue={initialSubject}
              maxLength={160}
              minLength={3}
              name="subject"
              required
            />
          </label>
          <label>
            Category
            <select defaultValue={initialReportedCategory} name="reportedCategory">
              {reportedCaseCategories.map((category) => (
                <option key={category} value={category}>
                  {category.replaceAll('_', ' ').toLocaleLowerCase()}
                </option>
              ))}
            </select>
          </label>
          <label>
            Order reference <span className="optional">Optional</span>
            <input defaultValue={initialOrderReference} maxLength={100} name="orderReference" />
          </label>
          <label>
            Description
            <textarea
              defaultValue={initialDescription}
              maxLength={5_000}
              minLength={10}
              name="description"
              required
              rows={5}
            />
          </label>
          <div className="button-row wrap">
            <button className="button secondary" disabled={isSubmitting} type="submit">
              Save changes
            </button>
            <button
              className="button primary"
              disabled={isSubmitting}
              onClick={() => {
                void command(`/api/cases/${caseId}/submit`, {});
              }}
              type="button"
            >
              Submit case
            </button>
            <button
              className="button danger-quiet"
              disabled={isSubmitting}
              onClick={() => {
                void command(`/api/cases/${caseId}/cancel`, {});
              }}
              type="button"
            >
              Cancel draft
            </button>
          </div>
        </form>
      ) : null}
      {status === 'NEEDS_INFO' ? (
        <form
          className="stack-form surface-form"
          onSubmit={(event) => {
            void sendText(event, `/api/cases/${caseId}/provide-information`, 'responseText');
          }}
        >
          <label>
            Your response
            <textarea maxLength={4_000} minLength={1} name="responseText" required rows={4} />
          </label>
          <button className="button primary" disabled={isSubmitting} type="submit">
            Provide information
          </button>
        </form>
      ) : null}
      {['SUBMITTED', 'NEEDS_INFO', 'IN_REVIEW'].includes(status) ? (
        <form
          className="stack-form surface-form"
          onSubmit={(event) => {
            void sendText(event, `/api/cases/${caseId}/messages`, 'body');
          }}
        >
          <label>
            Add a message
            <textarea maxLength={4_000} minLength={1} name="body" required rows={3} />
          </label>
          <button className="button secondary" disabled={isSubmitting} type="submit">
            Send message
          </button>
        </form>
      ) : null}
      {status === 'SUBMITTED' ? (
        <button
          className="button danger-quiet"
          disabled={isSubmitting}
          onClick={() => {
            void command(`/api/cases/${caseId}/cancel`, {});
          }}
          type="button"
        >
          Cancel case
        </button>
      ) : null}
      {errorMessage === undefined ? null : (
        <p className="form-alert" role="alert">
          {errorMessage}
        </p>
      )}
    </section>
  );
};
