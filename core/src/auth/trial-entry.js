(async () => {
  const parameters = new URLSearchParams(location.hash.slice(1));
  const token = parameters.get('ticket');
  const language = parameters.get('language') === 'pl' ? 'pl' : 'en';
  history.replaceState(null, '', '/trial/enter');
  const status = document.querySelector('#status');
  document.documentElement.lang = language;
  status.textContent = language === 'pl' ? 'Otwieramy Twój edytor…' : 'Opening your editor…';
  try {
    const preferences = JSON.parse(localStorage.getItem('cms.admin-preferences.v1') || '{}');
    localStorage.setItem('cms.admin-preferences.v1', JSON.stringify({...preferences, language}));
  } catch { /* Optional preferences must not block authentication. */ }
  try {
    if (!token) throw new Error('Missing ticket');
    const response = await fetch('/api/auth/trial-entry', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ticket: token})});
    if (!response.ok) throw new Error('Expired ticket');
    const result = await response.json();
    location.replace(result.destination);
  } catch {
    status.textContent = language === 'pl' ? 'Wróć do Wypróbuj BenriCMS, aby kontynuować.' : 'Return to Try BenriCMS to continue.';
  }
})();
