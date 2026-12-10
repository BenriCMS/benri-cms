// Page data, shared settings, and a pending save must belong to the same load.
// A boolean mounted flag cannot distinguish two pages in the same editor.
export function createPageLoadScope() {
  let revision = 0;
  const capture = () => {
    const captured = revision;
    return { isCurrent: () => captured === revision };
  };
  return {
    capture,
    begin: () => {
      revision += 1;
      return capture();
    },
  };
}
