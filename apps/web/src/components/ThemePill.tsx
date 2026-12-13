import { fundThemes, isFundTheme } from "@dfund/shared";
import { ThemeMark } from "./FundArt";

/** Theme name with its mark (05-app.md §5.3). Display only; never a "verified" badge (R-78). */
export function ThemePill({ theme }: { theme?: string | null }) {
  if (!theme || !isFundTheme(theme)) return null;
  const info = fundThemes.find((item) => item.code === theme);
  return (
    <span className="theme-pill" data-theme={theme}>
      <ThemeMark theme={theme} />
      {info?.name}
    </span>
  );
}
