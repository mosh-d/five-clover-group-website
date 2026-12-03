"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import CustomInput from "@/components/shared/CustomInput";
import PhoneInput from "@/components/pms/PhoneInput";
import { getTurnstileToken, joinRewards, preloadTurnstile, useRewardsStatus } from "@/lib/rewards";

// The group site's Rewards page (owner, 2026-12-03; backend phase-112,
// docs/GUEST-SIGNUP-PLAN.md), as on the hotel sites, without a hotel. Joining makes an unconfirmed member keyed by
// the phone; the desk confirms it at the guest's next check-out, and only
// then do points and the welcome bonus count. The page asks once, as it
// loads, whether sign-ups are open, and says "Coming soon" while they aren't.

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

const EMPTY = { firstName: "", lastName: "", email: "", phone: "", day: "", month: "", year: "" };

/** What is wrong with the birthday, or null. Year optional; 29 February allowed without one. */
function birthdayProblem(day, month, year) {
  if (!month) return "Choose the month of your birthday.";
  if (!day) return "Choose the day of your birthday.";
  const d = Number(day);
  const m = Number(month);
  if (d > DAYS_IN_MONTH[m - 1]) return `${MONTHS[m - 1]} has no day ${d}.`;
  if (!year) return null;
  const y = Number(year);
  const thisYear = new Date().getFullYear();
  if (!/^\d{4}$/.test(String(year)) || y < 1900 || y > thisYear) return "Check the year of your birthday, or leave it empty.";
  if (m === 2 && d === 29 && !(y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0))) return `${y} had no 29 February.`;
  return null;
}

const fieldLine =
  "text-lg focus:outline-none focus:ring-0 border-b border-b-[color:var(--text-color)]/50 bg-transparent py-1";

