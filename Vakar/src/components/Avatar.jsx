function getInitials(name = "") {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase() || "U";
}

export default function Avatar({
  name,
  src,
  size = "md",
  online = false,
  color = "navy"
}) {
  return (
    <span className={`avatar avatar-${size} avatar-${color}`}>
      {src ? (
        <img
          src={src}
          alt={`${name} profile`}
        />
      ) : (
        <span>{getInitials(name)}</span>
      )}

      {online && <i className="online-dot" />}
    </span>
  );
}