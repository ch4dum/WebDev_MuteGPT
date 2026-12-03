(() => {
    const navbar = document.getElementById("navbar");
    const readings = document.getElementById("readings");
    const homeLink = navbar.querySelector('.dashboard-nav-link[href="#"]');
    const readingsLink = navbar.querySelector('.dashboard-nav-link[href="#readings"]');

    function setActiveSection(showReadings) {
        const activeLink = showReadings ? readingsLink : homeLink;
        const inactiveLink = showReadings ? homeLink : readingsLink;
        activeLink.setAttribute("aria-current", "location");
        inactiveLink.removeAttribute("aria-current");
    }

    function updateActiveSection() {
        const page = document.documentElement;
        const viewportHeight = page.clientHeight;
        const maxScroll = page.scrollHeight - viewportHeight;
        const atPageEnd = maxScroll > 0 && window.scrollY >= maxScroll - 1;
        const readingsInUpperHalf = readings.getBoundingClientRect().top <= viewportHeight / 2;
        setActiveSection(readingsInUpperHalf || atPageEnd);
    }

    homeLink.addEventListener("click", () => setActiveSection(false));
    readingsLink.addEventListener("click", () => setActiveSection(true));
    window.addEventListener("scroll", updateActiveSection, { passive: true });
    window.addEventListener("resize", updateActiveSection);
    window.addEventListener("hashchange", updateActiveSection);
    new ResizeObserver(updateActiveSection).observe(navbar);
    updateActiveSection();
})();
