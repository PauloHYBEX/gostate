const start = '<!-- gostate:qa-design:start -->';
const end = '<!-- gostate:qa-design:end -->';

/** Keep free-form notes while replacing the active generated design, not appending history. */
export function replaceGuidedDescription(existing: string, design: string): string {
  const notes = existing.replace(/<!-- gostate:qa-design:start -->[\s\S]*?<!-- gostate:qa-design:end -->/g, '').trim();
  return [notes, `${start}\n${design}\n${end}`].filter(Boolean).join('\n\n');
}
