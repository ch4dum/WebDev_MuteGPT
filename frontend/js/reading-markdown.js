function renderReadingMarkdown(value) {
    const text = String(value ?? "");
    if (window.marked && window.DOMPurify?.isSupported) {
        return window.DOMPurify.sanitize(window.marked.parse(text), {
            USE_PROFILES: { html: true },
        });
    }

    const fallback = document.createElement("div");
    fallback.textContent = text;
    return fallback.innerHTML;
}
