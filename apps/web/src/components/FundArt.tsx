import { isFundTheme, type FundTheme } from "@dfund/shared";

const line = {
  stroke: "currentColor",
  strokeWidth: 3,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  fill: "none",
} as const;

/** One single-stroke mark per fund theme (05-app.md §4.2), drawn in the theme's accent. */
export function ThemeMark({ theme }: { theme: FundTheme }) {
  return (
    <svg viewBox="0 0 80 80" focusable="false" aria-hidden="true">
      {theme === "friends" && (
        <>
          <circle cx="32" cy="40" r="16" {...line} />
          <circle cx="48" cy="40" r="16" {...line} />
        </>
      )}
      {theme === "travel" && (
        <>
          <path d="M40 66C28 52 22 42 22 33a18 18 0 0 1 36 0c0 9-6 19-18 33Z" {...line} />
          <circle cx="40" cy="33" r="6" {...line} />
        </>
      )}
      {theme === "household" && (
        <>
          <path d="M16 38 40 18l24 20" {...line} />
          <path d="M22 34v28h36V34" {...line} />
          <path d="M35 62V48h10v14" {...line} />
        </>
      )}
      {theme === "community" && (
        <>
          <circle cx="24" cy="30" r="6" {...line} />
          <circle cx="40" cy="26" r="6" {...line} />
          <circle cx="56" cy="30" r="6" {...line} />
          <path
            d="M14 58c0-9 4-16 10-16s10 7 10 16M30 58c0-11 4-20 10-20s10 9 10 20M46 58c0-9 4-16 10-16s10 7 10 16"
            {...line}
          />
        </>
      )}
      {theme === "charity" && (
        <>
          <path
            d="M40 40c-6-8-17-5-17 3 0 6 9 12 17 18 8-6 17-12 17-18 0-8-11-11-17-3Z"
            {...line}
          />
          <path d="M12 54c8 0 14 10 28 10s20-10 28-10" {...line} />
        </>
      )}
      {theme === "environment" && (
        <>
          <path d="M40 65V33" {...line} />
          <path d="M40 49C22 49 14 39 14 25c16 0 26 7 26 24Z" {...line} />
          <path d="M40 40c0-18 9-26 25-26 0 16-9 26-25 26Z" {...line} />
          <path d="M25 65h30" {...line} />
        </>
      )}
      {theme === "study" && (
        <>
          <path
            d="M40 26c-8-6-18-6-26-4v36c8-2 18-2 26 4 8-6 18-6 26-4V22c-8-2-18-2-26 4Z"
            {...line}
          />
          <path d="M40 26v36" {...line} />
        </>
      )}
      {theme === "project" && (
        <>
          <path d="M30 46a16 16 0 1 1 20 0c-3 3-4 6-4 9H34c0-3-1-6-4-9Z" {...line} />
          <path d="M34 62h12M36 68h8" {...line} />
        </>
      )}
    </svg>
  );
}

/** Original decorative marks: the fund's theme when it has one, else a stable mark from its name. */
export function FundArt({ seed, theme }: { seed: string; theme?: string | null }) {
  if (theme && isFundTheme(theme))
    return (
      <span className="fund-art themed-art" data-theme={theme} aria-hidden="true">
        <ThemeMark theme={theme} />
      </span>
    );
  let value = 0;
  for (const character of seed.toLowerCase()) value = (value * 31 + character.charCodeAt(0)) >>> 0;
  const shape = value % 3;
  return (
    <span className={`fund-art art-tone-${value % 6}`} aria-hidden="true">
      <svg viewBox="0 0 80 80" fill="none" focusable="false">
        {shape === 0 ? (
          <>
            <path d="M40 65V33" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
            <path d="M40 49C22 49 14 39 14 25C30 25 40 32 40 49Z" className="art-secondary" />
            <path d="M40 40C40 22 49 14 65 14C65 30 56 40 40 40Z" fill="currentColor" />
            <path d="M25 65H55" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
          </>
        ) : shape === 1 ? (
          <>
            <path d="M40 66V39" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
            <path d="M40 57C23 57 18 51 18 42C31 42 40 45 40 57Z" className="art-secondary" />
            <path d="M40 60C40 47 49 43 61 43C61 55 52 60 40 60Z" fill="currentColor" />
            <path
              d="M40 14C25 1 15 24 29 30C11 35 26 53 40 40C54 53 69 35 51 30C65 24 55 1 40 14Z"
              fill="currentColor"
            />
            <circle cx="40" cy="29" r="7" className="art-center" />
          </>
        ) : (
          <>
            <path
              d="M18 62V38C18 25 28 15 40 15C52 15 62 25 62 38V62"
              className="art-arch"
              strokeWidth="9"
            />
            <path d="M40 63V43" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
            <path d="M40 53C25 53 23 43 23 37C34 37 40 43 40 53Z" className="art-secondary" />
            <path d="M40 44C40 30 48 27 57 27C57 38 49 44 40 44Z" fill="currentColor" />
          </>
        )}
      </svg>
    </span>
  );
}
