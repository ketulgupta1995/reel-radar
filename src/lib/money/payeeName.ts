// A payee's name as words to compare: lower case, letters and digits only. In its own file (no "use client") because the
// server's bill reminder matches payments too.
export const normalizeName = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
