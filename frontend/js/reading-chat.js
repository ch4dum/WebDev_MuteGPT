function createReadingChatControls(chatMessages, typingIndicator) {
    function scrollToBottom() {
        setTimeout(() => {
            chatMessages.scrollTop = chatMessages.scrollHeight;
        }, 100);
    }

    function showTyping(show) {
        typingIndicator.classList.toggle("hidden", !show);
        if (show) scrollToBottom();
    }

    return { scrollToBottom, showTyping };
}

function escapeReadingHtml(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}