export default function RewardsForm() {
  const status = useRewardsStatus();
  const [form, setForm] = useState(EMPTY);
  const [offers, setOffers] = useState(false);
  const [agreed, setAgreed] = useState(false);
  // Hidden from people; a bot fills it in.
  const [company, setCompany] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  const name = status?.programme_name || "Five Clover Rewards";
  const bonus = Number(status?.welcome_bonus || 0);
  const open = Boolean(status?.open);

  // The invisible person check, loaded once the form shows so it's ready at Join.
  useEffect(() => {
    if (open) preloadTurnstile();
  }, [open]);

  const change = (field) => (e) => {
    const value = e?.target ? e.target.value : e;
    setForm((current) => ({ ...current, [field]: value }));
    if (error) setError("");
  };

  const problem = () => {
    if (!form.firstName.trim()) return "Enter your first name.";
    if (!form.lastName.trim()) return "Enter your last name.";
    if (!form.phone.trim()) return "Enter your phone number.";
    if (!form.email.trim()) return "Enter your email address.";
    const birthday = birthdayProblem(form.day, form.month, form.year.trim());
    if (birthday) return birthday;
    if (!agreed) return "Please agree to the rewards terms and the privacy policy.";
    return null;
  };

  const send = async (e) => {
    e.preventDefault();
    const wrong = problem();
    if (wrong) {
      setError(wrong);
      return;
    }
    setSending(true);
    setError("");
    try {
      const payload = {
        first_name: form.firstName.trim(),
        last_name: form.lastName.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        birth_day: Number(form.day),
        birth_month: Number(form.month),
        birth_year: form.year.trim() ? Number(form.year.trim()) : null,
        marketing_opt_in: offers,
        accept_terms: agreed,
        ...(company ? { company } : {}),
      };
      const token = await getTurnstileToken();
      const result = await joinRewards(token ? { ...payload, turnstile_token: token } : payload);
      setDone(result?.message || "Thanks, you're in. Give this phone number at the desk on your next stay.");
      setForm(EMPTY);
      setOffers(false);
      setAgreed(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <div className="max-w-[110rem] mx-auto px-[6rem] max-md:px-[3rem] max-sm:px-[2rem] py-[12rem] text-[color:var(--text-color)]">
        <h1 className="text-6xl font-secondary font-bold text-[color:var(--emphasis)] mb-[3rem]">{name}</h1>

        {status && !status.open && (
          <p className="text-2xl mb-[5rem]">
            Coming soon. Our rewards programme for guests of every Five Clover, Caritas Inn and Ring Ruby hotel opens
            shortly. Please check back.
          </p>
        )}

        {status?.open && (
          <>
            <p className="text-2xl mb-[4rem]">
              Join free with your phone number and collect points on your stays at every Five Clover, Caritas Inn and
              Ring Ruby hotel, to use towards a later stay.
              {bonus > 0 ? ` You get ${bonus.toLocaleString()} welcome points after your first stay.` : ""}
            </p>

            <h2 className="text-4xl font-secondary font-bold mb-[2rem]">How it works</h2>
            <ol className="list-decimal pl-[3rem] text-2xl flex flex-col gap-[1rem] mb-[5rem]">
              <li>Join below. There is no password to remember.</li>
              <li>Give the same phone number at the front desk when you stay.</li>
              <li>Your points are added when you check out.</li>
            </ol>

            {done ? (
              <div className="p-[2.4rem] bg-green-50 border border-green-200 rounded-lg mb-[5rem]" role="status">
                <p className="text-2xl text-green-800">{done}</p>
                <button type="button" className="mt-[1.6rem] text-xl underline cursor-pointer" onClick={() => setDone("")}>
                  Sign up someone else
                </button>
              </div>
            ) : (
              <form onSubmit={send} noValidate className="flex flex-col gap-[2.4rem] max-w-[72rem] mb-[6rem]">
                <h2 className="text-4xl font-secondary font-bold">Join {name}</h2>
                <div className="flex max-sm:flex-col w-full gap-[2.4rem]">
                  <CustomInput variant="default" type="text" id="rw-first" label="First Name" name="firstName" autoComplete="given-name" value={form.firstName} onChange={change("firstName")}>
                    Enter your first name
                  </CustomInput>
                  <CustomInput variant="default" type="text" id="rw-last" label="Last Name" name="lastName" autoComplete="family-name" value={form.lastName} onChange={change("lastName")}>
                    Enter your last name
                  </CustomInput>
                </div>

                <div className="flex max-sm:flex-col w-full gap-[2.4rem]">
                  <div className="flex w-full flex-col gap-[1rem]">
                    <label htmlFor="rw-phone" className="block text-xl font-bold">
                      Phone Number
                    </label>
                    <PhoneInput
                      id="rw-phone"
                      value={form.phone}
                      onChange={change("phone")}
                      placeholder="Enter your phone number"
                      selectClassName={fieldLine}
                      inputClassName={fieldLine}
                    />
                  </div>
                  <div className="flex w-full flex-col gap-[0.6rem]">
                    <CustomInput variant="default" type="email" id="rw-email" label="Email Address" name="email" autoComplete="email" value={form.email} onChange={change("email")}>
                      Enter your email address
                    </CustomInput>
                  </div>
                </div>

                <fieldset className="flex flex-col gap-[1rem]">
                  <legend className="block text-xl font-bold mb-[1rem]">Birthday</legend>
                  <div className="flex max-sm:flex-col gap-[2.4rem]">
                    <label className="flex flex-col gap-[0.6rem] flex-1 text-lg">
                      Day
                      <select value={form.day} onChange={change("day")} className={`${fieldLine} cursor-pointer text-xl`}>
                        <option value="">Day</option>
                        {Array.from({ length: 31 }, (_, i) => (
                          <option key={i + 1} value={i + 1}>
                            {i + 1}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex flex-col gap-[0.6rem] flex-1 text-lg">
                      Month
                      <select value={form.month} onChange={change("month")} className={`${fieldLine} cursor-pointer text-xl`}>
                        <option value="">Month</option>
                        {MONTHS.map((m, i) => (
                          <option key={m} value={i + 1}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex flex-col gap-[0.6rem] flex-1 text-lg">
                      Year (optional)
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={4}
                        placeholder="e.g. 1990"
                        value={form.year}
                        onChange={(e) => change("year")(e.target.value.replace(/\D/g, ""))}
                        className={`${fieldLine} text-xl`}
                      />
                    </label>
                  </div>
                </fieldset>

                {/* Not for people: hidden, and skipped by the keyboard and screen readers. */}
                <div aria-hidden="true" style={{ position: "absolute", left: "-10000px", width: 1, height: 1, overflow: "hidden" }}>
                  <label htmlFor="rw-company">Company</label>
                  <input id="rw-company" tabIndex={-1} autoComplete="off" value={company} onChange={(e) => setCompany(e.target.value)} />
                </div>

                <label htmlFor="rw-offers" className="flex items-start gap-3 text-xl cursor-pointer select-none">
                  <input
                    id="rw-offers"
                    type="checkbox"
                    checked={offers}
                    onChange={(e) => setOffers(e.target.checked)}
                    className="w-6 h-6 mt-0.5 shrink-0 cursor-pointer accent-[color:var(--emphasis)]"
                  />
                  <span>
                    Send me offers and news by email.
                    <span className="block text-lg text-[color:var(--text-color)]/70">You can unsubscribe at any time.</span>
                  </span>
                </label>

                <label htmlFor="rw-terms" className="flex items-start gap-3 text-xl cursor-pointer select-none">
                  <input
                    id="rw-terms"
                    type="checkbox"
                    checked={agreed}
                    onChange={(e) => {
                      setAgreed(e.target.checked);
                      if (error) setError("");
                    }}
                    className="w-6 h-6 mt-0.5 shrink-0 cursor-pointer accent-[color:var(--emphasis)]"
                  />
                  <span>
                    I agree to the{" "}
                    <a href="#rewards-terms" className="underline">
                      rewards terms
                    </a>{" "}
                    and the{" "}
                    <Link href="/privacy-policy" className="underline">
                      privacy policy
                    </Link>
                    .
                  </span>
                </label>

                {error && (
                  <p className="p-[1.6rem] bg-red-50 border border-red-200 rounded-lg text-xl text-red-800" role="alert">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={sending}
                  className="self-start border-[2px] border-[color:var(--emphasis)] text-[color:var(--emphasis)] px-[2rem] py-[.5rem] pt-[1rem] text-xl font-medium cursor-pointer transition-colors duration-300 hover:bg-[color:var(--emphasis)] hover:text-[color:var(--white)] disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {sending ? "Sending..." : `Join ${name}`}
                </button>
              </form>
            )}

            <section id="rewards-terms" className="scroll-mt-[12rem]">
              <h2 className="text-4xl font-secondary font-bold mb-[2rem]">Rewards terms</h2>
              <ul className="list-disc pl-[3rem] text-xl flex flex-col gap-[1.2rem]">
                <li>Membership is free. There is one membership per phone number.</li>
                <li>
                  Joining on the website is confirmed at the front desk on your first stay with that phone number. Points,
                  including any welcome points, start from that stay.
                </li>
                <li>Points are added when you check out, and are used as a discount on a later stay. They have no cash value and can't be exchanged for money.</li>
                <li>Points that are not used may expire. The front desk can tell you your balance and when any points expire.</li>
                <li>If you join here but never stay with us, your details are deleted after 24 months.</li>
                <li>We may change or end the programme. Any change is posted on this page.</li>
                <li>
                  Your details are used as our{" "}
                  <Link href="/privacy-policy" className="underline">
                    privacy policy
                  </Link>{" "}
                  describes.
                </li>
              </ul>
            </section>
          </>
        )}
      </div>
    </>
  );
}
