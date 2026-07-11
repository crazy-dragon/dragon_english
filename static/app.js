const state = {

    difficulty: localStorage.getItem('dragon-difficulty') || 'medium',
    activeTab: 'catalogue',
    tabs: [],
    nextId: 1,
    words: {},
    info: { total_words: 0, unknown_count: 0 },
    totalPages: 0,
    markedPages: 0,
    fontSettings: { basic: 1, def: 1, example: 1 },
    voices: [],
    selectedVoice: null,
    voiceOpen: false,
    statsData: [],
    roundsData: [],
    statsTab: 'heatmap',
    statsChart: null,  // ECharts instance
    username: 'alfred',  // For observability
    enteredPages: new Set(),
    darkTheme: localStorage.getItem('dragon-dark-theme') === '1',
    soundEnabled: localStorage.getItem('dragon-sound') !== '0'
};

/* ============ Audio feedback (Web Audio API, offline, zero-dependency) ============ */
const audioFeedback = {
    ctx: null,
    ensure() {
        if (!this.ctx) {
            try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); }
            catch (e) { this.ctx = null; }
        }
        if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
        return this.ctx;
    },
    // Tactile wooden "click" for toggles (mark/eye/debug)
    playClick() {
        if (!state.soundEnabled) return;
        const ctx = this.ensure();
        if (!ctx) return;
        const t = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(720, t);
        osc.frequency.exponentialRampToValueAtTime(420, t + 0.05);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(0.12, t + 0.004);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.1);
    },
    // Gentle dual-tone ring for finishing a study session
    playSuccess() {
        if (!state.soundEnabled) return;
        const ctx = this.ensure();
        if (!ctx) return;
        const t = ctx.currentTime;
        [660, 880].forEach((freq, i) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.value = freq;
            const start = t + i * 0.09;
            gain.gain.setValueAtTime(0.0001, start);
            gain.gain.exponentialRampToValueAtTime(0.1, start + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.28);
            osc.connect(gain).connect(ctx.destination);
            osc.start(start);
            osc.stop(start + 0.3);
        });
    }
};

/* ============ Dark Theme ============ */
function applyDarkTheme() {
    const isDark = state.darkTheme;
    document.body.classList.toggle('dark-mode', isDark);
    localStorage.setItem('dragon-dark-theme', isDark ? '1' : '0');
    const sun = $('.sun-icon');
    const moon = $('.moon-icon');
    if (sun && moon) {
        sun.style.display = isDark ? 'block' : 'none';
        moon.style.display = isDark ? 'none' : 'block';
    }
    // Re-render ECharts with correct theme colors if stats modal is open
    if (state.statsChart) {
        renderStats();
    }
}

/* ============ Sound State ============ */
function applySoundState() {
    const btn = $('#audio-toggle-btn span');
    if (btn) {
        btn.textContent = state.soundEnabled ? 'Audio feedback: On' : 'Audio feedback: Off';
    }
    localStorage.setItem('dragon-sound', state.soundEnabled ? '1' : '0');
}

function formatParaphrase(text) {
    if (!text) return '';
    try {
        const arr = JSON.parse(text);
        if (Array.isArray(arr)) return arr.join('<br>');
    } catch {}
    return text;
}

function skeletonCards(n) {
    let html = '';
    for (let i = 0; i < n; i++) {
        html += `
        <div class="skeleton-card">
            <div class="skeleton-line short"></div>
            <div class="skeleton-line mid"></div>
            <div class="skeleton-line"></div>
        </div>`;
    }
    return html;
}

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

const voiceMgr = {
    init() {
        const load = () => {
            this.voices = speechSynthesis.getVoices().filter(v => v.lang.startsWith('en'));
            if (!this.selectedVoice && this.voices.length) this.selectedVoice = this.voices[0];
            state.voices = this.voices;
            state.selectedVoice = this.selectedVoice;
            renderVoiceDropdown();
        };
        load();
        if (speechSynthesis.onvoiceschanged !== undefined) {
            speechSynthesis.onvoiceschanged = load;
        }
    },
    speak(text) {
        if (!speechSynthesis) return;
        speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        if (this.selectedVoice) u.voice = this.selectedVoice;
        speechSynthesis.speak(u);
    }
};

// ==================== Gamepad / Controller Support & Card Mode ====================
let cardModeActive = false;
let cardModeCardIndex = 0;
let cardModeFocusIndex = 0;
let cardModeFocusables = [];
let cardModeCurrentCard = null;

function toggleCardMode() {
    const indicator = $('#gamepad-indicator');
    if (!state.activeTab || !state.activeTab.startsWith('s')) {
        showToast('Please open a word page first');
        indicator.classList.remove('active');
        return;
    }
    cardModeActive = !cardModeActive;
    if (cardModeActive) {
        enterCardMode();
    } else {
        exitCardMode();
    }
}

function enterCardMode() {
    const indicator = $('#gamepad-indicator');
    cardModeActive = true;
    document.body.classList.add('card-mode');
    if (indicator) indicator.classList.add('active');
    const page = $(`.study-page[data-tab-id="${state.activeTab}"]`);
    if (!page) return;
    const pageNum = parseInt(state.activeTab.slice(1));
    const words = state.words[pageNum] || [];
    if (words.length === 0) { exitCardMode(); return; }
    cardModeCardIndex = 0;
    renderCardModeSingle(pageNum);
}

function exitCardMode() {
    const indicator = $('#gamepad-indicator');
    cardModeActive = false;
    document.body.classList.remove('card-mode');
    if (indicator) indicator.classList.remove('active');
    const page = $(`.study-page[data-tab-id="${state.activeTab}"]`);
    if (page) {
        const single = page.querySelector('#card-mode-single');
        if (single) single.innerHTML = '';
    }
    document.querySelectorAll('.gamepad-focused').forEach(el => el.classList.remove('gamepad-focused'));
    cardModeFocusables = [];
}

function renderCardModeSingle(pageNum) {
    const page = $(`.study-page[data-tab-id="s${pageNum}"]`);
    if (!page) return;
    const words = state.words[pageNum] || [];
    if (words.length === 0) { exitCardMode(); return; }
    cardModeCardIndex = Math.min(cardModeCardIndex, words.length - 1);
    let single = page.querySelector('#card-mode-single');
    if (!single) {
        single = document.createElement('div');
        single.id = 'card-mode-single';
        page.insertBefore(single, page.firstChild);
    }
    const word = words[cardModeCardIndex];
    single.innerHTML = `<div class="font-basic font-def font-example" style="--scale-basic:${state.fontSettings.basic};--scale-def:${state.fontSettings.def};--scale-example:${state.fontSettings.example}">${buildCardHtml(word, cardModeCardIndex, '', '')}</div>`;
    const card = single.querySelector('.word-card');
    cardModeCurrentCard = card;
    updateCardProgress();
    collectCardFocusables(card);
    if (cardModeFocusIndex >= cardModeFocusables.length) cardModeFocusIndex = 0;
    updateCardFocus();
}

