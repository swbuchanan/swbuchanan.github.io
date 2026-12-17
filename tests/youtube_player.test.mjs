import assert from "node:assert/strict";
import { test } from "node:test";
import { embedUrl, onClick } from "../assets/ts/youtube_player.ts";

// Just enough of a document for the thumbnail link and the player that replaces it.
function fakeLink(dataset) {
  const page = { children: [] };
  const document = {
    createElement(tag) {
      return {
        tag,
        focused: false,
        focus() {
          this.focused = true;
        },
      };
    },
  };
  const link = {
    tag: "a",
    dataset,
    ownerDocument: document,
    replaceWith(node) {
      page.children[page.children.indexOf(link)] = node;
    },
  };
  page.children.push(link);
  return { page, link };
}

function fakeClick(overrides = {}) {
  return {
    button: 0,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    defaultPrevented: false,
    prevented: false,
    preventDefault() {
      this.prevented = true;
    },
    ...overrides,
  };
}

test("builds a privacy-enhanced autoplay URL", () => {
  assert.equal(
    embedUrl("dQw4w9WgXcQ"),
    "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&playsinline=1",
  );
  assert.equal(
    embedUrl("dQw4w9WgXcQ", "90"),
    "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&playsinline=1&start=90",
  );
});

test("a plain click replaces the link with a focused, titled player", () => {
  const { page, link } = fakeLink({ ytId: "dQw4w9WgXcQ", ytTitle: "A song", ytStart: "90" });
  const click = fakeClick();
  onClick(link, click);

  assert.equal(click.prevented, true);
  const [player] = page.children;
  assert.equal(player.tag, "iframe");
  assert.equal(player.className, "yt__player");
  assert.equal(
    player.src,
    "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&playsinline=1&start=90",
  );
  assert.equal(player.title, "A song");
  assert.match(player.allow, /(^|; )autoplay(;|$)/);
  assert.equal(player.allowFullscreen, true);
  assert.equal(player.referrerPolicy, "strict-origin-when-cross-origin");
  assert.equal(player.focused, true);
});

for (const [name, overrides] of [
  ["a ctrl-click", { ctrlKey: true }],
  ["a cmd-click", { metaKey: true }],
  ["a shift-click", { shiftKey: true }],
  ["an alt-click", { altKey: true }],
  ["a middle click", { button: 1 }],
  ["an already handled click", { defaultPrevented: true }],
]) {
  test(`${name} follows the link to YouTube`, () => {
    const { page, link } = fakeLink({ ytId: "dQw4w9WgXcQ", ytTitle: "A song" });
    const click = fakeClick(overrides);
    onClick(link, click);
    assert.equal(click.prevented, false);
    assert.equal(page.children[0], link);
  });
}
