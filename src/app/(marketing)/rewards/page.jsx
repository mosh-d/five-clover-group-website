import { generatePageMetadata } from "@/lib/seo/metadata";
import RewardsForm from "@/components/rewards/RewardsForm";

export const metadata = generatePageMetadata({
  title: "Rewards",
  description:
    "Join our rewards programme free with your phone number and collect points on your stays at every Five Clover, Caritas Inn and Ring Ruby hotel.",
  path: "/rewards",
  keywords: ["Five Clover Rewards", "hotel rewards Lagos", "Five Clover Hotels Group"],
});

export default function RewardsPage() {
  return (
    <main>
      <RewardsForm />
    </main>
  );
}
