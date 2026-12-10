/* ==========================================================================
   DailyZone — High-Performance Core Application Logic
   Keyed DOM reconciliation, delegated events, debounced split storage,
   adaptive tier wiring, and lazy Insights loading
   ========================================================================== */
(function () {
  'use strict';

  const LEGACY_KEY = 'dailyzone_data_v1';
  const TASKS_KEY = 'dailyzone_tasks_v1';
  const HABITS_KEY = 'dailyzone_habits_v1';
  const META_KEY = 'dailyzone_meta_v1';
  const THEME_MODE_KEY = 'dailyzone_theme_mode';
  const SOUNDS_KEY = 'dailyzone_sounds';
  const RING_CIRCUMFERENCE = 2 * Math.PI * 46;

  const CATEGORIES = ['Study', 'Home', 'Personal', 'Other'];
  const PRIORITIES = ['high', 'medium', 'low'];
  const REPEATS = ['none', 'daily', 'weekly'];

  const QUOTES = [
    'Quiet consistency compounds faster than intensity.',
    'Finish one meaningful thing before noon.',
    'Small daily rituals protect your future focus.',
    'Clarity comes from doing, not overplanning.',
    'Depth over rush — one calm block at a time.'
  ];

  const CATEGORY_ICONS = {
    Study: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"></path></svg>',
    Home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="m3 10 9-7 9 7v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"></path><path d="M9 22V12h6v10"></path></svg>',
    Personal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"></circle><path d="M5 20a7 7 0 0 1 14 0"></path></svg>',
    Other: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l2.2 4.5L19 8.2l-3.5 3.4.8 4.9L12 14.2l-4.3 2.3.8-4.9L5 8.2l4.8-.7L12 3Z"></path></svg>'
  };

  const osDarkQuery = window.matchMedia('(prefers-color-scheme: dark)');
  const scheduleIdle = window.requestIdleCallback || ((cb) => setTimeout(cb, 32));

  function getLocalDateStr(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function parseLocalDate(dateStr) {
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  function addDays(dateStr, days) {
    const d = parseLocalDate(dateStr);
    d.setDate(d.getDate() + days);
    return getLocalDateStr(d);
  }

  function formatHeroDate(date = new Date()) {
    return date.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }).toUpperCase();
  }

  function formatShortDueDate(dateStr, todayStr) {
    if (!dateStr) return 'No date';
    if (dateStr === todayStr) return 'Today';
    if (dateStr === addDays(todayStr, 1)) return 'Tomorrow';
    if (dateStr === addDays(todayStr, -1)) return 'Yesterday';
    return parseLocalDate(dateStr).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }

  function getGreeting(date = new Date()) {
    const h = date.getHours();
    if (h < 12) return 'Good morning';
    if (h < 17) return 'Good afternoon';
    return 'Good evening';
  }

  function uid() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    return 'dz_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  // ------------------------------------------------------------------------
  // Split Debounced Storage (Tasks, Habits, Meta) + Migration
  // ------------------------------------------------------------------------

  function createDefaultData() {
    const today = getLocalDateStr();
    return {
      version: 1,
      lastHabitDate: today,
      pomoDate: today,
      pomoSessionsToday: 0,
      tasks: [
        {
          id: uid(),
          title: 'Plan top priorities for today',
          note: 'Swipe right to complete or tap + to add more.',
          dueDate: today,
          priority: 'high',
          category: 'Personal',
          repeat: 'none',
          completed: false,
          completedDate: null,
          spawnedChildId: null,
          pomodoroCount: 0,
          createdAt: Date.now()
        }
      ],
      habits: [
        { id: uid(), title: 'Drink water', cue: 'Start the morning hydrated', completedToday: false, streak: 2, bestStreak: 2, lastCompletedDate: null, prevStreak: 2, prevLastCompletedDate: null },
        { id: uid(), title: 'Take medicine', cue: 'After breakfast', completedToday: false, streak: 1, bestStreak: 1, lastCompletedDate: null, prevStreak: 1, prevLastCompletedDate: null },
        { id: uid(), title: 'Pack charger', cue: 'Check desk & bag', completedToday: false, streak: 0, bestStreak: 0, lastCompletedDate: null, prevStreak: 0, prevLastCompletedDate: null },
        { id: uid(), title: 'Lock door', cue: 'Before heading out or bed', completedToday: false, streak: 3, bestStreak: 3, lastCompletedDate: null, prevStreak: 3, prevLastCompletedDate: null },
        { id: uid(), title: 'Grab keys', cue: 'Wallet, phone & keys', completedToday: false, streak: 0, bestStreak: 0, lastCompletedDate: null, prevStreak: 0, prevLastCompletedDate: null }
      ]
    };
  }

  function sanitizeTask(raw) {
    return {
      id: typeof raw.id === 'string' && raw.id ? raw.id : uid(),
      title: String(raw.title || '').trim().slice(0, 120) || 'Untitled task',
      note: String(raw.note || '').trim().slice(0, 300),
      dueDate: /^\d{4}-\d{2}-\d{2}$/.test(raw.dueDate || '') ? raw.dueDate : '',
      priority: PRIORITIES.includes(raw.priority) ? raw.priority : 'medium',
      category: CATEGORIES.includes(raw.category) ? raw.category : 'Personal',
      repeat: REPEATS.includes(raw.repeat) ? raw.repeat : 'none',
      completed: Boolean(raw.completed),
      completedDate: /^\d{4}-\d{2}-\d{2}$/.test(raw.completedDate || '') ? raw.completedDate : null,
      spawnedChildId: typeof raw.spawnedChildId === 'string' ? raw.spawnedChildId : null,
      pomodoroCount: Math.max(0, Number(raw.pomodoroCount) || 0),
      createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : Date.now()
    };
  }

  function sanitizeHabit(raw) {
    const streak = Math.max(0, Number.isFinite(Number(raw.streak)) ? Math.floor(Number(raw.streak)) : 0);
    const bestStreak = Math.max(streak, Number.isFinite(Number(raw.bestStreak)) ? Math.floor(Number(raw.bestStreak)) : streak);
    return {
      id: typeof raw.id === 'string' && raw.id ? raw.id : uid(),
      title: String(raw.title || '').trim().slice(0, 80) || 'Daily habit',
      cue: String(raw.cue || '').trim().slice(0, 80),
      completedToday: Boolean(raw.completedToday),
      streak,
      bestStreak,
      lastCompletedDate: /^\d{4}-\d{2}-\d{2}$/.test(raw.lastCompletedDate || '') ? raw.lastCompletedDate : null,
      prevStreak: Math.max(0, Number.isFinite(Number(raw.prevStreak)) ? Math.floor(Number(raw.prevStreak)) : streak),
      prevLastCompletedDate: /^\d{4}-\d{2}-\d{2}$/.test(raw.prevLastCompletedDate || '') ? raw.prevLastCompletedDate : null
    };
  }

  function loadState() {
    try {
      const rawTasks = localStorage.getItem(TASKS_KEY);
      const rawHabits = localStorage.getItem(HABITS_KEY);
      const rawMeta = localStorage.getItem(META_KEY);

      if (rawTasks !== null || rawHabits !== null) {
        const meta = rawMeta ? JSON.parse(rawMeta) : {};
        return {
          version: 1,
          lastHabitDate: typeof meta.lastHabitDate === 'string' ? meta.lastHabitDate : getLocalDateStr(),
          pomoDate: typeof meta.pomoDate === 'string' ? meta.pomoDate : getLocalDateStr(),
          pomoSessionsToday: Math.max(0, Number(meta.pomoSessionsToday) || 0),
          tasks: rawTasks ? JSON.parse(rawTasks).map(sanitizeTask) : [],
          habits: rawHabits ? JSON.parse(rawHabits).map(sanitizeHabit) : []
        };
      }

      const legacy = localStorage.getItem(LEGACY_KEY);
      if (legacy) {
        const parsed = JSON.parse(legacy);
        const migrated = {
          version: 1,
          lastHabitDate: typeof parsed.lastHabitDate === 'string' ? parsed.lastHabitDate : getLocalDateStr(),
          pomoDate: typeof parsed.pomoDate === 'string' ? parsed.pomoDate : getLocalDateStr(),
          pomoSessionsToday: Math.max(0, Number(parsed.pomoSessionsToday) || 0),
          tasks: Array.isArray(parsed.tasks) ? parsed.tasks.map(sanitizeTask) : [],
          habits: Array.isArray(parsed.habits) ? parsed.habits.map(sanitizeHabit) : []
        };
        localStorage.setItem(TASKS_KEY, JSON.stringify(migrated.tasks));
        localStorage.setItem(HABITS_KEY, JSON.stringify(migrated.habits));
        localStorage.setItem(META_KEY, JSON.stringify({
          lastHabitDate: migrated.lastHabitDate,
          pomoDate: migrated.pomoDate,
          pomoSessionsToday: migrated.pomoSessionsToday
        }));
        return migrated;
      }

      const fresh = createDefaultData();
      localStorage.setItem(TASKS_KEY, JSON.stringify(fresh.tasks));
      localStorage.setItem(HABITS_KEY, JSON.stringify(fresh.habits));
      localStorage.setItem(META_KEY, JSON.stringify({
        lastHabitDate: fresh.lastHabitDate,
        pomoDate: fresh.pomoDate,
        pomoSessionsToday: fresh.pomoSessionsToday
      }));
      return fresh;
    } catch (e) {
      return createDefaultData();
    }
  }

  let state = loadState();
  let activeTab = 'today';
  let selectedWeekDate = getLocalDateStr();
  let filters = { search: '', category: 'All', priority: 'all', sort: 'due-asc', showCompleted: true };
  let themeMode = localStorage.getItem(THEME_MODE_KEY) || 'light';
  let soundsEnabled = localStorage.getItem(SOUNDS_KEY) !== 'false';

  const dirty = { tasks: false, habits: false, meta: false };
  let saveDebounceId = null;

  function flushSave() {
    if (saveDebounceId) {
      clearTimeout(saveDebounceId);
      saveDebounceId = null;
    }
    try {
      if (dirty.tasks) {
        localStorage.setItem(TASKS_KEY, JSON.stringify(state.tasks));
        dirty.tasks = false;
      }
      if (dirty.habits) {
        localStorage.setItem(HABITS_KEY, JSON.stringify(state.habits));
        dirty.habits = false;
      }
      if (dirty.meta) {
        localStorage.setItem(META_KEY, JSON.stringify({
          lastHabitDate: state.lastHabitDate,
          pomoDate: state.pomoDate,
          pomoSessionsToday: state.pomoSessionsToday
        }));
        dirty.meta = false;
      }
      // Keep legacy snapshot fresh for pomodoro.html initial read
      localStorage.setItem(LEGACY_KEY, JSON.stringify(state));
    } catch (e) {}
  }

  function scheduleSave(part) {
    if (part === 'all') {
      dirty.tasks = true;
      dirty.habits = true;
      dirty.meta = true;
    } else if (part && part in dirty) {
      dirty[part] = true;
    }
    if (saveDebounceId) clearTimeout(saveDebounceId);
    saveDebounceId = setTimeout(flushSave, 300);
  }

  window.addEventListener('pagehide', flushSave);

  function reconcileDailyReset() {
    const today = getLocalDateStr();
    const yesterday = addDays(today, -1);
    let changed = false;

    if (state.lastHabitDate !== today) {
      state.habits.forEach((habit) => {
        habit.completedToday = false;
        if (habit.lastCompletedDate !== today && habit.lastCompletedDate !== yesterday) {
          habit.streak = 0;
        }
        habit.prevStreak = habit.streak;
        habit.prevLastCompletedDate = habit.lastCompletedDate;
      });
      state.lastHabitDate = today;
      selectedWeekDate = today;
      dirty.habits = true;
      dirty.meta = true;
      changed = true;
    }

    if (state.pomoDate !== today) {
      state.pomoDate = today;
      state.pomoSessionsToday = 0;
      dirty.meta = true;
      changed = true;
    }

    if (changed) scheduleSave();
    return changed;
  }

  // ------------------------------------------------------------------------
  // DOM Cache
  // ------------------------------------------------------------------------

  const dom = {
    appShell: document.getElementById('appShell'),
    appHeader: document.getElementById('appHeader'),
    appMain: document.getElementById('appMain'),
    heroShowcase: document.getElementById('heroShowcase'),
    bgParticlesCanvas: document.getElementById('bgParticlesCanvas'),
    hero3dCanvas: document.getElementById('hero3dCanvas'),
    hero3dFallback: document.getElementById('hero3dFallback'),
    habitFlameEmblem: document.getElementById('habitFlameEmblem'),

    liveFocusPill: document.getElementById('liveFocusPill'),
    liveFocusTimeText: document.getElementById('liveFocusTimeText'),
    openPomodoroBtn: document.getElementById('openPomodoroBtn'),
    heroFocusBtn: document.getElementById('heroFocusBtn'),
    openSettingsBtn: document.getElementById('openSettingsBtn'),
    themeQuickToggleBtn: document.getElementById('themeQuickToggleBtn'),

    bottomNav: document.getElementById('bottomNav'),
    navLiquidBlob: document.getElementById('navLiquidBlob'),
    navTabs: document.querySelectorAll('.nav-tab[data-tab]'),
    tabMenuBtn: document.getElementById('tabMenuBtn'),
    tabMenuPopover: document.getElementById('tabMenuPopover'),
    menuFocusBtn: document.getElementById('menuFocusBtn'),
    menuSettingsBtn: document.getElementById('menuSettingsBtn'),
    menuBackupBtn: document.getElementById('menuBackupBtn'),

    tabViews: {
      today: document.getElementById('view-today'),
      habits: document.getElementById('view-habits'),
      tasks: document.getElementById('view-tasks'),
      insights: document.getElementById('view-insights')
    },

    todayDate: document.getElementById('todayDate'),
    todayGreeting: document.getElementById('todayGreeting'),
    todaySummaryText: document.getElementById('todaySummaryText'),
    progressRingWrap: document.getElementById('progressRingWrap'),
    progressRingBezel: document.getElementById('progressRingBezel'),
    todayProgressArc: document.getElementById('todayProgressArc'),
    ringPctText: document.getElementById('ringPctText'),
    ringCountText: document.getElementById('ringCountText'),
    weekStrip: document.getElementById('weekStrip'),
    statTasksLeft: document.getElementById('statTasksLeft'),
    statHabitsDone: document.getElementById('statHabitsDone'),
    statTopStreak: document.getElementById('statTopStreak'),
    dailyQuoteText: document.getElementById('dailyQuoteText'),

    overdueSection: document.getElementById('overdueSection'),
    overdueCountPill: document.getElementById('overdueCountPill'),
    overdueTaskList: document.getElementById('overdueTaskList'),
    todayListHeading: document.getElementById('todayListHeading'),
    todayTasksSection: document.getElementById('todayTasksSection'),
    todayCountPill: document.getElementById('todayCountPill'),
    todayTaskList: document.getElementById('todayTaskList'),
    completedTodaySection: document.getElementById('completedTodaySection'),
    completedTodayCountPill: document.getElementById('completedTodayCountPill'),
    completedTodayList: document.getElementById('completedTodayList'),
    todayEmptyState: document.getElementById('todayEmptyState'),

    habitsSubtitle: document.getElementById('habitsSubtitle'),
    addHabitBtn: document.getElementById('addHabitBtn'),
    habitsList: document.getElementById('habitsList'),
    habitsEmptyState: document.getElementById('habitsEmptyState'),

    allTasksSubtitle: document.getElementById('allTasksSubtitle'),
    showCompletedToggle: document.getElementById('showCompletedToggle'),
    taskSearchInput: document.getElementById('taskSearchInput'),
    categoryFilterRow: document.getElementById('categoryFilterRow'),
    priorityFilterSelect: document.getElementById('priorityFilterSelect'),
    taskSortSelect: document.getElementById('taskSortSelect'),
    allTasksList: document.getElementById('allTasksList'),
    allTasksEmptyState: document.getElementById('allTasksEmptyState'),

    insightBestStreak: document.getElementById('insightBestStreak'),
    insightCompletionPct: document.getElementById('insightCompletionPct'),
    insightTotalDone: document.getElementById('insightTotalDone'),
    insightFocusCount: document.getElementById('insightFocusCount'),
    insightsWeekBars: document.getElementById('insightsWeekBars'),
    insightsCategoryBars: document.getElementById('insightsCategoryBars'),

    fabAddTask: document.getElementById('fabAddTask'),
    undoToast: document.getElementById('undoToast'),
    undoToastText: document.getElementById('undoToastText'),
    undoToastBtn: document.getElementById('undoToastBtn'),

    taskModal: document.getElementById('taskModal'),
    taskModalTitle: document.getElementById('taskModalTitle'),
    taskForm: document.getElementById('taskForm'),
    taskEditId: document.getElementById('taskEditId'),
    taskPreviewHost: document.getElementById('taskPreviewHost'),
    taskTitleInput: document.getElementById('taskTitleInput'),
    taskNoteInput: document.getElementById('taskNoteInput'),
    taskDueDateInput: document.getElementById('taskDueDateInput'),
    taskRepeatInput: document.getElementById('taskRepeatInput'),
    taskCategoryChips: document.getElementById('taskCategoryChips'),
    taskCategoryInput: document.getElementById('taskCategoryInput'),
    taskPriorityChips: document.getElementById('taskPriorityChips'),
    taskPriorityInput: document.getElementById('taskPriorityInput'),
    deleteTaskInModalBtn: document.getElementById('deleteTaskInModalBtn'),

    habitModal: document.getElementById('habitModal'),
    habitModalTitle: document.getElementById('habitModalTitle'),
    habitForm: document.getElementById('habitForm'),
    habitEditId: document.getElementById('habitEditId'),
    habitTitleInput: document.getElementById('habitTitleInput'),
    habitCueInput: document.getElementById('habitCueInput'),

    settingsModal: document.getElementById('settingsModal'),
    themeSelectorGroup: document.getElementById('themeSelectorGroup'),
    perfSelectorGroup: document.getElementById('perfSelectorGroup'),
    perfActiveLabel: document.getElementById('perfActiveLabel'),
    soundEffectsToggle: document.getElementById('soundEffectsToggle'),
    backupSummaryText: document.getElementById('backupSummaryText'),
    exportJsonBtn: document.getElementById('exportJsonBtn'),
    importJsonInput: document.getElementById('importJsonInput'),
    backupFeedback: document.getElementById('backupFeedback'),

    pomoFallbackOverlay: document.getElementById('pomoFallbackOverlay'),
    pomoFallbackFrame: document.getElementById('pomoFallbackFrame')
  };

  let undoState = null;
  let undoTimerId = null;
  let lastFocusedTrigger = null;
  let lastProgressRatio = null;
  let quoteIndex = 0;
  let pomoPopupWindow = null;
  let allTasksRenderLimit = 60;
  let insightsLoadPromise = null;

  // ------------------------------------------------------------------------
  // Theme & Adaptive Quality Wiring
  // ------------------------------------------------------------------------

  function applyTheme(mode) {
    themeMode = ['light', 'dark', 'auto'].includes(mode) ? mode : 'light';
    try { localStorage.setItem(THEME_MODE_KEY, themeMode); } catch (e) {}
    const resolved = themeMode === 'auto' ? (osDarkQuery.matches ? 'dark' : 'light') : themeMode;
    document.documentElement.setAttribute('data-theme', resolved);
    const meta = document.getElementById('metaThemeColor');
    if (meta) meta.setAttribute('content', resolved === 'dark' ? '#14070B' : '#F3E9DC');

    dom.themeSelectorGroup.querySelectorAll('[data-theme-choice]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.themeChoice === themeMode);
    });
  }

  function syncPerfTierUI(tier, mode) {
    dom.perfSelectorGroup.querySelectorAll('[data-perf-mode]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.perfMode === mode);
    });
    const labels = { high: 'High', medium: 'Medium', low: 'Low' };
    dom.perfActiveLabel.textContent = `Active tier: ${labels[tier] || tier}${mode === 'auto' ? ' (Auto)' : ''}`;

    if (window.DailyMotion) window.DailyMotion.setTier(tier);
    if (window.DailyBackground) window.DailyBackground.setTier(tier);
    if (window.DailyThree) window.DailyThree.setTier(tier);
  }

  osDarkQuery.addEventListener('change', () => {
    if (themeMode === 'auto') applyTheme('auto');
  });

  dom.themeQuickToggleBtn.addEventListener('click', () => {
    const resolved = document.documentElement.getAttribute('data-theme');
    applyTheme(resolved === 'dark' ? 'light' : 'dark');
  });

  dom.themeSelectorGroup.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-theme-choice]');
    if (btn) applyTheme(btn.dataset.themeChoice);
  });

  dom.perfSelectorGroup.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-perf-mode]');
    if (btn && window.DailyPerf) {
      window.DailyPerf.setMode(btn.dataset.perfMode);
      syncPerfTierUI(window.DailyPerf.getTier(), window.DailyPerf.getMode());
    }
  });

  dom.soundEffectsToggle.checked = soundsEnabled;
  dom.soundEffectsToggle.addEventListener('change', (e) => {
    soundsEnabled = Boolean(e.target.checked);
    try { localStorage.setItem(SOUNDS_KEY, String(soundsEnabled)); } catch (err) {}
    broadcast({ type: 'SETTINGS_SYNC', soundsEnabled });
  });

  // ------------------------------------------------------------------------
  // Undo Toast
  // ------------------------------------------------------------------------

  function showUndoToast(message, restoreFn) {
    if (undoTimerId) clearTimeout(undoTimerId);
    undoState = restoreFn;
    dom.undoToastText.textContent = message;
    dom.undoToast.hidden = false;
    undoTimerId = setTimeout(() => {
      dom.undoToast.hidden = true;
      undoState = null;
    }, 5000);
  }

  dom.undoToastBtn.addEventListener('click', () => {
    if (typeof undoState === 'function') undoState();
    if (undoTimerId) clearTimeout(undoTimerId);
    undoState = null;
    dom.undoToast.hidden = true;
  });

  // ------------------------------------------------------------------------
  // Keyed Task Card Builder & Reconciler
  // ------------------------------------------------------------------------

  function taskSignature(task, todayStr) {
    const overdue = !task.completed && Boolean(task.dueDate) && task.dueDate < todayStr;
    return `${task.title}|${task.note}|${task.dueDate}|${task.priority}|${task.category}|${task.repeat}|${task.completed}|${task.pomodoroCount || 0}|${overdue}`;
  }

  function createTaskCardNode(task, todayStr, isPreview = false) {
    const isOverdue = !task.completed && Boolean(task.dueDate) && task.dueDate < todayStr;
    const wrap = document.createElement('div');
    wrap.className = 'task-swipe-wrap' + (isPreview ? ' in-viewport' : '');
    wrap.dataset.taskId = task.id;
    wrap.dataset.sig = taskSignature(task, todayStr);

    const backdrop = document.createElement('div');
    backdrop.className = 'swipe-backdrop';
    backdrop.setAttribute('aria-hidden', 'true');
    backdrop.innerHTML = `<span>${task.completed ? 'Reopen' : 'Complete'}</span><span>Delete</span>`;

    const card = document.createElement('article');
    card.className = `task-card prio-${task.priority}` + (isOverdue ? ' is-overdue' : '') + (task.completed ? ' is-completed' : '');

    const checkBtn = document.createElement('button');
    checkBtn.type = 'button';
    checkBtn.className = 'check-btn' + (task.completed ? ' is-checked' : '');
    checkBtn.dataset.action = 'toggle-task';
    checkBtn.setAttribute('aria-label', `${task.completed ? 'Mark incomplete' : 'Mark complete'}: ${task.title}`);
    checkBtn.setAttribute('aria-pressed', String(task.completed));
    checkBtn.innerHTML = '<svg class="check-svg" viewBox="0 0 18 18"><path class="check-path" d="M3.5 9.5L7.2 13L14.5 5.2"></path></svg>';

    const avatar = document.createElement('div');
    avatar.className = 'task-avatar-bubble';
    avatar.setAttribute('aria-hidden', 'true');
    avatar.innerHTML = CATEGORY_ICONS[task.category] || CATEGORY_ICONS.Other;

    const body = document.createElement('div');
    body.className = 'task-body';

    const titleEl = document.createElement('p');
    titleEl.className = 'task-title';
    titleEl.textContent = task.title || 'Untitled task';
    body.appendChild(titleEl);

    if (task.note) {
      const noteEl = document.createElement('p');
      noteEl.className = 'task-note';
      noteEl.textContent = task.note;
      body.appendChild(noteEl);
    }

    const meta = document.createElement('div');
    meta.className = 'task-meta';
    const catPill = document.createElement('span');
    catPill.className = 'meta-badge';
    catPill.textContent = task.category;
    meta.appendChild(catPill);

    if (task.dueDate) {
      const duePill = document.createElement('span');
      duePill.className = 'meta-badge' + (isOverdue ? ' meta-badge-overdue' : '');
      duePill.textContent = formatShortDueDate(task.dueDate, todayStr);
      meta.appendChild(duePill);
    }

    if (task.repeat && task.repeat !== 'none') {
      const repPill = document.createElement('span');
      repPill.className = 'meta-badge meta-badge-repeat';
      repPill.textContent = task.repeat === 'daily' ? 'Daily' : 'Weekly';
      meta.appendChild(repPill);
    }

    if (task.pomodoroCount > 0) {
      const pomoPill = document.createElement('span');
      pomoPill.className = 'meta-badge meta-badge-pomo';
      pomoPill.textContent = `${task.pomodoroCount} focus`;
      meta.appendChild(pomoPill);
    }

    body.appendChild(meta);
    card.append(checkBtn, avatar, body);

    if (!isPreview) {
      const actions = document.createElement('div');
      actions.className = 'task-actions';
      actions.innerHTML = `
        <button type="button" class="mini-icon-btn" data-action="edit-task" aria-label="Edit task"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><path d="M12 20h9"></path><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"></path></svg></button>
        <button type="button" class="mini-icon-btn" data-action="delete-task" aria-label="Delete task"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><path d="M3 6h18"></path><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"></path><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg></button>
      `;
      card.appendChild(actions);
      if (window.DailyMotion) window.DailyMotion.observeCardEntrance(wrap);
    }

    wrap.append(backdrop, card);
    return wrap;
  }

  function reconcileTaskList(container, tasks, todayStr) {
    const existingById = new Map();
    Array.from(container.children).forEach((el) => {
      if (el.dataset && el.dataset.taskId) existingById.set(el.dataset.taskId, el);
      else el.remove();
    });

    const desiredIds = new Set(tasks.map((t) => t.id));
    existingById.forEach((el, id) => {
      if (!desiredIds.has(id)) el.remove();
    });

    tasks.forEach((task, index) => {
      const sig = taskSignature(task, todayStr);
      let node = existingById.get(task.id);
      if (!node || node.dataset.sig !== sig) {
        const fresh = createTaskCardNode(task, todayStr);
        if (node) fresh.classList.add('in-viewport');
        if (node && node.parentNode === container) {
          container.replaceChild(fresh, node);
        }
        node = fresh;
      }
      const currentAtIndex = container.children[index];
      if (currentAtIndex !== node) {
        container.insertBefore(node, currentAtIndex || null);
      }
    });
  }

  // ------------------------------------------------------------------------
  // Task & Habit Mutations
  // ------------------------------------------------------------------------

  function toggleTaskComplete(taskId, cardEl, checkBtnEl) {
    const idx = state.tasks.findIndex((t) => t.id === taskId);
    if (idx === -1) return;

    const snapshot = JSON.parse(JSON.stringify(state.tasks));
    const task = state.tasks[idx];
    const today = getLocalDateStr();
    const completing = !task.completed;

    const commit = () => {
      if (completing) {
        task.completed = true;
        task.completedDate = today;

        if (task.repeat === 'daily' || task.repeat === 'weekly') {
          const baseDate = task.dueDate && task.dueDate >= today ? task.dueDate : today;
          const nextDue = addDays(baseDate, task.repeat === 'daily' ? 1 : 7);
          const nextTask = {
            id: uid(), title: task.title, note: task.note, dueDate: nextDue,
            priority: task.priority, category: task.category, repeat: task.repeat,
            completed: false, completedDate: null, spawnedChildId: null, pomodoroCount: 0, createdAt: Date.now()
          };
          task.spawnedChildId = nextTask.id;
          state.tasks.push(nextTask);
        }
      } else {
        task.completed = false;
        task.completedDate = null;
        if (task.spawnedChildId) {
          state.tasks = state.tasks.filter((t) => t.id !== task.spawnedChildId || t.completed);
          task.spawnedChildId = null;
        }
      }

      scheduleSave('tasks');
      renderAll();
      syncTasksWithPomodoro();

      showUndoToast(completing ? 'Task completed' : 'Task reopened', () => {
        state.tasks = snapshot;
        scheduleSave('tasks');
        renderAll();
        syncTasksWithPomodoro();
      });
    };

    if (completing) {
      if (checkBtnEl) {
        checkBtnEl.classList.add('is-checked');
        if (window.DailyMotion) window.DailyMotion.burstCheckboxSparkles(checkBtnEl);
      }
      const tier = window.DailyPerf ? window.DailyPerf.getTier() : 'high';
      if (cardEl && tier !== 'low') {
        cardEl.classList.add('is-collapsing-3d');
        setTimeout(commit, 260);
        return;
      }
    }
    commit();
  }

  function deleteTask(taskId) {
    if (!state.tasks.some((t) => t.id === taskId)) return;
    const snapshot = JSON.parse(JSON.stringify(state.tasks));
    state.tasks = state.tasks.filter((t) => t.id !== taskId);
    scheduleSave('tasks');
    renderAll();
    syncTasksWithPomodoro();

    showUndoToast('Task deleted', () => {
      state.tasks = snapshot;
      scheduleSave('tasks');
      renderAll();
      syncTasksWithPomodoro();
    });
  }

  function toggleHabit(habitId, checkBtnEl, flipCardEl) {
    const habit = state.habits.find((h) => h.id === habitId);
    if (!habit) return;
    const today = getLocalDateStr();
    const yesterday = addDays(today, -1);

    if (!habit.completedToday) {
      habit.prevStreak = habit.streak;
      habit.prevLastCompletedDate = habit.lastCompletedDate;
      habit.completedToday = true;
      if (habit.lastCompletedDate !== today) {
        habit.streak = habit.lastCompletedDate === yesterday ? habit.streak + 1 : 1;
        habit.bestStreak = Math.max(habit.bestStreak || 0, habit.streak);
        habit.lastCompletedDate = today;
      }
      if (checkBtnEl) {
        checkBtnEl.classList.add('is-checked');
        if (window.DailyMotion) window.DailyMotion.burstCheckboxSparkles(checkBtnEl);
      }
      const tier = window.DailyPerf ? window.DailyPerf.getTier() : 'high';
      if (flipCardEl && tier !== 'low') {
        flipCardEl.classList.add('is-flipped');
        setTimeout(() => {
          scheduleSave('habits');
          renderAll();
        }, 480);
        return;
      }
    } else {
      habit.completedToday = false;
      habit.streak = typeof habit.prevStreak === 'number' ? habit.prevStreak : Math.max(0, habit.streak - 1);
      habit.lastCompletedDate = habit.prevLastCompletedDate || null;
    }

    scheduleSave('habits');
    renderAll();
  }

  function moveHabit(index, delta) {
    const target = index + delta;
    if (target < 0 || target >= state.habits.length) return;
    const [item] = state.habits.splice(index, 1);
    state.habits.splice(target, 0, item);
    scheduleSave('habits');
    renderHabits();
  }

  function deleteHabit(habitId) {
    const snapshot = JSON.parse(JSON.stringify(state.habits));
    state.habits = state.habits.filter((h) => h.id !== habitId);
    scheduleSave('habits');
    renderAll();
    showUndoToast('Habit removed', () => {
      state.habits = snapshot;
      scheduleSave('habits');
      renderAll();
    });
  }

  // ------------------------------------------------------------------------
  // Delegated Events on #appMain (Click + Swipe, zero per-card listeners)
  // ------------------------------------------------------------------------

  dom.appMain.addEventListener('click', (e) => {
    const actionBtn = e.target.closest('[data-action]');
    const taskWrap = e.target.closest('.task-swipe-wrap');
    const habitWrap = e.target.closest('.habit-flip-wrap');

    if (actionBtn && taskWrap) {
      const taskId = taskWrap.dataset.taskId;
      const action = actionBtn.dataset.action;
      if (action === 'toggle-task') {
        toggleTaskComplete(taskId, taskWrap.querySelector('.task-card'), actionBtn);
      } else if (action === 'edit-task') {
        const task = state.tasks.find((t) => t.id === taskId);
        if (task) openTaskModal(task, actionBtn);
      } else if (action === 'delete-task') {
        deleteTask(taskId);
      }
      return;
    }

    if (habitWrap) {
      const habitId = habitWrap.dataset.habitId;
      const idx = Number(habitWrap.dataset.habitIndex);
      const card3d = habitWrap.querySelector('.habit-card-3d');
      if (actionBtn) {
        const act = actionBtn.dataset.action;
        if (act === 'toggle-habit') toggleHabit(habitId, actionBtn, card3d);
        else if (act === 'habit-up') moveHabit(idx, -1);
        else if (act === 'habit-down') moveHabit(idx, 1);
        else if (act === 'habit-edit') {
          const h = state.habits.find((item) => item.id === habitId);
          if (h) openHabitModal(h, actionBtn);
        } else if (act === 'habit-delete') {
          deleteHabit(habitId);
        } else if (act === 'habit-unflip') {
          card3d.classList.remove('is-flipped');
        }
      } else if (e.target.closest('.habit-main')) {
        card3d.classList.toggle('is-flipped');
      }
      return;
    }

    if (e.target.closest('#loadMoreTasksBtn')) {
      allTasksRenderLimit += 60;
      renderAllTasks();
    }
  });

  // Delegated Swipe Gesture on task cards
  (function setupDelegatedSwipe() {
    let activeCard = null;
    let activeBackdrop = null;
    let activeTaskId = null;
    let startX = 0;
    let startY = 0;
    let lockedAxis = null;
    let deltaX = 0;

    dom.appMain.addEventListener('pointerdown', (e) => {
      if (e.button && e.button !== 0) return;
      if (e.target.closest('button')) return;
      const card = e.target.closest('.task-card');
      const wrap = card ? card.closest('.task-swipe-wrap') : null;
      if (!card || !wrap || wrap.dataset.taskId === 'preview') return;

      activeCard = card;
      activeBackdrop = wrap.querySelector('.swipe-backdrop');
      activeTaskId = wrap.dataset.taskId;
      startX = e.clientX;
      startY = e.clientY;
      lockedAxis = null;
      deltaX = 0;
    }, { passive: true });

    dom.appMain.addEventListener('pointermove', (e) => {
      if (!activeCard) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;

      if (!lockedAxis) {
        if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.2) {
          lockedAxis = 'x';
          activeCard.classList.add('is-dragging');
        } else if (Math.abs(dy) > 10) {
          activeCard = null;
          return;
        } else {
          return;
        }
      }

      deltaX = Math.max(-130, Math.min(130, dx));
      activeCard.style.setProperty('--swipe-x', `${deltaX}px`);
      if (activeBackdrop) {
        activeBackdrop.classList.toggle('is-swiping-right', deltaX > 18);
        activeBackdrop.classList.toggle('is-swiping-left', deltaX < -18);
      }
    }, { passive: true });

    function finishSwipe() {
      if (!activeCard) return;
      const card = activeCard;
      const backdrop = activeBackdrop;
      const tid = activeTaskId;
      const finalDelta = deltaX;
      const axis = lockedAxis;

      activeCard = null;
      activeBackdrop = null;
      activeTaskId = null;
      lockedAxis = null;
      deltaX = 0;

      card.classList.remove('is-dragging');
      card.style.setProperty('--swipe-x', '0px');
      if (backdrop) backdrop.classList.remove('is-swiping-right', 'is-swiping-left');

      if (axis === 'x' && finalDelta >= 84) {
        toggleTaskComplete(tid, card, card.querySelector('.check-btn'));
      } else if (axis === 'x' && finalDelta <= -84) {
        deleteTask(tid);
      }
    }

    dom.appMain.addEventListener('pointerup', finishSwipe, { passive: true });
    dom.appMain.addEventListener('pointercancel', finishSwipe, { passive: true });
  })();

  // ------------------------------------------------------------------------
  // View Rendering
  // ------------------------------------------------------------------------

  function priorityRank(p) {
    return p === 'high' ? 0 : (p === 'medium' ? 1 : 2);
  }

  function renderWeekStrip(todayStr) {
    const base = parseLocalDate(todayStr);
    const dayOfWeek = base.getDay();
    const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const mondayStr = addDays(todayStr, mondayOffset);
    const frag = document.createDocumentFragment();

    for (let i = 0; i < 7; i++) {
      const dateStr = addDays(mondayStr, i);
      const dObj = parseLocalDate(dateStr);
      const dayLabel = dObj.toLocaleDateString(undefined, { weekday: 'short' }).slice(0, 2);
      const hasTasks = state.tasks.some((t) => !t.completed && t.dueDate === dateStr);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'week-pill'
        + (dateStr === todayStr ? ' is-today' : '')
        + (dateStr === selectedWeekDate ? ' is-selected' : '')
        + (hasTasks ? ' has-tasks' : '');
      btn.setAttribute('aria-label', dObj.toDateString());
      btn.innerHTML = `<span class="week-day-name">${dayLabel}</span><span class="week-day-num">${dObj.getDate()}</span><span class="week-dot" aria-hidden="true"></span>`;
      btn.addEventListener('click', () => {
        selectedWeekDate = dateStr;
        renderToday();
      });
      frag.appendChild(btn);
    }
    dom.weekStrip.innerHTML = '';
    dom.weekStrip.appendChild(frag);
  }

  function computeTodayStats(todayStr) {
    const overdue = state.tasks.filter((t) => !t.completed && t.dueDate && t.dueDate < todayStr);
    const dueTarget = state.tasks.filter((t) => !t.completed && t.dueDate === selectedWeekDate);
    const completedToday = state.tasks.filter((t) => t.completed && t.completedDate === todayStr);

    const habitsDone = state.habits.filter((h) => h.completedToday).length;
    const habitsTotal = state.habits.length;
    const dueTodayAll = state.tasks.filter((t) => !t.completed && t.dueDate === todayStr);
    const totalTodayItems = overdue.length + dueTodayAll.length + completedToday.length + habitsTotal;
    const doneTodayItems = completedToday.length + habitsDone;
    const ratio = totalTodayItems > 0 ? doneTodayItems / totalTodayItems : 0;
    const bestStreak = state.habits.reduce((max, h) => Math.max(max, h.streak || 0, h.bestStreak || 0), 0);
    const longestActiveStreak = state.habits.reduce((max, h) => Math.max(max, h.streak || 0), 0);

    return { overdue, dueTarget, completedToday, habitsDone, habitsTotal, totalTodayItems, doneTodayItems, ratio, bestStreak, longestActiveStreak };
  }

  function renderToday() {
    const now = new Date();
    const todayStr = getLocalDateStr(now);
    const stats = computeTodayStats(todayStr);

    dom.todayDate.textContent = formatHeroDate(now);
    dom.todayGreeting.textContent = getGreeting(now);

    const pct = Math.round(stats.ratio * 100);
    if (window.DailyMotion) window.DailyMotion.animateNumber(dom.ringPctText, pct, '%', 420);
    else dom.ringPctText.textContent = `${pct}%`;

    dom.ringCountText.textContent = `${stats.doneTodayItems} / ${stats.totalTodayItems}`;
    dom.progressRingWrap.setAttribute('aria-label', `Daily progress: ${stats.doneTodayItems} of ${stats.totalTodayItems} done (${pct}%)`);
    dom.todayProgressArc.style.strokeDashoffset = (RING_CIRCUMFERENCE * (1 - stats.ratio)).toFixed(2);

    if (stats.totalTodayItems > 0 && stats.ratio === 1 && lastProgressRatio !== null && lastProgressRatio < 1) {
      if (window.DailyMotion) window.DailyMotion.launchConfetti(dom.appShell, dom.progressRingBezel);
    }
    lastProgressRatio = stats.ratio;

    const leftCount = stats.overdue.length + stats.dueTarget.length;
    dom.todaySummaryText.textContent = stats.ratio === 1 && stats.totalTodayItems > 0
      ? 'Radiant — everything done for today!'
      : `${leftCount} tasks left · ${stats.habitsDone}/${stats.habitsTotal} habits`;

    dom.statTasksLeft.textContent = String(leftCount);
    dom.statHabitsDone.textContent = `${stats.habitsDone}/${stats.habitsTotal}`;
    dom.statTopStreak.textContent = `${stats.longestActiveStreak}d`;

    renderWeekStrip(todayStr);

    const overdueSorted = [...stats.overdue].sort((a, b) => a.dueDate.localeCompare(b.dueDate) || priorityRank(a.priority) - priorityRank(b.priority));
    dom.overdueSection.hidden = overdueSorted.length === 0;
    dom.overdueCountPill.textContent = String(overdueSorted.length);
    reconcileTaskList(dom.overdueTaskList, overdueSorted, todayStr);

    const dueSorted = [...stats.dueTarget].sort((a, b) => priorityRank(a.priority) - priorityRank(b.priority) || a.createdAt - b.createdAt);
    dom.todayListHeading.innerHTML = selectedWeekDate === todayStr
      ? 'Due <em>today</em>'
      : `Due <em>${formatShortDueDate(selectedWeekDate, todayStr)}</em>`;
    dom.todayTasksSection.hidden = dueSorted.length === 0;
    dom.todayCountPill.textContent = String(dueSorted.length);
    reconcileTaskList(dom.todayTaskList, dueSorted, todayStr);

    dom.completedTodaySection.hidden = stats.completedToday.length === 0;
    dom.completedTodayCountPill.textContent = String(stats.completedToday.length);
    reconcileTaskList(dom.completedTodayList, stats.completedToday, todayStr);

    dom.todayEmptyState.hidden = (overdueSorted.length + dueSorted.length + stats.completedToday.length) > 0;
    if (window.DailyThree) window.DailyThree.setProgress(stats.ratio);
  }

  function renderHabits() {
    const done = state.habits.filter((h) => h.completedToday).length;
    const total = state.habits.length;
    const longest = state.habits.reduce((m, h) => Math.max(m, h.streak || 0), 0);
    dom.habitsSubtitle.textContent = `Resets every morning · ${done} of ${total} done`;
    if (dom.habitFlameEmblem) {
      dom.habitFlameEmblem.style.setProperty('--flame-pulse', String(Math.min(4, Math.floor(longest / 2))));
    }

    dom.habitsEmptyState.hidden = total > 0;
    const frag = document.createDocumentFragment();
    state.habits.forEach((habit, index) => {
      const wrap = document.createElement('div');
      wrap.className = 'habit-flip-wrap';
      wrap.dataset.habitId = habit.id;
      wrap.dataset.habitIndex = String(index);

      const flameBoost = Math.min(7, Math.floor(habit.streak / 2));
      wrap.innerHTML = `
        <div class="habit-card-3d">
          <article class="habit-face habit-face-front${habit.completedToday ? ' is-done' : ''}">
            <button type="button" class="check-btn${habit.completedToday ? ' is-checked' : ''}" data-action="toggle-habit" aria-label="${habit.completedToday ? 'Uncheck' : 'Complete'} habit: ${habit.title.replace(/"/g, '&quot;')}" aria-pressed="${habit.completedToday}">
              <svg class="check-svg" viewBox="0 0 18 18"><path class="check-path" d="M3.5 9.5L7.2 13L14.5 5.2"></path></svg>
            </button>
            <div class="habit-main" title="Tap to flip for streak details">
              <p class="habit-title"></p>
              ${habit.cue ? '<p class="habit-cue"></p>' : ''}
            </div>
            <span class="streak-badge" style="--flame-boost:${flameBoost}px;">
              <svg class="streak-flame-svg" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.3 2.2c.6 3.2-1.8 5.2-1.8 8.1a3.2 3.2 0 0 0 6.4 0c0-2-1.2-3.4-1.3-4.9 2.3 1.5 3.9 4.2 3.9 7.1a7.5 7.5 0 1 1-15 0c0-4.4 3.4-7.6 7.8-10.3Z"></path></svg>
              <span>${habit.streak}d</span>
            </span>
            <div class="habit-controls">
              <button type="button" class="mini-icon-btn" data-action="habit-up" ${index === 0 ? 'disabled' : ''} aria-label="Move up"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m18 15-6-6-6 6"></path></svg></button>
              <button type="button" class="mini-icon-btn" data-action="habit-down" ${index === total - 1 ? 'disabled' : ''} aria-label="Move down"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m6 9 6 6 6-6"></path></svg></button>
              <button type="button" class="mini-icon-btn" data-action="habit-edit" aria-label="Edit habit"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><path d="M12 20h9"></path><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"></path></svg></button>
              <button type="button" class="mini-icon-btn" data-action="habit-delete" aria-label="Delete habit"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><path d="M3 6h18"></path><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"></path><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg></button>
            </div>
          </article>
          <div class="habit-face habit-face-back">
            <div class="habit-back-info">
              <span class="habit-back-label">Habit Momentum</span>
              <span class="habit-back-stat">${habit.streak}d current · ${habit.bestStreak || habit.streak}d best</span>
            </div>
            <button type="button" class="pill-btn" data-action="habit-unflip" style="background:rgba(255,255,255,0.16); color:#FAF3E8; border:1px solid rgba(201,166,107,0.45);">Flip back</button>
          </div>
        </div>
      `;
      wrap.querySelector('.habit-title').textContent = habit.title;
      if (habit.cue) wrap.querySelector('.habit-cue').textContent = habit.cue;
      frag.appendChild(wrap);
    });
    dom.habitsList.innerHTML = '';
    dom.habitsList.appendChild(frag);
  }

  function renderAllTasks() {
    const todayStr = getLocalDateStr();
    const query = filters.search.trim().toLowerCase();

    const list = state.tasks.filter((task) => {
      if (!filters.showCompleted && task.completed) return false;
      if (filters.category !== 'All' && task.category !== filters.category) return false;
      if (filters.priority !== 'all' && task.priority !== filters.priority) return false;
      if (query && !`${task.title} ${task.note} ${task.category}`.toLowerCase().includes(query)) return false;
      return true;
    });

    list.sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      if (filters.sort === 'due-asc') return (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31') || priorityRank(a.priority) - priorityRank(b.priority);
      if (filters.sort === 'due-desc') return (b.dueDate || '0000-01-01').localeCompare(a.dueDate || '0000-01-01') || priorityRank(a.priority) - priorityRank(b.priority);
      if (filters.sort === 'priority') return priorityRank(a.priority) - priorityRank(b.priority);
      return b.createdAt - a.createdAt;
    });

    const openCount = state.tasks.filter((t) => !t.completed).length;
    dom.allTasksSubtitle.textContent = `${state.tasks.length} total · ${openCount} open`;

    // Virtualize beyond 100 items
    const visibleSlice = list.length > 100 ? list.slice(0, allTasksRenderLimit) : list;
    reconcileTaskList(dom.allTasksList, visibleSlice, todayStr);

    if (list.length > visibleSlice.length) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'loadMoreTasksBtn';
      btn.className = 'btn-secondary';
      btn.style.marginTop = '8px';
      btn.textContent = `Show more (${list.length - visibleSlice.length} remaining)`;
      dom.allTasksList.appendChild(btn);
    }

    dom.allTasksEmptyState.hidden = list.length > 0;
  }

  function loadInsightsModule() {
    if (window.DailyInsights) return Promise.resolve(window.DailyInsights);
    if (insightsLoadPromise) return insightsLoadPromise;
    insightsLoadPromise = new Promise((resolve, reject) => {
      const tryLoad = (src, fallbackSrc) => {
        const s = document.createElement('script');
        s.src = src;
        s.async = true;
        s.onload = () => resolve(window.DailyInsights);
        s.onerror = () => {
          if (fallbackSrc) tryLoad(fallbackSrc, null);
          else reject();
        };
        document.head.appendChild(s);
      };
      tryLoad('./js/insights.js', './insights.js');
    });
    return insightsLoadPromise;
  }

  function renderInsightsIfNeeded() {
    if (activeTab !== 'insights' && !window.DailyInsights) return;
    const todayStr = getLocalDateStr();
    const stats = computeTodayStats(todayStr);
    if (window.DailyInsights) {
      window.DailyInsights.render(dom, state, todayStr, stats);
    } else if (activeTab === 'insights') {
      loadInsightsModule().then((mod) => {
        if (mod) mod.render(dom, state, todayStr, stats);
      }).catch(() => {});
    }
  }

  function renderAll() {
    renderToday();
    if (activeTab === 'habits') renderHabits();
    if (activeTab === 'tasks') renderAllTasks();
    if (activeTab === 'insights') renderInsightsIfNeeded();
  }

  // ------------------------------------------------------------------------
  // Tab Switching
  // ------------------------------------------------------------------------

  function closeTabMenu() {
    dom.tabMenuPopover.hidden = true;
    dom.tabMenuBtn.setAttribute('aria-expanded', 'false');
  }

  function switchTab(tabName) {
    if (!dom.tabViews[tabName]) return;
    closeTabMenu();
    activeTab = tabName;

    if (tabName === 'habits') renderHabits();
    else if (tabName === 'tasks') renderAllTasks();
    else if (tabName === 'insights') renderInsightsIfNeeded();

    if (window.DailyThree) window.DailyThree.setTabActive(tabName === 'today');

    const perform = () => {
      dom.navTabs.forEach((btn) => {
        const selected = btn.dataset.tab === tabName;
        btn.classList.toggle('is-active', selected);
        btn.setAttribute('aria-selected', String(selected));
        if (selected) {
          if (window.DailyMotion) {
            window.DailyMotion.updateLiquidBlob(dom.bottomNav, dom.navLiquidBlob, btn);
          } else if (dom.navLiquidBlob && dom.bottomNav) {
            const navR = dom.bottomNav.getBoundingClientRect();
            const btnR = btn.getBoundingClientRect();
            if (navR.width && btnR.width) {
              dom.navLiquidBlob.style.transform = `translate3d(${(btnR.left - navR.left).toFixed(1)}px,0,0) scaleX(${(btnR.width / 100).toFixed(4)})`;
            }
          }
        }
      });

      Object.entries(dom.tabViews).forEach(([key, panel]) => {
        const show = key === tabName;
        panel.hidden = !show;
        if (show && window.DailyMotion) window.DailyMotion.staggerView(panel);
      });
    };

    if (window.DailyMotion) window.DailyMotion.runViewTransition(perform);
    else perform();
  }

  dom.navTabs.forEach((btn) => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));

  dom.tabMenuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = dom.tabMenuPopover.hidden;
    dom.tabMenuPopover.hidden = !open;
    dom.tabMenuBtn.setAttribute('aria-expanded', String(open));
  });

  document.addEventListener('click', (e) => {
    if (!dom.tabMenuPopover.hidden && !e.target.closest('#tabMenuPopover') && !e.target.closest('#tabMenuBtn')) {
      closeTabMenu();
    }
  });

  // ------------------------------------------------------------------------
  // Modals & Quick-Add Sheet
  // ------------------------------------------------------------------------

  function openModal(modalEl, focusEl, triggerEl) {
    closeTabMenu();
    lastFocusedTrigger = triggerEl || document.activeElement;
    modalEl.hidden = false;
    requestAnimationFrame(() => { if (focusEl) focusEl.focus(); });
  }

  function closeModal(modalEl) {
    if (!modalEl || modalEl.hidden) return;
    modalEl.hidden = true;
    if (lastFocusedTrigger && typeof lastFocusedTrigger.focus === 'function') lastFocusedTrigger.focus();
    lastFocusedTrigger = null;
  }

  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(document.getElementById(btn.dataset.closeModal)));
  });

  document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeModal(backdrop);
    });
  });

  function renderTaskPreview() {
    const previewTask = {
      id: 'preview',
      title: dom.taskTitleInput.value.trim() || 'Your new task preview',
      note: dom.taskNoteInput.value.trim(),
      dueDate: dom.taskDueDateInput.value,
      priority: dom.taskPriorityInput.value || 'medium',
      category: dom.taskCategoryInput.value || 'Personal',
      repeat: dom.taskRepeatInput.value || 'none',
      completed: false,
      pomodoroCount: 0
    };
    dom.taskPreviewHost.innerHTML = '';
    dom.taskPreviewHost.appendChild(createTaskCardNode(previewTask, getLocalDateStr(), true));
  }

  function setChipValue(container, selector, value, hiddenInput) {
    hiddenInput.value = value;
    container.querySelectorAll(selector).forEach((b) => {
      b.classList.toggle('is-selected', b.dataset.val === value);
      b.classList.toggle('is-active', b.dataset.val === value);
    });
    renderTaskPreview();
  }

  dom.taskCategoryChips.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-val]');
    if (btn) setChipValue(dom.taskCategoryChips, '.filter-chip', btn.dataset.val, dom.taskCategoryInput);
  });

  dom.taskPriorityChips.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-val]');
    if (btn) setChipValue(dom.taskPriorityChips, '.seg-btn', btn.dataset.val, dom.taskPriorityInput);
  });

  [dom.taskTitleInput, dom.taskNoteInput, dom.taskDueDateInput, dom.taskRepeatInput].forEach((el) => {
    el.addEventListener('input', renderTaskPreview);
    el.addEventListener('change', renderTaskPreview);
  });

  function openTaskModal(task = null, triggerEl = null) {
    if (task) {
      dom.taskModalTitle.textContent = 'Edit Task';
      dom.taskEditId.value = task.id;
      dom.taskTitleInput.value = task.title;
      dom.taskNoteInput.value = task.note || '';
      dom.taskDueDateInput.value = task.dueDate || '';
      dom.taskRepeatInput.value = task.repeat || 'none';
      setChipValue(dom.taskCategoryChips, '.filter-chip', task.category || 'Personal', dom.taskCategoryInput);
      setChipValue(dom.taskPriorityChips, '.seg-btn', task.priority || 'medium', dom.taskPriorityInput);
      dom.deleteTaskInModalBtn.hidden = false;
    } else {
      dom.taskModalTitle.textContent = 'New Task';
      dom.taskEditId.value = '';
      dom.taskTitleInput.value = '';
      dom.taskNoteInput.value = '';
      dom.taskDueDateInput.value = selectedWeekDate || getLocalDateStr();
      dom.taskRepeatInput.value = 'none';
      setChipValue(dom.taskCategoryChips, '.filter-chip', filters.category !== 'All' ? filters.category : 'Personal', dom.taskCategoryInput);
      setChipValue(dom.taskPriorityChips, '.seg-btn', 'medium', dom.taskPriorityInput);
      dom.deleteTaskInModalBtn.hidden = true;
    }
    renderTaskPreview();
    openModal(dom.taskModal, dom.taskTitleInput, triggerEl || dom.fabAddTask);
  }

  dom.fabAddTask.addEventListener('click', () => openTaskModal(null, dom.fabAddTask));

  dom.taskNoteInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      dom.taskForm.requestSubmit();
    }
  });

  dom.taskForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const title = dom.taskTitleInput.value.trim();
    if (!title) return;

    const payload = {
      title: title.slice(0, 120),
      note: dom.taskNoteInput.value.trim().slice(0, 300),
      dueDate: dom.taskDueDateInput.value || '',
      priority: PRIORITIES.includes(dom.taskPriorityInput.value) ? dom.taskPriorityInput.value : 'medium',
      category: CATEGORIES.includes(dom.taskCategoryInput.value) ? dom.taskCategoryInput.value : 'Personal',
      repeat: REPEATS.includes(dom.taskRepeatInput.value) ? dom.taskRepeatInput.value : 'none'
    };

    const editId = dom.taskEditId.value;
    if (editId) {
      const existing = state.tasks.find((t) => t.id === editId);
      if (existing) Object.assign(existing, payload);
    } else {
      state.tasks.unshift({
        id: uid(), ...payload, completed: false, completedDate: null,
        spawnedChildId: null, pomodoroCount: 0, createdAt: Date.now()
      });
    }

    scheduleSave('tasks');
    renderAll();
    syncTasksWithPomodoro();
    closeModal(dom.taskModal);
  });

  dom.deleteTaskInModalBtn.addEventListener('click', () => {
    const id = dom.taskEditId.value;
    closeModal(dom.taskModal);
    if (id) deleteTask(id);
  });

  function openHabitModal(habit = null, triggerEl = null) {
    if (habit) {
      dom.habitModalTitle.textContent = 'Edit Habit';
      dom.habitEditId.value = habit.id;
      dom.habitTitleInput.value = habit.title;
      dom.habitCueInput.value = habit.cue || '';
    } else {
      dom.habitModalTitle.textContent = 'New Habit';
      dom.habitEditId.value = '';
      dom.habitTitleInput.value = '';
      dom.habitCueInput.value = '';
    }
    openModal(dom.habitModal, dom.habitTitleInput, triggerEl || dom.addHabitBtn);
  }

  dom.addHabitBtn.addEventListener('click', () => openHabitModal(null, dom.addHabitBtn));

  dom.habitForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const title = dom.habitTitleInput.value.trim();
    if (!title) return;
    const cue = dom.habitCueInput.value.trim().slice(0, 80);
    const editId = dom.habitEditId.value;

    if (editId) {
      const existing = state.habits.find((h) => h.id === editId);
      if (existing) { existing.title = title.slice(0, 80); existing.cue = cue; }
    } else {
      state.habits.push({
        id: uid(), title: title.slice(0, 80), cue, completedToday: false,
        streak: 0, bestStreak: 0, lastCompletedDate: null, prevStreak: 0, prevLastCompletedDate: null
      });
    }

    scheduleSave('habits');
    renderAll();
    closeModal(dom.habitModal);
  });

  function openSettingsModal(triggerEl) {
    dom.backupFeedback.hidden = true;
    dom.backupSummaryText.textContent = `Local Data Backup (${state.tasks.length} tasks · ${state.habits.length} habits)`;
    openModal(dom.settingsModal, dom.exportJsonBtn, triggerEl);
  }

  dom.openSettingsBtn.addEventListener('click', () => openSettingsModal(dom.openSettingsBtn));
  dom.menuSettingsBtn.addEventListener('click', () => openSettingsModal(dom.tabMenuBtn));
  dom.menuBackupBtn.addEventListener('click', () => openSettingsModal(dom.tabMenuBtn));

  function showBackupFeedback(message, isError = false) {
    dom.backupFeedback.textContent = message;
    dom.backupFeedback.classList.toggle('is-error', isError);
    dom.backupFeedback.hidden = false;
  }

  dom.exportJsonBtn.addEventListener('click', () => {
    flushSave();
    const payload = { app: 'DailyZone', version: 1, exportedAt: new Date().toISOString(), data: state };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dailyzone-backup-${getLocalDateStr()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showBackupFeedback('Backup exported.');
  });

  dom.importJsonInput.addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ''));
        const source = parsed && parsed.data ? parsed.data : parsed;
        if (!source || !Array.isArray(source.tasks) || !Array.isArray(source.habits)) throw new Error('Invalid');
        state = {
          version: 1,
          lastHabitDate: typeof source.lastHabitDate === 'string' ? source.lastHabitDate : getLocalDateStr(),
          pomoDate: typeof source.pomoDate === 'string' ? source.pomoDate : getLocalDateStr(),
          pomoSessionsToday: Math.max(0, Number(source.pomoSessionsToday) || 0),
          tasks: source.tasks.map(sanitizeTask),
          habits: source.habits.map(sanitizeHabit)
        };
        reconcileDailyReset();
        scheduleSave('all');
        flushSave();
        renderAll();
        syncTasksWithPomodoro();
        showBackupFeedback('Backup imported successfully.');
      } catch (err) {
        showBackupFeedback('Invalid JSON backup file.', true);
      } finally {
        dom.importJsonInput.value = '';
      }
    };
    reader.readAsText(file);
  });

  // ------------------------------------------------------------------------
  // All Tasks Filter Listeners
  // ------------------------------------------------------------------------

  dom.taskSearchInput.addEventListener('input', (e) => {
    filters.search = e.target.value;
    allTasksRenderLimit = 60;
    renderAllTasks();
  });

  dom.categoryFilterRow.addEventListener('click', (e) => {
    const chip = e.target.closest('.filter-chip');
    if (!chip) return;
    filters.category = chip.dataset.category;
    dom.categoryFilterRow.querySelectorAll('.filter-chip').forEach((c) => c.classList.toggle('is-selected', c === chip));
    renderAllTasks();
  });

  dom.priorityFilterSelect.addEventListener('change', (e) => {
    filters.priority = e.target.value;
    renderAllTasks();
  });

  dom.taskSortSelect.addEventListener('change', (e) => {
    filters.sort = e.target.value;
    renderAllTasks();
  });

  dom.showCompletedToggle.addEventListener('change', (e) => {
    filters.showCompleted = e.target.checked;
    renderAllTasks();
  });

  // ------------------------------------------------------------------------
  // Pomodoro Pop-Up & BroadcastChannel Sync
  // ------------------------------------------------------------------------

  const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('dailyzone') : null;

  function broadcast(msg) {
    if (channel) {
      try { channel.postMessage(msg); } catch (e) {}
    }
    if (dom.pomoFallbackFrame && dom.pomoFallbackFrame.contentWindow && !dom.pomoFallbackOverlay.hidden) {
      dom.pomoFallbackFrame.contentWindow.postMessage(msg, '*');
    }
  }

  function syncTasksWithPomodoro() {
    const openTasks = state.tasks.filter((t) => !t.completed).map((t) => ({ id: t.id, title: t.title }));
    broadcast({ type: 'APP_SYNC', tasks: openTasks, soundsEnabled, sessionsToday: state.pomoSessionsToday });
  }

  function handlePomoMessage(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'POMO_STATE') {
      if (msg.running && msg.formatted) {
        dom.liveFocusPill.hidden = false;
        dom.liveFocusTimeText.textContent = `${msg.modeLabel || 'Focus'} ${msg.formatted}`;
      } else {
        dom.liveFocusPill.hidden = true;
      }
    } else if (msg.type === 'POMO_REQUEST_SYNC') {
      syncTasksWithPomodoro();
    } else if (msg.type === 'POMO_SESSION_COMPLETE') {
      state.pomoSessionsToday += 1;
      state.pomoDate = getLocalDateStr();
      dirty.meta = true;
      if (msg.linkedTaskId) {
        const linked = state.tasks.find((t) => t.id === msg.linkedTaskId);
        if (linked) {
          linked.pomodoroCount = (linked.pomodoroCount || 0) + 1;
          dirty.tasks = true;
        }
      }
      scheduleSave();
      renderAll();
    } else if (msg.type === 'POMO_CLOSE_EMBEDDED') {
      dom.pomoFallbackOverlay.hidden = true;
      dom.pomoFallbackFrame.src = 'about:blank';
    }
  }

  if (channel) channel.addEventListener('message', (e) => handlePomoMessage(e.data));
  window.addEventListener('message', (e) => handlePomoMessage(e.data));

  function openPomodoroWindow() {
    closeTabMenu();
    flushSave();
    if (pomoPopupWindow && !pomoPopupWindow.closed) {
      pomoPopupWindow.focus();
      syncTasksWithPomodoro();
      return;
    }

    pomoPopupWindow = window.open('./pomodoro.html', 'dailyzone-pomodoro', 'popup=yes,width=380,height=620,resizable=yes');
    if (!pomoPopupWindow || pomoPopupWindow.closed || typeof pomoPopupWindow.closed === 'undefined') {
      dom.pomoFallbackFrame.src = './pomodoro.html?embedded=1';
      dom.pomoFallbackOverlay.hidden = false;
      showUndoToast('Pop-up blocked — opened Focus inside app', () => {
        dom.pomoFallbackOverlay.hidden = true;
      });
    } else {
      setTimeout(syncTasksWithPomodoro, 350);
    }
  }

  dom.openPomodoroBtn.addEventListener('click', openPomodoroWindow);
  dom.heroFocusBtn.addEventListener('click', openPomodoroWindow);
  dom.menuFocusBtn.addEventListener('click', openPomodoroWindow);
  dom.liveFocusPill.addEventListener('click', openPomodoroWindow);

  // ------------------------------------------------------------------------
  // Keyboard Shortcuts
  // ------------------------------------------------------------------------

  document.addEventListener('keydown', (e) => {
    const openModalEl = document.querySelector('.modal-backdrop:not([hidden])');
    if (e.key === 'Escape') {
      if (!dom.pomoFallbackOverlay.hidden) {
        dom.pomoFallbackOverlay.hidden = true;
        dom.pomoFallbackFrame.src = 'about:blank';
        return;
      }
      if (!dom.tabMenuPopover.hidden) { closeTabMenu(); return; }
      if (openModalEl) { e.preventDefault(); closeModal(openModalEl); return; }
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (!openModalEl) openTaskModal(null, dom.fabAddTask);
      return;
    }
    if (!openModalEl && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'n') {
      const tag = document.activeElement ? document.activeElement.tagName : '';
      if (!['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) {
        e.preventDefault();
        openTaskModal(null, dom.fabAddTask);
      }
    }
  });

  // ------------------------------------------------------------------------
  // Boot Sequence
  // ------------------------------------------------------------------------

  if ('serviceWorker' in navigator && (location.protocol === 'http:' || location.protocol === 'https:')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }

  reconcileDailyReset();
  applyTheme(themeMode);

  if (window.DailyBackground) window.DailyBackground.init(dom.bgParticlesCanvas);
  if (window.DailyThree) {
    window.DailyThree.init({ heroCanvas: dom.hero3dCanvas, heroFallback: dom.hero3dFallback });
  }
  if (window.DailyMotion) {
    window.DailyMotion.setupScrollAndDelegatedTilt(dom.appMain, dom.appHeader, dom.heroShowcase);
    window.DailyMotion.bindMagneticButtons(dom.appShell);
  }

  if (window.DailyPerf) {
    window.DailyPerf.onChange((tier, mode) => syncPerfTierUI(tier, mode));
    syncPerfTierUI(window.DailyPerf.getTier(), window.DailyPerf.getMode());
    window.DailyPerf.startFpsMonitor();
  }

  renderToday();

  requestAnimationFrame(() => {
    const activeTabBtn = document.querySelector('.nav-tab.is-active');
    if (window.DailyMotion) {
      window.DailyMotion.updateLiquidBlob(dom.bottomNav, dom.navLiquidBlob, activeTabBtn);
      window.DailyMotion.staggerView(dom.tabViews.today);
    } else if (dom.navLiquidBlob && dom.bottomNav && activeTabBtn) {
      const navR = dom.bottomNav.getBoundingClientRect();
      const btnR = activeTabBtn.getBoundingClientRect();
      if (navR.width && btnR.width) {
        dom.navLiquidBlob.style.transform = `translate3d(${(btnR.left - navR.left).toFixed(1)}px,0,0) scaleX(${(btnR.width / 100).toFixed(4)})`;
      }
    }
  });

  // Defer non-urgent tasks (pre-warm Insights & Pomodoro sync) during idle
  scheduleIdle(() => {
    loadInsightsModule().catch(() => {});
    syncTasksWithPomodoro();
  });

  window.addEventListener('resize', () => {
    const activeTabBtn = document.querySelector('.nav-tab.is-active');
    if (window.DailyMotion && activeTabBtn) {
      window.DailyMotion.updateLiquidBlob(dom.bottomNav, dom.navLiquidBlob, activeTabBtn);
    }
    if (window.DailyThree) window.DailyThree.resize();
  }, { passive: true });

  setInterval(() => {
    if (window.DailyPerf && window.DailyPerf.getTier() === 'low') return;
    quoteIndex = (quoteIndex + 1) % QUOTES.length;
    dom.dailyQuoteText.classList.add('is-fading');
    setTimeout(() => {
      dom.dailyQuoteText.textContent = QUOTES[quoteIndex];
      dom.dailyQuoteText.classList.remove('is-fading');
    }, 300);
  }, 12000);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      flushSave();
    } else if (reconcileDailyReset()) {
      renderAll();
    }
  });

  setInterval(() => {
    if (reconcileDailyReset()) renderAll();
  }, 60000);
})();
