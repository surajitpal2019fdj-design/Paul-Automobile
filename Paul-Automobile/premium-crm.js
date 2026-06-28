(function () {
    const pageFile = (location.pathname.split("/").pop() || "index.html").toLowerCase();
    const pageKey = pageFile.replace(/\.html$/, "") || "index";

    const navItems = [
        { href: "home.html", label: "Dashboard" },
        { href: "billing.html", label: "Invoice" },
        { href: "new_index.html", label: "Inventory" },
        { href: "parts_finder.html", label: "Parts" },
        { href: "key_customer.html", label: "Customers" },
        { href: "pro_tools.html", label: "Pro Tools" },
        { href: "user_manual.html", label: "Manual" }
    ];

    const noQuickNav = new Set(["index.html"]);
    const quickNavPages = new Set(["billing.html", "new_index.html", "admin.html", "user_manual.html"]);

    function currentPageLabel() {
        const found = navItems.find((item) => item.href === pageFile);
        if (found) return found.label;
        if (pageFile === "developer_options.html") return "Developer";
        if (pageFile === "admin.html") return "Admin";
        return "CRM";
    }

    function brandMarkup() {
        return `
            <span class="premium-brand-mark">PA</span>
            <span class="premium-brand-copy">
                <strong>Paul Automobile</strong>
                <span>Premium Automotive CRM</span>
            </span>`;
    }

    function enhanceSidebarBrand() {
        const sidebar = document.querySelector(".sidebar");
        if (!sidebar) return;
        const heading = sidebar.querySelector("h2");
        if (heading) {
            heading.classList.add("premium-brand");
            heading.innerHTML = brandMarkup();
        }
        if (!sidebar.querySelector(".premium-sidebar-status")) {
            const status = document.createElement("div");
            status.className = "premium-sidebar-status";
            status.innerHTML = `<strong>${currentPageLabel()}</strong><span id="premiumClock">Live workspace</span>`;
            sidebar.appendChild(status);
        }
    }

    function addQuickNav() {
        if (noQuickNav.has(pageFile) || !quickNavPages.has(pageFile) || document.querySelector(".premium-quick-nav")) {
            return;
        }
        const nav = document.createElement("nav");
        nav.className = "premium-quick-nav no-print";
        nav.innerHTML = `
            <div class="premium-brand">${brandMarkup()}</div>
            <div class="premium-quick-links">
                ${navItems.map((item) => `<a class="${item.href === pageFile ? "active" : ""}" href="${item.href}">${item.label}</a>`).join("")}
            </div>`;
        document.body.insertBefore(nav, document.body.firstElementChild);
    }

    function normalizeButtons() {
        document.querySelectorAll("button").forEach((button) => {
            if (!button.className && !button.closest(".book-page")) button.classList.add("btn");
        });
    }

    function tickClock() {
        const clock = document.getElementById("premiumClock");
        if (!clock) return;
        const now = new Date();
        clock.textContent = now.toLocaleString("en-IN", {
            hour: "2-digit",
            minute: "2-digit",
            day: "2-digit",
            month: "short"
        });
    }

    document.addEventListener("DOMContentLoaded", () => {
        document.body.classList.add("premium-crm", `premium-page-${pageKey}`);
        enhanceSidebarBrand();
        addQuickNav();
        normalizeButtons();
        tickClock();
        window.setInterval(tickClock, 30000);
    });
})();
