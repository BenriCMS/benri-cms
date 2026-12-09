import { ActionButton, Input, NativeSelect } from '../ui/primitives';
import { useI18n } from '../../i18n';
import axios from 'axios';
import { FormEvent, useEffect, useState } from 'react';
import { AuditEntry, authApi } from '../../api/auth';
import './AuditLogSettings.css';

const PAGE_SIZE = 50;

function displayAction(action: string) {
  return action
    .split('.')
    .map((part) => part.replace(/_/g, ' '))
    .join(' · ');
}

function requestMessage(error: unknown) {
  return axios.isAxiosError(error)
    ? error.response?.data?.error || 'Could not load the audit log.'
    : 'Could not load the audit log.';
}

export default function AuditLogSettings() {
  const { text, language } = useI18n();
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [actor, setActor] = useState('');
  const [actorFilter, setActorFilter] = useState('');
  const [action, setAction] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [outcome, setOutcome] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');

  const load = async (append = false) => {
    append ? setLoadingMore(true) : setLoading(true);
    setError('');
    try {
      const next = await authApi.auditLog({
        actor: actorFilter,
        action: actionFilter,
        outcome: outcome as AuditEntry['outcome'] | '',
        beforeId: append ? entries[entries.length - 1]?.id : undefined,
        limit: PAGE_SIZE,
      });
      setEntries((current) => (append ? [...current, ...next] : next));
    } catch (requestError) {
      setError(requestMessage(requestError));
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    void load();
    // Filters are applied explicitly by the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actionFilter, actorFilter, outcome]);

  const applyFilters = (event: FormEvent) => {
    event.preventDefault();
    setActorFilter(actor.trim());
    setActionFilter(action.trim());
    if (actor.trim() === actorFilter && action.trim() === actionFilter) {
      void load();
    }
  };

  return (
    <section className="settings-section audit-settings">
      <div className="settings-section-header">
        <h3>{text('Security and administration events')}</h3>
        <p className="settings-section-description">
          {text(
            'Newest events appear first. Entries are append-only and never include passwords, session tokens, cookies, or request bodies.'
          )}
        </p>
      </div>

      <form className="audit-filters" onSubmit={applyFilters}>
        <label>
          {text('Actor email')}
          <Input
            type="search"
            value={actor}
            onChange={(event) => setActor(event.target.value)}
            placeholder={text('Search by email')}
          />
        </label>
        <label>
          {text('Outcome')}
          <NativeSelect
            value={outcome}
            onChange={(event) => setOutcome(event.target.value)}
          >
            <option value="">{text('All outcomes')}</option>
            <option value="success">{text('Success')}</option>
            <option value="failure">{text('Failure')}</option>
          </NativeSelect>
        </label>
        <label>
          {text('Event')}
          <Input
            type="search"
            value={action}
            onChange={(event) => setAction(event.target.value)}
            placeholder={text('For example users.update')}
          />
        </label>
        <ActionButton type="submit">{text('Apply filters')}</ActionButton>
      </form>

      {error && (
        <div className="user-error" role="alert">
          {text(error)}
        </div>
      )}
      {loading ? (
        <p className="user-empty">{text('Loading audit events…')}</p>
      ) : entries.length === 0 ? (
        <p className="user-empty">
          {text('No audit events match these filters.')}
        </p>
      ) : (
        <>
          <div className="audit-table-wrap">
            <table className="audit-table">
              <thead>
                <tr>
                  <th>{text('Time')}</th>
                  <th>{text('Event')}</th>
                  <th>{text('Actor')}</th>
                  <th>{text('Target')}</th>
                  <th>{text('Outcome')}</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry.id}>
                    <td>
                      <time
                        dateTime={new Date(
                          entry.created_at * 1000
                        ).toISOString()}
                      >
                        {new Date(entry.created_at * 1000).toLocaleString(
                          language
                        )}
                      </time>
                    </td>
                    <td>
                      <strong>{displayAction(entry.action)}</strong>
                      {entry.ip_address && <small>IP {entry.ip_address}</small>}
                    </td>
                    <td>{entry.actor_email || text('System / anonymous')}</td>
                    <td>
                      {entry.target_type || '—'}
                      {entry.target_id && <small>{entry.target_id}</small>}
                    </td>
                    <td>
                      <span
                        className={`audit-outcome audit-outcome--${entry.outcome}`}
                      >
                        {entry.outcome}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {entries.length % PAGE_SIZE === 0 && (
            <ActionButton
              type="button"
              className="audit-load-more"
              disabled={loadingMore}
              onClick={() => void load(true)}
            >
              {loadingMore ? text('Loading…') : text('Load older events')}
            </ActionButton>
          )}
        </>
      )}
    </section>
  );
}
