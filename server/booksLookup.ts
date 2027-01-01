/** Open Library lookups for the reading list. Works without AI. */
import { HttpError } from './util.js';

export function openLibraryBase(): string {
  return (process.env.OPEN_LIBRARY_BASE_URL || 'https://openlibrary.org').replace(/\/+$/, '');
}

export function openLibraryCoversBase(): string {
  return (process.env.OPEN_LIBRARY_COVERS_URL || 'https://covers.openlibrary.org').replace(/\/+$/, '');
}

export interface BookLookupResult {
  key: string;
  title: string;
  author: string;
  coverUrl: string;
  isbn: string;
  publishYear: number | null;
  publisher: string;
  pages: number | null;
}

function isbnFromQuery(q: string): string {
  const digits = q.replace(/[\s-]/g, '');
  if (/^(97[89])?\d{9}[\dXx]$/.test(digits)) return digits.toUpperCase();
  return '';
}

export async function lookupBooks(query: string, fetchImpl: typeof fetch = fetch): Promise<BookLookupResult[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const isbn = isbnFromQuery(q);
  const url = isbn
    ? `${openLibraryBase()}/search.json?q=isbn%3A${encodeURIComponent(isbn)}&limit=6&fields=key,title,author_name,first_publish_year,cover_i,isbn,publisher,number_of_pages_median`
    : `${openLibraryBase()}/search.json?q=${encodeURIComponent(q)}&limit=6&fields=key,title,author_name,first_publish_year,cover_i,isbn,publisher,number_of_pages_median`;
  let resp: Response;
  try {
    resp = await fetchImpl(url, { headers: { Accept: 'application/json', 'User-Agent': 'LittleHome/1.0 (personal reading list)' }, signal: AbortSignal.timeout(9000) });
  } catch {
    throw new HttpError(502, 'Open Library could not be reached. You can still enter the book details by hand.');
  }
  if (!resp.ok) throw new HttpError(502, `Open Library answered ${resp.status}. Try again later or enter details by hand.`);
  let data: { docs?: Record<string, unknown>[] };
  try {
    data = (await resp.json()) as typeof data;
  } catch {
    throw new HttpError(502, 'Open Library returned an unexpected answer. Try again later.');
  }
  const docs = Array.isArray(data.docs) ? data.docs : [];
  const results: BookLookupResult[] = [];
  for (const d of docs) {
    if (typeof d.key !== 'string' || typeof d.title !== 'string') continue;
    const authors = Array.isArray(d.author_name) ? d.author_name.filter((a): a is string => typeof a === 'string') : [];
    const isbns = Array.isArray(d.isbn) ? d.isbn.filter((x): x is string => typeof x === 'string') : [];
    const publishers = Array.isArray(d.publisher) ? d.publisher.filter((x): x is string => typeof x === 'string') : [];
    const coverId = typeof d.cover_i === 'number' ? d.cover_i : null;
    const chosenIsbn = isbn && isbns.includes(isbn) ? isbn : (isbns.find((x) => x.length === 13) ?? isbns[0] ?? isbn ?? '');
    results.push({
      key: d.key,
      title: d.title,
      author: authors.slice(0, 3).join(', '),
      coverUrl: coverId ? `${openLibraryCoversBase()}/b/id/${coverId}-M.jpg` : '',
      isbn: chosenIsbn ?? '',
      publishYear: typeof d.first_publish_year === 'number' ? d.first_publish_year : null,
      publisher: publishers[0] ?? '',
      pages: typeof d.number_of_pages_median === 'number' ? d.number_of_pages_median : null,
    });
  }
  return results.slice(0, 6);
}

export interface BookLookupDetail {
  description: string;
  coverUrl: string;
  publishYear: number | null;
  isbn: string;
  title: string;
  author: string;
  publisher: string;
  pages: number | null;
}

function descriptionText(raw: unknown): string {
  if (typeof raw === 'string') return raw;
  if (raw && typeof raw === 'object' && typeof (raw as { value?: unknown }).value === 'string') return (raw as { value: string }).value;
  return '';
}

/** Fetch the work description (and a larger cover) for one selected search result. */
export async function lookupBookDetail(key: string, fetchImpl: typeof fetch = fetch): Promise<Partial<BookLookupDetail>> {
  if (!/^\/works\/OL[0-9A-Za-z]+W$/.test(key) && !/^\/books\/OL[0-9A-Za-z]+M$/.test(key)) {
    throw new HttpError(400, 'Unknown Open Library key');
  }
  let resp: Response;
  try {
    resp = await fetchImpl(`${openLibraryBase()}${key}.json`, { headers: { Accept: 'application/json', 'User-Agent': 'LittleHome/1.0 (personal reading list)' }, signal: AbortSignal.timeout(9000) });
  } catch {
    throw new HttpError(502, 'Open Library could not be reached.');
  }
  if (!resp.ok) throw new HttpError(502, `Open Library answered ${resp.status}.`);
  let data: Record<string, unknown>;
  try {
    data = (await resp.json()) as Record<string, unknown>;
  } catch {
    throw new HttpError(502, 'Open Library returned an unexpected answer.');
  }
  const covers = Array.isArray(data.covers) ? data.covers.filter((c): c is number => typeof c === 'number') : [];
  const out: Partial<BookLookupDetail> = {
    description: descriptionText(data.description),
    publishYear: typeof data.first_publish_year === 'number' ? data.first_publish_year : null,
  };
  if (covers[0]) out.coverUrl = `${openLibraryCoversBase()}/b/id/${covers[0]}-M.jpg`;
  if (typeof data.title === 'string') out.title = data.title;
  return out;
}

export async function lookupIsbn(isbn: string, fetchImpl: typeof fetch = fetch): Promise<Partial<BookLookupDetail>> {
  return lookupBookDetail(`/isbn/${isbn.replace(/[\s-]/g, '')}`, fetchImpl).catch(() => ({}));
}
