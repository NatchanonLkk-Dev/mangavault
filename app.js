let currentFilter = 'all';
let mangaList = [];
let unsubscribeSnapshot = null;
let isSaving = false;

const VALID_USER = "manga";
const VALID_PASS = "12345";
const DEFAULT_COVER = "https://images.unsplash.com/photo-1618336753974-aae8e04506aa?auto=format&fit=crop&q=80&w=400";

function showToast(message, isError = false) {
    const toast = document.getElementById('toast');
    const msg = document.getElementById('toastMessage');
    const icon = document.getElementById('toastIcon');
    msg.textContent = message;
    icon.className = isError
        ? "fa-solid fa-circle-exclamation text-red-400 text-sm"
        : "fa-solid fa-circle-check text-emerald-400 text-sm";
    toast.classList.remove('hidden');
    toast.classList.add('flex');
    clearTimeout(window.toastTimer);
    window.toastTimer = setTimeout(() => {
        toast.classList.add('hidden');
        toast.classList.remove('flex');
    }, 2600);
}

function escapeHTML(str = '') {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function isSafeUrl(url = '') {
    try {
        const parsed = new URL(url);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
        return false;
    }
}

// บีบอัดรูปที่วางจาก Clipboard ให้ขนาดพอดีและเสถียรขึ้น
function compressImageFile(file, maxWidth = 480, quality = 0.72) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => {
            const img = new Image();
            img.onload = () => {
                let { width, height } = img;
                if (width > maxWidth) {
                    height = Math.round((height * maxWidth) / width);
                    width = maxWidth;
                }
                const canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, width, height);
                resolve(canvas.toDataURL('image/jpeg', quality));
            };
            img.onerror = reject;
            img.src = e.target.result;
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

function handleUrlInput(val) {
    const trimmed = val.trim();
    if (!trimmed) {
        clearCoverImage();
        return;
    }
    if (!isSafeUrl(trimmed)) {
        document.getElementById('imageInfoText').innerHTML = '<i class="fa-solid fa-triangle-exclamation mr-1"></i> ลิงก์ต้องขึ้นต้นด้วย http:// หรือ https://';
        document.getElementById('imageInfoText').className = "text-xs text-amber-400 block";
        document.getElementById('imagePreviewContainer').classList.remove('hidden');
        document.getElementById('imagePreviewContainer').classList.add('flex');
        return;
    }
    document.getElementById('mangaCover').value = trimmed;
    document.getElementById('imagePreview').src = trimmed;
    document.getElementById('imageInfoText').innerHTML = '<i class="fa-solid fa-link mr-1"></i> ใช้ลิงก์รูปภาพ';
    document.getElementById('imageInfoText').className = "text-xs text-emerald-400 block";
    document.getElementById('imagePreviewContainer').classList.remove('hidden');
    document.getElementById('imagePreviewContainer').classList.add('flex');
    document.getElementById('pastePrompt').classList.add('hidden');
}

document.getElementById('pasteZone').addEventListener('paste', async function(e) {
    const items = (e.clipboardData || e.originalEvent.clipboardData).items;
    for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf('image') !== -1) {
            e.preventDefault();
            const blob = items[i].getAsFile();
            try {
                const compressedBase64 = await compressImageFile(blob);
                document.getElementById('mangaCover').value = compressedBase64;
                document.getElementById('mangaCoverUrl').value = '';
                document.getElementById('imagePreview').src = compressedBase64;
                const approxKB = Math.round((compressedBase64.length * 3) / 4 / 1024);
                document.getElementById('imageInfoText').innerHTML = `<i class="fa-solid fa-check mr-1"></i> วางรูปสำเร็จ (~${approxKB} KB)`;
                document.getElementById('imageInfoText').className = "text-xs text-emerald-400 block";
                document.getElementById('imagePreviewContainer').classList.remove('hidden');
                document.getElementById('imagePreviewContainer').classList.add('flex');
                document.getElementById('pastePrompt').classList.add('hidden');
            } catch {
                showToast("ประมวลผลรูปภาพไม่สำเร็จ", true);
            }
            break;
        }
    }
});

function clearCoverImage() {
    document.getElementById('mangaCover').value = '';
    document.getElementById('mangaCoverUrl').value = '';
    document.getElementById('imagePreview').src = '';
    document.getElementById('imagePreviewContainer').classList.add('hidden');
    document.getElementById('imagePreviewContainer').classList.remove('flex');
    document.getElementById('pastePrompt').classList.remove('hidden');
}

