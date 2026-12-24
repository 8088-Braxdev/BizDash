// Mobile menu and smooth scroll for in-page links.
const menuToggle = document.getElementById("menu-toggle");
const mainNav = document.getElementById("main-nav");
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

if (menuToggle && mainNav) {
  const setMenu = function (open) {
    mainNav.classList.toggle("nav-open", open);
    menuToggle.setAttribute("aria-expanded", String(open));
  };

  menuToggle.addEventListener("click", function () {
    setMenu(!mainNav.classList.contains("nav-open"));
  });

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") setMenu(false);
  });

  document.addEventListener("click", function (e) {
    if (!mainNav.classList.contains("nav-open")) return;
    if (mainNav.contains(e.target) || menuToggle.contains(e.target)) return;
    setMenu(false);
  });

  mainNav.querySelectorAll('a[href^="#"]').forEach(function (link) {
    link.addEventListener("click", function (e) {
      const target = document.querySelector(link.getAttribute("href"));
      if (!target) return;
      e.preventDefault();
      target.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" });
      setMenu(false);
    });
  });
}
