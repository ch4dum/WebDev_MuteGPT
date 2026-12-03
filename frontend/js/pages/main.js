        // เปิดใช้งาน Icons
        lucide.createIcons();

        // ตัวแปรเก็บเวลาปัจจุบัน
        function updateClock() {
            const now = new Date();

            // อัปเดตนาฬิกา (hh:mm:ss)
            const timeString = now.toLocaleTimeString('th-TH', { hour12: false });
            document.getElementById('live-clock').textContent = timeString + ' น.';

            // อัปเดตวันที่
            const options = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' };
            let dateString = now.toLocaleDateString('th-TH', options);
            dateString = dateString.replace(/(\d+) /, 'ที่ $1 ');
            document.getElementById('solar-date').innerHTML = dateString.replace('วันวัน', 'วัน');
        }

        // เริ่มต้นนาฬิกาให้ทำงานทุก 1 วินาที
        updateClock();
        setInterval(updateClock, 1000);

        // ดึง API ดาราศาสตร์สากล (ข้อมูลเวลาพระอาทิตย์)
        async function fetchRealAstronomyData() {
            try {
                const response = await fetch('https://api.sunrise-sunset.org/json?lat=13.7563&lng=100.5018&formatted=0');
                const data = await response.json();

                if (data.status === "OK") {
                    // แปลงเวลา UTC กลับเป็นเวลาไทย
                    const sunrise = new Date(data.results.sunrise).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
                    const sunset = new Date(data.results.sunset).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });

                    document.getElementById('sunrise-time').textContent = sunrise;
                    document.getElementById('sunset-time').textContent = sunset;
                }
            } catch (error) {
                console.error("Failed to fetch Astronomy API:", error);
            }
        }

        // ดึงข้อมูลเมื่อโหลดหน้าเว็บ
        fetchRealAstronomyData();

        // --- ระบบ Popup Profile ---
        async function loadProfileForPopup() {
            const checkClient = setInterval(async () => {
                if (typeof supabaseClient !== 'undefined' && supabaseClient) {
                    clearInterval(checkClient);
                    try {
                        const { data: { session } } = await supabaseClient.auth.getSession();
                        if (session && session.user) {

                            // === อัปเดตข้อมูลใน Popup ===
                            const userEmail = session.user.email;
                            if (userEmail) {
                                const elEmail = document.getElementById('popup-email');
                                if (elEmail) elEmail.textContent = userEmail;

                                const domain = userEmail.split('@')[1];
                                const elManaged = document.getElementById('popup-managed');
                                if (domain && elManaged) {
                                    elManaged.textContent = 'Managed by ' + domain;
                                }
                            }

                            const { data: profile } = await supabaseClient
                                .from('profiles')
                                .select('full_name')
                                .eq('id', session.user.id)
                                .single();

                            // กำหนดชื่อที่แสดงและตัวอักษรย่อ
                            const displayName = (profile && profile.full_name) ? profile.full_name : (userEmail ? userEmail.split('@')[0] : 'USER');
                            const elGreeting = document.getElementById('popup-greeting');
                            if (elGreeting) elGreeting.textContent = 'Hi, ' + displayName.toUpperCase() + '!';

                            const firstLetter = displayName.charAt(0).toUpperCase();
                            const elPopupLetter = document.getElementById('popup-avatar-letter');
                            if (elPopupLetter) elPopupLetter.textContent = firstLetter;

                            const avatarBtn = document.getElementById('avatar-btn');
                            if (avatarBtn) {
                                avatarBtn.innerHTML = `<span class="text-amber-200 font-bold text-lg">${firstLetter}</span>`;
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
        document.addEventListener('DOMContentLoaded', () => {
            const avatarBtn = document.getElementById('avatar-btn');
            const accountPopup = document.getElementById('account-popup');
            const closePopup = document.getElementById('close-popup');

            if (avatarBtn && accountPopup) {
                avatarBtn.addEventListener('click', () => {
                    accountPopup.style.display = accountPopup.style.display === 'none' ? 'block' : 'none';
                });

                if (closePopup) {
                    closePopup.addEventListener('click', () => {
                        accountPopup.style.display = 'none';
                    });
                }

                // ซ่อนเมื่อคลิกพื้นที่อื่น
                document.addEventListener('click', (e) => {
                    if (!avatarBtn.contains(e.target) && !accountPopup.contains(e.target)) {
                        accountPopup.style.display = 'none';
                    }
                });
            }
        });

document.getElementById("btn-edit-profile").addEventListener("click", () => {
    window.location.href='/user_key_data';
});
document.getElementById("btn-edit-profile").addEventListener("mouseover", (event) => {
    event.currentTarget.style.boxShadow='0 0 25px rgba(245, 158, 11, 0.4)';
});
document.getElementById("btn-edit-profile").addEventListener("mouseout", (event) => {
    event.currentTarget.style.boxShadow='0 0 15px rgba(147, 51, 234, 0.3)';
});
document.getElementById("close-popup").addEventListener("mouseover", (event) => {
    event.currentTarget.style.color='#fde68a';
});
document.getElementById("close-popup").addEventListener("mouseout", (event) => {
    event.currentTarget.style.color='#94a3b8';
});
document.getElementById("btn-logout").addEventListener("click", () => {
    handleLogout();
});
document.getElementById("btn-logout").addEventListener("mouseover", (event) => {
    event.currentTarget.style.boxShadow='0 0 25px rgba(239, 68, 68, 0.6)'; event.currentTarget.style.transform='translateY(-1px)';
});
document.getElementById("btn-logout").addEventListener("mouseout", (event) => {
    event.currentTarget.style.boxShadow='0 0 15px rgba(239, 68, 68, 0.4)'; event.currentTarget.style.transform='none';
});
