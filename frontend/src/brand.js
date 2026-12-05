export function formatBrandText(text) {
  if (typeof text !== 'string') return text;
  return text.replace(/(https?:\/\/[^\s<>)]+)|\bFitBreak(?: Health)?\b/gi, (match, url) => url || 'VitaLab');
}
