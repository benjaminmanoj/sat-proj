// ============================================
// Store - localStorage model, reconcile, export/import, image compression
// ============================================
// Depends on window.SATTaxonomy for re-sanitization on import.

(function () {
    'use strict';

    const STORAGE_KEY = 'sat_rw_data';
    const MAX_EDGE = 1600;

    // ============================================
    // Model
    // ============================================

    function emptyModel() {
        return { version: 1, wrongQuestions: [] };
    }

    function read() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) return emptyModel();
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.wrongQuestions)) {
                return emptyModel();
            }
            return { version: 1, wrongQuestions: parsed.wrongQuestions };
        } catch (e) {
            console.warn('Failed to read store, starting fresh:', e);
            return emptyModel();
        }
    }

    function write(model) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(model));
    }

    function getAll() {
        return read().wrongQuestions;
    }

    function upsert(q) {
        const model = read();
        const idx = model.wrongQuestions.findIndex(function (x) { return x.id === q.id; });
        if (idx === -1) {
            model.wrongQuestions.push(q);
        } else {
            model.wrongQuestions[idx] = q;
        }
        write(model);
        return q;
    }

    function remove(id) {
        const model = read();
        model.wrongQuestions = model.wrongQuestions.filter(function (x) { return x.id !== id; });
        write(model);
    }

    function clear() {
        write(emptyModel());
    }

    // ============================================
    // Pure helpers
    // ============================================

    // Scale so the longest edge is <= maxEdge, preserving aspect ratio.
    function scaledDimensions(w, h, maxEdge) {
        if (w <= maxEdge && h <= maxEdge) {
            return { width: w, height: h };
        }
        const scale = maxEdge / Math.max(w, h);
        return {
            width: Math.round(w * scale),
            height: Math.round(h * scale)
        };
    }

    // Union by id, newer updatedAt wins. Pure: does not touch storage.
    function mergeById(localArr, remoteArr) {
        const byId = {};
        const order = [];

        function consider(q) {
            if (!q || typeof q.id === 'undefined' || q.id === null) return;
            const existing = byId[q.id];
            if (!existing) {
                byId[q.id] = q;
                order.push(q.id);
                return;
            }
            const a = Date.parse(existing.updatedAt) || 0;
            const b = Date.parse(q.updatedAt) || 0;
            if (b >= a) {
                byId[q.id] = q;
            }
        }

        (localArr || []).forEach(consider);
        (remoteArr || []).forEach(consider);

        return order.map(function (id) { return byId[id]; });
    }

    // ============================================
    // Image compression
    // ============================================

    // Returns a resolved object (never a bare Blob or bare string):
    // { blob, dataUrl, base64, mimeType, width, height }
    function compressImage(file) {
        return new Promise(function (resolve, reject) {
            const img = new Image();
            const objectUrl = URL.createObjectURL(file);

            img.onload = function () {
                URL.revokeObjectURL(objectUrl);
                const dims = scaledDimensions(img.naturalWidth, img.naturalHeight, MAX_EDGE);
                const canvas = document.createElement('canvas');
                canvas.width = dims.width;
                canvas.height = dims.height;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, dims.width, dims.height);

                canvas.toBlob(function (blob) {
                    if (!blob) {
                        reject(new Error('Image compression failed'));
                        return;
                    }
                    const reader = new FileReader();
                    reader.onload = function () {
                        const dataUrl = reader.result;
                        const base64 = String(dataUrl).split(',')[1] || '';
                        resolve({
                            blob: blob,
                            dataUrl: dataUrl,
                            base64: base64,
                            mimeType: 'image/jpeg',
                            width: dims.width,
                            height: dims.height
                        });
                    };
                    reader.onerror = function () {
                        reject(new Error('Image compression failed'));
                    };
                    reader.readAsDataURL(blob);
                }, 'image/jpeg', 0.8);
            };

            img.onerror = function () {
                URL.revokeObjectURL(objectUrl);
                reject(new Error('Image compression failed'));
            };

            img.src = objectUrl;
        });
    }

    // ============================================
    // Export / Import
    // ============================================

    function exportJson() {
        return JSON.stringify(read(), null, 2);
    }

    // Re-sanitize a single question through the taxonomy validators.
    function sanitizeQuestion(q) {
        const T = window.SATTaxonomy;
        const out = Object.assign({}, q);

        if (!T || !T.isValidDomain(out.domain)) {
            out.domain = '';
        }
        if (!out.domain || !T || !T.isValidSkill(out.domain, out.skill)) {
            out.skill = '';
        }
        if (!T || !T.isValidSource(out.source)) {
            out.source = 'Unknown';
        }
        return out;
    }

    // Validate { version:Number, wrongQuestions:Array }, re-sanitize each
    // question, merge via mergeById. Never destructive. Returns merged array.
    function importJson(parsed) {
        if (!parsed || typeof parsed.version !== 'number' || !Array.isArray(parsed.wrongQuestions)) {
            throw new Error('Invalid backup file');
        }
        const incoming = parsed.wrongQuestions.map(sanitizeQuestion);
        const merged = mergeById(read().wrongQuestions, incoming);
        write({ version: 1, wrongQuestions: merged });
        return merged;
    }

    // ============================================
    // Export
    // ============================================

    window.Store = {
        getAll: getAll,
        upsert: upsert,
        remove: remove,
        clear: clear,
        scaledDimensions: scaledDimensions,
        compressImage: compressImage,
        mergeById: mergeById,
        exportJson: exportJson,
        importJson: importJson
    };
})();
