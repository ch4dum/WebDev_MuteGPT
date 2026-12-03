        lucide.createIcons();

        // ---------------------------------------------------------
        // ตั้งค่าวันที่และเวลาปัจจุบันลงในฟอร์ม (Auto-fill)
        // ---------------------------------------------------------
        const now = new Date();
        const localDate = now.toLocaleDateString('en-CA'); // รูปแบบ YYYY-MM-DD
        const localTime = now.toTimeString().slice(0, 5); // รูปแบบ HH:MM

        document.getElementById('current-date').value = localDate;
        document.getElementById('current-time').value = localTime;

        function toggleBirthTimeField() {
            const checkbox = document.getElementById('use-birth-time');
            const birthTimeInput = document.getElementById('birth-time');
            const enabled = Boolean(checkbox?.checked);
            if (!birthTimeInput) return;
            birthTimeInput.disabled = !enabled;
            birthTimeInput.required = enabled;
            if (!enabled) birthTimeInput.value = '';
        }

        toggleBirthTimeField();


        // ---------------------------------------------------------
        // ดึงข้อมูลจังหวัด/อำเภอ ทั่วประเทศไทย (API)
        // ---------------------------------------------------------
        let provincesData = [];
        let districtsData = [];

        async function loadThaiLocationData() {
            try {
                // โหลดข้อมูลจังหวัดและอำเภอผ่าน GitHub Raw JSON ที่น่าเชื่อถือ
                const [provRes, distRes] = await Promise.all([
                    fetch('https://raw.githubusercontent.com/kongvut/thai-province-data/master/api/latest/province.json'),
                    fetch('https://raw.githubusercontent.com/kongvut/thai-province-data/master/api/latest/district.json')
                ]);
                provincesData = await provRes.json();
                districtsData = await distRes.json();

                populateProvinces('birth');
                populateProvinces('current');
            } catch (error) {
                console.error("Failed to load Thai location data:", error);
            }
        }

        function populateProvinces(target) {
            const provSelect = document.getElementById(`${target}-province`);
            // เรียงจังหวัดตามอักษร ก-ฮ
            const sortedProv = [...provincesData].sort((a, b) => a.name_th.localeCompare(b.name_th, 'th'));
            sortedProv.forEach(p => {
                const opt = document.createElement('option');
                opt.value = p.id;
                opt.textContent = p.name_th;
                provSelect.appendChild(opt);
            });
        }

        function loadDistricts(target) {
            const provSelect = document.getElementById(`${target}-province`);
            const distSelect = document.getElementById(`${target}-district`);
            const provId = parseInt(provSelect.value);

            // รีเซ็ต Dropdown อำเภอ
            distSelect.innerHTML = '<option value="">เลือกอำเภอ...</option>';

            if (!provId) {
                distSelect.disabled = true;
                updateLocationText(target);
                return;
            }

            distSelect.disabled = false;

            // กรองเขต/อำเภอ ให้ตรงกับจังหวัดที่เลือก และเรียงอักษร
            const filteredDistricts = districtsData.filter(d => d.province_id === provId).sort((a, b) => a.name_th.localeCompare(b.name_th, 'th'));
            filteredDistricts.forEach(d => {
                const opt = document.createElement('option');
                opt.value = d.id;
                opt.textContent = d.name_th;
                distSelect.appendChild(opt);
            });

            // ยกเลิกการอัปเดตช่องข้อความอัตโนมัติเมื่อเลือก Dropdown ตามที่ร้องขอ
            // updateLocationText(target);
        }

        function updateLocationText(target) {
            // ปล่อยว่างไว้: ไม่เอาข้อมูล จังหวัด/อำเภอ ไปแปะในรายละเอียดสถานที่เพิ่มเติมแล้ว
        }

        function normalizeThaiPlaceName(value) {
            return String(value || '')
                .replace(/^(จังหวัด|จ\.|อำเภอ|อ\.|เขต|แขวง|ตำบล|ต\.|เทศบาลเมือง|เทศบาลนคร|เทศบาลตำบล)\s*/g, '')
                .replace(/\s+/g, '')
                .replace(/[().,，、-]/g, '')
                .trim()
                .toLowerCase();
        }

        function findThaiPlaceByName(items, candidates) {
            const normalizedCandidates = candidates
                .map(normalizeThaiPlaceName)
                .filter(Boolean);

            if (normalizedCandidates.length === 0) return null;

            return items.find(item => {
                const itemName = normalizeThaiPlaceName(item.name_th);
                return normalizedCandidates.some(candidate => (
                    itemName === candidate ||
                    itemName.includes(candidate) ||
                    candidate.includes(itemName)
                ));
            }) || null;
        }

        function syncLocationDropdownsFromAddress(target, address = {}) {
            const provinceSelect = document.getElementById(`${target}-province`);
            const districtSelect = document.getElementById(`${target}-district`);
            if (!provinceSelect || !districtSelect || provincesData.length === 0) return;

            const provinceCandidates = [
                address.province,
                address.state,
                address.region,
                address.city,
            ].filter(Boolean);

            const province = findThaiPlaceByName(provincesData, provinceCandidates);
            if (province) {
                provinceSelect.value = province.id;
                loadDistricts(target);
            }

            const provId = parseInt(provinceSelect.value);
            if (!provId || districtsData.length === 0) return;

            const districtCandidates = [
                address.city_district,
                address.district,
                address.county,
                address.city,
                address.town,
                address.municipality,
                address.suburb,
                address.village,
            ].filter(Boolean);

            const filteredDistricts = districtsData.filter(d => d.province_id === provId);
            const district = findThaiPlaceByName(filteredDistricts, districtCandidates);
            if (district) {
                districtSelect.value = district.id;
            }
        }

        async function reverseGeocodeAndSyncLocation(target, lat, lon) {
            try {
                const response = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&accept-language=th&addressdetails=1`);
                if (!response.ok) return null;

                const data = await response.json();
                syncLocationDropdownsFromAddress(target, data.address || {});

                const locationInput = document.getElementById(`${target}-location`);
                if (locationInput && data.display_name) {
                    locationInput.value = data.display_name;
                }

                const mapSearchInput = document.getElementById('map-search-input');
                if (mapSearchInput && data.display_name) {
                    mapSearchInput.value = data.display_name;
                }

                return data;
            } catch (error) {
                console.error("Reverse geocoding error:", error);
                return null;
            }
        }

        // โหลดข้อมูลอัตโนมัติเมื่อหน้าเว็บเปิดขึ้นมา
        document.addEventListener('DOMContentLoaded', loadThaiLocationData);


        // ---------------------------------------------------------
        // ระบบแผนที่ (Leaflet.js)
        // ---------------------------------------------------------
        let map;
        let marker;
        let activeTarget = ''; // 'birth' หรือ 'current'

        function initMap() {
            if (!map) {
                // สร้างแผนที่ครั้งแรก กำหนดจุดเริ่มต้นที่ กทม.
                map = L.map('map-container').setView([13.7563, 100.5018], 6);

                // ใช้ Tile Layer ของ OpenStreetMap (ฟรี ไม่ต้องใช้ API Key)
                L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
                    attribution: '&copy; OpenStreetMap contributors'
                }).addTo(map);

                // สร้างหมุดแบบ "ลากได้" (Draggable)
                marker = L.marker([13.7563, 100.5018], { draggable: true }).addTo(map);

                // เมื่อลากหมุด ให้คำนวณและอัปเดตค่าพิกัด
                marker.on('dragend', function(e) {
                    const position = marker.getLatLng();
                    document.getElementById('temp-lat').innerText = position.lat.toFixed(6);
                    document.getElementById('temp-lon').innerText = position.lng.toFixed(6);
                    document.getElementById('map-search-input').value = '';
                    map.setView(position, map.getZoom()); // ขยับมุมมองแผนที่ตามไปด้วย
                });

                // เมื่อคลิกบนแผนที่ ให้ย้าย Marker และอัปเดตค่าพิกัด
                map.on('click', function(e) {
                    const lat = e.latlng.lat.toFixed(6);
                    const lon = e.latlng.lng.toFixed(6);
                    marker.setLatLng(e.latlng);
                    document.getElementById('temp-lat').innerText = lat;
                    document.getElementById('temp-lon').innerText = lon;
                    document.getElementById('map-search-input').value = '';
                });
            }
        }

        function openMapPicker(target) {
            activeTarget = target;
            document.getElementById('map-modal').classList.remove('hidden');

            // นำข้อความสถานที่จาก Input ไปใส่ในช่องค้นหาของแผนที่อัตโนมัติ
            const locText = document.getElementById(`${target}-location`).value.trim();
            document.getElementById('map-search-input').value = locText;

            // ดึงค่าพิกัดเดิมที่มีอยู่ใน Input มาแสดง
            const currentLat = parseFloat(document.getElementById(`${target}-lat`).value) || 13.7563;
            const currentLon = parseFloat(document.getElementById(`${target}-lon`).value) || 100.5018;

            document.getElementById('temp-lat').innerText = currentLat.toFixed(6);
            document.getElementById('temp-lon').innerText = currentLon.toFixed(6);

            initMap(); // เรียกตอนเปิด Modal

            // ต้องรอให้ Modal เปิดเสร็จก่อนถึงจะคำนวณขนาดแผนที่ใหม่ได้ ไม่งั้นแผนที่จะเพี้ยน
            setTimeout(() => {
                map.invalidateSize();

                // หากมีข้อความสถานที่ ให้ทำการค้นหาและกระโดดไปปักหมุดอัตโนมัติ
                if (locText) {
                    searchLocation(true); // true = เป็นการค้นหาอัตโนมัติ จะไม่แจ้งเตือน Error
                } else {
                    const newLatLng = new L.LatLng(currentLat, currentLon);
                    map.setView(newLatLng, 6);
                    marker.setLatLng(newLatLng);
                }
            }, 100);
        }

        function closeMapPicker() {
            document.getElementById('map-modal').classList.add('hidden');
        }

        async function confirmMapSelection() {
            const finalLat = document.getElementById('temp-lat').innerText;
            const finalLon = document.getElementById('temp-lon').innerText;
            const mapSearchText = document.getElementById('map-search-input').value.trim();
            const target = activeTarget;

            document.getElementById(`${target}-lat`).value = finalLat;
            document.getElementById(`${target}-lon`).value = finalLon;

            const reverseData = await reverseGeocodeAndSyncLocation(target, finalLat, finalLon);

            // ถ้า reverse geocode หา address ไม่ได้ ค่อย fallback ไปใช้ข้อความที่ผู้ใช้ค้นหาไว้
            if (!reverseData?.display_name && mapSearchText) {
                document.getElementById(`${target}-location`).value = mapSearchText;
            }

            closeMapPicker();
        }

        // ฟังก์ชันค้นหาสถานที่บนแผนที่ด้วย OpenStreetMap (Nominatim API)
        // isAuto คือเช็คว่าผู้ใช้กดปุ่มหาเอง หรือระบบค้นหาให้อัตโนมัติ (จะเว้นการใช้ Alert)
        async function searchLocation(isAuto = false) {
            let query = document.getElementById('map-search-input').value.trim();
            if (!query) return;

            // กรองคำย่อออกเล็กน้อยเพื่อช่วยให้ API หาแม่นยำขึ้น
            query = query.replace(/จ\./g, '');

            const btn = document.getElementById('map-search-btn');
            const resultsList = document.getElementById('search-results-list');
            const originalText = btn.innerHTML;

            btn.innerHTML = `<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i> <span class="hidden sm:inline">กำลังหา...</span>`;
            if (!isAuto) {
                lucide.createIcons();
                // ล้างผลลัพธ์เก่าก่อนค้นหาใหม่
                resultsList.innerHTML = '';
                resultsList.classList.add('hidden');
            }

            try {
                // เรียกใช้ API ฟรีของ OpenStreetMap (เพิ่ม limit=5 เพื่อดึงมาเป็นตัวเลือก และ accept-language=th เพื่อเอาผลลัพธ์ภาษาไทย)
                const response = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=5&accept-language=th`);
                const data = await response.json();

                if (data && data.length > 0) {
                    if (isAuto) {
                        // ถ้าระบบค้นหาให้อัตโนมัติตอนกด "ระบุบนแผนที่" ให้เลือกอันแรกและซูมเข้าไปเลย
                        applyMapLocation(data[0].lat, data[0].lon);
                    } else {
                        // ถ้าผู้ใช้ค้นหาเอง นำผลลัพธ์มาสร้างเป็น Dropdown List ให้คลิกเลือก (เหมือน Google Maps)
                        resultsList.innerHTML = '';
                        data.forEach(place => {
                            const li = document.createElement('li');
                            li.className = 'p-3 hover:bg-amber-500/20 cursor-pointer text-sm text-slate-300 transition-colors flex items-start gap-3';
                            li.innerHTML = `<i data-lucide="map-pin" class="w-4 h-4 mt-0.5 text-amber-500 shrink-0"></i> <span>${place.display_name}</span>`;
                            li.onclick = () => {
                                applyMapLocation(place.lat, place.lon);
                                document.getElementById('map-search-input').value = place.display_name;
                                resultsList.classList.add('hidden'); // ซ่อน List เมื่อเลือกเสร็จ
                            };
                            resultsList.appendChild(li);
                        });
                        resultsList.classList.remove('hidden');
                        lucide.createIcons();
                    }
                } else {
                    if (!isAuto) {
                        resultsList.innerHTML = `<li class="p-4 text-sm text-slate-400 text-center">ไม่พบสถานที่ โปรดลองพิมพ์ชื่อให้ชัดเจนขึ้น</li>`;
                        resultsList.classList.remove('hidden');
                    }
                }
            } catch (error) {
                console.error("Geocoding error:", error);
                if (!isAuto) alert('เกิดข้อผิดพลาดในการเชื่อมต่อเครือข่าย');
            } finally {
                btn.innerHTML = originalText;
                lucide.createIcons();
            }
        }

        // ฟังก์ชันแยกสำหรับเลื่อนแผนที่ไปตามพิกัดที่กำหนด
        function applyMapLocation(latStr, lonStr) {
            const lat = parseFloat(latStr);
            const lon = parseFloat(lonStr);
            const newLatLng = new L.LatLng(lat, lon);

            map.setView(newLatLng, 15); // Zoom ลึกเข้าไปที่สถานที่เฉพาะเจาะจงให้ชัดเจน (Level 15)
            marker.setLatLng(newLatLng);

            document.getElementById('temp-lat').innerText = lat.toFixed(6);
            document.getElementById('temp-lon').innerText = lon.toFixed(6);
        }

        // ปิด Dropdown ผลลัพธ์เมื่อคลิกที่พื้นที่อื่น
        document.addEventListener('click', function(e) {
            const searchInput = document.getElementById('map-search-input');
            const searchBtn = document.getElementById('map-search-btn');
            const resultsList = document.getElementById('search-results-list');

            if (resultsList && !resultsList.classList.contains('hidden')) {
                if (e.target !== searchInput && e.target !== searchBtn && !searchBtn.contains(e.target) && !resultsList.contains(e.target)) {
                    resultsList.classList.add('hidden');
                }
            }
        });

        // ---------------------------------------------------------
        // ระบบแชท และ Flow โหราศาสตร์
        // ---------------------------------------------------------
        const chatMessages = document.getElementById('chat-messages');
        const typingIndicator = document.getElementById('typing-indicator');
        const inputArea = document.getElementById('input-area');
        const userInput = document.getElementById('user-input');
        const sendBtn = document.getElementById('send-btn');
        const horaHistoryCache = new Map();
        let chatState = 'AWAITING_FORM';
        let userAstroData = null;
        let currentUser = null;
        let currentProfile = {};
        let currentHoraSessionId = null;
        let hasShownHoraSetupWarning = false;

        if (window.marked) { marked.setOptions({ breaks: true, gfm: true }); }

        const { scrollToBottom, showTyping } = createReadingChatControls(chatMessages, typingIndicator);


        function getUserInitial() {
            const displayName =
                currentProfile.full_name ||
                currentProfile.nickname ||
                userAstroData?.name ||
                currentUser?.email?.split("@")[0] ||
                document.querySelector("#avatar-btn span")?.textContent?.trim() ||
                "U";
            return displayName.trim().charAt(0).toUpperCase();
        }

        function refreshUserAvatar() {
            const avatarLetter = document.querySelector("#avatar-btn span");
            if (avatarLetter) avatarLetter.textContent = getUserInitial();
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
            chatMessages.insertAdjacentHTML('beforeend', msgHTML);
            scrollToBottom();
        }

        function appendAIMessage(text) {
            const htmlContent = renderReadingMarkdown(text);
            const msgHTML = `
                <div class="flex gap-3 msg-animate w-full">
                    <div class="w-10 h-10 rounded-full bg-gradient-to-br from-[rgb(var(--c-primary))] to-[rgb(var(--c-dark))] border border-[rgb(var(--c-accent))] flex items-center justify-center shrink-0 shadow-[0_0_15px_rgb(var(--c-accent)/0.3)] mt-1 theme-transition">
                        <i data-lucide="scroll" class="w-5 h-5 text-white"></i>
                    </div>
                    <div class="flex flex-col gap-1 max-w-[90%] md:max-w-[85%] w-full">
                        <span class="text-xs text-[rgb(var(--c-light))] ml-1 theme-transition">โหร AI</span>
                        <div class="bg-[#1c1108]/90 p-4 rounded-2xl rounded-tl-sm border border-[rgb(var(--c-primary)/0.3)] text-slate-200 text-sm md:text-base leading-relaxed shadow-lg overflow-hidden w-full theme-transition markdown-content">
                            ${htmlContent}
                        </div>
                    </div>
                </div>
            `;
            chatMessages.insertAdjacentHTML('beforeend', msgHTML);
            lucide.createIcons();
            scrollToBottom();
        }

        const escapeHtml = escapeReadingHtml;

        function formatUserText(value) {
            return escapeHtml(value).replace(/\n/g, "<br>");
        }

        function getFormData() {
            const useBirthTime = document.getElementById('use-birth-time')?.checked;
            return {
                name: document.getElementById('user-name').value || 'คุณ',
                bDate: document.getElementById('birth-date').value,
                bTime: useBirthTime ? document.getElementById('birth-time').value : '',
                bTimeUnknown: !useBirthTime,
                bLoc: document.getElementById('birth-location').value,
                bLat: document.getElementById('birth-lat').value,
                bLon: document.getElementById('birth-lon').value,
                cDate: document.getElementById('current-date').value,
                cTime: document.getElementById('current-time').value,
                cLoc: document.getElementById('current-location').value,
                cLat: document.getElementById('current-lat').value,
                cLon: document.getElementById('current-lon').value,
            };
        }

        function buildHoraPayload(question, mode) {
            return {
                name: currentProfile.nickname || currentProfile.full_name || userAstroData?.name || 'ผู้ใช้',
                full_name: currentProfile.full_name || '',
                nickname: currentProfile.nickname || '',
                birthdate: userAstroData?.bDate || '',
                birthtime: userAstroData?.bTime || '',
                birthtime_unknown: Boolean(userAstroData?.bTimeUnknown || !userAstroData?.bTime),
                birth_location: userAstroData?.bLoc || 'ไม่ระบุ',
                birth_lat: userAstroData?.bLat || '',
                birth_lon: userAstroData?.bLon || '',
                current_date: userAstroData?.cDate || '',
                current_time: userAstroData?.cTime || '',
                current_location: userAstroData?.cLoc || 'ไม่ระบุ',
                current_lat: userAstroData?.cLat || '',
                current_lon: userAstroData?.cLon || '',
                question,
                mode,
            };
        }

        function buildSessionTitle(data) {
            const displayDate = data?.bDate || 'ไม่ระบุวันเกิด';
            const displayTime = data?.bTimeUnknown || !data?.bTime ? 'ไม่ระบุเวลาเกิด' : data.bTime;
            return `ผูกดวง ${displayDate} ${displayTime}`;
        }

        async function fetchJsonWithFallback(url, options = {}) {
            const headers = new Headers(options.headers || {});
            if (url.startsWith('/api/v1/')) {
                const { data: { session } } = await supabaseClient.auth.getSession();
                if (session?.access_token) {
                    headers.set('Authorization', `Bearer ${session.access_token}`);
                }
            }
            const res = await fetch(url, { ...options, headers });
            const contentType = res.headers.get('content-type') || '';
            const data = contentType.includes('application/json')
                ? await res.json()
                : { detail: await res.text() };
            return { res, data };
        }

        function getReadingErrorMessage(err, fallback) {
            const message = err?.message || '';
            if (err?.status === 401 || message.includes('sign in') || message.includes('login session')) {
                return 'กรุณาเข้าสู่ระบบก่อนเริ่มดูดวงนะครับ';
            }
            if (err?.status === 503) return READING_BUSY_MESSAGE;
            if (err?.status === 429) return message;
            return fallback;
        }

        async function getUserContext() {
            try {
                const { data: { session } } = await supabaseClient.auth.getSession();
                if (!session?.user) return { user: null, profile: {} };

                const { data: profileData } = await supabaseClient
                    .from('profiles')
                    .select('*')
                    .eq('id', session.user.id)
                    .single();

                currentUser = session.user;
                currentProfile = profileData || {};
                refreshUserAvatar();
                return { user: currentUser, profile: currentProfile };
            } catch (err) {
                console.error('Unable to load user context:', err);
                return { user: null, profile: {} };
            }
        }

        function setInputValue(id, value) {
            const el = document.getElementById(id);
            if (el && value) el.value = value;
        }

        async function prefillFormFromProfile() {
            const { profile } = await getUserContext();
            if (!profile) return;

            setInputValue('user-name', profile.full_name || profile.nickname);
            setInputValue('birth-date', profile.birth_date);
            if (profile.birth_time) {
                document.getElementById('use-birth-time').checked = true;
                toggleBirthTimeField();
                setInputValue('birth-time', profile.birth_time);
            } else {
                document.getElementById('use-birth-time').checked = false;
                toggleBirthTimeField();
            }

            setInputValue('birth-location', profile.birth_location || profile.birth_place || profile.location);
            setInputValue('birth-lat', profile.birth_lat || profile.birth_latitude || profile.latitude);
            setInputValue('birth-lon', profile.birth_lon || profile.birth_lng || profile.birth_longitude || profile.longitude);
        }

        function isMissingHoraTableError(error) {
            const message = `${error?.code || ''} ${error?.message || ''} ${error?.details || ''}`;
            return message.includes('42P01') || message.includes('hora_sessions') || message.includes('hora_messages') || message.includes('hora_readings');
        }

        function showHoraSetupWarning(error) {
            if (hasShownHoraSetupWarning || !isMissingHoraTableError(error)) return;
            hasShownHoraSetupWarning = true;
            appendAIMessage('ระบบประวัติโหราศาสตร์ไทยยังไม่พร้อมใช้งาน เพราะยังไม่ได้สร้างตาราง Hora ใน Supabase ครับ ตอนนี้ยังผูกดวงได้ตามปกติ แต่ประวัติจะยังไม่ถูกบันทึกจนกว่าจะรันไฟล์ `supabase/migrations/202605070005_create_hora_tables.sql` ใน Supabase SQL Editor');
        }

        async function createHoraSession(data) {
            const { user } = await getUserContext();
            if (!user) return null;

            const { data: inserted, error } = await supabaseClient
                .from('hora_sessions')
                .insert({
                    user_id: user.id,
                    title: buildSessionTitle(data),
                    birth_date: data.bDate,
                    birth_time: data.bTime || null,
                    birth_location: data.bLoc,
                    birth_lat: data.bLat,
                    birth_lon: data.bLon,
                    transit_date: data.cDate,
                    transit_time: data.cTime,
                    transit_location: data.cLoc,
                    transit_lat: data.cLat,
                    transit_lon: data.cLon,
                    chart_data: data,
                })
                .select('id')
                .single();

            if (error) {
                showHoraSetupWarning(error);
                throw error;
            }

            currentHoraSessionId = inserted.id;
            return inserted.id;
        }

        async function saveHoraMessage(role, content) {
            if (!currentHoraSessionId || !currentUser?.id || !content) return;

            const { error } = await supabaseClient
                .from('hora_messages')
                .insert({
                    session_id: currentHoraSessionId,
                    user_id: currentUser.id,
                    role,
                    content,
                });

            if (error) {
                showHoraSetupWarning(error);
                console.error('Unable to save hora message:', error);
            }
        }

        async function saveHoraReading(category, prediction) {
            if (!currentHoraSessionId || !currentUser?.id || !prediction) return;

            const { error } = await supabaseClient
                .from('hora_readings')
                .insert({
                    session_id: currentHoraSessionId,
                    user_id: currentUser.id,
                    category,
                    prediction,
                });

            if (error) {
                showHoraSetupWarning(error);
                console.error('Unable to save hora reading:', error);
            }
        }

        async function touchHoraSession() {
            if (!currentHoraSessionId) return;
            const { error } = await supabaseClient
                .from('hora_sessions')
                .update({ updated_at: new Date().toISOString() })
                .eq('id', currentHoraSessionId);

            if (error) {
                showHoraSetupWarning(error);
                console.error('Unable to update hora session:', error);
            }
        }

        function appendHoraHistoryMessage(sessions) {
            document.getElementById('hora-history-panel')?.remove();
            if (!sessions.length) return;

            const rows = sessions.map((session) => {
                horaHistoryCache.set(session.id, session);
                const updatedAt = new Date(session.updated_at).toLocaleDateString('th-TH', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                });
                return `
                    <div id="hora-history-session-${session.id}" class="flex items-stretch gap-2">
                        <button onclick="loadHoraSession('${session.id}')"
                            class="flex-1 text-left p-3 rounded-xl border border-amber-500/20 bg-amber-950/25 hover:bg-amber-900/35 transition-colors min-w-0">
                            <div class="font-semibold text-amber-100 truncate">${escapeHtml(session.title)}</div>
                            <div class="text-xs text-slate-400 mt-1">${updatedAt}</div>
                        </button>
                        <button onclick="deleteHoraSession(event, '${session.id}')"
                            class="w-11 rounded-xl border border-red-500/25 bg-red-950/30 text-red-300 hover:bg-red-900/40 hover:text-red-100 transition-colors flex items-center justify-center"
                            title="ลบประวัตินี้">
                            <i data-lucide="trash-2" class="w-4 h-4"></i>
                        </button>
                    </div>`;
            }).join('');

            chatMessages.insertAdjacentHTML('beforeend', `
                <div id="hora-history-panel" class="flex gap-3 msg-animate w-full">
                    <div class="w-10 h-10 rounded-full bg-gradient-to-br from-[rgb(var(--c-primary))] to-[rgb(var(--c-dark))] border border-[rgb(var(--c-accent))] flex items-center justify-center shrink-0 shadow-[0_0_15px_rgb(var(--c-accent)/0.3)] mt-1">
                        <i data-lucide="history" class="w-5 h-5 text-white"></i>
                    </div>
                    <div class="flex flex-col gap-2 max-w-[90%] md:max-w-[85%] w-full">
                        <span class="text-xs text-[rgb(var(--c-light))] ml-1">ประวัติเดิม</span>
                        <div class="bg-[#1c1108]/90 p-4 rounded-2xl rounded-tl-sm border border-[rgb(var(--c-primary)/0.3)] text-slate-200 text-sm shadow-lg">
                            <div class="font-semibold text-[rgb(var(--c-light))] mb-3">เคยผูกดวงไว้แล้ว จะดูต่อจากรายการเก่าก็ได้</div>
                            <div class="space-y-2">${rows}</div>
                        </div>
                    </div>
                </div>`);
            lucide.createIcons();
            scrollToBottom();
        }

        async function loadHoraHistory() {
            const { user } = await getUserContext();
            if (!user) return;

            const { data, error } = await supabaseClient
                .from('hora_sessions')
                .select('id, title, birth_date, birth_time, birth_location, birth_lat, birth_lon, transit_date, transit_time, transit_location, transit_lat, transit_lon, chart_data, updated_at')
                .eq('user_id', user.id)
                .order('updated_at', { ascending: false })
                .limit(5);

            if (error) {
                showHoraSetupWarning(error);
                console.error('Unable to load hora history:', error);
                return;
            }

            const previousSessions = (data || []).filter((session) => session.id !== currentHoraSessionId);
            appendHoraHistoryMessage(previousSessions);
        }

        async function loadHoraSession(sessionId) {
            const session = horaHistoryCache.get(sessionId);
            if (!session) return;

            userAstroData = session.chart_data || {
                name: 'คุณ',
                bDate: session.birth_date,
                bTime: session.birth_time || '',
                bTimeUnknown: !session.birth_time,
                bLoc: session.birth_location,
                bLat: session.birth_lat,
                bLon: session.birth_lon,
                cDate: session.transit_date,
                cTime: session.transit_time,
                cLoc: session.transit_location,
                cLat: session.transit_lat,
                cLon: session.transit_lon,
            };
            refreshUserAvatar();
            currentHoraSessionId = session.id;
            chatState = 'CHATTING';
            document.getElementById('form-selection').style.display = 'none';
            document.getElementById('hora-history-panel')?.remove();
            inputArea.classList.remove('hidden');
            userInput.disabled = false;
            sendBtn.disabled = false;
            userInput.placeholder = 'ถามต่อจากประวัติเดิมได้เลย...';

            appendAIMessage(`โหลดประวัติ **${escapeHtml(session.title)}** แล้ว`);

            const { data, error } = await supabaseClient
                .from('hora_messages')
                .select('role, content, created_at')
                .eq('session_id', sessionId)
                .order('created_at', { ascending: true });

            if (error) {
                showHoraSetupWarning(error);
                console.error('Unable to load hora messages:', error);
                return;
            }

            (data || []).forEach((message) => {
                if (message.role === 'user') appendUserMessage(formatUserText(message.content));
                else appendAIMessage(message.content);
            });
        }

        async function deleteHoraSession(event, sessionId) {
            event?.stopPropagation();

            const session = horaHistoryCache.get(sessionId);
            const label = session?.title || 'ประวัตินี้';
            const confirmed = window.confirm(`ลบ "${label}" และข้อความทั้งหมดในประวัตินี้ใช่ไหม?`);
            if (!confirmed) return;

            const { error } = await supabaseClient
                .from('hora_sessions')
                .delete()
                .eq('id', sessionId);

            if (error) {
                showHoraSetupWarning(error);
                appendAIMessage('ลบประวัติไม่สำเร็จ กรุณาลองใหม่อีกครั้งครับ');
                console.error('Unable to delete hora session:', error);
                return;
            }

            horaHistoryCache.delete(sessionId);
            document.getElementById(`hora-history-session-${sessionId}`)?.remove();

            if (currentHoraSessionId === sessionId) {
                currentHoraSessionId = null;
                chatState = 'AWAITING_FORM';
            }

            appendAIMessage(`ลบประวัติ **${escapeHtml(label)}** แล้ว`);
        }

        function resetToFormSelection() {
            chatState = 'AWAITING_FORM';
            userAstroData = null;
            currentHoraSessionId = null;
            horaHistoryCache.clear();
            showTyping(false);

            Array.from(chatMessages.children).forEach((child) => {
                if (child.id !== 'form-selection' && child.dataset.persistent !== 'true') {
                    child.remove();
                }
            });

            const formSelection = document.getElementById('form-selection');
            formSelection.style.display = 'flex';
            formSelection.classList.remove('msg-animate');
            void formSelection.offsetWidth;
            formSelection.classList.add('msg-animate');
            inputArea.classList.add('hidden');
            userInput.value = '';
            userInput.disabled = false;
            sendBtn.disabled = false;
            loadHoraHistory();
            scrollToBottom();
        }

        function handleBackNavigation() {
            if (chatState === 'AWAITING_FORM') {
                window.location.href = '/main';
                return;
            }

            resetToFormSelection();
        }

        // เมื่อกดปุ่ม "ผูกดวงชะตา"
        async function submitAstroForm() {
            userAstroData = getFormData();
            await getUserContext();
            refreshUserAvatar();
            currentHoraSessionId = null;

            // ซ่อนฟอร์ม
            document.getElementById('form-selection').style.display = 'none';
            document.getElementById('hora-history-panel')?.remove();

            // แสดงข้อความฝั่งผู้ใช้ (สรุปข้อมูลที่ส่งไป)
            const birthTimeText = userAstroData.bTimeUnknown ? 'ไม่ระบุเวลาเกิด' : `เวลา ${userAstroData.bTime} น.`;
            const summaryMsg = `ขอผูกดวงครับ/ค่ะ\nเกิดวันที่ ${userAstroData.bDate} ${birthTimeText} ที่ ${userAstroData.bLoc}`;
            appendUserMessage(formatUserText(summaryMsg));

            inputArea.classList.remove('hidden');
            userInput.value = '';
            userInput.disabled = true;
            sendBtn.disabled = true;
            userInput.placeholder = 'กำลังผูกดวงชะตา รอสักครู่นะครับ...';
            showTyping(true);

            try {
                try {
                    await createHoraSession(userAstroData);
                } catch (err) {
                    console.error('Unable to create hora session:', err);
                }
                await saveHoraMessage('user', summaryMsg);

                const { res, data } = await fetchJsonWithFallback('/api/v1/thai-astrology', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(buildHoraPayload(
                        `ช่วยผูกดวงชะตาและอ่านภาพรวมจากข้อมูลเกิดของฉัน โดยดูจังหวะวันที่ ${userAstroData.cDate} เวลา ${userAstroData.cTime}`,
                        'THAI_ASTROLOGY_OVERVIEW',
                    )),
                });

                if (!res.ok) {
                    const error = new Error(data.detail || `API error ${res.status}`);
                    error.status = res.status;
                    throw error;
                }

                showTyping(false);
                const reply = data.prediction || data.result || data.message;
                appendAIMessage(reply);
                await saveHoraMessage('assistant', reply);
                await saveHoraReading('THAI_ASTROLOGY_OVERVIEW', reply);
                await touchHoraSession();

                chatState = 'CHATTING';
                inputArea.classList.remove('hidden');
                userInput.disabled = false;
                sendBtn.disabled = false;
                userInput.placeholder = 'สอบถามดวงชะตาเพิ่มเติมจากลัคนาของคุณ...';
                userInput.focus();
            } catch (err) {
                showTyping(false);
                inputArea.classList.remove('hidden');
                userInput.disabled = false;
                sendBtn.disabled = false;
                userInput.placeholder = 'สอบถามดวงชะตาเพิ่มเติมจากลัคนาของคุณ...';
                userInput.focus();
                chatState = 'CHATTING';
                appendAIMessage(getReadingErrorMessage(err, 'ขออภัยครับ ระบบผูกดวงกำลังมีปัญหา ลองถามหรือส่งข้อมูลอีกครั้งได้เลยครับ'));
                console.error(err);
            }
        }

        // เมื่อพิมพ์คุยต่อในช่องแชทด้านล่าง
        async function sendChatMessage() {
            const text = userInput.value.trim();
            if (!text) return;

            appendUserMessage(text);
            userInput.value = '';

            showTyping(true);
            userInput.disabled = true;
            sendBtn.disabled = true;

            try {
                if (!currentHoraSessionId && userAstroData) {
                    try {
                        await createHoraSession(userAstroData);
                    } catch (err) {
                        console.error('Unable to create hora session:', err);
                    }
                }
                await saveHoraMessage('user', text);

                const { res, data } = await fetchJsonWithFallback('/api/v1/thai-astrology', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(buildHoraPayload(text, 'THAI_ASTROLOGY')),
                });

                if (!res.ok) {
                    const error = new Error(data.detail || `API error ${res.status}`);
                    error.status = res.status;
                    throw error;
                }

                showTyping(false);
                userInput.disabled = false;
                sendBtn.disabled = false;
                userInput.focus();
                chatState = 'CHATTING';

                const reply = data.prediction || data.result || data.message;
                appendAIMessage(reply);
                await saveHoraMessage('assistant', reply);
                await saveHoraReading('THAI_ASTROLOGY', reply);
                await touchHoraSession();
            } catch (err) {
                showTyping(false);
                userInput.disabled = false;
                sendBtn.disabled = false;
                userInput.focus();
                appendAIMessage(getReadingErrorMessage(err, 'ขออภัยครับ ระบบกำลังมีปัญหา กรุณาลองใหม่อีกครั้งครับ'));
                console.error(err);
            }
        }

        const horaHistoryReady = setInterval(() => {
            if (typeof supabaseClient !== 'undefined' && supabaseClient) {
                clearInterval(horaHistoryReady);
                prefillFormFromProfile();
                loadHoraHistory();
            }
        }, 100);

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
                document.getElementById("avatar-btn").innerHTML = `<span class="text-[rgb(var(--c-light))] font-bold text-lg theme-transition">${firstLetter}</span>`;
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
document.getElementById("astro-form").addEventListener("submit", (event) => {
    event.preventDefault(); submitAstroForm();
});
document.getElementById("use-birth-time").addEventListener("change", () => {
    toggleBirthTimeField();
});
document.getElementById("birth-province").addEventListener("change", () => {
    loadDistricts('birth');
});
document.getElementById("birth-district").addEventListener("change", () => {
    updateLocationText('birth');
});
document.querySelector('[data-map-picker="birth"]').addEventListener("click", () => {
    openMapPicker('birth');
});
document.getElementById("current-province").addEventListener("change", () => {
    loadDistricts('current');
});
document.getElementById("current-district").addEventListener("change", () => {
    updateLocationText('current');
});
document.querySelector('[data-map-picker="current"]').addEventListener("click", () => {
    openMapPicker('current');
});
document.getElementById("user-input").addEventListener("keydown", (event) => {
    if(event.key === 'Enter') { sendChatMessage(); }
});
document.getElementById("send-btn").addEventListener("click", () => {
    sendChatMessage();
});
document.getElementById("close-map-picker").addEventListener("click", () => {
    closeMapPicker();
});
document.getElementById("map-search-input").addEventListener("keydown", (event) => {
    if(event.key === 'Enter') { searchLocation(); }
});
document.getElementById("map-search-btn").addEventListener("click", () => {
    searchLocation();
});
document.getElementById("confirm-map-selection").addEventListener("click", () => {
    confirmMapSelection();
});
