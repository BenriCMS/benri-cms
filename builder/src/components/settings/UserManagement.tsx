import { ActionButton, Input, NativeSelect } from '../ui/primitives';
import { useI18n } from '../../i18n';
import axios from 'axios';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { AuthUser, ManagedUser, authApi } from '../../api/auth';
import { useAuth } from '../../contexts/AuthContext';
import './UserManagement.css';

type Dialog =
  | { kind: 'create' }
  | { kind: 'password'; user: ManagedUser }
  | { kind: 'delete'; user: ManagedUser }
  | null;

function requestMessage(error: unknown, fallback: string) {
  return axios.isAxiosError(error)
    ? error.response?.data?.error || fallback
    : fallback;
}

export default function UserManagement() {
  const { text } = useI18n();
  const { user: currentUser, logout, demo } = useAuth();
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<AuthUser['role']>('editor');
  const [password, setPassword] = useState('');
  const [invitationLink, setInvitationLink] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setUsers(await authApi.listUsers());
    } catch (requestError) {
      setError(requestMessage(requestError, 'Could not load user accounts.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const openCreate = () => {
    if (demo) return;
    setEmail('');
    setRole('editor');
    setPassword('');
    setInvitationLink('');
    setError('');
    setDialog({ kind: 'create' });
  };

  const closeDialog = () => {
    setDialog(null);
    setPassword('');
    setInvitationLink('');
    setError('');
  };

  const createUser = async (event: FormEvent) => {
    event.preventDefault();
    if (demo) return;
    setSubmitting(true);
    setError('');
    try {
      const invitation = await authApi.createUser({ email, role });
      setInvitationLink(invitation.invitation_url);
      setNotice(
        invitation.delivery === 'sent'
          ? text('Invitation emailed to {email}.', {
              email: email.trim().toLowerCase(),
            })
          : invitation.delivery === 'preview'
            ? text('Invitation preview created for {email}.', {
                email: email.trim().toLowerCase(),
              })
            : text('Invitation created for {email}; send the link manually.', {
                email: email.trim().toLowerCase(),
              })
      );
      await loadUsers();
    } catch (requestError) {
      setError(requestMessage(requestError, 'Could not create account.'));
    } finally {
      setSubmitting(false);
    }
  };

  const reissueInvitation = async (managedUser: ManagedUser) => {
    if (demo) return;
    setError('');
    setNotice('');
    try {
      const invitation = await authApi.resendInvitation(managedUser.id);
      setEmail(managedUser.email);
      setInvitationLink(invitation.invitation_url);
      setDialog({ kind: 'create' });
      setNotice(
        text('A new invitation was created for {email}.', {
          email: managedUser.email,
        })
      );
    } catch (requestError) {
      setError(
        requestMessage(requestError, 'Could not reissue the invitation.')
      );
    }
  };

  const updateAccess = async (
    managedUser: ManagedUser,
    next: Partial<Pick<ManagedUser, 'role' | 'disabled'>>
  ) => {
    setError('');
    setNotice('');
    try {
      await authApi.updateUserAccess(managedUser.id, {
        role: next.role ?? managedUser.role,
        disabled: next.disabled ?? managedUser.disabled,
      });
      setNotice(
        text('Access updated for {email}.', { email: managedUser.email })
      );
      await loadUsers();
    } catch (requestError) {
      setError(requestMessage(requestError, 'Could not update account.'));
    }
  };

  const resetPassword = async (event: FormEvent) => {
    event.preventDefault();
    if (dialog?.kind !== 'password') return;
    setSubmitting(true);
    setError('');
    try {
      await authApi.resetUserPassword(dialog.user.id, password);
      const resetCurrentUser = dialog.user.id === currentUser?.id;
      setNotice(
        text('Password reset for {email}.', { email: dialog.user.email })
      );
      closeDialog();
      if (resetCurrentUser) {
        await logout();
      }
    } catch (requestError) {
      setError(requestMessage(requestError, 'Could not reset password.'));
    } finally {
      setSubmitting(false);
    }
  };

  const deleteUser = async () => {
    if (dialog?.kind !== 'delete') return;
    setSubmitting(true);
    setError('');
    try {
      await authApi.deleteUser(dialog.user.id);
      setNotice(text('Deleted {email}.', { email: dialog.user.email }));
      closeDialog();
      await loadUsers();
    } catch (requestError) {
      setError(requestMessage(requestError, 'Could not delete account.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="settings-section">
      <div className="settings-section-header user-management-header">
        <div>
          <h3>{text('User accounts')}</h3>
          <p className="settings-section-description">
            {text(
              'Invite administrators and editors, change their access, or revoke their accounts.'
            )}
          </p>
        </div>
        <ActionButton
          type="button"
          variant="primary"
          onClick={openCreate}
          disabled={!!demo}
          aria-describedby={demo ? 'demo-user-invitations-notice' : undefined}
        >
          {text('Add user')}
        </ActionButton>
      </div>

      {demo && (
        <p id="demo-user-invitations-notice" className="settings-section-description">
          {text('Adding users and sending invitations are disabled in the demo.')}
        </p>
      )}

      {notice && <div className="user-notice">{text(notice)}</div>}
      {error && !dialog && (
        <div className="user-error" role="alert">
          {text(error)}
        </div>
      )}

      {loading ? (
        <p className="user-empty">{text('Loading accounts…')}</p>
      ) : (
        <div className="user-table-wrap">
          <table className="user-table">
            <thead>
              <tr>
                <th>{text('User')}</th>
                <th>{text('Role')}</th>
                <th>{text('Status')}</th>
                <th>
                  <span className="visually-hidden">{text('Actions')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {users.map((managedUser) => {
                const isSelf = managedUser.id === currentUser?.id;
                return (
                  <tr key={managedUser.id}>
                    <td>
                      <strong>{managedUser.email}</strong>
                      {isSelf && <small>{text('You')}</small>}
                    </td>
                    <td>
                      <NativeSelect
                        value={managedUser.role}
                        disabled={isSelf}
                        aria-label={text('Role for {email}', {
                          email: managedUser.email,
                        })}
                        onChange={(event) =>
                          void updateAccess(managedUser, {
                            role: event.target.value as AuthUser['role'],
                          })
                        }
                      >
                        <option value="admin">{text('Administrator')}</option>
                        <option value="editor">{text('Editor')}</option>
                      </NativeSelect>
                    </td>
                    <td>
                      <button
                        type="button"
                        className={`user-status ${
                          managedUser.disabled
                            ? 'user-status--disabled'
                            : managedUser.invited
                              ? 'user-status--invited'
                              : ''
                        }`}
                        disabled={isSelf}
                        onClick={() =>
                          void updateAccess(managedUser, {
                            disabled: !managedUser.disabled,
                          })
                        }
                      >
                        {managedUser.disabled
                          ? text('Disabled')
                          : managedUser.invited
                            ? text('Invited')
                            : text('Active')}
                      </button>
                    </td>
                    <td>
                      <div className="user-actions">
                        {managedUser.invited ? (
                          <ActionButton
                            type="button"
                            onClick={() => void reissueInvitation(managedUser)}
                            disabled={!!demo}
                            aria-describedby={demo ? 'demo-user-invitations-notice' : undefined}
                          >
                            {text('New invite link')}
                          </ActionButton>
                        ) : (
                          <ActionButton
                            type="button"
                            onClick={() => {
                              setPassword('');
                              setError('');
                              setDialog({
                                kind: 'password',
                                user: managedUser,
                              });
                            }}
                          >
                            {text('Reset password')}
                          </ActionButton>
                        )}
                        <ActionButton
                          type="button"
                          variant="danger"
                          disabled={isSelf}
                          onClick={() => {
                            setError('');
                            setDialog({ kind: 'delete', user: managedUser });
                          }}
                        >
                          {text('Delete')}
                        </ActionButton>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {dialog && (
        <div className="user-dialog-backdrop" role="presentation">
          <section
            className="user-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="user-dialog-title"
          >
            {dialog.kind === 'create' &&
              (invitationLink ? (
                <>
                  <h3 id="user-dialog-title">{text('Invitation ready')}</h3>
                  <p>
                    {text('This single-use link for')}
                    <strong>{email}</strong>{' '}
                    {text(
                      'expires in 48 hours. Copy it if you need to deliver the invitation manually.'
                    )}
                  </p>
                  <label className="user-invitation-link">
                    {text('Setup link')}
                    <Input value={invitationLink} readOnly />
                  </label>
                  <div className="user-dialog-actions">
                    <ActionButton type="button" onClick={closeDialog}>
                      {text('Done')}
                    </ActionButton>
                    <ActionButton
                      type="button"
                      className="user-copy-invitation"
                      onClick={() =>
                        void navigator.clipboard.writeText(invitationLink)
                      }
                    >
                      {text('Copy link')}
                    </ActionButton>
                  </div>
                </>
              ) : (
                <form onSubmit={createUser}>
                  <h3 id="user-dialog-title">{text('Invite user')}</h3>
                  <p>
                    {text(
                      'Create the account and generate a secure password setup link.'
                    )}
                  </p>
                  <label>
                    {text('Email address')}
                    <Input
                      type="email"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      required
                      autoFocus
                    />
                  </label>
                  <label>
                    {text('Role')}
                    <NativeSelect
                      value={role}
                      onChange={(event) =>
                        setRole(event.target.value as AuthUser['role'])
                      }
                    >
                      <option value="editor">{text('Editor')}</option>
                      <option value="admin">{text('Administrator')}</option>
                    </NativeSelect>
                  </label>
                  {error && <div className="user-error">{text(error)}</div>}
                  <div className="user-dialog-actions">
                    <ActionButton type="button" onClick={closeDialog}>
                      {text('Cancel')}
                    </ActionButton>
                    <ActionButton variant="primary" type="submit" disabled={submitting}>
                      {submitting
                        ? text('Creating…')
                        : text('Create invitation')}
                    </ActionButton>
                  </div>
                </form>
              ))}

            {dialog.kind === 'password' && (
              <form onSubmit={resetPassword}>
                <h3 id="user-dialog-title">{text('Reset password')}</h3>
                <p>
                  {text('Set a new password for')}
                  <strong>{dialog.user.email}</strong>
                  {text('. Their existing sessions will be revoked.')}
                </p>
                <label>
                  {text('New password')}
                  <Input
                    type="password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    minLength={12}
                    required
                    autoFocus
                  />
                  <small>
                    {text(
                      'Use 16+ characters, or combine uppercase, lowercase, numbers, and symbols.'
                    )}
                  </small>
                </label>
                {error && <div className="user-error">{text(error)}</div>}
                <div className="user-dialog-actions">
                  <ActionButton type="button" onClick={closeDialog}>
                    {text('Cancel')}
                  </ActionButton>
                  <ActionButton variant="primary" type="submit" disabled={submitting}>
                    {submitting ? text('Saving…') : text('Reset password')}
                  </ActionButton>
                </div>
              </form>
            )}

            {dialog.kind === 'delete' && (
              <>
                <h3 id="user-dialog-title">{text('Delete account?')}</h3>
                <p>
                  <strong>{dialog.user.email}</strong>{' '}
                  {text(
                    'will immediately lose access. This action cannot be undone.'
                  )}
                </p>
                {error && <div className="user-error">{text(error)}</div>}
                <div className="user-dialog-actions">
                  <ActionButton type="button" onClick={closeDialog}>
                    {text('Cancel')}
                  </ActionButton>
                  <ActionButton
                    type="button"
                    variant="danger"
                    disabled={submitting}
                    onClick={() => void deleteUser()}
                  >
                    {submitting ? text('Deleting…') : text('Delete account')}
                  </ActionButton>
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