function showCard() {
    renderCardModeSingle(parseInt(state.activeTab.slice(1)));
}

function updateCardProgress() {
    const page = $(`.study-page[data-tab-id="${state.activeTab}"]`);
    if (!page) return;
    const single = page.querySelector('#card-mode-single');
    if (!single) return;
    const cards = single.querySelectorAll('.word-card');
    let prog = single.querySelector('.card-mode-progress');
    if (!prog) {
        prog = document.createElement('div');
        prog.className = 'card-mode-progress';
        single.insertBefore(prog, single.firstChild);
    }
    prog.textContent = `Card ${cardModeCardIndex + 1} / ${cards.length}`;
}

function collectCardFocusables(card) {
    cardModeFocusables = [];
    if (!card) return;
    const order = ['play', 'toggle-def', 'mark', 'debug'];
    for (const action of order) {
        const btn = card.querySelector(`[data-action="${action}"]`);
        if (btn && btn.offsetParent !== null) cardModeFocusables.push(btn);
    }
}

function updateCardFocus() {
    document.querySelectorAll('.gamepad-focused').forEach(el => el.classList.remove('gamepad-focused'));
    if (cardModeFocusables.length > 0 && cardModeFocusables[cardModeFocusIndex]) {
        cardModeFocusables[cardModeFocusIndex].classList.add('gamepad-focused');
    }
}

const gamepadMgr = {
    enabled: false,
    gamepadIndex: -1,

    prevButtons: {},
    cooldown: 0,
    COOLDOWN_FRAMES: 12,
    AXIS_THRESHOLD: 0.5,

    init() {
        window.addEventListener('gamepadconnected', (e) => this.onConnect(e));
        window.addEventListener('gamepaddisconnected', (e) => this.onDisconnect(e));
        const gpBtn = $('#gamepad-indicator');
        if (gpBtn) gpBtn.addEventListener('click', toggleCardMode);
        const gamepads = navigator.getGamepads();
        for (const gp of gamepads) {
            if (gp) { this.onConnect({ gamepad: gp }); break; }
        }
    },

    onConnect(e) {
        this.enabled = true;
        this.gamepadIndex = e.gamepad.index;
        const ind = $('#gamepad-indicator');
        if (ind) ind.classList.add('connected');
        if (!this.pollId) this.poll();
    },

    onDisconnect(e) {
        if (e.gamepad.index === this.gamepadIndex) {
            this.enabled = false;
            this.gamepadIndex = -1;
            const ind = $('#gamepad-indicator');
            if (ind) ind.classList.remove('connected');
            if (this.pollId) { cancelAnimationFrame(this.pollId); this.pollId = null; }
        }
    },

    poll() {
        if (!this.enabled) { this.pollId = null; return; }
        const gamepads = navigator.getGamepads();
        const gp = gamepads[this.gamepadIndex];
        if (!gp) { this.onDisconnect({ gamepad: { index: this.gamepadIndex } }); return; }
        const [lx, ly] = gp.axes;
        if ((Math.abs(lx) > this.AXIS_THRESHOLD || Math.abs(ly) > this.AXIS_THRESHOLD) && this.cooldown <= 0) {
            if (Math.abs(lx) > Math.abs(ly)) {
                this.navigate(lx > 0 ? 'right' : 'left');
            } else {
                this.navigate(ly > 0 ? 'down' : 'up');
            }
            this.cooldown = this.COOLDOWN_FRAMES;
        }
        if (this.cooldown > 0) this.cooldown--;
        for (let i = 0; i < gp.buttons.length; i++) {
            const pressed = gp.buttons[i].pressed;
            const prev = this.prevButtons[i] || false;
            if (pressed && !prev) this.handleButton(i);
            this.prevButtons[i] = pressed;
        }
        this.pollId = requestAnimationFrame(() => this.poll());
    },

    handleButton(index) {
        if (!cardModeActive) return;
        const pageNum = parseInt(state.activeTab.slice(1));
        const words = state.words[pageNum] || [];
        if (words.length === 0) return;
        if (index === 6) {
            if (cardModeCardIndex > 0) {
                cardModeCardIndex--;
                showCard();
            }
        } else if (index === 7) {
            if (cardModeCardIndex < words.length - 1) {
                cardModeCardIndex++;
                showCard();
            }
        } else if (index === 0) {
            if (cardModeFocusables.length > 0 && cardModeFocusables[cardModeFocusIndex]) {
                const btn = cardModeFocusables[cardModeFocusIndex];
                this.pressEffect(btn);
                btn.click();
            }
        }
    },

    navigate(dir) {
        if (!cardModeActive) return;
        if (cardModeFocusables.length === 0) return;
        if (dir === 'up' || dir === 'down') {
            const step = dir === 'down' ? 1 : -1;
            cardModeFocusIndex = (cardModeFocusIndex + step + cardModeFocusables.length) % cardModeFocusables.length;
        } else {
            const step = dir === 'right' ? 1 : -1;
            cardModeFocusIndex = (cardModeFocusIndex + step + cardModeFocusables.length) % cardModeFocusables.length;
        }
        updateCardFocus();
    },

    pressEffect(el) {
        el.classList.remove('gamepad-press');
        void el.offsetWidth;
        el.classList.add('gamepad-press');
        setTimeout(() => el.classList.remove('gamepad-press'), 350);
    },

    isVisible(el) {
        if (!el || !el.isConnected) return false;
        let node = el;
        while (node && node.nodeType === 1) {
            const style = window.getComputedStyle(node);
            if (style.display === 'none') return false;
            if (style.visibility === 'hidden') return false;
            node = node.parentElement;
        }
        return true;
    }
};

// ==================== Observability Tracking ====================
const observabilityMgr = {
    track(action, wordId) {
        // 异步上报，不阻塞 UI
        fetch('/v1/observability/event', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                username: state.username,
                word_id: wordId,
                action: action
            })
        }).catch(err => console.error('Observability track error:', err));
    }
};

async function loadInfo() {
    try {
        const r = await fetch('/v1/learn/info');
        state.info = await r.json();
        state.totalPages = Math.ceil(state.info.total_words / 100);
    } catch (e) { console.error(e); }
    
    try {
        const r = await fetch('/v1/learn/page_status');
        const d = await r.json();
        state.markedPages = d.marked_pages_count || 0;
    } catch (e) {}
    
    renderCatalogue();
    updateStatsText();
}

async function loadPage(pageNum) {
    if (state.words[pageNum]) return state.words[pageNum];
    
    try {
        const r = await fetch(`/v1/learn/page?page=${pageNum}&page_size=100`);
        const d = await r.json();
        state.words[pageNum] = d.words.map(w => ({
            ...w,
            pageNum: pageNum,
            showDef: false,
            examples: w.examples?.map(e => ({ ...e, show: false })) || []
        }));
        return state.words[pageNum];
    } catch (e) {
        console.error(e);
        return [];
    }
}