function togglePassword() {
    const passInput = document.getElementById('loginPass');
    const eyeIcon = document.getElementById('eyeIcon');
    passInput.type = passInput.type === 'password' ? 'text' : 'password';
    eyeIcon.className = passInput.type === 'password' ? 'fa-solid fa-eye' : 'fa-solid fa-eye-slash';
}

function handleLogin(e) {
    e.preventDefault();
    const user = document.getElementById('loginUser').value.trim();
    const pass = document.getElementById('loginPass').value.trim();
    const errorDiv = document.getElementById('loginError');

    if (user === VALID_USER && pass === VALID_PASS) {
        errorDiv.classList.add('hidden');
        initApp();
    } else {
        errorDiv.textContent = "ชื่อผู้ใช้งานหรือรหัสผ่านไม่ถูกต้อง";
        errorDiv.classList.remove('hidden');
    }
}

function handleLogout() {
    if (unsubscribeSnapshot) {
        unsubscribeSnapshot();
        unsubscribeSnapshot = null;
    }
    document.getElementById('loginUser').value = '';
    document.getElementById('loginPass').value = '';
    document.getElementById('mainDashboard').classList.add('hidden');
    document.getElementById('loginScreen').classList.remove('hidden');
}

function initApp() {
    document.getElementById('loginScreen').classList.add('hidden');
    document.getElementById('mainDashboard').classList.remove('hidden');
    subscribeMangaCloud();
}

// ย้ายข้อมูลเก่าจาก doc("mangavault/my_library") มาเป็นแยกเอกสารอัตโนมัติ (ถ้ามี)
async function migrateLegacyDocIfNeeded() {
    try {
        const legacyRef = db.collection("mangavault").doc("my_library");
        const legacySnap = await legacyRef.get();
        if (legacySnap.exists) {
            const legacyItems = legacySnap.data().items || [];
            if (Array.isArray(legacyItems) && legacyItems.length > 0) {
                const batch = db.batch();
                legacyItems.forEach((item, idx) => {
                    const docId = String(item.id || `${Date.now()}_${idx}`);
                    const docRef = mangaCollection.doc(docId);
                    batch.set(docRef, {
                        title: String(item.title || 'ไม่ระบุชื่อ'),
                        chapter: Number(item.chapter) || 0,
                        status: ['reading', 'waiting', 'completed'].includes(item.status) ? item.status : 'reading',
                        cover: String(item.cover || DEFAULT_COVER),
                        readUrl: String(item.readUrl || ''),
                        notes: String(item.notes || ''),
                        updatedAt: Number(item.updatedAt) || (Date.now() - idx * 1000)
                    }, { merge: true });
                });
                await batch.commit();
                await legacyRef.delete();
                showToast(`ย้ายข้อมูลเดิม ${legacyItems.length} เรื่องสู่ระบบใหม่แล้ว`);
            }
        }
    } catch (err) {
        console.warn("Legacy migration check skipped:", err);
    }
}

function subscribeMangaCloud() {
    if (unsubscribeSnapshot) unsubscribeSnapshot();
    migrateLegacyDocIfNeeded();

    const statusDot = document.getElementById('connectionStatus');
    const statusText = document.getElementById('statusText');

    unsubscribeSnapshot = mangaCollection
        .orderBy("updatedAt", "desc")
        .onSnapshot((snapshot) => {
            mangaList = snapshot.docs.map(doc => ({
                id: doc.id,
                ...doc.data()
            }));
            statusDot.className = "inline-block w-2 h-2 rounded-full bg-emerald-500 animate-pulse";
            statusText.textContent = "เชื่อมต่อ Firebase Cloud แล้ว (Realtime)";
            renderManga();
        }, (error) => {
            console.error("Firestore listener error:", error);
            statusDot.className = "inline-block w-2 h-2 rounded-full bg-red-500";
            statusText.textContent = "การเชื่อมต่อ Cloud ขัดข้อง";
            showToast("ซิงค์ข้อมูลจาก Cloud ไม่สำเร็จ", true);
        });
}

