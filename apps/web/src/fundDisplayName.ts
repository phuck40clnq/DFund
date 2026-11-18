/** Presentation only: preserve raw contract names for verification. */
export function fundDisplayName(name: string) {
  return name.replace(/^\[demo\]\s*/i, "") || name;
}

export function fundDisplayDescription(description: string) {
  return description.trim().toLowerCase() ===
    "synthetic classroom fund with varied member participation and donations."
    ? ""
    : description;
}
