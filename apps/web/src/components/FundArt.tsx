/** Original decorative marks: stable per fund, unrelated to financial activity. */
export function FundArt({ seed }: { seed: string }) {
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
