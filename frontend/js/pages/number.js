      lucide.createIcons();

      let chatState = "AWAITING_CATEGORY";
      let userData = { categoryKey: "", categoryLabel: "", categoryFocus: "", question: "" };
      let currentUser = null;
      let currentProfile = {};
      let currentSessionId = null;
      let currentSessionNumberInput = "";
      let hasShownHistorySetupWarning = false;
      const historySessionCache = new Map();

      const chatMessages = document.getElementById("chat-messages");
      const userInput = document.getElementById("user-input");
      const sendBtn = document.getElementById("send-btn");
      const typingIndicator = document.getElementById("typing-indicator");

      if (window.marked) { marked.setOptions({ breaks: true, gfm: true }); }

      const { scrollToBottom, showTyping } = createReadingChatControls(chatMessages, typingIndicator);


      function resetToCategorySelection() {
        chatState = "AWAITING_CATEGORY";
        userData = { categoryKey: "", categoryLabel: "", categoryFocus: "", question: "" };
        currentSessionId = null;
        currentSessionNumberInput = "";
        historySessionCache.clear();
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
        userInput.placeholder = "กรุณาเลือกประเภทเลขด้านบนก่อนนะครับ...";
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
              <div class="bg-gradient-to-br from-blue-500 to-blue-700 p-4 rounded-2xl rounded-tr-sm text-white text-sm md:text-base leading-relaxed shadow-lg">
                ${text}
              </div>
            </div>
            <div class="w-10 h-10 rounded-full bg-slate-800 border border-slate-600 flex items-center justify-center shrink-0 overflow-hidden">
              <span class="text-blue-300 font-bold">${userInitial}</span>
            </div>
          </div>`);
        scrollToBottom();
      }

      function appendAIMessage(text) {
        const htmlContent = renderReadingMarkdown(text);
        chatMessages.insertAdjacentHTML("beforeend", `
          <div class="flex gap-3 msg-animate w-full">
            <div class="w-10 h-10 rounded-full bg-gradient-to-br from-blue-500 to-blue-900 border border-blue-400 flex items-center justify-center shrink-0 shadow-[0_0_15px_rgba(96,165,250,0.3)] mt-1">
              <i data-lucide="sparkles" class="w-5 h-5 text-white"></i>
            </div>
            <div class="flex flex-col gap-1 max-w-[85%] md:max-w-[75%] w-full">
              <span class="text-xs text-blue-300 ml-1">นักเลขศาสตร์ AI</span>
              <div class="bg-[#040d1f]/90 p-4 rounded-2xl rounded-tl-sm border border-blue-500/30 text-slate-200 text-sm md:text-base leading-relaxed shadow-lg overflow-hidden w-full markdown-content">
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

      function isMissingNumerologyTableError(error) {
        const message = `${error?.code || ""} ${error?.message || ""} ${error?.details || ""}`;
        return message.includes("42P01") || message.includes("numerology_sessions") || message.includes("numerology_messages") || message.includes("numerology_readings");
      }

      function showHistorySetupWarning(error) {
        if (hasShownHistorySetupWarning || !isMissingNumerologyTableError(error)) return;
        hasShownHistorySetupWarning = true;
        appendAIMessage(
          "ระบบประวัติแชทยังไม่พร้อมใช้งาน เพราะยังไม่ได้สร้างตาราง Numerology ใน Supabase ครับ/ค่ะ ตอนนี้ยังวิเคราะห์เลขได้ตามปกติ แต่ประวัติจะยังไม่ถูกบันทึกจนกว่าจะรันไฟล์ `supabase/migrations/202605070001_create_numerology_tables.sql` ใน Supabase SQL Editor"
        );
      }

      function buildSessionTitle(categoryLabel, numberInput) {
        const compact = String(numberInput || "").replace(/\s+/g, " ").trim();
        return `${categoryLabel}: ${compact.slice(0, 32)}${compact.length > 32 ? "..." : ""}`;
      }

      function hasDigit(value) {
        return /\d/.test(String(value || ""));
      }

      async function createNumerologySession(numberInput) {
        const { user } = await getUserContext();
        if (!user) return null;

        const payload = {
          user_id: user.id,
          category: userData.categoryKey,
          category_label: userData.categoryLabel,
          number_input: numberInput,
          title: buildSessionTitle(userData.categoryLabel, numberInput),
        };

        const { data, error } = await supabaseClient
          .from("numerology_sessions")
          .insert(payload)
          .select("id, number_input")
          .single();

        if (error) {
          showHistorySetupWarning(error);
          throw error;
        }
        currentSessionId = data.id;
        currentSessionNumberInput = data.number_input;
        return data.id;
      }

      async function saveNumerologyMessage(role, content) {
        if (!currentSessionId || !currentUser?.id || !content) return;

        const { error } = await supabaseClient
          .from("numerology_messages")
          .insert({
            session_id: currentSessionId,
            user_id: currentUser.id,
            role,
            content,
          });

        if (error) {
          showHistorySetupWarning(error);
          console.error("Unable to save numerology message:", error);
        }
      }

      async function saveNumerologyReading(data) {
        if (!currentSessionId || !currentUser?.id || !data?.prediction) return;

        const { error } = await supabaseClient
          .from("numerology_readings")
          .insert({
            session_id: currentSessionId,
            user_id: currentUser.id,
            root_number: data.root_number ?? null,
            calculation_steps: data.calculation_steps ?? null,
            prediction: data.prediction,
          });

        if (error) {
          showHistorySetupWarning(error);
          console.error("Unable to save numerology reading:", error);
        }
      }

      async function touchNumerologySession() {
        if (!currentSessionId) return;
        const { error } = await supabaseClient
          .from("numerology_sessions")
          .update({ updated_at: new Date().toISOString() })
          .eq("id", currentSessionId);

        if (error) {
          showHistorySetupWarning(error);
          console.error("Unable to update numerology session:", error);
        }
      }

      function appendHistoryMessage(sessions) {
        if (!sessions.length) return;

        const rows = sessions.map((session) => {
          historySessionCache.set(session.id, session);
          const updatedAt = new Date(session.updated_at).toLocaleDateString("th-TH", {
            day: "numeric",
            month: "short",
            year: "numeric",
          });
          return `
            <div id="history-session-${session.id}" class="flex items-stretch gap-2">
              <button onclick="loadNumerologySession('${session.id}')"
                class="flex-1 text-left p-3 rounded-xl border border-blue-500/20 bg-blue-950/30 hover:bg-blue-900/40 transition-colors min-w-0">
                <div class="font-semibold text-blue-100 truncate">${escapeHtml(session.title)}</div>
                <div class="text-xs text-slate-400 mt-1">${updatedAt}</div>
              </button>
              <button onclick="deleteNumerologySession(event, '${session.id}')"
                class="w-11 rounded-xl border border-red-500/25 bg-red-950/30 text-red-300 hover:bg-red-900/40 hover:text-red-100 transition-colors flex items-center justify-center"
                title="ลบประวัตินี้">
                <i data-lucide="trash-2" class="w-4 h-4"></i>
              </button>
            </div>`;
        }).join("");

        chatMessages.insertAdjacentHTML("beforeend", `
          <div class="flex gap-3 msg-animate w-full">
            <div class="w-10 h-10 rounded-full bg-gradient-to-br from-blue-500 to-blue-900 border border-blue-400 flex items-center justify-center shrink-0 shadow-[0_0_15px_rgba(96,165,250,0.3)] mt-1">
              <i data-lucide="history" class="w-5 h-5 text-white"></i>
            </div>
            <div class="flex flex-col gap-2 max-w-[85%] md:max-w-[75%] w-full">
              <span class="text-xs text-blue-300 ml-1">ประวัติเดิม</span>
              <div class="bg-[#040d1f]/90 p-4 rounded-2xl rounded-tl-sm border border-blue-500/30 text-slate-200 text-sm shadow-lg">
                <div class="font-semibold text-blue-100 mb-3">เคยดูหมวดนี้แล้ว จะดูต่อจากรายการเก่าก็ได้</div>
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
          .from("numerology_sessions")
          .select("id, category, category_label, number_input, title, updated_at")
          .eq("user_id", user.id)
          .eq("category", categoryKey)
          .order("updated_at", { ascending: false })
          .limit(5);

        if (error) {
          showHistorySetupWarning(error);
          console.error("Unable to load numerology history:", error);
          return;
        }

        appendHistoryMessage(data || []);
      }

      async function loadNumerologySession(sessionId) {
        const session = historySessionCache.get(sessionId);
        if (!session) return;

        currentSessionId = session.id;
        currentSessionNumberInput = session.number_input;
        chatState = "CHATTING";
        userInput.disabled = false;
        sendBtn.disabled = false;
        userInput.placeholder = "ถามต่อจากประวัติเดิมได้เลย...";

        appendAIMessage(`โหลดประวัติ **${escapeHtml(session.title)}** แล้ว`);

        const { data, error } = await supabaseClient
          .from("numerology_messages")
          .select("role, content, created_at")
          .eq("session_id", sessionId)
          .order("created_at", { ascending: true });

        if (error) {
          showHistorySetupWarning(error);
          console.error("Unable to load numerology messages:", error);
          return;
        }

        (data || []).forEach((message) => {
          if (message.role === "user") appendUserMessage(escapeHtml(message.content));
          else appendAIMessage(message.content);
        });
      }

      async function deleteNumerologySession(event, sessionId) {
        event?.stopPropagation();

        const session = historySessionCache.get(sessionId);
        const label = session?.title || "ประวัตินี้";
        const confirmed = window.confirm(`ลบ "${label}" และข้อความทั้งหมดในประวัตินี้ใช่ไหม?`);
        if (!confirmed) return;

        const { error } = await supabaseClient
          .from("numerology_sessions")
          .delete()
          .eq("id", sessionId);

        if (error) {
          showHistorySetupWarning(error);
          appendAIMessage("ลบประวัติไม่สำเร็จ กรุณาลองใหม่อีกครั้งครับ/ค่ะ");
          console.error("Unable to delete numerology session:", error);
          return;
        }

        historySessionCache.delete(sessionId);
        document.getElementById(`history-session-${sessionId}`)?.remove();

        if (currentSessionId === sessionId) {
          currentSessionId = null;
          currentSessionNumberInput = "";
          chatState = "AWAITING_QUESTION";
        }

        appendAIMessage(`ลบประวัติ **${escapeHtml(label)}** แล้ว`);
      }

      function selectCategory(key, label, focus) {
        if (chatState !== "AWAITING_CATEGORY") return;
        userData.categoryKey = key;
        userData.categoryLabel = label;
        userData.categoryFocus = focus;
        currentSessionId = null;
        currentSessionNumberInput = "";
        historySessionCache.clear();

        document.getElementById("category-selection").style.display = "none";
        appendUserMessage(`ต้องการวิเคราะห์: <b>${label}</b>`);
        showTyping(true);

        setTimeout(() => {
          showTyping(false);
          chatState = "AWAITING_QUESTION";
          userInput.disabled = false;
          sendBtn.disabled = false;

          const placeholders = {
            phone: "พิมพ์เบอร์โทรที่ต้องการวิเคราะห์ (เช่น 0812345678)...",
            plate: "พิมพ์เลขทะเบียนรถ (เช่น กข 1234 กรุงเทพ)...",
            address: "พิมพ์เลขที่บ้าน/ห้อง (เช่น 888, ห้อง 209)...",
            bank: "พิมพ์เลขบัญชีธนาคาร หรือ 4 ตัวหลัง...",
            general: "พิมพ์ตัวเลขที่ต้องการให้วิเคราะห์..."
          };
          userInput.placeholder = placeholders[key] || "พิมพ์ตัวเลขที่ต้องการวิเคราะห์...";
          userInput.focus();

          const intros = {
            phone: `รับทราบแล้วครับ/ค่ะ 📱 เลขโทรศัพท์นั้นมีพลังงานมากกว่าที่คิดนะครับ เพราะเราใช้มันทุกวัน พลังงานของตัวเลขจึงส่งผลต่อชีวิตได้อย่างต่อเนื่อง<br><br><b>กรุณาพิมพ์เบอร์โทรที่ต้องการวิเคราะห์ได้เลยครับ/ค่ะ</b> (ข้อมูลของคุณจะถูกเก็บเป็นความลับ)`,
            plate: `รับทราบแล้วครับ/ค่ะ 🚗 ทะเบียนรถเป็นเลขที่อยู่กับเราตลอดการเดินทาง พลังงานของมันส่งผลต่อความปลอดภัยและโชคลาภในการเดินทางได้<br><br><b>กรุณาพิมพ์เลขทะเบียนรถที่ต้องการวิเคราะห์ได้เลยครับ/ค่ะ</b>`,
            address: `รับทราบแล้วครับ/ค่ะ 🏠 เลขที่บ้านหรือห้องพักส่งผลต่อพลังงานในที่อยู่อาศัย ความมั่นคง และความเจริญรุ่งเรืองของผู้อยู่อาศัยอย่างมาก<br><br><b>กรุณาพิมพ์เลขที่บ้านหรือห้องที่ต้องการวิเคราะห์ได้เลยครับ/ค่ะ</b>`,
            bank: `รับทราบแล้วครับ/ค่ะ 💳 เลขบัญชีธนาคารนั้นเชื่อมโยงกับพลังงานการเงินและทรัพย์สินของเราโดยตรง<br><br><b>กรุณาพิมพ์เลขบัญชี (หรือเพียง 4 ตัวหลังก็ได้) ที่ต้องการวิเคราะห์ได้เลยครับ/ค่ะ</b>`,
            general: `รับทราบแล้วครับ/ค่ะ ⭐ ไม่ว่าจะเป็นเลขวันเกิด เลขที่ชื่นชอบ หรือเลขที่สงสัย เลขศาสตร์สามารถอธิบายพลังงานของตัวเลขนั้นๆ ได้<br><br><b>กรุณาพิมพ์ตัวเลขที่ต้องการวิเคราะห์ได้เลยครับ/ค่ะ พร้อมบอกด้วยว่าเป็นเลขอะไร</b>`
          };
          appendAIMessage(intros[key] || `เลือกหมวด <b>${label}</b> แล้วนะครับ/ค่ะ กรุณาพิมพ์ตัวเลขที่ต้องการวิเคราะห์ได้เลย`);
          loadCategoryHistory(key);
        }, 1000);
      }

      async function sendMessage() {
        const text = userInput.value.trim();
        if (!text) return;

        appendUserMessage(text);
        userInput.value = "";

        if (chatState === "AWAITING_QUESTION" || chatState === "CHATTING") {
          userData.question = text;

          if (!currentSessionId && !hasDigit(text)) {
            appendAIMessage("ขอเลขที่ต้องการวิเคราะห์ก่อนนะครับ/ค่ะ เช่น เบอร์โทร ทะเบียนรถ เลขบ้าน หรือเลขที่อยากดู พิมพ์เป็นตัวเลขอย่างน้อย 1 ตัวได้เลย");
            userInput.value = "";
            userInput.disabled = false;
            sendBtn.disabled = false;
            userInput.focus();
            return;
          }

          showTyping(true);
          userInput.disabled = true;

          const { profile } = await getUserContext();
          const isNewSession = !currentSessionId;

          if (isNewSession) {
            currentSessionNumberInput = text;
            try {
              await createNumerologySession(text);
            } catch (err) {
              console.error("Unable to create numerology session:", err);
            }
          }

          await saveNumerologyMessage("user", text);

          try {
            const { data: { session } } = await supabaseClient.auth.getSession();
            const res = await fetch("/api/v1/numerology", {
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
                number_input: currentSessionNumberInput || userData.question,
                question: userData.question,
                mode: isNewSession ? "NUMBER_OVERVIEW" : "NUMEROLOGY"
              })
            });

            const data = await res.json();

            if (!res.ok) {
              const error = new Error(data.detail || `API error ${res.status}`);
              error.status = res.status;
              throw error;
            }

            showTyping(false);
            userInput.disabled = false;
            userInput.placeholder = "ถามต่อได้เลย (เช่น แล้วเลขนี้เหมาะกับฉันไหม, ขอเลขทางเลือก)...";
            userInput.focus();
            chatState = "CHATTING";
            const reply = data.prediction || data.result || data.message;
            appendAIMessage(reply);
            await saveNumerologyMessage("assistant", reply);
            await saveNumerologyReading(data);
            await touchNumerologySession();

          } catch (err) {
            showTyping(false);
            userInput.disabled = false;
            userInput.placeholder = "ถามต่อได้เลย...";
            userInput.focus();
            appendAIMessage(getReadingErrorMessage(err, "ขออภัยครับ/ค่ะ ระบบกำลังมีปัญหา กรุณาลองใหม่อีกครั้ง 🔢"));
            console.error(err);
          }
        }
      }

      function getReadingErrorMessage(err, fallback) {
        const message = err?.message || "";
        if (err?.status === 401 || message.includes("sign in") || message.includes("login session")) {
          return "กรุณาเข้าสู่ระบบก่อนเริ่มดูดวงนะครับ/ค่ะ";
        }
        if (err?.status === 503) return READING_BUSY_MESSAGE;
        if (err?.status === 429) return message;
        return fallback;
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
                document.getElementById("avatar-btn").innerHTML = `<span class="text-blue-400 font-bold text-lg">${firstLetter}</span>`;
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
document.querySelector('[data-reading-category="phone"]').addEventListener("click", () => {
    selectCategory('phone', 'เบอร์โทรศัพท์', 'ความโชคดี การสื่อสาร และพลังงานตัวเลขในเบอร์มือถือ');
});
document.querySelector('[data-reading-category="plate"]').addEventListener("click", () => {
    selectCategory('plate', 'ทะเบียนรถ', 'พลังงานของตัวเลขทะเบียน ความปลอดภัย และโชคลาภในการเดินทาง');
});
document.querySelector('[data-reading-category="address"]').addEventListener("click", () => {
    selectCategory('address', 'เลขที่บ้าน / ห้อง', 'พลังงานที่อยู่อาศัย ความมั่นคง และความเจริญรุ่งเรือง');
});
document.querySelector('[data-reading-category="bank"]').addEventListener("click", () => {
    selectCategory('bank', 'เลขบัญชีธนาคาร', 'ความมั่งคั่ง ทรัพย์สิน และพลังงานการเงิน');
});
document.querySelector('[data-reading-category="general"]').addEventListener("click", () => {
    selectCategory('general', 'เลขมงคลทั่วไป', 'เลขที่ชื่นชอบ เลขวันเกิด หรือเลขที่ต้องการให้ช่วยวิเคราะห์');
});
document.getElementById("user-input").addEventListener("keydown", (event) => {
    if (event.key === 'Enter') { sendMessage(); }
});
document.getElementById("send-btn").addEventListener("click", () => {
    sendMessage();
});
