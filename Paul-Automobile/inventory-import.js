(function () {
    const db = firebase.database();
    const inventoryRef = db.ref("inventory");
    let inventoryByPartNo = {};
    let inventoryByName = {};
    let importRows = [];

    if (window.pdfjsLib) {
        pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
    }

    inventoryRef.on("value", (snapshot) => {
        const data = snapshot.val() || {};
        inventoryByPartNo = {};
        inventoryByName = {};
        Object.keys(data).forEach((key) => {
            const item = data[key] || {};
            const partNo = normalizeKey(item.partNo);
            const name = normalizeKey(item.name);
            if (partNo) inventoryByPartNo[partNo] = { key, item };
            if (name) inventoryByName[name] = { key, item };
        });
        if (importRows.length) renderReview();
    });

    function status(text) {
        const box = document.getElementById("smartImportStatus");
        if (box) box.innerText = text;
    }

    function normalizeKey(value) {
        return String(value || "").trim().toLowerCase();
    }

    function cleanText(value) {
        return String(value || "").replace(/\s+/g, " ").trim();
    }

    function toNumber(value) {
        const cleaned = String(value ?? "").replace(/[^\d.-]/g, "");
        const number = parseFloat(cleaned);
        return Number.isFinite(number) ? number : 0;
    }

    function toQty(value) {
        const number = parseInt(String(value ?? "").replace(/[^\d-]/g, ""), 10);
        return Number.isFinite(number) && number > 0 ? number : 0;
    }

    function headerName(value) {
        return cleanText(value).toLowerCase().replace(/[^a-z0-9]+/g, " ");
    }

    function findColumn(headers, candidates) {
        for (let i = 0; i < headers.length; i++) {
            const header = headerName(headers[i]);
            if (candidates.some((candidate) => header.includes(candidate))) return i;
        }
        return -1;
    }

    function detectHeader(rows) {
        const max = Math.min(rows.length, 12);
        let best = null;
        for (let i = 0; i < max; i++) {
            const row = rows[i] || [];
            const headers = row.map(headerName);
            let score = 0;
            if (findColumn(headers, ["part name", "item name", "description", "goods", "material"]) >= 0) score += 2;
            if (findColumn(headers, ["part no", "part number", "part code", "item code", "code", "material code"]) >= 0) score += 2;
            if (findColumn(headers, ["qty", "quantity", "stock", "pcs", "balance"]) >= 0) score += 1;
            if (findColumn(headers, ["price", "rate", "mrp", "sale", "selling"]) >= 0) score += 1;
            if (score > (best ? best.score : 0)) best = { index: i, row, score };
        }
        return best && best.score >= 3 ? best : null;
    }

    function mapRowsFromTable(rows) {
        const header = detectHeader(rows);
        if (!header) return parseTextLines(rows.map((row) => row.join(" ")).join("\n"));

        const headers = header.row;
        const cols = {
            name: findColumn(headers, ["part name", "item name", "description", "goods", "material"]),
            partNo: findColumn(headers, ["part no", "part number", "part code", "item code", "code", "material code"]),
            model: findColumn(headers, ["vehicle", "model", "application", "segment"]),
            loc: findColumn(headers, ["loc", "location", "rack", "bin", "shelf"]),
            price: findColumn(headers, ["price", "rate", "mrp", "sale", "selling"]),
            qty: findColumn(headers, ["qty", "quantity", "stock", "pcs", "balance"])
        };

        return rows.slice(header.index + 1)
            .map((row, idx) => normalizeImportItem({
                name: cols.name >= 0 ? row[cols.name] : "",
                partNo: cols.partNo >= 0 ? row[cols.partNo] : "",
                model: cols.model >= 0 ? row[cols.model] : "",
                loc: cols.loc >= 0 ? row[cols.loc] : "",
                price: cols.price >= 0 ? row[cols.price] : "",
                qty: cols.qty >= 0 ? row[cols.qty] : "",
                sourceLine: header.index + idx + 2
            }))
            .filter((item) => item.name || item.partNo);
    }

    function normalizeImportItem(raw) {
        const name = cleanText(raw.name);
        const partNo = cleanText(raw.partNo).toUpperCase();
        const model = cleanText(raw.model).toUpperCase();
        const loc = cleanText(raw.loc).toUpperCase();
        const price = toNumber(raw.price);
        const qty = toQty(raw.qty);
        const match = inventoryByPartNo[normalizeKey(partNo)] || inventoryByName[normalizeKey(name)] || null;
        const issues = [];
        if (!name) issues.push("Missing part name");
        if (!partNo) issues.push("Missing part number");
        if (qty <= 0) issues.push("Missing/invalid qty");
        if (price <= 0) issues.push("Missing/invalid price");

        let confidence = 30;
        if (name) confidence += 20;
        if (partNo) confidence += 20;
        if (qty > 0) confidence += 15;
        if (price > 0) confidence += 10;
        if (model || loc) confidence += 5;

        return {
            name,
            partNo,
            model,
            loc,
            price,
            qty,
            total: price.toFixed(2),
            matchKey: match ? match.key : "",
            action: issues.length ? "issue" : (match ? "update" : "create"),
            confidence: Math.min(confidence, 99),
            issues,
            sourceLine: raw.sourceLine || ""
        };
    }

    function parseTextLines(text) {
        const lines = String(text || "")
            .split(/\r?\n/)
            .map(cleanText)
            .filter((line) => line.length > 8 && !/^part\s*name/i.test(line));

        return lines.map((line, index) => {
            const tokens = line.split(/\s+/);
            const numbers = [...line.matchAll(/(?:rs\.?|inr|₹)?\s*[-+]?\d+(?:,\d{2,3})*(?:\.\d+)?/gi)].map((match) => ({
                text: match[0],
                value: toNumber(match[0]),
                index: match.index || 0
            }));
            const qtyValue = numbers.length ? numbers[numbers.length - 1].value : 0;
            const priceValue = numbers.length > 1 ? numbers[numbers.length - 2].value : 0;
            const partNoMatch = line.match(/\b[A-Z0-9][A-Z0-9/-]{3,}\b/i);
            const partNo = partNoMatch ? partNoMatch[0] : "";
            const cutIndex = partNoMatch ? partNoMatch.index : Math.min(line.length, 42);
            let name = line.slice(0, cutIndex).replace(/[-:|]+$/g, "").trim();
            if (!name && tokens.length) name = tokens.slice(0, Math.min(tokens.length, 5)).join(" ");

            return normalizeImportItem({
                name,
                partNo,
                model: "",
                loc: "",
                price: priceValue,
                qty: qtyValue,
                sourceLine: index + 1
            });
        }).filter((item) => item.name || item.partNo);
    }

    async function readWorkbook(file) {
        const buffer = await file.arrayBuffer();
        const workbook = XLSX.read(buffer, { type: "array" });
        const rows = [];
        workbook.SheetNames.forEach((sheetName) => {
            const sheetRows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { header: 1, defval: "" });
            rows.push(...sheetRows);
        });
        return mapRowsFromTable(rows);
    }

    async function readDocx(file) {
        if (!window.mammoth) throw new Error("DOCX parser could not load.");
        const buffer = await file.arrayBuffer();
        const result = await mammoth.extractRawText({ arrayBuffer: buffer });
        return parseTextLines(result.value || "");
    }

    async function readPdf(file) {
        if (!window.pdfjsLib) throw new Error("PDF parser could not load.");
        const buffer = await file.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buffer) }).promise;
        const lines = [];
        for (let pageNo = 1; pageNo <= pdf.numPages; pageNo++) {
            const page = await pdf.getPage(pageNo);
            const content = await page.getTextContent();
            lines.push(content.items.map((item) => item.str).join(" "));
        }
        return parseTextLines(lines.join("\n"));
    }

    async function readTextFile(file) {
        const text = await file.text();
        if (file.name.toLowerCase().endsWith(".csv")) {
            const workbook = XLSX.read(text, { type: "string" });
            const rows = [];
            workbook.SheetNames.forEach((sheetName) => {
                rows.push(...XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { header: 1, defval: "" }));
            });
            return mapRowsFromTable(rows);
        }
        return parseTextLines(text);
    }

    function renderReview() {
        const wrapper = document.getElementById("smartImportReview");
        const body = document.getElementById("smartImportRows");
        wrapper.style.display = importRows.length ? "block" : "none";
        body.innerHTML = "";

        importRows.forEach((item, index) => {
            const disabled = item.action === "issue" ? "disabled" : "";
            const checked = item.action === "issue" ? "" : "checked";
            const pillClass = item.action === "create" ? "review-create" : (item.action === "update" ? "review-update" : "review-issue");
            const note = item.issues.length ? item.issues.join(", ") : (item.action === "update" ? "Existing part will update" : "New part will create");
            body.innerHTML += `
                <tr>
                    <td><input type="checkbox" data-import-index="${index}" ${checked} ${disabled}></td>
                    <td><span class="review-pill ${pillClass}">${item.action.toUpperCase()}</span></td>
                    <td>${AppCore.escapeHtml(item.name)}</td>
                    <td style="font-family:monospace;">${AppCore.escapeHtml(item.partNo)}</td>
                    <td>${AppCore.escapeHtml(item.model || "")}</td>
                    <td>${AppCore.escapeHtml(item.loc || "")}</td>
                    <td><span class="rupee-symbol">&#8377;</span> ${AppCore.formatMoney(item.price)}</td>
                    <td>${item.qty}</td>
                    <td>${item.confidence}%</td>
                    <td>${AppCore.escapeHtml(note)}${item.sourceLine ? ` | line ${item.sourceLine}` : ""}</td>
                </tr>
            `;
        });
    }

    window.analyzeInventoryFile = async function analyzeInventoryFile() {
        const file = document.getElementById("smartImportFile").files[0];
        if (!file) {
            alert("Choose a file first.");
            return;
        }

        status("Reading file and detecting inventory columns...");
        try {
            const name = file.name.toLowerCase();
            if (name.endsWith(".xlsx") || name.endsWith(".xls")) importRows = await readWorkbook(file);
            else if (name.endsWith(".csv") || name.endsWith(".txt")) importRows = await readTextFile(file);
            else if (name.endsWith(".docx")) importRows = await readDocx(file);
            else if (name.endsWith(".pdf")) importRows = await readPdf(file);
            else throw new Error("Unsupported file type.");

            renderReview();
            const valid = importRows.filter((row) => row.action !== "issue").length;
            status(`Review ready: ${importRows.length} row(s) detected, ${valid} row(s) ready to import. Owner/admin must confirm selected rows.`);
            await AppCore.audit("SMART_IMPORT_REVIEWED", { file: file.name, rows: importRows.length, valid });
        } catch (error) {
            importRows = [];
            renderReview();
            status(error.message || "Could not read file.");
        }
    };

    window.confirmInventoryImport = async function confirmInventoryImport() {
        if (!AppCore.requireOwner("Only owner/admin can confirm bulk inventory import.")) return;
        if (!importRows.length) {
            alert("Review a file first.");
            return;
        }

        const selected = Array.from(document.querySelectorAll("[data-import-index]:checked"))
            .map((input) => importRows[parseInt(input.dataset.importIndex, 10)])
            .filter(Boolean);
        if (!selected.length) {
            alert("No rows selected.");
            return;
        }

        const mode = document.getElementById("smartImportMode").value;
        let created = 0;
        let updated = 0;
        status(`Saving ${selected.length} selected row(s)...`);

        for (const item of selected) {
            const match = item.matchKey ? { key: item.matchKey } : (inventoryByPartNo[normalizeKey(item.partNo)] || inventoryByName[normalizeKey(item.name)]);
            const payload = Object.assign({
                name: item.name,
                partNo: item.partNo,
                model: item.model,
                loc: item.loc,
                qty: item.qty,
                updatedAt: Date.now(),
                importSource: "smart-import"
            }, AppCore.normalizeInventoryPricing(item.price));

            if (match && match.key) {
                const beforeSnap = await inventoryRef.child(match.key).once("value");
                const before = beforeSnap.val() || {};
                const beforeQty = AppCore.toNumber(before.qty);
                const afterQty = mode === "add" ? beforeQty + item.qty : item.qty;
                payload.qty = afterQty;
                await AppCore.write("inventory/" + match.key, "update", payload, { action: "smart_import_update", partNo: item.partNo });
                await AppCore.recordStock(db, {
                    inventoryKey: match.key,
                    type: mode === "add" ? "SMART_IMPORT_IN" : "SMART_IMPORT_SET",
                    partName: item.name,
                    partNo: item.partNo,
                    qtyIn: mode === "add" ? item.qty : Math.max(afterQty - beforeQty, 0),
                    qtyOut: mode === "set" ? Math.max(beforeQty - afterQty, 0) : 0,
                    beforeQty,
                    afterQty,
                    source: "smart-import",
                    sourceId: item.partNo
                });
                updated++;
            } else {
                payload.timestamp = Date.now();
                const newRef = await AppCore.pushCloud("inventory", payload, { action: "smart_import_create", partNo: item.partNo });
                await AppCore.recordStock(db, {
                    inventoryKey: newRef.key,
                    type: "SMART_IMPORT_CREATE",
                    partName: item.name,
                    partNo: item.partNo,
                    qtyIn: item.qty,
                    qtyOut: 0,
                    beforeQty: 0,
                    afterQty: item.qty,
                    source: "smart-import",
                    sourceId: item.partNo
                });
                created++;
            }
        }

        await AppCore.audit("SMART_IMPORT_COMPLETED", { selected: selected.length, created, updated, mode });
        status(`Import complete: ${created} created, ${updated} updated.`);
        alert(`Import complete: ${created} created, ${updated} updated.`);
    };
})();
