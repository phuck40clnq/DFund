// Fund themes (docs/plan-1112/05-app.md §4). A theme is purpose and look only: it never changes the money rules,
// which come from the template. The server validates `drafts.theme` against this list; the web draws names from it.

export const fundTemplates = ["friends", "club"] as const;
export type FundTemplate = (typeof fundTemplates)[number];

export const fundThemes = [
  {
    code: "friends",
    name: "Friends",
    description: "Pool money for the group's good times.",
    template: "friends",
  },
  {
    code: "travel",
    name: "Travel",
    description: "Save up together for a shared trip.",
    template: "friends",
  },
  {
    code: "household",
    name: "Household",
    description: "Split rent, power and water between housemates.",
    template: "friends",
  },
  {
    code: "community",
    name: "Community / Club",
    description: "The activity fund of a club or community group.",
    template: "club",
  },
  {
    code: "charity",
    name: "Charity",
    description: "Collect donations for a good cause; a board approves spending.",
    template: "club",
  },
  {
    code: "environment",
    name: "Environment",
    description: "Collect donations for trees, waste and shared spaces.",
    template: "club",
  },
  {
    code: "study",
    name: "Study / Scholarship",
    description: "Collect donations for scholarships, books and classes.",
    template: "club",
  },
  {
    code: "project",
    name: "Initiative / Project",
    description: "Collect donations for a project or an open initiative.",
    template: "club",
  },
] as const satisfies readonly {
  code: string;
  name: string;
  description: string;
  template: FundTemplate;
}[];

export type FundTheme = (typeof fundThemes)[number]["code"];
export const fundThemeCodes: readonly FundTheme[] = fundThemes.map((theme) => theme.code);

export function isFundTheme(value: unknown): value is FundTheme {
  return typeof value === "string" && (fundThemeCodes as readonly string[]).includes(value);
}

export function isFundTemplate(value: unknown): value is FundTemplate {
  return typeof value === "string" && (fundTemplates as readonly string[]).includes(value);
}

/** Fund contract kind, as `sharedFundVersion()` / `treasuryVersion()` tell it (05-app.md §2.6). */
export type FundKind = "shared" | "legacy";
