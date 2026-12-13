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

  function showCopyToast(code) {
    if (!els.copyToast || !els.copyToastText) return;
    const template = t("copySuccessToast") || "Copied {code}!";
    els.copyToastText.textContent = template.replace("{code}", code);
    els.copyToast.classList.add("show");
    els.copyToast.setAttribute("aria-hidden", "false");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.copyToast.classList.remove("show");
      els.copyToast.setAttribute("aria-hidden", "true");
    }, 2200);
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
      el.textContent = t(key);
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
        updateMemeQuote();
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
        fetch("./data/i18n.json", { cache: "no-store" }),
        fetch("./data/codes.json", { cache: "no-store" }),
      ]);

      if (!i18nRes.ok || !codesRes.ok) {
        throw new Error("Failed to load static data files.");
      }

      state.i18n = await i18nRes.json();
      const codesPayload = await codesRes.json();
      state.codes = Array.isArray(codesPayload.codes) ? codesPayload.codes : [];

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

  const MEME_QUOTES = {
    vi: [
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
    ],
    en: [
      "May your next 10-pull bring 3 SSRs! ✨",
      "Codes are temporary, gacha luck is forever. 🎲",
      "Stop staring and redeem the code before it expires! ⏳",
      "Save your wallet, play smart in Three Kingdoms! 🛡️",
      "Great weather today... perfect for hunting more codes. 😎",
      "May you win every battle and climb the ranks fast! ⚔️",
      "Don't forget to check your in-game Mail after redeeming! 📩",
      "Top-tier heroes don't grow on trees—they come from luck. 🍀",
      "May every chest you open drop mythic gear! 🎁",
      "Click ↻ to change your destiny... or just the meme. 🐱",
    ],
    "zh-CN": [
      "祝你今天十连抽直接出3个SSR！✨",
      "兑换码只是浮云，欧气才是王道。🎲",
      "别光看着啦，赶紧去兑换，小心过期！⏳",
      "理性氪金，快乐征战三国！🛡️",
      "今天天气真好，最适合……再来白嫖几个礼包码。😎",
      "祝你百战百胜，排位一路连胜！⚔️",
      "兑换完别忘了去游戏邮箱领取奖励哦！📩",
      "极品武将不是天生的，全靠人品爆发。🍀",
      "祝你开箱全是红装，绝不歪垃圾！🎁",
      "点击 ↻ 改写命运……或者只是换张表情包。🐱",
    ],
    "zh-TW": [
      "祝你今天十連抽直接出3個SSR！✨",
      "虛寶碼只是浮雲，歐氣才是王道。🎲",
      "別光看著啦，趕緊去兌換，小心過期！⏳",
      "理性課金，快樂征戰三國！🛡️",
      "今天天氣真好，最適合……再來領幾個禮包碼。😎",
      "祝你百戰百勝，排位一路連勝！⚔️",
      "兌換完別忘了去遊戲信箱領取獎勵哦！📩",
      "極品武將不是天生的，全靠人品爆發。🍀",
      "祝你開箱全是紅裝，絕不歪垃圾！🎁",
      "點擊 ↻ 改寫命運……或者只是換張迷因圖。🐱",
    ],
    ko: [
      "오늘 10연차에서 SSR 3장 뜨길 기원합니다! ✨",
      "쿠폰은 거들 뿐, 결국 중요한 건 뽑기 운! 🎲",
      "구경만 하지 말고 만료되기 전에 얼른 입력하세요! ⏳",
      "과금은 적당히, 삼국지는 즐겁게! 🛡️",
      "날씨도 좋은데... 쿠폰이나 더 찾아볼까요? 😎",
      "백전백승! 랭크 쭉쭉 올리세요! ⚔️",
      "코드 입력 후 게임 내 우편함 확인하는 거 잊지 마세요! 📩",
      "전설 장수는 하늘에서 떨어지지 않는다, 오직 운빨! 🍀",
      "상자 열 때마다 최고급 장비만 나오길! 🎁",
      "↻ 눌러서 운명을 바꿔보세요... 아니면 짤만 바꾸든가요. 🐱",
    ],
    ja: [
      "今日の10連ガチャでSSRが3枚出ますように！✨",
      "コードは一時的、でもガチャ運は永遠。🎲",
      "見ているだけじゃダメ、期限切れ前に今すぐ入力！⏳",
      "課金は計画的に、三国志を思いっきり楽しもう！🛡️",
      "いい天気ですね…新しいギフトコードを探すのにぴったり。😎",
      "連戦連勝！ランクを一気に駆け上がろう！⚔️",
      "コード入力後はゲーム内メールの受け取りをお忘れなく！📩",
      "最強武将は偶然じゃない、すべては引きの強さ。🍀",
      "宝箱を開けるたびに最高レア装備が出ますように！🎁",
      "↻ を押して運命を変える…か、ただミームを変えるだけ。🐱",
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

  init();
})();
