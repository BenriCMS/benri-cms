import { useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useI18n } from '../../i18n';
import { ActionButton } from '../ui/primitives';
import DemoLaunchSignup from './DemoLaunchSignup';
import './DemoNotice.css';

export default function DemoNotice() {
  const { demo } = useAuth();
  const { text } = useI18n();
  const [signupOpen, setSignupOpen] = useState(false);
  if (!demo) return null;
  const cloudName = demo.cloud_name || 'BenriCMS Cloud';
  return (
    <>
      <aside className="demo-notice" role="note">
        <div className="demo-notice-copy">
          <strong>{text('This is a demo. Play with the editor!')}</strong>
          <span>{text("Changes to this page won't be saved.")}</span>
          <span className="demo-cloud-info">
            {text('Coming soon: save and publish your own website with {cloud}.').replace('{cloud}', cloudName)}
          </span>
        </div>
        <div className="demo-notice-actions">
          <ActionButton variant="primary" size="sm" onClick={() => setSignupOpen(true)}>
            {text('Get launch updates')}
          </ActionButton>
          <a href={demo.home_url} data-slot="button" data-variant="secondary" data-size="sm">
            ← {text('Back to BenriCMS')}
          </a>
        </div>
      </aside>
      <DemoLaunchSignup isOpen={signupOpen} onOpenChange={setSignupOpen}
        cloudName={cloudName} signupUrl={demo.signup_url} />
    </>
  );
}
