(() => {
  const SUPPORTED_LANGS = ["vi", "en", "zh-CN", "zh-TW", "ko", "ja"];
  const STORAGE_KEY = "bw_giftcode_lang";
  const USED_CODES_KEY = "bw_used_codes";
  const USER_ID_STORAGE_KEY = "bw_redeem_user_id";
  const ACCOUNTS_STORAGE_KEY = "bw_saved_accounts";

  function getActiveAccountId() {
    try {
      return (localStorage.getItem(USER_ID_STORAGE_KEY) || "").trim();
    } catch {
      return "";
    }
  }

  function getUsedStorageKey(accountId) {
    return accountId ? `bw_redeemed_${accountId}` : USED_CODES_KEY;
  }

  function loadUsedCodes(accountId = getActiveAccountId()) {
    try {
      const raw = localStorage.getItem(getUsedStorageKey(accountId));
      const arr = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(arr) ? arr.map((c) => String(c).toUpperCase()) : []);
    } catch {
      return new Set();
    }
  }

  function saveUsedCodes(set, accountId = getActiveAccountId()) {
    localStorage.setItem(getUsedStorageKey(accountId), JSON.stringify(Array.from(set)));
  }

  function loadSavedAccounts() {
    try {
      const raw = localStorage.getItem(ACCOUNTS_STORAGE_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr.filter(Boolean).map((id) => String(id).trim()) : [];
    } catch {
      return [];
    }
  }

  function saveAccounts(list) {
    localStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(list));
  }

  const state = {
    lang: "en",
    filter: "all",
    hideUsed: false,
    search: "",
    i18n: {},
    codes: [],
    lastUpdated: null,
    usedCodes: loadUsedCodes(),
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
    copyToast: document.getElementById("copyToast"),
    copyToastText: document.getElementById("copyToastText"),
    copyAllBtn: document.getElementById("copyAllBtn"),
    toggleAllUsedBtn: document.getElementById("toggleAllUsedBtn"),
    shareCodesBtn: document.getElementById("shareCodesBtn"),
    redeemedProgressText: document.getElementById("redeemedProgressText"),
    redeemedProgressFill: document.getElementById("redeemedProgressFill"),
    backToTopBtn: document.getElementById("backToTopBtn"),
  };

  let toastTimer = null;

  function trackEvent(path, title) {
    if (window.goatcounter && typeof window.goatcounter.count === "function") {
      window.goatcounter.count({
        path,
        title,
        event: true,
      });
    }
  }

  function showToastMessage(message) {
    if (!els.copyToast || !els.copyToastText) return;
    els.copyToastText.textContent = message;
    els.copyToast.classList.add("show");
    els.copyToast.setAttribute("aria-hidden", "false");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.copyToast.classList.remove("show");
      els.copyToast.setAttribute("aria-hidden", "true");
    }, 2200);
  }

  function showCopyToast(code) {
    const template = t("copySuccessToast") || "Copied {code}!";
    showToastMessage(template.replace("{code}", code));
  }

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
      const val = t(key);
      if (el.classList.contains("legal-lines")) {
        el.innerHTML = "";
        val.split("\n").forEach((line) => {
          const trimmed = line.trim();
          if (!trimmed) return;
          const p = document.createElement("p");
          p.className = "legal-line";
          p.textContent = trimmed;
          el.appendChild(p);
        });
      } else {
        el.textContent = val;
      }
    });

    document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
      const key = el.getAttribute("data-i18n-placeholder");
      el.setAttribute("placeholder", t(key));
    });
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
    showCopyToast(code);
    trackEvent(`/event/copy/${encodeURIComponent(code)}`, `Copy Code: ${code}`);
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

  function isNewCode(item) {
    if (!item.releaseDate) return false;
    const relMs = Date.parse(`${item.releaseDate}T00:00:00Z`);
    if (Number.isNaN(relMs)) return false;
    const diffMs = Date.now() - relMs;
    return diffMs >= 0 && diffMs <= 7 * 24 * 3600000;
  }

  function isExpiringSoon(item) {
    if (!item.expiryDate) return false;
    const endMs = Date.parse(`${item.expiryDate}T23:59:59Z`);
    if (Number.isNaN(endMs)) return false;
    const diffMs = endMs - Date.now();
    return diffMs > 0 && diffMs <= 48 * 3600000;
  }

  function updateProgressUI() {
    const activeCodes = state.codes.filter((c) => getEffectiveStatus(c) === "active");
    const totalActive = activeCodes.length;
    const doneCount = activeCodes.filter((c) => state.usedCodes.has(c.code.toUpperCase())).length;
    if (els.redeemedProgressText) {
      els.redeemedProgressText.textContent = t("redeemedProgress")
        .replace("{done}", String(doneCount))
        .replace("{total}", String(totalActive));
    }
    if (els.redeemedProgressFill) {
      const pct = totalActive > 0 ? Math.round((doneCount / totalActive) * 100) : 0;
      els.redeemedProgressFill.style.width = `${pct}%`;
    }
    if (els.toggleAllUsedBtn) {
      const allMarked = totalActive > 0 && doneCount === totalActive;
      els.toggleAllUsedBtn.textContent = allMarked ? t("resetUsedBtn") : t("markAllUsedBtn");
    }
  }

  function renderCodes() {
    updateProgressUI();
    const query = state.search.trim().toLowerCase();
    const filtered = state.codes.filter((item) => {
      const effectiveStatus = getEffectiveStatus(item);
      const isUsed = state.usedCodes.has(item.code.toUpperCase());
      if (state.filter === "active" && effectiveStatus !== "active") return false;
      if (state.filter === "expired" && effectiveStatus !== "expired") return false;
      if (state.filter === "unredeemed" && (effectiveStatus !== "active" || isUsed)) return false;
      if (state.filter === "soon" && (effectiveStatus !== "active" || !isExpiringSoon(item))) return false;
      if (state.hideUsed && isUsed) return false;
      if (!query) return true;

      const reward = (item.rewards?.[state.lang] || item.rewards?.en || "").toLowerCase();
      return item.code.toLowerCase().includes(query) || reward.includes(query);
    });

    filtered.sort((a, b) => {
      const aExp = getEffectiveStatus(a) === "expired" ? 1 : 0;
      const bExp = getEffectiveStatus(b) === "expired" ? 1 : 0;
      if (aExp !== bExp) return aExp - bExp;
      if (!aExp) {
        const aSoon = isExpiringSoon(a) ? 0 : 1;
        const bSoon = isExpiringSoon(b) ? 0 : 1;
        if (aSoon !== bSoon) return aSoon - bSoon;
      }
      return 0;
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

      const badgesWrap = document.createElement("div");
      badgesWrap.className = "card-badges";

      const badge = document.createElement("span");
      badge.className = `code-badge ${isExpired ? "badge-expired" : "badge-active"}`;
      badge.textContent = isExpired ? t("statusExpired") : t("statusActive");
      badgesWrap.appendChild(badge);

      if (!isExpired && isNewCode(item)) {
        const newBadge = document.createElement("span");
        newBadge.className = "code-badge badge-new";
        newBadge.textContent = "NEW";
        badgesWrap.appendChild(newBadge);
      }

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

      top.append(badgesWrap, usedBtn);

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
            const soonClass = isExpiringSoon(item) ? " expiring-soon" : "";
            exp.innerHTML = `${t("expiryLabel")}: ${item.expiryDate} · <span class="countdown-pill${soonClass}">${countdown}</span>`;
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
        updateTetToggleLabel();
        updateMemeQuote();
        renderRecentUpdates();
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

    if (els.copyAllBtn) {
      els.copyAllBtn.addEventListener("click", async () => {
        const activeCodes = state.codes
          .filter((c) => getEffectiveStatus(c) === "active" && !state.usedCodes.has(c.code.toUpperCase()))
          .map((c) => c.code);
        if (activeCodes.length === 0) {
          showToastMessage(t("copyAllEmpty"));
          return;
        }
        const text = activeCodes.join("\n");
        try {
          await navigator.clipboard.writeText(text);
        } catch {
          const textarea = document.createElement("textarea");
          textarea.value = text;
          textarea.style.position = "fixed";
          textarea.style.opacity = "0";
          document.body.appendChild(textarea);
          textarea.select();
          document.execCommand("copy");
          document.body.removeChild(textarea);
        }
        showToastMessage(t("copyAllSuccess").replace("{n}", String(activeCodes.length)));
        trackEvent("/event/copy-all", `Copy All (${activeCodes.length})`);
      });
    }

    if (els.toggleAllUsedBtn) {
      els.toggleAllUsedBtn.addEventListener("click", () => {
        const activeCodes = state.codes.filter((c) => getEffectiveStatus(c) === "active");
        const allMarked =
          activeCodes.length > 0 &&
          activeCodes.every((c) => state.usedCodes.has(c.code.toUpperCase()));
        if (allMarked) {
          activeCodes.forEach((c) => state.usedCodes.delete(c.code.toUpperCase()));
        } else {
          activeCodes.forEach((c) => state.usedCodes.add(c.code.toUpperCase()));
        }
        saveUsedCodes(state.usedCodes);
        renderCodes();
      });
    }

    if (els.shareCodesBtn) {
      els.shareCodesBtn.addEventListener("click", async () => {
        const activeCodes = state.codes
          .filter((c) => getEffectiveStatus(c) === "active")
          .map((c) => `• ${c.code}`);
        if (activeCodes.length === 0) {
          showToastMessage(t("copyAllEmpty"));
          return;
        }
        const shareUrl = `${window.location.origin}${window.location.pathname}`;
        const shareText = `${t("shareCodesHeader")}\n${activeCodes.join("\n")}\n\n🔗 ${shareUrl}`;
        if (navigator.share) {
          try {
            await navigator.share({ title: t("siteTitle"), text: shareText });
            trackEvent("/event/share-codes", `Share Codes (${activeCodes.length})`);
            return;
          } catch { }
        }
        try {
          await navigator.clipboard.writeText(shareText);
        } catch {
          const textarea = document.createElement("textarea");
          textarea.value = shareText;
          textarea.style.position = "fixed";
          textarea.style.opacity = "0";
          document.body.appendChild(textarea);
          textarea.select();
          document.execCommand("copy");
          document.body.removeChild(textarea);
        }
        showToastMessage(t("shareCodesSuccess").replace("{n}", String(activeCodes.length)));
        trackEvent("/event/share-codes", `Share Codes (${activeCodes.length})`);
      });
    }

    if (els.backToTopBtn) {
      window.addEventListener(
        "scroll",
        () => {
          els.backToTopBtn.classList.toggle("show", window.scrollY > 350);
        },
        { passive: true }
      );
      els.backToTopBtn.addEventListener("click", () => {
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    }

    document.addEventListener("keydown", (e) => {
      const tag = (e.target && e.target.tagName) || "";
      const isTyping = tag === "INPUT" || tag === "TEXTAREA";
      if (e.key === "/" && !isTyping && els.searchInput) {
        e.preventDefault();
        els.searchInput.focus();
      } else if (e.key === "Escape" && document.activeElement === els.searchInput) {
        els.searchInput.value = "";
        state.search = "";
        els.searchInput.blur();
        renderCodes();
      }
    });
  }

  function renderRecentUpdates() {
    const bar = document.getElementById("recentUpdatesBar");
    const listEl = document.getElementById("recentUpdatesList");
    const timeEl = document.getElementById("recentUpdatedAt");
    if (!bar || !listEl) return;

    const newest = state.codes
      .filter((c) => getEffectiveStatus(c) === "active" && c.code)
      .slice()
      .sort((a, b) => String(b.releaseDate || "").localeCompare(String(a.releaseDate || "")))
      .slice(0, 4);

    if (newest.length === 0) {
      bar.classList.add("hidden");
      return;
    }

    if (timeEl) {
      if (state.lastUpdated) {
        const d = new Date(state.lastUpdated);
        timeEl.textContent = Number.isNaN(d.getTime())
          ? ""
          : `${t("lastUpdated")}: ${d.toLocaleDateString(state.lang === "vi" ? "vi-VN" : undefined)}`;
      } else {
        timeEl.textContent = "";
      }
    }

    listEl.innerHTML = "";
    newest.forEach((item) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "recent-code-chip";
      chip.title = item.rewards?.[state.lang] || item.rewards?.en || item.code;

      const dot = document.createElement("span");
      dot.className = "recent-code-dot";
      dot.setAttribute("aria-hidden", "true");

      const codeSpan = document.createElement("span");
      codeSpan.textContent = item.code;

      chip.append(dot, codeSpan);
      chip.addEventListener("click", () => copyCode(item.code, chip));
      listEl.appendChild(chip);
    });

    bar.classList.remove("hidden");
  }

  function populateReportDatalist() {
    const datalist = document.getElementById("activeCodesDatalist");
    if (!datalist) return;
    datalist.innerHTML = "";
    state.codes.forEach((item) => {
      if (!item || !item.code) return;
      const opt = document.createElement("option");
      opt.value = item.code;
      datalist.appendChild(opt);
    });
  }

  function updateTetToggleLabel() {
    const btn = document.getElementById("toggleTetThemeBtn");
    if (!btn) return;
    const isOff = document.body.classList.contains("tet-effects-off");
    btn.setAttribute("aria-pressed", String(!isOff));
    btn.textContent = isOff ? t("toggleTetEffectsOn") : t("toggleTetEffectsOff");
  }

  async function init() {
    state.lang = resolveInitialLang();
    updateLangUI();

    try {
      const [i18nRes, codesRes] = await Promise.all([
        fetch(`./data/i18n.json?v=${Date.now()}`, { cache: "no-store" }),
        fetch(`./data/codes.json?v=${Date.now()}`, { cache: "no-store" }),
      ]);

      if (!i18nRes.ok || !codesRes.ok) {
        throw new Error("Failed to load static data files.");
      }

      state.i18n = await i18nRes.json();
      const codesPayload = await codesRes.json();
      state.codes = Array.isArray(codesPayload.codes) ? codesPayload.codes : [];
      state.lastUpdated = codesPayload.lastUpdated || null;

      applyTranslations();
      updateTetToggleLabel();
      renderStats();
      renderRecentUpdates();
      populateReportDatalist();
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

  const MEME_QUOTES = {
    vi: [
      "Lửa trại sắp tắt rồi, nhập code sưởi ấm đi chúa công! 🔥",
      "Lữ Bố cũng phải quỳ trước tốc độ săn code của bạn. 🐴",
      "Gia Cát Lượng bấm quẻ bảo hôm nay bạn mở rương ra toàn mảnh cam! 🔮",
      "Tào Tháo còn chưa kịp nghĩ mưu, bạn đã đổi xong hết code! ⚡",
      "Đánh dã thú không bằng săn code miễn phí. 🐺",
      "Trương Phi hét vang trời: 'Nhập code lẹ kẻo hết hạn!' 📢",
      "Mùa đông tới rồi, tích lương thảo từ kho code thôi! ❄️",
      "Triệu Vân một mình cân cả bản đồ, còn bạn cân sạch kho quà! 🗡️",
      "Đổi xong nhớ mở Thư liền, để lâu lính canh ăn mất ráng chịu! 📩",
      "Bấm ↻ để cầu khấn Khổng Minh đổi gió! 🍃",
      "Hứa Chử ăn no rồi mới đánh, còn bạn nhập code xong mới quẩy! 🍖",
      "Tôn Quyền ngồi yên giữ Giang Đông, còn bạn gom sạch code! 🌊",
      "Điêu Thuyền mê hoặc Lữ Bố, còn bạn mê hoặc kho quà miễn phí! 💃",
      "Hoa Đà bốc thuốc trị hết cảnh... hết code! 🌿",
      "Quách Gia tính toán như thần, nhưng không tính được lúc nào hết mã! 🧠",
      "Nhập từng mã mà tay run như cầy sấy vì sợ hết lượt! 🙌",
    ],
    en: [
      "The bonfire is fading—redeem a code to warm up, My Lord! 🔥",
      "Even Lu Bu bows to your code-hunting speed. 🐴",
      "Zhuge Liang's divination says mythic shards drop today! 🔮",
      "Cao Cao is still scheming, while you already claimed every code! ⚡",
      "Hunting beasts is nice, hunting free codes is better. 🐺",
      "Zhang Fei roars: 'Redeem now before they expire!' 📢",
      "Winter is here—stockpile supplies from the code vault! ❄️",
      "Zhao Yun solos the map; you solo the entire gift stash! 🗡️",
      "Check your in-game Mail fast before the guards eat your loot! 📩",
      "Hit ↻ to ask Zhuge Liang to summon better winds! 🍃",
      "Xu Chu eats before fighting; you redeem codes before rolling! 🍖",
      "Sun Quan guards the river; you loot every single code! 🌊",
      "Diaochan charms Lu Bu; you charm every free reward! 💃",
      "Hua Tuo cures everything—except expired codes! 🌿",
      "Guo Jia plans like a genius, yet cannot predict code limits! 🧠",
      "Redeeming codes with shaking hands before redemptions run out! 🙌",
    ],
    "zh-CN": [
      "篝火快熄啦，主公快领码暖暖身子！🔥",
      "吕布见了你的领码手速都得甘拜下风。🐴",
      "诸葛亮掐指一算：你今天开箱必出橙色碎片！🔮",
      "曹操还在想计谋，你已经把码全兑换完了！⚡",
      "野外打猎哪有白嫖礼包码香。🐺",
      "张飞怒吼一声：“再不兑换就要过期啦！”📢",
      "寒冬已至，全靠礼包码囤粮草过冬！❄️",
      "赵云七进七出，你把福利库搬得干干净净！🗡️",
      "领完赶紧看邮箱，放久了小心被士兵偷吃！📩",
      "点一下 ↻ 请孔明借点东风改改运！🍃",
      "许褚吃饱才开打，你领完码才开冲！🍖",
      "孙权稳守江东，你把兑换码全搬空！🌊",
      "貂蝉迷倒吕布，你把免费福利全拿下！💃",
      "华佗妙手回春，唯独治不好过期码！🌿",
      "郭嘉算尽天机，唯独算不准礼包码余量！🧠",
      "手抖着逐个兑换，生怕下一秒额度就没了！🙌",
    ],
    "zh-TW": [
      "篝火快熄啦，主公快領碼暖暖身子！🔥",
      "呂布見了你的領碼手速都得甘拜下風。🐴",
      "諸葛亮掐指一算：你今天開箱必出橙色碎片！🔮",
      "曹操還在想計謀，你已經把碼全兌換完了！⚡",
      "野外打獵哪有白嫖禮包碼香。🐺",
      "張飛怒吼一聲：「再不兌換就要過期啦！」📢",
      "寒冬已至，全靠禮包碼囤糧草過冬！❄️",
      "趙雲七進七出，你把福利庫搬得乾乾淨淨！🗡️",
      "領完趕緊看信箱，放久了小心被士兵偷吃！📩",
      "按一下 ↻ 請孔明借點東風改改運！🍃",
      "許褚吃飽才開打，你領完碼才開衝！🍖",
      "孫權穩守江東，你把兌換碼全搬空！🌊",
      "貂蟬迷倒呂布，你把免費福利全拿下！💃",
      "華佗妙手回春，唯獨治不好過期碼！🌿",
      "郭嘉算盡天機，唯獨算不准禮包碼餘量！🧠",
      "手抖著逐個兌換，生怕下一秒額度就沒了！🙌",
    ],
    ko: [
      "화톳불이 꺼져가요, 주군! 코드 입력하고 몸 녹이세요! 🔥",
      "여포도 당신의 코드 사냥 속도엔 혀를 내두르겠네요. 🐴",
      "제갈량의 점괘: 오늘 상자에서 전설 조각이 쏟아집니다! 🔮",
      "조조가 계책을 짜는 동안 당신은 이미 코드를 다 썼군요! ⚡",
      "야수 사냥보다 무료 코드 사냥이 제맛이죠. 🐺",
      "장비의 사자후: '만료되기 전에 얼른 입력해라!' 📢",
      "혹한기가 왔어요—코드 창고에서 군량미를 비축하세요! ❄️",
      "조운이 전장을 휩쓸듯, 당신은 보상 창고를 싹쓸이하네요! 🗡️",
      "병사들이 몰래 먹기 전에 우편함부터 얼른 확인하세요! 📩",
      "↻ 눌러서 제갈량에게 동남풍 좀 빌려달라고 해보세요! 🍃",
      "허저도 배 채우고 싸우듯, 코드부터 챙기고 달립시다! 🍖",
      "손권이 강동을 지키듯, 당신은 코드를 싹 쓸어담네요! 🌊",
      "초선이 여포를 홀리듯, 당신은 무료 보상을 다 챙기네요! 💃",
      "화타도 만료된 코드 앞에서는 고개를 젓습니다! 🌿",
      "곽가도 코드 잔여 수량까지는 예측 못 했죠! 🧠",
      "수량 떨어질까 봐 손 덜덜 떨며 코드 입력 중! 🙌",
    ],
    ja: [
      "焚き火が消えそうですぞ、主君！コード入力で暖まりましょう！🔥",
      "呂布ですら、あなたのコード回収速度には脱帽です。🐴",
      "諸葛亮の占い：今日は宝箱から神話欠片がザクザク出ます！🔮",
      "曹操が策を練る間に、あなたはもう全コード交換済み！⚡",
      "野獣狩りより、無料コード狩りの方が美味しいですね。🐺",
      "張飛が一喝：「期限が切れる前にさっさと入力しろ！」📢",
      "極寒の冬到来—コード庫から兵糧を確保せよ！❄️",
      "趙雲が戦場を駆けるがごとく、報酬庫を総取りですね！🗡️",
      "兵士につまみ食いされる前に、すぐゲーム内メールを確認！📩",
      "↻ を押して孔明に東南の風を吹かせてもらおう！🍃",
      "許褚は腹ごしらえしてから出陣、あなたはコード回収してから出陣！🍖",
      "孫権が江東を守る横で、あなたは全コードを総ざらい！🌊",
      "貂蝉が呂布を魅了するように、あなたは無料報酬を全部ゲット！💃",
      "華佗の名医をもってしても、期限切れコードだけは治せない！🌿",
      "郭嘉の神算をもってしても、コードの残り枠までは読めない！🧠",
      "枠がなくなる前にと、手を震わせながらコード入力中！🙌",
    ],
  };

  let currentQuoteIndex = Math.floor(Math.random() * 10);

  function updateMemeQuote() {
    const quoteEl = document.getElementById("memeQuote");
    if (!quoteEl) return;
    const list = MEME_QUOTES[state.lang] || MEME_QUOTES.en;
    quoteEl.textContent = list[currentQuoteIndex % list.length];
  }

  function showRandomMeme() {
    const img = document.getElementById("memeImg");
    if (img && MEME_FILES.length > 0) {
      const current = img.getAttribute("src");
      let next = MEME_FILES[Math.floor(Math.random() * MEME_FILES.length)];
      if (MEME_FILES.length > 1 && next === current) {
        next = MEME_FILES[(MEME_FILES.indexOf(current) + 1) % MEME_FILES.length];
      }
      img.src = next;
    }
    const list = MEME_QUOTES[state.lang] || MEME_QUOTES.en;
    currentQuoteIndex = (currentQuoteIndex + 1 + Math.floor(Math.random() * (list.length - 1))) % list.length;
    updateMemeQuote();
  }

  const memeBtn = document.getElementById("memeRefreshBtn");
  if (memeBtn) {
    memeBtn.addEventListener("click", showRandomMeme);
  }
  showRandomMeme();

  // Hero 3-artwork showcase carousel
  const carousel = document.getElementById("heroCarousel");
  if (carousel) {
    const slides = Array.from(carousel.querySelectorAll(".hero-art-img"));
    const dots = Array.from(carousel.querySelectorAll(".carousel-dot"));
    let activeIdx = 0;
    const setSlide = (idx) => {
      activeIdx = (idx + slides.length) % slides.length;
      slides.forEach((s, i) => s.classList.toggle("is-active", i === activeIdx));
      dots.forEach((d, i) => d.classList.toggle("is-active", i === activeIdx));
    };
    dots.forEach((dot, i) => dot.addEventListener("click", () => setSlide(i)));
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches && slides.length > 1) {
      setInterval(() => setSlide(activeIdx + 1), 4500);
    }
  }

  // Scroll-to-bottom contact notification
  const contactBanner = document.getElementById("contactBanner");
  const contactBannerClose = document.getElementById("contactBannerClose");
  if (contactBanner) {
    let bannerDismissed = false;
    const updateContactBanner = () => {
      if (bannerDismissed) return;
      const scrollBottom = window.scrollY + window.innerHeight;
      const docHeight = document.documentElement.scrollHeight;
      const isNearBottom = docHeight - scrollBottom <= 120;
      contactBanner.classList.toggle("show", isNearBottom);
      contactBanner.setAttribute("aria-hidden", isNearBottom ? "false" : "true");
    };
    window.addEventListener("scroll", updateContactBanner, { passive: true });
    if (contactBannerClose) {
      contactBannerClose.addEventListener("click", () => {
        bannerDismissed = true;
        contactBanner.classList.remove("show");
        contactBanner.setAttribute("aria-hidden", "true");
      });
    }
    updateContactBanner();
  }

  // Author signature scroll reveal & click effect
  const authorSig = document.querySelector(".author-signature");
  if (authorSig) {
    if ("IntersectionObserver" in window) {
      const obs = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              authorSig.classList.add("is-visible");
              obs.unobserve(authorSig);
            }
          });
        },
        { threshold: 0.5 }
      );
      obs.observe(authorSig);
    } else {
      authorSig.classList.add("is-visible");
    }

    authorSig.addEventListener("click", () => {
      authorSig.classList.remove("is-clicked");
      void authorSig.offsetWidth;
      authorSig.classList.add("is-clicked");
      setTimeout(() => authorSig.classList.remove("is-clicked"), 260);
    });
  }

  // Auto Redeem All Codes
  const REDEEM_API_BASE = window.location.hostname.endsWith(".vercel.app")
    ? "/api/redeem"
    : "https://bladecode3q.vercel.app/api/redeem";

  function initAutoRedeem() {
    const userIdInput = document.getElementById("autoRedeemUserId");
    const redeemBtn = document.getElementById("autoRedeemBtn");
    const progressEl = document.getElementById("autoRedeemProgress");
    const statusEl = document.getElementById("autoRedeemStatus");
    const logEl = document.getElementById("autoRedeemLog");
    const chipsEl = document.getElementById("accountChips");

    if (!userIdInput || !redeemBtn || !statusEl || !logEl) return;

    const savedId = getActiveAccountId();
    if (savedId) {
      userIdInput.value = savedId;
      const accounts = loadSavedAccounts();
      if (!accounts.includes(savedId)) {
        accounts.unshift(savedId);
        saveAccounts(accounts.slice(0, 8));
      }
    }

    function renderAccountChips() {
      if (!chipsEl) return;
      const accounts = loadSavedAccounts();
      const activeId = getActiveAccountId();
      chipsEl.innerHTML = "";
      if (accounts.length === 0) {
        chipsEl.classList.add("hidden");
        return;
      }
      chipsEl.classList.remove("hidden");
      accounts.forEach((id) => {
        const chip = document.createElement("span");
        chip.className = `account-chip${id === activeId ? " active" : ""}`;
        chip.textContent = id;
        chip.addEventListener("click", () => {
          userIdInput.value = id;
          localStorage.setItem(USER_ID_STORAGE_KEY, id);
          state.usedCodes = loadUsedCodes(id);
          renderAccountChips();
          renderCodes();
        });

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "account-chip-del";
        delBtn.textContent = "×";
        delBtn.setAttribute("aria-label", `Remove ${id}`);
        delBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          const next = loadSavedAccounts().filter((a) => a !== id);
          saveAccounts(next);
          if (getActiveAccountId() === id) {
            const fallback = next[0] || "";
            if (fallback) {
              localStorage.setItem(USER_ID_STORAGE_KEY, fallback);
              userIdInput.value = fallback;
            } else {
              localStorage.removeItem(USER_ID_STORAGE_KEY);
              userIdInput.value = "";
            }
            state.usedCodes = loadUsedCodes(fallback);
            renderCodes();
          }
          renderAccountChips();
        });

        chip.appendChild(delBtn);
        chipsEl.appendChild(chip);
      });
    }

    renderAccountChips();

    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const LAST_REDEEM_AT_KEY = "bw_last_redeem_at";
    const RATE_LIMIT_BACKOFF_MS = [4000, 7000, 12000];
    const BASE_CODE_DELAY_MS = 1800;
    const COOLDOWN_CODE_DELAY_MS = 3200;
    const INTER_RUN_COOLDOWN_MS = 5000;

    function isRateLimitedResponse(res, json) {
      if (res && res.status === 429) return true;
      if (json && (json.code === 100009 || json.code === 429)) return true;
      const detail = json && json.detail ? String(json.detail) : "";
      return /limited|rate|too\s*many|frequent|頻繁|频繁|稍后|過快|过快/i.test(detail);
    }

    redeemBtn.addEventListener("click", async () => {
      const userId = userIdInput.value.trim();
      if (!userId) {
        statusEl.textContent = t("autoRedeemNeedId");
        statusEl.classList.remove("hidden");
        userIdInput.focus();
        return;
      }

      localStorage.setItem(USER_ID_STORAGE_KEY, userId);
      const accounts = loadSavedAccounts().filter((a) => a !== userId);
      accounts.unshift(userId);
      saveAccounts(accounts.slice(0, 8));
      state.usedCodes = loadUsedCodes(userId);
      renderAccountChips();

      const redeemedKey = `bw_redeemed_${userId}`;
      let redeemedForUser = new Set();
      try {
        const raw = localStorage.getItem(redeemedKey);
        if (raw) redeemedForUser = new Set(JSON.parse(raw));
      } catch { }

      const targetCodes = (state.codes || []).filter(
        (item) =>
          item &&
          item.code &&
          item.status !== "expired" &&
          !redeemedForUser.has(String(item.code).trim().toUpperCase())
      );

      if (targetCodes.length === 0) {
        statusEl.textContent = t("autoRedeemNoCodes");
        statusEl.classList.remove("hidden");
        return;
      }

      redeemBtn.disabled = true;
      userIdInput.disabled = true;
      logEl.innerHTML = "";
      logEl.classList.remove("hidden");
      statusEl.classList.remove("hidden");

      const lastRunAt = Number(localStorage.getItem(LAST_REDEEM_AT_KEY) || 0);
      const sinceLast = Date.now() - lastRunAt;
      if (lastRunAt > 0 && sinceLast < INTER_RUN_COOLDOWN_MS) {
        const waitMs = INTER_RUN_COOLDOWN_MS - sinceLast;
        const waitSec = Math.ceil(waitMs / 1000);
        statusEl.textContent = t("autoRedeemCooldown").replace("{sec}", String(waitSec));
        await sleep(waitMs);
      }

      let successCount = 0;
      let alreadyUsedCount = 0;
      let failCount = 0;
      let hitRateLimit = false;

      for (let i = 0; i < targetCodes.length; i++) {
        const codeStr = String(targetCodes[i].code).trim();
        if (progressEl) {
          progressEl.textContent = `${i + 1}/${targetCodes.length}`;
        }
        statusEl.textContent = t("autoRedeemProgressing")
          .replace("{code}", codeStr)
          .replace("{current}", String(i + 1))
          .replace("{total}", String(targetCodes.length));

        const li = document.createElement("li");
        const codeSpan = document.createElement("span");
        codeSpan.className = "log-code";
        codeSpan.textContent = codeStr;

        const msgSpan = document.createElement("span");

        try {
          const url = `${REDEEM_API_BASE}?user_id=${encodeURIComponent(
            userId
          )}&code=${encodeURIComponent(codeStr)}&region=global&cloud_id=167`;
          let res = await fetch(url, { method: "GET" });
          let json = null;
          try {
            json = await res.json();
          } catch {
            json = null;
          }

          for (
            let attempt = 0;
            attempt < RATE_LIMIT_BACKOFF_MS.length && isRateLimitedResponse(res, json);
            attempt++
          ) {
            hitRateLimit = true;
            const waitMs = RATE_LIMIT_BACKOFF_MS[attempt];
            statusEl.textContent = t("autoRedeemRateRetry")
              .replace("{code}", codeStr)
              .replace("{sec}", String(Math.round(waitMs / 1000)));
            await sleep(waitMs);
            res = await fetch(url, { method: "GET" });
            try {
              json = await res.json();
            } catch {
              json = null;
            }
          }

          if (json && (json.code === 0 || json.code === 200)) {
            successCount++;
            msgSpan.className = "log-ok";
            msgSpan.textContent = t("autoRedeemSuccess");
            state.usedCodes.add(codeStr.toUpperCase());
            redeemedForUser.add(codeStr.toUpperCase());
          } else if (json && json.code === 100037) {
            alreadyUsedCount++;
            msgSpan.className = "log-warn";
            msgSpan.textContent = t("autoRedeemUsed");
            state.usedCodes.add(codeStr.toUpperCase());
            redeemedForUser.add(codeStr.toUpperCase());
          } else if (isRateLimitedResponse(res, json)) {
            failCount++;
            hitRateLimit = true;
            msgSpan.className = "log-err";
            msgSpan.textContent = t("autoRedeemRateLimited");
          } else {
            failCount++;
            msgSpan.className = "log-err";
            const detail = json && json.detail ? String(json.detail) : "";
            msgSpan.textContent = detail || `Error (${json ? json.code : res.status})`;
          }
        } catch (err) {
          failCount++;
          msgSpan.className = "log-err";
          msgSpan.textContent = t("autoRedeemNetErr");
        }

        li.appendChild(codeSpan);
        li.appendChild(msgSpan);
        logEl.appendChild(li);
        logEl.scrollTop = logEl.scrollHeight;

        if (i < targetCodes.length - 1) {
          await sleep(hitRateLimit ? COOLDOWN_CODE_DELAY_MS : BASE_CODE_DELAY_MS);
        }
      }

      localStorage.setItem(LAST_REDEEM_AT_KEY, String(Date.now()));
      localStorage.setItem(redeemedKey, JSON.stringify(Array.from(redeemedForUser)));
      saveUsedCodes(state.usedCodes);
      if (typeof renderCodes === "function") {
        renderCodes();
      }

      statusEl.textContent = t("autoRedeemDone")
        .replace("{ok}", String(successCount))
        .replace("{used}", String(alreadyUsedCount))
        .replace("{fail}", String(failCount));
      redeemBtn.disabled = false;
      userIdInput.disabled = false;
      trackEvent("auto-redeem-complete", `Auto Redeem (${successCount} ok)`);
    });
  }

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    });
  }

  function initNewYearCountdown() {
    const gridEl = document.getElementById("nyCountdownGrid");
    const arrivedEl = document.getElementById("nyArrivedMsg");
    const daysEl = document.getElementById("nyDays");
    const hoursEl = document.getElementById("nyHours");
    const minsEl = document.getElementById("nyMinutes");
    const secsEl = document.getElementById("nySeconds");
    if (!gridEl || !daysEl || !hoursEl || !minsEl || !secsEl) return;

    const targetMs = new Date(2027, 1, 6, 0, 0, 0).getTime();
    const celebrateEndMs = new Date(2027, 1, 9, 0, 0, 0).getTime();
    const pad = (n) => String(n).padStart(2, "0");
    let fireworksStarted = false;

    function startNewYearFireworks(endMs) {
      if (fireworksStarted) return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      fireworksStarted = true;

      const canvas = document.createElement("canvas");
      canvas.id = "nyFireworksCanvas";
      canvas.className = "ny-fireworks-canvas";
      canvas.setAttribute("aria-hidden", "true");
      document.body.appendChild(canvas);

      const ctx = canvas.getContext("2d");
      if (!ctx) {
        canvas.remove();
        return;
      }

      let width = 0;
      let height = 0;
      const resize = () => {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        width = window.innerWidth;
        height = window.innerHeight;
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      };
      resize();
      window.addEventListener("resize", resize);

      const colors = [
        "#fbbf24",
        "#fde68a",
        "#34d399",
        "#f9a8d4",
        "#fb923c",
        "#f87171",
      ];
      const rockets = [];
      const sparks = [];

      const launchRocket = () => {
        const startX = width * (0.12 + Math.random() * 0.76);
        const targetY = height * (0.12 + Math.random() * 0.36);
        const speed = 7 + Math.random() * 3.5;
        const angle = -Math.PI / 2 + (Math.random() - 0.5) * 0.24;
        rockets.push({
          x: startX,
          y: height + 10,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          targetY,
          color: colors[Math.floor(Math.random() * colors.length)],
        });
      };

      const explode = (x, y, baseColor) => {
        const count = width < 640 ? 34 : 52;
        const altColor = colors[Math.floor(Math.random() * colors.length)];
        for (let i = 0; i < count; i++) {
          const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.2;
          const speed = 1.6 + Math.random() * 4.2;
          sparks.push({
            x,
            y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            alpha: 1,
            decay: 0.013 + Math.random() * 0.014,
            size: 1.5 + Math.random() * 1.8,
            color: i % 3 === 0 ? altColor : baseColor,
          });
        }
      };

      // Opening burst
      launchRocket();
      setTimeout(launchRocket, 240);
      setTimeout(launchRocket, 520);

      let lastLaunch = performance.now();
      let nextInterval = 750;
      let rafId = 0;

      const frame = (now) => {
        if (Date.now() >= endMs) {
          cancelAnimationFrame(rafId);
          window.removeEventListener("resize", resize);
          canvas.remove();
          if (arrivedEl) arrivedEl.classList.remove("is-celebrating");
          return;
        }

        rafId = requestAnimationFrame(frame);
        if (document.hidden) return;

        ctx.globalCompositeOperation = "destination-out";
        ctx.fillStyle = "rgba(0, 0, 0, 0.2)";
        ctx.fillRect(0, 0, width, height);
        ctx.globalCompositeOperation = "lighter";

        if (now - lastLaunch >= nextInterval) {
          launchRocket();
          if (Math.random() < 0.35) launchRocket();
          lastLaunch = now;
          nextInterval = 680 + Math.random() * 550;
        }

        for (let i = rockets.length - 1; i >= 0; i--) {
          const r = rockets[i];
          r.x += r.vx;
          r.y += r.vy;
          r.vy += 0.06;

          ctx.beginPath();
          ctx.arc(r.x, r.y, 2.2, 0, Math.PI * 2);
          ctx.fillStyle = r.color;
          ctx.fill();

          if (r.vy >= -0.6 || r.y <= r.targetY) {
            explode(r.x, r.y, r.color);
            rockets.splice(i, 1);
          }
        }

        for (let i = sparks.length - 1; i >= 0; i--) {
          const s = sparks[i];
          s.vx *= 0.985;
          s.vy = s.vy * 0.985 + 0.055;
          s.x += s.vx;
          s.y += s.vy;
          s.alpha -= s.decay;

          if (s.alpha <= 0) {
            sparks.splice(i, 1);
            continue;
          }

          ctx.globalAlpha = s.alpha;
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
          ctx.fillStyle = s.color;
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      };

      rafId = requestAnimationFrame(frame);
    }

    const tick = () => {
      const now = Date.now();
      const diff = targetMs - now;
      if (diff <= 0) {
        gridEl.classList.add("hidden");
        if (arrivedEl) {
          arrivedEl.classList.remove("hidden");
          if (now < celebrateEndMs) {
            arrivedEl.classList.add("is-celebrating");
          }
        }
        if (now < celebrateEndMs) {
          startNewYearFireworks(celebrateEndMs);
        }
        return false;
      }
      const totalSec = Math.floor(diff / 1000);
      const days = Math.floor(totalSec / 86400);
      const hours = Math.floor((totalSec % 86400) / 3600);
      const mins = Math.floor((totalSec % 3600) / 60);
      const secs = totalSec % 60;

      daysEl.textContent = pad(days);
      hoursEl.textContent = pad(hours);
      minsEl.textContent = pad(mins);
      secsEl.textContent = pad(secs);
      return true;
    };

    if (tick()) {
      const timer = setInterval(() => {
        if (!tick()) clearInterval(timer);
      }, 1000);
    }

    const TET_BLESSINGS = {
      vi: [
        "🧧 Lộc đầu xuân: Quay tướng ra toàn SSR, mở rương toàn mảnh đỏ!",
        "🏮 Xuân 2027 đại cát: Công thành thắng lợi, chiến lực tăng vùn vụt!",
        "🌸 Chúc Chúa Công năm mới vạn sự như ý, kho quà luôn đầy ắp!",
        "🎆 Phát tài phát lộc: Nhận hết giftcode, dẫn đầu bảng xếp hạng!",
        "🌼 Hoa mai nở rộ, Gia Cát Lượng bấm quẻ báo năm nay nhân phẩm cực đỉnh!",
        "🐎 Mã đáo thành công: Lữ Bố cũng không cản nổi bước tiến quân của bạn!",
        "✨ An khang thịnh vượng: Sức khỏe dồi dào, leo rank không biết mệt!",
        "🪙 Tiền vô như nước: Vàng ngập kho, đá cường hóa xài hoài không hết!",
        "🎉 Chúc mừng năm mới 2027: Đoàn kết quân đoàn, thống nhất thiên hạ!",
        "🥂 Nâng ly đón Tết: Vui vẻ bên gia đình, tối vào game săn boss rớt đồ xịn!",
      ],
      en: [
        "🧧 New Year Blessing: May your pulls shine with SSR heroes!",
        "🏮 Spring 2027 Fortune: Endless victories and overflowing rewards!",
        "🌸 Happy New Year! Wishing your legion unstoppable power!",
        "🎆 Prosperity Ahead: Claim every code and rule the battlefield!",
        "🌼 Blossoms of Luck: Your gear upgrades succeed on the first try!",
        "🐎 Swift Victory: Even Lu Bu cannot match your momentum in 2027!",
        "🪙 Golden Fortune: Unlimited gold and mythic shards in your mail!",
      ],
      "zh-CN": [
        "🧧 新春大吉：十连必出神将，宝箱开出满满红装！",
        "🏮 2027 鸿运当头：攻城拔寨无往不利，战力节节高升！",
        "🌸 花开富贵：礼包码领到手软，军团称霸全服！",
        "🎆 马到成功：新年欧气爆棚，强化锻造一发入魂！",
      ],
      "zh-TW": [
        "🧧 新春大吉：十連必出神將，寶箱開出滿滿紅裝！",
        "🏮 2027 鴻運當頭：攻城拔寨無往不利，戰力節節高升！",
        "🌸 花開富貴：禮包碼領到手軟，軍團稱霸全服！",
        "🎆 馬到成功：新年歐氣爆棚，強化鍛造一發入魂！",
      ],
      ko: [
        "🧧 새해 대박: 뽑기마다 SSR 장수 대풍년 기원!",
        "🏮 2027년 만사형통: 공성전 연승과 풍성한 보상!",
        "🌸 꽃길만 걷자: 장비 강화 원트에 성공, 랭킹 1위 달성!",
      ],
      ja: [
        "🧧 新春大吉：ガチャで神将がザクザク出ますように！",
        "🏮 2027年 運気上昇：連戦連勝、報酬も山盛り！",
        "🌸 桜舞う勝利：装備強化も一発成功、天下統一へ！",
      ],
    };

    const spawnTetBurst = (x, y) => {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const icons = ["🌸", "🌼", "🌸", "🌼", "🧧", "🎆", "✨", "🪙"];
      for (let i = 0; i < 18; i++) {
        const spark = document.createElement("span");
        spark.className = "tet-spark";
        spark.textContent = icons[i % icons.length];
        const angle = (Math.PI * 2 * i) / 18 + Math.random() * 0.35;
        const dist = 50 + Math.random() * 75;
        spark.style.left = `${x}px`;
        spark.style.top = `${y}px`;
        spark.style.setProperty("--tx", `${Math.round(Math.cos(angle) * dist)}px`);
        spark.style.setProperty("--ty", `${Math.round(Math.sin(angle) * dist - 20)}px`);
        document.body.appendChild(spark);
        setTimeout(() => spark.remove(), 920);
      }
    };

    const luckyBtn = document.getElementById("tetLuckyBtn");
    if (luckyBtn) {
      luckyBtn.addEventListener("click", (e) => {
        const rect = luckyBtn.getBoundingClientRect();
        spawnTetBurst(rect.left + rect.width / 2, rect.top + rect.height / 2);
        const list = TET_BLESSINGS[state.lang] || TET_BLESSINGS.en;
        const msg = list[Math.floor(Math.random() * list.length)];
        showToastMessage(msg);
      });
    }
  }

  function initInstallPrompt() {
    const installBtn = document.getElementById("installAppBtn");
    if (!installBtn) return;

    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      window.navigator.standalone === true;
    if (isStandalone) return;

    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
    let deferredPrompt = null;

    if (isIos) {
      installBtn.classList.remove("hidden");
    }

    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      deferredPrompt = e;
      installBtn.classList.remove("hidden");
    });

    window.addEventListener("appinstalled", () => {
      deferredPrompt = null;
      installBtn.classList.add("hidden");
    });

    installBtn.addEventListener("click", async () => {
      if (deferredPrompt) {
        deferredPrompt.prompt();
        const { outcome } = await deferredPrompt.userChoice;
        deferredPrompt = null;
        if (outcome === "accepted") {
          installBtn.classList.add("hidden");
        }
      } else if (isIos) {
        showToastMessage(t("installIosHint"));
      } else {
        showToastMessage(t("installManualHint"));
      }
    });
  }

  function initLegalModal() {
    const openBtn = document.getElementById("openLegalBtn");
    const modal = document.getElementById("legalModal");
    const backdrop = document.getElementById("legalModalBackdrop");
    const closeBtn = document.getElementById("legalModalClose");
    const confirmBtn = document.getElementById("legalModalConfirm");
    if (!openBtn || !modal) return;

    const setModalOpen = (open) => {
      modal.classList.toggle("hidden", !open);
      modal.setAttribute("aria-hidden", open ? "false" : "true");
      document.body.style.overflow = open ? "hidden" : "";
    };

    openBtn.addEventListener("click", () => setModalOpen(true));
    if (backdrop) backdrop.addEventListener("click", () => setModalOpen(false));
    if (closeBtn) closeBtn.addEventListener("click", () => setModalOpen(false));
    if (confirmBtn) confirmBtn.addEventListener("click", () => setModalOpen(false));

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !modal.classList.contains("hidden")) {
        setModalOpen(false);
      }
    });
  }

  function initTetEffectsToggle() {
    const btn = document.getElementById("toggleTetThemeBtn");
    const STORAGE_TET_KEY = "bw_tet_effects";
    const saved = localStorage.getItem(STORAGE_TET_KEY);
    if (saved === "off") {
      document.body.classList.add("tet-effects-off");
    }
    updateTetToggleLabel();

    if (!btn) return;
    btn.addEventListener("click", () => {
      const nextOff = !document.body.classList.contains("tet-effects-off");
      document.body.classList.toggle("tet-effects-off", nextOff);
      localStorage.setItem(STORAGE_TET_KEY, nextOff ? "off" : "on");
      updateTetToggleLabel();
    });
  }

  function initShareCardExport() {
    const exportBtn = document.getElementById("exportCardBtn");
    const modal = document.getElementById("shareCardModal");
    const backdrop = document.getElementById("shareCardBackdrop");
    const closeBtn = document.getElementById("shareCardClose");
    const previewImg = document.getElementById("shareCardPreview");
    const downloadBtn = document.getElementById("downloadCardImageBtn");
    const copyImgBtn = document.getElementById("copyCardImageBtn");
    if (!exportBtn || !modal || !previewImg) return;

    let currentCanvas = null;

    const setModalOpen = (open) => {
      modal.classList.toggle("hidden", !open);
      modal.setAttribute("aria-hidden", open ? "false" : "true");
      document.body.style.overflow = open ? "hidden" : "";
    };

    const drawRoundRect = (ctx, x, y, w, h, r) => {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
    };

    const loadLogo = () =>
      new Promise((resolve) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = "./img/logo.webp";
      });

    exportBtn.addEventListener("click", async () => {
      const activeCodes = state.codes.filter((c) => getEffectiveStatus(c) === "active");
      if (activeCodes.length === 0) {
        showToastMessage(t("copyAllEmpty"));
        return;
      }

      const displayCodes = activeCodes.slice(0, 16);
      const cols = displayCodes.length > 6 ? 2 : 1;
      const rows = Math.ceil(displayCodes.length / cols);
      const width = 1080;
      const cardH = 88;
      const gap = 16;
      const headerH = 175;
      const footerH = 88;
      const height = headerH + rows * (cardH + gap) + footerH;

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      // Background
      const bgGrad = ctx.createLinearGradient(0, 0, width, height);
      bgGrad.addColorStop(0, "#0b0d14");
      bgGrad.addColorStop(0.55, "#131724");
      bgGrad.addColorStop(1, "#090b10");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // Outer gold frame
      ctx.strokeStyle = "rgba(251, 191, 36, 0.45)";
      ctx.lineWidth = 3;
      drawRoundRect(ctx, 20, 20, width - 40, height - 40, 24);
      ctx.stroke();

      // Logo + Header
      const logo = await loadLogo();
      const padX = 52;
      let titleX = padX;
      if (logo) {
        ctx.save();
        drawRoundRect(ctx, padX, 46, 76, 76, 16);
        ctx.clip();
        ctx.drawImage(logo, padX, 46, 76, 76);
        ctx.restore();
        titleX = padX + 96;
      }

      ctx.fillStyle = "#fbbf24";
      ctx.font = "800 32px 'Be Vietnam Pro', sans-serif";
      ctx.fillText("BLADE WAR: THREE KINGDOMS", titleX, 82);

      const dateStr = new Date().toLocaleDateString(state.lang === "vi" ? "vi-VN" : "en-US");
      ctx.fillStyle = "#cbd5e1";
      ctx.font = "600 20px 'Be Vietnam Pro', sans-serif";
      ctx.fillText(`${t("shareCardSubtitle")} • ${dateStr} (${activeCodes.length})`, titleX, 114);

      // Divider
      ctx.strokeStyle = "rgba(251, 191, 36, 0.22)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(padX, 146);
      ctx.lineTo(width - padX, 146);
      ctx.stroke();

      // Code cards
      const gridW = width - padX * 2;
      const colW = cols === 2 ? (gridW - gap) / 2 : gridW;

      displayCodes.forEach((item, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const x = padX + col * (colW + gap);
        const y = headerH + row * (cardH + gap);

        ctx.fillStyle = "rgba(255, 255, 255, 0.045)";
        drawRoundRect(ctx, x, y, colW, cardH, 14);
        ctx.fill();

        ctx.strokeStyle = "rgba(251, 191, 36, 0.25)";
        ctx.lineWidth = 1.2;
        drawRoundRect(ctx, x, y, colW, cardH, 14);
        ctx.stroke();

        ctx.fillStyle = "#fde68a";
        ctx.font = "700 24px 'JetBrains Mono', monospace";
        ctx.fillText(item.code, x + 18, y + 36);

        const rawReward = item.rewards?.[state.lang] || item.rewards?.en || "";
        const maxChars = cols === 2 ? 42 : 82;
        const rewardStr =
          rawReward.length > maxChars ? `${rawReward.slice(0, maxChars - 1)}…` : rawReward;
        ctx.fillStyle = "#94a3b8";
        ctx.font = "500 16px 'Be Vietnam Pro', sans-serif";
        ctx.fillText(rewardStr, x + 18, y + 66);
      });

      // Footer
      const footerY = height - 44;
      ctx.fillStyle = "#94a3b8";
      ctx.font = "600 18px 'Be Vietnam Pro', sans-serif";
      const siteHost = window.location.host || "bladecode3q.vercel.app";
      ctx.fillText(`🔗 ${siteHost}${window.location.pathname}`, padX, footerY);

      ctx.fillStyle = "#fbbf24";
      ctx.textAlign = "right";
      ctx.fillText("1017 - M Thuận", width - padX, footerY);
      ctx.textAlign = "left";

      currentCanvas = canvas;
      previewImg.src = canvas.toDataURL("image/png");
      setModalOpen(true);
      trackEvent("/event/export-card", `Export Share Card (${activeCodes.length})`);
    });

    if (downloadBtn) {
      downloadBtn.addEventListener("click", () => {
        if (!currentCanvas) return;
        const link = document.createElement("a");
        const stamp = new Date().toISOString().slice(0, 10);
        link.download = `bladewar-giftcodes-${stamp}.png`;
        link.href = currentCanvas.toDataURL("image/png");
        link.click();
      });
    }

    if (copyImgBtn) {
      copyImgBtn.addEventListener("click", async () => {
        if (!currentCanvas) return;
        if (!navigator.clipboard || typeof ClipboardItem === "undefined") {
          showToastMessage(t("copyCardUnsupported"));
          return;
        }
        try {
          const blob = await new Promise((resolve) => currentCanvas.toBlob(resolve, "image/png"));
          if (!blob) throw new Error("Blob failed");
          await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
          showToastMessage(t("copyCardSuccess"));
        } catch {
          showToastMessage(t("copyCardUnsupported"));
        }
      });
    }

    if (backdrop) backdrop.addEventListener("click", () => setModalOpen(false));
    if (closeBtn) closeBtn.addEventListener("click", () => setModalOpen(false));
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !modal.classList.contains("hidden")) {
        setModalOpen(false);
      }
    });
  }

  const REPORT_API_BASE = window.location.hostname.endsWith(".vercel.app")
    ? "/api/report"
    : "https://bladecode3q.vercel.app/api/report";

  function initReportModal() {
    const openBtn = document.getElementById("openReportBtn");
    const modal = document.getElementById("reportModal");
    const backdrop = document.getElementById("reportModalBackdrop");
    const closeBtn = document.getElementById("reportModalClose");
    const form = document.getElementById("reportForm");
    const codeInput = document.getElementById("reportCodeInput");
    const noteInput = document.getElementById("reportNoteInput");
    const statusEl = document.getElementById("reportStatusMsg");
    const submitBtn = document.getElementById("reportSubmitBtn");
    const emailFallback = document.getElementById("reportEmailFallback");
    if (!openBtn || !modal || !form || !codeInput) return;

    const setModalOpen = (open) => {
      modal.classList.toggle("hidden", !open);
      modal.setAttribute("aria-hidden", open ? "false" : "true");
      document.body.style.overflow = open ? "hidden" : "";
      if (open) {
        if (statusEl) {
          statusEl.className = "report-status hidden";
          statusEl.textContent = "";
        }
        if (emailFallback) emailFallback.classList.add("hidden");
        setTimeout(() => codeInput.focus(), 50);
      }
    };

    openBtn.addEventListener("click", () => setModalOpen(true));
    if (backdrop) backdrop.addEventListener("click", () => setModalOpen(false));
    if (closeBtn) closeBtn.addEventListener("click", () => setModalOpen(false));
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !modal.classList.contains("hidden")) {
        setModalOpen(false);
      }
    });

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const typeEl = form.querySelector('input[name="reportType"]:checked');
      const type = typeEl ? typeEl.value : "expired";
      const code = codeInput.value.trim().toUpperCase();
      const note = noteInput ? noteInput.value.trim() : "";

      if (!code) {
        codeInput.focus();
        return;
      }

      if (submitBtn) submitBtn.disabled = true;
      if (emailFallback) emailFallback.classList.add("hidden");
      if (statusEl) {
        statusEl.className = "report-status";
        statusEl.textContent = t("reportSending");
      }

      const subject = encodeURIComponent(
        type === "new_code" ? `[BladeCode3Q] New Code: ${code}` : `[BladeCode3Q] Expired Code: ${code}`
      );
      const body = encodeURIComponent(`Type: ${type}\nCode: ${code}\nNote: ${note || "(none)"}`);
      if (emailFallback) {
        emailFallback.href = `mailto:goldenbiuz6@gmail.com?subject=${subject}&body=${body}`;
      }

      try {
        const res = await fetch(REPORT_API_BASE, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ type, code, note }),
        });
        const data = await res.json().catch(() => null);

        if (res.ok && data && data.ok) {
          if (statusEl) {
            statusEl.className = "report-status is-ok";
            statusEl.textContent = t("reportSuccess");
          }
          codeInput.value = "";
          if (noteInput) noteInput.value = "";
          trackEvent(`/event/report/${type}`, `Report: ${code}`);
        } else {
          if (statusEl) {
            statusEl.className = "report-status is-err";
            statusEl.textContent = t("reportFallbackMsg");
          }
          if (emailFallback) emailFallback.classList.remove("hidden");
        }
      } catch {
        if (statusEl) {
          statusEl.className = "report-status is-err";
          statusEl.textContent = t("reportFallbackMsg");
        }
        if (emailFallback) emailFallback.classList.remove("hidden");
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }

  initLegalModal();
  initReportModal();
  initShareCardExport();
  initTetEffectsToggle();
  initInstallPrompt();
  initNewYearCountdown();
  initAutoRedeem();
  init();
})();
