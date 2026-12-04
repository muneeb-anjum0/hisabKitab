const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

for (const controls of document.querySelectorAll(".screenshot-controls")) {
  const [previous, next] = controls.querySelectorAll("button");
  const strip = document.getElementById(next.getAttribute("aria-controls"));
  const [firstCard, secondCard] = strip.children;

  function updateControls() {
    const maxScroll = strip.scrollWidth - strip.clientWidth;
    controls.hidden = maxScroll <= 1;
    previous.setAttribute("aria-disabled", strip.scrollLeft <= 1);
    next.setAttribute("aria-disabled", strip.scrollLeft >= maxScroll - 1);
  }

  for (const button of [previous, next]) {
    button.addEventListener("click", () => {
      if (button.getAttribute("aria-disabled") === "true") return;
      const cardStep = secondCard.offsetLeft - firstCard.offsetLeft;
      strip.scrollBy({
        left: cardStep * Number(button.dataset.scroll),
        behavior: reducedMotion.matches ? "instant" : "smooth",
      });
    });
  }

  strip.addEventListener("scroll", updateControls, { passive: true });
  new ResizeObserver(updateControls).observe(strip);
  updateControls();
}
