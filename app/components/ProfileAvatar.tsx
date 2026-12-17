import Avatar from "boring-avatars";

const colors = ["#103D34", "#01CB78", "#8EF0BD", "#207D73", "#E2F9C5"];

export function ProfileAvatar({ userId, size }: { userId?: string; size: number }) {
  return (
    <span aria-hidden="true" className="inline-flex shrink-0 rounded-full bg-brand-100" style={{ width: size, height: size }}>
      {userId && <Avatar name={userId} variant="beam" colors={colors} size={size} />}
    </span>
  );
}
