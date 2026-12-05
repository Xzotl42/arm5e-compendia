/**
 * The `@ArsBook` enricher: a page citation that links to the book it cites, when that book is installed as
 * a journal compendium.
 *
 * Syntax (the label in braces is optional):
 * - `@ArsBook[<book>]{Label}`: the book (its JournalEntry).
 * - `@ArsBook[<book>.<pageId>]{Label}`: a specific page page in the book.
 * - `@ArsBook[<book>.<pageId>#<heading> p=41]{Label}`: a heading on that page, on printed page 41.
 * - `... alt=<book>.<pageId>#<heading>`: a book to fall back to (Example: ArM5 and the Definitive Edition).
 * - `... title="Ars Magica Fifth Edition"`: the book's title, shown when the book isn't installed.
 *
 * The books are not part of this module. Book modules will include a set of flags in its module.json:
 *
 *     "flags": { "arm5e-books": { "pack": "books", "books": { "<book>": { "title": "...", "entry": "<JournalEntry id>" } } } }
 *
 * so a link is resolved when the text is shown:
 * - book installed: a normal Foundry content link (a click opens the page and scrolls to the heading);
 * - not installed, but the fallback is: a link to the fallback, with a tooltip calling it out;
 * - neither: plain text (the label, else the title and printed page), with a tooltip citing book and page.
 */

const ENRICHER_ID = "arm5e-books-ars-book";
const FLAG = "arm5e-books";
// A book id, optionally "." and a 16-character page id, optionally "#" and a heading slug.
const TARGET = /^([^.#\s]+)(?:\.([A-Za-z0-9]{16}))?(?:#(\S+))?$/;
const OPTION = /(\w+)=(?:"([^"]*)"|(\S+))/g;

export class ArsBook {
  static #installed = null;

  /**
   * Registers the enricher with Foundry, replacing a copy registered by an older book module.
   */
  static register() {
    const enrichers = CONFIG.TextEditor.enrichers;
    const old = enrichers.findIndex((e) => e.id === ENRICHER_ID);
    if (old !== -1) enrichers.splice(old, 1);
    enrichers.push({
      id: ENRICHER_ID,
      pattern: /@ArsBook\[([^\]]+)\](?:\{([^}]+)\})?/g,
      enricher: (match) => ArsBook.#enrich(match),
    });
  }

  /**
   * Books in active modules: book id -> where it is. The first active module that lists a book wins.
   * Modules can't change without a reload, so this is cached.
   * @returns {Map<string, {module: string, pack: string, entry: string, title: string}>}
   */
  static get installed() {
    if (!ArsBook.#installed) {
      ArsBook.#installed = new Map();
      for (const module of game.modules) {
        const flags = module.active && module.flags?.[FLAG];
        const books = flags?.books;
        if (!books || Array.isArray(books)) continue;
        for (const [book, { title, entry }] of Object.entries(books)) {
          if (!entry || ArsBook.#installed.has(book)) continue;
          ArsBook.#installed.set(book, {
            module: module.id,
            pack: flags.pack ?? "books",
            entry,
            title: title ?? book,
          });
        }
      }
    }
    return ArsBook.#installed;
  }

  /**
   * Parses the text between the brackets: a target, then `key=value` options (`p`, `alt`, `title`).
   * @param {string} raw Text inside the brackets.
   * @returns {{target: object|null, printed: string|null, alt: object|null, title: string|null}}
   */
  static parse(raw) {
    const text = raw.trim();
    const first = text.split(/\s+/, 1)[0];
    const options = {};
    for (const [, key, quoted, bare] of text
      .slice(first.length)
      .matchAll(OPTION)) {
      options[key] = quoted ?? bare;
    }
    return {
      target: ArsBook.#target(first),
      printed: options.p ?? null,
      alt: options.alt ? ArsBook.#target(options.alt) : null,
      title: options.title ?? null,
    };
  }

  static #target(text) {
    const m = text?.match(TARGET);
    return m ? { book: m[1], page: m[2] ?? null, anchor: m[3] ?? null } : null;
  }

  /**
   * UUID of a target in an installed module, without the heading.
   * @param {{book: string, page: string|null}|null} target
   * @returns {string|null} The JournalEntry or JournalEntryPage UUID, or null when the book isn't installed.
   */
  static uuid(target) {
    const where = target && ArsBook.installed.get(target.book);
    if (!where) return null;
    const page = target.page ? `.JournalEntryPage.${target.page}` : "";
    return `Compendium.${where.module}.${where.pack}.JournalEntry.${where.entry}${page}`;
  }

  static async #enrich(match) {
    const { target, printed, alt, title } = ArsBook.parse(match[1]);
    const label = match[2] ?? null;
    const name = (t) =>
      ArsBook.installed.get(t?.book)?.title ??
      (t === target ? title : null) ??
      t?.book;
    let missing = false;

    for (const t of [target, alt]) {
      const uuid = ArsBook.uuid(t);
      if (!uuid) continue;
      const doc = await fromUuid(uuid);
      if (!doc) {
        missing = true;
        continue;
      }
      const a = doc.toAnchor({
        name: label ?? undefined,
        dataset: { hash: t.anchor ?? undefined },
      });
      if (t !== target) {
        a.classList.add("ars-book-fallback");
        a.dataset.tooltip = `${name(target)} isn't installed: showing ${name(t)}`;
      }
      return a;
    }

    const cite = [name(target), printed ? `p. ${printed}` : null]
      .filter(Boolean)
      .join(", ");
    const span = document.createElement("span");
    span.classList.add("ars-book-ref", "unavailable");
    span.dataset.tooltip = `${cite} (${missing ? "not found" : "not installed"})`;
    span.textContent = label ?? cite;
    return span;
  }
}
