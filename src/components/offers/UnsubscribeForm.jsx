"use client";

import { useEffect, useState } from "react";
import { API_BASE_URL } from "@/lib/pms/client";

// One tap to stop offer emails (backend phase-109). The page only asks the
// server whose address it is; nothing changes until the guest presses the
// button, so a mail scanner opening the link unsubscribes no one.
export default function UnsubscribeForm() {
  const [token, setToken] = useState(null);
  const [info, setInfo] = useState(null);
  const [state, setState] = useState("loading");

  // The token is in the address, which only the browser has (the page is
  // static), so it is read once the page is showing.
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("t");
    const ask = t
      ? fetch(`${API_BASE_URL}/api/marketing/email/unsubscribe?t=${encodeURIComponent(t)}`).then((r) => (r.ok ? r.json() : Promise.reject(r)))
      : Promise.reject(new Error("no token"));
    ask
      .then((data) => {
        setToken(t);
        setInfo(data);
        setState(data.done ? "done" : "ready");
      })
      .catch(() => setState("invalid"));
  }, []);

  const unsubscribe = async () => {
    setState("working");
    try {
      const r = await fetch(`${API_BASE_URL}/api/marketing/email/unsubscribe`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ t: token }),
      });
      setState(r.ok ? "done" : "failed");
    } catch {
      setState("failed");
    }
  };

  const heading = "text-6xl font-bold text-[color:var(--emphasis)] mb-[3rem]";
  if (state === "loading") return <p className="text-2xl">One moment…</p>;
  if (state === "invalid") {
    return (
      <>
        <h1 className={heading}>Unsubscribe</h1>
        <p className="text-2xl">This link is not valid. Use the Unsubscribe link in the latest email you received from us.</p>
      </>
    );
  }
  if (state === "done") {
    return (
      <>
        <h1 className={heading}>You are unsubscribed</h1>
        <p className="text-2xl">
          {info?.email ? <><strong>{info.email}</strong> will </> : "You will "}
          get no more offers or news from Five Clover Hotels Group, Caritas Inn or Ring Ruby. Booking confirmations still come as usual.
        </p>
        <p className="text-xl mt-[2rem] opacity-70">Changed your mind? Tick &quot;Send me offers and news&quot; the next time you book.</p>
      </>
    );
  }
  return (
    <>
      <h1 className={heading}>Stop offer emails?</h1>
      <p className="text-2xl mb-[3rem]">
        {info?.email ? <>For <strong>{info.email}</strong>: </> : null}
        you will get no more offers or news from Five Clover Hotels Group, Caritas Inn or Ring Ruby. Booking confirmations still come as usual.
      </p>
      {state === "failed" && <p className="text-xl text-red-700 mb-[2rem]">That did not go through. Check your connection and try again.</p>}
      <button
        type="button"
        onClick={unsubscribe}
        disabled={state === "working"}
        className="px-[3rem] py-[1.4rem] rounded-lg bg-[color:var(--emphasis)] text-white text-2xl font-bold cursor-pointer disabled:opacity-50"
      >
        {state === "working" ? "Unsubscribing…" : "Unsubscribe"}
      </button>
    </>
  );
}
