// ============================================
// app-settings.js - controller for settings.html
// Consumes window.Store, window.SupabaseSync.
// ============================================

(function () {
    'use strict';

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
    // API key (never logged)
    // ============================================

    function wireApiKey() {
        var input = $('api-key-input');
        var btn = $('save-api-key');
        if (!input || !btn) return;
        // Prefill with existing value so the user sees a key is set (value only, never logged).
        input.value = localStorage.getItem('sat_rw_api_key') || '';
        btn.addEventListener('click', function () {
            var key = (input.value || '').trim();
            if (!key) {
                localStorage.removeItem('sat_rw_api_key');
                showToast('API key cleared');
                return;
            }
            localStorage.setItem('sat_rw_api_key', key);
            showToast('API key saved');
        });
    }

    // ============================================
    // Default model toggle
    // ============================================

    function wireDefaultModel() {
        var toggle = $('default-model-toggle');
        if (!toggle) return;
        var current = localStorage.getItem('sat_rw_default_model') || 'gemini';
        Array.prototype.forEach.call(toggle.querySelectorAll('.model-btn'), function (b) {
            b.classList.toggle('active', b.getAttribute('data-model') === current);
        });
        toggle.addEventListener('click', function (e) {
            var btn = e.target.closest('.model-btn');
            if (!btn) return;
            var model = btn.getAttribute('data-model');
            Array.prototype.forEach.call(toggle.querySelectorAll('.model-btn'), function (b) {
                b.classList.toggle('active', b === btn);
            });
            localStorage.setItem('sat_rw_default_model', model);
            showToast('Default model set to ' + (model === 'openai' ? 'GPT-4.1 mini' : 'Gemini'));
        });
    }

    // ============================================
    // Supabase status (read-only)
    // ============================================

    function renderSyncStatus() {
        var el = $('sync-status');
        if (!el) return;
        if (SupabaseSync.isEnabled()) {
            el.textContent = 'Cloud sync enabled';
            el.className = 'sync-status enabled';
        } else {
            el.textContent = 'localStorage-only mode';
            el.className = 'sync-status local';
        }
    }

    // ============================================
    // Export / import / reset
    // ============================================

    function wireExport() {
        var btn = $('export-btn');
        if (!btn) return;
        btn.addEventListener('click', function () {
            try {
                var json = Store.exportJson();
                var blob = new Blob([json], { type: 'application/json' });
                var url = URL.createObjectURL(blob);
                var a = document.createElement('a');
                a.href = url;
                a.download = 'sat-rw-backup-' + new Date().toISOString().slice(0, 10) + '.json';
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                URL.revokeObjectURL(url);
                showToast('Backup exported');
            } catch (e) {
                showToast('Export failed', true);
            }
        });
    }

    function wireImport() {
        var input = $('import-input');
        if (!input) return;
        input.addEventListener('change', function () {
            var file = input.files && input.files[0];
            input.value = '';
            if (!file) return;
            var reader = new FileReader();
            reader.onload = function () {
                try {
                    var parsed = JSON.parse(String(reader.result));
                    Store.importJson(parsed); // validates shape, re-sanitizes, merges via mergeById
                    showToast('Backup imported');
                } catch (e) {
                    showToast('Invalid backup file', true);
                }
            };
            reader.onerror = function () {
                showToast('Invalid backup file', true);
            };
            reader.readAsText(file);
        });
    }

    function wireReset() {
        var btn = $('reset-btn');
        if (!btn) return;
        btn.addEventListener('click', function () {
            if (!window.confirm('Clear all locally stored questions and settings? Cloud rows are not touched.')) {
                return;
            }
            try {
                Store.clear();
                localStorage.removeItem('sat_rw_api_key');
                localStorage.removeItem('sat_rw_default_model');
                var input = $('api-key-input');
                if (input) input.value = '';
                wireDefaultModelPaint();
                showToast('Local data reset');
            } catch (e) {
                showToast('Reset failed', true);
            }
        });
    }

    // Re-paint default-model toggle after a reset (back to Gemini default).
    function wireDefaultModelPaint() {
        var toggle = $('default-model-toggle');
        if (!toggle) return;
        var current = localStorage.getItem('sat_rw_default_model') || 'gemini';
        Array.prototype.forEach.call(toggle.querySelectorAll('.model-btn'), function (b) {
            b.classList.toggle('active', b.getAttribute('data-model') === current);
        });
    }

    document.addEventListener('DOMContentLoaded', function () {
        try {
            wireApiKey();
            wireDefaultModel();
            renderSyncStatus();
            wireExport();
            wireImport();
            wireReset();
        } catch (e) {
            showToast('Something went wrong loading settings', true);
        }
    });
})();
