const READING_BUSY_MESSAGE = "ตอนนี้ AI มีผู้ใช้งานมาก ลองใหม่อีกครั้งในอีกสักครู่";

function createReadingChatControls(chatMessages, typingIndicator) {
    let pendingRetry;

    function scrollToBottom() {
        setTimeout(() => {
            chatMessages.scrollTop = chatMessages.scrollHeight;
        }, 100);
    }

    function showTyping(show) {
        typingIndicator.classList.toggle("hidden", !show);
        if (show) scrollToBottom();
    }

    function offerRetry(message) {
        const panel = document.createElement("div");
        panel.className = "rounded-xl bg-slate-900/80 p-4 text-sm text-slate-200";

        const status = document.createElement("p");
        status.setAttribute("role", "status");
        status.textContent = message;
        const retry = document.createElement("button");
        retry.type = "button";
        retry.className = "mt-3 rounded-lg bg-purple-700 px-3 py-1.5 text-white disabled:opacity-50";
        retry.textContent = "ลองอีกครั้ง";
        const cancel = document.createElement("button");
        cancel.type = "button";
        cancel.className = "ml-2 mt-3 px-3 py-1.5 disabled:opacity-50";
        cancel.textContent = "ยกเลิก";

        let dismiss;
        const decision = new Promise((resolve) => {
            dismiss = () => resolve(false);
            retry.addEventListener("click", () => {
                retry.disabled = true;
                cancel.disabled = true;
                resolve(true);
            }, { once: true });
            cancel.addEventListener("click", dismiss, { once: true });
        });
        panel.append(status, retry, cancel);
        chatMessages.append(panel);
        scrollToBottom();
        retry.focus();
        return { panel, decision, dismiss };
    }

    function cancelReadingRetry() {
        pendingRetry?.dismiss();
    }

    async function fetchReading(url, options, timeoutMs, isCurrent) {
        let prompt;
        try {
            while (true) {
                let res;
                let data;
                let requestError;
                try {
                    const requestOptions = timeoutMs ? { ...options, signal: AbortSignal.timeout(timeoutMs) } : options;
                    res = await fetch(url, requestOptions);
                    const body = await res.text();
                    data = { detail: body };
                    if (res.headers.get("content-type")?.includes("application/json")) {
                        try {
                            data = JSON.parse(body);
                        } catch (error) {
                            if (res.status < 500) throw error;
                        }
                    }
                    if (res.status < 500) return { res, data };
                } catch (error) {
                    const isClientError = res?.status >= 400 && res.status < 500;
                    if (isClientError || (!(error instanceof TypeError) && error?.name !== "TimeoutError")) {
                        throw error;
                    }
                    requestError = error;
                }

                if (isCurrent && !isCurrent()) throw new DOMException("Reading changed", "AbortError");
                cancelReadingRetry();
                showTyping(false);
                prompt?.panel.remove();
                prompt = offerRetry(res?.status === 503 ? READING_BUSY_MESSAGE : "ส่งคำขอดูดวงไม่สำเร็จ กรุณาลองอีกครั้ง");
                pendingRetry = prompt;
                const shouldRetry = await prompt.decision;
                if (pendingRetry === prompt) pendingRetry = null;
                if (!shouldRetry) {
                    if (requestError) throw requestError;
                    return { res, data };
                }
                if (isCurrent && !isCurrent()) throw new DOMException("Reading changed", "AbortError");
                showTyping(true);
            }
        } finally {
            prompt?.panel.remove();
        }
    }

    return { scrollToBottom, showTyping, fetchReading, cancelReadingRetry };
}

function escapeReadingHtml(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}
