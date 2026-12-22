// 取得頁面元素
function el(id) {
    return document.getElementById(id);
}

const PRESET_AVATARS = ["🙂", "🐶", "🐱", "🐻", "🦊", "🐸", "🐧", "🍓"];
const MAGNET_EMOJIS = ["🧲", "⭐", "🍓", "🥛", "🍀", "💛", "🧸", "🍡"];

let userName = localStorage.getItem("fridgeName") || "";
let userAvatar = localStorage.getItem("fridgeAvatar") || PRESET_AVATARS[0];
let noteOffsets = JSON.parse(localStorage.getItem("fridgeNoteOffsets") || "{}");
let magnets = JSON.parse(localStorage.getItem("fridgeMagnets") || "{}");
let pendingMagnetKey = null;

let uid = "";
let opened = false;
let foods = {};
let messages = {};
let database;
el("status").textContent = "正在準備冰箱…";

// 頭像渲染與選擇（預設多挑一＋上傳）
function isImageAvatar(val) {
    return typeof val === "string" && val.startsWith("data:image/");
}
function renderAvatar(target, val) {
    target.textContent = "";
    const v = val || PRESET_AVATARS[0];
    if (isImageAvatar(v)) {
        const img = document.createElement("img");
        img.src = v;
        img.alt = "頭像";
        target.appendChild(img);
    } else {
        target.textContent = v;
    }
}
function renderPresets() {
    const box = el("presetAvatars");
    box.textContent = "";
    PRESET_AVATARS.forEach(function(emo) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "preset-btn" + (!isImageAvatar(userAvatar) && userAvatar === emo ? " selected" : "");
        btn.textContent = emo;
        btn.onclick = function() {
            userAvatar = emo;
            el("avatarFile").value = "";
            renderAvatar(el("loginAvatarPreview"), userAvatar);
            renderPresets();
        };
        box.appendChild(btn);
    });
}
el("avatarFile").onchange = function(e) {
    const file = e.target.files && e.target.files[0];
    if (!file || !file.type.startsWith("image/")) return;
    const reader = new FileReader();
    reader.onload = function() {
        const img = new Image();
        img.onload = function() {
            const canvas = document.createElement("canvas");
            canvas.width = canvas.height = 128;
            const ctx = canvas.getContext("2d");
            const side = Math.min(img.width, img.height);
            ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 128, 128);
            userAvatar = canvas.toDataURL("image/jpeg", 0.72);
            renderAvatar(el("loginAvatarPreview"), userAvatar);
            renderPresets();
        };
        img.src = reader.result;
    };
    reader.readAsDataURL(file);
};
el("clearAvatar").onclick = function() {
    userAvatar = PRESET_AVATARS[0];
    el("avatarFile").value = "";
    renderAvatar(el("loginAvatarPreview"), userAvatar);
    renderPresets();
};
renderAvatar(el("loginAvatarPreview"), userAvatar);
renderPresets();

// 登入和改名
function showBoard() {
    el("login").hidden = true;
    el("notes").hidden = false;
    el("magnetLayer").hidden = false;
    el("rename").hidden = false;
    el("rename").textContent = userName + " · 修改名字";
    el("actions").hidden = false;
    if (!Object.keys(magnets).length) {
        magnets = {
            m1: { emoji: "🍓", xPct: 18, yPct: 10 },
            m2: { emoji: "🥛", xPct: 82, yPct: 14 },
            m3: { emoji: "⭐", xPct: 52, yPct: 8 }
        };
        localStorage.setItem("fridgeMagnets", JSON.stringify(magnets));
    }
    switchView();
}
function switchView() {
    el("outside").hidden = opened;
    el("inside").hidden = !opened;
    el("addMagnet").hidden = opened;
    el("toggle").textContent = opened ? "關閉冰箱" : "打開冰箱";
    el("add").textContent = opened ? "＋ 新增食物" : "＋ 新增留言";
    if (opened) drawFoods();
    else { drawNotes(); drawMagnets(); }
}
if (userName) showBoard();
el("login").onsubmit = function(event) {
    event.preventDefault();
    let name = el("nickname").value.trim();
    if (!name) return alert("請輸入名字");
    userName = name;
    localStorage.setItem("fridgeName", name);
    localStorage.setItem("fridgeAvatar", userAvatar);
    showBoard();
};
el("rename").onclick = function() {
    el("inside").hidden = el("notes").hidden = el("magnetLayer").hidden = el("actions").hidden = el("rename").hidden = true;
    el("outside").hidden = el("login").hidden = el("back").hidden = false;
    el("nickname").value = userName;
    el("avatarFile").value = "";
    renderAvatar(el("loginAvatarPreview"), userAvatar);
    renderPresets();
    el("nickname").focus();
};
el("back").onclick = showBoard;
el("toggle").onclick = function() {
    opened = !opened;
    switchView();
};