function setDifficulty(level) {
    state.difficulty = level;
    localStorage.setItem('dragon-difficulty', level);
    
    $('.content-scroll').setAttribute('data-difficulty', level);
    $$('.study-page').forEach(el => el.setAttribute('data-difficulty', level));
    
    // Sync sidebar badge
    const badge = $('.diff-badge');
    if (badge) {
        const letter = level.charAt(0).toUpperCase();
        const label = letter + level.slice(1);
        badge.textContent = letter;
        badge.dataset.level = level;
        badge.dataset.tooltip = 'Current: ' + label;
    }
}

function openPage(n) {
    const existingTab = state.tabs.find(t => t.type === 'study' && t.pageNum === n);
    if (existingTab) {
        // 已打开的tab，添加抖动动画提示
        const tabEl = document.querySelector(`[data-tab="${existingTab.id}"]`);
        if (tabEl) {
            tabEl.classList.add('shake');
            setTimeout(() => tabEl.classList.remove('shake'), 300);
        }
        return;
    }
    state.tabs.push({ id: 's' + n, type: 'study', title: 'P' + String(n).padStart(3, '0'), pageNum: n });
    state.tabs.sort((a, b) => a.pageNum - b.pageNum);
    saveOpenTabs();
    renderTabs();
    renderStudyPages();
    // 不自动切换，让用户停留在目录页
}

function closeTab(id) {
    state.tabs = state.tabs.filter(t => t.id !== id);
    saveOpenTabs();
    if (state.activeTab === id) {
        state.activeTab = 'catalogue';
    }
    renderTabs();
    renderStudyPages();
    renderContent();
}

function saveOpenTabs() {
    localStorage.setItem('dragon-open-tabs', JSON.stringify(state.tabs.filter(t => t.type === 'study').map(t => t.pageNum)));
}

function restoreOpenTabs() {
    const saved = localStorage.getItem('dragon-open-tabs');
    if (saved) {
        try {
            const pageNumbers = JSON.parse(saved);
            pageNumbers.forEach(n => {
                if (!state.tabs.find(t => t.type === 'study' && t.pageNum === n)) {
                    state.tabs.push({ id: 's' + n, type: 'study', title: 'P' + String(n).padStart(3, '0'), pageNum: n });
                }
            });
            state.tabs.sort((a, b) => a.pageNum - b.pageNum);
        } catch (e) {}
    }
}

const scrollPositions = {};

function saveScrollPosition() {
    if (state.activeTab && state.activeTab.startsWith('s')) {
        const container = $('.content-scroll');
        if (container) {
            scrollPositions[state.activeTab] = container.scrollTop;
        }
    }
}

function restoreScrollPosition(tabId) {
    if (tabId && tabId.startsWith('s') && scrollPositions[tabId] !== undefined) {
        const container = $('.content-scroll');
        if (container) {
            container.scrollTop = scrollPositions[tabId];
        }
    }
}

function setActiveTab(id) {
    saveScrollPosition();
    state.activeTab = id;
    renderTabs();
    renderContent();
    
    if (id.startsWith('s')) {
        const pageNum = parseInt(id.slice(1));
        loadPage(pageNum).then(() => {
            renderStudyPage(pageNum);
            restoreScrollPosition(id);
            if (cardModeActive) enterCardMode();
        });
    } else if (cardModeActive) {
        exitCardMode();
    }
}

function findWordById(wordId) {
    for (const pageNum in state.words) {
        const word = state.words[pageNum].find(w => w.id === wordId);
        if (word) return { word, pageNum: parseInt(pageNum) };
    }
    return null;
}

function toggleMark(wordId) {
    const result = findWordById(wordId);
    if (!result) return;
    
    const wasUnknown = result.word.is_unknown === 1;
    
    fetch('/v1/learn/mark', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ word_id: wordId })
    })
    .then(r => r.json())
    .then(d => {
        if (d.success) {
            result.word.is_unknown = d.is_unknown;
            renderStudyPage(result.pageNum);
            audioFeedback.playClick();
            // Track mark or unmark based on previous state
            observabilityMgr.track(wasUnknown ? 'word_unmark' : 'word_mark', wordId);
        }
    });
}

function toggleDebug(wordId) {
    const result = findWordById(wordId);
    if (!result) return;
    
    fetch('/v1/learn/debug', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ word_id: wordId })
    })
    .then(r => r.json())
    .then(d => {
        if (d.success) {
            result.word.debug = d.debug;
            renderStudyPage(result.pageNum);
            audioFeedback.playClick();
        }
    });
}

function renderTabs() {
    const container = $('.sidebar-content');
    const diffLetter = state.difficulty.charAt(0).toUpperCase();
    const diffLabel = state.difficulty.charAt(0).toUpperCase() + state.difficulty.slice(1);
    const catalogueTab = `<div class="tab-item catalogue-tab ${state.activeTab === 'catalogue' ? 'active' : ''}" data-tab="catalogue">
        <span>DragonEnglish</span>
        <span class="diff-badge" data-level="${state.difficulty}" data-tooltip="Current: ${diffLabel}">${diffLetter}</span>
    </div>`;
    
    const studyTabs = state.tabs.filter(t => t.type === 'study').map(t => {
        const isActive = state.activeTab === t.id;
        const isReview = t.pageNum > state.markedPages;
        const tabClass = isReview ? 'review-tab' : 'study-tab';
        return `<div class="tab-item ${tabClass} ${isActive ? 'active' : ''}" data-tab="${t.id}">
            <span>${t.title}</span>
            <button class="tab-close-btn" data-tab-id="${t.id}" data-tooltip="Finish this page">×</button>
        </div>`;
    }).join('');
    
    container.innerHTML = catalogueTab + studyTabs;
}

function renderCatalogue() {
    const container = $('#catalogue-grid');
    if (!container) return;
    
    let html = '';
    for (let i = 1; i <= state.totalPages; i++) {
        const marked = i <= state.markedPages;
        html += `<button class="page-btn ${marked ? 'marked' : 'mastered'}" data-page="${i}">${String(i).padStart(3, '0')}</button>`;
    }
    container.innerHTML = html;
}

function updateStatsText() {
    const el = $('#refresh-stats span');
    if (el) el.textContent = `${state.info.unknown_count} / ${state.info.total_words}`;
}

async function refreshStats() {
    const btn = $('#refresh-stats');
    if (!btn || btn.classList.contains('loading')) return;
    
    btn.classList.add('loading');
    
    try {
        await loadInfo();
        showToast('Statistics refreshed!');
    } catch (e) {
        showToast('Failed to refresh', true);
    } finally {
        btn.classList.remove('loading');
    }
}

