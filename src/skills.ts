import type { McpServer } from "@modelcontextprotocol/server";
import { memorySkillFiles, type SkillCatalog, SkillsExtension } from "@modelcontextprotocol/server/ext/skills";
import WORKFLOWS from "../guide/workflows.md?raw";

type Skill = { name: string; heading: string; description: string };

/** Each skill is one section of guide/workflows.md, so the plugin skill and these share one text. */
export const SKILLS: readonly Skill[] = [
  {
    name: "verify-quote",
    heading: "查證一段引文",
    description:
      "查證一段話是不是出自御書或池田先生，找出原文和出處，查不到就明說。使用者貼一段引文、問出處或真假時使用。Verify whether a quote comes from Nichiren's writings or Daisaku Ikeda, and find the original text and source.",
  },
  {
    name: "gosho-study",
    heading: "準備御書研讀",
    description:
      "準備一篇御書的研讀：讀全文、查名詞、找池田先生的講義，整理成背景、重點段落、名詞解釋和指導。使用者要研讀或講解某篇御書時使用。Prepare a study of one of Nichiren's writings (Gosho) from the official sources.",
  },
  {
    name: "explain-term",
    heading: "解釋一個佛法名詞",
    description:
      "用佛教哲學大辭典解釋一個佛法名詞，並看御書怎麼用這個詞。Explain a Buddhist term from the official Soka Gakkai dictionary and how the Gosho uses it.",
  },
  {
    name: "ikeda-guidance",
    heading: "找池田先生對某個主題的指導",
    description:
      "找池田先生對某個主題的指導、散文、演講或箴言，分清楚哪些是池田先生的話。Find Daisaku Ikeda's guidance on a topic from the official sites.",
  },
];

const SOURCES_HEADING = "哪個來源查什麼";

export function section(markdown: string, heading: string): string {
  const lines = markdown.split("\n");
  const start = lines.indexOf(`## ${heading}`);
  if (start === -1) throw new Error(`guide/workflows.md 沒有「${heading}」這一節`);
  const next = lines.findIndex((line, i) => i > start && line.startsWith("## "));
  return lines
    .slice(start, next === -1 ? undefined : next)
    .join("\n")
    .trim();
}

export function skillMarkdown(skill: Skill, workflows: string): string {
  return [
    "---",
    `name: ${skill.name}`,
    // A JSON string is a valid YAML double-quoted scalar, so quotes and colons in the text stay safe.
    `description: ${JSON.stringify(skill.description)}`,
    "---",
    "",
    "先遵守這個 connector 的使用規則（server instructions）。下面的 search、read、define 是這個 connector 的工具。",
    "",
    section(workflows, SOURCES_HEADING),
    "",
    section(workflows, skill.heading),
    "",
  ].join("\n");
}

export function skillFiles(workflows: string = WORKFLOWS): Record<string, string> {
  return Object.fromEntries(SKILLS.map((skill) => [`${skill.name}/SKILL.md`, skillMarkdown(skill, workflows)]));
}

let catalog: Promise<SkillCatalog> | undefined;

/** Built on first use: Workers do not allow this async work at global scope. */
export function skillCatalog(): Promise<SkillCatalog> {
  return (catalog ??= SkillsExtension.load(memorySkillFiles(skillFiles()), { strict: true }));
}

/** Skills are an extra: when they cannot be served, the server still answers with its tools. */
export async function attachSkills(server: McpServer, load: () => Promise<SkillCatalog> = skillCatalog): Promise<void> {
  try {
    (await load()).attach(server);
  } catch (error) {
    console.error("MCP skills are not served:", error);
  }
}
