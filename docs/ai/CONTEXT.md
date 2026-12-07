# Project context: the group website and the PMS

The business itself (users, business rules BR-nn, glossary, roles, money, privacy, accounts, constraints) is written once, in the backend: `../five-clover-nestjs-backend/docs/ai/CONTEXT.md`. Read it too. This file adds only what belongs to this repository. Filled in on 2026-11-27 when the AI coding kit was adopted; lines marked **(inferred, confirm)** are the AI's reading.

## 1. The product in one paragraph

fivecloverhotels.com: the Five Clover Hotels Group's public website (the group, its brands and branches, links to each hotel's own site for booking), and, under `/pms`, the PMS every branch's staff and Head Office use. One Next.js app, exported as static files and served by Cloudflare (free plan); the PMS talks to the backend API on Render.

**Tier:** L for `/pms` (money, personal data, many branches); S for the public pages.

## 2. Users

- **Public pages:** guests and companies looking for a Lagos hotel, mostly on phones over mobile data (inferred, confirm).
- **The PMS:** branch staff and Head Office (see the backend's CONTEXT section 2). Installed as an app (PWA) on front-desk PCs and phones.

## 10. Brand (group website)

- **Name:** Five Clover Hotels (Five Clover Hotels Group).
- **Colours** (tokens in `src/app/globals.css`):

| Name | Value | Role |
|---|---|---|
| `--emphasis` | hsla(38, 49%, 51%) gold | Primary action, highlights |
| `--accent` | hsla(38, 86%, 80%) | Accent |
| `--accent-2` | hsla(38, 26%, 84%) | Borders |
| `--text-color` | hsla(38, 13%, 18%) | Text |
| `--black` | hsla(0, 0%, 2.4%) | Headings |
| `--background-color` | hsla(38, 38%, 94%) cream | Surface |

  The PMS takes each branch's brand colours (`components/pms/theme/brands`).
- **The PMS's look** (revamp, 2026-12-04; owner: "reference platforms like cloudflare for the navigation style", "modern design patterns throughout"): a slim dark top bar; a side panel that rests as a rail of icons, opens over the page on hover (or keyboard focus), and is kept open or shrunk to icons by the burger at the top left, remembered per device (`pms:sidebar-pinned`); its pages in sections (`NAV_GROUPS` in `pmsNavItems.js`, display only: landing pages still follow the list's own order); a breadcrumb row under the bar. Pale brand-tinted page, near-white cards lifted by `--shadow-soft` on hairline (`--accent-2`) edges, segmented tabs, a thin brand band along the top of every report section and dialog. All in the shared tokens (`ui.js`, `theme/brands.js`), never one page.
- **The PMS's shared parts** (2026-12-04): `Select.jsx` (every dropdown), `MoneyInput.jsx` (every naira field: thousands grouped with commas while typing, plain digits to the page), `TableScroll.jsx` (every table: S/N column, dark heading row, Full screen in the card's title row), `tableLock.jsx` (Lock tables on the nav row, every table at once), `Meter.jsx` (every progress bar, track always shown), `GuidedTour.jsx` (the ? on every page, report and dialog; runs only when pressed). Every table cell is centred in one place (`ui.js` table.th/td and a base-layer rule in `globals.css`): never align a single column. Dark mode: the moon on the top bar (`theme/colorMode.js`), a second set of `themeStyle` variables, and Tailwind's colour scale turned over inside the PMS; a solid dark chip is `bg-(--ink) text-(--on-ink)`.
- **Money inputs never ask for a minus sign** (2026-12-07): phone keypads often lack one. Guest Folios' **Amount (negative charge)** is a separate red-bordered `MoneyInput` that takes a positive figure and negates it on submit; the two amount boxes are mutually exclusive. A closed folio is reopened only through the manager/receptionist **Reopen Folio** dialog (required reason, Audit Trail entry), never by editing status. A multi-room stay keeps one bill with per-room dates and **Check out this room** / **Extend this room** on In-House.
- **Type:** Jost (body) and Playfair Display (headings) on the public pages; Inter for the PMS body (`.pms-type`), Playfair Display for PMS page titles. Loaded with `next/font`.
- **Dark mode:** no (inferred, confirm).
- **Readable type:** pixel floors on the public pages only; the PMS opts out.

## 11. Voice and writing

As the backend's CONTEXT section 11. In the PMS: Title Case buttons and headings, (i) tips on headings, fields and columns (never buttons or tabs), every change confirmed in a dialog.

## 12. Content and reach

- **Pages:** home, about, the brands and branches, contact, privacy policy, terms of service; the blog is paused (`docs/BLOG-PAUSED.md`).
- **Who edits content:** the owner, through the code (inferred, confirm).
- **Search:** `docs/SEO_*.md`; structured data from `components/seo`; `robots.txt` and `sitemap.xml` generated at build.
- **Analytics and cookies:** Google Tag Manager / Google Analytics (`components/seo/GoogleAnalytics.jsx`), when its id is set; no cookie consent banner.
- **Legal pages:** `/privacy-policy`, `/terms-of-service`.

## 14. Constraints

- Static export only (`output: 'export'`): no server code, no server redirects or headers; headers live in `public/_headers` (Cloudflare).
- Cloudflare free plan; Vercel served the site before and `vercel.json` may still be read there.
- Never commit `.env.development.local` (points the PMS at the owner's local backend), the local dev-port line in `package.json`, or `.wrangler/`.
