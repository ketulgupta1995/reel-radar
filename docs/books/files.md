# books: files

What each file is for, where its name doesn't say it. Not a full list: use CodeGraph to find code.

## Logic (`src/lib/books/`)

- **booksDoc.ts**: The synced `books` doc: library entries and places, with removal markers; merge, save/commit position, useBooksSync() ("use client")
- **books.ts**: Books on this device: EPUB and PDF files (IndexedDB), addBook()/addUpload(), removeBook(), purgeRemoved(), openBook(), the online copy (uploadBookFile, fetchBookFile, storeMissingFiles), voice prefs (Phonon model, voice, speed) ("use client")
- **epub.ts**: EPUB reader: chapters of sentences with their paragraphs, headings and notes and pictures, chapters from the file's contents list, DRM and invalid-file errors (jszip loaded on demand); epubCover() (EPUB 3 cover-image or EPUB 2 meta cover; JPEG/PNG/WebP/GIF only, no SVG, at most MAX_COVER_BYTES)
- **bookCovers.ts**: Library covers: coverOf(id) reads the cover from the file on this device once and keeps {type, data} or "none" in IndexedDB `book-covers` (never synced, no database writes); tileHue(title) for drawn tiles; artworkOf(id, title) for the lock screen: the cover, else a 512 px tile drawn on an OffscreenCanvas, else null ("use client")
- **pdfText.ts**: Tidies PDF text: drops running headers, footers and page numbers, joins lines into paragraphs, rejoins hyphenated words (pure)
- **epubFile.ts**: Opens an EPUB (zip, DRM check, package file, reading order) and resolves its links; epubContents.ts reads its contents list (EPUB 3 nav, else NCX); epubText.ts a file's paragraphs, headings, note numbers and notes
- **epubOld.ts, bookPlaces.ts**: The sentence numbering used before 2026-12-22 (frozen, don't improve it) and placeMover(), which finds an old place in the new one
- **paragraphs.ts, wavSilence.ts**: A chapter's sentences grouped into paragraphs, the pause after each, and adding that silence to a WAV clip
- **pdf.ts**: PDF reader: isPdf() sniffs the bytes, parsePdf() returns the same ParsedBook as parseEpub (pdf.js loaded on demand); PdfError
- **bookParts.ts**: Book files stored online: piece size and count, doc keys, URLs (pure)
- **articleUrl.ts**: Article links (pure): cleanArticleUrl (http(s), no credentials, at most 2,000 characters), articleUrlIn (the first link in shared text), sharedTextIn (shared text worth reading aloud, without its links), isPrivateAddress
- **articles.ts**: Web articles in Books: readArticle (Readability), articleEpub (a one-chapter EPUB), addArticle, textArticle/addText (pasted text) ("use client")
- **pagePhotos.ts**: Photos of pages to text (tesseract.js, on the device): previewOf, openReader, readPages (one by one, stoppable), pageTexts (over pdfText), joinTexts, markDoubts, turnCrop ("use client")
- **feeds.ts**: Sites followed in Books: parseFeed (RSS, RSS 1.0, Atom), feedLinkIn, follow, checkFeeds, newPosts, letGo ("use client")
- **readingPrefs.ts**: The book page's display settings: text size, spacing, font, margins, page colour (`books-reading-v1`), per device
- **dictionary.ts**: Word meanings from the Free Dictionary API (dictionaryapi.dev, from the browser): wordsOf(), readDefinition(), lookUpWord()
- **bookMarks.ts**: Highlights, notes and bookmarks as Markdown (marksMarkdown, exportName; highlightsMarkdown for the Highlights tab, a section per book) (pure)
- **listeningStats.ts**: The Books stats: minutes today and over 7 days, hours in all, streak and best streak (days of at least 5 minutes), the last 14 days (pure)
- **listenClock.ts**: trackListening(audio): counts the time an <audio> element plays into the listening stats ("use client")
- **booksPlanner.ts**: Books' listening minutes as the Planner day-log item `books-listening` ("Listening", min), per device when linked ("use client")
- **bookProgress.ts**: bookProgress()/progressLabel(): "Chapter 7 of 22 · 32%" from a place and the chapter sizes (pure)
- **timeLeft.ts**: Time left at your speed (pure): bookTimeLeft (characters, `CHARS_PER_SECOND` 14 at 1×) for an open book, sizesTimeLeft (sentence counts, `SECONDS_PER_SENTENCE` 6) for the library, formatLeft ("45 min", "9 h 40")
- **sayings.ts**: Say it like (pure): applySayings (whole words, any case, longest first), sayingsKey, cleanSaying, `MAX_SAYINGS` 100, `MAX_SAYING` 60 characters
- **articleQueue.ts**: The article queue: articleQueue (unfinished articles, the order saved per device in `books-article-queue-v1`, then by `addedAt`), moveInQueue, nextInQueue ("use client")
- **sentences.ts**: splitSentences(): sentences for reading aloud (pure)
- **dialogue.ts**: splitDialogue() and quoteStarts(): narration and quoted speech, for the dialogue voice (pure)
- **sources.ts**: Types shared by the book catalogues: Found, SourceError, size and time limits (pure)
- **gutenberg.ts**: Gutenberg search (Gutendex through our route, raced against the OPDS feed from the browser), covers, download through our route
- **gutendex.ts**: toBooks(): Gutendex replies cut down to {id, title, author} (pure; used by api/books/gutendex)
- **openLibrary.ts**: lookUpBook()/readLookup(): the best Open Library match for words, and whether it should be free (95 years) (browser)
- **catalogue.ts**: searchCatalogue(): both sources at once, merged (a duplicate lends its cover), ranked (title matches first), with a note when one fails; matchesQuery (the library filter), explainNothingFound
- **librivox.ts**: LibriVox recordings: search and sections through our route, formatDuration()
- **voiceTest.ts**: Phonon voices and setups, PHONON_PATH/PHONON_CDN, `sortModelFiles` (pure; named after the removed voice test)
- **neuralVoices.ts**: Loads Phonon for the player (from the Hub or picked files), saveModelFiles/loadModelFiles, forgetOwnModel, deleteModels, storageUsed, voiceOnDevice (picked files, or Phonon's `phonon-tts-v1` cache has entries: the library's "Ready offline") ("use client")
- **standardEbooks.ts**: Standard Ebooks search and EPUB download, straight from the browser (reads their search page; no API)
- **player.ts**: Sentence player state machine (run ids ignore late end events), chunkSentence(), RATES and skipPlace() (a place moved n sentences, across chapters, stopping at the book's ends) (pure; tested in player.test.ts)
- **useMediaControls.ts**: The media session for the book page: lock screen / notification / car metadata (title, author, chapter, artwork) and play, pause, previous/next and seek handlers, set while a book is read aloud ("use client")
- **usePlayer.ts**: Reading hook: Phonon clips made ahead, played by one <audio> element; pause stops, play repeats the sentence; sayings applied to the spoken text (and in the clip key), setVolume (the sleep fade), preview(text) (Say it like's Hear it, on its own <audio>) ("use client")
