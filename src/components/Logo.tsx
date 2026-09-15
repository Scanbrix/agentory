export function Logo({ size = 22 }: { size?: number }) {
  const height = size;
  const width = Math.round(height * (992 / 662));
  return (
    <img
      src="/wecord-mark-ink.png"
      alt=""
      width={width}
      height={height}
      style={{ height, width: "auto", display: "block" }}
    />
  );
}
