import caritasInnLogo from "@/assets/pms/brands/caritas-inn.png";
import fiveCloverHotelsLogo from "@/assets/pms/brands/five-clover-hotels.png";
import fiveCloverInnLogo from "@/assets/pms/brands/five-clover-inn.png";
import ringRubyLogo from "@/assets/pms/brands/ring-ruby.png";
// The one-colour marks the group website's own hotel introductions use -
// for a cream page, where the full-colour marks clash (owner, 2026-09-28).
import caritasInnMark from "@/assets/home/hero/logos/caritas-logo.webp";
import fiveCloverMark from "@/assets/home/hero/logos/five-clover-logo.webp";
import ringRubyMark from "@/assets/home/hero/logos/ring-ruby-logo.webp";

// The PMS design system's one source of colour and logo (2026-09-28).
//
// Every brand wears the same look - dark top bar, white side panel, a pale
// wash of the brand's hue for the page, near-white cards (2026-12-04
// revamp) - and differs only in colour. So a brand is a
// hue, its own brand colour (emphasis) and accent, and its logos - `logo`
// for the dark top bar, `logoOnLight`, one colour, for a cream page; everything
// else is derived from the hue by the HQ admin's own recipe (themeStyle
// below). Five Clover's hue IS the HQ admin's, which is why that brand looks
// exactly like it. Emphasis and accent are each brand's own, taken from its
// hotel websites.
//
// A branch's brand is the prefix of its branch_code (ci-yaba, fc-abijo,
// rr-eso), the same rule the backend's booking emails use.
export const BRANDS = {
  ci: {
    key: "ci",
    name: "Caritas Inn",
    hue: 21,
    emphasis: "hsla(21, 93%, 45%, 1)",
    accent: "hsla(21, 92%, 80%, 1)",
    logo: caritasInnLogo,
    logoOnLight: caritasInnMark,
  },
  fc: {
    key: "fc",
    name: "Five Clover",
    hue: 38,
    emphasis: "hsla(38, 49%, 51%, 1)",
    accent: "hsla(38, 86%, 80%, 1)",
    logo: fiveCloverHotelsLogo,
    logoOnLight: fiveCloverMark,
  },
  rr: {
    key: "rr",
    name: "Ring Ruby",
    hue: 359,
    emphasis: "hsla(359, 78%, 51%, 1)",
    accent: "hsla(52, 93%, 88%, 1)",
    logo: ringRubyLogo,
    logoOnLight: ringRubyMark,
  },
};

// Before anyone has signed in there is no branch yet: the sign-in page wears
// the group's own colours.
export const GROUP_BRAND = BRANDS.fc;

// Per branch, what differs from its brand: Abijo trades as "Five Clover
// Inn" and its own site shows that mark, not the group's "Five Clover
// Hotels".
const BRANCH_LOGOS = {
  "fc-abijo": fiveCloverInnLogo,
};

const codeOf = (branch) => String(branch?.branch_code || "").toLowerCase();

export const brandForBranch = (branch) => BRANDS[codeOf(branch).split("-")[0]] || GROUP_BRAND;

export const logoForBranch = (branch) => BRANCH_LOGOS[codeOf(branch)] || brandForBranch(branch).logo;


// Branch names are stored as "<Brand> <Location>" ("Caritas Inn Ilasan").
// The logo already says the brand, so the top bar shows the location alone -
// the same rule the branch PMS's own top bar uses.
const BRAND_PREFIXES = ["Five Clover", "Caritas Inn", "Ringruby"];
export const branchLocationName = (fullName) => {
  if (!fullName) return fullName;
  const prefix = BRAND_PREFIXES.find((p) => fullName.toLowerCase().startsWith(p.toLowerCase()));
  return prefix ? fullName.slice(prefix.length).trim() : fullName;
};

// The CSS variables a brand sets on the PMS's root element. Named as the
// rest of this site names them (--emphasis, --text-color, ...), so the HQ
// admin's own shared pieces (PageHeading, Modal, PasswordField) take on the
// brand inside the PMS with no changes of their own.
//
// The 2026-12-04 revamp (owner: "modern design patterns throughout"): the
// page is a pale wash of the brand's hue, cards are near-white and lifted by
// a soft shadow (--shadow-soft) rather than boxed in by a heavy border, and
// lines are hairlines (--accent-2). The brand's colour is kept for what can
// be acted on and where you are.
export const themeStyle = (brand, mode = "light") => (mode === "dark" ? darkStyle(brand) : {
  "--emphasis": brand.emphasis,
  // What a row's hover and tap tints are mixed from: black on light.
  "--tint-ink": "#000",
  // A solid "ink" surface (a chosen chip, a tooltip, the Developer badge)
  // and the words on it: dark with white words on light; light with dark
  // words in dark mode - never white on white.
  "--ink": `hsla(${brand.hue}, 13%, 18%, 1)`,
  "--on-ink": "#fff",
  "--accent": brand.accent,
  "--text-color": `hsla(${brand.hue}, 13%, 18%, 1)`,
  "--black": "hsla(0, 0%, 2.4%, 1)",
  "--background-color": `hsla(${brand.hue}, 30%, 96%, 1)`,
  "--accent-2": `hsla(${brand.hue}, 18%, 88%, 1)`,
  "--card": `hsla(${brand.hue}, 60%, 99.6%, 1)`,
  // The top bar's own colour, and the side panel's.
  "--chrome": `hsla(${brand.hue}, 14%, 14%, 1)`,
  "--shadow-soft": `0 1px 2px hsla(${brand.hue}, 30%, 20%, 0.06), 0 8px 24px -12px hsla(${brand.hue}, 30%, 20%, 0.16)`,
  "--shadow-lift": `0 2px 4px hsla(${brand.hue}, 30%, 20%, 0.06), 0 24px 48px -16px hsla(${brand.hue}, 30%, 20%, 0.28)`,
});

// Dark mode (colorMode.js): the same brand on a deep, faintly brand-tinted
// grey - the page darkest, cards a step up, the top bar and table headings
// darker still so they stay apart from the cards; text light, headings
// near-white. The brand's own colour is unchanged, so buttons and the active
// menu item look the same in both.
const darkStyle = (brand) => ({
  "--emphasis": brand.emphasis,
  "--tint-ink": "#fff",
  "--ink": `hsla(${brand.hue}, 12%, 88%, 1)`,
  "--on-ink": `hsla(${brand.hue}, 10%, 8%, 1)`,
  "--accent": brand.accent,
  "--text-color": `hsla(${brand.hue}, 10%, 84%, 1)`,
  "--black": `hsla(${brand.hue}, 20%, 97%, 1)`,
  "--background-color": `hsla(${brand.hue}, 9%, 8%, 1)`,
  "--accent-2": `hsla(${brand.hue}, 8%, 22%, 1)`,
  "--card": `hsla(${brand.hue}, 8%, 12.5%, 1)`,
  "--chrome": `hsla(${brand.hue}, 10%, 4.5%, 1)`,
  "--shadow-soft": "0 1px 2px rgb(0 0 0 / 0.4), 0 8px 24px -12px rgb(0 0 0 / 0.6)",
  "--shadow-lift": "0 2px 4px rgb(0 0 0 / 0.4), 0 24px 48px -16px rgb(0 0 0 / 0.75)",
});
