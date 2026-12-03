        lucide.createIcons();

        let chatState = "AWAITING_CATEGORY";
        let userData = { categoryKey: "", categoryLabel: "", categoryFocus: "", question: "" };
        let currentUser = null;
        let currentProfile = {};
        let currentColorSessionId = null;
        let pendingColorOverview = null;
        let hasShownColorSetupWarning = false;
        const colorHistoryCache = new Map();

        const chatMessages = document.getElementById("chat-messages");
        const userInput = document.getElementById("user-input");
        const sendBtn = document.getElementById("send-btn");
        const typingIndicator = document.getElementById("typing-indicator");

        if (window.marked) { marked.setOptions({ breaks: true, gfm: true }); }

        const { scrollToBottom, showTyping } = createReadingChatControls(chatMessages, typingIndicator);


        function resetToCategorySelection() {
            chatState = "AWAITING_CATEGORY";
            userData = { categoryKey: "", categoryLabel: "", categoryFocus: "", question: "" };
            currentColorSessionId = null;
            pendingColorOverview = null;
            colorHistoryCache.clear();
            showTyping(false);

            Array.from(chatMessages.children).forEach((child) => {
                if (child.id !== "category-selection" && child.dataset.persistent !== "true") {
                    child.remove();
                }
            });

            const categorySelection = document.getElementById("category-selection");
            categorySelection.style.display = "flex";
            categorySelection.classList.remove("msg-animate");
            void categorySelection.offsetWidth;
            categorySelection.classList.add("msg-animate");

            userInput.value = "";
            userInput.disabled = true;
            sendBtn.disabled = true;
            userInput.placeholder = "กรุณาเลือกหมวดหมู่สีมงคลด้านบนก่อนนะครับ...";
            scrollToBottom();
        }

        function handleBackNavigation() {
            if (chatState === "AWAITING_CATEGORY") {
                window.location.href = "/main";
                return;
            }

            resetToCategorySelection();
        }

        function getUserInitial() {
            const displayName =
                currentProfile.full_name ||
                currentProfile.nickname ||
                currentUser?.email?.split("@")[0] ||
                document.querySelector("#avatar-btn span")?.textContent?.trim() ||
                "U";
            return displayName.trim().charAt(0).toUpperCase();
        }

        function appendUserMessage(text) {
            const userInitial = escapeHtml(getUserInitial());
            chatMessages.insertAdjacentHTML("beforeend", `
          <div class="flex gap-3 justify-end msg-animate">
            <div class="flex flex-col gap-1 max-w-[85%] md:max-w-[75%] items-end">
              <div class="bg-gradient-to-br from-pink-500 to-rose-700 p-4 rounded-2xl rounded-tr-sm text-white text-sm md:text-base leading-relaxed shadow-lg">
                ${text}
              </div>
            </div>
            <div class="w-10 h-10 rounded-full bg-slate-800 border border-slate-600 flex items-center justify-center shrink-0 overflow-hidden">
              <span class="text-pink-300 font-bold">${userInitial}</span>
            </div>
          </div>`);
            scrollToBottom();
        }

        function appendAIMessage(text) {
            const htmlContent = renderReadingMarkdown(text);
            chatMessages.insertAdjacentHTML("beforeend", `
          <div class="flex gap-3 msg-animate w-full">
            <div class="w-10 h-10 rounded-full bg-gradient-to-br from-pink-500 to-rose-800 border border-pink-400 flex items-center justify-center shrink-0 shadow-[0_0_15px_rgba(236,72,153,0.3)] mt-1">
              <i data-lucide="sparkles" class="w-5 h-5 text-white"></i>
            </div>
            <div class="flex flex-col gap-1 max-w-[85%] md:max-w-[75%] w-full">
              <span class="text-xs text-pink-300 ml-1">นักพยากรณ์สีมงคล AI</span>
              <div class="bg-[#1a0510]/90 p-4 rounded-2xl rounded-tl-sm border border-pink-500/30 text-slate-200 text-sm md:text-base leading-relaxed shadow-lg overflow-hidden w-full markdown-content">
                ${htmlContent}
              </div>
            </div>
          </div>`);
            lucide.createIcons();
            scrollToBottom();
        }

        const escapeHtml = escapeReadingHtml;

        async function getUserContext() {
            try {
                const { data: { session } } = await supabaseClient.auth.getSession();
                if (!session?.user) return { user: null, profile: {} };

                const { data: profileData } = await supabaseClient
                    .from("profiles")
                    .select("*")
                    .eq("id", session.user.id)
                    .single();

                currentUser = session.user;
                currentProfile = profileData || {};
                return { user: currentUser, profile: currentProfile };
            } catch (err) {
                console.error("Unable to load user context:", err);
                return { user: null, profile: {} };
            }
        }

        function isMissingColorTableError(error) {
            const message = `${error?.code || ""} ${error?.message || ""} ${error?.details || ""}`;
            return message.includes("42P01") || message.includes("color_sessions") || message.includes("color_messages") || message.includes("color_readings");
        }

        function showColorSetupWarning(error) {
            if (hasShownColorSetupWarning || !isMissingColorTableError(error)) return;
            hasShownColorSetupWarning = true;
            appendAIMessage(
                "ระบบประวัติสีมงคลยังไม่พร้อมใช้งาน เพราะยังไม่ได้สร้างตาราง Color ใน Supabase ครับ/ค่ะ ตอนนี้ยังวิเคราะห์สีได้ตามปกติ แต่ประวัติจะยังไม่ถูกบันทึกจนกว่าจะรันไฟล์ `supabase/migrations/202605070004_create_color_tables.sql` ใน Supabase SQL Editor"
            );
        }

        function buildColorSessionTitle(categoryLabel, question) {
            const compact = String(question || "").replace(/\s+/g, " ").trim();
            return `${categoryLabel}: ${compact.slice(0, 36)}${compact.length > 36 ? "..." : ""}`;
        }

        async function createColorSession(question) {
            const { user } = await getUserContext();
            if (!user) return null;

            const { data, error } = await supabaseClient
                .from("color_sessions")
                .insert({
                    user_id: user.id,
                    category: userData.categoryKey,
                    category_label: userData.categoryLabel,
                    question_input: question,
                    title: buildColorSessionTitle(userData.categoryLabel, question),
                })
                .select("id")
                .single();

            if (error) {
                showColorSetupWarning(error);
                throw error;
            }

            currentColorSessionId = data.id;
            return data.id;
        }

        async function saveColorMessage(role, content) {
            if (!currentColorSessionId || !currentUser?.id || !content) return;

            const { error } = await supabaseClient
                .from("color_messages")
                .insert({
                    session_id: currentColorSessionId,
                    user_id: currentUser.id,
                    role,
                    content,
                });

            if (error) {
                showColorSetupWarning(error);
                console.error("Unable to save color message:", error);
            }
        }

        async function saveColorReading(data) {
            if (!currentColorSessionId || !currentUser?.id || !data?.prediction) return;

            const { error } = await supabaseClient
                .from("color_readings")
                .insert({
                    session_id: currentColorSessionId,
                    user_id: currentUser.id,
                    category: userData.categoryKey,
                    prediction: data.prediction,
                });

            if (error) {
                showColorSetupWarning(error);
                console.error("Unable to save color reading:", error);
            }
        }

        async function touchColorSession() {
            if (!currentColorSessionId) return;
            const { error } = await supabaseClient
                .from("color_sessions")
                .update({ updated_at: new Date().toISOString() })
                .eq("id", currentColorSessionId);

            if (error) {
                showColorSetupWarning(error);
                console.error("Unable to update color session:", error);
            }
        }

        async function requestColorReading(profile, question, mode) {
            const { data: { session } } = await supabaseClient.auth.getSession();
            const res = await fetch("/api/v1/lucky-color", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {})
                },
                body: JSON.stringify({
                    name: profile.nickname || profile.full_name || "ผู้ใช้",
                    full_name: profile.full_name || "",
                    nickname: profile.nickname || "",
                    birthdate: profile.birth_date || "",
                    category: userData.categoryKey,
                    category_label: userData.categoryLabel,
                    question,
                    mode,
                })
            });

            const contentType = res.headers.get("content-type") || "";
            const data = contentType.includes("application/json")
                ? await res.json()
                : { detail: await res.text() };

            if (!res.ok) {
                const error = new Error(data.detail || `API error ${res.status}`);
                error.status = res.status;
                throw error;
            }
            return data;
        }

        function getReadingErrorMessage(err, fallback) {
            const message = err?.message || "";
            if (err?.status === 401 || message.includes("sign in") || message.includes("login session")) {
                return "กรุณาเข้าสู่ระบบก่อนเริ่มดูดวงนะครับ/ค่ะ";
            }
            if (err?.status === 503) return READING_BUSY_MESSAGE;
            if (err?.status === 429) {
                return message;
            }
            return fallback;
        }

        function getColorOverviewQuestion(key) {
            const profileName = currentProfile.nickname || currentProfile.full_name || "ผู้ใช้";
            const questions = {
                daily: `ช่วยแนะนำสีมงคลประจำวันนี้ให้ ${profileName} จากวันที่ปัจจุบัน โดยแยกสีเด่น สีเสริม และสีที่ควรเลี่ยง`,
                personal: `ช่วยแนะนำสีถูกโฉลกเฉพาะตัวให้ ${profileName} จากข้อมูลโปรไฟล์ วันเกิด และชื่อของผู้ใช้`,
                wealth: `ช่วยแนะนำสีเสริมโชคลาภ การเงิน และความสำเร็จให้ ${profileName} จากข้อมูลโปรไฟล์ของผู้ใช้`,
            };
            return questions[key] || `ช่วยวิเคราะห์ภาพรวมหมวด ${userData.categoryLabel}`;
        }

        function appendColorHistoryMessage(sessions) {
            document.getElementById("color-history-panel")?.remove();
            if (!sessions.length) return;

            const rows = sessions.map((session) => {
                colorHistoryCache.set(session.id, session);
                const updatedAt = new Date(session.updated_at).toLocaleDateString("th-TH", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                });
                return `
                    <div id="color-history-session-${session.id}" class="flex items-stretch gap-2">
                        <button onclick="loadColorSession('${session.id}')"
                            class="flex-1 text-left p-3 rounded-xl border border-pink-500/20 bg-pink-950/25 hover:bg-pink-900/35 transition-colors min-w-0">
                            <div class="font-semibold text-pink-100 truncate">${escapeHtml(session.title)}</div>
                            <div class="text-xs text-slate-400 mt-1">${updatedAt}</div>
                        </button>
                        <button onclick="deleteColorSession(event, '${session.id}')"
                            class="w-11 rounded-xl border border-red-500/25 bg-red-950/30 text-red-300 hover:bg-red-900/40 hover:text-red-100 transition-colors flex items-center justify-center"
                            title="ลบประวัตินี้">
                            <i data-lucide="trash-2" class="w-4 h-4"></i>
                        </button>
                    </div>`;
            }).join("");

            chatMessages.insertAdjacentHTML("beforeend", `
                <div id="color-history-panel" class="flex gap-3 msg-animate w-full">
                    <div class="w-10 h-10 rounded-full bg-gradient-to-br from-pink-500 to-rose-800 border border-pink-400 flex items-center justify-center shrink-0 shadow-[0_0_15px_rgba(236,72,153,0.3)] mt-1">
                        <i data-lucide="history" class="w-5 h-5 text-white"></i>
                    </div>
                    <div class="flex flex-col gap-2 max-w-[85%] md:max-w-[75%] w-full">
                        <span class="text-xs text-pink-300 ml-1">ประวัติเดิม</span>
                        <div class="bg-[#1a0510]/90 p-4 rounded-2xl rounded-tl-sm border border-pink-500/30 text-slate-200 text-sm shadow-lg">
                            <div class="font-semibold text-pink-100 mb-3">เคยดูหมวดนี้แล้ว จะดูต่อจากรายการเก่าก็ได้</div>
                            <div class="space-y-2">${rows}</div>
                        </div>
                    </div>
                </div>`);
            lucide.createIcons();
            scrollToBottom();
        }

        async function loadCategoryHistory(categoryKey) {
            const { user } = await getUserContext();
            if (!user) return;

            const { data, error } = await supabaseClient
                .from("color_sessions")
                .select("id, category, category_label, question_input, title, updated_at")
                .eq("user_id", user.id)
                .eq("category", categoryKey)
                .order("updated_at", { ascending: false })
                .limit(5);

            if (error) {
                showColorSetupWarning(error);
                console.error("Unable to load color history:", error);
                return;
            }

            const previousSessions = (data || []).filter((session) => session.id !== currentColorSessionId);
            appendColorHistoryMessage(previousSessions);
        }

        async function loadColorSession(sessionId) {
            const session = colorHistoryCache.get(sessionId);
            if (!session) return;

            userData.categoryKey = session.category;
            userData.categoryLabel = session.category_label;
            userData.categoryFocus = "";
            currentColorSessionId = session.id;
            pendingColorOverview = null;
            chatState = "CHATTING";
            document.getElementById("category-selection").style.display = "none";
            document.getElementById("color-history-panel")?.remove();
            userInput.disabled = false;
            sendBtn.disabled = false;
            userInput.placeholder = "ถามต่อจากประวัติเดิมได้เลย...";

            appendAIMessage(`โหลดประวัติ **${escapeHtml(session.title)}** แล้ว`);

            const { data, error } = await supabaseClient
                .from("color_messages")
                .select("role, content, created_at")
                .eq("session_id", sessionId)
                .order("created_at", { ascending: true });

            if (error) {
                showColorSetupWarning(error);
                console.error("Unable to load color messages:", error);
                return;
            }

            (data || []).forEach((message) => {
                if (message.role === "user") appendUserMessage(escapeHtml(message.content));
                else appendAIMessage(message.content);
            });
        }

        async function deleteColorSession(event, sessionId) {
            event?.stopPropagation();

            const session = colorHistoryCache.get(sessionId);
            const label = session?.title || "ประวัตินี้";
            const confirmed = window.confirm(`ลบ "${label}" และข้อความทั้งหมดในประวัตินี้ใช่ไหม?`);
            if (!confirmed) return;

            const { error } = await supabaseClient
                .from("color_sessions")
                .delete()
                .eq("id", sessionId);

            if (error) {
                showColorSetupWarning(error);
                appendAIMessage("ลบประวัติไม่สำเร็จ กรุณาลองใหม่อีกครั้งครับ/ค่ะ");
                console.error("Unable to delete color session:", error);
                return;
            }

            colorHistoryCache.delete(sessionId);
            document.getElementById(`color-history-session-${sessionId}`)?.remove();

            if (currentColorSessionId === sessionId) {
                currentColorSessionId = null;
                chatState = "AWAITING_QUESTION";
            }

            appendAIMessage(`ลบประวัติ **${escapeHtml(label)}** แล้ว`);
        }

        function appendColorStartPrompt(key, label) {
            chatState = "AWAITING_START";
            userInput.disabled = true;
            sendBtn.disabled = true;
            userInput.placeholder = "กดปุ่มเริ่มดูดวงก่อนนะครับ/ค่ะ...";

            const promptHTML = `
              <div id="color-start-prompt" class="flex gap-3 msg-animate w-full">
                <div class="w-10 h-10 rounded-full bg-gradient-to-br from-pink-500 to-pink-900 border border-pink-400 flex items-center justify-center shrink-0 shadow-[0_0_15px_rgba(244,114,182,0.3)] mt-1">
                  <i data-lucide="sparkles" class="w-5 h-5 text-white"></i>
                </div>
                <div class="flex flex-col gap-3 max-w-[85%] md:max-w-[75%] w-full">
                  <span class="text-xs text-pink-300 ml-1">นักพยากรณ์สีมงคล AI</span>
                  <div class="bg-[#180713]/90 p-4 rounded-2xl rounded-tl-sm border border-pink-500/30 text-slate-200 text-sm md:text-base leading-relaxed shadow-lg">
                    พร้อมวิเคราะห์ <b class="text-pink-300">${label}</b> ให้แล้วครับ/ค่ะ<br>
                    <span class="text-xs text-slate-400">ระบบจะนับสิทธิ์ดูดวงวันนี้เมื่อกดเริ่มดูดวงเท่านั้น</span>
                  </div>
                  <button
                    onclick="startColorOverview('${key}')"
                    class="w-fit px-5 py-2.5 rounded-xl bg-gradient-to-r from-pink-500 to-fuchsia-700 text-white text-sm font-semibold hover:scale-105 active:scale-95 transition-all shadow-[0_0_10px_rgba(244,114,182,0.3)]"
                  >
                    เริ่มดูดวง
                  </button>
                </div>
              </div>`;
            chatMessages.insertAdjacentHTML("beforeend", promptHTML);
            lucide.createIcons();
            scrollToBottom();
        }

        async function startColorOverview(key) {
            document.getElementById("color-start-prompt")?.remove();
            showTyping(true);
            userInput.disabled = true;
            sendBtn.disabled = true;

            try {
                const { profile } = await getUserContext();
                const overviewQuestion = getColorOverviewQuestion(key);
                userData.question = overviewQuestion;

                const data = await requestColorReading(profile, overviewQuestion, "COLOR_OVERVIEW");
                const reply = data.prediction || data.result || data.message;
                pendingColorOverview = { question: overviewQuestion, reply, data };

                showTyping(false);
                chatState = "CHATTING";
                userInput.disabled = false;
                sendBtn.disabled = false;
                userInput.placeholder = "ถามต่อได้เลย (เช่น ขอสีทางเลือก, ใช้กับเสื้อผ้ายังไง, ควรเลี่ยงสีไหน)...";
                userInput.focus();
                appendAIMessage(reply);
                await loadCategoryHistory(key);
            } catch (err) {
                showTyping(false);
                chatState = "AWAITING_QUESTION";
                userInput.disabled = false;
                sendBtn.disabled = false;
                userInput.placeholder = "พิมพ์สิ่งที่อยากถามเพิ่มเติมได้เลย...";
                userInput.focus();
                appendAIMessage(getReadingErrorMessage(err, "ขออภัยครับ/ค่ะ ระบบสีมงคลกำลังมีปัญหา กรุณาลองใหม่อีกครั้ง 🌸"));
                console.error(err);
            }
        }

        function selectCategory(key, label, focus) {
            if (chatState !== "AWAITING_CATEGORY") return;
            userData.categoryKey = key;
            userData.categoryLabel = label;
            userData.categoryFocus = focus;
            currentColorSessionId = null;
            pendingColorOverview = null;
            colorHistoryCache.clear();

            document.getElementById("category-selection").style.display = "none";
            appendUserMessage(`ต้องการทราบ: <b>${label}</b>`);

            if (key === "general") {
                chatState = "AWAITING_QUESTION";
                userInput.disabled = false;
                sendBtn.disabled = false;
                userInput.placeholder = "บอกสีที่คุณสนใจหรือชอบ (เช่น สีแดง, เขียวมิ้นท์, น้ำเงินเข้ม, #FF5733)...";
                userInput.focus();
                appendAIMessage("บอกสีที่อยากวิเคราะห์ได้เลยครับ/ค่ะ จะเป็นชื่อสี โค้ดสี หรือคำบรรยายสีก็ได้ 🌈");
                loadCategoryHistory(key);
                return;
            }

            appendColorStartPrompt(key, label);
        }

        async function sendMessage() {
            const text = userInput.value.trim();
            if (!text) return;

            appendUserMessage(text);
            userInput.value = "";

            if (chatState === "AWAITING_QUESTION" || chatState === "CHATTING") {
                userData.question = text;
                showTyping(true);
                userInput.disabled = true;

                const { profile } = await getUserContext();
                const isNewSession = !currentColorSessionId;
                const shouldPersistPendingOverview = Boolean(pendingColorOverview);

                if (isNewSession) {
                    try {
                        await createColorSession(text);
                        if (shouldPersistPendingOverview) {
                            await saveColorMessage("assistant", pendingColorOverview.reply);
                            await saveColorReading({
                                ...pendingColorOverview.data,
                                prediction: pendingColorOverview.reply,
                            });
                            pendingColorOverview = null;
                        }
                    } catch (err) {
                        console.error("Unable to create color session:", err);
                    }
                }

                await saveColorMessage("user", text);

                try {
                    const mode = isNewSession && !shouldPersistPendingOverview ? "COLOR_OVERVIEW" : "LUCKY_COLOR";
                    const data = await requestColorReading(profile, userData.question, mode);

                    showTyping(false);
                    userInput.disabled = false;
                    userInput.placeholder = "ถามต่อได้เลย (เช่น ขอสีทางเลือก, อยากรู้สีอื่น, ใส่กับอะไรได้บ้าง)...";
                    userInput.focus();
                    chatState = "CHATTING";
                    const reply = data.prediction || data.result || data.message;
                    appendAIMessage(reply);
                    await saveColorMessage("assistant", reply);
                    await saveColorReading({ ...data, prediction: reply });
                    await touchColorSession();

                } catch (err) {
                    showTyping(false);
                    userInput.disabled = false;
                    userInput.placeholder = "ถามต่อได้เลย...";
                    userInput.focus();
                    appendAIMessage(getReadingErrorMessage(err, "ขออภัยครับ/ค่ะ ระบบกำลังมีปัญหา กรุณาลองใหม่อีกครั้ง 🌸"));
                    console.error(err);
                }
            }
        }

        // Profile Popup
        async function loadProfileForPopup() {
            const checkClient = setInterval(async () => {
                if (typeof supabaseClient !== "undefined" && supabaseClient) {
                    clearInterval(checkClient);
                    try {
                        const { data: { session } } = await supabaseClient.auth.getSession();
                        if (session && session.user) {
                            const userEmail = session.user.email;
                            if (userEmail) {
                                document.getElementById("popup-email").textContent = userEmail;
                                const domain = userEmail.split("@")[1];
                                if (domain) document.getElementById("popup-managed").textContent = "Managed by " + domain;
                            }
                            const { data: profile } = await supabaseClient.from("profiles").select("full_name,nickname").eq("id", session.user.id).single();
                            currentProfile = profile || currentProfile;
                            const displayName = profile?.full_name || profile?.nickname || userEmail?.split("@")[0] || "USER";
                            document.getElementById("popup-greeting").textContent = "Hi, " + displayName.toUpperCase() + "!";
                            const firstLetter = displayName.charAt(0).toUpperCase();
                            document.getElementById("popup-avatar-letter").textContent = firstLetter;
                            document.getElementById("avatar-btn").innerHTML = `<span class="text-pink-400 font-bold text-lg">${firstLetter}</span>`;
                        }
                    } catch (err) { console.error(err); }
                }
            }, 100);
        }
        loadProfileForPopup();

        document.addEventListener("DOMContentLoaded", () => {
            const avatarBtn = document.getElementById("avatar-btn");
            const accountPopup = document.getElementById("account-popup");
            const closePopup = document.getElementById("close-popup");

            if (avatarBtn && accountPopup) {
                avatarBtn.addEventListener("click", () => {
                    accountPopup.style.display = accountPopup.style.display === "none" ? "block" : "none";
                });
                closePopup?.addEventListener("click", () => { accountPopup.style.display = "none"; });
                document.addEventListener("click", (e) => {
                    if (!avatarBtn.contains(e.target) && !accountPopup.contains(e.target)) {
                        accountPopup.style.display = "none";
                    }
                });
            }
        });

