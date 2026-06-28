(function () {
    const SESSION_KEY = "paulAutoUser";
    const QUEUE_KEY = "paulAutoOfflineQueue";
    const GST_RATE = 0.18;
    const LOW_STOCK_THRESHOLD = 3;
    const DEFAULT_SETTINGS = Object.freeze({
        business: {
            name: "Paul Automobile",
            gstin: "19CTMPP2543J1Z5",
            address: "",
            phone: "",
            bankName: "UCO BANK",
            bankBranch: "Dankuni Branch",
            accountNo: "21390210002438",
            ifsc: "UCBA0002139",
            upi: "9330005462@ucobank",
            invoiceFooter: "Thank you."
        },
        invoice: {
            gstPercent: 18,
            invoicePrefix: "PA",
            defaultPaymentMode: "Cash",
            paymentModes: ["Cash", "UPI", "Bank Transfer", "Card", "Credit"]
        },
        stock: {
            lowStockThreshold: LOW_STOCK_THRESHOLD,
            purchaseCoverDays: 21
        },
        features: {
            dashboard: true,
            billing: true,
            inventory: true,
            partsFinder: true,
            keyCustomer: true,
            proTools: true,
            developerOptions: true,
            userManual: true,
            tataTools: true,
            smartImport: true,
            backupRestore: true,
            auditLog: true,
            usersRoles: true
        },
        developerAuth: {
            email: "surajitpl2019fdg@gmail.com",
            password: "PAULAUTOMOBILE_2026",
            updatedAt: 0,
            updatedBy: "system"
        },
        theme: {
            primaryColor: "#00d2ff",
            accentColor: "#f26522"
        }
    });

    const pageFeatureMap = {
        "home.html": "dashboard",
        "billing.html": "billing",
        "new_index.html": "inventory",
        "parts_finder.html": "partsFinder",
        "key_customer.html": "keyCustomer",
        "pro_tools.html": "proTools",
        "developer_options.html": "developerOptions",
        "user_manual.html": "userManual"
    };

    const hrefFeatureMap = {
        "home.html": "dashboard",
        "billing.html": "billing",
        "new_index.html": "inventory",
        "parts_finder.html": "partsFinder",
        "key_customer.html": "keyCustomer",
        "pro_tools.html": "proTools",
        "developer_options.html": "developerOptions",
        "user_manual.html": "userManual"
    };

    const roles = {
        owner: {
            label: "Owner",
            permissions: ["dashboard", "billing", "inventory", "parts", "customers", "payments", "supplier", "backup", "audit", "users", "admin"]
        },
        manager: {
            label: "Manager",
            permissions: ["dashboard", "billing", "inventory", "parts", "customers", "payments", "supplier"]
        },
        billing: {
            label: "Billing Staff",
            permissions: ["dashboard", "billing", "parts", "customers", "payments"]
        },
        store: {
            label: "Store Staff",
            permissions: ["dashboard", "inventory", "parts", "supplier"]
        },
        viewer: {
            label: "Viewer",
            permissions: ["dashboard", "parts"]
        }
    };

    const firebaseConfig = {
        apiKey: "AIzaSyBSOKAzfzDGe9eEXqSPhtStRLQNIIii-KY",
        authDomain: "paulautomobile-f5cb5.firebaseapp.com",
        databaseURL: "https://paulautomobile-f5cb5-default-rtdb.firebaseio.com",
        projectId: "paulautomobile-f5cb5",
        storageBucket: "paulautomobile-f5cb5.firebasestorage.app",
        messagingSenderId: "66772205496",
        appId: "1:66772205496:web:d5f94be95583be9e49594d"
    };

    const DATA_PATHS = Object.freeze([
        "audit_logs",
        "auth",
        "counters",
        "inventory",
        "key_customers",
        "payments",
        "purchase_orders",
        "purchases",
        "returns",
        "sales",
        "settings",
        "stock_ledger",
        "suppliers",
        "users",
        "vault"
    ]);

    function db() {
        return firebase.database();
    }

    function now() {
        return Date.now();
    }

    function userKey(username) {
        return String(username || "")
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9_-]/g, "_")
            .replace(/^_+|_+$/g, "") || "user";
    }

    function escapeHtml(value) {
        return String(value ?? "").replace(/[&<>"']/g, (char) => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        }[char]));
    }

    function toNumber(value) {
        const number = parseFloat(String(value ?? "").replace(/,/g, ""));
        return Number.isFinite(number) ? number : 0;
    }

    function formatMoney(amount) {
        return toNumber(amount).toLocaleString("en-IN", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });
    }

    function roundMoney(value) {
        return Math.round((toNumber(value) + Number.EPSILON) * 100) / 100;
    }

    function cloneSettings(value) {
        return JSON.parse(JSON.stringify(value));
    }

    function mergeDeep(target, source) {
        if (!source || typeof source !== "object") return target;
        Object.keys(source).forEach((key) => {
            const value = source[key];
            if (value && typeof value === "object" && !Array.isArray(value)) {
                target[key] = mergeDeep(target[key] && typeof target[key] === "object" && !Array.isArray(target[key]) ? target[key] : {}, value);
            } else {
                target[key] = value;
            }
        });
        return target;
    }

    function normalizeSettings(settings) {
        return mergeDeep(cloneSettings(DEFAULT_SETTINGS), settings || {});
    }

    async function readSettings(database) {
        const snap = await database.ref("settings").once("value");
        return normalizeSettings(snap.val() || {});
    }

    function pageFeature(pageName) {
        const page = pageName || location.pathname.split("/").pop() || "home.html";
        return pageFeatureMap[page] || "";
    }

    function featureFromHref(href) {
        const raw = String(href || "").split("?")[0].split("#")[0];
        const page = raw.split("/").pop();
        return hrefFeatureMap[page] || "";
    }

    async function isFeatureEnabled(database, feature) {
        if (!feature || isOwner()) return true;
        const settings = await readSettings(database);
        return settings.features[feature] !== false;
    }

    async function requireFeature(database, feature, message) {
        const enabled = await isFeatureEnabled(database, feature || pageFeature());
        if (enabled) return true;
        alert(message || "This feature is currently turned off by owner/admin.");
        window.location.href = "home.html";
        return false;
    }

    async function applySettingsToNav(database) {
        try {
            const settings = await readSettings(database);
            const owner = isOwner();
            document.querySelectorAll("a[href], .nav-link[data-feature]").forEach((link) => {
                const feature = link.dataset.feature || featureFromHref(link.getAttribute("href"));
                if (!feature || settings.features[feature] !== false || owner) return;
                link.style.display = "none";
            });
            document.querySelectorAll("[data-feature-toggle]").forEach((element) => {
                const feature = element.getAttribute("data-feature-toggle");
                if (!feature || settings.features[feature] !== false || owner) return;
                element.style.display = "none";
            });
            return settings;
        } catch (error) {
            return normalizeSettings({});
        }
    }

    function splitGstIncludedPrice(amount, rate) {
        const gstRate = Number.isFinite(rate) ? rate : GST_RATE;
        const total = roundMoney(amount);
        if (total <= 0) return { taxable: 0, gst: 0, total: 0, gstRate };
        const taxable = roundMoney(total / (1 + gstRate));
        return {
            taxable,
            gst: roundMoney(total - taxable),
            total,
            gstRate
        };
    }

    function normalizeInventoryPricing(inclusivePrice) {
        const pricing = splitGstIncludedPrice(inclusivePrice, GST_RATE);
        return {
            price: pricing.taxable.toFixed(2),
            gstAmount: pricing.gst.toFixed(2),
            total: pricing.total.toFixed(2),
            gstRate: GST_RATE,
            priceMode: "GST_INCLUDED_INPUT"
        };
    }

    function getInventoryInclusivePrice(item) {
        const data = item || {};
        const total = toNumber(data.total);
        if (total > 0) return total;

        const price = toNumber(data.price);
        if (data.priceMode === "GST_INCLUDED_INPUT") {
            return roundMoney(price + toNumber(data.gstAmount));
        }
        return roundMoney(price * (1 + GST_RATE));
    }

    function getInventoryTaxablePrice(item) {
        const data = item || {};
        const price = toNumber(data.price);
        if (price > 0 && data.priceMode === "GST_INCLUDED_INPUT") return price;
        const inclusive = getInventoryInclusivePrice(data);
        return inclusive > 0 ? splitGstIncludedPrice(inclusive, GST_RATE).taxable : 0;
    }

    async function passwordHash(password) {
        if (!window.crypto || !crypto.subtle) {
            let hash = 0;
            const text = `paul-auto-v2:${password || ""}`;
            for (let i = 0; i < text.length; i++) hash = ((hash << 5) - hash + text.charCodeAt(i)) | 0;
            return `fallback-${Math.abs(hash)}`;
        }
        const data = new TextEncoder().encode(`paul-auto-v2:${password || ""}`);
        const hash = await crypto.subtle.digest("SHA-256", data);
        return Array.from(new Uint8Array(hash)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
    }

    function setSession(user) {
        const cleanUser = {
            username: user.username,
            displayName: user.displayName || user.username,
            role: user.role || "viewer",
            loginAt: now()
        };
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(cleanUser));
        sessionStorage.setItem("isLoggedIn", "true");
        return cleanUser;
    }

    function getSession() {
        try {
            const saved = sessionStorage.getItem(SESSION_KEY);
            if (saved) return JSON.parse(saved);
        } catch (error) {
            sessionStorage.removeItem(SESSION_KEY);
        }

        if (sessionStorage.getItem("isLoggedIn") === "true") {
            return { username: "legacy", displayName: "Legacy Admin", role: "owner", loginAt: now() };
        }
        return null;
    }

    function logout() {
        sessionStorage.removeItem(SESSION_KEY);
        sessionStorage.removeItem("isLoggedIn");
        window.location.href = "index.html";
    }

    function hasPermission(permission) {
        const user = getSession();
        if (!user) return false;
        if (user.role === "owner") return true;
        return Boolean(roles[user.role] && roles[user.role].permissions.includes(permission));
    }

    function isOwner() {
        const user = getSession();
        return Boolean(user && user.role === "owner");
    }

    function requireOwner(message) {
        if (isOwner()) return true;
        alert(message || "Only owner/admin login can change this.");
        return false;
    }

    function hasRole(allowedRoles) {
        const user = getSession();
        if (!user) return false;
        if (!allowedRoles || !allowedRoles.length) return true;
        if (user.role === "owner") return true;
        return allowedRoles.includes(user.role);
    }

    function requireAuth(allowedRoles) {
        const user = getSession();
        if (!user) {
            window.location.href = "index.html";
            return false;
        }
        if (!hasRole(allowedRoles || [])) {
            alert("This login does not have permission for this page.");
            window.location.href = "home.html";
            return false;
        }
        return true;
    }

    async function bootstrapUsers(database) {
        const adminRef = database.ref("users/admin");
        const adminSnap = await adminRef.once("value");
        if (!adminSnap.exists()) {
            await adminRef.set({
                username: "admin",
                displayName: "Owner Admin",
                role: "owner",
                active: true,
                passwordHash: await passwordHash("1234"),
                createdAt: now(),
                createdBy: "system"
            });
        }
    }

    async function login(database, username, password) {
        await bootstrapUsers(database);
        const key = userKey(username);
        const userSnap = await database.ref(`users/${key}`).once("value");
        const user = userSnap.val();
        const hash = await passwordHash(password);

        if (user && user.active !== false && user.passwordHash === hash) {
            const loginRole = key === "admin" ? "owner" : (user.role || "viewer");
            if (key === "admin" && user.role !== "owner") {
                await database.ref(`users/${key}/role`).set("owner");
            }
            const session = setSession({
                username: user.username || username,
                displayName: user.displayName || user.username || username,
                role: loginRole
            });
            await audit("LOGIN_SUCCESS", { username: session.username, role: session.role });
            return session;
        }

        const legacySnap = await database.ref("auth").once("value");
        const legacy = legacySnap.val();
        if (legacy && username === legacy.user && password === legacy.pass) {
            const session = setSession({ username, displayName: username, role: "owner" });
            await database.ref(`users/${key}`).set({
                username,
                displayName: username,
                role: "owner",
                active: true,
                passwordHash: hash,
                migratedAt: now()
            });
            await audit("LOGIN_LEGACY_MIGRATED", { username });
            return session;
        }

        await audit("LOGIN_FAILED", { username });
        throw new Error("Invalid username or password");
    }

    function getQueue() {
        try {
            return JSON.parse(localStorage.getItem(QUEUE_KEY) || "[]");
        } catch (error) {
            return [];
        }
    }

    function normalizePhone(value) {
        const digits = String(value || "").replace(/\D/g, "");
        if (digits.length === 10) return "91" + digits;
        if (digits.length === 12 && digits.startsWith("91")) return digits;
        if (digits.length > 10) return "91" + digits.slice(-10);
        return "";
    }

    function callUrl(value) {
        const phone = normalizePhone(value);
        return phone ? `tel:+${phone}` : "";
    }

    function whatsappUrl(value, message) {
        const phone = normalizePhone(value);
        if (!phone) return "";
        return `https://wa.me/${phone}?text=${encodeURIComponent(message || "Namaskar, Paul Automobile theke bolchi.")}`;
    }

    function contactActions(value, message) {
        const phone = normalizePhone(value);
        if (!phone) return "";
        const safeTel = `+${phone}`;
        const wa = whatsappUrl(phone, message);
        const btnStyle = "display:inline-flex;align-items:center;justify-content:center;margin-left:6px;padding:5px 8px;border-radius:6px;font-size:11px;font-weight:800;text-decoration:none;";
        return `<a href="tel:${safeTel}" style="${btnStyle}background:#0ea5e9;color:#001018;">Call</a><a href="${wa}" target="_blank" rel="noopener" style="${btnStyle}background:#25d366;color:#04170a;">WA</a>`;
    }

    function saveQueue(queue) {
        localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
    }

    function queueWrite(path, method, value, meta) {
        const queue = getQueue();
        queue.push({ path, method, value, meta: meta || {}, queuedAt: now() });
        saveQueue(queue);
    }

    async function performWrite(item) {
        const ref = db().ref(item.path);
        if (item.method === "set") return ref.set(item.value);
        if (item.method === "update") return ref.update(item.value);
        if (item.method === "remove") return ref.remove();
        if (item.method === "push") return ref.push(item.value);
        if (item.method === "stockSale") return deductInventoryForSale(db(), item.value.billItems || [], item.value.invoiceNo || "");
        throw new Error(`Unsupported queued write: ${item.method}`);
    }

    async function write(path, method, value, meta, options) {
        if ((options && options.forceQueue) || navigator.onLine === false) {
            queueWrite(path, method, value, meta);
            return { queued: true };
        }
        try {
            await performWrite({ path, method, value, meta });
            return { queued: false };
        } catch (error) {
            queueWrite(path, method, value, meta);
            return { queued: true, error };
        }
    }

    async function pushCloud(path, value, meta, options) {
        const ref = db().ref(path).push();
        const result = await write(`${path}/${ref.key}`, "set", value, meta, options);
        return { key: ref.key, queued: result.queued, error: result.error };
    }

    async function flushQueue() {
        if (navigator.onLine === false) return;
        const queue = getQueue();
        if (!queue.length) return;

        const remaining = [];
        for (const item of queue) {
            try {
                await performWrite(item);
                await audit("OFFLINE_WRITE_SYNCED", item.meta || {});
            } catch (error) {
                remaining.push(item);
            }
        }
        saveQueue(remaining);
    }

    async function audit(action, details) {
        try {
            const user = getSession() || { username: "anonymous", role: "guest" };
            const payload = {
                action,
                details: details || {},
                username: user.username,
                role: user.role,
                timestamp: now(),
                page: location.pathname.split("/").pop() || "index.html"
            };
            await db().ref("audit_logs").push(payload);
        } catch (error) {
            queueWrite("audit_logs", "push", {
                action,
                details: details || {},
                username: "queued",
                role: "queued",
                timestamp: now(),
                page: location.pathname.split("/").pop() || "index.html"
            }, { action: "audit_queue" });
        }
    }

    function getFiscalYear(date) {
        const d = date || new Date();
        const year = d.getFullYear();
        const startYear = d.getMonth() >= 3 ? year : year - 1;
        return `${startYear}-${String(startYear + 1).slice(-2)}`;
    }

    function invoiceKey(invoiceNo) {
        return String(invoiceNo || `INV-${now()}`)
            .trim()
            .replace(/[.#$/[\]]/g, "-")
            .replace(/-+/g, "-");
    }

    async function peekInvoiceNo(database) {
        const fiscalYear = getFiscalYear();
        const settings = await readSettings(database);
        const prefix = settings.invoice.invoicePrefix || "PA";
        const snap = await database.ref(`counters/invoices/${fiscalYear}`).once("value");
        const next = (parseInt(snap.val(), 10) || 0) + 1;
        return `${prefix}/${fiscalYear}/${String(next).padStart(4, "0")}`;
    }

    async function reserveInvoiceNo(database) {
        const fiscalYear = getFiscalYear();
        const settings = await readSettings(database);
        const prefix = settings.invoice.invoicePrefix || "PA";
        const ref = database.ref(`counters/invoices/${fiscalYear}`);
        const result = await ref.transaction((current) => (parseInt(current, 10) || 0) + 1);
        const seq = parseInt(result.snapshot.val(), 10) || 1;
        const invoiceNo = `${prefix}/${fiscalYear}/${String(seq).padStart(4, "0")}`;
        await audit("INVOICE_NUMBER_RESERVED", { invoiceNo });
        return invoiceNo;
    }

    async function findInventoryMatch(database, line) {
        if (line && line.inventoryKey) {
            const directSnap = await database.ref(`inventory/${line.inventoryKey}`).once("value");
            if (directSnap.exists()) {
                return { key: directSnap.key, ref: directSnap.ref, data: directSnap.val() || {} };
            }
        }

        const partNo = String(line && line.partNo || "").trim();
        if (partNo) {
            const partSnap = await database.ref("inventory").orderByChild("partNo").equalTo(partNo).once("value");
            let partMatch = null;
            partSnap.forEach((child) => {
                if (!partMatch) partMatch = { key: child.key, ref: child.ref, data: child.val() || {} };
            });
            if (partMatch) return partMatch;
        }

        const itemName = String(line && line.itemName || "").trim();
        if (!itemName) return null;

        let snap = await database.ref("inventory").orderByChild("partNo").equalTo(itemName).once("value");
        if (!snap.exists()) {
            snap = await database.ref("inventory").orderByChild("name").equalTo(itemName).once("value");
        }
        let match = null;
        snap.forEach((child) => {
            if (!match) match = { key: child.key, ref: child.ref, data: child.val() || {} };
        });
        return match;
    }

    async function recordStock(database, entry) {
        const payload = Object.assign({
            timestamp: now(),
            username: (getSession() || {}).username || "system"
        }, entry);
        await pushCloud("stock_ledger", payload, {
            action: "stock_ledger_entry",
            type: payload.type || "",
            sourceId: payload.sourceId || ""
        });
        await audit("STOCK_LEDGER_ENTRY", {
            type: payload.type,
            partName: payload.partName,
            qtyIn: payload.qtyIn || 0,
            qtyOut: payload.qtyOut || 0,
            sourceId: payload.sourceId || ""
        });
    }

    async function deductInventoryForSale(database, billItems, invoiceNo) {
        const items = Array.isArray(billItems) ? billItems : [];
        for (const line of items) {
            if (line.itemType !== "Part" || !line.itemName || toNumber(line.qty) <= 0) continue;
            const match = await findInventoryMatch(database, line);
            if (!match) {
                await recordStock(database, {
                    type: "SALE_OUT_UNMATCHED",
                    partName: line.itemName,
                    partNo: "",
                    qtyOut: toNumber(line.qty),
                    beforeQty: null,
                    afterQty: null,
                    source: "invoice",
                    sourceId: invoiceNo,
                    note: "Invoice item did not match inventory name or part number"
                });
                continue;
            }

            const beforeQty = toNumber(match.data.qty);
            const soldQty = toNumber(line.qty);
            const result = await match.ref.child("qty").transaction((current) => {
                const qty = toNumber(current);
                return Math.max(qty - soldQty, 0);
            });
            const afterQty = toNumber(result.snapshot.val());

            await recordStock(database, {
                inventoryKey: match.key,
                type: "SALE_OUT",
                partName: match.data.name || line.itemName,
                partNo: match.data.partNo || "",
                qtyOut: soldQty,
                beforeQty,
                afterQty,
                source: "invoice",
                sourceId: invoiceNo
            });
        }
    }

    function getSaleValues(item) {
        if (!item || item.status === "cancelled") return { total: 0, received: 0, returned: 0, due: 0 };
        const returned = toNumber(item.returnedAmt);
        const total = Math.max(toNumber(item.amount) - returned, 0);
        let received = toNumber(item.receivedAmt);
        if (!Number.isFinite(received)) received = 0;
        return { total, received, returned, due: Math.max(total - received, 0) };
    }

    async function recordPayment(database, saleKey, sale, amount, mode, note) {
        const payAmount = toNumber(amount);
        if (payAmount <= 0) throw new Error("Payment amount must be greater than zero.");

        const values = getSaleValues(sale);
        const newReceived = Math.min(values.received + payAmount, values.total);
        const payment = {
            saleKey,
            invoiceNo: sale.invoiceNo || saleKey,
            customer: sale.customer || "",
            amount: payAmount,
            mode: mode || "Cash",
            note: note || "",
            timestamp: now(),
            username: (getSession() || {}).username || "system"
        };
        await pushCloud("payments", payment, { action: "payment_recorded", invoiceNo: payment.invoiceNo });
        await write(`sales/${saleKey}`, "update", {
            receivedAmt: newReceived.toFixed(2),
            paymentStatus: newReceived >= values.total ? "paid" : "partial",
            updatedAt: now()
        });
        await audit("PAYMENT_RECORDED", { invoiceNo: sale.invoiceNo || saleKey, amount: payAmount, mode: payment.mode });
        return payment;
    }

    async function cancelInvoice(database, saleKey, sale, reason) {
        await write(`sales/${saleKey}`, "update", {
            status: "cancelled",
            cancelledAt: now(),
            cancelledBy: (getSession() || {}).username || "system",
            cancelReason: reason || ""
        });
        await audit("INVOICE_CANCELLED", { invoiceNo: sale.invoiceNo || saleKey, reason: reason || "" });
    }

    async function recordReturn(database, saleKey, sale, amount, note) {
        const returnAmount = toNumber(amount);
        if (returnAmount <= 0) throw new Error("Return amount must be greater than zero.");
        const currentReturned = toNumber(sale.returnedAmt);
        await pushCloud("returns", {
            saleKey,
            invoiceNo: sale.invoiceNo || saleKey,
            customer: sale.customer || "",
            amount: returnAmount,
            note: note || "",
            timestamp: now(),
            username: (getSession() || {}).username || "system"
        }, { action: "invoice_return", invoiceNo: sale.invoiceNo || saleKey });
        await write(`sales/${saleKey}`, "update", {
            returnedAmt: (currentReturned + returnAmount).toFixed(2),
            status: "returned",
            updatedAt: now()
        });
        await audit("INVOICE_RETURN_RECORDED", { invoiceNo: sale.invoiceNo || saleKey, amount: returnAmount });
    }

    function downloadJson(filename, data) {
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = filename;
        link.click();
        URL.revokeObjectURL(link.href);
    }

    async function createBackup(database) {
        const backup = {
            app: "Paul Automobile Control Center",
            version: 2,
            exportedAt: new Date().toISOString(),
            exportedBy: (getSession() || {}).username || "system",
            data: {}
        };
        for (const path of DATA_PATHS) {
            const snap = await database.ref(path).once("value");
            backup.data[path] = snap.val() || null;
        }
        await audit("BACKUP_EXPORTED", { paths: DATA_PATHS });
        return backup;
    }

    async function restoreBackup(database, backup) {
        if (!backup || !backup.data) throw new Error("Invalid backup file.");
        const updates = {};
        Object.keys(backup.data).forEach((path) => {
            updates[path] = backup.data[path] || null;
        });
        await database.ref().update(updates);
        await audit("BACKUP_RESTORED", { paths: Object.keys(backup.data) });
    }

    window.addEventListener("online", flushQueue);
    setTimeout(flushQueue, 1500);

    window.AppCore = {
        roles,
        DATA_PATHS,
        GST_RATE,
        LOW_STOCK_THRESHOLD,
        DEFAULT_SETTINGS,
        firebaseConfig,
        db,
        now,
        userKey,
        escapeHtml,
        toNumber,
        formatMoney,
        roundMoney,
        normalizeSettings,
        readSettings,
        pageFeature,
        isFeatureEnabled,
        requireFeature,
        applySettingsToNav,
        splitGstIncludedPrice,
        normalizeInventoryPricing,
        getInventoryInclusivePrice,
        getInventoryTaxablePrice,
        passwordHash,
        bootstrapUsers,
        login,
        logout,
        getSession,
        hasRole,
        hasPermission,
        isOwner,
        requireOwner,
        requireAuth,
        audit,
        write,
        pushCloud,
        flushQueue,
        getQueue,
        getFiscalYear,
        normalizePhone,
        callUrl,
        whatsappUrl,
        contactActions,
        invoiceKey,
        peekInvoiceNo,
        reserveInvoiceNo,
        deductInventoryForSale,
        recordStock,
        getSaleValues,
        recordPayment,
        cancelInvoice,
        recordReturn,
        downloadJson,
        createBackup,
        restoreBackup
    };
})();
