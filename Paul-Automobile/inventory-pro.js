(function () {
    const db = firebase.database();
    const inventoryRef = db.ref("inventory");
    AppCore.requireAuth(["owner", "manager", "store"]);

    let editKey = null;

    function value(id) {
        return document.getElementById(id).value.trim();
    }

    function clearInputs() {
        document.querySelectorAll(".input-field").forEach((input) => {
            input.value = "";
        });
        editKey = null;
        document.getElementById("submitBtn").innerText = "SAVE PART";
    }

    function formatMoney(amount) {
        return AppCore.formatMoney(amount);
    }

    window.displayItems = function displayItems(data) {
        const body = document.getElementById("inventoryBody");
        body.innerHTML = "";
        if (!data) return;

        Object.keys(data).forEach((key) => {
            const item = data[key] || {};
            const qty = parseInt(item.qty, 10) || 0;
            const isLowStock = qty < AppCore.LOW_STOCK_THRESHOLD;
            const alertClass = isLowStock ? 'class="low-stock"' : "";
            const actions = AppCore.isOwner()
                ? `<button onclick="editItem('${key}')" style="background:none; border:none; color:#ffc107; cursor:pointer; font-weight:bold;">EDIT</button> |
                   <button onclick="deleteItem('${key}')" style="background:none; border:none; color:#ff416c; cursor:pointer; font-weight:bold;">DEL</button>`
                : `<span style="color:#94a3b8;font-size:12px;">View only</span>`;
            body.innerHTML += `
                <tr ${alertClass}>
                    <td><strong>${AppCore.escapeHtml(item.name)}</strong> ${isLowStock ? "LOW" : ""}</td>
                    <td style="font-family: monospace;">${AppCore.escapeHtml(item.partNo)}</td>
                    <td>${AppCore.escapeHtml(item.model)}</td>
                    <td><span class="loc-tag">${AppCore.escapeHtml(item.loc)}</span></td>
                    <td><span class="rupee-symbol">&#8377;</span> ${formatMoney(AppCore.getInventoryTaxablePrice(item))}</td>
                    <td><strong>${qty}</strong></td>
                    <td class="price-highlight"><span class="rupee-symbol">&#8377;</span> ${formatMoney(AppCore.getInventoryInclusivePrice(item))}</td>
                    <td>${actions}</td>
                </tr>
            `;
        });
    };

    window.addOrUpdateItem = async function addOrUpdateItem() {
        const name = value("itemName");
        const partNo = value("partNumber");
        const model = value("vehModel");
        const loc = value("location");
        const price = parseFloat(document.getElementById("price").value);
        const qty = parseInt(document.getElementById("quantity").value, 10);

        if (!name || !partNo || !Number.isFinite(price) || !Number.isFinite(qty) || qty < 0) {
            alert("Fill part name, part number, valid price and valid quantity.");
            return;
        }

        const itemData = Object.assign(
            { name, partNo, model, loc, qty, timestamp: Date.now() },
            AppCore.normalizeInventoryPricing(price)
        );

        if (editKey) {
            if (!AppCore.requireOwner("Only owner/admin can edit saved part details.")) return;
            const beforeSnap = await inventoryRef.child(editKey).once("value");
            const before = beforeSnap.val() || {};
            await AppCore.write("inventory/" + editKey, "update", itemData, { action: "inventory_update", partNo });
            const beforeQty = AppCore.toNumber(before.qty);
            const delta = qty - beforeQty;
            if (delta !== 0) {
                await AppCore.recordStock(db, {
                    inventoryKey: editKey,
                    type: delta > 0 ? "MANUAL_IN" : "MANUAL_OUT",
                    partName: name,
                    partNo,
                    qtyIn: delta > 0 ? delta : 0,
                    qtyOut: delta < 0 ? Math.abs(delta) : 0,
                    beforeQty,
                    afterQty: qty,
                    source: "inventory-edit",
                    sourceId: editKey
                });
            }
            await AppCore.audit("INVENTORY_ITEM_UPDATED", { partName: name, partNo, qty });
            clearInputs();
            return;
        }

        if (!AppCore.requireOwner("Only owner/admin can create new part details. Store staff can add stock through Pro Tools purchase entry for existing parts.")) return;
        const newRef = await AppCore.pushCloud("inventory", itemData, { action: "inventory_create", partNo });
        await AppCore.recordStock(db, {
            inventoryKey: newRef.key,
            type: "OPENING_IN",
            partName: name,
            partNo,
            qtyIn: qty,
            qtyOut: 0,
            beforeQty: 0,
            afterQty: qty,
            source: "inventory-new",
            sourceId: newRef.key
        });
        await AppCore.audit("INVENTORY_ITEM_CREATED", { partName: name, partNo, qty });
        clearInputs();
    };

    window.editItem = function editItem(key) {
        if (!AppCore.requireOwner("Only owner/admin can edit saved part details.")) return;
        inventoryRef.child(key).once("value", (snapshot) => {
            const item = snapshot.val();
            if (!item) return;
            document.getElementById("itemName").value = item.name || "";
            document.getElementById("partNumber").value = item.partNo || "";
            document.getElementById("vehModel").value = item.model || "";
            document.getElementById("location").value = item.loc || "";
            document.getElementById("price").value = AppCore.getInventoryInclusivePrice(item) || "";
            document.getElementById("quantity").value = item.qty || "";
            editKey = key;
            document.getElementById("submitBtn").innerText = "UPDATE PART";
            window.scrollTo(0, 0);
        });
    };

    window.deleteItem = async function deleteItem(key) {
        if (!AppCore.requireOwner("Only owner/admin can delete inventory details.")) return;
        if (!confirm("Delete this part?")) return;
        const snap = await inventoryRef.child(key).once("value");
        const item = snap.val() || {};
        await AppCore.write("inventory/" + key, "remove", null, { action: "inventory_delete", partNo: item.partNo || "" });
        await AppCore.recordStock(db, {
            inventoryKey: key,
            type: "MANUAL_DELETE",
            partName: item.name || "",
            partNo: item.partNo || "",
            qtyIn: 0,
            qtyOut: AppCore.toNumber(item.qty),
            beforeQty: AppCore.toNumber(item.qty),
            afterQty: 0,
            source: "inventory-delete",
            sourceId: key
        });
        await AppCore.audit("INVENTORY_ITEM_DELETED", { partName: item.name || "", partNo: item.partNo || "" });
    };

    window.clearAllData = async function clearAllData() {
        if (!AppCore.requireOwner("Only owner/admin can clear all inventory.")) return;
        const snap = await db.ref("vault/master_purge/pass").once("value");
        const masterPass = snap.val() || "HACK";
        if (prompt("Password?") !== masterPass) return;
        await AppCore.write("inventory", "remove", null, { action: "inventory_purge" });
        await AppCore.audit("INVENTORY_PURGED", {});
        alert("Inventory cleared.");
    };
})();
