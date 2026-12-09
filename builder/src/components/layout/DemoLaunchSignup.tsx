import { useState, type FormEvent } from 'react';
import { useI18n } from '../../i18n';
import ModalDialog from '../ui/ModalDialog';
import { ActionButton, Input } from '../ui/primitives';

interface Props {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  cloudName: string;
  signupUrl?: string | null;
}

export default function DemoLaunchSignup({ isOpen, onOpenChange, cloudName, signupUrl }: Props) {
  const { text, language } = useI18n();
  const copy = (value: string) => text(value).split('{cloud}').join(cloudName);
  const [email, setEmail] = useState('');
  const [consent, setConsent] = useState(false);
  const [status, setStatus] = useState<'idle' | 'sending' | 'success'>('idle');
  const [error, setError] = useState('');

  const subscribe = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!signupUrl || !consent || status === 'sending') return;
    setError('');
    setStatus('sending');
    try {
      // This public opt-in must never send the CMS cookie or CSRF token to the
      // separate launch-list service.
      const response = await fetch(signupUrl, {
        method: 'POST', credentials: 'omit',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), language: language === 'pl' ? 'pl' : 'en', consent }),
      });
      if (!response.ok) {
        setError(text(response.status === 429
          ? 'Please wait a minute before trying again.'
          : "We couldn't save your signup. Please try again."));
        setStatus('idle');
        return;
      }
      const result = await response.json();
      if (result.ok !== true) throw new Error('Signup was not saved');
      setStatus('success');
    } catch {
      setError(text("We couldn't save your signup. Please try again."));
      setStatus('idle');
    }
  };

  return (
    <ModalDialog isOpen={isOpen} onOpenChange={onOpenChange} title={copy('{cloud} is coming soon')}>
      {status === 'success' ? (
        <div className="demo-launch-success" role="status">
          <h3>{text("You're on the list!")}</h3>
          <p>{copy("We'll email you when {cloud} is ready.")}</p>
          <ActionButton variant="primary" onClick={() => onOpenChange(false)}>
            {text('Keep exploring the demo')}
          </ActionButton>
        </div>
      ) : (
        <form className="demo-launch-signup" onSubmit={subscribe}>
          <p>{text('Leave your email to hear when you can save and publish your own website.')}</p>
          <label htmlFor="demo-launch-email">
            {text('Email address')}
            <Input id="demo-launch-email" name="email" type="email" autoComplete="email" maxLength={254}
              value={email} onChange={(event) => setEmail(event.target.value)} required disabled={status === 'sending'} />
          </label>
          <label className="demo-launch-consent">
            <input name="consent" type="checkbox" checked={consent}
              onChange={(event) => setConsent(event.target.checked)} required disabled={status === 'sending'} />
            <span>{copy('Email me launch news about {cloud}.')}</span>
          </label>
          {!signupUrl && <p role="status">{text('The launch list is not available yet. Please check back soon.')}</p>}
          {error && <p className="demo-launch-error" role="alert">{error}</p>}
          <ActionButton type="submit" variant="primary" disabled={status === 'sending' || !signupUrl}>
            {status === 'sending' ? text('Joining…') : text('Join the launch list')}
          </ActionButton>
        </form>
      )}
    </ModalDialog>
  );
}