function buildCardHtml(word, idx, enterCls, enterDelay) {
    const highlighted = word.is_unknown === 1 ? 'highlighted' : '';
    const markActive = word.is_unknown === 1 ? 'is-active' : '';
    const debugActive = word.debug ? 'is-active' : '';
    const isAdvanced = state.difficulty === 'advanced';
    const defShow = word.showDef ? 'show' : '';

    let html = `
    <div class="word-card ${highlighted} ${enterCls}" data-word-id="${word.id}" style="${enterDelay}">
        <div class="card-header">
            <div class="word-basic">
                <span class="word-index">${String(word.current_order).padStart(2, '0')}</span>
                <span class="word-title">${word.word}</span>
                <span class="word-phonetic">${word.phonetic_us || ''}</span>
            </div>
            <div class="actions">
                <button class="action-btn act-play" data-action="play" data-word="${word.word}" data-word-id="${word.id}" data-tooltip="Play Pronunciation">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
                </button>
                <button class="action-btn eye-btn act-eye" data-action="toggle-def" data-word-id="${word.id}" data-tooltip="Toggle Definition">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                </button>
                <button class="action-btn act-mark ${markActive}" data-action="mark" data-word-id="${word.id}" data-tooltip="Mark as Unknown">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="${word.is_unknown === 1 ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>
                </button>
                <button class="action-btn act-debug ${debugActive}" data-action="debug" data-word-id="${word.id}" data-tooltip="Debug Word">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>
                </button>
            </div>
        </div>
        <div class="definition ${defShow}">
            <div class="def-en ${defShow}">${formatParaphrase(word.paraphrase_en)}</div>
            <div class="def-cn ${isAdvanced ? '' : defShow}">${formatParaphrase(word.paraphrase_zh)}</div>
        </div>`;

    if (word.examples?.length) {
        html += `<div class="divider"></div><div class="examples">`;
        word.examples.forEach((ex, idx) => {
            const exShow = ex.show ? 'show' : '';
            const btnActive = ex.show ? 'active' : '';
            html += `
            <div class="example-item">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                    <div class="ex-en" style="flex:1;word-wrap:break-word;word-break:break-word;">${ex.en || ''}</div>
                    <button class="action-btn eye-btn example-toggle-btn ${btnActive}" data-action="toggle-ex" data-word-id="${word.id}" data-ex-idx="${idx}" data-tooltip="Toggle Translation">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                    </button>
                </div>
                <div class="ex-cn ${exShow}">${ex.zh || ''}</div>
            </div>`;
        });
        html += `</div>`;
    }

    html += `</div>`;
    return html;
}

function renderStudyPage(pageNum) {
    const container = $(`#study-${pageNum}`);
    if (!container) return;
    
    const words = state.words[pageNum] || [];
    if (words.length === 0) {
        container.innerHTML = skeletonCards(5);
        return;
    }
    
    const scaleStyle = `--scale-basic:${state.fontSettings.basic};--scale-def:${state.fontSettings.def};--scale-example:${state.fontSettings.example}`;

    const firstEnter = !state.enteredPages.has(pageNum);
    if (firstEnter) state.enteredPages.add(pageNum);

    let html = `<div class="font-basic font-def font-example" style="${scaleStyle}">`;

    words.forEach((word, idx) => {
        const enterCls = firstEnter ? 'enter' : '';
        const enterDelay = firstEnter ? `animation-delay:${idx * 28}ms;` : '';
        html += buildCardHtml(word, idx, enterCls, enterDelay);
    });
    
    html += `</div>`;
    container.innerHTML = html;
    
    if (cardModeActive && state.activeTab === `s${pageNum}`) {
        renderCardModeSingle(pageNum);
    }
}

function renderContent() {
    const catalogue = $('#catalogue-view');
    const studyPages = $$('.study-page');
    
    catalogue.style.display = state.activeTab === 'catalogue' ? 'block' : 'none';
    
    studyPages.forEach(el => {
        el.style.display = state.activeTab === el.dataset.tabId ? 'block' : 'none';
    });
}

function renderStudyPages() {
    const container = $('#study-pages-container');
    if (!container) return;
    
    container.innerHTML = state.tabs.filter(t => t.type === 'study').map(t => {
        const pageNum = t.pageNum;
        return `<div id="study-${pageNum}" class="study-page" data-tab-id="${t.id}" data-page="${pageNum}" data-difficulty="${state.difficulty}" style="padding: 16px 16px 0 16px;display:none;">
            <div style="padding: 16px;">${skeletonCards(5)}</div>
        </div>`;
    }).join('');
}

function renderVoiceDropdown() {
    const list = $('.voice-list');
    if (!list) return;
    
    list.innerHTML = state.voices.map(v => {
        const active = state.selectedVoice?.voiceURI === v.voiceURI ? 'active' : '';
        return `<button class="voice-option ${active}" data-voice-uri="${v.voiceURI}">${v.name}</button>`;
    }).join('');
}

function renderSettings() {
    $('#font-basic-value').textContent = state.fontSettings.basic.toFixed(1) + 'x';
    $('#font-def-value').textContent = state.fontSettings.def.toFixed(1) + 'x';
    $('#font-example-value').textContent = state.fontSettings.example.toFixed(1) + 'x';
}

function rerenderCurrentPage() {
    if (state.activeTab.startsWith('s')) {
        const pageNum = parseInt(state.activeTab.slice(1));
        renderStudyPage(pageNum);
    }
}

function showModal(type) {
    const modal = $(`#${type}-modal`);
    if (modal) {
        modal.style.display = 'flex';
        modal.classList.add('show');
    }
}

function hideModal(type) {
    const modal = $(`#${type}-modal`);
    if (modal) {
        modal.style.display = 'none';
        modal.classList.remove('show');
    }

    // Dispose ECharts instance when stats modal is closed
    if (type === 'stats' && state.statsChart) {
        state.statsChart.dispose();
        state.statsChart = null;
    }
}

function showToast(message, isError = false) {
    const toast = $('#toast');
    toast.textContent = message;
    toast.style.background = isError 
        ? 'linear-gradient(135deg, #ef4444, #dc2626)' 
        : 'linear-gradient(135deg, #10b981, #059669)';
    toast.style.boxShadow = isError 
        ? '0 4px 12px rgba(239, 68, 68, 0.3)' 
        : '0 4px 12px rgba(16, 185, 129, 0.3)';
    toast.classList.remove('show');
    void toast.offsetWidth;
    toast.classList.add('show');
    
    setTimeout(() => {
        toast.classList.remove('show');
    }, 2000);
}

async function fetchStats() {
    try {
        const r = await fetch('/v1/stats');
        const d = await r.json();
        if (d.success) {
            state.statsData = d.data;
            return true;
        }
        return false;
    } catch (e) {
        console.error(e);
        return false;
    }
}

