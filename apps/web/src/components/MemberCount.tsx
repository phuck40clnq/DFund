export function MemberCount({ count }: { count?: number }) {
  if (count === undefined) return null;
  return (
    <span className="fund-member-count">
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
        <circle cx="9" cy="7" r="4" />
      </svg>
      <span>
        <strong>{count.toLocaleString("en")}</strong> {count === 1 ? "member" : "members"}
      </span>
    </span>
  );
}
