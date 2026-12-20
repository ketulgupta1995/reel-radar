// Book files stored online, shared by the route and the browser (pure; no "use client"). A file is kept
// as docs "bookfile-<book id>-<n>", one per piece of at most PART_BYTES (Vercel caps a request and a
// response at 4.5 MB, and base64 in the doc adds a third). A book's id is the start of its file's
// SHA-256 and the pieces never change, so a device fetches each one at most once.

export const PART_BYTES = 1_500_000;
export const MAX_BOOK_BYTES = 50_000_000; // the same as MAX_EPUB_BYTES
export const MAX_PARTS = Math.ceil(MAX_BOOK_BYTES / PART_BYTES); // 34
export const BOOK_FILE_ID = /^[0-9a-f]{16}$/;

export const partsOf = (bytes: number) => Math.max(1, Math.ceil(bytes / PART_BYTES));
export const partKey = (id: string, n: number) => `bookfile-${id}-${n}`;
export const partUrl = (id: string, n: number) => `/api/books/files/${id}/${n}`;
export const fileUrl = (id: string) => `/api/books/files/${id}`;