async function fetchRounds() {
    try {
        const r = await fetch('/v1/rounds');
        const d = await r.json();
        if (d.success) {
            state.roundsData = d.data;
            return true;
        }
        return false;
    } catch (e) {
        console.error(e);
        return false;
    }
}

function drawHeatmap(chart, data) {
    const pageWidth = 100;
    const totalPages = Math.ceil(data.length / pageWidth);
    
    // Calculate counts for title
    const unknownCount = data.filter(d => d.is_unknown === 1).length;
    const masteredCount = data.filter(d => d.is_unknown === 0).length;
    const today = new Date().toISOString().split('T')[0];
    
    // Build heatmap data: [x, y, value] where x is 0-99, y is page index
    const heatmapData = data.map(item => {
        const idx = item.word_order - 1;
        const col = idx % pageWidth;  // x: 0-99
        const row = Math.floor(idx / pageWidth);  // y: 0-201
        return [col, row, item.is_unknown];
    });
    
    // Y-axis labels: P1, P2, ... (every 50 pages)
    const yAxisLabels = [];
    for (let i = 0; i < totalPages; i++) {
        if (i % 50 === 0 || i === 0) {
            yAxisLabels.push(`P${i + 1}`);
        } else {
            yAxisLabels.push('');
        }
    }
    
    const isDark = state.darkTheme;
    const inkColor = isDark ? '#f1f5f9' : '#1e293b';
    const ink3Color = isDark ? '#94a3b8' : '#64748b';
    const borderColor = isDark ? '#1a2a1a' : '#888888';

    const option = {
        title: {
            text: `Heatmap · Unknown ${unknownCount} · Mastered ${masteredCount} · ${today}`,
            left: 'center',
            top: 0,
            textStyle: {
                fontSize: 12,
                fontWeight: 'bold',
                color: inkColor
            }
        },
        animation: false,
        tooltip: { show: false },
        grid: {
            left: 40,
            right: 10,
            top: 30,
            bottom: 0,
            containLabel: false
        },
        xAxis: {
            type: 'category',
            data: Array.from({ length: 100 }, (_, i) => i),
            min: 0,
            max: 99,
            splitArea: { show: false },
            axisLine: { show: false },
            axisTick: { show: false },
            axisLabel: { show: false }
        },
        yAxis: {
            type: 'category',
            data: yAxisLabels,
            min: 0,
            max: totalPages - 1,
            inverse: true,  // P1 at top
            splitArea: { show: false },
            axisLine: { show: false },
            axisTick: { show: false },
            axisLabel: {
                show: true,
                fontSize: 7,
                color: ink3Color,
                interval: 0,
                align: 'right'
            }
        },
        visualMap: {
            show: false,
            min: 0,
            max: 1,
            pieces: [
                { value: 0, color: '#224F3A' },  // Mastered
                { value: 1, color: '#FFE266' }   // Unknown
            ]
        },
        series: [{
            type: 'heatmap',
            data: heatmapData,
            itemStyle: {
                borderColor: borderColor,
                borderWidth: 1
            },
            emphasis: { disabled: true },
            select: { disabled: true }
        }]
    };
    
    chart.setOption(option);
    
    // Resize to square cells
    const container = chart.getDom();
    const containerWidth = Math.min(window.innerWidth * 0.85, 1000);
    const cellSize = 8;
    chart.resize({ width: 100 * cellSize + 50, height: totalPages * cellSize + 50 });
}

function drawHistogram(chart, data) {
    const pageWidth = 100;
    const totalPages = Math.ceil(data.length / pageWidth);
    
    // Calculate counts for title
    const unknownCount = data.filter(d => d.is_unknown === 1).length;
    const masteredCount = data.filter(d => d.is_unknown === 0).length;
    const today = new Date().toISOString().split('T')[0];
    
    // Aggregate per page
    const pageStats = [];
    for (let p = 0; p < totalPages; p++) {
        const pageData = data.filter(item => {
            const idx = item.word_order - 1;
            return Math.floor(idx / pageWidth) === p;
        });
        const mastered = pageData.filter(d => d.is_unknown === 0).length;
        const unknown = pageData.filter(d => d.is_unknown === 1).length;
        pageStats.push({ page: p + 1, mastered, unknown, total: pageData.length });
    }
    
    // Y-axis data: P1, P2, ... (every 50 pages)
    const yAxisData = pageStats.map((_, i) => {
        if (i % 50 === 0 || i === 0) {
            return `P${i + 1}`;
        }
        return '';
    });
    
    // Build stacked bar data
    const masteredData = pageStats.map(s => s.mastered);
    const unknownData = pageStats.map(s => s.unknown);
    
    const isDark = state.darkTheme;
    const inkColor = isDark ? '#f1f5f9' : '#1e293b';
    const ink3Color = isDark ? '#94a3b8' : '#64748b';
    const splitLineColor = isDark ? '#1a2a1a' : '#e5e5e5';

    const option = {
        title: {
            text: `Histogram · Unknown ${unknownCount} · Mastered ${masteredCount} · ${today}`,
            left: 'center',
            top: 0,
            textStyle: {
                fontSize: 12,
                fontWeight: 'bold',
                color: inkColor
            }
        },
        animation: false,
        tooltip: { show: false },
        grid: {
            left: 40,
            right: 20,
            top: 30,
            bottom: 20,
            containLabel: false
        },
        xAxis: {
            type: 'value',
            min: 0,
            max: 100,
            axisLine: { show: false },
            axisTick: { show: false },
            axisLabel: {
                show: true,
                fontSize: 8,
                color: ink3Color,
                interval: 0,
                formatter: '{value}%'
            },
            splitLine: {
                show: true,
                lineStyle: { color: splitLineColor, type: 'dashed' }
            }
        },
        yAxis: {
            type: 'category',
            data: yAxisData,
            inverse: true,  // P1 at top
            axisLine: { show: false },
            axisTick: { show: false },
            axisLabel: {
                show: true,
                fontSize: 7,
                color: ink3Color,
                interval: 0,
                align: 'right'
            }
        },
        series: [
            {
                name: 'Mastered',
                type: 'bar',
                stack: 'total',
                barWidth: 8,
                data: masteredData,
                itemStyle: { color: '#224F3A' },
                emphasis: { disabled: true },
                select: { disabled: true }
            },
            {
                name: 'Unknown',
                type: 'bar',
                stack: 'total',
                barWidth: 8,
                data: unknownData,
                itemStyle: { color: '#FFE266' },
                emphasis: { disabled: true },
                select: { disabled: true }
            }
        ]
    };
    
    // Optional: Add 50% baseline line
    option.series.push({
        type: 'line',
        markLine: {
            silent: true,
            symbol: 'none',
            data: [{
                xAxis: 50,
                lineStyle: {
                    color: '#94a3b8',
                    width: 1,
                    type: 'dashed'
                },
                label: { show: false }
            }]
        }
    });
    
    chart.setOption(option);
    
    // Resize to 90% of container
    const container = chart.getDom();
    // Use window width for mobile compatibility
    const cellSize = 8;
    chart.resize({ width: 100 * cellSize + 50, height: totalPages * cellSize + 50 });
}

