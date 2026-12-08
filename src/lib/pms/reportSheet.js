// The branded report sheet (owner, 2026-11-12: "a nicely styled report
// export ... with our logos and nice looking tables ... for all reports").
//
// Two halves, both plain functions so they can be tested on their own:
//   readTables / readFigures / readTotals - read what a report shows on the
//     screen, from its own rendered tables, so the sheet can never disagree
//     with the page (the same cells, the same order, the same totals);
//   buildReportSheet - lays that out as a printable A4 document: the branch's
//     logo on its brand's dark band, the report's name, place and dates, the
//     key figures, the tables, and the group's three marks at the foot.
// The document is printed through lib/pms/print.js, where "Save as PDF" in
// the print window makes the file - and on a phone, lib/pms/pdf.js makes the
// PDF itself.

const escapeHtml = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// Text as it reads on the screen: innerText keeps a cell's line breaks (a
// figure with a note under it) and leaves out what is hidden; the (i) tips are
// icons, so they bring no text. Runs of spaces collapse, line breaks stay.
const textOf = (el) =>
  String(el?.innerText ?? el?.textContent ?? "")
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");

// A heading's own words, without a link in it (the Flash Report's "View log"
// under each column title).
const headText = (th) => {
  const links = new Set([...th.querySelectorAll("a[href]")].map(textOf).filter(Boolean));
  return textOf(th)
    .split("\n")
    .filter((line) => !links.has(line))
    .join("\n");
};

// Columns that are controls, not data: a row's buttons and links.
const SKIPPED_HEADINGS = /^(actions?|)$/i;

const alignOf = (cell) => {
  const a = (typeof window !== "undefined" && window.getComputedStyle(cell).textAlign) || "";
  return a === "right" || a === "end" ? "right" : a === "center" ? "center" : "left";
};

// Red text on the screen (a refund, a shortfall) stays red on the sheet.
const isRed = (cell) => {
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(window.getComputedStyle(cell).color || "");
  return Boolean(m) && Number(m[1]) > 150 && Number(m[2]) < 110 && Number(m[3]) < 110;
};

const isBold = (el) => Number.parseInt(window.getComputedStyle(el).fontWeight, 10) >= 600;

// The heading a table sits under, inside `within`: the nearest h2-h4 before
// it, walking out one wrapper at a time (By Staff's three tables each sit
// under their own h3).
function headingFor(tableEl, within, depth = Infinity) {
  let node = tableEl;
  for (let level = 0; node && node !== within && level < depth; level += 1) {
    let prev = node.previousElementSibling;
    while (prev) {
      const h = prev.matches("h2, h3, h4") ? prev : prev.querySelector("h2, h3, h4");
      if (h) return textOf(h);
      prev = prev.previousElementSibling;
    }
    node = node.parentElement;
  }
  return "";
}

/** The heading just above an element on the page (a few wrappers out at most). */
export const headingNear = (el) => (el ? headingFor(el, document.body, 4) : "");

/** One rendered <table> as { columns, rows }, without its control columns. */
export function readTable(tableEl) {
  const headRows = [...tableEl.querySelectorAll(":scope > thead > tr")];
  const headRow = headRows[headRows.length - 1];
  const columns = [];
  const skipped = new Set();
  let index = 0;
  for (const th of headRow ? [...headRow.cells] : []) {
    const label = headText(th);
    const span = th.colSpan || 1;
    for (let i = 0; i < span; i += 1) {
      if (SKIPPED_HEADINGS.test(label)) skipped.add(index + i);
      else if (i === 0) columns.push({ label, align: alignOf(th), span });
    }
    index += span;
  }
  const readRow = (tr, foot) => {
    let at = 0;
    const cells = [];
    for (const td of tr.cells) {
      const span = td.colSpan || 1;
      const kept = Array.from({ length: span }, (_, i) => at + i).filter((i) => !skipped.has(i)).length;
      // data-tone="good" / "bad": a cell the screen shades green or red to
      // be scanned at a glance (Attended / Missed) is shaded on the sheet too.
      if (kept > 0) cells.push({ text: textOf(td), align: alignOf(td), span: kept, red: isRed(td), tone: td.getAttribute?.("data-tone") || null });
      at += span;
    }
    return { cells, strong: foot || isBold(tr) };
  };
  const rows = [...tableEl.querySelectorAll(":scope > tbody > tr")].map((tr) => readRow(tr, false));
  const foot = [...tableEl.querySelectorAll(":scope > tfoot > tr")].map((tr) => readRow(tr, true));
  // A table paged by the server shows one page; its card names the loader
  // that fetches every row instead (TableCard's report.load).
  const loadId = tableEl.closest("[data-report-load]")?.getAttribute("data-report-load") || null;
  return { columns, rows: [...rows, ...foot].filter((r) => r.cells.length > 0), loadId };
}