function renderManga() {
    const grid = document.getElementById('mangaGrid');
    const emptyState = document.getElementById('emptyState');
    const searchKeyword = document.getElementById('searchInput').value.trim().toLowerCase();
    const countBadge = document.getElementById('totalCountBadge');

    countBadge.textContent = `${mangaList.length} เรื่อง`;
    grid.innerHTML = '';

    const filtered = mangaList.filter(m => {
        const matchStatus = currentFilter === 'all' || m.status === currentFilter;
        const titleMatch = (m.title || '').toLowerCase().includes(searchKeyword);
        const notesMatch = (m.notes || '').toLowerCase().includes(searchKeyword);
        return matchStatus && (titleMatch || notesMatch);
    });

    if (filtered.length === 0) {
        emptyState.classList.remove('hidden');
        emptyState.classList.add('flex');
        return;
    } else {
        emptyState.classList.remove('flex');
        emptyState.classList.add('hidden');
    }

    filtered.forEach(m => {
        let badgeClass = '', badgeText = '';
        if (m.status === 'reading') {
            badgeClass = 'bg-sky-500/20 text-sky-400 border-sky-500/30';
            badgeText = 'กำลังอ่าน';
        } else if (m.status === 'waiting') {
            badgeClass = 'bg-amber-500/20 text-amber-400 border-amber-500/30';
            badgeText = 'รอตอนใหม่';
        } else {
            badgeClass = 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30';
            badgeText = 'จบแล้ว';
        }

        const safeTitle = escapeHTML(m.title || 'ไม่ระบุชื่อ');
        const safeNotes = escapeHTML(m.notes || '');
        const safeId = escapeHTML(m.id);
        const coverImg = (m.cover && (m.cover.startsWith('data:image/') || isSafeUrl(m.cover)))
            ? m.cover
            : DEFAULT_COVER;
        const hasReadUrl = isSafeUrl(m.readUrl);
        const safeReadUrl = hasReadUrl ? escapeHTML(m.readUrl) : '#';

        const card = document.createElement('div');
        card.className = "glass-card rounded-2xl overflow-hidden border border-white/10 flex flex-col justify-between shadow-xl hover:border-purple-500/30 transition group";
        card.innerHTML = `
            <div>
                <div class="relative h-48 overflow-hidden bg-dark-800">
                    <img src="${coverImg}" alt="${safeTitle}" referrerpolicy="no-referrer"
                        class="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                        onerror="this.onerror=null; this.src='${DEFAULT_COVER}';">
                    <div class="absolute inset-0 bg-gradient-to-t from-dark-900 via-transparent to-transparent"></div>
                    <span class="absolute top-3 left-3 px-2.5 py-1 rounded-lg text-[10px] font-medium border backdrop-blur-md ${badgeClass}">${badgeText}</span>
                    <div class="absolute top-3 right-3 flex gap-1.5">
                        <button onclick="openEditModal('${safeId}')" title="แก้ไข"
                            class="w-8 h-8 rounded-lg bg-dark-900/80 hover:bg-purple-600 text-gray-300 hover:text-white flex items-center justify-center border border-white/10 text-xs transition">
                            <i class="fa-solid fa-pen"></i>
                        </button>
                        <button onclick="deleteManga('${safeId}')" title="ลบ"
                            class="w-8 h-8 rounded-lg bg-dark-900/80 hover:bg-red-600 text-gray-300 hover:text-white flex items-center justify-center border border-white/10 text-xs transition">
                            <i class="fa-solid fa-trash"></i>
                        </button>
                    </div>
                </div>
                <div class="p-4">
                    <h3 class="font-bold text-white text-sm line-clamp-1 mb-2" title="${safeTitle}">${safeTitle}</h3>
                    <div class="flex items-center justify-between bg-dark-800/80 px-3 py-2 rounded-xl border border-gray-700/60 mb-3">
                        <span class="text-xs text-gray-400">ตอนล่าสุด</span>
                        <div class="flex items-center gap-2">
                            <input type="number" value="${Number(m.chapter) || 0}" min="0" step="0.5"
                                onchange="updateChapterDirect('${safeId}', this.value)"
                                class="w-16 bg-dark-900 border border-gray-700 rounded-lg px-2 py-1 text-xs text-center text-white font-bold focus:outline-none focus:border-purple-500">
                            <button onclick="incrementChapter('${safeId}')" title="เพิ่มตอน +1"
                                class="w-7 h-7 bg-purple-600 hover:bg-purple-500 text-white rounded-lg flex items-center justify-center text-xs shadow transition">+1</button>
                        </div>
                    </div>
                    ${safeNotes ? `<p class="text-xs text-gray-400 line-clamp-2 italic mb-2"><i class="fa-solid fa-note-sticky mr-1 text-purple-400"></i> ${safeNotes}</p>` : ''}
                </div>
            </div>
            <div class="p-4 pt-0">
                ${hasReadUrl
                    ? `<a href="${safeReadUrl}" target="_blank" rel="noopener noreferrer"
                        class="w-full emerald-gradient text-white py-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 shadow-lg hover:opacity-95 transition">
                        <i class="fa-solid fa-book-reader"></i> อ่านออนไลน์
                       </a>`
                    : `<button type="button" disabled
                        class="w-full bg-dark-800 text-gray-500 border border-gray-700/70 py-2.5 rounded-xl text-xs font-medium flex items-center justify-center gap-2 cursor-not-allowed">
                        <i class="fa-solid fa-link-slash"></i> ไม่มีลิงก์อ่าน
                       </button>`
                }
            </div>
        `;
        grid.appendChild(card);
    });
}

