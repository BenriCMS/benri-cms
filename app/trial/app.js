const language = (() => {
  try {
    const saved = localStorage.getItem('benri.trial.language');
    return saved === 'en' || saved === 'pl' ? saved : (navigator.language.startsWith('pl') ? 'pl' : 'en');
  }
  catch { return navigator.language.startsWith('pl') ? 'pl' : 'en'; }
})();
const text = language === 'pl' ? {
  opening: 'Otwieramy Twój edytor…', detail: 'Za chwilę możesz zacząć zmieniać swoją stronę.',
  preparing: 'Przygotowujemy miejsce na Twoje pomysły…', retry: 'Spróbuj ponownie',
  failed: 'Nie udało się otworzyć edytora. Spróbuj ponownie.', capacity: 'Wszystkie miejsca są teraz zajęte. Spróbuj ponownie za chwilę.',
} : {
  opening: 'Opening your editor…', detail: 'You’ll be able to start changing your page in a moment.',
  preparing: 'Making room for your ideas…', retry: 'Try again',
  failed: 'We couldn’t open your editor. Please try again.', capacity: 'All spaces are in use. Please try again in a moment.',
};
document.documentElement.lang = language;
document.querySelector('#heading').textContent = text.opening;
document.querySelector('#status').textContent = text.detail;
document.querySelector('#retry').textContent = text.retry;
let busy = false;
async function openEditor() {
  if (busy) return;
  busy = true;
  document.querySelector('#retry').hidden = true;
  try {
    // This is the only action: create or recover the visitor's workspace and
    // receive a short-lived sign-in handoff. No credentials enter the browser.
    let response = await fetch('/api/trial', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({language})});
    if (!response.ok) throw new Error(response.status === 429 ? text.capacity : text.failed);
    let state = await response.json();
    while (state.state === 'creating') {
      document.querySelector('#status').textContent = text.preparing;
      await new Promise(resolve => setTimeout(resolve, 750));
      response = await fetch('/api/trial');
      if (!response.ok) throw new Error(text.failed);
      state = await response.json();
    }
    if (state.state === 'ready') {
      if (!state.editor_url) {
        response = await fetch('/api/trial', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({language})});
        if (!response.ok) throw new Error(text.failed);
        state = await response.json();
      }
      if (!state.editor_url) throw new Error(text.failed);
      location.replace(state.editor_url);
      return;
    }
    throw new Error(text.failed);
  } catch (error) {
    document.querySelector('#status').textContent = error.message || text.failed;
    document.querySelector('#retry').hidden = false;
  } finally { busy = false; }
}
document.querySelector('#retry').addEventListener('click', openEditor);
openEditor();
