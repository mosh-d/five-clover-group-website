"use client";

import { useEffect } from "react";
import { msUntilLagosHour } from "@/lib/pms/dates";

// Runs `callback` each time Lagos reaches one of `hours` o'clock (e.g. [0, 6]:
// midnight's new calendar day, 6am's new business day) - for what changes
// with the clock alone, with nothing on the server to announce it. A few
// seconds after the hour, so the server's day has turned too.
const SLACK_MS = 5000;

export default function useAtLagosHours(callback, hours) {
  const key = hours.join(",");
  useEffect(() => {
    const list = key.split(",").map(Number);
    let timer;
    const arm = () => {
      timer = setTimeout(() => {
        callback();
        arm();
      }, msUntilLagosHour(list) + SLACK_MS);
    };
    arm();
    return () => clearTimeout(timer);
  }, [callback, key]);
}
