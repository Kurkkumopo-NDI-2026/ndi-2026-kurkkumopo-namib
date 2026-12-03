export function greet(name: string): string {
  const trimmed = name.trim();
  return trimmed ? `Bonjour ${trimmed} !` : "Bonjour !";
}
