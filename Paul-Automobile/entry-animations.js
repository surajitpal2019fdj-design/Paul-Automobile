(function () {
    const pageMap = [
        ["billing", "Billing Studio", "Invoice workspace is opening"],
        ["new_index", "Inventory Matrix", "Stock database is loading"],
        ["parts_finder", "Parts Finder", "Search engine is warming up"],
        ["key_customer", "Key Customer", "VIP records are preparing"],
        ["pro_tools", "Pro Tools", "Control modules are connecting"],
        ["developer_options", "Developer Options", "Advanced matrix is unlocking"],
        ["user_manual", "User Manual", "Animated guide is opening"],
        ["admin", "Admin Terminal", "Secure panel is initializing"],
        ["home", "Dashboard", "Business cockpit is loading"],
        ["index", "Paul Automobile", "System gateway is ready"]
    ];

    function pageInfo() {
        const file = (location.pathname.split("/").pop() || "index.html").replace(".html", "");
        const match = pageMap.find((item) => file.includes(item[0])) || pageMap[pageMap.length - 1];
        let key = match[0];
        if (key === "new_index") key = "inventory";
        if (key === "parts_finder") key = "parts";
        if (key === "key_customer") key = "customer";
        if (key === "pro_tools") key = "tools";
        if (key === "developer_options") key = "developer";
        if (key === "user_manual") key = "manual";
        return { key, title: match[1], subtitle: match[2] };
    }

    function shouldShow() {
        return false;
    }

    function mountEntry() {
        if (!shouldShow()) return;
        const info = pageInfo();
        const justLoggedIn = sessionStorage.getItem("entryAfterLogin") === "true";
        sessionStorage.removeItem("entryAfterLogin");

        document.body.classList.add("entry-lock");
        const stage = document.createElement("div");
        stage.className = "entry-stage";
        stage.dataset.entryPage = info.key;
        if (justLoggedIn) stage.dataset.entryBoost = "login";
        stage.innerHTML = `
            <div class="entry-core" aria-hidden="true">
                <div class="entry-ring"></div>
                <div class="entry-cube"></div>
                <div class="entry-title">${info.title}<span class="entry-subtitle">${info.subtitle}</span></div>
            </div>
        `;
        document.body.appendChild(stage);

        const duration = justLoggedIn ? 2100 : 1450;
        window.setTimeout(() => {
            stage.classList.add("entry-hide");
            document.body.classList.remove("entry-lock");
        }, duration);
        window.setTimeout(() => stage.remove(), duration + 800);
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", mountEntry);
    } else {
        mountEntry();
    }
})();
