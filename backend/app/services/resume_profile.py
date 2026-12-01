import re
from typing import Dict, List

# Curated canonical skill/technology catalog mapped to regex patterns.
# Only skills explicitly matched in the resume text are ever returned.
PROGRAMMING_LANGUAGES: List[tuple[str, str]] = [
    ("Python", r"(?<![a-z0-9_])python(?:\s*3)?(?![a-z0-9_])"),
    ("JavaScript", r"(?<![a-z0-9_])javascript(?![a-z0-9_])"),
    ("TypeScript", r"(?<![a-z0-9_])typescript(?![a-z0-9_])"),
    ("Java", r"(?<![a-z0-9_])java(?![a-z0-9_])"),
    ("C++", r"(?<![a-z0-9_])c\+\+(?![a-z0-9_])"),
    ("C#", r"(?<![a-z0-9_])c#(?![a-z0-9_])"),
    ("Go", r"(?<![a-z0-9_])golang(?![a-z0-9_])|(?:^|[,/|•:\s*`])Go(?=\s*[,/|;\n*`]|$)"),
    ("Rust", r"(?<![a-z0-9_])rust(?![a-z0-9_])"),
    ("SQL", r"(?<![a-z0-9_])sql(?![a-z0-9_])"),
    ("HTML", r"(?<![a-z0-9_])html5?(?![a-z0-9_])"),
    ("CSS", r"(?<![a-z0-9_])css3?(?![a-z0-9_])"),
    ("PHP", r"(?<![a-z0-9_])php(?![a-z0-9_])"),
    ("Ruby", r"(?<![a-z0-9_])ruby(?![a-z0-9_])"),
    ("Swift", r"(?<![a-z0-9_])swift(?![a-z0-9_])"),
    ("Kotlin", r"(?<![a-z0-9_])kotlin(?![a-z0-9_])"),
    ("Scala", r"(?<![a-z0-9_])scala(?![a-z0-9_])"),
    ("Bash", r"(?<![a-z0-9_])(?:bash|shell scripting)(?![a-z0-9_])"),
    ("R", r"(?:^|[,/|•:\s*`])R(?=\s*[,/|;\n*`]|$)"),
    ("C", r"(?<![a-z0-9_])c/c\+\+(?![a-z0-9_])|(?:^|[,/|•:\s*`])C(?=\s*[,/|;\n*`]|$)"),
]

TOOLS_AND_TECHNOLOGIES: List[tuple[str, str]] = [
    ("React", r"(?<![a-z0-9_])react(?:\.?js)?(?![a-z0-9_])"),
    ("Next.js", r"(?<![a-z0-9_])next\.?js(?![a-z0-9_])"),
    ("Angular", r"(?<![a-z0-9_])angular(?![a-z0-9_])"),
    ("Vue.js", r"(?<![a-z0-9_])vue(?:\.?js)?(?![a-z0-9_])"),
    ("Node.js", r"(?<![a-z0-9_])node\.?js(?![a-z0-9_])"),
    ("Express", r"(?<![a-z0-9_])express(?:\.?js)?(?![a-z0-9_])"),
    ("FastAPI", r"(?<![a-z0-9_])fastapi(?![a-z0-9_])"),
    ("Django", r"(?<![a-z0-9_])django(?![a-z0-9_])"),
    ("Flask", r"(?<![a-z0-9_])flask(?![a-z0-9_])"),
    ("Spring Boot", r"(?<![a-z0-9_])spring\s*boot(?![a-z0-9_])"),
    (".NET", r"(?<![a-z0-9_])\.net(?:\s*core)?(?![a-z0-9_])"),
    ("Tailwind CSS", r"(?<![a-z0-9_])tailwind(?:\s*css)?(?![a-z0-9_])"),
    ("PostgreSQL", r"(?<![a-z0-9_])postgres(?:ql)?(?![a-z0-9_])"),
    ("MySQL", r"(?<![a-z0-9_])mysql(?![a-z0-9_])"),
    ("MongoDB", r"(?<![a-z0-9_])mongodb(?![a-z0-9_])"),
    ("Redis", r"(?<![a-z0-9_])redis(?![a-z0-9_])"),
    ("SQLite", r"(?<![a-z0-9_])sqlite(?![a-z0-9_])"),
    ("Docker", r"(?<![a-z0-9_])docker(?![a-z0-9_])"),
    ("Kubernetes", r"(?<![a-z0-9_])kubernetes(?![a-z0-9_])|(?<![a-z0-9_])k8s(?![a-z0-9_])"),
    ("AWS", r"(?<![a-z0-9_])(?:aws|amazon web services)(?![a-z0-9_])"),
    ("GCP", r"(?<![a-z0-9_])(?:gcp|google cloud)(?![a-z0-9_])"),
    ("Azure", r"(?<![a-z0-9_])(?:azure|microsoft azure)(?![a-z0-9_])"),
    ("Terraform", r"(?<![a-z0-9_])terraform(?![a-z0-9_])"),
    ("Linux", r"(?<![a-z0-9_])linux(?![a-z0-9_])"),
    ("Git", r"(?<![a-z0-9_])git(?![a-z0-9_])"),
    ("GitHub", r"(?<![a-z0-9_])github(?![a-z0-9_])"),
    ("CI/CD", r"(?<![a-z0-9_])ci\s*/\s*cd(?![a-z0-9_])"),
    ("GraphQL", r"(?<![a-z0-9_])graphql(?![a-z0-9_])"),
    ("REST API", r"(?<![a-z0-9_])rest(?:ful)?\s*apis?(?![a-z0-9_])"),
    ("Pandas", r"(?<![a-z0-9_])pandas(?![a-z0-9_])"),
    ("NumPy", r"(?<![a-z0-9_])numpy(?![a-z0-9_])"),
    ("Scikit-learn", r"(?<![a-z0-9_])scikit-?learn(?![a-z0-9_])|(?<![a-z0-9_])sklearn(?![a-z0-9_])"),
    ("PyTorch", r"(?<![a-z0-9_])pytorch(?![a-z0-9_])"),
    ("TensorFlow", r"(?<![a-z0-9_])tensorflow(?![a-z0-9_])"),
    ("LangChain", r"(?<![a-z0-9_])langchain(?![a-z0-9_])"),
    ("Spark", r"(?<![a-z0-9_])(?:apache\s+)?pyspark|(?<![a-z0-9_])apache\s+spark(?![a-z0-9_])"),
    ("Kafka", r"(?<![a-z0-9_])(?:apache\s+)?kafka(?![a-z0-9_])"),
    ("Tableau", r"(?<![a-z0-9_])tableau(?![a-z0-9_])"),
    ("Power BI", r"(?<![a-z0-9_])power\s*bi(?![a-z0-9_])"),
    ("Excel", r"(?<![a-z0-9_])(?:ms\s+)?excel(?![a-z0-9_])"),
    ("Figma", r"(?<![a-z0-9_])figma(?![a-z0-9_])"),
    ("Jest", r"(?<![a-z0-9_])jest(?![a-z0-9_])"),
    ("Pytest", r"(?<![a-z0-9_])pytest(?![a-z0-9_])"),
]

