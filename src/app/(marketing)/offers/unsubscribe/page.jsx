import UnsubscribeForm from "@/components/offers/UnsubscribeForm";

// Where an offer email's Unsubscribe link lands (backend phase-109). Not for
// search engines: it only means something with a link's token.
export const metadata = {
  title: "Unsubscribe",
  robots: { index: false, follow: false },
};

export default function UnsubscribePage() {
  return (
    <main>
      <div className="max-w-[80rem] mx-auto px-[6rem] max-md:px-[3rem] max-sm:px-[2rem] py-[10rem] font-secondary text-[color:var(--text-color)]">
        <UnsubscribeForm />
      </div>
    </main>
  );
}
