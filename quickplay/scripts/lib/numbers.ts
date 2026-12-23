// Numbers as a person says them. The voice model reads digits badly, so they
// are written out before it sees them.
const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const ORDINAL: Record<string, string> = {one: 'first', two: 'second', three: 'third', five: 'fifth', eight: 'eighth', nine: 'ninth', twelve: 'twelfth'};

const words = (n: number): string => {
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : '');
  if (n < 1000) return `${ONES[Math.floor(n / 100)]} hundred${n % 100 ? ` ${words(n % 100)}` : ''}`;
  for (const [size, name] of [[1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']] as const) {
    if (n >= size) return `${words(Math.floor(n / size))} ${name}${n % size ? ` ${words(n % size)}` : ''}`;
  }
  return String(n);
};

const year = (n: number) => {
  if (n >= 2000 && n < 2010) return n === 2000 ? 'two thousand' : `two thousand ${ONES[n - 2000]}`;
  const [a, b] = [Math.floor(n / 100), n % 100];
  return b === 0 ? `${words(a)} hundred` : `${words(a)} ${b < 10 ? `oh ${ONES[b]}` : words(b)}`;
};

const ordinal = (n: number) => words(n).replace(/[a-z]+$/, (w) => ORDINAL[w] ?? (w.endsWith('y') ? `${w.slice(0, -1)}ieth` : `${w}th`));
const decade = (w: string) => (w.endsWith('y') ? `${w.slice(0, -1)}ies` : `${w}s`);

export const spellNumbers = (text: string) =>
  text
    .replace(/(\d),(?=\d{3})/g, '$1')
    .replace(/\$(\d+(?:\.\d+)?)( (?:thousand|million|billion))?/g, '$1$2 dollars')
    .replace(/(\d)%/g, '$1 percent')
    .replace(/\b(\d{2})(\d0)s\b/g, (_, a: string, b: string) => (b === '00' ? `${words(Number(a))} hundreds` : `${words(Number(a))} ${decade(words(Number(b)))}`))
    .replace(/\b(\d0)s\b/g, (_, d: string) => decade(words(Number(d))))
    .replace(/\b(\d+)(?:st|nd|rd|th)\b/g, (_, d: string) => ordinal(Number(d)))
    .replace(/\b(\d+)\.(\d+)\b/g, (_, a: string, b: string) => `${words(Number(a))} point ${[...b].map((c) => ONES[Number(c)]).join(' ')}`)
    .replace(/\b(1[1-9]\d\d|20\d\d)\b(?! (?:points|people|views|feet|miles|meters|dollars|million|billion))/g, (d) => year(Number(d)))
    .replace(/\d+/g, (d) => words(Number(d)));
