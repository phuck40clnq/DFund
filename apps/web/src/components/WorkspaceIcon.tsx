const paths = {
  home: "m3 10 9-7 9 7M5 9v11h14V9m-9 11v-6h4v6",
  tasks: "M9 5H5v16h14V5h-4M9 3h6v4H9zm-1 11 2 2 5-5",
  organizations: "m3 8 9-5 9 5-9 5zm0 5 9 5 9-5M3 18l9 5 9-5",
  friends:
    "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  verify: "M12 22s7-3.5 7-10V5l-7-3-7 3v7c0 6.5 7 10 7 10m-3-10 2 2 4-4",
  search: "m21 21-4.35-4.35m2.35-5.15a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0",
  funds: "M3 7h18v13H3zM6 7V4h12v3m-5 6h8m-4-1h.01",
};

export function WorkspaceIcon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