// 貼磁鐵（無限個）
el("addMagnet").onclick = function() {
    const id = "m_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6);
    magnets[id] = {
        emoji: MAGNET_EMOJIS[Math.floor(Math.random() * MAGNET_EMOJIS.length)],
        xPct: 12 + Math.random() * 76,
        yPct: 8 + Math.random() * 78
    };
    localStorage.setItem("fridgeMagnets", JSON.stringify(magnets));
    drawMagnets();
};
el("magnetRemoveCancel").onclick = function() {
    pendingMagnetKey = null;
    el("magnetModal").close();
};
el("magnetRemoveConfirm").onclick = function() {
    if (!pendingMagnetKey) return;
    delete magnets[pendingMagnetKey];
    pendingMagnetKey = null;
    localStorage.setItem("fridgeMagnets", JSON.stringify(magnets));
    el("magnetModal").close();
    drawMagnets();
};

// 滑鼠直接拖曳（依初始游標與元素中心的差值移動，不跳動）
function attachDrag(elem, container, rot, onDrop, onClick) {
    let moved = false, startX = 0, startY = 0, offsetX = 0, offsetY = 0;
    let finalX = null, finalY = null;

    elem.onpointerdown = function(e) {
        if (e.target.tagName === "BUTTON" && elem.tagName !== "BUTTON") return;
        if (e.button !== 0 && e.pointerType === "mouse") return;
        moved = false;
        startX = e.clientX;
        startY = e.clientY;
        const r = elem.getBoundingClientRect();
        offsetX = e.clientX - (r.left + r.width / 2);
        offsetY = e.clientY - (r.top + r.height / 2);
        finalX = finalY = null;
        elem.setPointerCapture(e.pointerId);
        elem.classList.add("dragging");
    };
    elem.onpointermove = function(e) {
        if (!elem.classList.contains("dragging")) return;
        if (Math.hypot(e.clientX - startX, e.clientY - startY) > 4) moved = true;
        const cr = container.getBoundingClientRect();
        const cx = Math.max(cr.left + 20, Math.min(cr.right - 20, e.clientX - offsetX));
        const cy = Math.max(cr.top + 20, Math.min(cr.bottom - 20, e.clientY - offsetY));
        finalX = ((cx - cr.left) / cr.width) * 100;
        finalY = ((cy - cr.top) / cr.height) * 100;
        elem.style.left = finalX + "%";
        elem.style.top = finalY + "%";
        elem.style.transform = `translate3d(-50%, -50%, 0) rotate(${rot}deg)`;
    };
    function finish() {
        if (!elem.classList.contains("dragging")) return;
        elem.classList.remove("dragging");
        if (!moved && onClick) { onClick(); return; }
        if (finalX !== null && finalY !== null) onDrop(finalX, finalY);
    }
    elem.onpointerup = finish;
    elem.onpointercancel = finish;
}

// 新增表單只檢查目前要填寫的欄位（維持原本 Firebase 欄位結構）
el("add").onclick = function() {
    el("editor").reset();
    el("foodFields").hidden = !opened;
    el("messageFields").hidden = opened;
    el("food").disabled = el("qty").disabled = el("expiry").disabled = !opened;
    el("message").disabled = opened;
    el("heading").textContent = opened ? "新增食物" : "新增留言";
    el("author").textContent = (opened ? "購買者：" : "留言者：") + userName;
    el("save").textContent = opened ? "確認新增" : "發布";
    el("popup").showModal();
};
el("cancel").onclick = function() { el("popup").close(); };
el("editor").onsubmit = async function(event) {
    event.preventDefault();
    let data;
    if (opened) {
        let name = el("food").value.trim();
        let count = Number(el("qty").value);
        let date = el("expiry").value;
        if (!name || !Number.isInteger(count) || count < 1 || !date) return alert("請完整填寫食物資料");
        data = {name:name, buyer:userName, count:count, date:date};
    } else {
        let content = el("message").value.trim();
        if (!content) return alert("請輸入留言");
        data = {author:userName, content:content, color:el("color").value, uid:uid, time:Date.now()};
    }
    el("save").disabled = true;
    try {
        await database.add(opened ? "foods" : "messages", data);
        el("popup").close();
    } catch (error) {
        showError(error);
    }
    el("save").disabled = false;
};
function showError(error) {
    console.error(error);
    alert("操作失敗，請檢查網路及 Firebase 權限。");
}

