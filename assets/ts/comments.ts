// Loads the Isso comment widget (layouts/partials/comments.html) when the reader presses "Show comments".
// Until then the page makes no request to the comments server.

const LOADING = "Loading comments…";
const UNAVAILABLE = "Comments are unavailable at the moment.";
const READY_TIMEOUT_MS = 10000;

function loadComments(
  thread: HTMLElement,
  endpoint: string,
  controls: HTMLElement,
  status: HTMLElement,
): void {
  const say = (text: string): void => {
    status.textContent = text;
    status.hidden = text === "";
  };
  say(LOADING);

  // The script can load while the server's API is failing; the form only appears once the API has answered.
  // The watcher stays on after the timeout, so a slow server still clears the message when it does answer.
  // Isso reads both fields on submit, even when hidden. Clear saved values in new posts and replies.
  const forms = new MutationObserver(() => {
    thread
      .querySelectorAll<HTMLInputElement>(
        'input[name="email"]:not(:disabled), input[name="website"]:not(:disabled)',
      )
      .forEach((input) => {
        input.value = "";
        input.disabled = true;
        input.closest<HTMLElement>(".isso-input-wrapper")?.style.setProperty("display", "none");
      });
    if (!controls.hidden && thread.querySelector(".isso-postbox")) {
      window.clearTimeout(timer);
      say("");
      // The slot kept its height so nothing moved while it was in use; the thread now takes its place.
      controls.hidden = true;
    }
  });
  forms.observe(thread, { childList: true, subtree: true });
  const timer = window.setTimeout(() => say(UNAVAILABLE), READY_TIMEOUT_MS);

  const script = document.createElement("script");
  // Isso reads its settings from the script element, so they are all set before it is attached.
  script.dataset.isso = endpoint;
  script.dataset.issoCss = "true";
  script.dataset.issoAvatar = "false";
  script.dataset.issoVote = "false";
  script.dataset.issoReplyNotifications = "false";
  script.async = true;
  script.src = `${endpoint}/js/embed.min.js`;
  script.addEventListener("error", () => {
    forms.disconnect();
    window.clearTimeout(timer);
    say(UNAVAILABLE);
  });
  document.head.append(script);
}

function setUpComments(): void {
  const thread = document.getElementById("isso-thread");
  const endpoint = thread?.dataset.commentsEndpoint;
  const controls = document.querySelector<HTMLElement>("[data-comments-controls]");
  const show = document.querySelector<HTMLButtonElement>("[data-comments-show]");
  const status = document.querySelector<HTMLElement>("[data-comments-status]");
  if (!thread || !endpoint || !controls || !show || !status) {
    return;
  }

  // A link to one comment (#isso-12) is itself a request to see it, so it needs no second press.
  if (/^#isso-\d+$/.test(window.location.hash)) {
    loadComments(thread, endpoint, controls, status);
    return;
  }

  show.hidden = false;
  show.addEventListener("click", () => {
    show.hidden = true;
    // The button is gone, so keyboard focus moves to the heading just above where the comments will appear.
    document.getElementById("post-comments-title")?.focus();
    loadComments(thread, endpoint, controls, status);
  });
}

setUpComments();
