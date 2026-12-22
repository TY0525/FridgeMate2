// 將 Firebase 控制台的網頁應用程式設定貼到這裡
const firebaseConfig = {
    apiKey: "AIzaSyD_osTGo2NH4LRhrH-qdqW3LxPMTmi4S78",
    authDomain: "fridgemate-1ed9e.firebaseapp.com",
    databaseURL: "https://fridgemate-1ed9e-default-rtdb.asia-southeast1.firebasedatabase.app",
    projectId: "fridgemate-1ed9e",
    appId: "1:547736910306:web:5be231fec7191f934b21bb"
};

// 未設定時，只在本頁記憶體中試用。重新整理會清空。
function preview() {
    uid = "preview";
    let lists = {foods:foods, messages:messages};
    let id = 0;
    database = {
        async add(type,data) {
            lists[type][++id] = data;
            drawFoods();
            drawNotes();
        },
        async remove(type,key) {
            delete lists[type][key];
            drawFoods();
            drawNotes();
        },
        async less(key) {
            if (--foods[key].count === 0) delete foods[key];
            drawFoods();
        }
    };
    drawNotes();
    el("status").textContent = "單頁試用中 · 尚缺 " + (!firebaseConfig.apiKey ? "apiKey " : "appId") +
        " · 重新整理會清空資料";
    el("add").disabled = false;
}

// 透過 CDN 載入 Firebase，不需要安裝套件
async function connect() {
    const {initializeApp} = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js");
    const {getAuth, signInAnonymously} = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js");
    const {getDatabase, ref, push, remove, onValue, runTransaction, serverTimestamp} =
        await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js");
    const app = initializeApp(firebaseConfig);
    const login = await signInAnonymously(getAuth(app));
    uid = login.user.uid;
    const db = getDatabase(app);

    // 每位室友都讀寫同一組路徑
    database = {
        add(type,data) {
            if (type === "messages") data.time = serverTimestamp();
            return push(ref(db,type),data);
        },
        remove(type,key) {
            return remove(ref(db,type + "/" + key));
        },
        less(key) {
            // 若同時有人扣除，Firebase 會用最新資料重試。回傳 null 會刪除整筆。
            return runTransaction(ref(db,"foods/" + key), function(food) {
                if (!food) return null;
                if (food.count <= 1) return null;
                food.count--;
                return food;
            });
        }
    };
    // 兩份資料都讀取成功後才開放新增
    let online = false;
    let loadedFoods = false;
    let loadedNotes = false;
    function ready() {
        if (readyFailed) return;
        let readyToUse = online && loadedFoods && loadedNotes;
        el("add").disabled = !readyToUse;
        el("status").textContent = readyToUse ? "已連線 · 即時同步中" : "等待 Firebase 連線與資料載入…";
    }
    // 連線中斷時保留原畫面，重新連線後再更新狀態
    onValue(ref(db,".info/connected"),function(snapshot) {
        online = snapshot.val() === true;
        ready();
    });
    onValue(ref(db,"foods"),function(snapshot) {
        foods = snapshot.val() || {};
        drawFoods();
        loadedFoods = true;
        ready();
    },failed);
    onValue(ref(db,"messages"),function(snapshot) {
        messages = snapshot.val() || {};
        drawNotes();
        loadedNotes = true;
        ready();
    },failed);
}
function failed(error) {
    readyFailed = true;
    console.error(error);
    el("status").textContent = error.code === "PERMISSION_DENIED" ? "資料庫拒絕存取，請確認已發布 Realtime Database 規則後重新整理。" : "同步失敗，請檢查網路及匿名登入後重新整理。";
    el("add").disabled = true;
}
let readyFailed = false;
if (!firebaseConfig.apiKey || !firebaseConfig.appId) preview();
else connect().catch(failed);