document.getElementById("back-btn").addEventListener("click", () => {
    handleBackNavigation();
});
document.getElementById("btn-logout").addEventListener("click", () => {
    handleLogout();
});
document.querySelector('[data-reading-category="daily"]').addEventListener("click", () => {
    selectCategory('daily', 'สีมงคลประจำวัน', 'สีที่ควรสวมใส่แต่ละวันเพื่อเสริมดวง โชคลาภ และพลังงานบวก');
});
document.querySelector('[data-reading-category="personal"]').addEventListener("click", () => {
    selectCategory('personal', 'สีถูกโฉลกเฉพาะตัว', 'สีที่เข้ากับวันเกิด ชื่อ หรือดวงชะตาส่วนตัว เสริมพลังชีวิต');
});
document.querySelector('[data-reading-category="wealth"]').addEventListener("click", () => {
    selectCategory('wealth', 'สีเสริมโชคลาภและการเงิน', 'สีที่ช่วยดึงดูดความมั่งคั่ง ทรัพย์สิน และโอกาสทางการเงิน');
});
document.querySelector('[data-reading-category="general"]').addEventListener("click", () => {
    selectCategory('general', 'วิเคราะห์สีทั่วไป', 'วิเคราะห์ความหมาย พลังงาน และความเหมาะสมของสีที่คุณสนใจหรือชื่นชอบ');
});
document.getElementById("user-input").addEventListener("keydown", (event) => {
    if (event.key === 'Enter') { sendMessage(); }
});
document.getElementById("send-btn").addEventListener("click", () => {
    sendMessage();
});
