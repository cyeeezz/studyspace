// Avatar initials: first and last name initials from the profile display name, else the email's first letter.
export function initialsFor(name?: string | null, email?: string | null) {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean);
  const letters = words.length ? [words[0], words.length > 1 ? words.at(-1)! : ''].map(word => Array.from(word)[0] ?? '').join('') : Array.from(email?.trim() ?? '')[0] ?? '';
  return letters.toLocaleUpperCase('en-GB') || '?';
}
