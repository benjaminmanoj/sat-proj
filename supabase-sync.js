// ============================================
// Supabase Sync - SAT R&W wrong_questions + image storage
// ============================================

// Get credentials from config.js or localStorage fallback
function getSupabaseUrl() {
    return window.APP_CONFIG?.SUPABASE_URL || localStorage.getItem('supabase_url') || '';
}

function getSupabaseKey() {
    // SUPABASE_KEY is the current publishable key (sb_publishable_...).
    // SUPABASE_ANON_KEY is the legacy name, still accepted for older config.js files.
    return window.APP_CONFIG?.SUPABASE_KEY
        || window.APP_CONFIG?.SUPABASE_ANON_KEY
        || localStorage.getItem('supabase_key')
        || '';
}

const USER_ID = 'default_user';

let supabaseClient = null;
let syncEnabled = false;

// ============================================
// Setup
// ============================================

function initSupabase(url, key) {
    const finalUrl = url || getSupabaseUrl();
    const finalKey = key || getSupabaseKey();

    if (!finalUrl || !finalKey) {
        console.log('Supabase not configured, using localStorage only');
        return false;
    }

    if (typeof supabase !== 'undefined') {
        supabaseClient = supabase.createClient(finalUrl, finalKey);
        syncEnabled = true;
        console.log('Supabase sync enabled');
        return true;
    }

    console.warn('Supabase library not loaded');
    return false;
}

function configureSupabase(url, key) {
    if (!window.APP_CONFIG?.SUPABASE_URL) {
        localStorage.setItem('supabase_url', url);
    }
    if (!window.APP_CONFIG?.SUPABASE_KEY && !window.APP_CONFIG?.SUPABASE_ANON_KEY) {
        localStorage.setItem('supabase_key', key);
    }
    return initSupabase(url, key);
}

function isSupabaseEnabled() {
    return syncEnabled && supabaseClient !== null;
}

// ============================================
// Wrong Questions Operations
// ============================================

async function loadAllWrongQuestions() {
    if (!isSupabaseEnabled()) return [];

    try {
        const { data, error } = await supabaseClient
            .from('wrong_questions')
            .select('*')
            .eq('user_id', USER_ID)
            .order('created_at', { ascending: false });

        if (error) throw error;

        return (data || []).map(row => ({
            id: row.id,
            date: row.date_logged,
            domain: row.domain,
            skill: row.skill,
            source: row.source,
            sourceOther: row.source_other,
            whyMissed: row.why_missed,
            specificError: row.specific_error,
            explanation: row.explanation,
            understanding: row.understanding,
            notes: row.notes,
            imageUrl: row.image_url,
            aiModelUsed: row.ai_model_used,
            createdAt: row.created_at,
            updatedAt: row.updated_at
        }));
    } catch (e) {
        console.error('Failed to load all wrong questions:', e);
        return [];
    }
}

async function saveWrongQuestion(question) {
    if (!isSupabaseEnabled()) return false;

    try {
        const { error } = await supabaseClient
            .from('wrong_questions')
            .upsert({
                id: question.id,
                user_id: USER_ID,
                date_logged: question.date,
                domain: question.domain,
                skill: question.skill,
                source: question.source,
                source_other: question.sourceOther,
                why_missed: question.whyMissed,
                specific_error: question.specificError,
                explanation: question.explanation,
                understanding: question.understanding,
                notes: question.notes,
                image_url: question.imageUrl,
                ai_model_used: question.aiModelUsed
            }, { onConflict: 'id' });

        if (error) throw error;
        return true;
    } catch (e) {
        console.error('Failed to save wrong question:', e);
        return false;
    }
}

async function deleteWrongQuestion(questionId) {
    if (!isSupabaseEnabled()) return false;

    try {
        const { error } = await supabaseClient
            .from('wrong_questions')
            .delete()
            .eq('id', questionId);

        if (error) throw error;
        return true;
    } catch (e) {
        console.error('Failed to delete wrong question:', e);
        return false;
    }
}

// ============================================
// Image Storage Operations
// ============================================

// Takes a Blob (from canvas.toBlob). A Blob has no .name, so the extension is
// derived from its MIME type -- do NOT use file.name.split('.') here.
async function uploadImage(blob) {
    if (!isSupabaseEnabled()) return null;

    try {
        const ext = (blob.type && blob.type.split('/')[1]) || 'jpg'; // "image/jpeg" -> "jpeg"
        const filename = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const path = `questions/${filename}`;

        const { error } = await supabaseClient.storage
            .from('question-images')
            .upload(path, blob, {
                cacheControl: '3600',
                upsert: false
            });

        if (error) throw error;

        return supabaseClient.storage
            .from('question-images')
            .getPublicUrl(path).data.publicUrl;
    } catch (e) {
        console.warn('Image upload failed, falling back to base64:', e);
        return null; // caller stores the base64 data URL instead
    }
}

async function deleteImage(imageUrl) {
    if (!isSupabaseEnabled() || !imageUrl) return false;

    try {
        const urlParts = imageUrl.split('/question-images/');
        if (urlParts.length < 2) return false;

        const filePath = urlParts[1];
        const { error } = await supabaseClient.storage
            .from('question-images')
            .remove([filePath]);

        if (error) throw error;
        return true;
    } catch (e) {
        console.error('Failed to delete image:', e);
        return false;
    }
}

// ============================================
// Export
// ============================================

window.SupabaseSync = {
    init: initSupabase,
    configure: configureSupabase,
    isEnabled: isSupabaseEnabled,
    loadAllWrongQuestions,
    saveWrongQuestion,
    deleteWrongQuestion,
    uploadImage,
    deleteImage
};

// Auto-init on load
document.addEventListener('DOMContentLoaded', () => {
    const url = window.APP_CONFIG?.SUPABASE_URL || localStorage.getItem('supabase_url');
    const key = window.APP_CONFIG?.SUPABASE_KEY || window.APP_CONFIG?.SUPABASE_ANON_KEY || localStorage.getItem('supabase_key');
    if (url && key) {
        initSupabase(url, key);
    }
});