/* ============ Babel Tower (ECharts Funnel) ============ */
function drawBabel(chart, data) {
    const chartEl = $('#stats-chart');
    if (chartEl) chartEl.classList.add('babel-active');
    if (!data || data.length === 0) {
        chart.setOption({
            title: {
                text: 'Babel Tower',
                left: 'center',
                top: 0,
                textStyle: { fontSize: 12, fontWeight: 'bold', color: state.darkTheme ? '#f1f5f9' : '#1e293b' }
            },
            graphic: {
                type: 'text',
                left: 'center',
                top: 'center',
                style: {
                    text: 'No rounds yet. Complete a Go Again to start.',
                    fontSize: 13,
                    fill: state.darkTheme ? '#94a3b8' : '#64748b'
                }
            }
        });
        return;
    }
    
    const isDark = state.darkTheme;
    const inkColor = isDark ? '#f1f5f9' : '#1e293b';
    const ink3Color = isDark ? '#94a3b8' : '#64748b';
    
    const sorted = [...data].sort((a, b) => a.round_number - b.round_number);
    const maxVal = Math.max(...sorted.map(r => r.marked_count), 1);
    
    chart.setOption({
        title: {
            text: 'Babel Tower',
            left: 'center',
            top: 0,
            textStyle: { fontSize: 12, fontWeight: 'bold', color: inkColor }
        },
        tooltip: { show: false },
        series: [{
            type: 'funnel',
            sort: 'ascending',
            left: 80,
            right: 60,
            top: 20,
            bottom: 5,
            height: '50%',
            min: 0,
            max: maxVal,
            minSize: '0%',
            maxSize: '100%',
            gap: 2,
            label: {
                show: true,
                position: 'right',
                fontSize: 11,
                fontWeight: 700,
                color: ink3Color,
                formatter: p => {
                    const r = sorted[p.dataIndex];
                    const d = new Date(r.end_time);
                    const t = d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
                    return 'R' + r.round_number + '  ' + p.value + ' / ' + t;
                }
            },
            labelLine: { show: false },
            itemStyle: {
                borderColor: isDark ? '#0e150e' : '#fff',
                borderWidth: 2
            },
            emphasis: { disabled: true },
            data: sorted.map(r => ({
                value: r.marked_count,
                name: 'Round ' + r.round_number,
                itemStyle: {
                    color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
                        { offset: 0, color: '#4ade80' },
                        { offset: 1, color: '#166534' }
                    ])
                }
            }))
        }]
    });
}

function renderStats() {
    const chartEl = $('#stats-chart');
    if (!chartEl) return;
    
    if (!state.statsChart) {
        state.statsChart = echarts.init(chartEl);
    }
    
    chartEl.classList.remove('babel-active');
    state.statsChart.clear();
    
    if (state.statsTab === 'heatmap') {
        drawHeatmap(state.statsChart, state.statsData);
    } else if (state.statsTab === 'histogram') {
        drawHistogram(state.statsChart, state.statsData);
    } else {
        drawBabel(state.statsChart, state.roundsData);
    }
}

function downloadStats() {
    if (!state.statsChart) return;
    
    const today = new Date().toISOString().split('T')[0];
    const time = new Date().toTimeString().split(' ')[0].replace(/:/g, '-');
    const link = document.createElement('a');
    link.download = `dragon-english-${state.statsTab}-${today}-${time}.png`;
    const bgColor = state.darkTheme ? '#0e150e' : '#fff';
    link.href = state.statsChart.getDataURL({
        type: 'png',
        pixelRatio: 2,
        backgroundColor: bgColor
    });
    link.click();
}

