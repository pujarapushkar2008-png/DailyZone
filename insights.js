/* ==========================================================================
   DailyZone — Lazy-Loaded Insights Renderer (js/insights.js)
   ========================================================================== */
(function (global) {
  'use strict';

  const CATEGORIES = ['Study', 'Home', 'Personal', 'Other'];

  function parseLocalDate(dateStr) {
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  function addDays(dateStr, days) {
    const d = parseLocalDate(dateStr);
    d.setDate(d.getDate() + days);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  global.DailyInsights = {
    render(dom, state, todayStr, stats) {
      if (!dom || !state) return;
      const totalDone = state.tasks.filter((t) => t.completed).length;
      const pct = Math.round(stats.ratio * 100);

      if (global.DailyMotion) {
        global.DailyMotion.animateNumber(dom.insightBestStreak, stats.bestStreak, '', 420);
        global.DailyMotion.animateNumber(dom.insightCompletionPct, pct, '%', 420);
        global.DailyMotion.animateNumber(dom.insightTotalDone, totalDone, '', 420);
        global.DailyMotion.animateNumber(dom.insightFocusCount, state.pomoSessionsToday, '', 420);
      } else {
        dom.insightBestStreak.textContent = String(stats.bestStreak);
        dom.insightCompletionPct.textContent = `${pct}%`;
        dom.insightTotalDone.textContent = String(totalDone);
        dom.insightFocusCount.textContent = String(state.pomoSessionsToday);
      }

      // 7-day bars
      const frag = document.createDocumentFragment();
      const counts = [];
      for (let i = 6; i >= 0; i--) {
        const d = addDays(todayStr, -i);
        const count = state.tasks.filter((t) => t.completed && t.completedDate === d).length
          + (i === 0 ? stats.habitsDone : 0);
        counts.push({ d, count });
      }
      const maxC = Math.max(1, ...counts.map((c) => c.count));
      counts.forEach(({ d, count }) => {
        const col = document.createElement('div');
        col.className = 'week-bar-col';
        const lbl = parseLocalDate(d).toLocaleDateString(undefined, { weekday: 'short' }).slice(0, 2);
        const hPct = Math.max(12, Math.round((count / maxC) * 100));
        col.innerHTML = `<div class="week-bar-fill" style="height:${hPct}%;" title="${count} completed"></div><span class="week-bar-lbl">${lbl}</span>`;
        frag.appendChild(col);
      });
      dom.insightsWeekBars.innerHTML = '';
      dom.insightsWeekBars.appendChild(frag);

      // Category breakdown
      const catFrag = document.createDocumentFragment();
      const maxCat = Math.max(1, state.tasks.length);
      CATEGORIES.forEach((cat) => {
        const c = state.tasks.filter((t) => t.category === cat).length;
        const row = document.createElement('div');
        row.className = 'cat-row';
        row.innerHTML = `
          <span style="width:68px;">${cat}</span>
          <div class="cat-bar-track"><div class="cat-bar-fill" style="width:${Math.round((c / maxCat) * 100)}%;"></div></div>
          <span style="width:24px; text-align:right; color:var(--ink-soft);">${c}</span>
        `;
        catFrag.appendChild(row);
      });
      dom.insightsCategoryBars.innerHTML = '';
      dom.insightsCategoryBars.appendChild(catFrag);
    }
  };
})(window);
