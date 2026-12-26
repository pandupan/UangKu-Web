export default function HomePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-8 text-center">
      <div className="max-w-md rounded-3xl border-[3px] border-black bg-[#FFD54F] p-8 text-black shadow-[6px_6px_0px_#000000]">
        <h1 className="text-3xl font-extrabold tracking-tight">UangKU</h1>
        <p className="mt-2 text-sm font-medium">
          Pondasi infrastruktur Cloudflare Workers, D1, Prisma v7, dan Better
          Auth aktif.
        </p>
      </div>
    </main>
  );
}