function setFilter(status) {
    currentFilter = status;
    document.querySelectorAll('.filter-tab').forEach(btn => {
        btn.className = "filter-tab px-4 py-2 rounded-xl text-xs font-medium bg-dark-800 text-gray-400 hover:text-white border border-gray-700 transition whitespace-nowrap";
    });
    document.getElementById('tab-' + status).className = "filter-tab px-4 py-2 rounded-xl text-xs font-medium bg-purple-600 text-white shadow transition whitespace-nowrap";
    renderManga();
}

function filterManga() { renderManga(); }

async function incrementChapter(id) {
    const m = mangaList.find(item => item.id === id);
    if (!m) return;
    const nextChapter = (Number(m.chapter) || 0) + 1;
    try {
        await mangaCollection.doc(id).update({
            chapter: nextChapter,
            updatedAt: Date.now()
        });
        showToast(`อัปเดตเป็นตอนที่ ${nextChapter}`);
    } catch (err) {
        console.error(err);
        showToast("อัปเดตตอนไม่สำเร็จ", true);
    }
}

async function updateChapterDirect(id, val) {
    const nextChapter = Math.max(0, Number(val) || 0);
    try {
        await mangaCollection.doc(id).update({
            chapter: nextChapter,
            updatedAt: Date.now()
        });
        showToast(`บันทึกตอนที่ ${nextChapter} แล้ว`);
    } catch (err) {
        console.error(err);
        showToast("บันทึกเลขตอนไม่สำเร็จ", true);
    }
}

async function deleteManga(id) {
    const target = mangaList.find(item => item.id === id);
    const label = target ? `"${target.title}"` : "รายการนี้";
    if (confirm(`ยืนยันการลบ ${label} ออกจากคลังใช่หรือไม่?`)) {
        try {
            await mangaCollection.doc(id).delete();
            showToast("ลบรายการเรียบร้อยแล้ว");
        } catch (err) {
            console.error(err);
            showToast("ลบข้อมูลไม่สำเร็จ", true);
        }
    }
}

function openAddModal() {
    document.getElementById('modalTitle').innerHTML = '<i class="fa-solid fa-book-bookmark text-purple-400"></i> เพิ่มมังงะใหม่';
    document.getElementById('mangaForm').reset();
    document.getElementById('mangaId').value = '';
    document.getElementById('mangaChapter').value = '1';
    clearCoverImage();
    document.getElementById('mangaModal').classList.remove('hidden');
    document.getElementById('mangaTitle').focus();
}

function openEditModal(id) {
    const m = mangaList.find(item => item.id === id);
    if (!m) return;
    document.getElementById('modalTitle').innerHTML = '<i class="fa-solid fa-pen-to-square text-purple-400"></i> แก้ไขข้อมูลมังงะ';
    document.getElementById('mangaId').value = m.id;
    document.getElementById('mangaTitle').value = m.title || '';
    document.getElementById('mangaChapter').value = Number(m.chapter) || 0;
    document.getElementById('mangaStatus').value = m.status || 'reading';
    document.getElementById('mangaCover').value = m.cover || '';
    document.getElementById('mangaReadUrl').value = m.readUrl || '';
    document.getElementById('mangaNotes').value = m.notes || '';

    if (m.cover) {
        document.getElementById('imagePreview').src = m.cover;
        document.getElementById('imagePreviewContainer').classList.remove('hidden');
        document.getElementById('imagePreviewContainer').classList.add('flex');
        document.getElementById('pastePrompt').classList.add('hidden');
        if (m.cover.startsWith('http')) {
            document.getElementById('mangaCoverUrl').value = m.cover;
        }
    } else {
        clearCoverImage();
    }
    document.getElementById('mangaModal').classList.remove('hidden');
}

