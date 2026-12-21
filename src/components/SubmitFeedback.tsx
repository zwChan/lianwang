"use client";
import { useEffect } from "react";

// How long a form stays marked at least, so a quick second tap is always caught.
const SHORTEST_MS = 400;
// A form whose answer never comes is released, so nobody is locked out of trying again.
const LONGEST_MS = 10_000;

/**
 * Shows that a tap was received, for every form on every page, and ignores a second tap
 * while the first is on its way. A form that was just sent is marked `data-busy`, which
 * the stylesheet turns into a dimmed button with a turning ring; the mark comes off when
 * the page changes in answer. Mounted once in the root layout, so a new form needs nothing.
 */
export function SubmitFeedback() {
  useEffect(() => {
    const sent = new Map<HTMLFormElement, number>();
    const release = (form: HTMLFormElement) => {
      delete form.dataset.busy;
      sent.delete(form);
    };
    const onSubmit = (event: SubmitEvent) => {
      const form = event.target;
      if (!(form instanceof HTMLFormElement)) return;
      if (sent.has(form) || form.querySelector("[data-uploading]")) {
        // Already on its way: a double tap must not post twice. Or a picture is still
        // uploading: sent now, the form would go without it.
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      // After this event has run its course: a form that refused to send (a missing field) is never marked.
      queueMicrotask(() => {
        if (event.defaultPrevented && !form.action.startsWith("javascript:")) return;
        form.dataset.busy = "";
        sent.set(form, Date.now());
        setTimeout(() => release(form), LONGEST_MS);
      });
    };
    // The answer to a form shows as a change on the page: a notice, a new reply, a different count.
    const answered = new MutationObserver(() => {
      for (const [form, at] of sent) {
        const wait = SHORTEST_MS - (Date.now() - at);
        if (wait <= 0) release(form);
        else setTimeout(() => release(form), wait);
      }
    });
    document.addEventListener("submit", onSubmit, true);
    answered.observe(document.body, { childList: true, subtree: true, characterData: true });
    return () => {
      document.removeEventListener("submit", onSubmit, true);
      answered.disconnect();
    };
  }, []);
  return null;
}
