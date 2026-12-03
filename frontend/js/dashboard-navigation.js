(() => {
    const navbar = document.getElementById("navbar");
    const readings = document.getElementById("readings");
    const homeLink = navbar.querySelector('.dashboard-nav-link[href="#"]');
    const readingsLink = navbar.querySelector('.dashboard-nav-link[href="#readings"]');

    function updateActiveSection() {
        const scrollMargin = parseFloat(getComputedStyle(readings).scrollMarginTop) || 0;
        const headerBottom = navbar.getBoundingClientRect().bottom;
        const showReadings = readings.getBoundingClientRect().top <= Math.max(scrollMargin, headerBottom) + 1;
        const activeLink = showReadings ? readingsLink : homeLink;
        const inactiveLink = showReadings ? homeLink : readingsLink;
        activeLink.setAttribute("aria-current", "location");
        inactiveLink.removeAttribute("aria-current");
    }

    window.addEventListener("scroll", updateActiveSection, { passive: true });
    window.addEventListener("resize", updateActiveSection);
    window.addEventListener("hashchange", updateActiveSection);
    new ResizeObserver(updateActiveSection).observe(navbar);
    updateActiveSection();
})();
