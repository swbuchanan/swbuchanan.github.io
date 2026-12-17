// Makes each YouTube thumbnail link (layouts/shortcodes/yt.html) play its video in the page when pressed.

import { onClick } from "./youtube_player";

document.querySelectorAll<HTMLAnchorElement>("a[data-yt-id]").forEach((link) => {
  link.addEventListener("click", (event) => onClick(link, event));
});
