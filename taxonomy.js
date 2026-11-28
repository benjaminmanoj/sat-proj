// ============================================
// SAT R&W Taxonomy - Single Source of Truth
// ============================================
// Every dropdown, validator, and the AI prompt derive from these constants,
// so the labels can never drift apart. Do not duplicate labels elsewhere.

window.SATTaxonomy = {
    DOMAINS: {
        "Information and Ideas": [
            "Central Ideas and Details",
            "Command of Evidence (Textual)",
            "Command of Evidence (Quantitative)",
            "Inferences"
        ],
        "Craft and Structure": [
            "Words in Context",
            "Text Structure and Purpose",
            "Cross-Text Connections"
        ],
        "Expression of Ideas": [
            "Rhetorical Synthesis",
            "Transitions"
        ],
        "Standard English Conventions": [
            "Boundaries",
            "Form, Structure, and Sense"
        ]
    },
    SOURCES: [
        "Bluebook (Official Practice Test)",
        "Student Question Bank (SQB)",
        "My Practice / College Board",
        "Khan Academy (Official SAT Prep)",
        "UWorld College Prep",
        "OnePrep",
        "EdisonOS",
        "LearnQ.ai",
        "Princeton Review",
        "PrepScholar",
        "Kaplan",
        "Barron's",
        "The Test Advantage",
        "Other",
        "Unknown"
    ],
    WHY_MISSED: [
        "Didn't understand the question",
        "Vocabulary gap",
        "Misread / careless error",
        "Ran out of time",
        "Narrowed to two, picked wrong",
        "Didn't know the rule/concept",
        "Other"
    ],
    UNDERSTANDING: ["get-it", "kinda", "lost"], // labels in UI: "Get it now" / "Kinda" / "Still lost"
    GEMINI_MODEL: "gemini-2.0-flash",           // single source of truth for the default Gemini model (v1 endpoint)
    OPENAI_MODEL: "gpt-4.1-mini"                 // single source of truth for the OpenAI model (vision-capable, cost-efficient; gpt-4o is being retired)
};

// ============================================
// Helpers
// ============================================

SATTaxonomy.domainList = function domainList() {
    return Object.keys(SATTaxonomy.DOMAINS);
};

SATTaxonomy.skillsFor = function skillsFor(domain) {
    return SATTaxonomy.DOMAINS[domain] || [];
};

SATTaxonomy.isValidDomain = function isValidDomain(domain) {
    return Object.prototype.hasOwnProperty.call(SATTaxonomy.DOMAINS, domain);
};

SATTaxonomy.isValidSkill = function isValidSkill(domain, skill) {
    return SATTaxonomy.skillsFor(domain).indexOf(skill) !== -1;
};

SATTaxonomy.isValidSource = function isValidSource(source) {
    return SATTaxonomy.SOURCES.indexOf(source) !== -1;
};