function setupEventListeners() {
    document.addEventListener('click', (e) => {
        const target = e.target;
        const drawer = $('#diff-drawer');
        
        // Difficulty badge click: open drawer
        if (target.closest('.diff-badge')) {
            const firstTab = document.querySelector('.tab-item.study-tab');
            if (firstTab) {
                const r = firstTab.getBoundingClientRect();
                drawer.style.top = r.top + 'px';
                drawer.style.bottom = 'auto';
                drawer.style.left = r.left + 'px';
                drawer.style.height = 'auto';
                drawer.style.transform = 'none';
            } else {
                const badge = target.closest('.diff-badge');
                const rect = badge.getBoundingClientRect();
                drawer.style.top = (rect.bottom + 14) + 'px';
                drawer.style.bottom = 'auto';
                drawer.style.height = 'auto';
                drawer.style.left = (rect.left + rect.width / 2) + 'px';
                drawer.style.transform = 'translateX(-50%)';
            }
            $$('.diff-option').forEach(opt => {
                opt.classList.toggle('active', opt.dataset.level === state.difficulty);
            });
            drawer.style.display = 'flex';
            return;
        }
        
        // Difficulty option click: change difficulty, close drawer
        if (target.closest('.diff-option')) {
            const level = target.closest('.diff-option').dataset.level;
            setDifficulty(level);
            drawer.style.display = 'none';
            return;
        }
        
        // Click outside drawer/badge: close drawer
        if (drawer.style.display !== 'none' && !target.closest('#diff-drawer') && !target.closest('.diff-badge')) {
            drawer.style.display = 'none';
        }
        
        // Tab close button: finish that tab (same as finish-btn flow)
        if (target.closest('.tab-close-btn')) {
            const tabEl = target.closest('.tab-item');
            const tabId = tabEl.dataset.tab;
            const tab = state.tabs.find(t => t.id === tabId);
            if (tab) {
                setActiveTab(tabId);
                const words = state.words[tab.pageNum] || [];
                const marked = words.filter(w => w.is_unknown === 1).length;
                $('#finish-title').textContent = tab.title + ' - Review your progress';
                $('#finish-total').textContent = words.length;
                $('#finish-marked').textContent = marked;
                showModal('finish');
            }
            return;
        }
        
        if (target.closest('.tab-item')) {
            const tab = target.closest('.tab-item');
            const tabId = tab.dataset.tab;
            
            if (tabId === 'catalogue' && state.activeTab === 'catalogue') {
                tab.classList.add('shake');
                setTimeout(() => tab.classList.remove('shake'), 300);
                return;
            }
            
            setActiveTab(tabId);
            return;
        }
        

        
        if (target.closest('.page-btn')) {
            const btn = target.closest('.page-btn');
            openPage(parseInt(btn.dataset.page));
            return;
        }
        
        if (target.closest('[data-action="play"]')) {
            const btn = target.closest('[data-action="play"]');
            const wordId = parseInt(btn.dataset.wordId);
            voiceMgr.speak(btn.dataset.word);
            observabilityMgr.track('audio_play', wordId);
            return;
        }
        
        if (target.closest('[data-action="toggle-def"]')) {
            const btn = target.closest('[data-action="toggle-def"]');
            const wordId = parseInt(btn.dataset.wordId);
            const result = findWordById(wordId);
            if (result) {
                // 如果当前是收起状态，点击后显示，3 秒后自动收起
                if (!result.word.showDef) {
                    result.word.showDef = true;
                    renderStudyPage(result.pageNum);
                    audioFeedback.playClick();
                    observabilityMgr.track('definition_view', wordId);
                    
                    // 3 秒后自动收起
                    setTimeout(() => {
                        const currentResult = findWordById(wordId);
                        if (currentResult && currentResult.word.showDef) {
                            currentResult.word.showDef = false;
                            renderStudyPage(currentResult.pageNum);
                        }
                    }, 3000);
                } else {
                    // 如果当前是显示状态，点击后直接收起
                    result.word.showDef = false;
                    renderStudyPage(result.pageNum);
                    audioFeedback.playClick();
                    observabilityMgr.track('definition_view', wordId);
                }
            }
            return;
        }
        
        if (target.closest('[data-action="toggle-ex"]')) {
            const btn = target.closest('[data-action="toggle-ex"]');
            const wordId = parseInt(btn.dataset.wordId);
            const exIdx = parseInt(btn.dataset.exIdx);
            const result = findWordById(wordId);
            if (result && result.word.examples[exIdx]) {
                // 如果当前是收起状态，点击后显示，3 秒后自动收起
                if (!result.word.examples[exIdx].show) {
                    result.word.examples[exIdx].show = true;
                    renderStudyPage(result.pageNum);
                    audioFeedback.playClick();
                    observabilityMgr.track('example_view', wordId);
                    
                    // 3 秒后自动收起
                    setTimeout(() => {
                        const currentResult = findWordById(wordId);
                        if (currentResult && currentResult.word.examples[exIdx] && currentResult.word.examples[exIdx].show) {
                            currentResult.word.examples[exIdx].show = false;
                            renderStudyPage(currentResult.pageNum);
                        }
                    }, 3000);
                } else {
                    // 如果当前是显示状态，点击后直接收起
                    result.word.examples[exIdx].show = false;
                    renderStudyPage(result.pageNum);
                    observabilityMgr.track('example_view', wordId);
                }
            }
            return;
        }
        
        if (target.closest('[data-action="mark"]')) {
            const btn = target.closest('[data-action="mark"]');
            const wordId = parseInt(btn.dataset.wordId);
            toggleMark(wordId);
            return;
        }
        
        if (target.closest('[data-action="debug"]')) {
            const btn = target.closest('[data-action="debug"]');
            const wordId = parseInt(btn.dataset.wordId);
            toggleDebug(wordId);
            return;
        }
        
        if (target.closest('.voice-select-btn')) {
            state.voiceOpen = !state.voiceOpen;
            $('.voice-dropdown').style.display = state.voiceOpen ? 'block' : 'none';
            return;
        }
        
        if (target.closest('.voice-option')) {
            const opt = target.closest('.voice-option');
            const voice = state.voices.find(v => v.voiceURI === opt.dataset.voiceUri);
            if (voice) {
                state.selectedVoice = voice;
                voiceMgr.selectedVoice = voice;
                voiceMgr.speak('Hello');
                renderVoiceDropdown();
            }
            state.voiceOpen = false;
            $('.voice-dropdown').style.display = 'none';
            return;
        }
        
        if (target.closest('#font-settings-btn')) {
            const drawer = $('#font-drawer');
            const btn = target.closest('#font-settings-btn');
            const rect = btn.getBoundingClientRect();
            drawer.style.top = (rect.bottom + 8) + 'px';
            drawer.style.left = (rect.left + rect.width / 2) + 'px';
            drawer.style.transform = 'translateX(-50%)';
            drawer.style.display = drawer.style.display === 'none' ? 'block' : 'none';
            return;
        }
        
        if (target.closest('#scroll-top-btn')) {
            const activeStudyPage = $(`.study-page[style*="display: block"]`) || $(`.study-page:not([style*="display: none"])`);
            if (activeStudyPage) {
                const cards = activeStudyPage.querySelectorAll('.word-card');
                if (cards.length) cards[0].scrollIntoView({ behavior: 'smooth', block: 'start' });
            } else {
                $('.content-scroll').scrollTo({ top: 0, behavior: 'smooth' });
            }
            return;
        }
        
        if (target.closest('#scroll-bottom-btn')) {
            const activeStudyPage = $(`.study-page[style*="display: block"]`) || $(`.study-page:not([style*="display: none"])`);
            if (activeStudyPage) {
                const cards = activeStudyPage.querySelectorAll('.word-card');
                if (cards.length) cards[cards.length - 1].scrollIntoView({ behavior: 'smooth', block: 'end' });
            } else {
                const container = $('.content-scroll');
                container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
            }
            return;
        }
        
        if (target.closest('#modal-finish-cancel')) {
            hideModal('finish');
            return;
        }
        
        if (target.closest('#modal-finish-confirm')) {
            hideModal('finish');
            audioFeedback.playSuccess();
            closeTab(state.activeTab);
            loadInfo();
            return;
        }
        
        
        if (target.closest('#font-basic-minus')) {
            state.fontSettings.basic = Math.max(0.5, state.fontSettings.basic - 0.1);
            localStorage.setItem('dragon-font-settings', JSON.stringify(state.fontSettings));
            renderSettings();
            rerenderCurrentPage();
            return;
        }
        if (target.closest('#font-basic-plus')) {
            state.fontSettings.basic = Math.min(2, state.fontSettings.basic + 0.1);
            localStorage.setItem('dragon-font-settings', JSON.stringify(state.fontSettings));
            renderSettings();
            rerenderCurrentPage();
            return;
        }
        if (target.closest('#font-def-minus')) {
            state.fontSettings.def = Math.max(0.5, state.fontSettings.def - 0.1);
            localStorage.setItem('dragon-font-settings', JSON.stringify(state.fontSettings));
            renderSettings();
            rerenderCurrentPage();
            return;
        }
        if (target.closest('#font-def-plus')) {
            state.fontSettings.def = Math.min(2, state.fontSettings.def + 0.1);
            localStorage.setItem('dragon-font-settings', JSON.stringify(state.fontSettings));
            renderSettings();
            rerenderCurrentPage();
            return;
        }
        if (target.closest('#font-example-minus')) {
            state.fontSettings.example = Math.max(0.5, state.fontSettings.example - 0.1);
            localStorage.setItem('dragon-font-settings', JSON.stringify(state.fontSettings));
            renderSettings();
            rerenderCurrentPage();
            return;
        }
        if (target.closest('#font-example-plus')) {
            state.fontSettings.example = Math.min(2, state.fontSettings.example + 0.1);
            localStorage.setItem('dragon-font-settings', JSON.stringify(state.fontSettings));
            renderSettings();
            rerenderCurrentPage();
            return;
        }
        if (target.closest('#reset-fonts')) {
            state.fontSettings = { basic: 1, def: 1, example: 1 };
            localStorage.setItem('dragon-font-settings', JSON.stringify(state.fontSettings));
            renderSettings();
            rerenderCurrentPage();
            return;
        }
        
        if (target.closest('#stats-btn')) {
            Promise.all([fetchStats(), fetchRounds()]).then(() => {
                state.statsTab = 'heatmap';
                $$('.stats-tab').forEach(t => t.classList.toggle('active', t.dataset.tab === 'heatmap'));
                showModal('stats');
                renderStats();
            });
            return;
        }
        
        if (target.closest('#stats-modal-close') || (target.closest('#stats-modal') && !target.closest('.stats-modal-content'))) {
            hideModal('stats');
            return;
        }
        
        if (target.closest('.stats-tab')) {
            const tab = target.closest('.stats-tab');
            state.statsTab = tab.dataset.tab;
            $$('.stats-tab').forEach(t => t.classList.toggle('active', t.dataset.tab === state.statsTab));
            renderStats();
            return;
        }
        
        if (target.closest('#download-stats')) {
            downloadStats();
            return;
        }
        
        if (target.closest('#refresh-stats')) {
            refreshStats();
            return;
        }
        
        if (target.closest('#dark-theme-btn')) {
            state.darkTheme = !state.darkTheme;
            applyDarkTheme();
            return;
        }
        
        if (target.closest('#audio-toggle-btn')) {
            state.soundEnabled = !state.soundEnabled;
            applySoundState();
            return;
        }
        
        if (target.closest('#observability-btn')) {
            window.open('/observability', '_blank');
            return;
        }
        
        if (target.closest('#settings-btn')) {
            showModal('main-settings');
            return;
        }
        
        if (target.closest('#help-btn')) {
            showModal('help');
            return;
        }
        
        if (target.closest('#main-settings-modal') && !target.closest('.modal')) {
            hideModal('main-settings');
            return;
        }
        
        if (target.closest('#main-goagain-btn')) {
            hideModal('main-settings');
            showModal('goagain');
            $('#goagain-input').value = '';
            $('#modal-goagain-confirm').disabled = true;
            return;
        }
        
        if (target.closest('#about-btn')) {
            hideModal('main-settings');
            showModal('about');
            return;
        }
        
        if (target.closest('#about-modal') && !target.closest('.modal')) {
            hideModal('about');
            return;
        }
        
        if (target.closest('#help-modal-close')) {
            hideModal('help');
            return;
        }
        if (target.closest('#help-modal') && !target.closest('.help-modal')) {
            hideModal('help');
            return;
        }
        
        if (target.closest('#modal-goagain-cancel')) {
            hideModal('goagain');
            return;
        }
        
        if (target.closest('#modal-goagain-confirm')) {
            const btn = target.closest('#modal-goagain-confirm');
            if (btn.disabled) return;
            btn.disabled = true;
            btn.textContent = 'Processing...';
            
            fetch('/v1/reorder', { 
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({})
            })
                .then(r => r.json())
                .then(d => {
                    hideModal('goagain');
                    showToast('Words reordered successfully!');
                    state.words = {};
                    state.tabs = [];
                    state.activeTab = 'catalogue';
                    renderTabs();
                    renderStudyPages();
                    renderContent();
                    loadInfo();
                })
                .catch(e => {
                    console.error(e);
                    showToast('Failed to reorder words', true);
                })
                .finally(() => {
                    btn.disabled = false;
                    btn.textContent = 'Confirm';
                });
            return;
        }
        
        if (state.voiceOpen && !target.closest('.voice-dropdown') && !target.closest('.voice-select-btn')) {
            state.voiceOpen = false;
            $('.voice-dropdown').style.display = 'none';
        }
        
        // Click outside font drawer to close
        const fontDrawer = $('#font-drawer');
        if (fontDrawer.style.display !== 'none' && !target.closest('#font-drawer') && !target.closest('#font-settings-btn')) {
            fontDrawer.style.display = 'none';
        }
    });
    
    $('#goagain-input').addEventListener('input', (e) => {
        const confirmBtn = $('#modal-goagain-confirm');
        confirmBtn.disabled = e.target.value !== '广修万劫证吾道心';
    });
    
    const tooltipEl = $('#global-tooltip');
    document.addEventListener('mouseover', (e) => {
        const btn = e.target.closest('[data-tooltip]');
        if (!btn) return;
        
        tooltipEl.textContent = btn.dataset.tooltip;
        tooltipEl.classList.add('show');
        
        const rect = btn.getBoundingClientRect();
        const tooltipRect = tooltipEl.getBoundingClientRect();
        
        let left = rect.left + (rect.width / 2) - (tooltipRect.width / 2);
        let top = rect.bottom + 8;
        
        if (left < 10) left = 10;
        if (left + tooltipRect.width > window.innerWidth - 10) {
            left = window.innerWidth - tooltipRect.width - 10;
        }
        if (top + tooltipRect.height > window.innerHeight - 10) {
            top = rect.top - tooltipRect.height - 8;
        }
        
        tooltipEl.style.left = left + 'px';
        tooltipEl.style.top = top + 'px';
    });
    
    document.addEventListener('mouseout', (e) => {
        if (e.target.closest('[data-tooltip]')) {
            tooltipEl.classList.remove('show');
        }
    });
    
    document.addEventListener('keydown', (e) => {
        if (!cardModeActive) return;
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            if (cardModeFocusables.length === 0) return;
            const step = (e.key === 'ArrowRight' || e.key === 'ArrowDown') ? 1 : -1;
            cardModeFocusIndex = (cardModeFocusIndex + step + cardModeFocusables.length) % cardModeFocusables.length;
            updateCardFocus();
        } else if (e.key === 'Enter') {
            e.preventDefault();
            if (cardModeFocusables.length > 0 && cardModeFocusables[cardModeFocusIndex]) {
                const btn = cardModeFocusables[cardModeFocusIndex];
                gamepadMgr.pressEffect(btn);
                btn.click();
            }
        }
    });
}

function init() {
    const savedFonts = localStorage.getItem('dragon-font-settings');
    if (savedFonts) {
        try {
            state.fontSettings = JSON.parse(savedFonts);
        } catch (e) {}
    }
    
    applyDarkTheme();
    applySoundState();
    voiceMgr.init();
    gamepadMgr.init();
    $('.content-scroll').setAttribute('data-difficulty', state.difficulty);
    
    renderTabs();
    loadInfo().then(() => {
        restoreOpenTabs();
        renderTabs();
        renderStudyPages();
    });
    renderSettings();
    setupEventListeners();
}

document.addEventListener('DOMContentLoaded', init);