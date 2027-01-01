import { Icon } from "./icon";

const EXAMPLES = [
  {
    id: "kopi",
    say: "Kopi susu 25rb pakai GoPay, terus parkir 5rb",
    // Ditulis utuh supaya Tailwind menemukannya.
    show: "hidden group-has-[#contoh-kopi:checked]:block",
    results: [
      {
        title: "Kopi susu",
        detail: "Makan & Minum, dari GoPay",
        amount: "Rp 25.000",
      },
      {
        title: "Parkir",
        detail: "Transportasi, dari Tunai",
        amount: "Rp 5.000",
      },
    ],
    note: "Satu kalimat, dua catatan. Dompet dan kategorinya langsung terisi.",
  },
  {
    id: "berdua",
    say: "Jajan berdua 100rb, bayar masing-masing",
    show: "hidden group-has-[#contoh-berdua:checked]:block",
    results: [
      {
        title: "Bagianmu",
        detail: "Jajan berdua, dari BCA",
        amount: "Rp 50.000",
      },
      {
        title: "Bagian pasangan",
        detail: "Jajan berdua, dari OVO",
        amount: "Rp 50.000",
      },
    ],
    note: "Cukup satu orang yang mencatat, dan tidak ada yang jadi berhutang.",
  },
  {
    id: "piutang",
    say: "Irsa pinjam 100rb",
    show: "hidden group-has-[#contoh-piutang:checked]:block",
    results: [
      {
        title: "Irsa pinjam uang",
        detail: "Piutang, belum lunas",
        amount: "Rp 100.000",
      },
    ],
    note: "Kalau Irsa sudah bayar, tandai lunas dan saldomu kembali.",
  },
];

/** Contoh catatan suara. Berganti dengan CSS saja, jadi berjalan tanpa JavaScript. */
export function VoiceDemo() {
  return (
    <div className="group sticker-card-lg bg-plum-dots rounded-[28px] p-5 sm:p-7">
      <h3 className="font-display flex items-center gap-3 text-xl font-semibold">
        <span className="sticker-card-sm bg-bata text-ink rounded-2xl p-2.5">
          <Icon className="h-6 w-6" name="mic" />
        </span>
        Pilih ucapan, lihat hasilnya
      </h3>
      <fieldset className="mt-5 space-y-2">
        <legend className="sr-only">Contoh ucapan</legend>
        {EXAMPLES.map((example, index) => (
          <label
            className="chip t-press w-full justify-start py-2.5 text-left"
            data-testid={`hero-voice-example-${example.id}`}
            key={example.id}
          >
            <input
              className="sr-only"
              defaultChecked={index === 0}
              id={`contoh-${example.id}`}
              name="contoh-ucapan"
              type="radio"
            />
            “{example.say}”
          </label>
        ))}
      </fieldset>
      <div
        aria-live="polite"
        className="mt-5 min-h-60"
        data-testid="hero-voice-preview"
      >
        {EXAMPLES.map((example) => (
          <div
            className={`depan-voice-panel t-panel-slide ${example.show}`}
            key={example.id}
          >
            <ul className="space-y-3">
              {example.results.map((result) => (
                <li
                  className="sticker-card bg-cream text-ink flex items-center justify-between gap-3 rounded-2xl px-4 py-3"
                  key={result.title}
                >
                  <p className="min-w-0 font-bold">
                    {result.title}
                    <span className="text-ink-soft block text-sm font-medium">
                      {result.detail}
                    </span>
                  </p>
                  <p className="font-display text-lg font-semibold whitespace-nowrap">
                    {result.amount}
                  </p>
                </li>
              ))}
            </ul>
            <p className="text-soft mt-4">{example.note}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
