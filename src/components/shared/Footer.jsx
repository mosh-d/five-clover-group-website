import RewardsFooterLink from "@/components/rewards/RewardsFooterLink";
import Link from "next/link";
import Image from "next/image";
import Logo from "@/assets/five-clover-logo.webp";
import CustomInput from "./CustomInput";
import Button from "./Button";
import {
  RiTiktokLine,
  RiFacebookLine,
  RiInstagramLine,
  RiTwitterXLine,
  RiPhoneLine,
  RiWhatsappLine,
  RiMailLine,
} from "react-icons/ri";

export default function Footer() {
  return (
    <footer
      data-component="Footer"
      className="text-[color:var(--footer-text-color)] bg-[color:var(--accent-2)] px-24 md:px-12 lg:px-[12rem] py-12 md:py-[6rem] flex flex-col gap-[6rem] md:gap-[6rem] justify-center items-center"
    >
      <Link href="/" className="cursor-pointer">
        <Image
          src={Logo}
          alt="Five Clover Logo"
          width={100}
          height={85}
          className="object-contain"
          loading="lazy"
        />
      </Link>
      <div
        data-component="TopSection"
        className="flex flex-col md:flex-row w-full justify-center gap-[8rem] md:gap-[8rem] items-center md:items-start"
      >
        {/* Exclisive offers commented out till email marketing is implemented */}
        {/* <div
            data-component="ExclusiveOffers"
            className="flex flex-col gap-[2.4rem] justify-left items-left"
          >
            <h2 className="text-4xl font-bold">Exclusive Offers</h2>
            <CustomInput
              variant="default"
              type="email"
              id="EmailAddress"
              label="Email Address"
            >
              example@text.com
            </CustomInput>
            <Button variant="light-gray" className="text-2xl">
              Subscribe
            </Button>
          </div> */}
        <ul
          data-component="Socials"
          className="flex gap-[2.4rem] flex-wrap justify-center"
        >
          <li>
            <a href="">
              <RiFacebookLine size="3rem" />
            </a>
          </li>
          <li>
            <a
              href="https://www.instagram.com/fivecloverhotel_/"
              target="_blank"
            >
              <RiInstagramLine size="3rem" />
            </a>
          </li>
          <li>
            <a href="https://www.tiktok.com/@fiveclover_hotel" target="_blank">
              <RiTiktokLine size="3rem" />
            </a>
          </li>
          {/* <li>
              <a href="">
                <RiTwitterXLine size="3rem" />
              </a>
            </li> */}
        </ul>
        <div
          data-component="ContactInformation"
          className="flex flex-col gap-[2.4rem]"
        >
          <h2 className="text-4xl font-bold">Contact Information</h2>
          <div
            data-component="ContactItem"
            className="flex gap-[1.2rem] items-center"
          >
            <RiPhoneLine size="3rem" />
            <a
              href="tel:+2349115638526"
              target="blank"
              rel="noopener noreferrer"
              className="border-b border-[color:var(--text-color)]/30 text-xl"
            >
              +234 911 563 8526
            </a>
          </div>
          <div
            data-component="ContactItem"
            className="flex gap-[1.2rem] items-center"
          >
            <RiWhatsappLine size="3rem" />
            <a
              href="https://wa.me/2349115638526?text=Hello%20there,%20I%20would%20like%20to%20know%20more%20about%20your%20hotel(s)."
              target="_blank"
              rel="noopener noreferrer"
              className="border-b border-[color:var(--text-color)]/30 text-xl"
            >
              +234 911 563 8526
            </a>
          </div>
          <div
            data-component="ContactItem"
            className="flex gap-[1.2rem] items-center"
          >
            <RiMailLine size="3rem" />
            <a
              href="mailto:info@fivecloverhotels.com"
              className="border-b border-[color:var(--text-color)]/30 text-xl"
            >
              info@fivecloverhotels.com
            </a>
          </div>
        </div>
      </div>
      {/* Mobile-only horizontal rule */}
      <div className="w-full h-[0.1rem] bg-[color:var(--footer-text-color)]/50 md:hidden"></div>
      <div
        data-component="NavigationSection"
        className="w-full flex flex-col gap-[2.4rem] px-4 md:px-0 max-md:items-center"
      >
        <div
          data-component="Heading"
          className="flex gap-[4rem] w-full items-center"
        >
          <div className="h-[0.1rem] flex-1 bg-[color:var(--footer-text-color)]/50 min-w-[2rem] max-md:hidden"></div>
          <h2 className="text-5xl font-bold font-accent max-md:m-auto">
            Navigation
          </h2>
          <div className="h-[0.1rem] flex-1 bg-[color:var(--footer-text-color)]/50 min-w-[2rem] max-md:hidden"></div>
        </div>
        <div
          data-component="NavigationItemsContainer"
          className="flex justify-center w-full"
        >
          <nav aria-label="Footer navigation">
            <ul
              data-component="NavigationItems"
              className="flex flex-col md:flex-row gap-4 md:gap-[8rem] items-center"
            >
              <li data-component="NavigationItem" className="text-xl">
                {" "}
                <Link href="/">HOME</Link>
              </li>
              <li data-component="NavigationItem" className="text-xl">
                <Link href="/about">ABOUT</Link>
              </li>
              <li data-component="NavigationItem" className="text-xl">
                <Link href="/contact">CONTACT</Link>
              </li>
              {/* Blog paused (owner, 2026-11-05) - see docs/BLOG-PAUSED.md.
              <li data-component="NavigationItem" className="text-xl">
                <Link href="/blog">BLOG</Link>
              </li>
              */}
            </ul>
          </nav>
        </div>
      </div>
      {/* Mobile-only horizontal rule */}
      <div className="w-full h-[0.1rem] bg-[color:var(--footer-text-color)]/50 md:hidden"></div>
      <div
        data-component="HotelSection"
        className="w-full flex flex-col gap-[2.4rem]"
      >
        <div
          data-component="Heading"
          className="flex gap-[4rem] w-full items-center"
        >
          <div className="h-[0.1rem] flex-1 bg-[color:var(--footer-text-color)]/50 min-w-[2rem] max-md:hidden"></div>
          <h2 className="text-5xl font-bold font-accent max-md:m-auto">
            Hotels
          </h2>
          <div className="h-[0.1rem] flex-1 bg-[color:var(--footer-text-color)]/50 min-w-[2rem] max-md:hidden"></div>
        </div>
        <div
          data-component="HotelsWrapper"
          className="flex flex-col md:flex-row justify-center w-full gap-8 md:gap-[8rem] px-4 md:px-0"
        >
          <div
            data-component="HotelContainer"
            className="flex flex-col gap-[1rem] md:gap-[2rem] items-center md:items-start"
          >
            <div
              data-component="Heading"
              className="text-4xl font-secondary font-bold"
            >
              <h3 className="font-accent font-black">Five Clover</h3>
            </div>
            <div
              data-component="HotelLinks"
              className="flex flex-col gap-[1rem] max-md:text-center"
            >
              <a
                href="https://www.monastery.fivecloverhotels.com/"
                target="_blank"
                className="text-2xl"
              >
                Monastery Road
              </a>
              <a
                href="https://www.abijo.fivecloverhotels.com/"
                target="_blank"
                className="text-2xl"
              >
                Abijo, GRA
              </a>
              <a
                href="https://ilupeju.fivecloverhotels.com/"
                target="_blank"
                className="text-2xl"
              >
                Ilupeju
              </a>
            </div>
          </div>
          <div
            data-component="HotelContainer"
            className="flex flex-col gap-[1rem] md:gap-[2rem] items-center md:items-start"
          >
            <div
              data-component="Heading"
              className="text-4xl font-secondary font-bold"
            >
              <h3 className="font-accent font-black">Caritas Inn</h3>
            </div>
            <div
              data-component="HotelLinks"
              className="flex flex-col gap-[1rem] max-md:text-center"
            >
              <a
                href="https://www.igbobi.caritasinn.com/"
                target="_blank"
                className="text-2xl"
              >
                Igbobi
              </a>
              <a
                href="https://www.ilasan.caritasinn.com/"
                target="_blank"
                className="text-2xl"
              >
                Ilasan
              </a>
              <a
                href="https://www.lekki.caritasinn.com/"
                target="_blank"
                className="text-2xl"
              >
                Lekki, Phase 1
              </a>
              <a
                href="https://www.yaba.caritasinn.com/"
                target="_blank"
                className="text-2xl"
              >
                Yaba
              </a>
            </div>
          </div>
          <div
            data-component="HotelContainer"
            className="flex flex-col gap-[1rem] md:gap-[2rem] items-center md:items-start"
          >
            <div
              data-component="Heading"
              className="text-4xl font-secondary font-bold"
            >
              <h3 className="font-accent font-black">Ring Ruby</h3>
            </div>
            <div
              data-component="HotelLinks"
              className="flex flex-col gap-[1rem] max-md:text-center"
            >
              <a
                href="https://www.bateye.ringrubyhotel.com/"
                target="_blank"
                className="text-2xl"
              >
                Ladipo Bateye
              </a>
              <a
                href="https://www.unitedestate.ringrubyhotel.com/"
                target="_blank"
                className="text-2xl"
              >
                United Estate
              </a>
              <a
                href="https://www.eso.ringrubyhotel.com/"
                target="_blank"
                className="text-2xl"
              >
                Eso close, ikeja GRA
              </a>
              <a
                href="https://www.oduduwa.ringrubyhotel.com/"
                target="_blank"
                className="text-2xl"
              >
                Oduduwa way, ikeja GRA
              </a>
              <a
                href="https://www.valuecounty.ringrubyhotel.com/"
                target="_blank"
                className="text-2xl"
              >
                Value County
              </a>
            </div>
          </div>
          <div
            data-component="HotelContainer"
            className="flex flex-col gap-[1rem] md:gap-[2rem] items-center md:items-start"
          >
            <div
              data-component="Heading"
              className="text-4xl font-secondary font-bold"
            >
              <h3 className="font-accent font-black">Cordis</h3>
            </div>
            <div
              data-component="HotelLinks"
              className="flex flex-col gap-[1rem] max-md:text-center"
            >
              <a
                href="https://www.thecordishotelikeja.com/"
                target="_blank"
                className="text-2xl"
              >
                Ikeja
              </a>
            </div>
          </div>
        </div>
      </div>
      <div className="h-[0.1rem] w-full bg-[color:var(--footer-text-color)]/50 min-w-[2rem]"></div>
      <nav aria-label="Legal" className="flex gap-[2rem] text-lg">
        <Link href="/privacy-policy" className="underline">
          Privacy Policy
        </Link>
        <Link href="/terms-of-service" className="underline">
          Terms of Service
        </Link>
        <RewardsFooterLink />
      </nav>
      <div
        data-component="Copyright"
        className="text-[color:var(--footer-text-color)]/50 text-2xl font-bold text-center"
      >
        Copyright &copy; {new Date().getFullYear()} Five Clover Hotel Groups. All rights
        reserved.
      </div>
    </footer>
  );
}
