// src/teacher/pages/ChatThreadPage.tsx — one student's thread as a page.
// Phones/tablets: the thread covers the whole screen like Telegram (its own
// header with a back button, no app top bar or tab bar) and follows the
// visible viewport, so the composer sits right on top of the keyboard.
// Laptops: the thread fills the page under the app's top bar.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useParams } from "react-router-dom";
import { useChatThreadQuery } from "@/hooks/queries/useChat";
import { useGoBack } from "@/hooks/useNavigationHistory";
import { useTopBar } from "../components/topBar";
import { ChatThread } from "../components/chat/ChatThread";

const PHONE = "(max-width: 959px)";

const useIsPhone = () => {
  const [phone, setPhone] = useState(() => window.matchMedia(PHONE).matches);
  useEffect(() => {
    const mq = window.matchMedia(PHONE);
    const on = () => setPhone(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return phone;
};

/** Phones: a fixed layer that always matches the visible screen (keyboard included). */
const FullScreen = ({ children }: { children: React.ReactNode }) => {
  const boxRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const vv = window.visualViewport;
    const fit = () => {
      const box = boxRef.current;
      if (!box) return;
      box.style.top = `${vv?.offsetTop ?? 0}px`;
      const height = vv?.height ?? window.innerHeight;
      box.style.height = `${height}px`;
      // Keyboard up: no home-indicator gap under the message bar.
      box.toggleAttribute("data-kb", window.innerHeight - height > 120);
    };
    fit();
    // The page behind must not scroll (iOS drags it under a fixed layer).
    const html = document.documentElement;
    const before = { html: html.style.overflow, body: document.body.style.overflow };
    html.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    window.addEventListener("resize", fit);
    vv?.addEventListener("resize", fit);
    vv?.addEventListener("scroll", fit);
    return () => {
      html.style.overflow = before.html;
      document.body.style.overflow = before.body;
      window.removeEventListener("resize", fit);
      vv?.removeEventListener("resize", fit);
      vv?.removeEventListener("scroll", fit);
    };
  }, []);

  // Inside .us (theme tokens) but outside the animated page, so `fixed` is the screen.
  const host = document.querySelector<HTMLElement>(".us") ?? document.body;
  return createPortal(
    <div ref={boxRef} className="tg-full">
      {children}
    </div>,
    host,
  );
};

export const ChatThreadPage = () => {
  const { studentId = "" } = useParams<{ studentId: string }>();
  const { data } = useChatThreadQuery(studentId);
  const bar = useTopBar();
  const goBack = useGoBack("/chat");
  const phone = useIsPhone();
  const boxRef = useRef<HTMLDivElement>(null);
  const name = data ? `${data.student.firstName} ${data.student.lastName}` : "";

  // Laptops: back button + name in the shared top bar.
  useEffect(() => {
    if (!bar || phone) return;
    bar.set({ title: name, back: { to: "/chat" }, collapsed: true });
    return () => bar.set(null);
  }, [bar, name, phone]);

  // Laptops: fill the rest of the window under the top bar.
  useLayoutEffect(() => {
    if (phone) return;
    const fit = () => {
      const box = boxRef.current;
      if (!box) return;
      box.style.height = `${Math.max(280, window.innerHeight - box.getBoundingClientRect().top - 12)}px`;
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [phone]);

  if (phone) {
    return (
      <FullScreen>
        <ChatThread studentId={studentId} full onBack={goBack} />
      </FullScreen>
    );
  }

  return (
    <div ref={boxRef} className="flex flex-col">
      <ChatThread studentId={studentId} />
    </div>
  );
};