/**
 * Plain data as a sheet table: { columns: [label], rows: [[value]], right:
 * [labels of right-aligned columns] } - for a loader's rows.
 */
export function dataTable({ columns, rows, right = [] }) {
  const align = (label) => (right.includes(label) ? "right" : "left");
  return {
    columns: columns.map((label) => ({ label, align: align(label), span: 1 })),
    // A value may be { text, tone: "good" | "bad" } for a shaded cell.
    rows: rows.map((r) => ({
      strong: false,
      cells: r.map((v, i) => {
        const shaded = v && typeof v === "object";
        return { text: String((shaded ? v.text : v) ?? "").trim() || "-", align: align(columns[i]), span: 1, red: false, tone: shaded ? v.tone || null : null };
      }),
    })),
  };
}

const outerTables = (el) => [...el.querySelectorAll("table")].filter((t) => !t.parentElement.closest("table"));

// A ReportSection (data-report-section): its tables, each under its own
// heading or the section's title, with the section's totals after the last;
// one with no table (Room Status, Notes, Grand Total) brings its text instead.
function readSection(el) {
  const title = el.getAttribute("data-report-title") || "";
  const totals = readTotals(el);
  const figures = readFigures(el, true);
  // Notes beside a table (the Accommodation report's guest notes) mark
  // themselves data-report-note.
  const notes = [...el.querySelectorAll("[data-report-note]")].map(textOf).filter(Boolean).join("\n");
  const tables = outerTables(el).map((t) => {
    const sub = headingFor(t, el);
    return { heading: sub && title && sub !== title ? `${title} - ${sub}` : sub || title, ...readTable(t), totals: [], note: "", figures: [] };
  });
  if (tables.length) {
    Object.assign(tables[tables.length - 1], { totals, note: notes });
    tables[0].figures = figures;
    return tables;
  }
  const body = el.querySelector("[data-report-body]");
  const note = totals.length || figures.length ? notes : textOf(body);
  return [{ heading: title, columns: [], rows: [], totals, note, figures }];
}

/**
 * Everything to put on the sheet from `root`, in the page's order: each
 * ReportSection in it, and each table that isn't in one.
 */
// `leaveOut`: the optional tables (TableCard `optional`, marked
// data-report-optional) the person chose not to print with the full report.
export function readSections(root, leaveOut = []) {
  if (root.matches("[data-report-section]")) return readSection(root);
  const left = (n) => leaveOut.includes(n.closest("[data-report-optional]")?.getAttribute("data-report-optional"));
  return [...root.querySelectorAll("[data-report-section], table")]
    .filter((n) => !n.parentElement.closest("[data-report-section]") && !(n.tagName === "TABLE" && n.parentElement.closest("table")) && !left(n))
    .flatMap((n) => (n.tagName === "TABLE" ? [{ heading: headingFor(n, root), ...readTable(n), totals: [], note: "", figures: [] }] : readSection(n)));
}

/** The figures a report leads with - SummaryCard / StatTile mark theirs. */
// `inSections`: false leaves out figures that belong to a section of their
// own (the Bar Stock report's Daily Totals), which readSection takes.
export function readFigures(root, inSections = false) {
  if (!root) return [];
  return [...root.querySelectorAll("[data-report-figure]")]
    .filter((el) => inSections || !el.closest("[data-report-section]"))
    .map((el) => ({
    label: textOf(el.querySelector('[data-figure-part="label"]')),
    value: textOf(el.querySelector('[data-figure-part="value"]')),
    sub: textOf(el.querySelector('[data-figure-part="sub"]')),
  }));
}

/** The totals under a section's table (TotalLine marks its parts). */
export function readTotals(root) {
  if (!root) return [];
  return [...root.querySelectorAll("[data-report-total]")].map((el) => ({
    label: textOf(el.querySelector('[data-total-part="label"]')),
    value: textOf(el.querySelector('[data-total-part="value"]')),
    note: textOf(el.querySelector('[data-total-part="note"]')),
  }));
}

