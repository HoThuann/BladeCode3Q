(() => {
  const SUPPORTED_LANGS = ["vi", "en", "zh-CN", "zh-TW", "ko", "ja"];
  const STORAGE_KEY = "bw_giftcode_lang";

  const state = {
    lang: "en",
    filter: "all",
    search: "",
    i18n: {},
    codes: [],
    lastUpdated: null,
  };

  const LANG_LABELS = {
    vi: "Tiếng Việt",
    en: "English",
    "zh-CN": "简体中文",
    "zh-TW": "繁體中文",
    ko: "한국어",
    ja: "日本語",
  };

  const els = {
    langDropdown: document.getElementById("langDropdown"),
    langTrigger: document.getElementById("langTrigger"),
    langCurrentLabel: document.getElementById("langCurrentLabel"),
    langMenu: document.getElementById("langMenu"),
    searchInput: document.getElementById("searchInput"),
    filterBtns: document.querySelectorAll(".filter-btn"),
    codesGrid: document.getElementById("codesGrid"),
    emptyState: document.getElementById("emptyState"),
    statTotal: document.getElementById("statTotal"),
    statActive: document.getElementById("statActive"),
    lastUpdatedTime: document.getElementById("lastUpdatedTime"),
  };

  function resolveInitialLang() {
    const params = new URLSearchParams(window.location.search);
    const urlLang = params.get("lang");
    if (urlLang && SUPPORTED_LANGS.includes(urlLang)) {
      localStorage.setItem(STORAGE_KEY, urlLang);
      return urlLang;
    }

    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && SUPPORTED_LANGS.includes(saved)) {
      return saved;
    }

    const navLang = navigator.language || "en";
    if (navLang.startsWith("vi")) return "vi";
    if (navLang === "zh-TW" || navLang === "zh-HK") return "zh-TW";
    if (navLang.startsWith("zh")) return "zh-CN";
    if (navLang.startsWith("ko")) return "ko";
    if (navLang.startsWith("ja")) return "ja";
    return "en";
  }

  function t(key) {
    const dict = state.i18n[state.lang] || state.i18n.en || {};
    return dict[key] || key;
  }

  function applyTranslations() {
    document.documentElement.lang = state.lang;
    document.title = t("siteTitle");

    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const key = el.getAttribute("data-i18n");
      el.textContent = t(key);
    });

    document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
      const key = el.getAttribute("data-i18n-placeholder");
      el.setAttribute("placeholder", t(key));
    });

    if (state.lastUpdated) {
      const date = new Date(state.lastUpdated);
      els.lastUpdatedTime.textContent = Number.isNaN(date.getTime())
        ? state.lastUpdated
        : date.toLocaleString(state.lang);
    }
  }

  function renderStats() {
    const total = state.codes.length;
    const active = state.codes.filter((c) => c.status === "active").length;
    els.statTotal.textContent = String(total);
    els.statActive.textContent = String(active);
  }

  async function copyCode(code, btn) {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = code;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
    }

    btn.textContent = t("copiedBtn");
    btn.classList.add("copied");
    setTimeout(() => {
      btn.textContent = t("copyBtn");
      btn.classList.remove("copied");
    }, 1600);
  }

  function renderCodes() {
    const query = state.search.trim().toLowerCase();
    const filtered = state.codes.filter((item) => {
      if (state.filter !== "all" && item.status !== state.filter) return false;
      if (!query) return true;

      const reward = (item.rewards?.[state.lang] || item.rewards?.en || "").toLowerCase();
      return item.code.toLowerCase().includes(query) || reward.includes(query);
    });

    els.codesGrid.innerHTML = "";

    if (filtered.length === 0) {
      els.emptyState.classList.remove("hidden");
      return;
    }

    els.emptyState.classList.add("hidden");

    const fragment = document.createDocumentFragment();
    filtered.forEach((item) => {
      const isExpired = item.status === "expired";
      const card = document.createElement("article");
      card.className = `code-card${isExpired ? " expired" : ""}`;

      const top = document.createElement("div");
      top.className = "card-top";

      const badge = document.createElement("span");
      badge.className = `code-badge ${isExpired ? "badge-expired" : "badge-active"}`;
      badge.textContent = isExpired ? t("statusExpired") : t("statusActive");
      top.appendChild(badge);

      const codeRow = document.createElement("div");
      codeRow.className = "code-row";

      const codeText = document.createElement("span");
      codeText.className = "code-text";
      codeText.textContent = item.code;

      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "copy-btn";
      copyBtn.textContent = t("copyBtn");
      copyBtn.addEventListener("click", () => copyCode(item.code, copyBtn));

      codeRow.append(codeText, copyBtn);

      const reward = document.createElement("p");
      reward.className = "reward-text";
      reward.textContent = item.rewards?.[state.lang] || item.rewards?.en || "";

      if (item.releaseDate || item.expiryDate) {
        const dates = document.createElement("div");
        dates.className = "card-dates";

        if (item.releaseDate) {
          const rel = document.createElement("span");
          rel.textContent = `${t("releaseLabel")}: ${item.releaseDate}`;
          dates.appendChild(rel);
        }

        if (item.expiryDate) {
          const exp = document.createElement("span");
          exp.textContent = `${t("expiryLabel")}: ${item.expiryDate}`;
          dates.appendChild(exp);
        }

        card.append(top, codeRow, reward, dates);
      } else {
        card.append(top, codeRow, reward);
      }
      fragment.appendChild(card);
    });

    els.codesGrid.appendChild(fragment);
  }

  function updateLangUI() {
    els.langCurrentLabel.textContent = LANG_LABELS[state.lang] || "English";
    els.langMenu.querySelectorAll("li").forEach((li) => {
      li.classList.toggle("active", li.getAttribute("data-lang") === state.lang);
    });
  }

  function bindEvents() {
    els.langTrigger.addEventListener("click", (e) => {
      e.stopPropagation();
      const isOpen = !els.langMenu.classList.contains("hidden");
      els.langMenu.classList.toggle("hidden", isOpen);
      els.langTrigger.setAttribute("aria-expanded", String(!isOpen));
    });

    els.langMenu.querySelectorAll("li").forEach((li) => {
      li.addEventListener("click", () => {
        const nextLang = li.getAttribute("data-lang");
        if (!SUPPORTED_LANGS.includes(nextLang)) return;
        state.lang = nextLang;
        localStorage.setItem(STORAGE_KEY, nextLang);

        const url = new URL(window.location.href);
        url.searchParams.set("lang", nextLang);
        window.history.replaceState({}, "", url.toString());

        els.langMenu.classList.add("hidden");
        els.langTrigger.setAttribute("aria-expanded", "false");
        updateLangUI();
        applyTranslations();
        renderCodes();
      });
    });

    document.addEventListener("click", (e) => {
      if (!els.langDropdown.contains(e.target)) {
        els.langMenu.classList.add("hidden");
        els.langTrigger.setAttribute("aria-expanded", "false");
      }
    });

    els.searchInput.addEventListener("input", (e) => {
      state.search = e.target.value;
      renderCodes();
    });

    els.filterBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        els.filterBtns.forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.filter = btn.getAttribute("data-filter") || "all";
        renderCodes();
      });
    });
  }

  async function init() {
    state.lang = resolveInitialLang();
    updateLangUI();

    try {
      const [i18nRes, codesRes] = await Promise.all([
        fetch("./data/i18n.json"),
        fetch("./data/codes.json"),
      ]);

      if (!i18nRes.ok || !codesRes.ok) {
        throw new Error("Failed to load static data files.");
      }

      state.i18n = await i18nRes.json();
      const codesPayload = await codesRes.json();
      state.codes = Array.isArray(codesPayload.codes) ? codesPayload.codes : [];
      state.lastUpdated = codesPayload.lastUpdated || null;

      applyTranslations();
      renderStats();
      renderCodes();
    } catch (err) {
      console.error(err);
      els.emptyState.classList.remove("hidden");
    }

    bindEvents();
  }

  init();
})();
