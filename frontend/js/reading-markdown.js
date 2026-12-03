function renderReadingMarkdown(value) {
    const text = String(value ?? "");
    if (window.marked && window.DOMPurify?.isSupported) {
        // Normalize formatting characters before an opening Markdown heading.
        const markdown = text.replace(/^[\s\u200B-\u200D]+(?=#{1,6}[ \t])/u, "");
        return window.DOMPurify.sanitize(window.marked.parse(markdown), {
            USE_PROFILES: { html: true },
        });
    }

    const fallback = document.createElement("div");
    fallback.textContent = text;
    return fallback.innerHTML;
}