DOMAIN_KEYWORDS: List[tuple[str, str]] = [
    ("Machine Learning", r"(?<![a-z0-9_])machine learning(?![a-z0-9_])"),
    ("Deep Learning", r"(?<![a-z0-9_])deep learning(?![a-z0-9_])"),
    ("Data Science", r"(?<![a-z0-9_])data science(?![a-z0-9_])"),
    ("Data Analysis", r"(?<![a-z0-9_])data analy(?:sis|tics)(?![a-z0-9_])"),
    ("Data Engineering", r"(?<![a-z0-9_])data engineering(?![a-z0-9_])"),
    ("NLP", r"(?<![a-z0-9_])(?:natural language processing|nlp)(?![a-z0-9_])"),
    ("Computer Vision", r"(?<![a-z0-9_])computer vision(?![a-z0-9_])"),
    ("Backend", r"(?<![a-z0-9_])back-?end(?![a-z0-9_])"),
    ("Frontend", r"(?<![a-z0-9_])front-?end(?![a-z0-9_])"),
    ("Full Stack", r"(?<![a-z0-9_])full-?\s*stack(?![a-z0-9_])"),
    ("DevOps", r"(?<![a-z0-9_])devops(?![a-z0-9_])"),
    ("Cloud", r"(?<![a-z0-9_])cloud(?:\s+computing|\s+architecture)?(?![a-z0-9_])"),
    ("Microservices", r"(?<![a-z0-9_])microservices?(?![a-z0-9_])"),
    ("System Design", r"(?<![a-z0-9_])system design(?![a-z0-9_])"),
    ("Agile", r"(?<![a-z0-9_])agile(?![a-z0-9_])"),
]

SECTION_HEADERS = {
    "experience": ("experience", "work experience", "employment", "work history", "internships"),
    "projects": ("projects", "key projects", "personal projects", "academic projects"),
    "education": ("education", "academic background", "qualifications"),
    "skills": ("skills", "technical skills", "technologies", "core competencies"),
}


def _match_catalog(text: str, catalog: List[tuple[str, str]], case_sensitive_names: set[str] | None = None) -> List[str]:
    case_sensitive_names = case_sensitive_names or set()
    found: List[str] = []
    for label, pattern in catalog:
        flags = 0 if label in case_sensitive_names else re.IGNORECASE
        if re.search(pattern, text, flags):
            found.append(label)
    return found


