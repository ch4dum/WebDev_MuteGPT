        lucide.createIcons();
        if (window.marked) { marked.setOptions({ breaks: true, gfm: true }); }

        // สถานะการแชท
        // AWAITING_CATEGORY -> AWAITING_SUB_CATEGORY -> AWAITING_QUESTION -> AWAITING_CARD_SELECTION -> PROCESSING -> READING_COMPLETE -> FOLLOW_UP_QUESTION
        let chatState = 'AWAITING_CATEGORY';
        let userData = {
            categoryKey: '',
            categoryName: '',
            categoryDesc: '',
            subCategoryKey: '',
            subCategoryName: '',
            question: '',
            spreadType: 'fan1'
        };
        let selectedCardsData = [];
        let availableDeck = [];
        let isSelectingCard = false;
        let previewCardElement = null;
        const tarotHistoryCache = new Map();
        let currentTarotSessionId = null;
        let hasShownTarotSetupWarning = false;

        // ----------------------------------------------------
        // ชุดข้อมูลไพ่ 78 ใบ (ดึงภาพจริงจาก Public Domain)
        // ----------------------------------------------------
        const allTarotDeck = [];
        let cardIdCount = 1;
        const tarotAssetBase = 'assets/tarot-cards';

        const majorArcana = [
            "The Fool", "The Magician", "The High Priestess", "The Empress", "The Emperor", "The Hierophant",
            "The Lovers", "The Chariot", "Strength", "The Hermit", "Wheel of Fortune", "Justice",
            "The Hanged Man", "Death", "Temperance", "The Devil", "The Tower", "The Star",
            "The Moon", "The Sun", "Judgement", "The World"
        ];
        const majorArcanaFiles = [
            "00-the-fool.png", "01-the-magician.png", "02-the-high-priestess.png", "03-the-empress.png", "04-the-emperor.png", "05-the-hierophant.png",
            "06-the-lovers.png", "07-the-chariot.png", "08-strength.png", "09-the-hermit.png", "10-wheel-of-fortune.png", "11-justice.png",
            "12-the-hanged-man.png", "13-death.png", "14-temperance.png", "15-the-devil.png", "16-the-tower.png", "17-the-star.png",
            "18-the-moon.png", "19-the-sun.png", "20-judgement.png", "21-the-world.png"
        ];

        // วนลูปสร้างไพ่ Major Arcana จากไฟล์ใน assets/tarot-cards
        majorArcana.forEach((name, index) => {
            allTarotDeck.push({
                id: cardIdCount++,
                name: name,
                type: 'major',
                imgUrl: `${tarotAssetBase}/Major_arcana/${majorArcanaFiles[index]}`,
                meaning: `ไพ่ชุดหลัก (Major Arcana) พลังงานและจุดเปลี่ยนสำคัญ`
            });
        });

        const suits = ["Wands", "Cups", "Swords", "Pentacles"];
        const suitFolders = {"Wands": "Wands", "Cups": "Cups", "Swords": "Swords", "Pentacles": "Pentacles"};
        const ranks = ["Ace", "2", "3", "4", "5", "6", "7", "8", "9", "10", "Page", "Knight", "Queen", "King"];
        const rankFileNames = {
            "Ace": "ace",
            "2": "two",
            "3": "three",
            "4": "four",
            "5": "five",
            "6": "six",
            "7": "seven",
            "8": "eight",
            "9": "nine",
            "10": "ten",
            "Page": "page",
            "Knight": "knight",
            "Queen": "queen",
            "King": "king",
        };

        // วนลูปสร้างไพ่ Minor Arcana
        suits.forEach(suit => {
            let suitMeaning = suit === 'Wands' ? 'งาน ความหลงใหล และเป้าหมาย'
                            : suit === 'Cups' ? 'อารมณ์ ความสัมพันธ์ และความรัก'
                            : suit === 'Swords' ? 'สติปัญญา ปัญหา และการตัดสินใจ'
                            : 'เงินทอง ทรัพย์สิน และความมั่นคง';

            ranks.forEach((rank) => {
                const fileName = `${rankFileNames[rank]}-of-${suit.toLowerCase()}.png`;
                allTarotDeck.push({
                    id: cardIdCount++,
                    name: `${rank} of ${suit}`,
                    type: suit.toLowerCase(),
                    imgUrl: `${tarotAssetBase}/Minor_arcana/${suitFolders[suit]}/${fileName}`,
                    meaning: `ไพ่ชุดรอง (Minor Arcana) สื่อถึง${suitMeaning}`
                });
            });
        });

        function shuffleArray(array) {
            let shuffled = [...array];
            for (let i = shuffled.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
            }
            return shuffled;
        }

        const chatMessages = document.getElementById('chat-messages');
        const userInput = document.getElementById('user-input');
        const sendBtn = document.getElementById('send-btn');
        const typingIndicator = document.getElementById('typing-indicator');
        let currentUser = null;
        let currentProfile = {};

        const { scrollToBottom, showTyping } = createReadingChatControls(chatMessages, typingIndicator);


        const escapeHtml = escapeReadingHtml;

        function getUserInitial() {
            const displayName =
                currentProfile.full_name ||
                currentProfile.nickname ||
                currentUser?.email?.split('@')[0] ||
                document.querySelector('#avatar-btn span')?.textContent?.trim() ||
                'U';
            return displayName.trim().charAt(0).toUpperCase();
        }

        function handleBackNavigation() {
            if (chatState !== 'AWAITING_CATEGORY') {
                resetToCategorySelection();
                return;
            }
            window.location.href = '/main';
        }

        function resetToCategorySelection() {
            chatState = 'AWAITING_CATEGORY';
            currentTarotSessionId = null;
            selectedCardsData = [];
            availableDeck = [];
            isSelectingCard = false;
            previewCardElement = null;
            userData = {
                categoryKey: '',
                categoryName: '',
                categoryDesc: '',
                subCategoryKey: '',
                subCategoryName: '',
                question: '',
                spreadType: 'fan1',
            };

            Array.from(chatMessages.children).forEach(child => {
                if (child.id !== 'category-selection' && child.dataset.persistent !== 'true') {
                    child.remove();
                }
            });

            const categorySelection = document.getElementById('category-selection');
            if (categorySelection) categorySelection.style.display = '';
            userInput.value = '';
            userInput.disabled = true;
            sendBtn.disabled = true;
            userInput.placeholder = 'กรุณาเลือกหมวดหมู่การทำนายด้านบนก่อนนะคะ...';
            showTyping(false);
            scrollToBottom();
        }

        function buildThreeSituationOptions() {
            return `
                <div class="mt-3 grid grid-cols-1 gap-2">
                    <button onclick="window.selectSubCategory(this, 'life_path', 'ดูเส้นทางชีวิต')" class="w-full text-left px-3.5 py-2.5 rounded-lg border border-purple-500/25 bg-purple-900/15 hover:bg-purple-800/30 transition-colors shadow-sm group">
                        <span class="block font-semibold text-amber-200 group-hover:text-amber-100 text-[15px] leading-tight">🌌 ดูเส้นทางชีวิต</span>
                        <span class="block text-xs text-purple-300/70 mt-1 leading-tight">อดีต, ปัจจุบัน และอนาคต</span>
                    </button>
                    <button onclick="window.selectSubCategory(this, 'problem_solving', 'การแก้ไขปัญหา')" class="w-full text-left px-3.5 py-2.5 rounded-lg border border-purple-500/25 bg-purple-900/15 hover:bg-purple-800/30 transition-colors shadow-sm group">
                        <span class="block font-semibold text-amber-200 group-hover:text-amber-100 text-[15px] leading-tight">🧩 การแก้ไขปัญหา</span>
                        <span class="block text-xs text-purple-300/70 mt-1 leading-tight">สาเหตุ, วิธีแก้ และผลลัพธ์</span>
                    </button>
                    <button onclick="window.selectSubCategory(this, 'decision_making', 'การตัดสินใจ')" class="w-full text-left px-3.5 py-2.5 rounded-lg border border-purple-500/25 bg-purple-900/15 hover:bg-purple-800/30 transition-colors shadow-sm group">
                        <span class="block font-semibold text-amber-200 group-hover:text-amber-100 text-[15px] leading-tight">⚖️ การตัดสินใจ</span>
                        <span class="block text-xs text-purple-300/70 mt-1 leading-tight">ทางเลือก A, ทางเลือก B และคำแนะนำ</span>
                    </button>
                </div>
            `;
        }

        function appendUserMessage(text) {
            const userInitial = escapeHtml(getUserInitial());
            chatMessages.insertAdjacentHTML('beforeend', `
              <div class="flex gap-3 justify-end msg-animate">
                <div class="flex flex-col gap-1 max-w-[85%] md:max-w-[75%] items-end">
                  <div class="bg-gradient-to-br from-[rgb(var(--c-primary))] to-[rgb(var(--c-secondary))] p-4 rounded-2xl rounded-tr-sm text-white text-sm md:text-base leading-relaxed shadow-lg">
                    ${text}
                  </div>
                </div>
                <div class="w-10 h-10 rounded-full bg-slate-800 border border-slate-600 flex items-center justify-center shrink-0 overflow-hidden">
                  <span class="text-[rgb(var(--c-light))] font-bold">${userInitial}</span>
                </div>
              </div>`);
            scrollToBottom();
        }

        function appendAIMessage(text, customContent = '', options = {}) {
            const shouldParseMarkdown = options.parseMarkdown !== false;
            const htmlContent = shouldParseMarkdown ? renderReadingMarkdown(text) : escapeHtml(text);
            chatMessages.insertAdjacentHTML('beforeend', `
              <div class="flex gap-3 msg-animate w-full">
                <div class="w-10 h-10 rounded-full bg-gradient-to-br from-[rgb(var(--c-primary))] to-[rgb(var(--c-dark))] border border-[rgb(var(--c-accent))] flex items-center justify-center shrink-0 shadow-[0_0_15px_rgb(var(--c-primary)/0.3)] mt-1 theme-transition">
                  <i data-lucide="sparkles" class="w-5 h-5 text-white"></i>
                </div>
                <div class="flex flex-col gap-1 max-w-[85%] md:max-w-[75%] w-full">
                  <span class="text-xs text-[rgb(var(--c-light))] ml-1 theme-transition">แม่หมอไพ่ยิปซี AI</span>
                  <div class="bg-[#1a0f2e]/90 p-4 rounded-2xl rounded-tl-sm border border-[rgb(var(--c-primary)/0.3)] text-slate-200 text-sm md:text-base leading-relaxed shadow-lg overflow-hidden w-full markdown-content theme-transition">
                    ${htmlContent}
                    ${customContent}
                  </div>
                </div>
              </div>`);
            lucide.createIcons();
            scrollToBottom();
        }

        async function getUserContext() {
            try {
                const waitForClient = async () => {
                    for (let i = 0; i < 30; i++) {
                        if (typeof supabaseClient !== 'undefined' && supabaseClient) return supabaseClient;
                        await new Promise(resolve => setTimeout(resolve, 100));
                    }
                    return null;
                };
                const client = await waitForClient();
                if (!client) return { user: null, profile: {} };

                const { data: { session } } = await client.auth.getSession();
                if (!session?.user) return { user: null, profile: {} };

                const { data: profileData } = await client
                    .from('profiles')
                    .select('*')
                    .eq('id', session.user.id)
                    .single();

                currentUser = session.user;
                currentProfile = profileData || {};
                return { user: currentUser, profile: currentProfile };
            } catch (err) {
                console.error('Unable to load user context:', err);
                return { user: null, profile: {} };
            }
        }

        function isMissingTarotTableError(error) {
            const message = `${error?.code || ""} ${error?.message || ""} ${error?.details || ""}`;
            return message.includes('42P01') || message.includes('tarot_sessions') || message.includes('tarot_messages') || message.includes('tarot_readings');
        }

        function showTarotSetupWarning(error) {
            if (hasShownTarotSetupWarning || !isMissingTarotTableError(error)) return;
            hasShownTarotSetupWarning = true;
            appendAIMessage('ระบบประวัติไพ่ยิปซียังไม่พร้อมใช้งาน เพราะยังไม่ได้สร้างตาราง Tarot ใน Supabase ตอนนี้ยังทำนายได้ตามปกติ แต่ประวัติจะยังไม่ถูกบันทึกจนกว่าจะรันไฟล์ `supabase/tarot_schema.sql` ใน Supabase SQL Editor');
        }

        function truncateText(value, maxLength) {
            const compact = String(value || 'ไม่มีคำถาม').replace(/\s+/g, ' ').trim();
            return `${compact.slice(0, maxLength)}${compact.length > maxLength ? '...' : ''}`;
        }

        function buildTarotSessionTitle(question, cards = []) {
            const questionTitle = truncateText(question || 'ไม่มีคำถาม', 42);
            const cardNames = (cards || [])
                .map(card => card?.name)
                .filter(Boolean);

            if (cardNames.length === 0) return questionTitle;

            const cardsTitle = truncateText(cardNames.join(', '), 58);
            return `${questionTitle} | ไพ่: ${cardsTitle}`;
        }

        function getCardsPayload(cards) {
            const labels = cards.length === 3 ? getSlotLabels() : ['ไพ่ที่เลือก'];
            return cards.map((card, idx) => ({
                name: card.name,
                type: card.type,
                meaning: card.meaning,
                imgUrl: card.imgUrl,
                position: labels[idx] || `ใบที่ ${idx + 1}`,
            }));
        }

        async function createTarotSession(question) {
            const { user } = await getUserContext();
            if (!user) return null;

            const { data, error } = await supabaseClient
                .from('tarot_sessions')
                .insert({
                    user_id: user.id,
                    category: userData.categoryKey,
                    category_label: userData.categoryName,
                    subcategory: userData.subCategoryKey || null,
                    subcategory_label: userData.subCategoryName || null,
                    spread_type: userData.spreadType,
                    question_input: question,
                    title: buildTarotSessionTitle(question),
                })
                .select('id')
                .single();

            if (error) {
                showTarotSetupWarning(error);
                throw error;
            }

            currentTarotSessionId = data.id;
            return data.id;
        }

        async function saveTarotMessage(role, content) {
            if (!currentTarotSessionId || !currentUser?.id || !content) return;

            const { error } = await supabaseClient
                .from('tarot_messages')
                .insert({
                    session_id: currentTarotSessionId,
                    user_id: currentUser.id,
                    role,
                    content,
                });

            if (error) {
                showTarotSetupWarning(error);
                console.error('Unable to save tarot message:', error);
            }
        }

        async function saveTarotReading(cards, prediction) {
            if (!currentTarotSessionId || !currentUser?.id || !prediction) return;

            const { error } = await supabaseClient
                .from('tarot_readings')
                .insert({
                    session_id: currentTarotSessionId,
                    user_id: currentUser.id,
                    category: userData.categoryKey,
                    subcategory: userData.subCategoryKey || null,
                    spread_type: userData.spreadType,
                    question_input: userData.question || 'ไม่มี',
                    cards: getCardsPayload(cards),
                    prediction,
                });

            if (error) {
                showTarotSetupWarning(error);
                console.error('Unable to save tarot reading:', error);
            }
        }

        async function updateTarotSessionTitle(cards) {
            if (!currentTarotSessionId || !currentUser?.id) return;

            const { error } = await supabaseClient
                .from('tarot_sessions')
                .update({
                    title: buildTarotSessionTitle(userData.question || 'ไม่มี', cards),
                    updated_at: new Date().toISOString(),
                })
                .eq('id', currentTarotSessionId);

            if (error) {
                showTarotSetupWarning(error);
                console.error('Unable to update tarot session title:', error);
            }
        }

        async function touchTarotSession() {
            if (!currentTarotSessionId) return;
            const { error } = await supabaseClient
                .from('tarot_sessions')
                .update({ updated_at: new Date().toISOString() })
                .eq('id', currentTarotSessionId);

            if (error) {
                showTarotSetupWarning(error);
                console.error('Unable to update tarot session:', error);
            }
        }

        async function requestTarotReading(question, cards, mode = 'TAROT_READING') {
            const { profile } = await getUserContext();
            const { data: { session } } = await supabaseClient.auth.getSession();
            const res = await fetch('/api/v1/tarot-reading', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {})
                },
                body: JSON.stringify({
                    name: profile.nickname || profile.full_name || 'ผู้ใช้',
                    full_name: profile.full_name || '',
                    nickname: profile.nickname || '',
                    birthdate: profile.birth_date || '',
                    category: userData.categoryKey,
                    category_label: userData.categoryName,
                    subcategory: userData.subCategoryKey || '',
                    subcategory_label: userData.subCategoryName || '',
                    spread_type: userData.spreadType,
                    question,
                    cards: getCardsPayload(cards),
                    mode,
                })
            });

            const contentType = res.headers.get('content-type') || '';
            const data = contentType.includes('application/json')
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
            const message = err?.message || '';
            if (err?.status === 401 || message.includes('sign in') || message.includes('login session')) {
                return 'กรุณาเข้าสู่ระบบก่อนเริ่มดูดวงนะคะ';
            }
            if (err?.status === 503) return READING_BUSY_MESSAGE;
            if (err?.status === 429) return message;
            return fallback;
        }

        function buildCardsSummaryHTML(cards) {
            let cardsSummaryHTML = `<div class="space-y-4 my-4 bg-black/20 p-4 rounded-xl border border-purple-500/30 text-sm">`;
            if (cards.length === 3) {
                const labels = getSlotLabels();
                const badgeColors = ['bg-purple-900/50 text-purple-200', 'bg-fuchsia-900/50 text-fuchsia-200', 'bg-indigo-900/50 text-indigo-200'];
                cards.forEach((card, idx) => {
                    cardsSummaryHTML += `
                        <div class="flex gap-4 items-start">
                            <div class="w-14 h-20 md:w-20 md:h-32 shrink-0 border border-purple-500/50 rounded overflow-hidden shadow-md bg-slate-950">
                                <img src="${card.imgUrl}" class="w-full h-full object-contain" alt="${escapeHtml(card.name)}">
                            </div>
                            <div>
                                <span class="text-[10px] md:text-xs font-bold px-2 py-0.5 rounded ${badgeColors[idx]} border border-purple-500/30">${labels[idx]}</span>
                                <div class="font-bold text-amber-400 mt-1.5 text-base">${escapeHtml(card.name)}</div>
                                <div class="text-slate-300 text-xs md:text-sm mt-1 leading-relaxed"><i>${escapeHtml(card.meaning)}</i></div>
                            </div>
                        </div>`;
                });
            } else if (cards[0]) {
                cardsSummaryHTML += `
                    <div class="flex gap-4 items-start">
                        <div class="w-16 h-24 md:w-20 md:h-32 shrink-0 border border-purple-500/50 rounded overflow-hidden shadow-md bg-slate-950">
                            <img src="${cards[0].imgUrl}" class="w-full h-full object-contain" alt="${escapeHtml(cards[0].name)}">
                        </div>
                        <div>
                            <span class="text-[10px] md:text-xs font-bold px-2 py-0.5 rounded bg-purple-900/50 text-purple-200 border border-purple-500/30">ไพ่ที่เลือก</span>
                            <div class="font-bold text-amber-400 mt-1.5 text-base md:text-lg">${escapeHtml(cards[0].name)}</div>
                            <div class="text-slate-300 text-xs md:text-sm mt-1 leading-relaxed"><i>${escapeHtml(cards[0].meaning)}</i></div>
                        </div>
                    </div>`;
            }
            return `${cardsSummaryHTML}</div>`;
        }

        const TAROT_CARDS_LABEL = '<b>หน้าไพ่ที่คุณเปิดได้:</b>';
        const TAROT_PREDICTION_LABEL = '<b>คำทำนายจากแม่หมอ:</b><br>';

        function buildTarotReadingIntro(cards) {
            return `${TAROT_CARDS_LABEL}${buildCardsSummaryHTML(cards)}${TAROT_PREDICTION_LABEL}`;
        }

        function appendTarotReadingMessage(cards, prediction) {
            const predictionHtml = renderReadingMarkdown(prediction);
            const content = `${buildTarotReadingIntro(cards)}${predictionHtml}`;
            appendAIMessage('', content, { parseMarkdown: false });
        }

        function appendSavedTarotMessage(content) {
            const labelAt = content.indexOf(TAROT_PREDICTION_LABEL);
            if (!content.startsWith(TAROT_CARDS_LABEL) || labelAt === -1) {
                appendAIMessage(content);
                return;
            }

            const predictionAt = labelAt + TAROT_PREDICTION_LABEL.length;
            const intro = renderReadingMarkdown(content.slice(0, predictionAt));
            const savedPrediction = content.slice(predictionAt);
            // Older history can contain HTML line breaks inside the saved Markdown.
            const prediction = savedPrediction.startsWith('\n\n')
                ? savedPrediction
                : savedPrediction.replace(/<br\s*\/?>/gi, '\n');
            appendAIMessage('', `${intro}${renderReadingMarkdown(prediction)}`, { parseMarkdown: false });
        }

        function appendFollowUpOptions() {
            const followUpButtons = `
                <div class="p-4 bg-purple-900/20 border border-purple-500/30 rounded-xl text-center mt-3">
                    <p class="text-purple-200 mb-4 text-sm md:text-base">ต้องการทำสิ่งใดต่อไปคะ?</p>
                    <div class="flex flex-col md:flex-row justify-center gap-3">
                        <button onclick="window.askFollowUpQuestion(this)" class="px-4 py-2 bg-gradient-to-r from-pink-600 to-rose-600 hover:from-pink-500 hover:to-rose-500 text-white rounded-full font-bold shadow-md transition-all hover:scale-105 text-sm md:text-base flex-1">
                            ถามเพิ่มจากไพ่เดิม
                        </button>
                        <button onclick="window.prepareNewQuestion(this)" class="px-4 py-2 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white rounded-full font-bold shadow-md transition-all hover:scale-105 text-sm md:text-base flex-1">
                            ตั้งคำถามและเปิดไพ่ใหม่
                        </button>
                    </div>
                </div>`;
            appendAIMessage('', followUpButtons, { parseMarkdown: false });
        }

        function appendTarotHistoryMessage(sessions) {
            document.getElementById('tarot-history-panel')?.remove();
            if (!sessions.length) return;

            const rows = sessions.map((session) => {
                tarotHistoryCache.set(session.id, session);
                const updatedAt = new Date(session.updated_at).toLocaleDateString('th-TH', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                });
                return `
                    <div id="tarot-history-session-${session.id}" class="flex items-stretch gap-2">
                        <button onclick="loadTarotSession('${session.id}')"
                            class="flex-1 text-left p-3 rounded-xl border border-purple-500/20 bg-purple-950/25 hover:bg-purple-900/35 transition-colors min-w-0">
                            <div class="font-semibold text-purple-100 truncate">${escapeHtml(session.title)}</div>
                            <div class="text-xs text-slate-400 mt-1">${updatedAt}</div>
                        </button>
                        <button onclick="deleteTarotSession(event, '${session.id}')"
                            class="w-11 rounded-xl border border-red-500/25 bg-red-950/30 text-red-300 hover:bg-red-900/40 hover:text-red-100 transition-colors flex items-center justify-center"
                            title="ลบประวัตินี้">
                            <i data-lucide="trash-2" class="w-4 h-4"></i>
                        </button>
                    </div>`;
            }).join('');

            chatMessages.insertAdjacentHTML('beforeend', `
                <div id="tarot-history-panel" class="flex gap-3 msg-animate w-full">
                    <div class="w-10 h-10 rounded-full bg-gradient-to-br from-purple-600 to-indigo-900 border border-purple-400 flex items-center justify-center shrink-0 shadow-[0_0_15px_rgba(168,85,247,0.3)] mt-1">
                        <i data-lucide="history" class="w-5 h-5 text-white"></i>
                    </div>
                    <div class="flex flex-col gap-2 max-w-[85%] md:max-w-[75%] w-full">
                        <span class="text-xs text-purple-300 ml-1">ประวัติเดิม</span>
                        <div class="bg-[#1a0f2e]/90 p-4 rounded-2xl rounded-tl-sm border border-purple-500/30 text-slate-200 text-sm shadow-lg">
                            <div class="font-semibold text-purple-100 mb-3">เคยเปิดไพ่หมวดนี้แล้ว จะดูต่อจากรายการเก่าก็ได้</div>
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
                .from('tarot_sessions')
                .select('id, category, category_label, subcategory, subcategory_label, spread_type, question_input, title, updated_at')
                .eq('user_id', user.id)
                .eq('category', categoryKey)
                .order('updated_at', { ascending: false })
                .limit(5);

            if (error) {
                showTarotSetupWarning(error);
                console.error('Unable to load tarot history:', error);
                return;
            }

            const previousSessions = (data || []).filter((session) => session.id !== currentTarotSessionId);
            appendTarotHistoryMessage(previousSessions);
        }

        async function loadTarotSession(sessionId) {
            const session = tarotHistoryCache.get(sessionId);
            if (!session) return;

            userData.categoryKey = session.category;
            userData.categoryName = session.category_label;
            userData.subCategoryKey = session.subcategory || '';
            userData.subCategoryName = session.subcategory_label || '';
            userData.spreadType = session.spread_type;
            userData.question = session.question_input;
            currentTarotSessionId = session.id;
            chatState = 'READING_COMPLETE';

            document.getElementById('category-selection').style.display = 'none';
            document.getElementById('tarot-history-panel')?.remove();
            userInput.disabled = true;
            sendBtn.disabled = true;
            userInput.placeholder = 'เลือกถามเพิ่มจากไพ่เดิม หรือเปิดไพ่ใหม่ได้เลย...';

            appendAIMessage(`โหลดประวัติ **${escapeHtml(session.title)}** แล้ว`);

            const { data, error } = await supabaseClient
                .from('tarot_messages')
                .select('role, content, created_at')
                .eq('session_id', sessionId)
                .order('created_at', { ascending: true });

            if (error) {
                showTarotSetupWarning(error);
                console.error('Unable to load tarot messages:', error);
                return;
            }

            (data || []).forEach((message) => {
                if (message.role === 'user') appendUserMessage(escapeHtml(message.content));
                else appendSavedTarotMessage(message.content);
            });

            const { data: readings, error: readingsError } = await supabaseClient
                .from('tarot_readings')
                .select('cards')
                .eq('session_id', sessionId)
                .order('created_at', { ascending: false })
                .limit(1);

            if (readingsError) {
                showTarotSetupWarning(readingsError);
                console.error('Unable to load tarot reading cards:', readingsError);
            } else {
                selectedCardsData = (readings?.[0]?.cards || []).map(card => ({
                    name: card.name,
                    type: card.type || '',
                    meaning: card.meaning || '',
                    imgUrl: card.imgUrl || '',
                }));
            }

            appendFollowUpOptions();
        }

        async function deleteTarotSession(event, sessionId) {
            event?.stopPropagation();

            const session = tarotHistoryCache.get(sessionId);
            const label = session?.title || 'ประวัตินี้';
            const confirmed = window.confirm(`ลบ "${label}" และข้อความทั้งหมดในประวัตินี้ใช่ไหม?`);
            if (!confirmed) return;

            const { error } = await supabaseClient
                .from('tarot_sessions')
                .delete()
                .eq('id', sessionId);

            if (error) {
                showTarotSetupWarning(error);
                appendAIMessage('ลบประวัติไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
                console.error('Unable to delete tarot session:', error);
                return;
            }

            tarotHistoryCache.delete(sessionId);
            document.getElementById(`tarot-history-session-${sessionId}`)?.remove();

            if (currentTarotSessionId === sessionId) {
                currentTarotSessionId = null;
                chatState = 'AWAITING_CATEGORY';
            }

            appendAIMessage(`ลบประวัติ **${escapeHtml(label)}** แล้ว`);
        }

        // ฟังก์ชันช่วยหา Label ของไพ่แต่ละใบตามโหมด
        function getSlotLabels() {
            if (userData.categoryKey !== 'three_situations') return ['ใบที่ 1', 'ใบที่ 2', 'ใบที่ 3'];
            switch (userData.subCategoryKey) {
                case 'life_path': return ['ใบที่ 1 (อดีต)', 'ใบที่ 2 (ปัจจุบัน)', 'ใบที่ 3 (อนาคต)'];
                case 'problem_solving': return ['ใบที่ 1 (สาเหตุ)', 'ใบที่ 2 (วิธีแก้)', 'ใบที่ 3 (ผลลัพธ์)'];
                case 'decision_making': return ['ใบที่ 1 (ทางเลือก A)', 'ใบที่ 2 (ทางเลือก B)', 'ใบที่ 3 (คำแนะนำ)'];
                default: return ['ใบที่ 1', 'ใบที่ 2', 'ใบที่ 3'];
            }
        }

        // 1. เลือกหมวดหมู่
        function selectCategory(key, name, desc) {
            if (chatState !== 'AWAITING_CATEGORY') return;

            userData.categoryKey = key;
            userData.categoryName = name;
            userData.categoryDesc = desc;
            userData.subCategoryKey = '';
            userData.subCategoryName = '';
            userData.question = '';
            currentTarotSessionId = null;
            tarotHistoryCache.clear();

            // แยกประเภทการกางไพ่ (ดวงรายวัน = Wheel 1 ใบ, 3 สถานการณ์ = Wheel 3 ใบ, โหมดอื่นๆ = Fan 1 ใบ)
            userData.spreadType = key === 'three_situations' ? 'wheel3' : key === 'daily' ? 'wheel1' : 'fan1';

            document.getElementById('category-selection').style.display = 'none';

            appendUserMessage(`ฉันต้องการดูหมวด: <b>${name}</b>`);
            loadCategoryHistory(key);
            showTyping(true);

            setTimeout(() => {
                showTyping(false);

                if (key === 'three_situations') {
                    chatState = 'AWAITING_SUB_CATEGORY';
                    appendAIMessage('', `<div class="text-sm leading-snug">สำหรับการอ่านไพ่ 3 สถานการณ์ อยากเน้นแบบไหนเป็นพิเศษคะ?</div>${buildThreeSituationOptions()}`, { parseMarkdown: false });
                } else {
                    chatState = 'AWAITING_QUESTION';
                    userInput.disabled = false;
                    sendBtn.disabled = false;
                    userInput.placeholder = "พิมพ์เรื่องที่เจาะจง หรือคำถามในใจของคุณ (ถ้ามี)...";
                    userInput.focus();

                    let aiReply = `รับทราบค่ะ การทำนายครั้งนี้จะเน้นเจาะลึกไปที่พลังงานของ <b>${name}</b> นะคะ 🔮<br><br>`;
                    aiReply += `ก่อนที่เราจะเปิดไพ่ <b>คุณมีคำถาม หรือเรื่องที่อยากบอกกล่าวให้ไพ่รับรู้ไหมคะ?</b> พิมพ์บอกมาได้เลยค่ะ (หากไม่มี พิมพ์ว่า "ไม่มี" ได้เลยค่ะ)`;

                    appendAIMessage(aiReply);
                }
            }, 1000);
        }

        // 1.5 เลือกประเภทย่อย (สำหรับ 3 สถานการณ์)
        window.selectSubCategory = function(btnElement, subKey, subName) {
            if (chatState !== 'AWAITING_SUB_CATEGORY') return;

            // ล็อกปุ่มเฉพาะในกล่องข้อความที่ถูกกด (ป้องกันการไปล็อกแชทรอบก่อนหน้า)
            const subCatDiv = btnElement.parentElement;
            if(subCatDiv) {
                const btns = subCatDiv.querySelectorAll('button');
                btns.forEach(b => {
                    b.disabled = true;
                    b.classList.add('opacity-50', 'cursor-not-allowed');
                    b.classList.remove('hover:bg-purple-800/40');
                });
            }

            userData.subCategoryKey = subKey;
            userData.subCategoryName = subName;

            appendUserMessage(`เลือกรูปแบบ: <b>${subName}</b>`);
            showTyping(true);

            setTimeout(() => {
                showTyping(false);
                chatState = 'AWAITING_QUESTION';

                userInput.disabled = false;
                sendBtn.disabled = false;
                userInput.placeholder = "พิมพ์เรื่องที่เจาะจง หรือคำถามในใจของคุณ (ถ้ามี)...";
                userInput.focus();

                let aiReply = `รับทราบค่ะ เราจะเปิดไพ่ 3 ใบเพื่อ <b>${subName}</b> โดยเฉพาะนะคะ 🔮<br><br>`;
                aiReply += `ก่อนที่เราจะเริ่ม <b>คุณมีคำถามเจาะจง หรือเรื่องที่อยากบอกกล่าวให้ไพ่รับรู้ไหมคะ?</b> พิมพ์บอกมาได้เลยค่ะ (หากไม่มี พิมพ์ว่า "ไม่มี" ได้เลยค่ะ)`;
                appendAIMessage(aiReply);
            }, 1000);
        }

        // 2. พิมพ์คำถาม แล้วแสดงวงล้อ/พัดไพ่
        async function sendMessage() {
            const text = userInput.value.trim();
            if (!text) return;

            appendUserMessage(text);
            userInput.value = '';

            // ถ้ารอรับคำถาม ให้เข้ากระบวนการเปิดไพ่
            if (chatState === 'AWAITING_QUESTION') {
                userData.question = text;
                promptCardSelection();
            }
            // ถ้าอยู่ในโหมดถามเพิ่มเติมจากไพ่เดิม
            else if (chatState === 'FOLLOW_UP_QUESTION') {
                showTyping(true);
                userInput.disabled = true;
                sendBtn.disabled = true;

                await saveTarotMessage('user', text);

                try {
                    const data = await requestTarotReading(text, selectedCardsData, 'TAROT_FOLLOWUP');
                    const reply = data.prediction || data.result || data.message;
                    showTyping(false);
                    userInput.disabled = false;
                    sendBtn.disabled = false;
                    userInput.focus();
                    appendAIMessage(reply);
                    await saveTarotMessage('assistant', reply);
                    await touchTarotSession();
                } catch (err) {
                    showTyping(false);
                    userInput.disabled = false;
                    sendBtn.disabled = false;
                    userInput.focus();
                    appendAIMessage(getReadingErrorMessage(err, 'ขออภัยค่ะ ระบบอ่านไพ่กำลังมีปัญหา กรุณาลองใหม่อีกครั้ง'));
                    console.error(err);
                }
            }
            // ถ้าอ่านคำทำนายจบแล้ว แต่ผู้ใช้พิมพ์มาเอง (ถึงจะปิด input ไว้แล้วก็ตาม เผื่อหลุดมา)
            else if (chatState === 'READING_COMPLETE') {
                showTyping(true);
                setTimeout(() => {
                    showTyping(false);
                    appendAIMessage("หากต้องการตั้งคำถามใหม่ กรุณากดเลือกปุ่มตัวเลือกที่อยู่ด้านบนนะคะ ✨");
                }, 1000);
            }
        }

        // 3. กางไพ่ (แยกแบบ 3 ใบ 78 ใบ หรือ 1 ใบ 22 ใบ หรือ 1 ใบ 78 ใบ ตามหมวดที่เลือก)
        function promptCardSelection() {
            showTyping(true);
            userInput.disabled = true;

            // เคลียร์ ID เก่าออกไป เพื่อป้องกันการค้นหา Element ซ้ำซ้อนตอนเรียกใช้รอบใหม่
            const cleanupIds = ['deck-container', 'tarot-slots', 'slot-0', 'slot-1', 'slot-2', 'selection-status', 'selection-status-inner', 'card-counter', 'fan-actions', 'wheel-actions', 'predict-btn'];
            cleanupIds.forEach(id => {
                const els = document.querySelectorAll('#' + id);
                els.forEach(el => el.removeAttribute('id'));
            });

            setTimeout(() => {
                showTyping(false);
                chatState = 'AWAITING_CARD_SELECTION';
                selectedCardsData = [];
                isSelectingCard = false;
                previewCardElement = null;

                let customUI = '';

                // ---------- แบบวงล้อ (Wheel Spread - ใช้ 78 ใบ) ----------
                if (userData.spreadType.startsWith('wheel')) {
                    const isThree = userData.spreadType === 'wheel3';
                    availableDeck = shuffleArray(allTarotDeck); // ไพ่เต็ม 78 ใบ

                    let slotsHtml = '';
                    if (isThree) {
                        const labels = getSlotLabels();
                        slotsHtml = `
                            <div class="w-[60px] h-[90px] md:w-[80px] md:h-[120px] border-2 border-dashed border-purple-500/40 rounded-lg flex flex-col items-center justify-center text-purple-400/50 relative bg-[#0f0520]" id="slot-0">
                                <span class="text-[10px] absolute -top-5 text-purple-200 bg-purple-900/80 px-2 py-0.5 rounded-full border border-purple-500/50 shadow-md whitespace-nowrap">${labels[0]}</span>
                                <i data-lucide="plus" class="w-4 h-4 mb-1"></i>
                            </div>
                            <div class="w-[60px] h-[90px] md:w-[80px] md:h-[120px] border-2 border-dashed border-purple-500/40 rounded-lg flex flex-col items-center justify-center text-purple-400/50 relative bg-[#0f0520]" id="slot-1">
                                <span class="text-[10px] absolute -top-5 text-purple-200 bg-purple-900/80 px-2 py-0.5 rounded-full border border-purple-500/50 shadow-md whitespace-nowrap">${labels[1]}</span>
                                <i data-lucide="plus" class="w-4 h-4 mb-1"></i>
                            </div>
                            <div class="w-[60px] h-[90px] md:w-[80px] md:h-[120px] border-2 border-dashed border-purple-500/40 rounded-lg flex flex-col items-center justify-center text-purple-400/50 relative bg-[#0f0520]" id="slot-2">
                                <span class="text-[10px] absolute -top-5 text-purple-200 bg-purple-900/80 px-2 py-0.5 rounded-full border border-purple-500/50 shadow-md whitespace-nowrap">${labels[2]}</span>
                                <i data-lucide="plus" class="w-4 h-4 mb-1"></i>
                            </div>
                        `;
                    } else {
                        slotsHtml = `
                            <div class="w-[80px] h-[120px] md:w-[100px] md:h-[150px] border-2 border-dashed border-purple-500/40 rounded-lg flex flex-col items-center justify-center text-purple-400/50 relative bg-[#0f0520]" id="slot-0">
                                <i data-lucide="plus" class="w-6 h-6 mb-1"></i>
                            </div>
                        `;
                    }

                    customUI = `
                        <div class="tarot-wheel-shell mt-4 mb-2 p-4 bg-black/40 rounded-2xl border border-purple-500/20 shadow-inner overflow-visible">
\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20
                            <div class="flex justify-center gap-3 md:gap-6 mb-8" id="tarot-slots">
                                ${slotsHtml}
                            </div>

                            <hr class="border-purple-500/30 mb-8">
\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20
                            <!-- พื้นที่วงล้อไพ่ 360 องศา -->
                            <div class="tarot-wheel-deck relative w-[320px] h-[320px] md:w-[580px] md:h-[580px] mx-auto flex items-center justify-center my-6 transition-opacity duration-500" id="deck-container">
                                <!-- วงล้อจะถูกสร้างด้วย JS -->
                            </div>
                        </div>
                    `;

                    const topicDisplay = isThree ? userData.subCategoryName : userData.categoryName;
                    appendAIMessage(`ผมได้ตั้งสำรับไพ่แบบ <b>78 ใบ</b> สำหรับ <b>${topicDisplay}</b> เรียบร้อยแล้วค่ะ<br><br>คุณสามารถสับไพ่ ตัดไพ่ และคลิกเลือกไพ่จากวงล้อมา ${isThree ? '3' : '1'} ใบได้เลยค่ะ ✨`, customUI);
                    userInput.placeholder = `กรุณาเลือกไพ่ให้ครบ ${isThree ? '3' : '1'} ใบ...`;

                    // เรนเดอร์วงล้อ
                    setTimeout(() => window.renderWheelSpread(false), 50);
                }
                // ---------- แบบครึ่งวงกลม (Fan Spread - ใช้ Major Arcana 22 ใบ) ----------
                else {
                    // กรองเฉพาะไพ่ Major Arcana (22 ใบ) มาให้เลือก
                    availableDeck = shuffleArray(allTarotDeck.filter(card => card.type === 'major'));

                    customUI = `
                        <div class="mt-4 mb-2 p-4 bg-black/40 rounded-2xl border border-purple-500/20 shadow-inner overflow-visible text-center">
\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20
                            <div class="flex justify-center mb-6" id="tarot-slots">
                                <div class="w-[80px] h-[120px] md:w-[100px] md:h-[150px] border-2 border-dashed border-purple-500/40 rounded-lg flex flex-col items-center justify-center text-purple-400/50 relative bg-[#0f0520]" id="slot-0">
                                    <i data-lucide="plus" class="w-6 h-6 mb-1"></i>
                                </div>
                            </div>

                            <hr class="border-purple-500/30 mb-2">
\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20\x20
                            <!-- พื้นที่วงล้อไพ่ครึ่งวงกลม (Fan Spread) -->
                            <div class="fan-wrapper transition-opacity duration-500" id="deck-container">
                                <!-- ไพ่ 22 ใบถูกวาดผ่าน JS function renderFanSpread() -->
                            </div>

                            <div class="mt-6 flex flex-col items-center">
                                <p class="text-[13px] text-slate-200 mb-3" id="selection-status">คลิกเลือกไพ่ 1 ใบ แล้วคลิกปุ่ม 'ทำนาย'</p>
                                <div id="fan-actions" class="flex justify-center gap-6 text-blue-500 mb-4 text-[15px] underline underline-offset-4 font-medium">
                                    <button onclick="window.shuffleFanAction()" class="hover:text-blue-300 transition-colors disabled:opacity-50 disabled:cursor-not-allowed">สับไพ่</button>
                                    <button onclick="window.cutFanAction()" class="hover:text-blue-300 transition-colors disabled:opacity-50 disabled:cursor-not-allowed">ตัดไพ่</button>
                                </div>
                                <button id="predict-btn" onclick="window.submitPrediction()" disabled class="px-8 py-2 bg-slate-600 text-white rounded font-medium disabled:opacity-50 transition-colors cursor-not-allowed shadow-md">ทำนาย</button>
                            </div>
                        </div>
                    `;

                    appendAIMessage(`ผมได้ตั้งสำรับไพ่ <b>Major Arcana (22 ใบ)</b> สำหรับ <b>${userData.categoryName}</b> เรียบร้อยแล้วค่ะ<br><br>คุณสามารถสับไพ่ ตัดไพ่ และคลิกเลือกไพ่มา 1 ใบได้เลยค่ะ ✨`, customUI);
                    userInput.placeholder = "กรุณาเลือกไพ่ 1 ใบ และกดปุ่มทำนาย...";

                    // เรนเดอร์ไพ่ครึ่งวงกลม
                    setTimeout(() => window.renderFanSpread(false), 50);
                }
            }, 1000);
        }

        // ==========================================
        // ฟังก์ชันสำหรับวงล้อ (Wheel Spread - 78 ใบ)
        // ==========================================
        window.bringDeckCardToFront = function(element) {
            if (!element) return;
            element.dataset.zIndex = element.dataset.zIndex || element.style.zIndex || '10';
            element.style.setProperty('z-index', '2147483647', 'important');
        };

        window.restoreDeckCardLayer = function(element) {
            if (!element) return;
            if (element.classList.contains('is-preview')) return;
            element.style.zIndex = element.dataset.zIndex || '10';
        };

        window.renderWheelSpread = function(animateFromCenter = false) {
            const container = document.getElementById('deck-container');
            if (!container) return;
            previewCardElement = null;

            let html = '';
            let validCards = [];

            // หาไพ่ที่ยังไม่ได้ถูกดึงไป
            for(let i=0; i<availableDeck.length; i++) {
                if(availableDeck[i]) validCards.push(i);
            }

            const total = validCards.length;
            const isThree = userData.spreadType === 'wheel3';

            validCards.forEach((originalIndex, idx) => {
                const angle = (360 / total) * idx;
                const inlineTransform = animateFromCenter ? 'transform: rotate(0deg) translateY(0px) translateX(0px);' : '';

                html += `
                    <div class="deck-card-circle cursor-pointer rounded border border-purple-400/50 card-back shadow-md"\x20
                         style="--target-angle: ${angle}deg; z-index: ${idx}; ${inlineTransform}"\x20
                         data-index="${originalIndex}"\x20
                         data-z-index="${idx}"
                         onmouseenter="window.bringDeckCardToFront(this)"
                         onmouseleave="window.restoreDeckCardLayer(this)"
                         onclick="window.selectFromDeck(this)">
                    </div>
                `;
            });

            // สร้างปุ่มควบคุมตรงกลางวงล้อ
            const centerControls = `
                <div class="tarot-center-controls absolute z-20 text-center flex flex-col items-center justify-center w-[160px] md:w-[200px] pointer-events-auto bg-[#0a0512]/80 backdrop-blur-md p-4 rounded-full border border-purple-500/30 shadow-[0_0_20px_rgba(168,85,247,0.2)] aspect-square">
                    <p class="text-[11px] md:text-[13px] text-slate-200 mb-2 leading-relaxed" id="selection-status-inner">คลิกเลือกไพ่ ${isThree ? '3' : '1'} ใบ <br>แล้วคลิก 'ทำนาย'</p>
                    <div id="wheel-actions" class="flex justify-center gap-3 text-blue-400 mb-3 text-[13px] md:text-[15px] underline underline-offset-4 font-medium">
                        <button onclick="window.shuffleWheelAction()" class="hover:text-blue-300 transition-colors disabled:opacity-50 disabled:cursor-not-allowed">สับไพ่</button>
                        <button onclick="window.cutWheelAction()" class="hover:text-blue-300 transition-colors disabled:opacity-50 disabled:cursor-not-allowed">ตัดไพ่</button>
                    </div>
                    <button id="predict-btn" onclick="window.submitPrediction()" disabled class="px-6 py-1.5 bg-slate-600 text-white rounded font-medium disabled:opacity-50 transition-colors cursor-not-allowed text-xs md:text-sm shadow-md">ทำนาย</button>
                </div>
            `;

            container.innerHTML = centerControls + html;

            if (animateFromCenter) {
                container.offsetHeight;
                const cards = container.querySelectorAll('.deck-card-circle');
                cards.forEach(card => {
                    card.style.transform = '';
                });
            }
        };

        window.shuffleWheelAction = function() {
            const container = document.getElementById('deck-container');
            if(!container) return;
            if (container.dataset.busy === 'true') return;
            container.dataset.busy = 'true';
            const cards = container.querySelectorAll('.deck-card-circle');

            const actionBtns = document.querySelectorAll('#wheel-actions button');
            actionBtns.forEach(b => b.disabled = true);

            cards.forEach(card => card.style.transform = 'rotate(0deg) translateY(0px) translateX(0px)');

            setTimeout(() => {
                cards.forEach((card, i) => {
                    const dir = i % 2 === 0 ? -1 : 1;
                    card.style.transform = `rotate(${dir * 10}deg) translateX(${dir * 50}px) translateY(-10px)`;
                });
            }, 350);

            setTimeout(() => {
                cards.forEach(card => card.style.transform = 'rotate(0deg) translateY(0px) translateX(0px)');
            }, 700);

            setTimeout(() => {
                availableDeck = shuffleArray(availableDeck);
                window.renderWheelSpread(true);
                actionBtns.forEach(b => b.disabled = false);
                container.dataset.busy = 'false';
            }, 1050);
        };

        window.cutWheelAction = function() {
            const container = document.getElementById('deck-container');
            if(!container) return;
            if (container.dataset.busy === 'true') return;
            container.dataset.busy = 'true';
            const cards = container.querySelectorAll('.deck-card-circle');

            const actionBtns = document.querySelectorAll('#wheel-actions button');
            actionBtns.forEach(b => b.disabled = true);

            const cutPoint = Math.floor(Math.random() * (availableDeck.length - 10)) + 5;

            cards.forEach(card => card.style.transform = 'rotate(0deg) translateY(0px) translateX(0px)');

            setTimeout(() => {
                cards.forEach((card, i) => {
                    if (i < cutPoint) card.style.transform = 'translateX(50px) translateY(-30px) rotate(5deg)';
                    else card.style.transform = 'translateX(-30px) translateY(10px) rotate(-5deg)';
                });
            }, 350);

            setTimeout(() => {
                cards.forEach(card => card.style.transform = 'rotate(0deg) translateY(0px) translateX(0px)');
            }, 700);

            setTimeout(() => {
                const topHalf = availableDeck.slice(0, cutPoint);
                const bottomHalf = availableDeck.slice(cutPoint);
                availableDeck = bottomHalf.concat(topHalf);
                window.renderWheelSpread(true);
                actionBtns.forEach(b => b.disabled = false);
                container.dataset.busy = 'false';
            }, 1050);
        };

        // ==========================================
        // ฟังก์ชันสำหรับพัด (Fan Spread - 22 ใบ)
        // ==========================================
        window.renderFanSpread = function(animateFromCenter = false) {
            const container = document.getElementById('deck-container');
            if (!container) return;
            previewCardElement = null;

            let html = '';
            let validCards = [];

            for(let i=0; i<availableDeck.length; i++) {
                if(availableDeck[i]) validCards.push(i);
            }

            const total = validCards.length;
            const maxAngle = window.innerWidth < 768 ? 38 : 55;

            validCards.forEach((originalIndex, idx) => {
                const angle = -maxAngle + ((maxAngle * 2) / (total - 1 || 1)) * idx;
                const inlineTransform = animateFromCenter ? 'transform: rotate(0deg) translateY(0px) translateX(0px);' : '';

                html += `
                    <div class="deck-card-fan cursor-pointer rounded border border-purple-400/50 card-back shadow-md"\x20
                         style="--target-angle: ${angle}deg; z-index: ${idx}; ${inlineTransform}"\x20
                         data-index="${originalIndex}"\x20
                         data-z-index="${idx}"
                         onmouseenter="window.bringDeckCardToFront(this)"
                         onmouseleave="window.restoreDeckCardLayer(this)"
                         onclick="window.selectFromDeck(this)">
                    </div>
                `;
            });
            container.innerHTML = html;

            if (animateFromCenter) {
                container.offsetHeight;
                const cards = container.querySelectorAll('.deck-card-fan');
                cards.forEach(card => {
                    card.style.transform = '';
                });
            }
        };

        window.shuffleFanAction = function() {
            const container = document.getElementById('deck-container');
            if(!container) return;
            if (container.dataset.busy === 'true') return;
            container.dataset.busy = 'true';
            const cards = container.querySelectorAll('.deck-card-fan');

            const actionBtns = document.querySelectorAll('#fan-actions button');
            actionBtns.forEach(b => b.disabled = true);

            cards.forEach(card => card.style.transform = 'rotate(0deg) translateY(0px) translateX(0px)');

            setTimeout(() => {
                cards.forEach((card, i) => {
                    const dir = i % 2 === 0 ? -1 : 1;
                    card.style.transform = `rotate(${dir * 10}deg) translateX(${dir * 50}px) translateY(-10px)`;
                });
            }, 350);

            setTimeout(() => {
                cards.forEach(card => card.style.transform = 'rotate(0deg) translateY(0px) translateX(0px)');
            }, 700);

            setTimeout(() => {
                availableDeck = shuffleArray(availableDeck);
                window.renderFanSpread(true);
                actionBtns.forEach(b => b.disabled = false);
                container.dataset.busy = 'false';
            }, 1050);
        };

        window.cutFanAction = function() {
            const container = document.getElementById('deck-container');
            if(!container) return;
            if (container.dataset.busy === 'true') return;
            container.dataset.busy = 'true';
            const cards = container.querySelectorAll('.deck-card-fan');

            const actionBtns = document.querySelectorAll('#fan-actions button');
            actionBtns.forEach(b => b.disabled = true);

            const cutPoint = Math.floor(Math.random() * (availableDeck.length - 4)) + 2;

            cards.forEach(card => card.style.transform = 'rotate(0deg) translateY(0px) translateX(0px)');

            setTimeout(() => {
                cards.forEach((card, i) => {
                    if (i < cutPoint) card.style.transform = 'translateX(50px) translateY(-30px) rotate(5deg)';
                    else card.style.transform = 'translateX(-30px) translateY(10px) rotate(-5deg)';
                });
            }, 350);

            setTimeout(() => {
                cards.forEach(card => card.style.transform = 'rotate(0deg) translateY(0px) translateX(0px)');
            }, 700);

            setTimeout(() => {
                const topHalf = availableDeck.slice(0, cutPoint);
                const bottomHalf = availableDeck.slice(cutPoint);
                availableDeck = bottomHalf.concat(topHalf);
                window.renderFanSpread(true);
                actionBtns.forEach(b => b.disabled = false);
                container.dataset.busy = 'false';
            }, 1050);
        };

        // ==========================================
        // การคลิกปุ่ม "ทำนาย"
        // ==========================================
        window.submitPrediction = function() {
            const reqCards = userData.spreadType === 'wheel3' ? 3 : 1;
            if (selectedCardsData.length !== reqCards) return;

            chatState = 'PROCESSING';
            const msgBox = document.getElementById('predict-btn').closest('.bg-\\[\\#1a0f2e\\]\\/90');

            const deckContainer = msgBox.querySelector('#deck-container');
            if(deckContainer) {
                deckContainer.style.opacity = '0.3';
                deckContainer.style.pointerEvents = 'none';
            }

            const predictBtn = msgBox.querySelector('#predict-btn');
            if (predictBtn) {
                predictBtn.disabled = true;
                predictBtn.className = "px-6 py-1.5 md:px-8 md:py-2 bg-slate-600 text-white rounded font-medium disabled:opacity-50 transition-colors cursor-not-allowed text-xs md:text-sm shadow-md";
            }

            setTimeout(() => {
                generatePrediction(selectedCardsData);
            }, 1000);
        };

        // ==========================================
        // การเลือกไพ่จากวงล้อหรือพัด
        // ==========================================
        window.selectFromDeck = function(element) {
            if(chatState !== 'AWAITING_CARD_SELECTION') return;
            if (isSelectingCard || element?.dataset.selected === 'true') return;

            const isWheel = userData.spreadType.startsWith('wheel');
            const reqCards = userData.spreadType === 'wheel3' ? 3 : 1;

            if(selectedCardsData.length >= reqCards) return;

            const deckContainer = element.closest('#deck-container');
            if (deckContainer?.dataset.busy === 'true') return;

            const cardIndex = parseInt(element.getAttribute('data-index'));
            const selectedCard = availableDeck[cardIndex];
            if (!selectedCard) return;

            const isTouchSelection = window.matchMedia('(hover: none), (pointer: coarse)').matches;
            if (isTouchSelection && previewCardElement !== element) {
                if (previewCardElement) {
                    previewCardElement.classList.remove('is-preview');
                    window.restoreDeckCardLayer(previewCardElement);
                }
                previewCardElement = element;
                element.classList.add('is-preview');
                window.bringDeckCardToFront(element);

                const msgBox = element.closest('.bg-\\[\\#1a0f2e\\]\\/90');
                const statusId = isWheel ? '#selection-status-inner' : '#selection-status';
                const statusEl = msgBox?.querySelector(statusId);
                if (statusEl) statusEl.innerHTML = `แตะไพ่ใบเดิมอีกครั้ง<br>เพื่อเลือกใบนี้`;
                return;
            }

            isSelectingCard = true;
            element.dataset.selected = 'true';
            if (previewCardElement === element) previewCardElement = null;

            // ทำให้ไพ่ในกองหายไป
            element.classList.remove('is-preview');
            element.classList.add('is-picked');
            availableDeck[cardIndex] = null;

            selectedCardsData.push(selectedCard);
            const slotIndex = selectedCardsData.length - 1;

            const msgBox = element.closest('.bg-\\[\\#1a0f2e\\]\\/90');
            const targetSlot = msgBox.querySelector(`#slot-${slotIndex}`);

            // อัปเดต UI ของ Slot โดยใช้ labels ที่ตรงกับโหมด
            const labels = getSlotLabels();
            let badgeText = 'ไพ่ที่เลือก';
            if (reqCards === 3) {
                badgeText = labels[slotIndex];
            }

            targetSlot.outerHTML = `
                <div class="tarot-card-container w-[60px] h-[90px] md:w-[80px] md:h-[120px] relative mx-auto">
                    <span class="text-[10px] absolute -top-5 left-1/2 -translate-x-1/2 whitespace-nowrap px-2 py-0.5 rounded-full text-purple-200 bg-purple-900/80 border border-purple-500/50 shadow-md z-10">${badgeText}</span>
                    <div class="tarot-card w-full h-full flipped">
                        <div class="card-face card-back"></div>
                        <div class="card-face card-front relative">
                            <img src="${selectedCard.imgUrl}" alt="${selectedCard.name}">
                        </div>
                    </div>
                </div>
            `;

            // อัปเดตข้อความและปุ่มคำสั่ง
            const actionsId = isWheel ? '#wheel-actions' : '#fan-actions';
            const statusId = isWheel ? '#selection-status-inner' : '#selection-status';

            if (selectedCardsData.length === reqCards) {
                const actions = msgBox.querySelector(actionsId);
                if(actions) actions.style.display = 'none';

                const statusEl = msgBox.querySelector(statusId);
                if(statusEl) statusEl.innerHTML = `<span class="text-green-400 font-bold tracking-wide text-[12px] md:text-[14px]">เลือกครบแล้ว<br>คลิก 'ทำนาย'</span>`;

                const predictBtn = msgBox.querySelector('#predict-btn');
                if (predictBtn) {
                    predictBtn.disabled = false;
                    predictBtn.className = "px-6 py-1.5 md:px-8 md:py-2 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white rounded font-bold shadow-md transition-colors cursor-pointer text-xs md:text-sm";
                }
            } else {
                if (reqCards === 3) {
                    const statusEl = msgBox.querySelector(statusId);
                    if (statusEl) statusEl.innerHTML = `คลิกเลือกไพ่ใบที่ ${selectedCardsData.length + 1}<br>จาก 3 ใบ`;
                }
            }

            lucide.createIcons();
            setTimeout(scrollToBottom, 50);
            isSelectingCard = false;
        };

        // 5. ส่งให้ AI ทำนาย
        async function generatePrediction(cards) {
            showTyping(true);

            // ล็อกปุ่มและช่องแชทเอาไว้ก่อนระหว่างรอรับคำถามใหม่
            userInput.disabled = true;
            userInput.placeholder = "รอรับคำทำนายจากแม่หมอ...";

            try {
                if (!currentTarotSessionId) {
                    try {
                        await createTarotSession(userData.question || 'ไม่มี');
                    } catch (err) {
                        console.error('Unable to create tarot session:', err);
                    }
                }

                await saveTarotMessage('user', userData.question || 'ไม่มี');
                const data = await requestTarotReading(userData.question || 'ไม่มี', cards, 'TAROT_READING');
                const reply = data.prediction || data.result || data.message;

                showTyping(false);
                appendTarotReadingMessage(cards, reply);
                await saveTarotMessage('assistant', `${buildTarotReadingIntro(cards)}\n\n${reply}`);
                await saveTarotReading(cards, reply);
                await updateTarotSessionTitle(cards);

                chatState = 'READING_COMPLETE';
                userInput.disabled = true;
                sendBtn.disabled = true;
                userInput.placeholder = "โปรดเลือกรูปแบบคำถามด้านบน...";
                appendFollowUpOptions();
            } catch (err) {
                showTyping(false);
                chatState = 'AWAITING_QUESTION';
                userInput.disabled = false;
                sendBtn.disabled = false;
                userInput.placeholder = "ลองถามใหม่อีกครั้งได้เลยค่ะ...";
                userInput.focus();
                appendAIMessage(getReadingErrorMessage(err, "ขออภัยค่ะ ระบบอ่านไพ่กำลังมีปัญหา กรุณาลองใหม่อีกครั้ง"));
                console.error(err);
            }
        }

        // ==========================================
        // ฟังก์ชันเมื่อกดปุ่ม "ถามเพิ่มจากไพ่เดิม"
        // ==========================================
        window.askFollowUpQuestion = function(btnElement) {
            if(chatState !== 'READING_COMPLETE') return;

            // ปรับ UI ของกลุ่มปุ่มให้รู้ว่ากดไปแล้ว
            const container = btnElement.closest('.flex');
            const btns = container.querySelectorAll('button');
            btns.forEach(b => {
                b.disabled = true;
                b.classList.add('opacity-50', 'cursor-not-allowed');
                b.classList.remove('hover:scale-105');
            });
            btnElement.innerText = "เลือกถามเพิ่มแล้ว";

            appendUserMessage("ขอถามเพิ่มเติมจากไพ่ชุดนี้ค่ะ/ครับ");

            showTyping(true);
            setTimeout(() => {
                showTyping(false);

                chatState = 'FOLLOW_UP_QUESTION';

                const userInputEl = document.getElementById('user-input');
                const sendBtnEl = document.getElementById('send-btn');

                userInputEl.disabled = false;
                sendBtnEl.disabled = false;
                userInputEl.placeholder = "พิมพ์คำถามเพิ่มเติมเกี่ยวกับไพ่ชุดนี้ได้เลยค่ะ...";
                userInputEl.focus();

                appendAIMessage("ได้เลยค่ะ มีเรื่องไหนจากหน้าไพ่ชุดนี้ที่คุณอยากให้แม่หมอช่วยขยายความ หรือมีคำถามอะไรเพิ่มเติม พิมพ์มาได้เลยนะคะ 🔮");
            }, 1000);
        };

        // ==========================================
        // ฟังก์ชันเมื่อกดปุ่ม "ตั้งคำถามและเปิดไพ่ใหม่"
        // ==========================================
        window.prepareNewQuestion = function(btnElement) {
            // ป้องกันการกดซ้ำซ้อน
            if(chatState !== 'READING_COMPLETE') return;

            // ปรับ UI ของกลุ่มปุ่มให้รู้ว่ากดไปแล้ว
            const container = btnElement.closest('.flex');
            const btns = container.querySelectorAll('button');
            btns.forEach(b => {
                b.disabled = true;
                b.classList.add('opacity-50', 'cursor-not-allowed');
                b.classList.remove('hover:scale-105');
            });
            btnElement.innerText = "เลือกเปิดไพ่ใหม่แล้ว";

            appendUserMessage("ต้องการตั้งคำถามและเปิดไพ่ใหม่ค่ะ/ครับ");
            currentTarotSessionId = null;

            showTyping(true);
            setTimeout(() => {
                showTyping(false);

                // ตรวจสอบว่าถ้าอยู่ในหมวด 3 สถานการณ์ ให้ถามรูปแบบย่อยอีกครั้ง
                if (userData.categoryKey === 'three_situations') {
                    chatState = 'AWAITING_SUB_CATEGORY';
                    appendAIMessage('', `<div class="text-sm leading-snug">สำหรับการอ่านไพ่ 3 สถานการณ์ในรอบนี้ อยากเน้นแบบไหนเป็นพิเศษคะ?</div>${buildThreeSituationOptions()}`, { parseMarkdown: false });
                } else {
                    // เปลี่ยน State ให้กลับไปรอคำถามใหม่ (สำหรับโหมดอื่นๆ)
                    chatState = 'AWAITING_QUESTION';

                    // เปิดให้ช่องแชทกลับมาพิมพ์ได้อีกครั้ง
                    const userInputEl = document.getElementById('user-input');
                    const sendBtnEl = document.getElementById('send-btn');

                    userInputEl.disabled = false;
                    sendBtnEl.disabled = false;
                    userInputEl.placeholder = "พิมพ์คำถามใหม่ของคุณได้เลยค่ะ...";
                    userInputEl.focus();

                    appendAIMessage("ยินดีค่ะ พิมพ์คำถามใหม่ที่คุณอยากให้แม่หมอและไพ่ช่วยชี้แนะมาได้เลยนะคะ 🔮");
                }
            }, 1000);
        };

        // ==========================================
        // Profile Popup
        // ==========================================
        async function loadProfileForPopup() {
            const checkClient = setInterval(async () => {
                if (typeof supabaseClient !== 'undefined' && supabaseClient) {
                    clearInterval(checkClient);
                    try {
                        const { data: { session } } = await supabaseClient.auth.getSession();
                        if (session && session.user) {
                            currentUser = session.user;
                            const userEmail = session.user.email;
                            if (userEmail) {
                                document.getElementById('popup-email').textContent = userEmail;
                                const domain = userEmail.split('@')[1];
                                if (domain) document.getElementById('popup-managed').textContent = 'Managed by ' + domain;
                            }
                            const { data: profile } = await supabaseClient.from('profiles').select('full_name,nickname').eq('id', session.user.id).single();
                            currentProfile = profile || currentProfile;
                            const displayName = profile?.full_name || profile?.nickname || userEmail?.split('@')[0] || 'USER';
                            document.getElementById('popup-greeting').textContent = 'Hi, ' + displayName.toUpperCase() + '!';
                            const firstLetter = displayName.charAt(0).toUpperCase();
                            document.getElementById('popup-avatar-letter').textContent = firstLetter;
                            document.getElementById('avatar-btn').innerHTML = `<span class="text-[rgb(var(--c-accent))] font-bold text-lg">${firstLetter}</span>`;
                        }
                    } catch (err) { console.error(err); }
                }
            }, 100);
        }
        loadProfileForPopup();

        document.addEventListener('DOMContentLoaded', () => {
            const avatarBtn = document.getElementById('avatar-btn');
            const accountPopup = document.getElementById('account-popup');
            const closePopup = document.getElementById('close-popup');

            if (avatarBtn && accountPopup) {
                avatarBtn.addEventListener('click', () => {
                    accountPopup.style.display = accountPopup.style.display === 'none' ? 'block' : 'none';
                });
                closePopup?.addEventListener('click', () => { accountPopup.style.display = 'none'; });
                document.addEventListener('click', (e) => {
                    if (!avatarBtn.contains(e.target) && !accountPopup.contains(e.target)) {
                        accountPopup.style.display = 'none';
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
document.querySelector('[data-reading-category="three_situations"]').addEventListener("click", () => {
    selectCategory('three_situations', 'การอ่านไพ่ 3 สถานการณ์', 'ดูเส้นทางชีวิต การแก้ไขปัญหา การตัดสินใจ');
});
document.querySelector('[data-reading-category="daily"]').addEventListener("click", () => {
    selectCategory('daily', 'ดวงรายวัน', 'ทำนายเรื่องสำคัญ ดูดวงวันนี้');
});
document.querySelector('[data-reading-category="love"]').addEventListener("click", () => {
    selectCategory('love', 'ดวงความรัก', 'ความรัก คู่ครอง ปัญหา ทางออก');
});
document.querySelector('[data-reading-category="work"]').addEventListener("click", () => {
    selectCategory('work', 'ดวงการงาน อาชีพ', 'ปัญหา อุปสรรค โอกาส ทางแก้');
});
document.querySelector('[data-reading-category="finance"]').addEventListener("click", () => {
    selectCategory('finance', 'ดวงการเงิน', 'รายได้ หหนี้สิน สภาพคล่อง ปัญหา');
});
document.querySelector('[data-reading-category="study"]').addEventListener("click", () => {
    selectCategory('study', 'ดวงการเรียน', 'การเรียน การสอบ การปรับปรุง');
});
document.querySelector('[data-reading-category="health"]').addEventListener("click", () => {
    selectCategory('health', 'ดวงสุขภาพ โรคภัย', 'เจ็บป่วย อุบัติเหตุ ดูแล ป้องกัน');
});
document.getElementById("user-input").addEventListener("keydown", (event) => {
    if(event.key === 'Enter') { sendMessage(); }
});
document.getElementById("send-btn").addEventListener("click", () => {
    sendMessage();
});
