"use client";

import Image from "next/image";
import { TfiMapAlt } from "react-icons/tfi";

import { Fragment, useState } from "react";
import FONTS from "@/utils/fonts";
import { branchesOf } from "@/lib/branches";

import fiveclover from "@/assets/home/reservation/fiveclover.webp";
import ringruby from "@/assets/home/reservation/ringruby.webp";
import caritas from "@/assets/home/reservation/caritas.webp";
import cordis from "@/assets/home/reservation/cordis.webp";

//Logos
import fivecloverlogo from "@/assets/home/reservation/logos/five-clover-logo.webp";
import ringrubylogo from "@/assets/home/reservation/logos/ring-ruby-logo.webp";
import caritaslogo from "@/assets/home/reservation/logos/caritas-logo.webp";
import cordislogo from "@/assets/home/reservation/logos/cordis-logo.webp";

// The Reserve cards' links: one real branch list (lib/branches.js), shared
// with the Hotel structured data, so the page and its JSON-LD can't disagree.
function BranchLinks({ brand, hoverClass }) {
  const items = branchesOf(brand);
  return items.map((branch, index) => (
    <Fragment key={branch.id}>
      <a
        href={branch.url}
        target="_blank"
        rel="noopener noreferrer"
        className={`p-[2rem] flex items-start hover:bg-black/70 ${hoverClass} hover:transition-all hover:animate-[pulse_1s_infinite] gap-[1rem] justify-center w-full text-center text-lg`}
      >
        <TfiMapAlt size="2rem" />
        {branch.label}
      </a>
      {index < items.length - 1 && <hr className="w-full opacity-40" />}
    </Fragment>
  ));
}