def _extract_sections(text: str) -> Dict[str, List[str]]:
    sections: Dict[str, List[str]] = {
        "experience": [],
        "projects": [],
        "education": [],
        "skills": [],
    }
    current: str | None = None

    for raw_line in text.splitlines():
        line = re.sub(r"\s+", " ", raw_line).strip()
        if not line:
            continue

        normalized_header = re.sub(r"^[#>*\-\s_`]+|[#*_:`\-–—|\s]+$", "", line).lower()
        matched_section = None
        if len(normalized_header) <= 40:
            for sec, aliases in SECTION_HEADERS.items():
                if normalized_header in aliases:
                    matched_section = sec
                    break

        if matched_section:
            current = matched_section
            continue

        if current and len(sections[current]) < 6:
            cleaned_line = re.sub(r"^[-*•]\s+", "", line).strip()
            if cleaned_line:
                sections[current].append(cleaned_line[:200])

    return sections


ERROR_PLACEHOLDER_PREFIXES = (
    "groq_api_key is not set",
    "agent reached max iterations",
    "execution error",
    "sandbox execution failure",
    "llm api error",
)


def is_error_placeholder(text: str | None) -> bool:
    """Return True when text is empty or matches a known agent/tailoring error string."""
    if not isinstance(text, str):
        return True
    cleaned = text.strip().lower()
    if not cleaned:
        return True
    return any(cleaned.startswith(prefix) for prefix in ERROR_PLACEHOLDER_PREFIXES)


def extract_skill_evidence(resume_text: str, skills: List[str]) -> List[Dict[str, str]]:
    """Find verbatim resume lines supporting each matched skill without inventing evidence."""
    if not resume_text or not skills:
        return []

    evidence: List[Dict[str, str]] = []
    current_section = "Resume"
    lines_with_sections: List[tuple[str, str]] = []

    for raw_line in resume_text.splitlines():
        line = re.sub(r"\s+", " ", raw_line).strip()
        if not line:
            continue
        normalized_header = re.sub(r"^[#>*\-\s_`]+|[#*_:`\-–—|\s]+$", "", line).lower()
        if len(normalized_header) <= 40:
            matched_sec = None
            for sec, aliases in SECTION_HEADERS.items():
                if normalized_header in aliases:
                    matched_sec = sec.title()
                    break
            if matched_sec:
                current_section = matched_sec
                continue

        cleaned_line = re.sub(r"^[-*•]\s+", "", line).strip()
        if cleaned_line:
            lines_with_sections.append((current_section, cleaned_line))

    catalog_map = {
        label.lower(): (pattern, label in {"Go", "R", "C"})
        for label, pattern in PROGRAMMING_LANGUAGES + TOOLS_AND_TECHNOLOGIES + DOMAIN_KEYWORDS
    }

    seen_pairs = set()
    # Prefer Experience and Projects lines over generic Skills lists
    section_priority = {"Experience": 0, "Projects": 1, "Education": 2, "Resume": 3, "Skills": 4}
    ordered_lines = sorted(lines_with_sections, key=lambda x: section_priority.get(x[0], 3))

    for skill in skills:
        key = (skill or "").strip().lower()
        if not key:
            continue
        if key in catalog_map:
            pattern, case_sensitive = catalog_map[key]
            flags = 0 if case_sensitive else re.IGNORECASE
        else:
            pattern = rf"(?<![a-z0-9_]){re.escape(key)}(?![a-z0-9_])"
            flags = re.IGNORECASE

        for sec, line in ordered_lines:
            if re.search(pattern, line, flags):
                pair = (skill, line)
                if pair not in seen_pairs:
                    seen_pairs.add(pair)
                    evidence.append({
                        "skill": skill,
                        "source": sec,
                        "snippet": line[:220],
                    })
                break

    return evidence


def extract_resume_profile(resume_text: str) -> Dict[str, object]:
    """Extract factual skills, languages, tools, sections, and keywords from resume text."""
    languages = _match_catalog(
        resume_text,
        PROGRAMMING_LANGUAGES,
        case_sensitive_names={"Go", "R", "C"},
    )
    tools = _match_catalog(resume_text, TOOLS_AND_TECHNOLOGIES)
    domain_keywords = _match_catalog(resume_text, DOMAIN_KEYWORDS)
    sections = _extract_sections(resume_text)

    # Combine unique technical skills in order: languages -> tools
    technical_skills: List[str] = []
    seen = set()
    for item in languages + tools:
        key = item.lower()
        if key not in seen:
            seen.add(key)
            technical_skills.append(item)

    keywords: List[str] = []
    kw_seen = set()
    for item in domain_keywords + technical_skills:
        key = item.lower()
        if key not in kw_seen:
            kw_seen.add(key)
            keywords.append(item)

    return {
        "technical_skills": technical_skills,
        "programming_languages": languages,
        "tools_and_technologies": tools,
        "experience": sections["experience"],
        "projects": sections["projects"],
        "education": sections["education"],
        "keywords": keywords[:25],
    }
