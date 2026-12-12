import fs from "node:fs";

const file = process.argv[2];
if (!file || !fs.existsSync(file)) {
    console.error("Give the path to the site visits tab file, e.g.\n  node apply_site_visit_limits.mjs src/pages/SiteVisitsTab.tsx");
    process.exit(1);
}

let code = fs.readFileSync(file, "utf8");
const crlf = code.includes("\r\n");
if (crlf) code = code.replace(/\r\n/g, "\n");

if (code.includes("imageLimits(")) {
    console.error("Already applied. Nothing changed.");
    process.exit(1);
}

const HELPER = `const MIME_BY_EXT: Record<string, string> = {
    jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif",
};

/** Image limits from the general settings, with fallbacks when they are missing or empty. */
function imageLimits(rules?: GeneralSettings) {
    const exts = rules?.allowed_image_types?.length ? rules.allowed_image_types : ["jpg", "jpeg", "png"];
    const kb = rules?.max_image_size_kb && rules.max_image_size_kb > 0 ? rules.max_image_size_kb : 2048;
    const max =
        typeof rules?.max_task_photos_per_log === "number" && rules.max_task_photos_per_log >= 0
            ? rules.max_task_photos_per_log
            : 5;
    let mimes = Array.from(new Set(exts.map((e) => MIME_BY_EXT[e]).filter(Boolean)));
    if (!mimes.length) mimes = ["image/jpeg", "image/png"];

    return {
        max,
        maxBytes: kb * 1024,
        sizeLabel: kb >= 1024 ? \`\${Number((kb / 1024).toFixed(1))} MB\` : \`\${kb} KB\`,
        mimes,
        accept: mimes.join(","),
        typesLabel: exts.map((e) => e.toUpperCase()).join(", "),
    };
}`;

const edits = [
    ["import", '} from "@/lib/queries/site-visits";',
        '} from "@/lib/queries/site-visits";\nimport { useGeneralSettings, type GeneralSettings } from "@/lib/queries/generalSettings";'],
    ["constants 1", "const MAX_IMAGES = 10;", HELPER],
    ["constants 2", "const MAX_IMAGE_BYTES = 5 * 1024 * 1024;", "// Image limits come from the general settings (see imageLimits above)"],
    ["constants 3", 'const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];', ""],
    ["hook", "const save = useSaveSiteVisit();",
        "const save = useSaveSiteVisit();\n    const { data: rules } = useGeneralSettings();\n    const limits = imageLimits(rules);"],
    ["type check", "if (!ALLOWED_TYPES.includes(file.type)) {", "if (!limits.mimes.includes(file.type)) {"],
    ["type message", 'problem = "Only JPG, PNG or WEBP images are allowed.";', "problem = `Only ${limits.typesLabel} images are allowed.`;"],
    ["size check", "} else if (file.size > MAX_IMAGE_BYTES) {", "} else if (file.size > limits.maxBytes) {"],
    ["size message", 'problem = `"${file.name}" is larger than 5 MB.`;', 'problem = `"${file.name}" is larger than ${limits.sizeLabel}.`;'],
    ["count check", "} else if (totalImages + accepted.length >= MAX_IMAGES) {", "} else if (totalImages + accepted.length >= limits.max) {"],
    ["count message", "problem = `A site visit can have at most ${MAX_IMAGES} images.`;", "problem = `A site visit can have at most ${limits.max} images.`;"],
    ["add button", "{totalImages < MAX_IMAGES && (", "{totalImages < limits.max && ("],
    ["counter text", "{totalImages}/{MAX_IMAGES} · JPG, PNG, WEBP · max 5 MB each", "{totalImages}/{limits.max} · {limits.typesLabel} · max {limits.sizeLabel} each"],
    ["accept", 'accept="image/jpeg,image/png,image/webp"', "accept={limits.accept}"],
];

const problems = [];
for (const [label, from] of edits) {
    const n = code.split(from).length - 1;
    if (n !== 1) problems.push(`${label}: expected 1 match, found ${n}`);
}
if (problems.length) {
    console.error("Nothing changed. Problems:\n - " + problems.join("\n - "));
    process.exit(1);
}

for (const [, from, to] of edits) code = code.replace(from, () => to);

fs.copyFileSync(file, file + ".bak");
fs.writeFileSync(file, crlf ? code.replace(/\n/g, "\r\n") : code);
console.log("Done. Backup saved as " + file + ".bak");