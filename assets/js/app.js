(() => {
  const SUPPORTED_LANGS = ["vi", "en", "zh-CN", "zh-TW", "ko", "ja"];
  const STORAGE_KEY = "bw_giftcode_lang";
  const USED_CODES_KEY = "bw_used_codes";

  function loadUsedCodes() {
    try {
      const raw = localStorage.getItem(USED_CODES_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(arr) ? arr.map((c) => String(c).toUpperCase()) : []);
    } catch {
      return new Set();
    }
  }

  function saveUsedCodes(set) {
    localStorage.setItem(USED_CODES_KEY, JSON.stringify(Array.from(set)));
  }

  const state = {
    lang: "en",
    filter: "all",
    hideUsed: false,
    search: "",
    i18n: {},
    codes: [],
    usedCodes: loadUsedCodes(),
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
    hideUsedCheckbox: document.getElementById("hideUsedCheckbox"),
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

  function getEffectiveStatus(item) {
    if (item.status === "expired") return "expired";
    if (item.expiryDate) {
      const endMs = Date.parse(`${item.expiryDate}T23:59:59Z`);
      if (!Number.isNaN(endMs) && Date.now() > endMs) return "expired";
    }
    return "active";
  }

  function formatCountdown(expiryDate) {
    if (!expiryDate) return null;
    const endMs = Date.parse(`${expiryDate}T23:59:59Z`);
    if (Number.isNaN(endMs)) return null;
    const diffMs = endMs - Date.now();
    if (diffMs <= 0) return null;
    const totalHours = Math.floor(diffMs / 3600000);
    const days = Math.floor(totalHours / 24);
    const hours = totalHours % 24;
    if (days > 0) {
      return t("timeLeftDays").replace("{d}", days).replace("{h}", hours);
    }
    if (hours > 0) {
      return t("timeLeftHours").replace("{h}", hours);
    }
    return t("expiredToday");
  }

  function renderCodes() {
    const query = state.search.trim().toLowerCase();
    const filtered = state.codes.filter((item) => {
      const effectiveStatus = getEffectiveStatus(item);
      if (state.filter !== "all" && effectiveStatus !== state.filter) return false;
      if (state.hideUsed && state.usedCodes.has(item.code.toUpperCase())) return false;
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
      const effectiveStatus = getEffectiveStatus(item);
      const isExpired = effectiveStatus === "expired";
      const isUsed = state.usedCodes.has(item.code.toUpperCase());
      const card = document.createElement("article");
      card.className = `code-card${isExpired ? " expired" : ""}${isUsed ? " used" : ""}`;

      const top = document.createElement("div");
      top.className = "card-top";

      const badge = document.createElement("span");
      badge.className = `code-badge ${isExpired ? "badge-expired" : "badge-active"}`;
      badge.textContent = isExpired ? t("statusExpired") : t("statusActive");

      const usedBtn = document.createElement("button");
      usedBtn.type = "button";
      usedBtn.className = `used-btn${isUsed ? " is-used" : ""}`;
      usedBtn.textContent = isUsed ? t("markedUsedBtn") : t("markUsedBtn");
      usedBtn.addEventListener("click", () => {
        const key = item.code.toUpperCase();
        if (state.usedCodes.has(key)) {
          state.usedCodes.delete(key);
        } else {
          state.usedCodes.add(key);
        }
        saveUsedCodes(state.usedCodes);
        renderCodes();
      });

      top.append(badge, usedBtn);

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
          const countdown = !isExpired ? formatCountdown(item.expiryDate) : null;
          if (countdown) {
            exp.innerHTML = `${t("expiryLabel")}: ${item.expiryDate} · <span class="countdown-pill">${countdown}</span>`;
          } else {
            exp.textContent = `${t("expiryLabel")}: ${item.expiryDate}`;
          }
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

    if (els.searchInput) {
      els.searchInput.addEventListener("input", (e) => {
        state.search = e.target.value;
        renderCodes();
      });
    }

    if (els.hideUsedCheckbox) {
      els.hideUsedCheckbox.addEventListener("change", (e) => {
        state.hideUsed = e.target.checked;
        renderCodes();
      });
    }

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

  const MEME_FILES = [
    "./img-meme/1796816309478_254505475751624228_6303042144806574804_50cc97df6a81590cd9524b49e3cf848b.jpg",
    "./img-meme/1796816309504_254505475751624228_6303042144806574804_f81889a67dec697d710ac9d32c3017b9.jpg",
    "./img-meme/1796816309518_254505475751624228_6303042144806574804_f0151d4cafd85b29388c342d024c2c4f.jpg",
    "./img-meme/1796816309529_254505475751624228_6303042144806574804_1e7fa1947bfc4af230c30b8225d06d74.jpg",
    "./img-meme/1796816309539_254505475751624228_6303042144806574804_48be4d2ce3068e94420c23622c522422.jpg",
    "./img-meme/1796816309548_254505475751624228_6303042144806574804_7e96b466ab3165c85dbf959d738a3d72.jpg",
    "./img-meme/1796816309559_254505475751624228_6303042144806574804_910e1977deef04ad072e870a1777d458.jpg",
    "./img-meme/1796816309568_254505475751624228_6303042144806574804_918b2b2b2802352ca8adeab3f9ea3d23.jpg",
    "./img-meme/1796816309578_254505475751624228_6303042144806574804_1f651a980a6ddd631d26bc3488d7066d.jpg",
  ];

  const MEME_QUOTES = [
    "Chúc bạn hôm nay quay tướng 10 phát ra 3 SSR! ✨",
    "Code chỉ là phù du, nhân phẩm mới là tất cả. 🎲",
    "Đừng nhìn nữa, nhập code đi kẻo hết hạn! ⏳",
    "Nạp ít thôi, giữ thận mà chơi Tam Quốc! 🛡️",
    "Hôm nay trời đẹp, rất hợp để... đi xin thêm code. 😎",
    "Chúc bạn đánh đâu thắng đó, leo rank vù vù! ⚔️",
    "Nhập code xong nhớ vào Thư nhận quà nha, đừng quên đó! 📩",
    "Tướng xịn không tự nhiên sinh ra, nó đến từ... nhân phẩm. 🍀",
    "Chúc bạn mở rương toàn đồ đỏ, không dính đồ rác! 🎁",
    "Bấm ↻ để đổi vận mệnh... hoặc đổi cái meme khác. 🐱",
  ];

  function showRandomMeme() {
    const img = document.getElementById("memeImg");
    const quoteEl = document.getElementById("memeQuote");
    if (img && MEME_FILES.length > 0) {
      const current = img.getAttribute("src");
      let next = MEME_FILES[Math.floor(Math.random() * MEME_FILES.length)];
      if (MEME_FILES.length > 1 && next === current) {
        next = MEME_FILES[(MEME_FILES.indexOf(current) + 1) % MEME_FILES.length];
      }
      img.src = next;
    }
    if (quoteEl && MEME_QUOTES.length > 0) {
      const currentQ = quoteEl.textContent;
      let nextQ = MEME_QUOTES[Math.floor(Math.random() * MEME_QUOTES.length)];
      if (MEME_QUOTES.length > 1 && nextQ === currentQ) {
        nextQ = MEME_QUOTES[(MEME_QUOTES.indexOf(currentQ) + 1) % MEME_QUOTES.length];
      }
      quoteEl.textContent = nextQ;
    }
  }

  const memeBtn = document.getElementById("memeRefreshBtn");
  if (memeBtn) {
    memeBtn.addEventListener("click", showRandomMeme);
  }
  showRandomMeme();

  init();
})();
