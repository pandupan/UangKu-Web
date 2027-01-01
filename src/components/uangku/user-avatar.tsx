import { getFileUrlFromKey } from "./api";

/** Foto profil, atau huruf pertama nama bila belum ada foto. Hiasan saja: namanya selalu tertulis di sebelahnya. */
export function UserAvatar({
  image,
  name,
  size = 44,
}: {
  image?: string | null;
  name: string;
  size?: number;
}) {
  const style = { width: size, height: size };
  if (image) {
    return (
      // biome-ignore lint/performance/noImgElement: foto pribadi dari R2 dan tidak melewati pengolah gambar
      <img
        alt=""
        className="shrink-0 rounded-full object-cover"
        height={size}
        loading="lazy"
        referrerPolicy="no-referrer"
        src={getFileUrlFromKey(image)}
        style={style}
        width={size}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="bg-mint text-ink font-display flex shrink-0 items-center justify-center rounded-full font-semibold"
      style={{ ...style, fontSize: size * 0.42 }}
    >
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}
