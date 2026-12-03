      lucide.createIcons();

      // chatState เพิ่ม "AWAITING_FAN_BIRTHDAY" สำหรับรอกรอกวันเกิดแฟน
      let chatState = "AWAITING_STATUS";
      let userData = {
        statusKey: "",
        statusLabel: "",
        statusFocus: "",
        fanBirthdate: null,
        question: "",
      };
      let currentUser = null;
      let currentProfile = {};
      let currentLoveSessionId = null;
      let hasShownLoveSetupWarning = false;
      let loveFlowToken = 0;
      let fanBirthdayPromptTimer = null;
      const loveHistoryCache = new Map();

      const chatMessages = document.getElementById("chat-messages");
      const userInput = document.getElementById("user-input");
      const sendBtn = document.getElementById("send-btn");
      const typingIndicator = document.getElementById("typing-indicator");

      if (window.marked) {
        marked.setOptions({
          breaks: true,
          gfm: true,
        });
      }

      const { scrollToBottom, showTyping } = createReadingChatControls(chatMessages, typingIndicator);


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
        const msgHTML = `
                <div class="flex gap-3 justify-end msg-animate">
                    <div class="flex flex-col gap-1 max-w-[85%] md:max-w-[75%] items-end">
                        <div class="bg-gradient-to-br from-[rgb(var(--c-primary))] to-[rgb(var(--c-secondary))] p-4 rounded-2xl rounded-tr-sm text-white text-sm md:text-base leading-relaxed shadow-lg theme-transition">
                            ${text}
                        </div>
                    </div>
                    <div class="w-10 h-10 rounded-full bg-slate-800 border border-slate-600 flex items-center justify-center shrink-0 overflow-hidden">
                         <span class="text-[rgb(var(--c-light))] font-bold theme-transition">${userInitial}</span>
                    </div>
                </div>
            `;
        chatMessages.insertAdjacentHTML("beforeend", msgHTML);
        scrollToBottom();
      }

      function appendAIMessage(text) {
        const htmlContent = renderReadingMarkdown(text);

        const msgHTML = `
                <div class="flex gap-3 msg-animate w-full">
                    <div class="w-10 h-10 rounded-full bg-gradient-to-br from-[rgb(var(--c-primary))] to-[rgb(var(--c-dark))] border border-[rgb(var(--c-accent))] flex items-center justify-center shrink-0 shadow-[0_0_15px_rgb(var(--c-accent)/0.3)] mt-1 theme-transition">
                        <i data-lucide="sparkles" class="w-5 h-5 text-white"></i>
                    </div>
                    <div class="flex flex-col gap-1 max-w-[85%] md:max-w-[75%] w-full">
                        <span class="text-xs text-[rgb(var(--c-light))] ml-1 theme-transition">แม่หมอ AI</span>
                        <div class="bg-[#12050a]/90 p-4 rounded-2xl rounded-tl-sm border border-[rgb(var(--c-primary)/0.3)] text-slate-200 text-sm md:text-base leading-relaxed shadow-lg overflow-hidden w-full theme-transition markdown-content">
                            ${htmlContent}
                        </div>
                    </div>
                </div>
            `;
        chatMessages.insertAdjacentHTML("beforeend", msgHTML);
        lucide.createIcons();
        scrollToBottom();
      }

      async function getUserProfile() {
        try {
          const {
            data: { session },
          } = await supabaseClient.auth.getSession();

          if (!session?.user) return {};

          const { data: profileData } = await supabaseClient
            .from("profiles")
            .select("*")
            .eq("id", session.user.id)
            .single();

          currentUser = session.user;
          currentProfile = profileData || {};
          return currentProfile;
        } catch (err) {
          console.error(err);
          return {};
        }
      }

      const escapeHtml = escapeReadingHtml;

      function isMissingLoveTableError(error) {
        const message = `${error?.code || ""} ${error?.message || ""} ${error?.details || ""}`;
        return message.includes("42P01") || message.includes("love_sessions") || message.includes("love_messages") || message.includes("love_readings");
      }

      function showLoveSetupWarning(error) {
        if (hasShownLoveSetupWarning || !isMissingLoveTableError(error)) return;
        hasShownLoveSetupWarning = true;
        appendAIMessage(
          "ระบบประวัติความรักยังไม่พร้อมใช้งาน เพราะยังไม่ได้สร้างตาราง Love ใน Supabase ค่ะ ตอนนี้ยังดูดวงได้ตามปกติ แต่ประวัติจะยังไม่ถูกบันทึกจนกว่าจะรันไฟล์ `supabase/migrations/202605070002_create_love_tables.sql` ใน Supabase SQL Editor",
        );
      }

      function compactTitle(value) {
        const compact = String(value || "").replace(/\s+/g, " ").trim();
        return `${compact.slice(0, 42)}${compact.length > 42 ? "..." : ""}`;
      }

      function buildLoveSessionTitle(label, fanBirthdate, firstQuestion = "") {
        if (firstQuestion) return compactTitle(firstQuestion);
        if (fanBirthdate) return `${label} · อีกฝ่าย ${fanBirthdate}`;
        return label;
      }

      async function createLoveSession(firstQuestion = "") {
        const profile = await getUserProfile();
        if (!currentUser?.id) return null;

        const payload = {
          user_id: currentUser.id,
          status_key: userData.statusKey,
          status_label: userData.statusLabel,
          status_focus: userData.statusFocus,
          fan_birthdate: userData.fanBirthdate,
          title: buildLoveSessionTitle(userData.statusLabel, userData.fanBirthdate, firstQuestion),
        };

        const { data, error } = await supabaseClient
          .from("love_sessions")
          .insert(payload)
          .select("id")
          .single();

        if (error) {
          showLoveSetupWarning(error);
          throw error;
        }

        currentProfile = profile;
        currentLoveSessionId = data.id;
        return data.id;
      }

      async function saveLoveMessage(role, content) {
        if (!currentLoveSessionId || !currentUser?.id || !content) return;

        const { error } = await supabaseClient
          .from("love_messages")
          .insert({
            session_id: currentLoveSessionId,
            user_id: currentUser.id,
            role,
            content,
          });

        if (error) {
          showLoveSetupWarning(error);
          console.error("Unable to save love message:", error);
        }
      }

      async function saveLoveReading(category, prediction) {
        if (!currentLoveSessionId || !currentUser?.id || !prediction) return;

        const { error } = await supabaseClient
          .from("love_readings")
          .insert({
            session_id: currentLoveSessionId,
            user_id: currentUser.id,
            category,
            prediction,
          });

        if (error) {
          showLoveSetupWarning(error);
          console.error("Unable to save love reading:", error);
        }
      }

      async function touchLoveSession() {
        if (!currentLoveSessionId) return;
        const { error } = await supabaseClient
          .from("love_sessions")
          .update({ updated_at: new Date().toISOString() })
          .eq("id", currentLoveSessionId);

        if (error) {
          showLoveSetupWarning(error);
          console.error("Unable to update love session:", error);
        }
      }

      function appendLoveHistoryMessage(sessions) {
        document.getElementById("love-history-panel")?.remove();
        if (!sessions.length) return;

        const rows = sessions.map((session) => {
          loveHistoryCache.set(session.id, session);
          const updatedAt = new Date(session.updated_at).toLocaleDateString("th-TH", {
            day: "numeric",
            month: "short",
            year: "numeric",
          });
          return `
            <div id="love-history-session-${session.id}" class="flex items-stretch gap-2">
              <button onclick="loadLoveSession('${session.id}')"
                class="flex-1 text-left p-3 rounded-xl border border-[rgb(var(--c-primary)/0.22)] bg-[rgb(var(--c-dark)/0.28)] hover:bg-[rgb(var(--c-dark)/0.42)] transition-colors min-w-0 theme-transition">
                <div class="font-semibold text-[rgb(var(--c-light))] truncate theme-transition">${escapeHtml(session.title)}</div>
                <div class="text-xs text-slate-400 mt-1">${updatedAt}</div>
              </button>
              <button onclick="deleteLoveSession(event, '${session.id}')"
                class="w-11 rounded-xl border border-red-500/25 bg-red-950/30 text-red-300 hover:bg-red-900/40 hover:text-red-100 transition-colors flex items-center justify-center"
                title="ลบประวัตินี้">
                <i data-lucide="trash-2" class="w-4 h-4"></i>
              </button>
            </div>`;
        }).join("");

        chatMessages.insertAdjacentHTML("beforeend", `
          <div id="love-history-panel" class="flex gap-3 msg-animate w-full">
            <div class="w-10 h-10 rounded-full bg-gradient-to-br from-[rgb(var(--c-primary))] to-[rgb(var(--c-dark))] border border-[rgb(var(--c-accent))] flex items-center justify-center shrink-0 shadow-[0_0_15px_rgb(var(--c-accent)/0.3)] mt-1 theme-transition">
              <i data-lucide="history" class="w-5 h-5 text-white"></i>
            </div>
            <div class="flex flex-col gap-2 max-w-[85%] md:max-w-[75%] w-full">
              <span class="text-xs text-[rgb(var(--c-light))] ml-1 theme-transition">ประวัติความรัก</span>
              <div class="bg-[#12050a]/90 p-4 rounded-2xl rounded-tl-sm border border-[rgb(var(--c-primary)/0.3)] text-slate-200 text-sm shadow-lg theme-transition">
                <div class="font-semibold text-[rgb(var(--c-light))] mb-3 theme-transition">กลับไปคุยต่อจากประวัติเดิมได้</div>
                <div class="space-y-2">${rows}</div>
              </div>
            </div>
          </div>`);
        lucide.createIcons();
        scrollToBottom();
      }

      async function loadLoveHistory(statusKey = userData.statusKey) {
        document.getElementById("love-history-panel")?.remove();
        loveHistoryCache.clear();
        if (!statusKey) return;

        const profile = await getUserProfile();
        if (!currentUser?.id) return;

        const { data, error } = await supabaseClient
          .from("love_sessions")
          .select("id, status_key, status_label, status_focus, fan_birthdate, title, updated_at")
          .eq("user_id", currentUser.id)
          .eq("status_key", statusKey)
          .order("updated_at", { ascending: false })
          .limit(5);

        if (error) {
          showLoveSetupWarning(error);
          console.error("Unable to load love history:", error);
          return;
        }

        currentProfile = profile;
        const previousSessions = (data || []).filter((session) => session.id !== currentLoveSessionId);
        appendLoveHistoryMessage(previousSessions);
      }

      async function loadLoveSession(sessionId) {
        const session = loveHistoryCache.get(sessionId);
        if (!session) return;
        loveFlowToken += 1;
        if (fanBirthdayPromptTimer) {
          clearTimeout(fanBirthdayPromptTimer);
          fanBirthdayPromptTimer = null;
        }

        userData.statusKey = session.status_key;
        userData.statusLabel = session.status_label;
        userData.statusFocus = session.status_focus;
        userData.fanBirthdate = session.fan_birthdate || null;
        currentLoveSessionId = session.id;
        chatState = "CHATTING";

        document.body.className = `chat-shell bg-[#050305] text-slate-200 h-screen flex flex-col overflow-hidden relative selection:bg-[rgb(var(--c-primary)/0.3)] theme-${session.status_key}`;
        document.getElementById("status-selection").style.display = "none";
        document.getElementById("love-history-panel")?.remove();
        userInput.disabled = false;
        sendBtn.disabled = false;
        userInput.placeholder = "ถามต่อจากประวัติเดิมได้เลย...";

        appendAIMessage(`โหลดประวัติ **${escapeHtml(session.title)}** แล้ว`);

        const { data, error } = await supabaseClient
          .from("love_messages")
          .select("role, content, created_at")
          .eq("session_id", sessionId)
          .order("created_at", { ascending: true });

        if (error) {
          showLoveSetupWarning(error);
          console.error("Unable to load love messages:", error);
          return;
        }

        (data || []).forEach((message) => {
          if (message.role === "user") appendUserMessage(escapeHtml(message.content));
          else appendAIMessage(message.content);
        });
      }

      async function deleteLoveSession(event, sessionId) {
        event?.stopPropagation();

        const session = loveHistoryCache.get(sessionId);
        const label = session?.title || "ประวัตินี้";
        const confirmed = window.confirm(`ลบ "${label}" และข้อความทั้งหมดในประวัตินี้ใช่ไหม?`);
        if (!confirmed) return;

        const { error } = await supabaseClient
          .from("love_sessions")
          .delete()
          .eq("id", sessionId);

        if (error) {
          showLoveSetupWarning(error);
          appendAIMessage("ลบประวัติไม่สำเร็จ ลองใหม่อีกครั้งนะคะ");
          console.error("Unable to delete love session:", error);
          return;
        }

        loveHistoryCache.delete(sessionId);
        document.getElementById(`love-history-session-${sessionId}`)?.remove();

        if (currentLoveSessionId === sessionId) {
          currentLoveSessionId = null;
          chatState = "AWAITING_STATUS";
        }

        appendAIMessage(`ลบประวัติ **${escapeHtml(label)}** แล้ว`);
      }

      function resetToStatusSelection() {
        loveFlowToken += 1;
        if (fanBirthdayPromptTimer) {
          clearTimeout(fanBirthdayPromptTimer);
          fanBirthdayPromptTimer = null;
        }
        chatState = "AWAITING_STATUS";
        userData = {
          statusKey: "",
          statusLabel: "",
          statusFocus: "",
          fanBirthdate: null,
          question: "",
        };
        currentLoveSessionId = null;
        loveHistoryCache.clear();
        showTyping(false);

        Array.from(chatMessages.children).forEach((child) => {
          if (child.id !== "status-selection" && child.dataset.persistent !== "true") {
            child.remove();
          }
        });

        const statusSelection = document.getElementById("status-selection");
        statusSelection.style.display = "flex";
        statusSelection.classList.remove("msg-animate");
        void statusSelection.offsetWidth; // Force reflow
        statusSelection.classList.add("msg-animate");

        document.body.className = "chat-shell bg-[#050305] text-slate-200 h-screen flex flex-col overflow-hidden relative selection:bg-[rgb(var(--c-primary)/0.3)] theme-single";
        userInput.value = "";
        userInput.disabled = true;
        sendBtn.disabled = true;
        userInput.placeholder = "กรุณาเลือกสถานะด้านบนก่อนนะคะ...";
        scrollToBottom();
      }

      function handleBackNavigation() {
        if (chatState === "AWAITING_STATUS") {
          window.location.href = "/main";
          return;
        }
        resetToStatusSelection();
      }

      async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 45000) {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(new DOMException("Request timed out", "TimeoutError")), timeoutMs);

        try {
          const headers = new Headers(options.headers || {});
          if (url.startsWith("/api/v1/")) {
            const { data: { session } } = await supabaseClient.auth.getSession();
            if (session?.access_token) {
              headers.set("Authorization", `Bearer ${session.access_token}`);
            }
          }
          const res = await fetch(url, {
            ...options,
            headers,
            signal: controller.signal,
          });
          const data = await res.json();
          return { res, data };
        } finally {
          clearTimeout(timeoutId);
        }
      }

      function isAbortError(error) {
        return error?.name === "AbortError" || error?.name === "TimeoutError";
      }

      function getReadingErrorMessage(err, fallback) {
        const message = err?.message || "";
        if (err?.status === 401 || message.includes("sign in") || message.includes("login session")) {
          return "กรุณาเข้าสู่ระบบก่อนเริ่มดูดวงนะคะ";
        }
        if (err?.status === 503) return READING_BUSY_MESSAGE;
        if (err?.status === 429) return message;
        return fallback;
      }

      // ─────────────────────────────────────────────────────────────
      // ฟังก์ชันแสดง UI กรอกวันเกิดแฟน/คนคุย
      // ─────────────────────────────────────────────────────────────
      function appendFanBirthdayPrompt(key, label) {
        const personLabel = key === "talking" ? "คนที่คุณคุยด้วย" : "แฟนคุณ";
        const promptHTML = `
          <div id="fan-birthday-prompt" class="flex gap-3 msg-animate w-full">
            <div class="w-10 h-10 rounded-full bg-gradient-to-br from-[rgb(var(--c-primary))] to-[rgb(var(--c-dark))] border border-[rgb(var(--c-accent))] flex items-center justify-center shrink-0 shadow-[0_0_15px_rgb(var(--c-accent)/0.3)] mt-1 theme-transition">
              <i data-lucide="sparkles" class="w-5 h-5 text-white"></i>
            </div>
            <div class="flex flex-col gap-3 max-w-[85%] md:max-w-[75%] w-full">
              <span class="text-xs text-[rgb(var(--c-light))] ml-1 theme-transition">แม่หมอ AI</span>
              <div class="bg-[#12050a]/90 p-4 rounded-2xl rounded-tl-sm border border-[rgb(var(--c-primary)/0.3)] text-slate-200 text-sm md:text-base leading-relaxed shadow-lg theme-transition">
                เพื่อให้การทำนายดวงความรักแม่นยำยิ่งขึ้น แม่หมออยากรู้
                <b class="text-[rgb(var(--c-accent))] theme-transition">วันเกิดของ${personLabel}</b>
                ด้วยนะคะ 🔮<br>
                <span class="text-xs text-slate-400">(ถ้าไม่ทราบ กดข้ามได้เลยค่ะ ไม่เป็นไรนะคะ)</span>
              </div>
              <div class="flex items-center gap-2 pl-1 flex-wrap">
                <div class="relative flex-1 min-w-[160px]">
                  <input
                    type="date"
                    id="fan-birthday-input"
                    class="w-full bg-[#0f050a] border border-[rgb(var(--c-primary)/0.4)] focus:border-[rgb(var(--c-primary))] text-white rounded-xl py-2.5 px-4 outline-none transition-all text-sm shadow-inner [color-scheme:dark]"
                  />
                </div>
                <button
                  onclick="confirmFanBirthday('${key}', '${label}')"
                  class="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[rgb(var(--c-primary))] to-[rgb(var(--c-secondary))] text-white text-sm font-semibold hover:scale-105 active:scale-95 transition-all shadow-[0_0_10px_rgb(var(--c-accent)/0.3)] whitespace-nowrap theme-transition"
                >
                  ✨ ยืนยัน
                </button>
                <button
                  onclick="skipFanBirthday('${key}', '${label}')"
                  class="px-4 py-2.5 rounded-xl bg-white/5 border border-white/10 text-slate-400 hover:text-white text-sm hover:bg-white/10 active:scale-95 transition-all whitespace-nowrap"
                >
                  ข้าม
                </button>
              </div>
            </div>
          </div>`;
        chatMessages.insertAdjacentHTML("beforeend", promptHTML);
        lucide.createIcons();
        scrollToBottom();
      }

      // บันทึกวันเกิดแฟนลง Supabase (column: birth_FAN)
      async function saveFanBirthday(dateValue) {
        try {
          const { data: { session } } = await supabaseClient.auth.getSession();
          if (session && session.user) {
            const { error } = await supabaseClient
              .from("profiles")
              .update({ birth_FAN: dateValue })
              .eq("id", session.user.id);
            if (error) console.error("Supabase update error:", error);
          }
        } catch (err) {
          console.error("Error saving fan birthday:", err);
        }
      }

      async function confirmFanBirthday(key, label) {
        const flowToken = loveFlowToken;
        const input = document.getElementById("fan-birthday-input");
        const dateValue = input ? input.value : "";

        // ลบ UI กรอกวันเกิด
        const promptEl = document.getElementById("fan-birthday-prompt");
        if (promptEl) promptEl.remove();

        if (dateValue) {
          userData.fanBirthdate = dateValue;

          // บันทึกลง Supabase
          await saveFanBirthday(dateValue);
          if (flowToken !== loveFlowToken) return;

          // แสดงข้อความฝั่ง user
          const d = new Date(dateValue);
          const formatted = d.toLocaleDateString("th-TH", {
            year: "numeric",
            month: "long",
            day: "numeric",
          });
          const personLabel = key === "talking" ? "คนที่คุยด้วย" : "แฟน";
          appendUserMessage(`วันเกิด${personLabel}: <b>${formatted}</b>`);
        } else {
          // ไม่ได้กรอก ให้ข้ามเหมือนกด skip
          skipFanBirthday(key, label);
          return;
        }

        appendLoveStartPrompt(key, label, flowToken);
      }

      async function skipFanBirthday(key, label) {
        const flowToken = loveFlowToken;
        const promptEl = document.getElementById("fan-birthday-prompt");
        if (promptEl) promptEl.remove();
        userData.fanBirthdate = null;
        const personLabel = key === "talking" ? "คนที่คุยด้วย" : "แฟน";
        appendUserMessage(`ไม่ระบุวันเกิด${personLabel}`);
        appendLoveStartPrompt(key, label, flowToken);
      }

      // ขั้นตอนต่อจากสถานะ (เดิมอยู่ใน selectStatus)
      function appendLoveStartPrompt(key, label, flowToken = loveFlowToken) {
        chatState = "AWAITING_START";
        userInput.disabled = true;
        sendBtn.disabled = true;
        userInput.placeholder = "กดปุ่มเริ่มดูดวงก่อนนะคะ...";

        const promptHTML = `
          <div id="love-start-prompt" class="flex gap-3 msg-animate w-full">
            <div class="w-10 h-10 rounded-full bg-gradient-to-br from-[rgb(var(--c-primary))] to-[rgb(var(--c-dark))] border border-[rgb(var(--c-accent))] flex items-center justify-center shrink-0 shadow-[0_0_15px_rgb(var(--c-accent)/0.3)] mt-1 theme-transition">
              <i data-lucide="sparkles" class="w-5 h-5 text-white"></i>
            </div>
            <div class="flex flex-col gap-3 max-w-[85%] md:max-w-[75%] w-full">
              <span class="text-xs text-[rgb(var(--c-light))] ml-1 theme-transition">แม่หมอ AI</span>
              <div class="bg-[#12050a]/90 p-4 rounded-2xl rounded-tl-sm border border-[rgb(var(--c-primary)/0.3)] text-slate-200 text-sm md:text-base leading-relaxed shadow-lg theme-transition">
                พร้อมเปิดภาพรวมความรักสำหรับสถานะ <b class="text-[rgb(var(--c-accent))] theme-transition">${label}</b> แล้วค่ะ<br>
                <span class="text-xs text-slate-400">ระบบจะนับสิทธิ์ดูดวงวันนี้เมื่อกดเริ่มดูดวงเท่านั้น</span>
              </div>
              <button
                onclick="startLoveOverview('${key}', '${label}', ${flowToken})"
                class="w-fit px-5 py-2.5 rounded-xl bg-gradient-to-r from-[rgb(var(--c-primary))] to-[rgb(var(--c-secondary))] text-white text-sm font-semibold hover:scale-105 active:scale-95 transition-all shadow-[0_0_10px_rgb(var(--c-accent)/0.3)] theme-transition"
              >
                เริ่มดูดวง
              </button>
            </div>
          </div>`;
        chatMessages.insertAdjacentHTML("beforeend", promptHTML);
        lucide.createIcons();
        scrollToBottom();
      }

      async function startLoveOverview(key, label, flowToken = loveFlowToken) {
        if (flowToken !== loveFlowToken) return;
        document.getElementById("love-start-prompt")?.remove();
        await proceedAfterStatus(key, label, flowToken);
      }

      async function proceedAfterStatus(key, label, flowToken = loveFlowToken) {
        if (flowToken !== loveFlowToken) return;
        const shouldPersistOverview = key === "talking" || key === "couple";
        showTyping(true);
        userInput.disabled = true;
        sendBtn.disabled = true;

        try {
          const profile = await getUserProfile();
          if (flowToken !== loveFlowToken) return;

          if (shouldPersistOverview) {
            await createLoveSession();
            if (flowToken !== loveFlowToken) {
              currentLoveSessionId = null;
              return;
            }
            await saveLoveMessage("user", `สถานะตอนนี้: ${label}`);
            if (userData.fanBirthdate) {
              await saveLoveMessage("user", `วันเกิดอีกฝ่าย: ${userData.fanBirthdate}`);
            }
          }

          const { res, data } = await fetchJsonWithTimeout("/api/v1/horoscope", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              name: profile.nickname || profile.full_name || "ลูกดวง",
              full_name: profile.full_name || "",
              nickname: profile.nickname || "",
              birthdate: profile.birth_date || "",
              birthtime: profile.birth_time || "",
              fan_birthdate: userData.fanBirthdate,
              status: label,
              question: `ช่วยดูภาพรวมความรักเบื้องต้นของฉันในสถานะ "${label}" โดยเน้น ${userData.statusFocus}`,
              category: "LOVE_OVERVIEW",
            }),
          });

          if (!res.ok) {
            const error = new Error(data.detail || `Horoscope API returned ${res.status}`);
            error.status = res.status;
            throw error;
          }

          if (flowToken !== loveFlowToken) return;
          showTyping(false);
          chatState = "AWAITING_QUESTION";
          userInput.disabled = false;
          sendBtn.disabled = false;
          userInput.placeholder =
            "พิมพ์เรื่องที่อยากรู้ (เช่น เขาคิดยังไง, เมื่อไหร่จะมีแฟน)...";
          userInput.focus();
          appendAIMessage(data.prediction);

          if (shouldPersistOverview) {
            await saveLoveMessage("assistant", data.prediction);
            await saveLoveReading("LOVE_OVERVIEW", data.prediction);
            await touchLoveSession();
          }
        } catch (err) {
          if (flowToken !== loveFlowToken) return;
          showTyping(false);
          chatState = "AWAITING_QUESTION";
          userInput.disabled = false;
          sendBtn.disabled = false;
          userInput.placeholder =
            "พิมพ์เรื่องที่อยากรู้ (เช่น เขาคิดยังไง, เมื่อไหร่จะมีแฟน)...";
          userInput.focus();
            appendAIMessage(
            getReadingErrorMessage(
              err,
              isAbortError(err)
                ? "คำทำนายรอนานเกินไปนิดหนึ่งค่ะ ลองเลือกสถานะหรือพิมพ์ถามใหม่อีกครั้งนะคะ"
                : "แม่หมอเชื่อมต่อพลังงานไม่ได้ตอนนี้ แต่พิมพ์คำถามที่อยู่ในใจมาได้เลยนะคะ",
            ),
          );
          if (isAbortError(err)) {
            console.warn("Love overview request was aborted or timed out.");
          } else {
            console.error(err);
          }
          if (shouldPersistOverview) {
            await loadLoveHistory(key);
          }
        }
      }

      // ─────────────────────────────────────────────────────────────
      // 1. ผู้ใช้กดเลือกสถานะ
      // ─────────────────────────────────────────────────────────────
      async function selectStatus(key, label, focus) {
        if (chatState !== "AWAITING_STATUS") return;
        loveFlowToken += 1;
        const flowToken = loveFlowToken;
        if (fanBirthdayPromptTimer) {
          clearTimeout(fanBirthdayPromptTimer);
          fanBirthdayPromptTimer = null;
        }

        userData.statusKey = key;
        userData.statusLabel = label;
        userData.statusFocus = focus;
        currentLoveSessionId = null;
        loveHistoryCache.clear();

        // 🌟 เปลี่ยนสีธีมทั้งหน้าเว็บไซต์
        document.body.className = `chat-shell bg-[#050305] text-slate-200 h-screen flex flex-col overflow-hidden relative selection:bg-[rgb(var(--c-primary)/0.3)] theme-${key}`;

        // ซ่อนปุ่มเลือกสถานะ
        document.getElementById("status-selection").style.display = "none";

        appendUserMessage(`สถานะตอนนี้: <b>${label}</b>`);
        document.getElementById("love-history-panel")?.remove();
        await loadLoveHistory(key);

        // ─── ถ้าเป็น talking หรือ couple → ถามวันเกิดแฟน/คนคุยก่อน ───
        if (key === "talking" || key === "couple") {
          chatState = "AWAITING_FAN_BIRTHDAY";
          fanBirthdayPromptTimer = setTimeout(() => {
            fanBirthdayPromptTimer = null;
            if (flowToken !== loveFlowToken || chatState !== "AWAITING_FAN_BIRTHDAY") return;
            appendFanBirthdayPrompt(key, label);
          }, 600);
        } else {
          // single / broken → ข้ามขั้นตอนวันเกิดแฟน ไปเลย
          appendLoveStartPrompt(key, label, flowToken);
        }
      }

      //////////////////////////////////////////////////////////////
      async function sendMessage() {
        const text = userInput.value.trim();
        if (!text) return;

        appendUserMessage(text);
        userInput.value = "";

        if (chatState === "AWAITING_QUESTION" || chatState === "CHATTING") {
          if (!currentLoveSessionId && !userData.statusKey) {
            appendAIMessage("เลือกสถานะหัวใจก่อนนะคะ แล้วแม่หมอจะเปิดดวงภาพรวมให้ก่อนค่อยคุยต่อค่ะ");
            return;
          }

          userData.question = text;
          const flowToken = loveFlowToken;
          showTyping(true);
          userInput.disabled = true;

          const profile = await getUserProfile();
          if (flowToken !== loveFlowToken) return;

          if (!currentLoveSessionId) {
            try {
              await createLoveSession(text);
            } catch (err) {
              console.error("Unable to create love session:", err);
            }
            if (flowToken !== loveFlowToken) return;
          }

          await saveLoveMessage("user", text);

          try {
            // เรียกผ่าน Node gateway เพื่อให้ frontend ไม่ผูกกับ port ของ Python โดยตรง
            const { res, data } = await fetchJsonWithTimeout("/api/v1/horoscope", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                name: profile.nickname || profile.full_name || "ลูกดวง",
                full_name: profile.full_name || "",
                nickname: profile.nickname || "",
                birthdate: profile.birth_date || "2000-01-01",
                birthtime: profile.birth_time || "12:00",
                fan_birthdate: userData.fanBirthdate,
                status: userData.statusLabel,
                question: userData.question,
                category: "LOVE"
              }),
            });

            if (!res.ok) {
              const error = new Error(data.detail || `Horoscope API returned ${res.status}`);
              error.status = res.status;
              throw error;
            }

            if (flowToken !== loveFlowToken) return;
            showTyping(false);
            userInput.disabled = false;
            userInput.focus();
            chatState = "CHATTING";

            // ใช้ฟิลด์ prediction จาก FastAPI
            appendAIMessage(data.prediction);
            await saveLoveMessage("assistant", data.prediction);
            await saveLoveReading("LOVE", data.prediction);
            await touchLoveSession();
          } catch (err) {
            if (flowToken !== loveFlowToken) return;
            showTyping(false);
            userInput.disabled = false;
            appendAIMessage(
              getReadingErrorMessage(
                err,
                isAbortError(err)
                  ? "คำตอบรอนานเกินไปนิดหนึ่งค่ะ ลองส่งคำถามอีกครั้งนะคะ"
                  : "แม่หมอเชื่อมต่อพลังงานไม่ได้ตอนนี้ ลองใหม่อีกครั้งนะคะ ✨",
              ),
            );
            if (isAbortError(err)) {
              console.warn("Love chat request was aborted or timed out.");
            } else {
              console.error(err);
            }
          }
        }
      }
      //////////////////////////////////////////////////////////////

      // --- ระบบ Popup Profile ---
      async function loadProfileForPopup() {
        const checkClient = setInterval(async () => {
          if (typeof supabaseClient !== "undefined" && supabaseClient) {
            clearInterval(checkClient);
            try {
              const {
                data: { session },
              } = await supabaseClient.auth.getSession();
              if (session && session.user) {
                // === อัปเดตข้อมูลใน Popup ===
                const userEmail = session.user.email;
                if (userEmail) {
                  const elEmail = document.getElementById("popup-email");
                  if (elEmail) elEmail.textContent = userEmail;

                  const domain = userEmail.split("@")[1];
                  const elManaged = document.getElementById("popup-managed");
                  if (domain && elManaged) {
                    elManaged.textContent = "Managed by " + domain;
                  }
                }

                const { data: profile } = await supabaseClient
                  .from("profiles")
                  .select("full_name")
                  .eq("id", session.user.id)
                  .single();

                // กำหนดชื่อที่แสดงและตัวอักษรย่อ
                const displayName =
                  profile && profile.full_name
                    ? profile.full_name
                    : userEmail
                      ? userEmail.split("@")[0]
                      : "USER";
                const elGreeting = document.getElementById("popup-greeting");
                if (elGreeting)
                  elGreeting.textContent =
                    "Hi, " + displayName.toUpperCase() + "!";

                const firstLetter = displayName.charAt(0).toUpperCase();
                const elPopupLetter = document.getElementById(
                  "popup-avatar-letter",
                );
                if (elPopupLetter) elPopupLetter.textContent = firstLetter;

                const avatarBtn = document.getElementById("avatar-btn");
                if (avatarBtn) {
                  avatarBtn.innerHTML = `<span class="text-[rgb(var(--c-accent))] font-bold text-lg theme-transition">${firstLetter}</span>`;
                }
              }
            } catch (err) {
              console.error("Error loading profile for popup:", err);
            }
          }
        }, 100);
      }

      // เริ่มดึงข้อมูลโปรไฟล์
      loadProfileForPopup();

      // การเปิด/ปิด Popup
      document.addEventListener("DOMContentLoaded", () => {
        const avatarBtn = document.getElementById("avatar-btn");
        const accountPopup = document.getElementById("account-popup");
        const closePopup = document.getElementById("close-popup");

        if (avatarBtn && accountPopup) {
          avatarBtn.addEventListener("click", () => {
            accountPopup.style.display =
              accountPopup.style.display === "none" ? "block" : "none";
          });

          if (closePopup) {
            closePopup.addEventListener("click", () => {
              accountPopup.style.display = "none";
            });
          }

          // ซ่อนเมื่อคลิกพื้นที่อื่น
          document.addEventListener("click", (e) => {
            if (
              !avatarBtn.contains(e.target) &&
              !accountPopup.contains(e.target)
            ) {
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
document.querySelector('[data-reading-category="single"]').addEventListener("click", () => {
    selectStatus(
      'single',
      'คนโสด',
      'การเจอเนื้อคู่ หรือเสน่ห์ในช่วงนี้',
    );
});
document.querySelector('[data-reading-category="talking"]').addEventListener("click", () => {
    selectStatus(
      'talking',
      'คนมีคนคุย',
      'ความชัดเจน และความรู้สึกของอีกฝ่าย',
    );
});
document.querySelector('[data-reading-category="couple"]').addEventListener("click", () => {
    selectStatus(
      'couple',
      'คนมีคู่/มีแฟน',
      'ความสัมพันธ์ ความมั่นคง หรือสิ่งที่ต้องระวัง',
    );
});
document.querySelector('[data-reading-category="broken"]').addEventListener("click", () => {
    selectStatus(
      'broken',
      'คนเพิ่งเลิก',
      'โอกาสการกลับมา หรือการ Move on',
    );
});
document.getElementById("user-input").addEventListener("keydown", (event) => {
    if (event.key === 'Enter') {
      sendMessage();
    }
});
document.getElementById("send-btn").addEventListener("click", () => {
    sendMessage();
});