function closeModal() {
    document.getElementById('mangaModal').classList.add('hidden');
}

async function saveManga(e) {
    e.preventDefault();
    if (isSaving) return;

    const id = document.getElementById('mangaId').value.trim();
    const title = document.getElementById('mangaTitle').value.trim();
    const chapter = Math.max(0, Number(document.getElementById('mangaChapter').value) || 0);
    const status = document.getElementById('mangaStatus').value;
    const urlInputVal = document.getElementById('mangaCoverUrl').value.trim();
    let cover = document.getElementById('mangaCover').value.trim();
    const readUrl = document.getElementById('mangaReadUrl').value.trim();
    const notes = document.getElementById('mangaNotes').value.trim();

    if (!title) {
        showToast("กรุณากรอกชื่อเรื่อง", true);
        return;
    }

    if (urlInputVal && isSafeUrl(urlInputVal)) {
        cover = urlInputVal;
    } else if (!cover || (!cover.startsWith('data:image/') && !isSafeUrl(cover))) {
        cover = DEFAULT_COVER;
    }

    const payload = {
        title,
        chapter,
        status,
        cover,
        readUrl: isSafeUrl(readUrl) ? readUrl : '',
        notes,
        updatedAt: Date.now()
    };

    const saveBtn = document.getElementById('saveBtn');
    isSaving = true;
    saveBtn.disabled = true;
    saveBtn.textContent = "กำลังบันทึก...";

    try {
        if (id) {
            await mangaCollection.doc(id).set(payload, { merge: true });
            showToast("อัปเดตข้อมูลสำเร็จ");
        } else {
            const newId = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
            await mangaCollection.doc(newId).set(payload);
            showToast("เพิ่มเรื่องใหม่ลง Cloud แล้ว");
        }
        closeModal();
    } catch (err) {
        console.error("Error saving manga:", err);
        showToast("บันทึกไม่สำเร็จ อาจติดขนาดไฟล์หรือการเชื่อมต่อ", true);
    } finally {
        isSaving = false;
        saveBtn.disabled = false;
        saveBtn.textContent = "บันทึกข้อมูล";
    }
}

function exportJSON() {
    const cleanData = mangaList.map(({ id, title, chapter, status, cover, readUrl, notes, updatedAt }) => ({
        id, title, chapter, status, cover, readUrl, notes, updatedAt
    }));
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(cleanData, null, 2));
    const dlAnchor = document.createElement('a');
    dlAnchor.setAttribute("href", dataStr);
    dlAnchor.setAttribute("download", `mangavault_backup_${new Date().toISOString().slice(0,10)}.json`);
    document.body.appendChild(dlAnchor);
    dlAnchor.click();
    dlAnchor.remove();
    showToast("ดาวน์โหลดไฟล์สำรอง JSON แล้ว");
}

async function importJSON(event) {
    const file = event.target.files[0];
    if (!file) return;
    try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (!Array.isArray(parsed)) {
            throw new Error("Invalid format");
        }
        if (!confirm(`ต้องการนำเข้าข้อมูลจำนวน ${parsed.length} รายการขึ้น Firebase Cloud ใช่หรือไม่?`)) {
            event.target.value = '';
            return;
        }

        const batch = db.batch();
        parsed.forEach((item, idx) => {
            if (!item || !item.title) return;
            const docId = String(item.id || `${Date.now()}_${idx}`);
            const docRef = mangaCollection.doc(docId);
            batch.set(docRef, {
                title: String(item.title).trim(),
                chapter: Math.max(0, Number(item.chapter) || 0),
                status: ['reading', 'waiting', 'completed'].includes(item.status) ? item.status : 'reading',
                cover: (item.cover && (item.cover.startsWith('data:image/') || isSafeUrl(item.cover))) ? item.cover : DEFAULT_COVER,
                readUrl: isSafeUrl(item.readUrl) ? item.readUrl : '',
                notes: String(item.notes || ''),
                updatedAt: Number(item.updatedAt) || (Date.now() - idx * 1000)
            }, { merge: true });
        });

        await batch.commit();
        showToast(`นำเข้าข้อมูล ${parsed.length} รายการสำเร็จ`);
    } catch (err) {
        console.error("Import error:", err);
        showToast("ไฟล์ JSON ไม่ถูกต้องหรือนำเข้าไม่สำเร็จ", true);
    } finally {
        event.target.value = '';
    }
}