// src/hooks/useScrollLock.ts — teacher panel sheets: the page behind an open
// sheet doesn't scroll (a swipe on the sheet used to drag the page on phones).
// Counted, so stacked sheets (a confirm over a form) unlock only at the end.
// CSS: `html.u-lock` in teacher/theme/ustoz.css.
import { useEffect } from "react";

let locks = 0;

export const useScrollLock = (active: boolean) => {
  useEffect(() => {
    if (!active) return;
    if (locks++ === 0) document.documentElement.classList.add("u-lock");
    return () => {
      if (--locks === 0) document.documentElement.classList.remove("u-lock");
    };
  }, [active]);
};
