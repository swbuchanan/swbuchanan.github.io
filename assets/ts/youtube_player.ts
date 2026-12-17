// Swaps a YouTube thumbnail link (layouts/shortcodes/yt.html) for the real player.
// It touches the page only through the link it is given, so tests can drive it without a browser.

// What the player may do: the delegations YouTube's own embed code asks for.
const ALLOW =
  "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";

export interface ClickLike {
  button: number;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  defaultPrevented: boolean;
  preventDefault(): void;
}

// The privacy-enhanced player, told to start at once (where the browser allows it) and to play inline on iOS.
export function embedUrl(id: string, start?: string): string {
  const query = new URLSearchParams({ autoplay: "1", playsinline: "1" });
  if (start) {
    query.set("start", start);
  }
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?${query}`;
}

// Replaces the link with the player and moves keyboard focus into it; returns the player.
export function play(link: HTMLAnchorElement): HTMLIFrameElement {
  const { ytId = "", ytTitle = "", ytStart } = link.dataset;
  const player = link.ownerDocument.createElement("iframe");
  player.className = "yt__player";
  player.src = embedUrl(ytId, ytStart);
  player.title = ytTitle;
  player.allow = ALLOW;
  player.allowFullscreen = true;
  // YouTube refuses to play an embed that sends no referrer.
  player.referrerPolicy = "strict-origin-when-cross-origin";
  link.replaceWith(player);
  player.focus();
  return player;
}

// A plain click plays the video here; a click that asks for a new tab or window still follows the link.
export function onClick(link: HTMLAnchorElement, event: ClickLike): void {
  const modified = event.altKey || event.ctrlKey || event.metaKey || event.shiftKey;
  if (event.defaultPrevented || event.button !== 0 || modified) {
    return;
  }
  event.preventDefault();
  play(link);
}
