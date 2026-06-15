export function formatCredits(count: number): string {
  const safe = Math.max(0, Math.round(count));
  return safe === 1 ? "1 credit" : `${safe} credits`;
}

export function formatCreditLabel(count: number): string {
  const safe = Math.max(0, Math.round(count));
  return safe === 1 ? "credit" : "credits";
}
