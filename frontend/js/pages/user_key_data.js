    // --- Profile form validation and submission ---
    const profileForm = document.getElementById('profile-form');
    const toastError = document.getElementById('toast-error');
    const profileInputs = profileForm.querySelectorAll('.profile-input');
    let toastTimeout = null;

    // Prevent navigation via logo if form is incomplete
    const navLogo = document.getElementById('nav-logo');
    if (navLogo) {
      navLogo.addEventListener('click', (e) => {
        let hasEmpty = false;
        profileInputs.forEach(input => {
          // ข้ามการเช็คเวลาเกิดถ้า checkbox ไม่ได้ติ๊ก
          if (input.id === 'input-birthtime' && !document.getElementById('toggle-birthtime').checked) return;
          if (input.value.trim() === '') hasEmpty = true;
        });
        const genderSelected = document.querySelector('input[name="gender"]:checked');
        if (!genderSelected) hasEmpty = true;

        if (hasEmpty) {
          e.preventDefault();
        }
      });
    }

    const birthdateInput = document.getElementById('input-birthdate');

    function isoDateToDisplay(isoDate) {
      if (!isoDate) return '';
      const [year, month, day] = isoDate.split('-');
      if (!year || !month || !day) return isoDate;
      return `${day}/${month}/${year}`;
    }

    function displayDateToIso(displayDate) {
      const match = displayDate.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
      if (!match) return null;

      const day = match[1].padStart(2, '0');
      const month = match[2].padStart(2, '0');
      const year = match[3];
      const isoDate = `${year}-${month}-${day}`;
      const parsed = new Date(`${isoDate}T00:00:00`);

      if (
        Number.isNaN(parsed.getTime()) ||
        parsed.getFullYear() !== Number(year) ||
        parsed.getMonth() + 1 !== Number(month) ||
        parsed.getDate() !== Number(day)
      ) {
        return null;
      }

      return isoDate;
    }

    if (birthdateInput) {
      if (window.flatpickr) {
        flatpickr(birthdateInput, {
          dateFormat: 'd/m/Y',
          allowInput: true,
          maxDate: 'today',
          disableMobile: true,
        });
      }

      birthdateInput.addEventListener('blur', () => {
        const digits = birthdateInput.value.replace(/\D/g, '');
        if (digits.length !== 8) return;

        const parts = [];
        parts.push(digits.slice(0, 2));
        parts.push(digits.slice(2, 4));
        parts.push(digits.slice(4, 8));
        birthdateInput.value = parts.join('/');
      });
    }

    // --- Toggle เวลาเกิด ---
    const toggleBirthtime = document.getElementById('toggle-birthtime');
    const birthtimeWrap = document.getElementById('birthtime-wrap');
    const birthtimeInput = document.getElementById('input-birthtime');
    const birthtimeHint = document.getElementById('birthtime-hint');

    if (toggleBirthtime) {
      toggleBirthtime.addEventListener('change', () => {
        const isChecked = toggleBirthtime.checked;
        birthtimeWrap.style.opacity = isChecked ? '1' : '0.4';
        birthtimeWrap.style.pointerEvents = isChecked ? 'auto' : 'none';
        birthtimeInput.disabled = !isChecked;
        if (!isChecked) {
          birthtimeInput.value = '';
          birthtimeInput.classList.remove('input-error');
          birthtimeHint.textContent = '* ติ๊กเลือกหากทราบเวลาเกิด — ข้อมูลนี้ไม่บังคับ';
        } else {
          birthtimeHint.textContent = '* หากไม่ทราบแน่ชัด ให้ระบุ 06:00 น.';
          birthtimeInput.focus();
        }
      });
    }

    // --- Load Profile Data ---
    async function loadProfile() {
      const checkClient = setInterval(async () => {
        if (typeof supabaseClient !== 'undefined' && supabaseClient) {
          clearInterval(checkClient);
          try {
            const { data: { session } } = await supabaseClient.auth.getSession();
            if (session && session.user) {

              // === UPDATE POPUP UI ===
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

              const { data: profile, error } = await supabaseClient
                .from('profiles')
                .select('*')
                .eq('id', session.user.id)
                .single();

              if (profile) {
                if (profile.full_name) document.getElementById('input-fullname').value = profile.full_name;
                if (profile.nickname) document.getElementById('input-nickname').value = profile.nickname;
                if (profile.phone_last4) document.getElementById('input-phone-last4').value = profile.phone_last4;
                if (profile.birth_date) document.getElementById('input-birthdate').value = isoDateToDisplay(profile.birth_date);
                if (profile.birth_time) {
                  document.getElementById('input-birthtime').value = profile.birth_time;
                  // เปิด checkbox และ enable ช่องเวลาเกิดอัตโนมัติ
                  const toggle = document.getElementById('toggle-birthtime');
                  if (toggle) {
                    toggle.checked = true;
                    toggle.dispatchEvent(new Event('change'));
                  }
                }
                if (profile.gender) {
                  const genderRadio = document.querySelector(`input[name="gender"][value="${profile.gender}"]`);
                  if (genderRadio) genderRadio.checked = true;
                }
              }

              // Update Popup Greeting and Avatar Name
              const displayName = (profile && profile.full_name) ? profile.full_name : (userEmail ? userEmail.split('@')[0] : 'USER');
              const elGreeting = document.getElementById('popup-greeting');
              if (elGreeting) elGreeting.textContent = 'Hi, ' + displayName.toUpperCase() + '!';

              const firstLetter = displayName.charAt(0).toUpperCase();
              const elPopupLetter = document.getElementById('popup-avatar-letter');
              if (elPopupLetter) elPopupLetter.textContent = firstLetter;

              const avatarBtn = document.getElementById('avatar-btn');
              if (avatarBtn) {
                avatarBtn.innerHTML = `<span style="color: #fde68a; font-weight: bold; font-size: 1.1rem;">${firstLetter}</span>`;
              }

            }
          } catch (err) {
            console.error("Error loading profile:", err);
          }
        }
      }, 100);
    }

    // --- Popup Toggle Logic ---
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

        // Close popup when clicking outside
        document.addEventListener('click', (e) => {
          if (!avatarBtn.contains(e.target) && !accountPopup.contains(e.target)) {
            accountPopup.style.display = 'none';
          }
        });
      }
    });

    // Call load profile
    loadProfile();

    // Clear error state on input change
    profileInputs.forEach(input => {
      const clearError = () => {
        if (input.value.trim() !== '') {
          input.classList.remove('input-error');
        }
      };
      input.addEventListener('input', clearError);
      input.addEventListener('change', clearError);
    });

    /**
     * Shows an error toast notification.
     */
    function showErrorToast(message = 'กรุณากรอกข้อมูลให้ครบถ้วน') {
      toastError.querySelector('span').textContent = message;
      toastError.classList.remove('show');
      clearTimeout(toastTimeout);
      void toastError.offsetWidth; // Force reflow
      toastError.classList.add('show');
      toastTimeout = setTimeout(() => {
        toastError.classList.remove('show');
      }, 2000);
    }

    /**
     * Shows a success toast notification.
     */
    function showToast(message = 'บันทึกข้อมูลสำเร็จ!') {
      toastError.querySelector('span').textContent = message;
      // Apply success styling
      toastError.style.background = '#10b981'; // green
      toastError.style.boxShadow = '0 4px 20px rgba(16, 185, 129, 0.4)'; // green glow
      toastError.classList.remove('show');
      clearTimeout(toastTimeout);
      void toastError.offsetWidth; // Force reflow
      toastError.classList.add('show');
      toastTimeout = setTimeout(() => {
        toastError.classList.remove('show');
        // Redirect to main page after toast disappears
        window.location.href = '/main';
      }, 1000);
    }

    // Handle form submission
    profileForm.addEventListener('submit', async (e) => {
      e.preventDefault();

      // 1. Check if Supabase is initialized and user is logged in
      if (!supabaseClient) {
        showErrorToast('ระบบยังไม่พร้อมใช้งาน กรุณารอสักครู่');
        return;
      }

      const { data: { user } } = await supabaseClient.auth.getUser();
      if (!user) {
        alert('กรุณาเข้าสู่ระบบก่อนทำรายการ');
        window.location.href = '/';
        return;
      }

      let hasEmpty = false;
      const isBirthtimeEnabled = document.getElementById('toggle-birthtime').checked;
      profileInputs.forEach(input => {
        // ข้ามการเช็คเวลาเกิดถ้า checkbox ไม่ได้ติ๊ก
        if (input.id === 'input-birthtime' && !isBirthtimeEnabled) {
          input.classList.remove('input-error');
          return;
        }
        if (input.value.trim() === '') {
          input.classList.remove('input-error');
          void input.offsetWidth;
          input.classList.add('input-error');
          hasEmpty = true;
        } else {
          input.classList.remove('input-error');
        }
      });

      const genderSelected = document.querySelector('input[name="gender"]:checked');
      const genderRadios = document.querySelectorAll('input[name="gender"]');
      if (!genderSelected) {
        hasEmpty = true;
        genderRadios.forEach(radio => {
          radio.classList.remove('input-error');
          void radio.offsetWidth;
          radio.classList.add('input-error');
        });
      } else {
        genderRadios.forEach(radio => radio.classList.remove('input-error'));
      }

      if (hasEmpty) {
        showErrorToast('กรุณากรอกข้อมูลให้ครบถ้วน');
        return;
      }

      const birthDateIso = displayDateToIso(birthdateInput.value);
      if (!birthDateIso) {
        birthdateInput.classList.remove('input-error');
        void birthdateInput.offsetWidth;
        birthdateInput.classList.add('input-error');
        showErrorToast('กรุณากรอกวันเกิดเป็นรูปแบบ วัน/เดือน/ปี เช่น 31/12/2000');
        return;
      }

      // Prevent future dates
      if (birthdateInput && birthDateIso) {
        const selectedDate = new Date(`${birthDateIso}T00:00:00`);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        if (selectedDate > today) {
          birthdateInput.classList.remove('input-error');
          void birthdateInput.offsetWidth;
          birthdateInput.classList.add('input-error');
          showErrorToast('ไม่สามารถใส่วันที่ในอนาคตได้');
          return;
        }
      }

      // --- 2. Save data to Supabase ---
      try {
        const profileData = {
          id: user.id, // Linked to Auth User ID
          full_name: document.getElementById('input-fullname').value,
          nickname: document.getElementById('input-nickname').value,
          phone_last4: document.getElementById('input-phone-last4').value,
          birth_date: birthDateIso,
          birth_time: document.getElementById('toggle-birthtime').checked ? document.getElementById('input-birthtime').value : null,
          gender: genderSelected.value,
          updated_at: new Date()
        };

        const { error } = await supabaseClient
          .from('profiles')
          .upsert(profileData);

        if (error) throw error;

        // Success state
        const btnSubmit = document.getElementById('btn-save-profile');
        btnSubmit.innerHTML = '<i data-lucide="check"></i> บันทึกสำเร็จ!';
        btnSubmit.style.backgroundColor = '#10b981';
        if (window.lucide) lucide.createIcons();
        // Show success toast
        showToast('บันทึกประวัติดวงดาวของคุณเรียบร้อยแล้ว!');
      } catch (err) {
        console.error('Error saving profile:', err.message);
        showErrorToast('เกิดข้อผิดพลาดในการบันทึกข้อมูล: ' + err.message);
      }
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
document.getElementById("input-phone-last4").addEventListener("input", (event) => {
    event.currentTarget.value = event.currentTarget.value.replace(/[^0-9]/g, '');
});
