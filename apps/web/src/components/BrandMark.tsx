/** The header and browser tab intentionally use the same SVG asset. */
export function BrandMark() {
  return (
    <img
      className="brand-image"
      src="/favicon.svg?v=5"
      width="36"
      height="36"
      alt=""
      aria-hidden="true"
    />
  );
}