// ------------------------------------------------------------- the sheet

const lines = (text) => escapeHtml(text).replace(/\n/g, "<br>");

// The page's text width, in px (A4 landscape less its 12mm margins: 273mm),
// and the width of one character (on the generous side, so a one-line value
// never spills) and a cell's padding at each type size.
const PAGE_PX = 1032;
// Text is measured in "units" (units()), about one lowercase letter each;
// measured in Chrome, a unit is at most 5.7px at 8pt and 6.4px at 9pt.
const CHAR_PX = { normal: 6.4, dense: 5.7 };
// Capitals, digits and wide letters take more room than a lowercase
// letter; i, l, punctuation and spaces less.
const units = (text) => {
  let u = 0;
  for (const c of String(text ?? "")) u += /[A-Z0-9₦mwMW@%]/.test(c) ? 1.2 : /[il.,:;'| ()\-]/.test(c) ? 0.5 : 1;
  return Math.ceil(u);
};
const PAD_PX = { normal: 18, dense: 14 };
// A column whose longest value is up to this many characters stays on one
// line if the page has room; longer text wraps inside a column WRAP_MIN to
// WRAP_MAX characters wide.
const ONE_LINE_MAX = 36;
const WRAP_MIN = 18;
const WRAP_MAX = 34;
// A table too wide for the page is drawn no smaller than this, unless its
// longest words alone need more room.
const MIN_SCALE = 0.8;

/**
 * How wide each column is (owner, 2026-11-30: a stay like "Dec 1 - Dec 3,
 * 2026 (2 nights)" wrapped a word to a line in a narrow column, making every
 * row five lines tall). The browser's own table sizing gives the spare room
 * to the columns with the most text and squeezes the rest to their longest
 * word, so the sheet sets every column's width itself, from its longest
 * value:
 * - short columns (dates, amounts, names, a stay) stay on one line;
 * - a column of long text (special requests, notes) wraps, in a column at
 *   least WRAP_MIN characters wide - never a word per line;
 * - when that is wider than the page, the longest short column wraps next,
 *   onto two lines (never narrower than its longest word), and so on until
 *   the table fits;
 * - room left over widens the long-text columns, so they take fewer lines.
 * Returns { fits, cols: [{ oneLine, px }] }. `fits` is false when even that
 * is too wide (the Manifest's eighteen columns): every column then wraps,
 * never narrower than its longest word, and the table is let run wider than
 * the page - up to 1/MIN_SCALE of it - for the whole sheet to be drawn
 * smaller to fit (lib/pms/pdf.js, lib/pms/print.js). Squeezing it into the
 * page instead cut words in two and ran amounts into each other (owner,
 * 2026-12-03: the Manifest "looks horrible").
 */
export function columnWidths(section, dense = false) {
  const n = section.columns.length;
  const longest = Array(n).fill(0);
  const word = Array(n).fill(0);
  // Words break at spaces and after a hyphen ("WB-7K2Q9" can split there,
  // so a hyphenated word counts whole: a code should stay in one piece).
  const words = (text) => String(text ?? "").split(/\s+/).map(units);
  section.columns.forEach((c, i) => {
    // A heading wraps between its words, so only its longest word counts -
    // wider, as headings are capitals spaced out.
    if (c.span === 1) longest[i] = word[i] = Math.ceil(Math.max(0, ...words(c.label)) * 1.1);
  });
  for (const r of section.rows) {
    if (typeof r === "string" || r.cells.length !== n || r.cells.some((c) => c.span !== 1)) continue;
    r.cells.forEach((c, i) => {
      longest[i] = Math.max(longest[i], ...String(c.text ?? "").split("\n").map(units));
      word[i] = Math.max(word[i], ...words(c.text));
    });
  }
  const ch = dense ? CHAR_PX.dense : CHAR_PX.normal;
  const pad = dense ? PAD_PX.dense : PAD_PX.normal;
  const cols = longest.map((len, i) => {
    const long = len > ONE_LINE_MAX;
    return { len, long, oneLine: !long, chars: long ? Math.max(WRAP_MIN, word[i]) : len };
  });
  const width = () => cols.reduce((s, c) => s + pad + ch * c.chars, 0);
  // Too wide: the longest one-line column wraps, onto two lines.
  while (width() > PAGE_PX) {
    const next = cols.filter((c) => c.oneLine && c.len >= 12).sort((a, b) => b.len - a.len)[0];
    if (!next) break;
    next.oneLine = false;
    next.chars = Math.max(Math.ceil(next.len / 2) + 1, word[cols.indexOf(next)]);
  }
  // Room to spare: the long-text columns widen, a character at a time each.
  const long = cols.filter((c) => c.long);
  while (long.length && width() + ch * long.length <= PAGE_PX) {
    const growing = long.filter((c) => c.chars < Math.min(WRAP_MAX, c.len));
    if (!growing.length) break;
    growing.forEach((c) => (c.chars += 1));
  }
  const fits = width() <= PAGE_PX;
  if (!fits) {
    // Each column gets its longest word (so no word is cut in two), and
    // the room left is shared by how much more each one wanted.
    const wanted = cols.map((c) => c.chars);
    const wantedPx = width();
    cols.forEach((c, i) => (c.chars = word[i]));
    const target = Math.max(width(), Math.min(wantedPx, PAGE_PX / MIN_SCALE));
    const spare = (target - width()) / ch;
    const more = wanted.map((w, i) => Math.max(0, w - word[i]));
    const moreTotal = more.reduce((s, m) => s + m, 0);
    if (spare > 0 && moreTotal > 0) cols.forEach((c, i) => (c.chars += (spare * more[i]) / moreTotal));
  }
  return { fits, cols: cols.map((c) => ({ oneLine: fits && c.oneLine, px: Math.round(pad + ch * c.chars) })) };
}

const MONTH_DAY_YEAR = /\b((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d{1,2}), (\d{4})\b/g;

/**
 * The second way a sheet saves room (owner, 2026-11-30: "cut down the text
 * while retaining the core data"): when every date in a table is in the one
 * year the sheet's period already names, the cells leave it out - "Nov 30,
 * 9:12 PM", "Dec 1 - Dec 3 (2 nights)". A table that crosses into another
 * year, or a sheet with no period, keeps every year.
 */
export function withoutSharedYear(section, period) {
  const years = new Set();
  for (const r of section.rows) {
    if (typeof r === "string") continue;
    for (const c of r.cells) for (const m of c.text.matchAll(MONTH_DAY_YEAR)) years.add(m[2]);
  }
  const [year] = years;
  if (years.size !== 1 || !String(period || "").includes(year)) return section;
  return {
    ...section,
    rows: section.rows.map((r) =>
      typeof r === "string" ? r : { ...r, cells: r.cells.map((c) => ({ ...c, text: c.text.replace(MONTH_DAY_YEAR, "$1") })) },
    ),
  };
}

// Free text: special requests, notes, reasons.
const FREE_TEXT = 60;

/**
 * The third way (owner, 2026-11-30): when a table is too wide for the page,
 * a column of free text (a value over FREE_TEXT characters - special
 * requests, notes) leaves the row and is printed under it, across the full
 * width, "Special Requests: ...". The other columns get the room back, and
 * the note reads as a sentence, not a word a line. Nothing is dropped: a
 * row with nothing in that column simply has no line under it.
 */
export function freeTextBelow(section, dense = false) {
  const fits = columnWidths(section, dense).fits;
  if (!section.columns.every((c) => c.span === 1)) return { section, below: [] };
  // A small table that fits keeps its note column (two or three columns read
  // fine). A wide sheet — the Booking attendance sheet, eleven columns — gets
  // its long note moved under the row even when the widths technically fit:
  // on a printed page the last column was being clipped at the right edge
  // (owner, 2026-12-08: "the special request column content was cut off").
  if (fits && section.columns.length < 8) return { section, below: [] };
  const n = section.columns.length;
  const full = (r) => typeof r !== "string" && r.cells.length === n && r.cells.every((c) => c.span === 1);
  const below = section.columns
    .map((c, i) => i)
    .filter((i) => section.rows.some((r) => full(r) && r.cells[i].text.length > FREE_TEXT));
  if (!below.length || below.length === n) return { section, below: [] };
  const keep = (cells) => cells.filter((_, i) => !below.includes(i));
  // A merged cell (a total, the "nothing here" line) spans only the columns kept.
  const narrowed = (cells) => {
    let at = 0;
    return cells
      .map((c) => {
        const span = Array.from({ length: c.span }, (_, k) => at + k).filter((p) => !below.includes(p)).length;
        at += c.span;
        return { ...c, span };
      })
      .filter((c) => c.span > 0);
  };
  return {
    section: {
      ...section,
      columns: keep(section.columns),
      rows: section.rows.map((r) =>
        typeof r === "string"
          ? r
          : full(r)
            ? {
                ...r,
                below: below
                  .map((i) => ({ label: section.columns[i].label, text: r.cells[i].text }))
                  .filter((b) => b.text && b.text !== "-"),
                cells: keep(r.cells),
              }
            : { ...r, cells: narrowed(r.cells) },
      ),
    },
    below,
  };
}

function tableHtml(rawSection, dense = false, period = "") {
  const { section } = freeTextBelow(withoutSharedYear(rawSection, period), dense);
  const { cols: dataCols } = columnWidths(section, dense);
  // S/N first (owner, 2026-12-04: "so we know how many rows and on which
  // row we're looking at"): every row numbered, a total or a "nothing here"
  // line not.
  const SN_PX = dense ? 30 : 34;
  const cols = [{ px: SN_PX, oneLine: true }, ...dataCols];
  const n = section.columns.length + 1;
  // A status reads as a pill, as it does on screen.
  const statusCol = section.columns.map((c) => /status/i.test(c.label || ""));
  // Every heading is its own column (no merged headings): the widths are set.
  const sized = section.columns.every((c) => c.span === 1);
  const widths = cols;
  const total = cols.reduce((s, c) => s + c.px, 0);
  // Wider than the page (columnWidths): the table keeps its own width, in
  // px, and the sheet is drawn smaller to fit, rather than every column
  // being squeezed below its longest word.
  // (The S/N column is narrow and not counted: the data columns were
  // already fitted to the page.)
  const wide = sized && total - cols[0].px > PAGE_PX;
  const colgroup = sized ? `<colgroup>${cols.map((c) => `<col style="width:${wide ? `${c.px}px` : `${((c.px / total) * 100).toFixed(2)}%`}">`).join("")}</colgroup>` : "";
  const head =
    `<th class="sn">S/N</th>` +
    section.columns.map((c) => `<th class="a-${c.align}"${c.span > 1 ? ` colspan="${c.span}"` : ""}>${lines(c.label)}</th>`).join("");
  let serial = 0;
  const body = section.rows
    .map((r) =>
      // One cell across the whole table: the table's "nothing here" line.
      section.rows.length === 1 && r.cells.length === 1 && r.cells[0].span > 1
        ? `<tr><td class="none" colspan="${r.cells[0].span + 1}">${lines(r.cells[0].text)}</td></tr>`
        : r)
    .map((r, index) => {
      if (typeof r === "string") return r;
      // Striped by row, so a row's free text under it shares its shade.
      const below = r.below || [];
      const cls = [r.strong && "strong", index % 2 === 1 && "alt", below.length && "has-below"].filter(Boolean).join(" ");
      let at = 0;
      const sn = `<td class="sn">${r.strong ? "" : ++serial}</td>`;
      const cells = r.cells
        .map((c) => {
          // Its column's choice (columnWidths): one line, or wrapping in a
          // readable width. A merged cell (a total) keeps the old rule: a
          // short value stays on one line.
          const col = at;
          at += c.span;
          const short = c.text.length <= 24 && !c.text.includes("\n");
          // One word ("WB-7K2Q9") never splits at its hyphen: its column
          // is at least its width (columnWidths).
          const oneLine = sized && c.span === 1 ? (widths[col + 1]?.oneLine && !c.text.includes("\n")) || !/\s/.test(c.text) : short;
          const pill = statusCol[col] && c.span === 1 && c.text && c.text !== "—" && !r.strong ? `<span class="pill ${pillTone(c.text)}">${lines(c.text)}</span>` : lines(c.text);
          return `<td class="a-${c.align}${c.red ? " red" : ""}${c.tone === "good" || c.tone === "bad" ? ` tone-${c.tone}` : ""}${oneLine ? " nw" : ""}"${c.span > 1 ? ` colspan="${c.span}"` : ""}>${pill}</td>`;
        })
        .join("");
      const under = below
        .map((b) => `<tr class="below${index % 2 === 1 ? " alt" : ""}"><td colspan="${n}"><span class="below-label">${lines(b.label)}:</span> ${lines(b.text)}</td></tr>`)
        .join("");
      return `<tr${cls ? ` class="${cls}"` : ""}>${sn}${cells}</tr>${under}`;
    })
    .join("");
  return `<table${sized ? ' class="sized"' : ""}${wide ? ` style="width:${total}px"` : ""}>${colgroup}<thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

// A status pill's colour, from its words: settled and in-house green, owing
// and cancelled red, waiting amber, the rest neutral.
function pillTone(text) {
  const t = String(text).toLowerCase();
  if (/(owing|unpaid|cancel|missed|no.?show|overdue|refund|out of order|short)/.test(t)) return "bad";
  if (/(hold|pending|part|waiting|deposit|expir|draft)/.test(t)) return "warn";
  if (/(paid|active|checked in|stay over|arrived|open|done|signed|confirmed|occupied|received|clean)/.test(t)) return "good";
  return "plain";
}

/**
 * The whole document. `brand` is { name, hue, emphasis } (theme/brands.js);
 * `logo` and `marks` are absolute image URLs.
 */
// `named`: the title is the sheet's whole name - the file's too, with no
// report, place or dates added ("Clock In Report for Nov 22, 2026").
export function buildReportSheet({ brand, logo, marks = [], place, report, title, subtitle, period, preparedBy, generatedAt, figures = [], sections = [], named = false }) {
  const hue = brand.hue;
  const widest = Math.max(0, ...sections.map((s) => s.columns.length));
  // Always landscape (owner, 2026-12-03: "use landscape for our report
  // printing instead of forcing everything into A4 width"), as true
  // landscape pages, so the file opens the right way up and nothing is
  // turned on its side. A very wide table takes the smaller type, and is
  // shrunk to the page's width if it still doesn't fit (lib/pms/pdf.js on a
  // phone; lib/pms/print.js on a computer).
  const landscape = true;
  const dense = widest > 9;
  const docTitle = named ? title : [report, title !== report ? title : null, place, period].filter(Boolean).join(" - ");
  const many = sections.length > 1;

  const figuresHtml = (list) =>
    list.length
      ? `<div class="figures">${list
          .map((f) => `<div class="figure"><div class="f-label">${lines(f.label)}</div><div class="f-value">${lines(f.value)}</div>${f.sub ? `<div class="f-sub">${lines(f.sub)}</div>` : ""}</div>`)
          .join("")}</div>`
      : "";
  const totalsHtml = (totals) =>
    totals.length
      ? `<div class="totals">${totals
          .map((t) => `<div class="total"><span class="t-label">${lines(t.label)}</span><span class="t-value">${lines(t.value)}</span>${t.note ? `<span class="t-note">${lines(t.note)}</span>` : ""}</div>`)
          .join("")}</div>`
      : "";
  const sectionsHtml = sections
    .map((s) => {
      const figs = figuresHtml(s.figures || []);
      const table = s.rows.length ? `<div class="frame">${tableHtml(s, dense, period)}</div>` : "";
      const note = s.note ? `<p class="note">${lines(s.note)}</p>` : "";
      const empty = !figs && !table && !note && !s.totals?.length ? '<p class="empty">Nothing to show for this period.</p>' : "";
      const heading = many || (s.heading && s.heading !== title) ? `<h2>${lines(s.heading || title)}</h2>` : "";
      return `<section>${heading}${figs}${table}${note}${empty}${totalsHtml(s.totals || [])}</section>`;
    })
    .join("");

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(docTitle)}</title><style>
@page { size: A4 ${landscape ? "landscape" : "portrait"}; margin: 14mm 12mm 16mm;
  @bottom-left { content: "${escapeHtml(place).replace(/"/g, "")} \\00B7  ${escapeHtml(report).replace(/"/g, "")}"; font: 7.5pt Helvetica, Arial, sans-serif; color: #8a8178; }
  @bottom-right { content: "Page " counter(page) " of " counter(pages); font: 7.5pt Helvetica, Arial, sans-serif; color: #8a8178; } }
* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
html, body { margin: 0; background: #fff; }
/* The 2026-12-04 revamp (owner: "It still looks like something from
   2005"): a clean white sheet, the brand's dark for the header and every
   table's heading row, rounded cards, numbered rows, statuses as pills. */
body { font: ${dense ? "8pt" : "9pt"}/1.45 "Inter", "Segoe UI", "Helvetica Neue", Helvetica, Arial, sans-serif; color: hsl(${hue}, 14%, 16%); }
.band { position: relative; overflow: hidden; display: flex; align-items: center; justify-content: space-between; gap: 22px; padding: 16px 22px; border-radius: 14px;
  background: hsl(${hue}, 14%, 14%); color: #fff; }
.band::after { content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 4px; background: linear-gradient(90deg, ${brand.emphasis}, ${brand.emphasis}55); }
.band img { height: 56px; width: auto; display: block; }
.band .who { text-align: right; }
.kicker { display: inline-block; font-size: 7pt; letter-spacing: .18em; text-transform: uppercase; color: #fff; font-weight: 700; background: ${brand.emphasis}; padding: 3px 9px; border-radius: 999px; }
h1 { margin: 6px 0 2px; font-size: 18pt; line-height: 1.15; font-weight: 800; letter-spacing: -.01em; }
.place { font-size: 9pt; color: rgba(255,255,255,.72); }
.meta { display: flex; flex-wrap: wrap; gap: 8px; margin: 12px 0 14px; }
.chip { display: inline-flex; gap: 6px; align-items: baseline; padding: 5px 10px; border-radius: 999px; background: hsl(${hue}, 30%, 96%); border: 1px solid hsl(${hue}, 18%, 89%); font-size: 7.5pt; color: hsl(${hue}, 10%, 40%); }
.chip b { color: hsl(${hue}, 14%, 16%); font-weight: 700; }
.subtitle { margin: 0 2px 12px; font-size: 9pt; color: hsl(${hue}, 10%, 38%); }
.figures { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; margin: 0 0 18px; }
.figure { position: relative; overflow: hidden; border: 1px solid hsl(${hue}, 18%, 88%); border-radius: 12px; padding: 10px 12px 10px 14px; background: #fff; break-inside: avoid; }
.figure::before { content: ""; position: absolute; left: 0; top: 0; bottom: 0; width: 4px; background: ${brand.emphasis}; }
.figure:first-child { background: ${brand.emphasis}; border-color: transparent; color: #fff; }
.figure:first-child .f-label, .figure:first-child .f-sub, .figure:first-child .f-value { color: #fff; }
.figure:first-child::before { display: none; }
.f-label { font-size: 6.8pt; text-transform: uppercase; letter-spacing: .12em; color: hsl(${hue}, 10%, 42%); font-weight: 700; }
.f-value { font-size: 15pt; font-weight: 800; margin-top: 3px; color: hsl(0, 0%, 8%); letter-spacing: -.01em; font-variant-numeric: tabular-nums; }
.f-sub { font-size: 7.5pt; color: hsl(${hue}, 10%, 46%); margin-top: 2px; }
section { margin: 0 0 20px; }
h2 { display: flex; align-items: center; gap: 8px; font-size: 11.5pt; font-weight: 800; margin: 0 0 8px; break-after: avoid; }
h2::before { content: ""; width: 10px; height: 10px; border-radius: 3px; background: ${brand.emphasis}; }
.frame { border: 1px solid hsl(${hue}, 18%, 88%); border-radius: 12px; overflow: hidden; }
table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
table.sized { table-layout: fixed; }
table.sized th { overflow-wrap: break-word; }
thead { display: table-header-group; }
th { background: hsl(${hue}, 14%, 18%); color: #fff; font-size: ${dense ? "6.5pt" : "7pt"}; font-weight: 700; text-transform: uppercase; letter-spacing: .08em;
  padding: 8px 8px; text-align: center; vertical-align: bottom; }
td { padding: ${dense ? "5px 6px" : "6.5px 8px"}; border-bottom: 1px solid hsl(${hue}, 18%, 91%); vertical-align: top; }
tbody tr:last-child td { border-bottom: 0; }
th.sn, td.sn { text-align: center; padding-left: 4px; padding-right: 4px; }
td.sn { color: hsl(${hue}, 10%, 50%); font-weight: 600 !important; background: hsl(${hue}, 30%, 97%); font-size: .92em; }
tbody tr.alt td { background: hsl(${hue}, 30%, 98.3%); }
tbody tr.alt td.sn { background: hsl(${hue}, 30%, 95.5%); }
tr.has-below td { border-bottom: 0; }
tr.below td { padding-top: 0; font-weight: 400; color: hsl(${hue}, 13%, 24%); }
tr.below .below-label { font-weight: 700; text-transform: uppercase; letter-spacing: .06em; font-size: .85em; color: hsl(${hue}, 10%, 42%); }
tr { break-inside: avoid; }
td:nth-child(2) { font-weight: 600; color: hsl(0, 0%, 8%); }
tr.strong td { font-weight: 800; background: hsl(${hue}, 30%, 93%) !important; border-top: 1.5px solid hsl(${hue}, 14%, 30%); }
/* Every column centred under its heading (owner, 2026-12-04), as on screen. */
.a-right, .a-center, .a-left { text-align: center; }
.red { color: #b42318; }
td.tone-good { background: #e3f4e8 !important; color: #14532d; }
td.tone-bad { background: #fde4e2 !important; color: #b42318; }
.pill { display: inline-block; padding: 1.5px 8px; border-radius: 999px; font-size: .9em; font-weight: 700; line-height: 1.5; }
.pill.good { background: #e3f4e8; color: #166534; }
.pill.bad { background: #fde4e2; color: #b42318; }
.pill.warn { background: #fdf0d2; color: #92400e; }
.pill.plain { background: hsl(${hue}, 20%, 93%); color: hsl(${hue}, 14%, 26%); }
.nw { white-space: nowrap; }
td.none { font-weight: 400 !important; color: hsl(${hue}, 10%, 46%); text-align: center; padding: 14px 8px; }
td { overflow-wrap: break-word; }
.empty { margin: 0; padding: 14px; border: 1px dashed hsl(${hue}, 18%, 82%); border-radius: 12px; color: hsl(${hue}, 10%, 46%); text-align: center; }
.note { margin: 8px 0 0; padding: 10px 12px; border: 1px solid hsl(${hue}, 18%, 88%); border-radius: 12px; line-height: 1.6; }
.totals { display: flex; flex-wrap: wrap; gap: 8px 22px; margin: 8px 0 0; padding: 10px 14px; border-radius: 12px; background: hsl(${hue}, 14%, 16%); color: #fff; break-inside: avoid; }
.total { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; }
.t-label { font-size: 7pt; text-transform: uppercase; letter-spacing: .1em; font-weight: 700; color: rgba(255,255,255,.7); }
.t-value { font-size: 11.5pt; font-weight: 800; color: #fff; }
.t-note { flex-basis: 100%; font-size: 7.5pt; color: rgba(255,255,255,.66); }
.foot { margin-top: 24px; padding-top: 10px; border-top: 1px solid hsl(${hue}, 18%, 88%); display: flex; align-items: center; justify-content: space-between; gap: 16px; break-inside: avoid; }
.marks { display: flex; align-items: center; gap: 18px; }
.marks img { height: 24px; width: auto; opacity: .5; filter: grayscale(1); }
.foot p { margin: 0; font-size: 7.5pt; color: hsl(${hue}, 10%, 46%); text-align: right; }
</style></head><body>
<header class="band">
  ${logo ? `<img src="${escapeHtml(logo)}" alt="${escapeHtml(brand.name)}">` : `<strong>${escapeHtml(brand.name)}</strong>`}
  <div class="who"><div class="kicker">${escapeHtml(title === report ? "Full Report" : report)}</div><h1>${lines(title)}</h1><div class="place">${escapeHtml(place)}${period ? ` &middot; ${escapeHtml(period)}` : ""}</div></div>
</header>
<div class="meta">${period ? `<span class="chip">Period <b>${escapeHtml(period)}</b></span>` : ""}<span class="chip">Prepared by <b>${escapeHtml(preparedBy || "PMS")}</b></span><span class="chip">Generated <b>${escapeHtml(generatedAt)}</b> (Lagos time)</span></div>
${subtitle ? `<p class="subtitle">${lines(subtitle)}</p>` : ""}
${figuresHtml(figures)}
${sectionsHtml}
<footer class="foot">
  <div class="marks">${marks.map((m) => `<img src="${escapeHtml(m.src)}" alt="${escapeHtml(m.name)}">`).join("")}</div>
  <p>Five Clover Hotels Group &middot; For internal use</p>
</footer>
</body></html>`;
}

/** "Nov 1, 2026 - Nov 12, 2026", or the one date when from and to agree. */
export function periodLabel(from, to, format) {
  if (!from && !to) return "";
  if (!to || from === to) return format(from || to);
  if (!from) return format(to);
  return `${format(from)} - ${format(to)}`;
}