// 使用文字節點顯示室友輸入的內容
function append(box, tag, text) {
    let item = document.createElement(tag);
    item.textContent = text;
    box.appendChild(item);
    return item;
}
function drawNotes() {
    let board = el("notes");
    board.textContent = "";
    let keys = Object.keys(messages).reverse();
    if (!keys.length) {
        append(board, "p", "還沒有留言，貼上第一張便利貼吧！").className = "empty-notes";
        return;
    }
    keys.forEach(function(key, idx) {
        let note = messages[key];
        let card = append(board, "article", "");
        card.className = note.color || "yellow";
        const pos = noteOffsets[key] || {
            xPct: 24 + ((idx * 27) % 52),
            yPct: 24 + ((idx * 23) % 52)
        };
        const rot = idx % 2 === 0 ? -2 : 2;
        card.style.left = pos.xPct + "%";
        card.style.top = pos.yPct + "%";
        card.style.transform = `translate3d(-50%, -50%, 0) rotate(${rot}deg)`;

        append(card, "b", note.author);
        append(card, "p", note.content);
        let d = new Date(note.time);
        append(card, "small", (d.getMonth() + 1) + "/" + d.getDate() + " " + d.toTimeString().slice(0, 5));
        if (note.uid === uid) {
            append(card, "button", "刪除").onclick = function() {
                database.remove("messages", key).then(function() {
                    delete noteOffsets[key];
                    localStorage.setItem("fridgeNoteOffsets", JSON.stringify(noteOffsets));
                }).catch(showError);
            };
        }
        attachDrag(card, board, rot, function(nx, ny) {
            noteOffsets[key] = { xPct: nx, yPct: ny };
            localStorage.setItem("fridgeNoteOffsets", JSON.stringify(noteOffsets));
        });
    });
}

function drawMagnets() {
    let layer = el("magnetLayer");
    layer.textContent = "";
    Object.entries(magnets).forEach(function([key, m]) {
        let btn = document.createElement("button");
        btn.type = "button";
        btn.className = "magnet-item";
        btn.textContent = m.emoji || "🧲";
        btn.style.left = (m.xPct ?? 50) + "%";
        btn.style.top = (m.yPct ?? 12) + "%";
        btn.style.transform = "translate3d(-50%, -50%, 0)";

        attachDrag(
            btn,
            el("outside"),
            0,
            function(nx, ny) {
                magnets[key].xPct = nx;
                magnets[key].yPct = ny;
                localStorage.setItem("fridgeMagnets", JSON.stringify(magnets));
            },
            function() {
                pendingMagnetKey = key;
                el("magnetModalIcon").textContent = m.emoji || "🧲";
                el("magnetModal").showModal();
            }
        );
        layer.appendChild(btn);
    });
}

// 用本地年月日計算距離到期的天數
function drawFoods() {
    let shelf = el("inside");
    shelf.textContent = "";
    let now = new Date();
    let today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    if (!Object.keys(foods).length) append(shelf, "section", "冰箱裡還沒有食物");
    let i = 0;
    for (let key in foods) {
        let food = foods[key];
        let row = append(shelf, "section", "");
        row.style.animationDelay = Math.min(i++ * 40, 200) + "ms";
        append(row, "b", food.name);
        append(row, "div", "購買者：" + food.buyer + "　剩餘數量：" + food.count);
        let days = (Date.parse(food.date) - today) / 86400000;
        let hint = "";
        if (days < 0) hint = "已過期";
        else if (days === 0) hint = "今天到期";
        else if (days === 1) hint = "明天到期";
        else if (days <= 3) hint = "剩 " + days + " 天";
        let date = append(row, "div", "有效期限：" + food.date + " " + hint);
        if (days <= 0) date.className = "late";
        else if (days <= 3) date.className = "soon";
        append(row, "button", "－1").onclick = function() {
            database.less(key).catch(showError);
        };
        append(row, "button", "刪除").onclick = function() {
            if (confirm("確定要刪除這項食物嗎？")) database.remove("foods", key).catch(showError);
        };
    }
}
setInterval(drawFoods, 60000);
el("add").disabled = true;
