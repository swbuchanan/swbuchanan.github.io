// Add copy button to <pre> blocks
document.addEventListener("DOMContentLoaded", function () {
  const preBlocks = document.querySelectorAll("pre");

  preBlocks.forEach(function (block) {
    // A fence with linenos=table puts its line numbers in a <pre> of their own; only the code
    // gets a button.
    if (block.closest(".lntd:first-child")) {
      return;
    }

    const copyButton = document.createElement("button");
    copyButton.classList.add("copy-button");
    copyButton.type = "button";
    copyButton.setAttribute("aria-label", "Copy code to clipboard");

    // copy and check SVG icons
    const svgCopy =
      '<svg aria-hidden="true" focusable="false" role="img" viewBox="0 0 16 16" width="1rem" height="1rem" fill="currentColor" class="octicon octicon-copy"><path d="M0 6.75C0 5.784.784 5 1.75 5h1.5a.75.75 0 0 1 0 1.5h-1.5a.25.25 0 0 0-.25.25v7.5c0 .138.112.25.25.25h7.5a.25.25 0 0 0 .25-.25v-1.5a.75.75 0 0 1 1.5 0v1.5A1.75 1.75 0 0 1 9.25 16h-7.5A1.75 1.75 0 0 1 0 14.25Z"></path><path d="M5 1.75C5 .784 5.784 0 6.75 0h7.5C15.216 0 16 .784 16 1.75v7.5A1.75 1.75 0 0 1 14.25 11h-7.5A1.75 1.75 0 0 1 5 9.25Zm1.75-.25a.25.25 0 0 0-.25.25v7.5c0 .138.112.25.25.25h7.5a.25.25 0 0 0 .25-.25v-7.5a.25.25 0 0 0-.25-.25Z"></path></svg>';
    // const svgCopy =
    //   '<svg stroke="currentColor" fill="none" stroke-width="2" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round" class="icon-sm" height="1em" width="1em" xmlns="http://www.w3.org/2000/svg"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"></path><rect x="8" y="2" width="8" height="4" rx="1" ry="1"></rect></svg>';
    const svgCopied =
      '<svg aria-hidden="true" focusable="false" role="img" viewBox="0 0 16 16" width="1rem" height="1rem" fill="currentColor" class="octicon octicon-check"><path d="M13.78 4.22a.75.75 0 0 1 0 1.06l-7.25 7.25a.75.75 0 0 1-1.06 0L2.22 9.28a.751.751 0 0 1 .018-1.042.751.751 0 0 1 1.042-.018L6 10.94l6.72-6.72a.75.75 0 0 1 1.06 0Z"></path></svg>';

    copyButton.innerHTML = svgCopy;

    copyButton.addEventListener("click", function () {
      // Copy the source text: Chroma wraps each line of a language-tagged block in an element
      // that innerText would end with an extra newline, and inline line numbers are not code.
      const source = (block.querySelector("code") || block).cloneNode(true);
      source.querySelectorAll(".copy-button, .ln").forEach((element) => element.remove());
      const textToCopy = source.textContent;

      copyButton.innerHTML = svgCopied;
      copyButton.setAttribute("aria-label", "Code copied");

      navigator.clipboard
        .writeText(textToCopy)
        .then(() => {
          setTimeout(() => {
            copyButton.innerHTML = svgCopy;
            copyButton.setAttribute("aria-label", "Copy code to clipboard");
          }, 2000);
        })
        .catch((err) => {
          console.error("Unable to copy text to clipboard", err);
          copyButton.innerHTML = svgCopy;
          copyButton.setAttribute("aria-label", "Copy code to clipboard");
        });
    });

    block.appendChild(copyButton);
  });
});

// Dark mode toggle
let darkMode = localStorage.getItem("darkMode");
const darkModeToggle = document.querySelectorAll("#dark-mode-toggle");

const enableDarkMode = () => {
  document.body.classList.add("darkmode");
  localStorage.setItem("darkMode", "enabled");
  darkModeToggle.forEach((toggle) => toggle.setAttribute("aria-pressed", "true"));
};

const disableDarkMode = () => {
  document.body.classList.remove("darkmode");
  localStorage.removeItem("darkMode");
  darkModeToggle.forEach((toggle) => toggle.setAttribute("aria-pressed", "false"));
};

if (darkMode === "enabled") {
  enableDarkMode();
} else {
  darkModeToggle.forEach((toggle) => toggle.setAttribute("aria-pressed", "false"));
}

darkModeToggle.forEach((toggle) => {
  toggle.addEventListener("click", () => {
    darkMode = localStorage.getItem("darkMode");
    if (darkMode !== "enabled") {
      enableDarkMode();
    } else {
      disableDarkMode();
    }
  });
});

// Scroll to top button
const backToTopButton = document.getElementById("back-to-top");

if (backToTopButton) {
  backToTopButton.addEventListener("click", () => {
    window.scrollTo({
      top: 0,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  });
}
