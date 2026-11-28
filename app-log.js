// ============================================
// app-log.js - controller for index.html (Log a Question)
// Consumes window.SATTaxonomy, window.Store, window.SupabaseSync, window.AITagger.
// ============================================

(function () {
    'use strict';

    var T = window.SATTaxonomy;
    var MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // ~15MB before compression

    // Current in-progress upload result from Store.compressImage (single result reused everywhere).
    var currentImage = null; // { blob, dataUrl, base64, mimeType, width, height }
    var currentFilter = 'all';
    var understanding = ''; // form understanding selection
    var editUnderstanding = '';
    var toastTimer = null;

    // ---- small DOM helpers ----
    function $(id) { return document.getElementById(id); }

    function showToast(message, isError) {
        var toast = $('toast');
        if (!toast) return;
        toast.textContent = message;
        toast.className = 'toast show' + (isError ? ' error' : '');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () {
            toast.className = 'toast';
        }, 3200);
    }

    function todayLocalDate() {
        var d = new Date();
        var m = String(d.getMonth() + 1).padStart(2, '0');
        var day = String(d.getDate()).padStart(2, '0');
        return d.getFullYear() + '-' + m + '-' + day;
    }

    function nowIso() { return new Date().toISOString(); }

    // ============================================
    // Select population
    // ============================================

    function fillSelect(sel, values, placeholder) {
        if (!sel) return;
        sel.innerHTML = '';
        var opt0 = document.createElement('option');
        opt0.value = '';
        opt0.textContent = placeholder;
        sel.appendChild(opt0);
        values.forEach(function (v) {
            var o = document.createElement('option');
            o.value = v;
            o.textContent = v;
            sel.appendChild(o);
        });
    }

    // Populate a skill <select> dependent on the chosen domain.
    function renderSkillOptions(domainSel, skillSel, domain, selectedSkill) {
        if (!skillSel) return;
        skillSel.innerHTML = '';
        if (!domain || !T.isValidDomain(domain)) {
            var ph = document.createElement('option');
            ph.value = '';
            ph.textContent = 'Select a domain first';
            skillSel.appendChild(ph);
            skillSel.disabled = true;
            return;
        }
        skillSel.disabled = false;
        var ph2 = document.createElement('option');
        ph2.value = '';
        ph2.textContent = 'Select a skill...';
        skillSel.appendChild(ph2);
        T.skillsFor(domain).forEach(function (s) {
            var o = document.createElement('option');
            o.value = s;
            o.textContent = s;
            if (s === selectedSkill) o.selected = true;
            skillSel.appendChild(o);
        });
        if (selectedSkill) skillSel.value = selectedSkill;
    }

    // ============================================
    // Understanding toggle
    // ============================================

    function wireUnderstanding(container, getValue, setValue) {
        if (!container) return;
        container.addEventListener('click', function (e) {
            var btn = e.target.closest('.understanding-btn');
            if (!btn) return;
            setValue(btn.getAttribute('data-level'));
            paintUnderstanding(container, getValue());
        });
    }

    function paintUnderstanding(container, value) {
        if (!container) return;
        Array.prototype.forEach.call(container.querySelectorAll('.understanding-btn'), function (b) {
            b.classList.toggle('active', b.getAttribute('data-level') === value);
        });
    }

    // ============================================
    // Model toggle
    // ============================================

    function selectedModel() {
        var active = document.querySelector('#model-toggle .model-btn.active');
        return active ? active.getAttribute('data-model') : 'gemini';
    }

    function wireModelToggle() {
        var toggle = $('model-toggle');
        if (!toggle) return;
        var def = localStorage.getItem('sat_rw_default_model') || 'gemini';
        Array.prototype.forEach.call(toggle.querySelectorAll('.model-btn'), function (b) {
            b.classList.toggle('active', b.getAttribute('data-model') === def);
        });
        toggle.addEventListener('click', function (e) {
            var btn = e.target.closest('.model-btn');
            if (!btn) return;
            Array.prototype.forEach.call(toggle.querySelectorAll('.model-btn'), function (b) {
                b.classList.toggle('active', b === btn);
            });
        });
    }

    // ============================================
    // API-key gating
    // ============================================

    function getApiKey() {
        return localStorage.getItem('sat_rw_api_key') || '';
    }

    function refreshAnalyzeGate() {
        var btn = $('analyze-btn');
        var msg = $('api-key-missing');
        var hasKey = !!getApiKey();
        if (btn) btn.disabled = !hasKey;
        if (msg) msg.classList.toggle('hidden', hasKey);
    }

    // ============================================
    // Upload handling
    // ============================================

    function clearPreview() {
        currentImage = null;
        var preview = $('screenshot-preview');
        var zone = $('upload-zone');
        var img = $('preview-image');
        if (img) img.removeAttribute('src');
        if (preview) preview.classList.add('hidden');
        if (zone) zone.classList.remove('hidden');
    }

    function showPreview(dataUrl) {
        var preview = $('screenshot-preview');
        var zone = $('upload-zone');
        var img = $('preview-image');
        if (img) img.src = dataUrl;
        if (preview) preview.classList.remove('hidden');
        if (zone) zone.classList.add('hidden');
    }

    // Validate + compress ONCE, store the single result, show preview.
    function handleFile(file) {
        if (!file) return;
        if (!file.type || file.type.indexOf('image/') !== 0) {
            showToast('That is not an image file', true);
            return; // keep prior preview unchanged
        }
        if (file.size > MAX_UPLOAD_BYTES) {
            showToast('Image is too large (max 15MB)', true);
            return;
        }
        Store.compressImage(file).then(function (result) {
            currentImage = result;
            showPreview(result.dataUrl);
        }).catch(function () {
            showToast('Could not process that image', true);
        });
    }

    function wireUpload() {
        var zone = $('upload-zone');
        var input = $('screenshot-input');
        var removeBtn = $('remove-screenshot');

        if (zone && input) {
            zone.addEventListener('click', function () { input.click(); });
        }
        if (input) {
            input.addEventListener('change', function () {
                handleFile(input.files && input.files[0]);
                input.value = '';
            });
        }
        if (zone) {
            zone.addEventListener('dragover', function (e) {
                e.preventDefault();
                zone.classList.add('dragover');
            });
            zone.addEventListener('dragleave', function () {
                zone.classList.remove('dragover');
            });
            zone.addEventListener('drop', function (e) {
                e.preventDefault();
                zone.classList.remove('dragover');
                var files = e.dataTransfer && e.dataTransfer.files;
                handleFile(files && files[0]);
            });
        }
        if (removeBtn) {
            removeBtn.addEventListener('click', clearPreview);
        }

        // Paste anywhere on the document.
        document.addEventListener('paste', function (e) {
            var items = e.clipboardData && e.clipboardData.items;
            if (!items) return;
            for (var i = 0; i < items.length; i++) {
                if (items[i].type && items[i].type.indexOf('image/') === 0) {
                    var file = items[i].getAsFile();
                    if (file) {
                        handleFile(file);
                        return;
                    }
                }
            }
        });
    }

    // ============================================
    // Analyze
    // ============================================

    function setStatus(text, cls) {
        var el = $('analysis-status');
        if (!el) return;
        el.textContent = text || '';
        el.className = 'analysis-status' + (cls ? ' ' + cls : '');
    }

    function populateForm(result) {
        $('field-domain').value = result.domain || '';
        renderSkillOptions($('field-domain'), $('field-skill'), result.domain, result.skill);
        var sourceSel = $('field-source');
        if (T.isValidSource(result.source)) {
            sourceSel.value = result.source;
        }
        toggleSourceOther($('field-source'), $('source-other-group'));
        $('field-specific-error').value = result.specificError || '';
        $('field-explanation').value = result.explanation || '';
        understanding = result.confidence || '';
        paintUnderstanding($('understanding-toggle'), understanding);
    }

    function wireAnalyze() {
        var btn = $('analyze-btn');
        if (!btn) return;
        btn.addEventListener('click', function () {
            var apiKey = getApiKey();
            if (!apiKey) {
                refreshAnalyzeGate();
                return;
            }
            if (!currentImage) {
                showToast('Upload a screenshot first', true);
                return;
            }
            setStatus('Analyzing...', 'status-analyzing');
            btn.disabled = true;
            AITagger.analyze(currentImage, { provider: selectedModel(), apiKey: apiKey })
                .then(function (result) {
                    populateForm(result);
                    setStatus('Fields populated. Review and save.', 'status-ready');
                })
                .catch(function (err) {
                    var msg = (err && err.message) || 'AI analysis failed';
                    if (/\b(401|403)\b/.test(msg) || /api key|unauthor|forbidden/i.test(msg)) {
                        msg += ' - check your API key in Settings.';
                    }
                    setStatus(msg, 'status-error');
                    showToast(msg, true);
                })
                .then(function () {
                    refreshAnalyzeGate();
                });
        });
    }

    // ============================================
    // Source "Other" reveal
    // ============================================

    function toggleSourceOther(sourceSel, group) {
        if (!sourceSel || !group) return;
        group.classList.toggle('hidden', sourceSel.value !== 'Other');
    }

    // ============================================
    // Save
    // ============================================

    function readForm() {
        var domain = $('field-domain').value;
        var skill = $('field-skill').value;
        var source = $('field-source').value;
        return {
            domain: domain,
            skill: skill,
            source: source,
            sourceOther: source === 'Other' ? ($('field-source-other').value || '').trim() : '',
            specificError: ($('field-specific-error').value || '').trim(),
            explanation: ($('field-explanation').value || '').trim(),
            whyMissed: $('field-why-missed').value,
            understanding: understanding,
            notes: ($('field-notes').value || '').trim()
        };
    }

    function resetForm() {
        $('field-domain').value = '';
        renderSkillOptions($('field-domain'), $('field-skill'), '', '');
        $('field-source').value = '';
        toggleSourceOther($('field-source'), $('source-other-group'));
        $('field-source-other').value = '';
        $('field-specific-error').value = '';
        $('field-explanation').value = '';
        $('field-why-missed').value = '';
        $('field-notes').value = '';
        understanding = '';
        paintUnderstanding($('understanding-toggle'), '');
        setStatus('', '');
        clearPreview();
    }

    async function resolveImageUrl() {
        if (!currentImage) return '';
        // Prefer a Supabase Storage URL; fall back to the base64 dataUrl.
        var uploaded = null;
        try {
            uploaded = await SupabaseSync.uploadImage(currentImage.blob);
        } catch (e) {
            uploaded = null;
        }
        if (uploaded) return uploaded;
        return currentImage.dataUrl || '';
    }

    async function saveQuestion() {
        var form = readForm();
        if (!form.domain) {
            showToast('Pick a domain before saving', true);
            return;
        }
        var imageUrl = await resolveImageUrl();
        var ts = nowIso();
        var question = {
            id: crypto.randomUUID(),
            date: todayLocalDate(),
            domain: form.domain,
            skill: form.skill,
            source: form.source,
            sourceOther: form.sourceOther,
            whyMissed: form.whyMissed,
            specificError: form.specificError,
            explanation: form.explanation,
            understanding: form.understanding,
            notes: form.notes,
            imageUrl: imageUrl,
            aiModelUsed: selectedModel(),
            createdAt: ts,
            updatedAt: ts
        };

        Store.upsert(question);
        var cloudOk = false;
        try {
            cloudOk = await SupabaseSync.saveWrongQuestion(question);
        } catch (e) {
            cloudOk = false;
        }
        if (SupabaseSync.isEnabled() && !cloudOk) {
            showToast('Saved locally, cloud sync unavailable', true);
        } else {
            showToast('Saved');
        }
        resetForm();
        renderAll();
    }

    // ============================================
    // Rendering
    // ============================================

    function isThisWeek(dateStr) {
        if (!dateStr) return false;
        var d = new Date(dateStr + 'T00:00:00');
        if (isNaN(d.getTime())) return false;
        var now = new Date();
        var start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        start.setDate(start.getDate() - 6); // last 7 days inclusive
        return d >= start;
    }

    function sortedQuestions() {
        var all = Store.getAll().slice();
        all.sort(function (a, b) {
            var ta = Date.parse(a.createdAt) || 0;
            var tb = Date.parse(b.createdAt) || 0;
            return tb - ta; // newest first
        });
        return all;
    }

    function renderFilters() {
        var container = $('filter-buttons');
        if (!container) return;
        // Remove any domain buttons beyond the first two (All / This Week), then rebuild.
        container.innerHTML = '';
        var base = [{ filter: 'all', label: 'All' }, { filter: 'week', label: 'This Week' }];
        base.forEach(function (b) {
            container.appendChild(makeFilterBtn(b.filter, b.label));
        });
        T.domainList().forEach(function (domain) {
            container.appendChild(makeFilterBtn('domain:' + domain, domain));
        });
    }

    function makeFilterBtn(filter, label) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'filter-btn' + (filter === currentFilter ? ' active' : '');
        btn.setAttribute('data-filter', filter);
        btn.textContent = label;
        btn.addEventListener('click', function () {
            currentFilter = filter;
            Array.prototype.forEach.call($('filter-buttons').children, function (c) {
                c.classList.toggle('active', c.getAttribute('data-filter') === filter);
            });
            renderList();
        });
        return btn;
    }

    function applyFilter(questions) {
        if (currentFilter === 'all') return questions;
        if (currentFilter === 'week') {
            return questions.filter(function (q) { return isThisWeek(q.date); });
        }
        if (currentFilter.indexOf('domain:') === 0) {
            var domain = currentFilter.slice('domain:'.length);
            return questions.filter(function (q) { return q.domain === domain; });
        }
        return questions;
    }

    function escapeText(s) {
        var div = document.createElement('div');
        div.textContent = s == null ? '' : String(s);
        return div.innerHTML;
    }

    function renderList() {
        var list = $('questions-list');
        if (!list) return;
        var questions = applyFilter(sortedQuestions());
        if (questions.length === 0) {
            list.innerHTML = '<div class="empty-state">No questions match this filter</div>';
            return;
        }
        list.innerHTML = '';
        questions.forEach(function (q) {
            list.appendChild(renderCard(q));
        });
    }

    function renderCard(q) {
        var card = document.createElement('div');
        card.className = 'question-card';

        var thumb = document.createElement('div');
        if (q.imageUrl) {
            thumb.className = 'question-thumb';
            var img = document.createElement('img');
            img.src = q.imageUrl;
            img.alt = 'Question screenshot';
            thumb.appendChild(img);
        } else {
            thumb.className = 'question-thumb no-image';
            thumb.textContent = '-'; // neutral placeholder, not a broken <img>
        }
        card.appendChild(thumb);

        var info = document.createElement('div');
        info.className = 'question-info';

        var meta = document.createElement('div');
        meta.className = 'question-meta';
        var domainTag = '<span class="question-domain-tag">' + escapeText(q.domain || 'Untagged') + '</span>';
        var skillTag = q.skill ? '<span class="question-skill-tag">' + escapeText(q.skill) + '</span>' : '';
        var understandingTag = q.understanding
            ? '<span class="understanding-tag ' + escapeText(q.understanding) + '">' + escapeText(q.understanding) + '</span>'
            : '';
        var dateTag = '<span class="question-date">' + escapeText(q.date || '') + '</span>';
        meta.innerHTML = domainTag + skillTag + understandingTag + dateTag;
        info.appendChild(meta);

        if (q.specificError) {
            var err = document.createElement('div');
            err.className = 'question-error';
            err.textContent = q.specificError;
            info.appendChild(err);
        }
        if (q.explanation) {
            var notes = document.createElement('div');
            notes.className = 'question-notes';
            notes.textContent = q.explanation;
            info.appendChild(notes);
        }
        var sourceText = q.source === 'Other' && q.sourceOther ? q.sourceOther : q.source;
        if (sourceText) {
            var src = document.createElement('div');
            src.className = 'question-source';
            src.textContent = 'Source: ' + sourceText;
            info.appendChild(src);
        }
        card.appendChild(info);

        var actions = document.createElement('div');
        actions.className = 'question-actions';
        var editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'question-action-btn';
        editBtn.textContent = 'Edit';
        editBtn.addEventListener('click', function () { openEditModal(q.id); });
        var delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'question-action-btn delete';
        delBtn.textContent = 'Delete';
        delBtn.addEventListener('click', function () { deleteQuestion(q.id); });
        actions.appendChild(editBtn);
        actions.appendChild(delBtn);
        card.appendChild(actions);

        return card;
    }

    // ============================================
    // Pie chart (domain split)
    // ============================================

    var DOMAIN_COLORS = ['#22c55e', '#3b82f6', '#a855f7', '#f59e0b'];

    function domainColorMap() {
        var map = {};
        T.domainList().forEach(function (d, i) {
            map[d] = DOMAIN_COLORS[i % DOMAIN_COLORS.length];
        });
        return map;
    }

    function renderHomePie() {
        var canvas = $('home-pie-chart');
        if (!canvas || !canvas.getContext) return;
        var ctx = canvas.getContext('2d');
        var centerX = canvas.width / 2;
        var centerY = canvas.height / 2;
        var radius = Math.min(centerX, centerY) - 10;

        var counts = {};
        var total = 0;
        Store.getAll().forEach(function (q) {
            if (!q.domain) return;
            counts[q.domain] = (counts[q.domain] || 0) + 1;
            total++;
        });

        var colors = domainColorMap();
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        if (total === 0) {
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
            Object.keys(counts).forEach(function (domain) {
                var count = counts[domain];
                var sliceAngle = (count / total) * 2 * Math.PI;
                var endAngle = startAngle + sliceAngle;
                ctx.beginPath();
                ctx.moveTo(centerX, centerY);
                ctx.arc(centerX, centerY, radius, startAngle, endAngle);
                ctx.closePath();
                ctx.fillStyle = colors[domain] || '#64748b';
                ctx.fill();
                slices.push({ label: domain, count: count, startAngle: startAngle, endAngle: endAngle });
                startAngle = endAngle;
            });
            canvas.slices = slices;
        }

        setupPieChartHover(canvas, centerX, centerY, radius);
        renderPieLegend($('home-pie-legend'), counts, colors);
    }

    function renderPieLegend(container, counts, colors) {
        if (!container) return;
        container.innerHTML = '';
        T.domainList().forEach(function (domain) {
            var count = counts[domain] || 0;
            if (count === 0) return;
            var row = document.createElement('div');
            row.className = 'pie-legend-item';
            var sw = document.createElement('span');
            sw.className = 'pie-legend-swatch';
            sw.style.background = colors[domain] || '#64748b';
            var label = document.createElement('span');
            label.textContent = domain;
            var c = document.createElement('span');
            c.className = 'pie-legend-count';
            c.textContent = count;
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
    // Edit / delete modal
    // ============================================

    function openEditModal(id) {
        var q = Store.getAll().filter(function (x) { return x.id === id; })[0];
        if (!q) return;
        $('edit-id').value = q.id;
        $('edit-domain').value = q.domain || '';
        renderSkillOptions($('edit-domain'), $('edit-skill'), q.domain, q.skill);
        var editSource = $('edit-source');
        editSource.value = T.isValidSource(q.source) ? q.source : '';
        toggleSourceOther(editSource, $('edit-source-other-group'));
        $('edit-source-other').value = q.sourceOther || '';
        $('edit-specific-error').value = q.specificError || '';
        $('edit-explanation').value = q.explanation || '';
        $('edit-why-missed').value = q.whyMissed || '';
        $('edit-notes').value = q.notes || '';
        editUnderstanding = q.understanding || '';
        paintUnderstanding($('edit-understanding-toggle'), editUnderstanding);
        $('edit-modal').classList.remove('hidden');
    }

    function closeEditModal() {
        $('edit-modal').classList.add('hidden');
    }

    async function saveEdit() {
        var id = $('edit-id').value;
        var existing = Store.getAll().filter(function (x) { return x.id === id; })[0];
        if (!existing) { closeEditModal(); return; }
        var source = $('edit-source').value;
        var updated = Object.assign({}, existing, {
            domain: $('edit-domain').value,
            skill: $('edit-skill').value,
            source: source,
            sourceOther: source === 'Other' ? ($('edit-source-other').value || '').trim() : '',
            specificError: ($('edit-specific-error').value || '').trim(),
            explanation: ($('edit-explanation').value || '').trim(),
            whyMissed: $('edit-why-missed').value,
            understanding: editUnderstanding,
            notes: ($('edit-notes').value || '').trim(),
            updatedAt: nowIso()
        });
        Store.upsert(updated);
        try {
            await SupabaseSync.saveWrongQuestion(updated);
        } catch (e) { /* non-fatal; local write already done */ }
        closeEditModal();
        showToast('Updated');
        renderAll();
    }

    async function deleteQuestion(id) {
        Store.remove(id);
        try {
            await SupabaseSync.deleteWrongQuestion(id);
        } catch (e) { /* non-fatal */ }
        closeEditModal();
        showToast('Deleted');
        renderAll();
    }

    function wireEditModal() {
        var editDomain = $('edit-domain');
        if (editDomain) {
            editDomain.addEventListener('change', function () {
                renderSkillOptions(editDomain, $('edit-skill'), editDomain.value, '');
            });
        }
        var editSource = $('edit-source');
        if (editSource) {
            editSource.addEventListener('change', function () {
                toggleSourceOther(editSource, $('edit-source-other-group'));
            });
        }
        wireUnderstanding($('edit-understanding-toggle'),
            function () { return editUnderstanding; },
            function (v) { editUnderstanding = v; });
        $('edit-modal-close').addEventListener('click', closeEditModal);
        $('edit-cancel').addEventListener('click', closeEditModal);
        $('edit-save').addEventListener('click', function () {
            saveEdit().catch(function () { showToast('Could not save changes', true); });
        });
        $('edit-delete').addEventListener('click', function () {
            var id = $('edit-id').value;
            deleteQuestion(id).catch(function () { showToast('Could not delete', true); });
        });
        $('edit-modal').addEventListener('click', function (e) {
            if (e.target === $('edit-modal')) closeEditModal();
        });
    }

    function renderAll() {
        renderFilters();
        renderList();
        renderHomePie();
    }

    // ============================================
    // Cloud reconciliation on load
    // ============================================

    async function reconcileFromCloud() {
        if (!SupabaseSync.isEnabled()) return;
        try {
            var remote = await SupabaseSync.loadAllWrongQuestions();
            var merged = Store.mergeById(Store.getAll(), remote || []);
            // Persist merged set back to localStorage via upsert loop.
            merged.forEach(function (q) { Store.upsert(q); });
            renderAll();
        } catch (e) {
            showToast('Could not reach cloud sync', true);
        }
    }

    // ============================================
    // Init
    // ============================================

    function init() {
        // Populate static selects.
        fillSelect($('field-domain'), T.domainList(), 'Select a domain...');
        fillSelect($('field-source'), T.SOURCES, 'Select a source...');
        fillSelect($('field-why-missed'), T.WHY_MISSED, 'Select a reason...');
        fillSelect($('edit-domain'), T.domainList(), 'Select a domain...');
        fillSelect($('edit-source'), T.SOURCES, 'Select a source...');
        fillSelect($('edit-why-missed'), T.WHY_MISSED, 'Select a reason...');

        renderSkillOptions($('field-domain'), $('field-skill'), '', '');
        renderSkillOptions($('edit-domain'), $('edit-skill'), '', '');

        // Domain change -> repopulate skills + clear selection.
        $('field-domain').addEventListener('change', function () {
            renderSkillOptions($('field-domain'), $('field-skill'), $('field-domain').value, '');
        });
        $('field-source').addEventListener('change', function () {
            toggleSourceOther($('field-source'), $('source-other-group'));
        });

        wireUnderstanding($('understanding-toggle'),
            function () { return understanding; },
            function (v) { understanding = v; });

        wireModelToggle();
        wireUpload();
        wireAnalyze();
        wireEditModal();
        refreshAnalyzeGate();

        $('save-question-btn').addEventListener('click', function () {
            saveQuestion().catch(function () { showToast('Could not save question', true); });
        });

        // Render local first, then reconcile from cloud.
        renderAll();
        reconcileFromCloud();
    }

    document.addEventListener('DOMContentLoaded', function () {
        try {
            init();
        } catch (e) {
            // Never let the controller throw uncaught.
            showToast('Something went wrong loading the page', true);
        }
    });
})();
