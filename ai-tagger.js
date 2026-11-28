// ============================================
// AI Tagger - vision-model request builders + JSON validation
// ============================================
// Exposes window.AITagger.analyze(image, { provider, apiKey }) and AIError.
// `image` is the object returned by Store.compressImage:
//   { blob, dataUrl, base64, mimeType, width, height }
// Gemini uses image.base64 (bare) + image.mimeType; OpenAI uses image.dataUrl.

(function () {
    'use strict';

    const T = window.SATTaxonomy;
    const MAX_TEXT = 2000;

    // Typed error the caller turns into a toast.
    function AIError(message) {
        this.name = 'AIError';
        this.message = message || 'AI request failed';
        this.stack = (new Error(message)).stack;
    }
    AIError.prototype = Object.create(Error.prototype);
    AIError.prototype.constructor = AIError;

    // ============================================
    // Prompt
    // ============================================

    function buildPrompt() {
        const domainLines = Object.keys(T.DOMAINS).map(function (domain) {
            return `- "${domain}": ${T.DOMAINS[domain].map(function (s) { return '"' + s + '"'; }).join(', ')}`;
        }).join('\n');

        const sourceLines = T.SOURCES.map(function (s) { return '"' + s + '"'; }).join(', ');

        return [
            'You are an SAT Reading & Writing question analyst. You are given a screenshot of a question the student answered incorrectly.',
            '',
            'Return ONLY a JSON object with EXACTLY these fields and no prose, no markdown, no extra keys:',
            '{',
            '  "domain": one of the domain labels below,',
            '  "skill": one skill label that belongs to the chosen domain,',
            '  "source": one of the source labels below, or "Unknown",',
            '  "specificError": a short phrase naming the concept/knowledge gap tested (no preamble),',
            '  "explanation": 2-4 sentences on what the question tests and the likely reason it was missed,',
            '  "confidence": one of "get-it", "kinda", "lost"',
            '}',
            '',
            'DOMAINS and their allowed skills (pick a domain and a skill that belongs to it):',
            domainLines,
            '',
            'SOURCE labels (choose exactly one):',
            sourceLines,
            '',
            'SOURCE inference: This is a screenshot with no URL metadata. Infer the source ONLY from visible text, URLs, logos, watermarks, or UI styling in the image. If you cannot identify it with reasonable confidence, return "Unknown".',
            '',
            'Do NOT include a source_other field. Return ONLY the JSON object.'
        ].join('\n');
    }

    // ============================================
    // Per-provider request builders
    // ============================================

    async function callGemini(image, apiKey) {
        const url = 'https://generativelanguage.googleapis.com/v1/models/' + T.GEMINI_MODEL + ':generateContent?key=' + apiKey;
        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                contents: [
                    {
                        parts: [
                            { text: buildPrompt() },
                            {
                                inline_data: {
                                    mime_type: image.mimeType,
                                    data: image.base64
                                }
                            }
                        ]
                    }
                ],
                generationConfig: {
                    temperature: 0.1,
                    maxOutputTokens: 1024
                }
            })
        });

        if (!response.ok) {
            const error = await response.json().catch(function () { return {}; });
            throw new AIError(error.error?.message || 'Gemini request failed');
        }

        const data = await response.json();
        return data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    }

    async function callOpenAI(image, apiKey) {
        const response = await fetch('https://api.openai.com/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + apiKey
            },
            body: JSON.stringify({
                model: T.OPENAI_MODEL,
                messages: [
                    {
                        role: 'user',
                        content: [
                            { type: 'text', text: buildPrompt() },
                            { type: 'image_url', image_url: { url: image.dataUrl } }
                        ]
                    }
                ],
                max_tokens: 500
            })
        });

        if (!response.ok) {
            const error = await response.json().catch(function () { return {}; });
            throw new AIError(error.error?.message || 'OpenAI request failed');
        }

        const data = await response.json();
        return data.choices?.[0]?.message?.content || '';
    }

    // ============================================
    // Parse + validate
    // ============================================

    function capText(value) {
        return String(value == null ? '' : value).trim().slice(0, MAX_TEXT);
    }

    function parseJson(raw) {
        const match = String(raw || '').match(/\{[\s\S]*\}/);
        if (!match) {
            throw new AIError('Could not read AI response');
        }
        let parsed;
        try {
            parsed = JSON.parse(match[0]);
        } catch (e) {
            throw new AIError('Could not read AI response');
        }

        // 1. domain: invalid -> throw
        if (!T.isValidDomain(parsed.domain)) {
            throw new AIError('Could not read AI response');
        }
        const domain = parsed.domain;

        // 2. skill: not in domain -> ''
        const skill = T.isValidSkill(domain, parsed.skill) ? parsed.skill : '';

        // 3. source: invalid -> 'Unknown'
        const source = T.isValidSource(parsed.source) ? parsed.source : 'Unknown';

        // 4. text fields: trim + cap
        const specificError = capText(parsed.specificError);
        const explanation = capText(parsed.explanation);

        // 5. confidence: not in UNDERSTANDING -> 'kinda'
        const confidence = T.UNDERSTANDING.indexOf(parsed.confidence) !== -1 ? parsed.confidence : 'kinda';

        return {
            domain: domain,
            skill: skill,
            source: source,
            specificError: specificError,
            explanation: explanation,
            confidence: confidence
        };
    }

    // ============================================
    // Public API
    // ============================================

    async function analyze(image, options) {
        const opts = options || {};
        const provider = opts.provider;
        const apiKey = opts.apiKey;

        if (!apiKey) {
            throw new AIError('No API key provided');
        }

        let raw;
        if (provider === 'openai') {
            raw = await callOpenAI(image, apiKey);
        } else {
            raw = await callGemini(image, apiKey);
        }

        return parseJson(raw);
    }

    window.AITagger = {
        analyze: analyze,
        parseJson: parseJson,
        AIError: AIError
    };
})();
