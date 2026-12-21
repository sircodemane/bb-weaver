import { useEffect, useState } from "react";

/** How often the ages are drawn again. The shortest unit of an age is a minute. */
const TICK = 15_000;

/** The time now, drawn again often enough that each age stays right. */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), TICK);
    return () => clearInterval(timer);
  }, []);
  return now;
}