export default function Reservation() {
  const [flippedCard, setFlippedCard] = useState(null);

  return (
    <div
      id="reservation"
      className="p-[12rem] max-sm:px-[1rem] flex flex-col items-center gap-[6rem]"
    >
      <div className="flex flex-col items-center gap-[1.8rem]">
        <h1 className="font-accent text-[5.3rem] font-bold text-center">
          Make a Reservation
        </h1>
        <p className={`${FONTS.body} text-[2.2rem] text-center`}>
          Make a selection based on your brand or location choice.
        </p>
      </div>
      <div className="flex gap-[6rem] max-lg:gap-[12rem] flex-wrap w-full justify-center">
        {/* Five Clover Card */}
        <div
          id="fc-reservation"
          className="flex flex-col items-center gap-[3rem]"
        >
          <h2 className="text-[2.7rem]">Five Clover</h2>
          <div
            className="perspective-1000 h-[60rem] aspect-[9/16] cursor-pointer"
            onMouseEnter={() => setFlippedCard("fiveclover")}
            onMouseLeave={() => setFlippedCard(null)}
            onClick={() =>
              setFlippedCard(flippedCard === "fiveclover" ? null : "fiveclover")
            }
          >
            <div
              className={`relative w-full h-full transition-transform duration-700 preserve-3d ${
                flippedCard === "fiveclover" ? "rotate-y-180" : ""
              }`}
            >
              <div
                className="absolute inset-0 backface-hidden flex items-center justify-center bg-cover text-white shadow-xl"
                style={{
                  backgroundImage: `linear-gradient(hsla(38, 49%, 51%, .6), hsla(38, 49%, 51%, .4)), url(${fiveclover.src})`,
                  backgroundBlendMode: "soft-light",
                }}
              >
                <p
                  className="text-2xl hidden max-lg:block self-end p-[1.6rem] w-full text-center"
                  style={{
                    background:
                      "linear-gradient(to bottom, transparent, hsla(38, 49%, 15%, .7)",
                    backgroundBlendMode: "multiply",
                  }}
                >
                  Tap to view locations
                </p>
              </div>
              <div
                className="absolute inset-0 backface-hidden rotate-y-180 flex flex-col items-center justify-center bg-cover text-white shadow-xl"
                style={{
                  backgroundImage: `linear-gradient(hsla(38, 49%, 10%, 1), hsla(38, 49%, 30%, 1)), url(${fiveclover.src})`,
                  backgroundBlendMode: "multiply",
                }}
              >
                <div className="w-[12rem] h-[12rem] absolute top-0 m-auto">
                  <Image
                    src={fivecloverlogo}
                    alt="Five Clover Hotel logo"
                    fill
                    sizes="12rem"
                    className="object-contain"
                  />
                </div>
                <div className="w-full px-[4rem] flex flex-col items-center">
                  <BranchLinks brand="fc" hoverClass="hover:text-[var(--emphasis)]" />
                </div>
                <p
                  className="text-2xl hidden max-lg:block absolute bottom-0 self-end p-[1.6rem] w-full text-center"
                  style={{
                    background:
                      "linear-gradient(to bottom, transparent, hsla(38, 49%, 15%, .7)",
                    backgroundBlendMode: "multiply",
                  }}
                >
                  Tap to flip back
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* RingRuby Card */}
        <div
          id="rr-reservation"
          className="flex flex-col items-center gap-[3rem]"
        >
          <h2 className="text-[2.7rem]">Ringruby</h2>
          <div
            className="perspective-1000 h-[60rem] aspect-[9/16] cursor-pointer"
            onMouseEnter={() => setFlippedCard("ringruby")}
            onMouseLeave={() => setFlippedCard(null)}
            onClick={() =>
              setFlippedCard(flippedCard === "ringruby" ? null : "ringruby")
            }
          >
            <div
              className={`relative w-full h-full transition-transform duration-700 preserve-3d ${
                flippedCard === "ringruby" ? "rotate-y-180" : ""
              }`}
            >
              <div
                className="absolute inset-0 backface-hidden flex items-center justify-center bg-cover text-white shadow-xl"
                style={{
                  backgroundImage: `linear-gradient(hsla(359, 78%, 51%, .6), hsla(359, 78%, 51%, .6)), url(${ringruby.src})`,
                  backgroundBlendMode: "soft-light",
                }}
              >
                <p
                  className="text-2xl hidden max-lg:block self-end p-[1.6rem] w-full text-center"
                  style={{
                    background:
                      "linear-gradient(to bottom, transparent, hsla(359, 50%, 10%, .7)",
                    backgroundBlendMode: "multiply",
                  }}
                >
                  Tap to view locations
                </p>
              </div>
              <div
                className="absolute inset-0 backface-hidden rotate-y-180 flex flex-col items-center justify-center bg-cover text-white shadow-xl"
                style={{
                  backgroundImage: `linear-gradient(hsla(359, 78%, 10%, 1), hsla(359, 78%, 30%, 1)), url(${ringruby.src})`,
                  backgroundBlendMode: "multiply",
                }}
              >
                <div className="w-[12rem] h-[12rem] absolute top-0 m-auto">
                  <Image
                    src={ringrubylogo}
                    alt="Ring Ruby Hotel logo"
                    fill
                    sizes="12rem"
                    className="object-contain"
                  />
                </div>
                <div className="w-full px-[4rem] flex flex-col items-center">
                  <BranchLinks brand="rr" hoverClass="hover:text-[var(--ringruby)]" />
                </div>
                <p
                  className="text-2xl hidden max-lg:block absolute bottom-0 self-end p-[1.6rem] w-full text-center"
                  style={{
                    background:
                      "linear-gradient(to bottom, transparent, hsla(359, 50%, 10%, .7)",
                    backgroundBlendMode: "multiply",
                  }}
                >
                  Tap to flip back
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Caritas Card */}
        <div
          id="ci-reservation"
          className="flex flex-col items-center gap-[3rem]"
        >
          <h2 className="text-[2.7rem]">Caritas</h2>
          <div
            className="perspective-1000 h-[60rem] aspect-[9/16] cursor-pointer"
            onMouseEnter={() => setFlippedCard("caritas")}
            onMouseLeave={() => setFlippedCard(null)}
            onClick={() =>
              setFlippedCard(flippedCard === "caritas" ? null : "caritas")
            }
          >
            <div
              className={`relative w-full h-full transition-transform duration-700 preserve-3d ${
                flippedCard === "caritas" ? "rotate-y-180" : ""
              }`}
            >
              <div
                className="absolute inset-0 backface-hidden flex items-center justify-center bg-cover text-white shadow-xl"
                style={{
                  backgroundImage: `linear-gradient(hsla(24, 93%, 45%, .4), hsla(24, 93%, 45%, .4)), url(${caritas.src})`,
                  backgroundBlendMode: "soft-light",
                }}
              >
                <p
                  className="text-2xl hidden max-lg:block self-end p-[1.6rem] w-full text-center"
                  style={{
                    background:
                      "linear-gradient(to bottom, transparent, hsla(24, 70%, 10%, .7)",
                    backgroundBlendMode: "multiply",
                  }}
                >
                  Tap to view locations
                </p>
              </div>
              <div
                className="absolute inset-0 backface-hidden rotate-y-180 flex flex-col items-center justify-center bg-cover text-white shadow-xl"
                style={{
                  backgroundImage: `linear-gradient(hsla(24, 93%, 10%, 1), hsla(24, 93%, 30%, 1)), url(${caritas.src})`,
                  backgroundBlendMode: "multiply",
                }}
              >
                <div className="w-[12rem] h-[12rem] absolute top-0 m-auto">
                  <Image
                    src={caritaslogo}
                    alt="Caritas Inn logo"
                    fill
                    sizes="12rem"
                    className="object-contain"
                  />
                </div>
                <div className="w-full px-[4rem] flex flex-col items-center">
                  <BranchLinks brand="ci" hoverClass="hover:text-[var(--caritas)]" />
                </div>
                <p
                  className="text-2xl hidden max-lg:block absolute bottom-0 self-end p-[1.6rem] w-full text-center"
                  style={{
                    background:
                      "linear-gradient(to bottom, transparent, hsla(24, 70%, 10%, .7)",
                    backgroundBlendMode: "multiply",
                  }}
                >
                  Tap to flip back
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Cordis Card */}
        <div
          id="tc-reservation"
          className="flex flex-col items-center gap-[3rem]"
        >
          <h2 className="text-[2.7rem]">The Cordis</h2>
          <div
            className="perspective-1000 h-[60rem] aspect-[9/16] cursor-pointer"
            onMouseEnter={() => setFlippedCard("cordis")}
            onMouseLeave={() => setFlippedCard(null)}
            onClick={() =>
              setFlippedCard(flippedCard === "cordis" ? null : "cordis")
            }
          >
            <div
              className={`relative w-full h-full transition-transform duration-700 preserve-3d ${
                flippedCard === "cordis" ? "rotate-y-180" : ""
              }`}
            >
              <div
                className="absolute inset-0 backface-hidden flex items-center justify-center bg-cover text-white shadow-xl"
                style={{
                  backgroundImage: `linear-gradient(hsla(47, 70%, 50%, .6), hsla(47, 70%, 50%, .6)), url(${cordis.src})`,
                  backgroundBlendMode: "soft-light",
                }}
              >
                <p
                  className="text-2xl hidden max-lg:block self-end p-[1.6rem] w-full text-center"
                  style={{
                    background:
                      "linear-gradient(to bottom, transparent, hsla(47, 60%, 10%, .7)",
                    backgroundBlendMode: "multiply",
                  }}
                >
                  Tap to view locations
                </p>
              </div>
              <div
                className="absolute inset-0 backface-hidden rotate-y-180 flex flex-col items-center justify-center bg-cover text-white shadow-xl"
                style={{
                  backgroundImage: `linear-gradient(hsla(47, 70%, 10%, 1), hsla(47, 70%, 30%, 1)), url(${cordis.src})`,
                  backgroundBlendMode: "multiply",
                }}
              >
                <div className="w-[12rem] h-[12rem] absolute top-0 m-auto">
                  <Image
                    src={cordislogo}
                    alt="The Cordis Hotel logo"
                    fill
                    sizes="12rem"
                    className="object-contain"
                  />
                </div>
                <div className="w-full px-[4rem] flex flex-col items-center">
                  <a
                    href="https://www.thecordishotelikeja.com/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-[2rem] flex items-start hover:text-[var(--cordis)] hover:bg-black/70 hover:transition-all hover:animate-[pulse_1s_infinite] gap-[1rem] justify-center w-full text-center text-lg"
                  >
                    <TfiMapAlt size="2rem" />
                    Ikeja
                  </a>
                </div>
                <p
                  className="text-2xl hidden max-lg:block absolute bottom-0 self-end p-[1.6rem] w-full text-center"
                  style={{
                    background:
                      "linear-gradient(to bottom, transparent, hsla(47, 60%, 10%, .7)",
                    backgroundBlendMode: "multiply",
                  }}
                >
                  Tap to flip back
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
