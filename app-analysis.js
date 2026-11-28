// ============================================
// app-analysis.js - controller for analysis.html
// Consumes window.SATTaxonomy, window.Store, window.SupabaseSync.
// ============================================

(function () {
    'use strict';

    var T = window.SATTaxonomy;
    var DOMAIN_COLORS = ['#22c55e', '#3b82f6', '#a855f7', '#f59e0b'];
    var toastTimer = null;

    function $(id) { return document.getElementById(id); }

    function showToast(message, isError) {
        var toast = $('toast');
        if (!toast) return;
        toast.textContent = message;
        toast.className = 'toast show' + (isError ? ' error' : '');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () { toast.className = 'toast'; }, 3200);
    }

    // ============================================
    // Pure aggregation helpers
    // ============================================

    // Returns { items: [{label, count, pct}], total } sorted by count desc.
    // pct is a whole-number percentage (count/total rounded). Guards total===0.
    function aggregate(questions, keyFn) {
        var counts = {};
        var order = [];
        var total = 0;
        (questions || []).forEach(function (q) {
            var key = keyFn(q);
            if (!key) return;
            if (!(key in counts)) { counts[key] = 0; order.push(key); }
            counts[key]++;
            total++;
        });
        var items = order.map(function (label) {
            var count = counts[label];
            var pct = total === 0 ? 0 : Math.round((count / total) * 100);
            return { label: label, count: count, pct: pct };
        });
        items.sort(function (a, b) { return b.count - a.count; });
        return { items: items, total: total };
    }

    function byDomain(questions) {
        return aggregate(questions, function (q) { return q.domain; });
    }

    function bySkill(questions) {
        return aggregate(questions, function (q) {
            if (!q.domain || !q.skill) return '';
            return q.domain + ' > ' + q.skill;
        });
    }

    function byWhyMissed(questions) {
        return aggregate(questions, function (q) { return q.whyMissed; });
    }

    function bySource(questions) {
        return aggregate(questions, function (q) {
            if (q.source === 'Other' && q.sourceOther) return q.sourceOther;
            return q.source;
        });
    }

    // ============================================
    // Rendering: breakdowns
    // ============================================

    function renderBreakdown(containerId, agg) {
        var container = $(containerId);
        if (!container) return;
        container.innerHTML = '';
        if (agg.items.length === 0) {
            container.innerHTML = '<div class="empty-state">No data</div>';
            return;
        }
        var max = agg.items[0].count || 1;
        agg.items.forEach(function (item) {
            var row = document.createElement('div');
            row.className = 'breakdown-row';

            var head = document.createElement('div');
            head.className = 'breakdown-row-head';
            var label = document.createElement('span');
            label.className = 'breakdown-label';
            label.textContent = item.label;
            var value = document.createElement('span');
            value.className = 'breakdown-value';
            value.textContent = item.count + ' (' + item.pct + '%)';
            head.appendChild(label);
            head.appendChild(value);

            var bar = document.createElement('div');
            bar.className = 'breakdown-bar';
            var fill = document.createElement('div');
            fill.className = 'breakdown-fill';
            fill.style.width = Math.round((item.count / max) * 100) + '%';
            bar.appendChild(fill);

            row.appendChild(head);
            row.appendChild(bar);
            container.appendChild(row);
        });
    }

    // ============================================
    // Weakest areas
    // ============================================

    function renderWeakest(containerId, agg, topN) {
        var container = $(containerId);
        if (!container) return;
        container.innerHTML = '';
        var top = agg.items.slice(0, topN || 5);
        if (top.length === 0) {
            container.innerHTML = '<div class="empty-state">No data</div>';
            return;
        }
        top.forEach(function (item) {
            var el = document.createElement('div');
            el.className = 'weakest-item';
            var label = document.createElement('span');
            label.className = 'weakest-item-label';
            label.textContent = item.label;
            var value = document.createElement('span');
            value.className = 'weakest-item-value';
            value.textContent = item.count + ' missed (' + item.pct + '%)';
            el.appendChild(label);
            el.appendChild(value);
            container.appendChild(el);
        });
    }

    // ============================================
    // Pie chart (domain split) - ported from mcatproj/review.js
    // ============================================

    function domainColorMap() {
        var map = {};
        T.domainList().forEach(function (d, i) {
            map[d] = DOMAIN_COLORS[i % DOMAIN_COLORS.length];
        });
        return map;
    }

    function drawPie(questions) {
        var canvas = $('domain-pie-chart');
        if (!canvas || !canvas.getContext) return;
        var ctx = canvas.getContext('2d');
        var centerX = canvas.width / 2;
        var centerY = canvas.height / 2;
        var radius = Math.min(centerX, centerY) - 10;

        var agg = byDomain(questions);
        var colors = domainColorMap();

        ctx.clearRect(0, 0, canvas.width, canvas.height);

        if (agg.total === 0) {
            ctx.beginPath();
            ctx.arc(centerX, centerY, radius, 0, 2 * Math.PI);
            ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
            ctx.fill();
            ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
            ctx.font = '12px Outfit';
            ctx.textAlign = 'center';
            ctx.fillText('No data', centerX, centerY + 4);
            canvas.slices = [];
        } else {
            var startAngle = -Math.PI / 2;
            var slices = [];
            agg.items.forEach(function (item) {
                var sliceAngle = (item.count / agg.total) * 2 * Math.PI;
                var endAngle = startAngle + sliceAngle;
                ctx.beginPath();
                ctx.moveTo(centerX, centerY);
                ctx.arc(centerX, centerY, radius, startAngle, endAngle);
                ctx.closePath();
                ctx.fillStyle = colors[item.label] || '#64748b';
                ctx.fill();
                slices.push({ label: item.label, count: item.count, startAngle: startAngle, endAngle: endAngle });
                startAngle = endAngle;
            });
            canvas.slices = slices;
        }

        setupPieChartHover(canvas, centerX, centerY, radius);
        renderLegend(agg, colors);
    }

    function renderLegend(agg, colors) {
        var container = $('domain-pie-legend');
        if (!container) return;
        container.innerHTML = '';
        agg.items.forEach(function (item) {
            var row = document.createElement('div');
            row.className = 'pie-legend-item';
            var sw = document.createElement('span');
            sw.className = 'pie-legend-swatch';
            sw.style.background = colors[item.label] || '#64748b';
            var label = document.createElement('span');
            label.textContent = item.label;
            var c = document.createElement('span');
            c.className = 'pie-legend-count';
            c.textContent = item.count + ' (' + item.pct + '%)';
            row.appendChild(sw);
            row.appendChild(label);
            row.appendChild(c);
            container.appendChild(row);
        });
    }

    function setupPieChartHover(canvas, centerX, centerY, radius) {
        var tooltip = $('pie-tooltip');
        if (!tooltip) return;
        canvas.onmousemove = function (e) {
            var rect = canvas.getBoundingClientRect();
            var x = e.clientX - rect.left;
            var y = e.clientY - rect.top;
            var dx = x - centerX;
            var dy = y - centerY;
            var distance = Math.sqrt(dx * dx + dy * dy);
            if (distance <= radius && canvas.slices && canvas.slices.length > 0) {
                var angle = Math.atan2(dy, dx);
                if (angle < -Math.PI / 2) angle += 2 * Math.PI;
                var slice = canvas.slices.find(function (s) {
                    var start = s.startAngle;
                    var end = s.endAngle;
                    if (start < -Math.PI / 2) start += 2 * Math.PI;
                    if (end < -Math.PI / 2) end += 2 * Math.PI;
                    return angle >= start && angle < end;
                });
                if (slice) {
                    tooltip.textContent = slice.label + ': ' + slice.count;
                    tooltip.style.left = (x + 10) + 'px';
                    tooltip.style.top = (y - 25) + 'px';
                    tooltip.classList.remove('hidden');
                    return;
                }
            }
            tooltip.classList.add('hidden');
        };
        canvas.onmouseleave = function () {
            tooltip.classList.add('hidden');
        };
    }

    // ============================================
    // Render everything
    // ============================================

    function render() {
        var questions = Store.getAll();
        var emptyState = $('empty-state');
        var content = $('analysis-content');

        if (!questions || questions.length === 0) {
            if (emptyState) emptyState.classList.remove('hidden');
            if (content) content.classList.add('hidden');
            return;
        }
        if (emptyState) emptyState.classList.add('hidden');
        if (content) content.classList.remove('hidden');

        var domainAgg = byDomain(questions);
        var skillAgg = bySkill(questions);

        drawPie(questions);
        renderWeakest('weakest-domains', domainAgg, 4);
        renderWeakest('weakest-skills', skillAgg, 5);
        renderBreakdown('domain-breakdown', domainAgg);
        renderBreakdown('skill-breakdown', skillAgg);
        renderBreakdown('why-missed-breakdown', byWhyMissed(questions));
        renderBreakdown('source-breakdown', bySource(questions));
    }

    // ============================================
    // Cloud reconciliation (same pattern as app-log)
    // ============================================

    async function reconcileFromCloud() {
        if (!SupabaseSync.isEnabled()) return;
        try {
            var remote = await SupabaseSync.loadAllWrongQuestions();
            var merged = Store.mergeById(Store.getAll(), remote || []);
            merged.forEach(function (q) { Store.upsert(q); });
            render();
        } catch (e) {
            showToast('Could not reach cloud sync', true);
        }
    }

    document.addEventListener('DOMContentLoaded', function () {
        try {
            render();
            reconcileFromCloud();
        } catch (e) {
            showToast('Something went wrong loading the analysis', true);
        }
    });
})();
