(function () {
    const database = firebase.database();
    AppCore.requireAuth(["owner", "manager", "billing"]);
    AppCore.requireFeature(database, "billing");
    AppCore.applySettingsToNav(database);

    let GST_RATE = AppCore.GST_RATE || 0.18;
    let appSettings = AppCore.normalizeSettings({});
    let invoicePreview = "";
    let editingSaleKey = null;
    let isSavingInvoice = false;
    let inventoryItems = [];
    let inventoryByPartNo = new Map();
    let inventoryByName = new Map();
    let inventoryByKey = new Map();

    function todayText() {
        const d = new Date();
        return d.getDate() + "/" + (d.getMonth() + 1) + "/" + d.getFullYear();
    }

    function normalizeKey(value) {
        return String(value || "").trim().toLowerCase();
    }

    function getPhoneNumber(value) {
        const digits = String(value || "").replace(/\D/g, "");
        if (digits.length === 10) return "91" + digits;
        if (digits.length === 12 && digits.startsWith("91")) return digits;
        if (digits.length > 10) return "91" + digits.slice(-10);
        return "";
    }

    function openWhatsAppMessage(phone, message) {
        const base = phone ? `https://wa.me/${phone}` : "https://wa.me/";
        window.open(`${base}?text=${encodeURIComponent(message)}`, "_blank");
    }

    function setSaveBusy(isBusy) {
        const btn = document.getElementById("savePrintBtn");
        if (!btn) return;
        btn.disabled = isBusy;
        btn.style.opacity = isBusy ? "0.65" : "1";
        btn.innerText = isBusy ? "SAVING..." : (editingSaleKey ? "UPDATE & PRINT" : "PRINT & SAVE TO CLOUD");
    }

    function indexInventory(data) {
        inventoryItems = [];
        inventoryByPartNo = new Map();
        inventoryByName = new Map();
        inventoryByKey = new Map();

        Object.keys(data || {}).forEach((key) => {
            const item = data[key] || {};
            const entry = { key, item };
            inventoryItems.push(entry);
            inventoryByKey.set(key, entry);
            const partNo = normalizeKey(item.partNo);
            const name = normalizeKey(item.name);
            if (partNo) inventoryByPartNo.set(partNo, entry);
            if (name) inventoryByName.set(name, entry);
        });
    }

    function renderInventoryOptions() {
        const list = document.getElementById("inventoryPartOptions");
        if (!list) return;
        list.innerHTML = inventoryItems
            .slice()
            .sort((a, b) => String(a.item.partNo || a.item.name || "").localeCompare(String(b.item.partNo || b.item.name || "")))
            .map(({ item }) => {
                const partNo = item.partNo || item.name || "";
                const label = `${item.name || "Part"} | Rs. ${AppCore.formatMoney(AppCore.getInventoryInclusivePrice(item))} | Stock ${AppCore.toNumber(item.qty)}`;
                return `<option value="${AppCore.escapeHtml(partNo)}" label="${AppCore.escapeHtml(label)}"></option>`;
            })
            .join("");
    }

    function findInventory(partNo, name, inventoryKey) {
        if (inventoryKey && inventoryByKey.has(inventoryKey)) return inventoryByKey.get(inventoryKey);
        const byPartNo = inventoryByPartNo.get(normalizeKey(partNo));
        if (byPartNo) return byPartNo;
        return inventoryByName.get(normalizeKey(name)) || null;
    }

    function applyInventoryToRow(row, entry) {
        if (!entry || !row) return;
        const item = entry.item || {};
        row.dataset.inventoryKey = entry.key;
        row.querySelector(".part-no").value = item.partNo || "";
        row.querySelector(".item-name").value = item.name || "";
        row.querySelector(".rate").value = AppCore.getInventoryInclusivePrice(item).toFixed(2);
        calculate();
    }

    function updateRowMode(row) {
        const type = row.querySelector(".item-type").value;
        const partNo = row.querySelector(".part-no");
        if (type === "Labour") {
            partNo.value = "";
            partNo.disabled = true;
            partNo.placeholder = "N/A";
            delete row.dataset.inventoryKey;
        } else {
            partNo.disabled = false;
            partNo.placeholder = "Part No.";
        }
        calculate();
    }

    function wireRow(row) {
        row.querySelectorAll(".calc").forEach((input) => {
            input.oninput = calculate;
        });

        const typeSelect = row.querySelector(".item-type");
        const partNoInput = row.querySelector(".part-no");
        const nameInput = row.querySelector(".item-name");

        typeSelect.onchange = () => {
            updateRowMode(row);
            if (typeSelect.value === "Part") {
                const match = findInventory(partNoInput.value, nameInput.value, row.dataset.inventoryKey);
                if (match) applyInventoryToRow(row, match);
            }
        };

        partNoInput.oninput = () => {
            if (typeSelect.value !== "Part") return;
            const match = findInventory(partNoInput.value, "", "");
            if (match) applyInventoryToRow(row, match);
            else delete row.dataset.inventoryKey;
        };

        partNoInput.onchange = partNoInput.oninput;
        nameInput.onchange = () => {
            if (typeSelect.value !== "Part") return;
            const match = findInventory(partNoInput.value, nameInput.value, row.dataset.inventoryKey);
            if (match) applyInventoryToRow(row, match);
        };

        updateRowMode(row);
    }

    function renumberRows() {
        document.querySelectorAll("#billItems tr").forEach((row, index) => {
            row.cells[0].innerText = index + 1;
        });
    }

    function createRow(item) {
        const tbody = document.getElementById("billItems");
        const tr = document.createElement("tr");
        const itemType = item && item.itemType === "Labour" ? "Labour" : "Part";
        const partNo = AppCore.escapeHtml(item && item.partNo ? item.partNo : "");
        const itemName = AppCore.escapeHtml(item && item.itemName ? item.itemName : "");
        const qty = item && item.qty !== undefined ? item.qty : 1;
        const rate = item && item.rate !== undefined ? item.rate : 0;
        if (item && item.inventoryKey) tr.dataset.inventoryKey = item.inventoryKey;

        tr.innerHTML = `
            <td align="center">1</td>
            <td>
                <select class="item-type">
                    <option value="Part" ${itemType === "Part" ? "selected" : ""}>Part</option>
                    <option value="Labour" ${itemType === "Labour" ? "selected" : ""}>Labour</option>
                </select>
            </td>
            <td><input type="text" placeholder="Part No." class="part-no" list="inventoryPartOptions" value="${partNo}"></td>
            <td><input type="text" placeholder="Description" class="item-name" value="${itemName}"></td>
            <td><input type="number" value="${qty}" class="calc qty" style="text-align:center;"></td>
            <td><input type="number" value="${rate}" class="calc rate" style="text-align:right;"></td>
            <td align="right"><strong><span class="row-total">0.00</span></strong></td>
        `;
        tbody.appendChild(tr);
        wireRow(tr);
        renumberRows();
        calculate();
    }

    window.addRow = function addRow() {
        createRow(null);
    };

    function updateCustomerGstVisibility(gstEnabled) {
        const block = document.getElementById("customerGstBlock");
        if (block) block.style.display = gstEnabled ? "block" : "none";
    }

    function applyInvoiceSettings(settings) {
        appSettings = AppCore.normalizeSettings(settings || {});
        GST_RATE = AppCore.toNumber(appSettings.invoice.gstPercent) / 100 || AppCore.GST_RATE || 0.18;

        const gstInfo = document.querySelector(".gst-info");
        if (gstInfo) gstInfo.innerText = `GSTIN: ${appSettings.business.gstin || "N/A"}`;

        const bank = document.querySelector(".bank-details");
        if (bank) {
            bank.innerHTML = `
                <strong>BANK ACCOUNT DETAILS:</strong><br>
                Bank: <strong>${AppCore.escapeHtml(appSettings.business.bankName || "")}</strong>, ${AppCore.escapeHtml(appSettings.business.bankBranch || "")}<br>
                A/C: <strong>${AppCore.escapeHtml(appSettings.business.accountNo || "")}</strong> | IFSC: <strong>${AppCore.escapeHtml(appSettings.business.ifsc || "")}</strong><br>
                UPI: <strong>${AppCore.escapeHtml(appSettings.business.upi || "")}</strong>`;
        }

        const qr = document.querySelector(".qr-section img");
        if (qr && appSettings.business.upi) {
            qr.src = `https://api.qrserver.com/v1/create-qr-code/?size=100x100&data=${encodeURIComponent(`upi://pay?pa=${appSettings.business.upi}&pn=${appSettings.business.name || "Paul Automobile"}`)}`;
        }

        const gstLabel = document.querySelector(".gst-control");
        if (gstLabel && gstLabel.firstChild) gstLabel.firstChild.textContent = `Labour GST (${AppCore.formatMoney(appSettings.invoice.gstPercent).replace(".00", "")}%) `;

        const paymentMode = document.getElementById("paymentMode");
        if (paymentMode && Array.isArray(appSettings.invoice.paymentModes)) {
            paymentMode.innerHTML = appSettings.invoice.paymentModes.map((mode) => `<option>${AppCore.escapeHtml(mode)}</option>`).join("");
            paymentMode.value = appSettings.invoice.defaultPaymentMode || appSettings.invoice.paymentModes[0] || "Cash";
        }
        calculate();
    }

    function calculate() {
        let partsTotal = 0;
        let labourTotal = 0;

        document.querySelectorAll("#billItems tr").forEach((row) => {
            const q = AppCore.toNumber(row.querySelector(".qty").value);
            const r = AppCore.toNumber(row.querySelector(".rate").value);
            const t = AppCore.roundMoney(q * r);
            row.querySelector(".row-total").innerText = t.toFixed(2);
            if (row.querySelector(".item-type").value === "Labour") labourTotal += t;
            else partsTotal += t;
        });

        partsTotal = AppCore.roundMoney(partsTotal);
        labourTotal = AppCore.roundMoney(labourTotal);
        const subTotal = AppCore.roundMoney(partsTotal + labourTotal);
        const gstEnabled = Boolean(document.getElementById("gstToggle") && document.getElementById("gstToggle").checked);
        const gst = gstEnabled ? AppCore.roundMoney(labourTotal * GST_RATE) : 0;
        const grandTotal = AppCore.roundMoney(subTotal + gst);
        const received = AppCore.toNumber(document.getElementById("receivedAmt").value);
        const due = AppCore.roundMoney(grandTotal - received);

        updateCustomerGstVisibility(gstEnabled);
        document.getElementById("partsTotal").innerText = partsTotal.toFixed(2);
        document.getElementById("labourTotal").innerText = labourTotal.toFixed(2);
        document.getElementById("subTotal").innerText = subTotal.toFixed(2);
        document.getElementById("gstTotal").innerText = gst.toFixed(2);
        document.getElementById("grandTotal").innerText = grandTotal.toFixed(2);
        document.getElementById("balanceDue").innerText = due.toFixed(2);
        document.getElementById("receivedAmtDisplay").innerText = received.toFixed(2);

        return { partsTotal, labourTotal, subTotal, gst, grandTotal, received, due, gstEnabled };
    }

    window.calculate = calculate;

    window.collectBillItems = function collectBillItems() {
        const gstEnabled = Boolean(document.getElementById("gstToggle") && document.getElementById("gstToggle").checked);
        return Array.from(document.querySelectorAll("#billItems tr")).map((row, index) => {
            const qty = AppCore.toNumber(row.querySelector(".qty").value);
            const rate = AppCore.toNumber(row.querySelector(".rate").value);
            const itemType = row.querySelector(".item-type").value;
            const total = AppCore.roundMoney(qty * rate);
            const gstAmount = itemType === "Labour" && gstEnabled ? AppCore.roundMoney(total * GST_RATE) : 0;
            return {
                sl: index + 1,
                itemType,
                partNo: row.querySelector(".part-no").value.trim(),
                inventoryKey: row.dataset.inventoryKey || "",
                itemName: row.querySelector(".item-name").value.trim(),
                qty,
                rate,
                total,
                gstAmount,
                lineTotal: AppCore.roundMoney(total + gstAmount)
            };
        }).filter((item) => item.partNo || item.itemName || item.total > 0);
    };

    window.buildInvoiceMessage = function buildInvoiceMessage() {
        const totals = calculate();
        const items = window.collectBillItems();
        const invoiceNo = document.getElementById("invoiceId").value || "N/A";
        const customer = document.getElementById("custName").value || "Customer";
        const vehicle = document.getElementById("regNo").value || "N/A";
        const received = document.getElementById("receivedAmt").value || "0";
        const itemLines = items.length
            ? items.map((item) => {
                const partText = item.partNo ? ` (${item.partNo})` : "";
                return `${item.sl}. ${item.itemType}: ${item.itemName || "Item"}${partText} x ${item.qty} = Rs. ${item.total.toFixed(2)}`;
            }).join("\n")
            : "No line items entered";

        return [
            "Paul Automobile",
            `${document.getElementById("invoiceType").value} #${invoiceNo}`,
            `Date: ${document.getElementById("billDate").innerText}`,
            `Customer: ${customer}`,
            `Vehicle: ${vehicle}`,
            "",
            itemLines,
            "",
            `Parts Amount: Rs. ${totals.partsTotal.toFixed(2)}`,
            `Labour Before GST: Rs. ${totals.labourTotal.toFixed(2)}`,
            `Labour GST: Rs. ${totals.gst.toFixed(2)}`,
            `Grand Total: Rs. ${totals.grandTotal.toFixed(2)}`,
            `Received: Rs. ${received}`,
            `Balance Due: Rs. ${totals.due.toFixed(2)}`,
            `UPI: ${appSettings.business.upi || "9330005462@ucobank"}`,
            appSettings.business.invoiceFooter || "Thank you."
        ].join("\n");
    };

    window.shareInvoiceWhatsApp = function shareInvoiceWhatsApp() {
        const phone = getPhoneNumber(document.getElementById("custContact").value);
        if (!phone && !confirm("No phone number found in customer contact. Open WhatsApp with invoice draft?")) return;
        openWhatsAppMessage(phone, window.buildInvoiceMessage());
    };

    function applyInvoiceTypeFromQuery() {
        const type = new URLSearchParams(location.search).get("type");
        const invoiceType = document.getElementById("invoiceType");
        if (type === "parts") invoiceType.value = "PARTS INVOICE";
        if (type === "labour") invoiceType.value = "LABOUR INVOICE";
    }

    async function loadInvoiceForEdit(key) {
        if (!AppCore.requireOwner("Only owner/admin can edit saved invoices.")) return;
        const snap = await database.ref("sales/" + key).once("value");
        const sale = snap.val();
        if (!sale) {
            alert("Invoice not found for editing.");
            return;
        }

        editingSaleKey = key;
        document.getElementById("invoiceId").value = sale.invoiceNo || "";
        document.getElementById("invoiceType").value = sale.billType || "TAX INVOICE";
        document.getElementById("custName").value = sale.customer || "";
        document.getElementById("custContact").value = sale.contact || "";
        document.getElementById("custGstNo").value = sale.customerGstNo || "";
        document.getElementById("vehModel").value = sale.vehicleModel || "";
        document.getElementById("regNo").value = sale.vehicleNo || "";
        document.getElementById("receivedAmt").value = sale.receivedAmt || 0;
        document.getElementById("billDate").innerText = sale.date || todayText();
        document.getElementById("gstToggle").checked = sale.gstEnabled !== false;
        if (sale.paymentMode) document.getElementById("paymentMode").value = sale.paymentMode;

        const tbody = document.getElementById("billItems");
        tbody.innerHTML = "";
        const items = Array.isArray(sale.items) && sale.items.length ? sale.items : [{ itemType: "Part", itemName: "", partNo: "", qty: 1, rate: 0 }];
        items.forEach(createRow);
        calculate();
        setSaveBusy(false);
    }

    function paymentStatus(received, total) {
        if (received >= total - 0.01) return "paid";
        if (received > 0) return "partial";
        return "due";
    }

    window.saveAndPrint = async function saveAndPrint() {
        if (isSavingInvoice) return;
        isSavingInvoice = true;
        setSaveBusy(true);

        try {
            const totals = calculate();
            let invNo = document.getElementById("invoiceId").value.trim();
            const isNewInvoice = !editingSaleKey;
            if (!isNewInvoice && !AppCore.requireOwner("Only owner/admin can update saved invoices.")) return;

            if (isNewInvoice && (!invNo || invNo === invoicePreview)) {
                invNo = await AppCore.reserveInvoiceNo(database);
                document.getElementById("invoiceId").value = invNo;
            }
            if (!invNo) {
                alert("Invoice number is required.");
                return;
            }

            const billItems = window.collectBillItems();
            const saleKey = editingSaleKey || AppCore.invoiceKey(invNo);
            const receivedNumber = totals.received;
            const session = AppCore.getSession() || {};
            const billData = {
                invoiceNo: invNo,
                billType: document.getElementById("invoiceType").value,
                customer: document.getElementById("custName").value || "Unknown",
                contact: document.getElementById("custContact").value || "N/A",
                customerGstNo: document.getElementById("custGstNo").value || "",
                vehicleNo: document.getElementById("regNo").value || "N/A",
                vehicleModel: document.getElementById("vehModel").value || "N/A",
                amount: totals.grandTotal.toFixed(2),
                receivedAmt: receivedNumber.toFixed(2),
                items: billItems,
                partsAmount: totals.partsTotal.toFixed(2),
                labourAmount: totals.labourTotal.toFixed(2),
                taxableAmount: totals.subTotal.toFixed(2),
                gstAmount: totals.gst.toFixed(2),
                gstEnabled: totals.gstEnabled,
                date: document.getElementById("billDate").innerText,
                paymentMode: document.getElementById("paymentMode").value,
                paymentStatus: paymentStatus(receivedNumber, totals.grandTotal),
                status: "active",
                updatedAt: Date.now(),
                updatedBy: session.username || "system"
            };

            const initialPayment = () => ({
                saleKey,
                invoiceNo: invNo,
                customer: billData.customer,
                amount: receivedNumber,
                mode: billData.paymentMode,
                note: "Initial invoice payment",
                timestamp: Date.now(),
                username: session.username || "system"
            });

            if (isNewInvoice) {
                billData.timestamp = Date.now();
                billData.createdBy = session.username || "system";
            }

            const saveResult = await AppCore.write("sales/" + saleKey, "update", billData, { action: "invoice_save", invoiceNo: invNo });
            editingSaleKey = saleKey;

            if (saveResult.queued) {
                if (isNewInvoice) {
                    await AppCore.write("offline_stock_jobs", "stockSale", { invoiceNo: invNo, billItems }, { action: "offline_stock_sale", invoiceNo: invNo }, { forceQueue: true });
                    if (receivedNumber > 0) {
                        await AppCore.pushCloud("payments", initialPayment(), { action: "offline_payment", invoiceNo: invNo }, { forceQueue: true });
                    }
                }
                alert("Internet issue. Invoice saved to offline queue and will sync when online.");
                window.print();
                return;
            }

            if (isNewInvoice) {
                await AppCore.deductInventoryForSale(database, billItems, invNo);
                if (receivedNumber > 0) {
                    await AppCore.pushCloud("payments", initialPayment(), { action: "initial_invoice_payment", invoiceNo: invNo });
                }
                await AppCore.audit("INVOICE_CREATED", { invoiceNo: invNo, total: totals.grandTotal, received: receivedNumber });
            } else {
                await AppCore.audit("INVOICE_EDITED", { invoiceNo: invNo, total: totals.grandTotal, received: receivedNumber });
            }

            alert(isNewInvoice ? "Saved to Cloud & Inventory Updated Successfully!" : "Invoice updated successfully!");
            window.print();
        } catch (error) {
            console.error(error);
            alert("Error saving to cloud. Printing anyway.");
            window.print();
        } finally {
            isSavingInvoice = false;
            setSaveBusy(false);
        }
    };

    function pdfFileName() {
        const no = (document.getElementById("invoiceId").value || "invoice").replace(/[^\w-]+/g, "-");
        return `Paul-Automobile-${no}.pdf`;
    }

    function pdfOptions() {
        return {
            margin: [8, 8, 8, 8],
            filename: pdfFileName(),
            image: { type: "jpeg", quality: 0.98 },
            html2canvas: { scale: 2, useCORS: true, backgroundColor: "#ffffff" },
            jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
            pagebreak: { mode: ["avoid-all", "css", "legacy"] }
        };
    }

    window.downloadInvoicePDF = async function downloadInvoicePDF() {
        calculate();
        await html2pdf().set(pdfOptions()).from(document.querySelector(".invoice-box")).save();
        await AppCore.audit("INVOICE_PDF_DOWNLOADED", { invoiceNo: document.getElementById("invoiceId").value || "" });
    };

    window.shareInvoicePDF = async function shareInvoicePDF() {
        calculate();
        const blob = await html2pdf().set(pdfOptions()).from(document.querySelector(".invoice-box")).outputPdf("blob");
        const file = new File([blob], pdfFileName(), { type: "application/pdf" });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
            await navigator.share({
                files: [file],
                title: "Paul Automobile Invoice",
                text: window.buildInvoiceMessage()
            });
            await AppCore.audit("INVOICE_PDF_SHARED", { invoiceNo: document.getElementById("invoiceId").value || "" });
            return;
        }
        await window.downloadInvoicePDF();
        window.shareInvoiceWhatsApp();
    };

    function refreshPartRows() {
        document.querySelectorAll("#billItems tr").forEach((row) => {
            if (row.querySelector(".item-type").value !== "Part") return;
            const match = findInventory(
                row.querySelector(".part-no").value,
                row.querySelector(".item-name").value,
                row.dataset.inventoryKey
            );
            if (match && row.dataset.inventoryKey) applyInventoryToRow(row, match);
        });
    }

    async function init() {
        applyInvoiceSettings(await AppCore.readSettings(database));
        document.querySelectorAll("#billItems tr").forEach(wireRow);
        renumberRows();
        applyInvoiceTypeFromQuery();

        database.ref("inventory").on("value", (snapshot) => {
            indexInventory(snapshot.val() || {});
            renderInventoryOptions();
            refreshPartRows();
        });

        const editKey = new URLSearchParams(location.search).get("edit");
        if (editKey) {
            await loadInvoiceForEdit(decodeURIComponent(editKey));
        } else {
            invoicePreview = await AppCore.peekInvoiceNo(database);
            document.getElementById("invoiceId").value = invoicePreview;
            calculate();
            setSaveBusy(false);
        }
    }

    init();
})();
