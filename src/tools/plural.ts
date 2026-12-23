/** A count with the word that goes with it: "1 message", "3 messages". */
export function plural(count: number, singular: string, plural: string): string {
  return `${String(count)} ${count === 1 ? singular : plural}`;
}
