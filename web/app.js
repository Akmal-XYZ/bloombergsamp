const DATA_URL = "/api/data.csv";
const LEADERBOARD_URL = "/api/leaderboard";
const PAGE_SIZE = 10;
const ISSG_ID = "__issg__";
const WIB_TIMEZONE = "Asia/Jakarta";
const RANGE_OPTIONS = [
  { key: "10m", label: "10 Menit", seconds: 10 * 60 },
  { key: "1h", label: "1 Jam", seconds: 60 * 60 },
  { key: "6h", label: "6 Jam", seconds: 6 * 60 * 60 },
  { key: "12h", label: "12 Jam", seconds: 12 * 60 * 60 },
  { key: "24h", label: "24 Jam", seconds: 24 * 60 * 60 },
  { key: "7d", label: "7 Hari", seconds: 7 * 24 * 60 * 60 },
  { key: "30d", label: "30 Hari", seconds: 30 * 24 * 60 * 60 },
];
const WEATHER_LABELS = {
  0: "Sangat Cerah",
  1: "Cerah",
  2: "Cerah Asap",
  3: "Cerah Smog",
  4: "Berawan",
  5: "Cerah Ringan",
  6: "Cerah Terik",
  7: "Awan Tebal",
  8: "Hujan",
  9: "Berkabut",
  10: "Cerah Panas",
  11: "Panas Terik",
  12: "Mendung",
  13: "Terang",
  14: "Hangat",
  15: "Redup",
  16: "Hujan Lebat",
  17: "Kering",
  18: "Gersang",
  19: "Badai Pasir",
  20: "Terendam",
  21: "Berkabut Ungu",
  22: "Mendung Tebal",
};
const WEATHER_NAME_TO_CODE = Object.entries(WEATHER_LABELS).reduce((accumulator, [code, label]) => {
  if (!(label.toLowerCase() in accumulator)) {
    accumulator[label.toLowerCase()] = Number(code);
  }
  return accumulator;
}, {});

const INSIGHT_COPY = {
  "quality": {
    "title": "Kualitas Data",
    "branches": {
      "kosong": {
        "tone": "tie",
        "variants": [
          "Belum ada sampel di rentang {range}. Coba rentang lebih panjang atau tekan Refresh.",
          "Rentang {range} masih kosong. Tidak ada angka yang bisa diceritakan dulu.",
          "Nol sampel terbaca. Cek apakah collector jalan, lalu muat ulang."
        ]
      },
      "satu": {
        "tone": "tie",
        "variants": [
          "Baru 1 sampel ({latest} {unit}). Itu potret sesaat, belum bisa disebut tren.",
          "Cuma satu titik terekam. Tunggu sampel berikutnya sebelum menilai naik atau turun.",
          "Satu angka saja: {latest}. Arah dan kestabilan belum bisa dihitung."
        ]
      },
      "muda": {
        "tone": "tie",
        "variants": [
          "Rekaman baru mulai {since}. Label {range} belum terisi penuh, baca sebagai tren sebagian.",
          "Data tersedia sejak {since}: {hours} jam kontinu dari {rangeHours} jam yang diminta.",
          "Riwayatnya masih pendek (mulai {since}). Pola harian belum bisa dipastikan."
        ]
      },
      "tipis": {
        "tone": "tie",
        "variants": [
          "Terekam kontinu {hours} dari {rangeHours} jam, {gaps} lubang. Anggap semua kesimpulan sementara.",
          "Banyak bagian kosong: lubang terpanjang {gap}. Yang terjadi di dalamnya tidak diketahui.",
          "Hanya {n} sampel dengan {gaps} jeda. Cukup untuk gambaran kasar, belum untuk keputusan besar."
        ]
      },
      "bolong": {
        "tone": "tie",
        "variants": [
          "{hours} dari {rangeHours} jam terekam. Tren masih terbaca, detail di {gaps} lubang hilang.",
          "Ada {gaps} lubang data (terpanjang {gap}). Lubang rekaman bukan bukti server mati.",
          "Cakupan {cov}%. Hitungan perubahan hanya memakai titik yang benar-benar bersambung."
        ]
      },
      "baik": {
        "tone": "up",
        "variants": [
          "Cakupan {cov}% dari {n} sampel. Angka di bawah punya dasar yang cukup.",
          "Rekaman rapat: {hours} dari {rangeHours} jam. Pola di rentang ini layak dipercaya.",
          "{n} sampel tanpa jeda berarti ({cov}%). Aman untuk dipakai membandingkan."
        ]
      }
    }
  },
  "availability": {
    "title": "Availability",
    "branches": {
      "na": {
        "tone": "neutral",
        "variants": [
          "Sampel timeline belum cukup untuk menilai uptime.",
          "Status hidup-mati butuh minimal 2 sampel. Tunggu sebentar.",
          "Belum bisa menghitung uptime dari {tlN} sampel."
        ]
      },
      "migrasi": {
        "tone": "down",
        "variants": [
          "Offline {offNow} sejak {lastSeen}. Mungkin ganti IP atau port.",
          "Sudah lebih dari 3 hari tidak muncul. Bisa jadi pindah alamat atau berhenti.",
          "Jejak terakhir {lastSeen}. Bisa jadi muncul lagi di alamat baru."
        ]
      },
      "off_lama": {
        "tone": "down",
        "variants": [
          "Offline {offNow}. Server ini gelap sejak {lastSeen}.",
          "Sudah {offNow} tidak merespons. Bisa jadi maintenance.",
          "Mati cukup lama ({offNow}). Pemainnya tidak bisa masuk selama itu."
        ]
      },
      "off_baru": {
        "tone": "down",
        "variants": [
          "Baru offline sekitar {offNow}. Bisa saja hanya restart.",
          "Tidak terbaca sejak {lastSeen}. Sampel berikutnya akan memperjelas.",
          "Status terakhir OFF. Resolusi data {res}, jadi durasi pastinya bisa berbeda."
        ]
      },
      "pernah_off": {
        "tone": "tie",
        "variants": [
          "Online di {onN} dari {tlN} sampel; total offline {off} dalam {offCount} kejadian.",
          "Ada {offCount} kali terputus ({off}). Perhatikan apakah jamnya berulang.",
          "Sekarang hidup, tapi sempat hilang {off}. Kalau berulang di jam sama, cari penyebabnya."
        ]
      },
      "penuh": {
        "tone": "up",
        "variants": [
          "Online di {onN} dari {tlN} sampel. Tidak ada putus yang tertangkap.",
          "Bersih sepanjang {range}: semua sampel menunjukkan server hidup.",
          "{tlN} kali dicek, {onN} kali hidup. Restart lebih singkat dari {res} bisa lolos."
        ]
      },
      "penuh_parsial": {
        "tone": "neutral",
        "variants": [
          "Hidup di semua {tlN} sampel, tapi rekaman hanya {cov}% rentang. Sisanya tidak diketahui.",
          "100% dari yang terekam saja. Ada {gaps} lubang yang tidak bisa dinilai.",
          "Belum ada OFF tertangkap. Ini belum sama dengan jaminan uptime {range} penuh."
        ]
      }
    }
  },
  "position": {
    "title": "Posisi Sekarang",
    "branches": {
      "na": {
        "tone": "neutral",
        "variants": [
          "Sekarang {latest} {unit}. Perlu minimal 4 sampel untuk tahu ini tinggi atau rendah.",
          "Baru {n} sampel; posisi {latest} belum punya pembanding.",
          "Angka terkini {latest}. Rentang normalnya belum terbentuk."
        ]
      },
      "datar": {
        "tone": "neutral",
        "variants": [
          "Tidak bergeser: {latest} {unit} di semua sampel.",
          "Semua sampel menunjukkan {latest}. Tidak ada puncak atau lembah.",
          "Angka terkunci di {latest} selama rentang terekam."
        ]
      },
      "puncak": {
        "tone": "up",
        "variants": [
          "{latest} {unit}, praktis di puncak rentang ({max}). Waktu yang pas memantau beban dan antrean.",
          "Sedang di titik teratas {range}.",
          "Nyaris rekor rentang ini. Server sedang padat-padatnya."
        ]
      },
      "atas": {
        "tone": "up",
        "variants": [
          "{latest} {unit}, lebih tinggi dari {pct}% sampel; tinggal {abovePeak} ke puncak {max}.",
          "Di zona ramai: {vsMed}% di atas median ({median}).",
          "Posisi kuat. Puncak rentang {max} terjadi {maxTime}, selisih {abovePeak}."
        ]
      },
      "tengah": {
        "tone": "neutral",
        "variants": [
          "{latest} {unit}, dekat kebiasaan (median {median}). Belum ada sinyal luar biasa.",
          "Di tengah rentang {min}–{max}. Situasi normal untuk server ini.",
          "Posisi persentil {pct}. Tidak sedang ramai, tidak sedang sepi."
        ]
      },
      "lantai": {
        "tone": "down",
        "variants": [
          "{latest} {unit}, menyentuh titik terendah rentang.",
          "Sedang di dasar: puncaknya {max}, sekarang tinggal {latest}.",
          "Titik paling sepi {range}."
        ]
      },
      "bawah": {
        "tone": "tie",
        "variants": [
          "{latest} {unit}, {vsMed}% di bawah median ({median}).",
          "Lebih sepi dari biasanya: hanya {pct}% sampel yang serendah ini atau lebih.",
          "Masih {drawdownPct}% di bawah puncak {max}."
        ]
      }
    }
  },
  "momentum": {
    "title": "Perubahan & Laju",
    "branches": {
      "na": {
        "tone": "neutral",
        "variants": [
          "Perubahan butuh 2 sampel; sekarang baru {n}.",
          "Belum ada pembanding awal untuk rentang ini.",
          "Arah belum bisa dihitung. Tunggu sampel berikutnya."
        ]
      },
      "dari_kecil": {
        "tone": "neutral",
        "variants": [
          "Dari {first} ke {latest} {unit} ({delta}). Awalnya terlalu kecil untuk dihitung persen.",
          "Berubah {delta} dari basis hanya {first}. Lihat angka mutlaknya.",
          "Start {first}, kini {latest}. Persentase akan menyesatkan di basis sekecil ini."
        ]
      },
      "naik_lanjut": {
        "tone": "up",
        "variants": [
          "Naik {delta} ({first} → {latest}) dan masih menanjak sekitar {rate}/jam.",
          "Arus masuk belum berhenti: {rate}/jam di segmen terakhir, total {deltaPct}.",
          "Tumbuh {deltaPct}. Pemainnya terus bertambah di rentang ini."
        ]
      },
      "naik_tertahan": {
        "tone": "tie",
        "variants": [
          "Total naik {deltaPct}, tapi di segmen terakhir sudah tidak bertambah.",
          "{first} → {latest}. Dorongannya mereda; kemungkinan mendekati puncak periode ini.",
          "Kenaikan {delta} sudah terjadi, sekarang mendatar atau turun. Lihat apakah bertahan."
        ]
      },
      "naik_tipis": {
        "tone": "up",
        "variants": [
          "Naik pelan {delta} ({deltaPct}). Positif, tapi masih bisa jadi ayunan harian.",
          "{first} → {latest}. Pertumbuhan kecil; bandingkan di jam yang sama besok.",
          "Tambah {delta} {unit}. Belum cukup besar untuk disebut tren baru."
        ]
      },
      "datar": {
        "tone": "neutral",
        "variants": [
          "Awal {first}, kini {latest}. Praktis di tempat.",
          "Selisih cuma {delta}. Cek kartu Tertinggi/Terendah: tengah rentangnya bisa tetap bergejolak.",
          "Tidak ada pergeseran bersih selama {range}."
        ]
      },
      "turun_tipis": {
        "tone": "neutral",
        "variants": [
          "Turun tipis {delta} ({deltaPct}). Masih dalam batas wajar.",
          "{first} → {latest}. Pelemahan kecil, belum bisa disebut tren.",
          "Berkurang {delta} {unit}; lihat apakah jam sekarang memang lebih sepi."
        ]
      },
      "turun_balik": {
        "tone": "tie",
        "variants": [
          "Masih {deltaPct} dari awal, tapi sudah berbalik naik {rate}/jam.",
          "{first} → {latest}. Titik terburuk tampaknya lewat; segmen terakhir menanjak.",
          "Belum pulih, tapi arahnya membaik ({rate}/jam)."
        ]
      },
      "turun": {
        "tone": "down",
        "variants": [
          "Turun {delta} ({first} → {latest}). Penyusutannya nyata.",
          "Kehilangan {deltaPct} selama {range}. Bandingkan dengan Pangsa Pasar: pasar ikut turun?",
          "Arahnya melemah, walau siklus jam sepi bisa ikut berperan."
        ]
      }
    }
  },
  "alert": {
    "title": "Tenang",
    "branches": {
      "na": {
        "tone": "neutral",
        "variants": [
          "Sampel bersambung belum cukup untuk mendeteksi kejadian.",
          "Belum bisa membedakan lonjakan dari gerak biasa.",
          "Deteksi aktif setelah ada minimal 3 pasangan sampel."
        ],
        "title": "Alert"
      },
      "drop_aktif": {
        "tone": "down",
        "variants": [
          "{evFrom} → {evTo} pada {evTime}, belum pulih setelah {ago}.",
          "Jatuh {evPct} {ago} lalu dan masih tertahan.",
          "Penurunan tajam belum kembali ke kisaran semula. Ini prioritas dicek."
        ],
        "title": "Drop Alert"
      },
      "spike_aktif": {
        "tone": "up",
        "variants": [
          "{evFrom} → {evTo} pada {evTime} dan bertahan.",
          "Lonjakan {evPct} masih terjaga.",
          "Pemain datang serentak {ago} lalu. Ada sesuatu yang menarik mereka."
        ],
        "title": "Spike Alert"
      },
      "drop_pulih": {
        "tone": "up",
        "variants": [
          "Sempat jatuh {evPct} ({evTime}), pulih dalam sekitar {recovery}.",
          "{evFrom} → {evTo}, lalu kembali dalam {recovery}. Pemain kembali cukup cepat.",
          "Guncangan sudah lewat: kisaran normal tercapai lagi setelah {recovery}."
        ],
        "title": "Recovery"
      },
      "spike_reda": {
        "tone": "neutral",
        "variants": [
          "Lonjakan {evPct} pada {evTime} surut dalam {recovery}. Efeknya sementara.",
          "Sempat melonjak ke {evTo}, lalu lebih dari separuh tambahannya hilang.",
          "Ramai sesaat: tambahan pemain tidak bertahan lewat {recovery}."
        ],
        "title": "Spike Reda"
      },
      "lama": {
        "tone": "neutral",
        "variants": [
          "{events} gerakan tajam di {range}; terakhir {evPct} pada {evTime}.",
          "Kejadian terakhir sudah {ago} lalu. Catatan, bukan alarm.",
          "Pernah bergerak {evPct} ({evTime}). Lihat grafik kalau polanya berulang."
        ],
        "title": "Riwayat Kejadian"
      },
      "lompatan_gap": {
        "tone": "tie",
        "variants": [
          "{gapFrom} → {gapTo} melewati jeda {gapDur}. Bertahap atau mendadak, tidak diketahui.",
          "Selisih {gapPct} terjadi saat tidak ada rekaman. Tidak dihitung sebagai spike/drop.",
          "Angka berubah besar di balik jeda {gapDur}. Jangan simpulkan penyebab dari sini."
        ],
        "title": "Lompatan di Lubang Data"
      },
      "tenang": {
        "tone": "neutral",
        "variants": [
          "Tidak ada loncatan tajam di {pairs} pasangan sampel bersambung.",
          "Pergerakan bertahap saja, tanpa lonjakan atau jatuh mendadak.",
          "Arus normal. Tidak ada yang perlu ditangani dari sisi alert."
        ],
        "title": "Arus Pemain"
      }
    }
  },
  "average": {
    "title": "Rata-rata",
    "branches": {
      "na": {
        "tone": "neutral",
        "variants": [
          "Rata-rata dari {n} sampel belum mewakili apa pun.",
          "Terlalu sedikit sampel; anggap {mean} sebagai angka sementara.",
          "Butuh lebih banyak titik sebelum rata-rata berguna."
        ]
      },
      "terseret": {
        "tone": "neutral",
        "variants": [
          "Median {median}, rata-rata {mean}: periode sepi menarik angkanya turun.",
          "Setengah sampel ada di atas {median}; rata-rata kalah karena ada lembah.",
          "Kondisi \"biasanya\" lebih dekat ke {median} daripada {mean}."
        ]
      },
      "terangkat": {
        "tone": "tie",
        "variants": [
          "Median cuma {median}; rata-rata {mean} terangkat oleh jam-jam ramai.",
          "Jangan pakai {mean} sebagai patokan harian: separuh waktu di {median} atau kurang.",
          "Puncak singkat membuat rata-rata terlihat lebih besar dari keseharian."
        ]
      },
      "seimbang": {
        "tone": "neutral",
        "variants": [
          "Rata-rata {mean}, median {median}. Keduanya sejalan, patokan yang wajar.",
          "Level khas sekitar {mean} {unit} dari {n} sampel.",
          "Sekarang {latest}, dibanding kebiasaan {mean}."
        ]
      }
    }
  },
  "high": {
    "title": "Tertinggi",
    "branches": {
      "na": {
        "tone": "neutral",
        "variants": [
          "Tertinggi sementara {max} dari {n} sampel.",
          "Puncak sejati belum terlihat.",
          "Baru {n} titik; angka {max} mudah terlewati."
        ]
      },
      "kini": {
        "tone": "up",
        "variants": [
          "{max} {unit} adalah angka sekarang, tertinggi di rentang ini.",
          "Puncak sedang berlangsung.",
          "Belum ada yang lebih tinggi dari saat ini dalam {range}."
        ]
      },
      "dataran": {
        "tone": "up",
        "variants": [
          "Puncak {max} disertai {near} sampel di dekatnya: ramainya bertahan, bukan sesaat.",
          "Level tertinggi cukup lama terjaga ({near} dari {n} sampel).",
          "Ramai puncaknya lebar, bukan sekadar satu lonjakan."
        ]
      },
      "tajam": {
        "tone": "neutral",
        "variants": [
          "{max} pada {maxTime}, hanya sesaat ({near} sampel dekat puncak).",
          "Puncak runcing: cepat naik ke {max}, tidak lama di sana.",
          "Angka {max} pengecualian, bukan kapasitas harian."
        ]
      },
      "lewat": {
        "tone": "neutral",
        "variants": [
          "Puncak {max} pada {maxTime}; sekarang {drawdownPct}% di bawahnya.",
          "Tertinggi {max} ({maxTime}), selisih {abovePeak} dari saat ini.",
          "Target untuk dikejar lagi: {max}, tercapai {maxTime}."
        ]
      }
    }
  },
  "low": {
    "title": "Terendah",
    "branches": {
      "na": {
        "tone": "neutral",
        "variants": [
          "Terendah sementara {min}; sampel masih sedikit.",
          "Lantai rentang belum terbentuk.",
          "Baru {n} titik, belum tahu seberapa sepi server bisa jadi."
        ]
      },
      "nol": {
        "tone": "tie",
        "variants": [
          "Pernah 0 pemain pada {minTime}. Servernya sempat kosong.",
          "Sempat kosong total ({minTime}).",
          "Angka 0 tercatat saat status online. Layak diperiksa."
        ]
      },
      "kini": {
        "tone": "down",
        "variants": [
          "{min} adalah angka saat ini, sekaligus terendah di rentang.",
          "Sedang di lantai rentang ini.",
          "Belum pernah sesepi ini dalam data {range}."
        ]
      },
      "lebar": {
        "tone": "neutral",
        "variants": [
          "Terendah {min} ({minTime}); puncaknya {ratio}× lipat. Siklus ramai-sepinya besar.",
          "Dari {min} sampai {max}. Paling lengang sekitar jam {minHour}.",
          "Jam sepi jauh berbeda dari jam ramai ({ratio}×)."
        ]
      },
      "sedang": {
        "tone": "neutral",
        "variants": [
          "Lantai {min} pada {minTime}, puncak {ratio}× lipatnya.",
          "Titik tersepi {min}. Ayunannya masih wajar.",
          "Turun paling jauh ke {min}; sekarang {latest}."
        ]
      },
      "kokoh": {
        "tone": "up",
        "variants": [
          "Bahkan saat tersepi masih {min}. Basis pemain sangat rapat.",
          "Puncak hanya {ratio}× lantai: ramainya merata.",
          "Tidak pernah di bawah {min} pada sampel yang terekam."
        ]
      }
    }
  },
  "peak": {
    "title": "Jam Ramai",
    "branches": {
      "na": {
        "tone": "neutral",
        "variants": [
          "Rentang {range} terlalu pendek untuk mencari jam ramai. Pilih 24 Jam atau lebih.",
          "Belum cukup variasi jam untuk menyebut puncak.",
          "Jam ramai butuh data dari beberapa jam berbeda."
        ]
      },
      "kasar": {
        "tone": "neutral",
        "variants": [
          "Titik per 6 jam: puncak hanya bisa diperkirakan sekitar {window}. Pakai 7 Hari untuk detail.",
          "Resolusi rentang ini kasar. Anggap {window} sebagai blok, bukan jam pasti.",
          "Terlihat lebih ramai sekitar {window}; verifikasi di rentang 7 Hari."
        ]
      },
      "sementara": {
        "tone": "tie",
        "variants": [
          "Sejauh data ada, teramai {window} (rata-rata {winAvg}). Jam yang tidak terekam bisa lebih tinggi.",
          "{window} memimpin di antara jam yang terekam saja.",
          "Kandidat jam ramai: {window}. Cakupannya belum penuh."
        ]
      },
      "datar": {
        "tone": "neutral",
        "variants": [
          "Jam ramai tipis saja: {window} hanya {lift}% di atas rata-rata.",
          "Traffic merata; tidak ada jam yang benar-benar dominan.",
          "Event tidak terikat jam tertentu, selisih puncaknya kecil."
        ]
      },
      "konsisten": {
        "tone": "up",
        "variants": [
          "{window} jadi jam ramai di {hit} dari {days} hari. Cocok untuk jadwal tetap.",
          "Pola berulang: {hit}/{days} hari puncaknya di sekitar {window}.",
          "Menjelang {window} pemain biasanya berkumpul."
        ]
      },
      "berpindah": {
        "tone": "tie",
        "variants": [
          "Jam puncak sering pindah: hanya {hit} dari {days} hari dekat {window}.",
          "Belum ada jam tetap; tiap hari bisa berbeda.",
          "{window} unggul secara rata-rata, tapi hariannya tidak konsisten."
        ]
      },
      "tunggal": {
        "tone": "neutral",
        "variants": [
          "{window} teramai: rata-rata {winAvg}, {lift}% di atas rata-rata rentang.",
          "Gelombang tertinggi di {window}. Cek di 7 Hari apakah berulang.",
          "Puncak periode ini {window}; satu periode belum membuktikan kebiasaan."
        ]
      },
      "hari_ini": {
        "tone": "neutral",
        "variants": [
          "Jam ramai hari ini: {window} (rata-rata {winAvg}), {lift}% di atas rata-rata hari ini.",
          "Hari ini paling ramai sekitar {window}. Data baru satu hari, belum bisa disebut pola.",
          "Puncak hari ini {window} dengan rata-rata {winAvg} pemain. Pola tetap butuh beberapa hari lagi."
        ]
      }
    }
  },
  "volatility": {
    "title": "Volatilitas",
    "branches": {
      "na": {
        "tone": "neutral",
        "variants": [
          "Perlu 8 pasangan sampel bersambung; baru {pairs}.",
          "Kestabilan belum bisa diukur tanpa data rapat.",
          "Terlalu sedikit langkah untuk membedakan stabil dari liar."
        ]
      },
      "rendah": {
        "tone": "up",
        "variants": [
          "Gerak khas hanya sekitar {typical} pemain per 15 menit. Mudah diprediksi.",
          "Tenang: goyangan {vol}% per 15 menit. Perubahan besar akan cepat terlihat.",
          "Antar sampel nyaris mulus. Kapasitas dan jadwal gampang direncanakan."
        ]
      },
      "sedang": {
        "tone": "neutral",
        "variants": [
          "Biasanya bergeser sekitar {typical} pemain per 15 menit. Dinamis tapi wajar.",
          "Ayunan {vol}% per 15 menit: nilai dari beberapa sampel, bukan satu titik.",
          "Ada gelombang kecil. Perubahan di bawah {typical} pemain belum berarti."
        ]
      },
      "tinggi": {
        "tone": "tie",
        "variants": [
          "Sering berayun sekitar {typical} pemain per 15 menit. Arus keluar-masuk deras.",
          "Gerak {vol}% per 15 menit tergolong liar.",
          "Angka mudah berubah; jangan menilai dari satu kali lihat."
        ]
      }
    }
  },
  "direction": {
    "title": "Konsistensi Arah",
    "branches": {
      "na": {
        "tone": "neutral",
        "variants": [
          "Arah langkah butuh minimal 6 pasangan sampel.",
          "Belum cukup langkah untuk melihat konsistensi.",
          "Baru {pairs} langkah bersambung."
        ]
      },
      "diam": {
        "tone": "neutral",
        "variants": [
          "Semua perubahan terlalu kecil untuk dihitung.",
          "Tidak ada langkah naik atau turun yang berarti.",
          "Garisnya praktis rata."
        ]
      },
      "searah_naik": {
        "tone": "up",
        "variants": [
          "{ups} dari {pairs} langkah naik. Pertumbuhannya rapi, bukan sekali lompat.",
          "Naik cukup konsisten dalam rekaman bersambung.",
          "Sebagian besar gerak mengarah ke atas."
        ]
      },
      "searah_turun": {
        "tone": "down",
        "variants": [
          "{downs} dari {pairs} langkah turun. Pelemahannya bertahap dan konsisten.",
          "Turun sedikit demi sedikit, hampir tanpa balasan naik.",
          "Arah bawah dominan sepanjang rekaman."
        ]
      },
      "zigzag": {
        "tone": "tie",
        "variants": [
          "Arah berbalik {flips} kali. Banyak gerak, sedikit hasil.",
          "Zigzag: {ups} naik, {downs} turun, saling menghapus.",
          "Belum ada arah; abaikan naik-turun satu sampel."
        ]
      },
      "campuran": {
        "tone": "neutral",
        "variants": [
          "{ups} langkah naik, {downs} turun. Ada fase berbeda di rentang ini.",
          "Arahnya campur; lihat grafik untuk memisahkan fase naik dan turun.",
          "Dalam segmen bersambung belum ada arah yang dominan."
        ]
      }
    },
    "overrideVariants": [
      "Di rekaman bersambung arahnya berbeda dari hasil awal-akhir; sebagian perubahan terjadi di lubang data.",
      "Total {delta}, tapi langkah yang terekam cenderung sebaliknya. Lubang data memegang sisanya.",
      "Jangan baca {delta} sebagai gerak mulus; perubahan besarnya tidak terekam."
    ]
  },
  "capacity": {
    "title": "Kapasitas",
    "branches": {
      "na": {
        "tone": "neutral",
        "variants": [
          "Kapasitas tidak dilaporkan server.",
          "Tanpa angka slot, keterisian tidak bisa dihitung.",
          "maxplayers kosong atau 0."
        ]
      },
      "anomali": {
        "tone": "tie",
        "variants": [
          "Terlapor {latest} pemain untuk {cap} slot. Cek konfigurasi maxplayers.",
          "Pemain melebihi slot yang dilaporkan; angkanya perlu diverifikasi.",
          "Data slot tidak masuk akal ({latest}/{cap})."
        ]
      },
      "penuh": {
        "tone": "tie",
        "variants": [
          "Sisa {free} slot. Pendatang baru bisa tertolak.",
          "Praktis penuh ({occ}%). Permintaan mungkin lebih besar dari yang terlihat.",
          "Hampir mentok ({occ}% terisi)."
        ]
      },
      "hampir": {
        "tone": "tie",
        "variants": [
          "{occ}% terisi, sisa {free}. Servernya mulai sesak.",
          "Ruang menipis: {free} slot lagi.",
          "Mendekati batas slot yang dilaporkan."
        ]
      },
      "sehat": {
        "tone": "up",
        "variants": [
          "Terisi {occ}%, sisa {free} slot. Ramai dan masih lega.",
          "Masih muat {free} pemain; puncak keterisian rentang ini {peakOcc}%.",
          "Keterisian nyaman untuk tumbuh tanpa ubah slot."
        ]
      },
      "pernah_penuh": {
        "tone": "neutral",
        "variants": [
          "Sekarang {occ}%, padahal sempat {peakOcc}%. Kapasitas diuji di jam ramai.",
          "Longgar saat ini, padahal puncaknya {peakOcc}%.",
          "{free} slot kosong sekarang, tapi tidak di jam puncak."
        ]
      },
      "longgar": {
        "tone": "neutral",
        "variants": [
          "{occ}% terisi. Masih banyak ruang untuk pemain baru.",
          "Masih {free} slot kosong.",
          "Puncak rentang hanya {peakOcc}%. Kapasitas lebih dari cukup."
        ]
      },
      "sepi": {
        "tone": "neutral",
        "variants": [
          "Terisi {occ}% ({latest} dari {cap}).",
          "Sebagian besar slot kosong. Angka slot besar tidak menambah pemain.",
          "Ruang sangat luas dibanding pemainnya."
        ]
      }
    }
  },
  "share": {
    "title": "Pangsa Pasar",
    "branches": {
      "na": {
        "tone": "neutral",
        "variants": [
          "Pangsa saat ini {share}% dari seluruh pemain terpantau.",
          "Perlu dua titik untuk membandingkan dengan pasar.",
          "Perbandingan pasar belum tersedia."
        ]
      },
      "menang": {
        "tone": "up",
        "variants": [
          "Pangsa {share0}% → {share}%: tumbuh lebih cepat dari server lain.",
          "Server {srvPct} vs lainnya {restPct}. Pengaruhnya membesar.",
          "Kenaikan ini bukan sekadar ikut arus; porsi naik {dShare} poin."
        ]
      },
      "kalah_cepat": {
        "tone": "tie",
        "variants": [
          "Pemain naik {srvPct}, tapi server lain {restPct}. Pangsa {share0}% → {share}%.",
          "Naik, namun pasar naik lebih kencang. Porsi menyusut.",
          "Tambahan pemain ISSG lebih banyak mengalir ke server lain."
        ]
      },
      "tahan": {
        "tone": "up",
        "variants": [
          "Pasar turun lebih dalam; porsinya justru naik ke {share}%.",
          "Server {srvPct}, lainnya {restPct}. Lebih tahan dari rata-rata.",
          "Pelemahan ini ringan dibanding pasar."
        ]
      },
      "kalah": {
        "tone": "down",
        "variants": [
          "Pemain {srvPct} sementara lainnya {restPct}; pangsa turun ke {share}%.",
          "Penurunannya lebih dalam dari pasar. Penyebabnya mungkin lokal.",
          "Porsi hilang {dShare} poin selama {range}."
        ]
      },
      "stabil": {
        "tone": "neutral",
        "variants": [
          "Pangsa bertahan sekitar {share}%, peringkat #{rank} dari {total}.",
          "Bergerak seirama pasar.",
          "Porsi nyaris tidak berubah ({share0}% → {share}%)."
        ]
      }
    }
  },
  "drivers": {
    "title": "Penggerak Pasar",
    "branches": {
      "na": {
        "tone": "neutral",
        "variants": [
          "Butuh dua snapshot untuk mencari penggerak.",
          "Belum ada pembanding antar server.",
          "Penggerak pasar muncul setelah ada sampel kedua."
        ]
      },
      "rotasi": {
        "tone": "neutral",
        "variants": [
          "Total nyaris tetap, tapi pemain berpindah antar server.",
          "Di balik total yang datar: {up} server naik, {dn} turun.",
          "Rotasi: pergerakan terbesar {topName} ({topDiff})."
        ]
      },
      "tenang": {
        "tone": "neutral",
        "variants": [
          "Tidak ada penggerak berarti.",
          "Pasar dan komposisinya relatif diam.",
          "{up} naik, {dn} turun, semuanya kecil."
        ]
      },
      "terpusat_naik": {
        "tone": "tie",
        "variants": [
          "{topName} menyumbang {topShare}% kenaikan pasar.",
          "Kenaikan bertumpu pada satu server: {topName} {topDiff}.",
          "Tanpa {topName}, pertumbuhan jauh lebih kecil."
        ]
      },
      "terpusat_turun": {
        "tone": "down",
        "variants": [
          "{topShare}% penurunan berasal dari {topName}.",
          "{topName} ({topDiff}) menyeret total.",
          "Masalahnya terpusat, bukan seluruh pasar."
        ]
      },
      "luas_naik": {
        "tone": "up",
        "variants": [
          "{up} server naik vs {dn} turun; terbesar {topName} ({topDiff}).",
          "Kenaikan tersebar, bukan milik satu server.",
          "Pasar menghangat; {topName} memimpin tambahan."
        ]
      },
      "luas_turun": {
        "tone": "down",
        "variants": [
          "{dn} server turun vs {up} naik. Pelemahan menyebar.",
          "Penurunan paling besar {topName} ({topDiff}), tapi bukan sendirian.",
          "Seluruh ISSG mendingin, bisa jadi karena jam sepi."
        ]
      }
    }
  },
  "concentration": {
    "title": "Konsentrasi",
    "branches": {
      "na": {
        "tone": "neutral",
        "variants": [
          "Tidak ada pemain untuk dihitung porsinya.",
          "Konsentrasi belum tersedia.",
          "Snapshot terakhir kosong."
        ]
      },
      "pekat": {
        "tone": "tie",
        "variants": [
          "Tiga server memegang {top3}% pemain. Gangguan di salah satunya langsung terasa di total.",
          "Pasar pekat: setara hanya {eff} server berukuran sama.",
          "Sebagian besar pemain berkumpul di sedikit server."
        ]
      },
      "sedang": {
        "tone": "neutral",
        "variants": [
          "Top 3 memegang {top3}%; sisanya masih punya ruang berarti.",
          "Cukup terpusat, setara {eff} server sama besar.",
          "Pemimpin kuat, tapi belum menguasai pasar."
        ]
      },
      "sebar": {
        "tone": "up",
        "variants": [
          "Top 3 hanya {top3}%. Pemain tersebar.",
          "Setara {eff} server berukuran sama: persaingan terbuka.",
          "Tidak ada segelintir server yang mendominasi."
        ]
      }
    }
  },
  "health": {
    "title": "Health Score",
    "branches": {
      "na": {
        "tone": "neutral",
        "variants": [
          "Belum cukup data untuk memberi nilai yang adil.",
          "Skor ditahan sampai ada 8 pasangan sampel.",
          "Lebih baik tanpa skor daripada skor tebakan."
        ]
      },
      "baik": {
        "tone": "up",
        "variants": [
          "Kuat secara umum. Yang paling bisa ditingkatkan: {weak} ({weakScore}).",
          "Fondasi sehat; jaga {weak} agar tidak turun.",
          "Sebagian besar indikator baik, terendah {weak}."
        ]
      },
      "cukup": {
        "tone": "neutral",
        "variants": [
          "Cukup, tertahan di {weak} ({weakScore}/100).",
          "Titik paling rapuhnya ada pada {weak}.",
          "Tidak bermasalah berat, tapi {weak} perlu diperhatikan."
        ]
      },
      "lemah": {
        "tone": "down",
        "variants": [
          "Perlu perhatian, mulai dari {weak} ({weakScore}/100).",
          "Skor rendah terutama karena {weak}.",
          "Komponen {weak} paling tertinggal."
        ]
      }
    }
  }
};

const state = {
  rows: [],
  servers: [],
  filteredServers: [],
  leaderboardRows: [],
  filteredLeaderboardRows: [],
  availableLeaderboardMonths: [],
  monthlyLeaderboardByMonth: new Map(),
  leaderboardMode: "realtime",
  selectedLeaderboardMonth: "",
  snapshots: [],
  page: 1,
  selectedServerId: null,
  selectedRange: "24h",
  chartSearchQuery: "",
  compareSearchQueryA: "",
  compareSearchQueryB: "",
  compareServerAId: null,
  compareServerBId: null,
  lastSource: null,
  lastProjectCsvText: null,
  remoteLeaderboard: null,
  autoRefreshTick: 0,
  chart: null,
  compareChart: null,
  compareLastCopy: null,
  weekRows: [],
  weekSnapshots: [],
  weekFetchedAt: 0,
};

const elements = {
  refreshButton: document.getElementById("refreshButton"),
  filePicker: document.getElementById("filePicker"),
  statusMessage: document.getElementById("statusMessage"),
  dataSource: document.getElementById("dataSource"),
  snapshotTime: document.getElementById("snapshotTime"),
  rowCount: document.getElementById("rowCount"),
  totalPlayers: document.getElementById("totalPlayers"),
  playerDelta: document.getElementById("playerDelta"),
  activeServers: document.getElementById("activeServers"),
  serverDelta: document.getElementById("serverDelta"),
  trackedServers: document.getElementById("trackedServers"),
  issgValue: document.getElementById("issgValue"),
  issgDelta: document.getElementById("issgDelta"),
  chartTitle: document.getElementById("chartTitle"),
  chartContext: document.getElementById("chartContext"),
  timeframeControls: document.getElementById("timeframeControls"),
  serverSearchInput: document.getElementById("serverSearchInput"),
  serverSelect: document.getElementById("serverSelect"),
  serverIdentity: document.getElementById("serverIdentity"),
  serverGamemode: document.getElementById("serverGamemode"),
  serverMap: document.getElementById("serverMap"),
  serverTime: document.getElementById("serverTime"),
  serverWeather: document.getElementById("serverWeather"),
  trackingSince: document.getElementById("trackingSince"),
  loadingOverlay: document.getElementById("loadingOverlay"),
  insightPanelLabel: document.getElementById("insightPanelLabel"),
  insightMore: document.getElementById("insightMore"),
  insightHeadlines: document.getElementById("insightHeadlines"),
  insightHeadline: document.getElementById("insightHeadline"),
  insightKeyPlayers: document.getElementById("insightKeyPlayers"),
  insightKeyPlayersSub: document.getElementById("insightKeyPlayersSub"),
  insightKeyChangeLabel: document.getElementById("insightKeyChangeLabel"),
  insightKeyChange: document.getElementById("insightKeyChange"),
  insightKeyChangeSub: document.getElementById("insightKeyChangeSub"),
  insightKeyRankLabel: document.getElementById("insightKeyRankLabel"),
  insightKeyRank: document.getElementById("insightKeyRank"),
  insightKeyRankSub: document.getElementById("insightKeyRankSub"),
  insightSummary: document.getElementById("insightSummary"),
  insightCards: document.getElementById("insightCards"),
  leaderboardTitle: document.getElementById("leaderboardTitle"),
  leaderboardMode: document.getElementById("leaderboardMode"),
  leaderboardMonth: document.getElementById("leaderboardMonth"),
  leaderboardMeta: document.getElementById("leaderboardMeta"),
  playersHeader: document.getElementById("playersHeader"),
  capacityHeader: document.getElementById("capacityHeader"),
  deltaHeader: document.getElementById("deltaHeader"),
  tableBody: document.getElementById("serverTableBody"),
  searchInput: document.getElementById("searchInput"),
  prevPageButton: document.getElementById("prevPageButton"),
  nextPageButton: document.getElementById("nextPageButton"),
  pageIndicator: document.getElementById("pageIndicator"),
  compareNote: document.getElementById("compareNote"),
  compareSearchInputA: document.getElementById("compareSearchInputA"),
  compareSearchInputB: document.getElementById("compareSearchInputB"),
  compareSelectA: document.getElementById("compareSelectA"),
  compareSelectB: document.getElementById("compareSelectB"),
  compareStats: document.getElementById("compareStats"),
  compareCopyButton: document.getElementById("compareCopyButton"),
  compareChart: document.getElementById("compareChart"),
};

function setupUiMode() {
  const isServerMode = DATA_URL.startsWith("/api/");
  if (!isServerMode) {
    return;
  }

  const fileButton = document.querySelector("label[for='filePicker']");
  if (fileButton) {
    fileButton.style.display = "none";
  }
  if (elements.filePicker) {
    elements.filePicker.style.display = "none";
  }
}

function setStatus(message, tone = "neutral") {
  if (!elements.statusMessage) {
    return;
  }
  elements.statusMessage.textContent = message;
  elements.statusMessage.className = tone;
}

function setLoading(isLoading, message) {
  document.documentElement.classList.toggle("is-loading", Boolean(isLoading));
  if (elements.loadingOverlay && message) {
    const strong = elements.loadingOverlay.querySelector("strong");
    if (strong) {
      strong.textContent = message;
    }
  }
}

function formatNumber(value) {
  return new Intl.NumberFormat("id-ID").format(value);
}

function formatDelta(value) {
  if (value > 0) {
    return `+${formatNumber(value)}`;
  }
  if (value < 0) {
    return `${formatNumber(value)}`;
  }
  return "0";
}

function getDeltaClass(value) {
  if (value > 0) {
    return "delta up";
  }
  if (value < 0) {
    return "delta down";
  }
  return "delta neutral";
}

function getDateParts(unixSeconds) {
  const date = new Date(unixSeconds * 1000);
  const parts = new Intl.DateTimeFormat("id-ID", {
    timeZone: WIB_TIMEZONE,
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const lookup = {};
  parts.forEach((part) => {
    lookup[part.type] = part.value;
  });

  return {
    weekday: lookup.weekday || "",
    day: lookup.day || "",
    month: lookup.month || "",
    year: lookup.year || "",
    hour: lookup.hour === "24" ? "00" : lookup.hour || "",
    minute: lookup.minute || "",
    second: lookup.second || "00",
  };
}

function formatSnapshotTimestamp(unixSeconds) {
  if (!unixSeconds) {
    return "-";
  }

  const parts = getDateParts(unixSeconds);
  return `${parts.weekday}, ${parts.day} ${parts.month} ${parts.year}, ${parts.hour}.${parts.minute} WIB`;
}

function formatAxisTimestamp(unixSeconds, rangeKey) {
  const parts = getDateParts(unixSeconds);

  if (rangeKey === "10m") {
    return `${parts.hour}.${parts.minute}.${parts.second}`;
  }

  if (rangeKey === "1h" || rangeKey === "6h" || rangeKey === "12h") {
    return `${parts.hour}.${parts.minute}`;
  }

  if (rangeKey === "24h") {
    return `${parts.weekday} ${parts.hour}.${parts.minute}`;
  }

  if (rangeKey === "7d") {
    return `${parts.weekday}, ${parts.day} ${parts.month} ${parts.hour}.${parts.minute}`;
  }

  if (rangeKey === "30d") {
    return `${parts.day} ${parts.month} ${parts.hour}.${parts.minute}`;
  }

  return `${parts.day} ${parts.month} ${parts.year}`;
}

function toMonthKey(unixSeconds) {
  const date = new Date(unixSeconds * 1000);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

function formatMonthLabel(monthKey) {
  if (!monthKey) {
    return "Tracked Monthly";
  }
  const [yearText, monthText] = String(monthKey).split("-");
  const year = Number(yearText);
  const monthIndex = Number(monthText) - 1;
  if (!Number.isFinite(year) || !Number.isFinite(monthIndex) || monthIndex < 0 || monthIndex > 11) {
    return monthKey;
  }
  return new Intl.DateTimeFormat("id-ID", {
    month: "long",
    year: "numeric",
    timeZone: WIB_TIMEZONE,
  }).format(new Date(year, monthIndex, 1));
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatPercent(value) {
  return `${value.toFixed(2)}%`;
}

function formatRatio(value) {
  return value.toFixed(2);
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function formatDuration(seconds) {
  const totalSeconds = Math.max(0, Math.round(Number(seconds) || 0));
  if (!totalSeconds) {
    return "0 mnt";
  }

  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);

  if (days > 0) {
    return hours > 0 ? `${days} hari ${hours} jam` : `${days} hari`;
  }
  if (hours > 0) {
    return minutes > 0 ? `${hours} jam ${minutes} mnt` : `${hours} jam`;
  }
  return `${Math.max(1, minutes)} mnt`;
}

function formatSignedPercent(value) {
  if (!Number.isFinite(value)) {
    return "0.00%";
  }
  return `${value > 0 ? "+" : ""}${value.toFixed(2)}%`;
}

function getTrackedAvgClass(server, pageRows) {
  const avgPlayers = Number(server?.avgPlayers || 0);
  if (!Number.isFinite(avgPlayers)) {
    return "neutral";
  }
  const avgValues = (pageRows || [])
    .map((item) => Number(item?.avgPlayers))
    .filter((value) => Number.isFinite(value))
    .sort((left, right) => left - right);
  if (!avgValues.length) {
    return "neutral";
  }
  const median = computeMedian(avgValues);
  if (avgPlayers > median) {
    return "up";
  }
  if (avgPlayers < median) {
    return "down";
  }
  return "tie";
}

function parseCsvLine(line) {
  const values = [];
  let current = "";
  let inQuotes = false;

  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    const nextCharacter = line[index + 1];

    if (character === '"') {
      if (inQuotes && nextCharacter === '"') {
        current += '"';
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (character === "," && !inQuotes) {
      values.push(current);
      current = "";
      continue;
    }

    current += character;
  }

  values.push(current);
  return values;
}

function parseCsv(text) {
  const trimmed = text.trim();
  if (!trimmed) {
    return [];
  }

  const lines = trimmed.split(/\r?\n/);
  const headerLine = lines.shift();
  const header = headerLine ? parseCsvLine(headerLine).map((value) => value.trim()) : [];
  const supportedHeaders = [
    ["timestamp", "ip", "port", "onlinePlayers", "maxplayers"],
    ["timestamp", "ip", "port", "onlinePlayers", "maxplayers", "online"],
    ["timestamp", "ip", "port", "hostname", "gamemode", "mapname", "onlinePlayers", "maxplayers"],
    ["timestamp", "ip", "port", "hostname", "gamemode", "mapname", "onlinePlayers", "maxplayers", "online"],
    [
      "timestamp",
      "ip",
      "port",
      "hostname",
      "gamemode",
      "mapname",
      "onlinePlayers",
      "maxplayers",
      "worldtime",
      "weather",
    ],
    [
      "timestamp",
      "ip",
      "port",
      "hostname",
      "gamemode",
      "mapname",
      "onlinePlayers",
      "maxplayers",
      "worldtime",
      "weather",
      "online",
    ],
  ];
  const isKnownHeader = supportedHeaders.some(
    (candidate) => candidate.join(",") === header.join(",")
  );

  if (!isKnownHeader) {
    throw new Error("Unexpected CSV header.");
  }

  return lines
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const columns = parseCsvLine(line);
      const isLegacyFormat = columns.length <= 5;
      const isMetadataFormat = columns.length >= 8;
      const isExtendedFormat = columns.length >= 10;
      const isOnlineFormat = columns.length >= 11 || header.includes("online");
      const timestamp = columns[0];
      const ip = columns[1];
      const port = columns[2];
      const hostname = isMetadataFormat ? columns[3] || "" : "";
      const gamemode = isMetadataFormat ? columns[4] || "" : "";
      const mapname = isMetadataFormat ? columns[5] || "" : "";
      const onlinePlayers = isLegacyFormat ? columns[3] : columns[6];
      const maxplayers = isLegacyFormat ? columns[4] : columns[7];
      const worldtime = isExtendedFormat ? columns[8] || "" : "";
      const weather = isExtendedFormat ? columns[9] || "" : "";
      const onlineFlag = isOnlineFormat ? columns[10] : null;

      return {
        timestamp: Number(timestamp),
        ip,
        port: Number(port),
        hostname,
        gamemode,
        mapname,
        onlinePlayers: Number(onlinePlayers),
        maxplayers: Number(maxplayers),
        worldtime,
        weather,
        availability: onlineFlag === null || onlineFlag === undefined || onlineFlag === "" ? null : Number(onlineFlag),
      };
    })
    .filter(
      (row) =>
        row.ip &&
        Number.isFinite(row.timestamp) &&
        Number.isFinite(row.port) &&
        Number.isFinite(row.onlinePlayers) &&
        Number.isFinite(row.maxplayers)
    );
}

function chooseLatestText(entries, fieldName) {
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const value = entries[index][fieldName];
    if (value !== undefined && value !== null && String(value).trim() !== "") {
      return String(value).trim();
    }
  }
  return "";
}

function buildSnapshotState(rows) {
  const grouped = new Map();

  rows.forEach((row) => {
    if (!grouped.has(row.timestamp)) {
      grouped.set(row.timestamp, []);
    }
    grouped.get(row.timestamp).push(row);
  });

  return Array.from(grouped.entries())
    .map(([timestamp, entries]) => {
      const totalPlayers = entries.reduce((sum, entry) => sum + entry.onlinePlayers, 0);
      const activeServers = entries.filter((entry) => entry.onlinePlayers > 0).length;
      // ISSG (Indeks Statistik Server Gabungan): total players across all tracked servers in the snapshot.
      const issg = totalPlayers;

      return {
        timestamp: Number(timestamp),
        entries,
        issg,
        totalPlayers,
        activeServers,
      };
    })
    .sort((a, b) => a.timestamp - b.timestamp);
}

function buildServerState(rows) {
  const grouped = new Map();

  rows.forEach((row) => {
    const key = `${row.ip}:${row.port}`;
    if (!grouped.has(key)) {
      grouped.set(key, []);
    }
    grouped.get(key).push(row);
  });

  const servers = Array.from(grouped.entries()).map(([id, entries]) => {
    entries.sort((a, b) => a.timestamp - b.timestamp);
    const latest = entries[entries.length - 1];
    const previous = entries.length > 1 ? entries[entries.length - 2] : null;
    const delta = latest.onlinePlayers - (previous ? previous.onlinePlayers : latest.onlinePlayers);
    const occupancy = latest.maxplayers > 0 ? (latest.onlinePlayers / latest.maxplayers) * 100 : 0;

    return {
      id,
      ip: latest.ip,
      port: latest.port,
      entries,
      latest,
      previous,
      delta,
      occupancy,
      hostname: chooseLatestText(entries, "hostname"),
      gamemode: chooseLatestText(entries, "gamemode"),
      mapname: chooseLatestText(entries, "mapname"),
      worldtime: chooseLatestText(entries, "worldtime"),
      weather: chooseLatestText(entries, "weather"),
    };
  });

  servers.sort((a, b) => {
    if (b.latest.onlinePlayers !== a.latest.onlinePlayers) {
      return b.latest.onlinePlayers - a.latest.onlinePlayers;
    }
    return a.id.localeCompare(b.id);
  });

  return servers;
}

function buildMonthlyLeaderboardState(rows) {
  const groupedByMonth = new Map();

  rows.forEach((row) => {
    const monthKey = toMonthKey(row.timestamp);
    if (!groupedByMonth.has(monthKey)) {
      groupedByMonth.set(monthKey, new Map());
    }
    const monthGroup = groupedByMonth.get(monthKey);
    const serverId = `${row.ip}:${row.port}`;
    if (!monthGroup.has(serverId)) {
      monthGroup.set(serverId, []);
    }
    monthGroup.get(serverId).push(row);
  });

  const months = Array.from(groupedByMonth.keys()).sort((left, right) => right.localeCompare(left));
  const leaderboardByMonth = new Map();

  months.forEach((monthKey) => {
    const serverRows = Array.from(groupedByMonth.get(monthKey).entries()).map(([id, entries]) => {
      entries.sort((a, b) => a.timestamp - b.timestamp);
      const peakEntry = entries.reduce(
        (best, entry) => {
          if (!best) {
            return entry;
          }
          if (Number(entry.onlinePlayers) > Number(best.onlinePlayers)) {
            return entry;
          }
          if (
            Number(entry.onlinePlayers) === Number(best.onlinePlayers) &&
            Number(entry.timestamp) > Number(best.timestamp)
          ) {
            return entry;
          }
          return best;
        },
        null
      );
      const latest = entries[entries.length - 1];
      const peakPlayers = Number(peakEntry?.onlinePlayers || 0);
      const capacity = Number(latest?.maxplayers || peakEntry?.maxplayers || 0);
      const avgPlayers = entries.length
        ? entries.reduce((sum, entry) => sum + Number(entry.onlinePlayers || 0), 0) / entries.length
        : 0;

      return {
        id,
        ip: latest?.ip || peakEntry?.ip || "",
        port: Number(latest?.port || peakEntry?.port || 0),
        entries,
        latest,
        hostname: chooseLatestText(entries, "hostname"),
        gamemode: chooseLatestText(entries, "gamemode"),
        mapname: chooseLatestText(entries, "mapname"),
        worldtime: chooseLatestText(entries, "worldtime"),
        weather: chooseLatestText(entries, "weather"),
        peakPlayers,
        peakEntry,
        monthlyCapacity: capacity,
        avgPlayers,
        sampleCount: entries.length,
        lastSeenTimestamp: Number(latest?.timestamp || 0),
      };
    });

    serverRows.sort((a, b) => {
      if (b.peakPlayers !== a.peakPlayers) {
        return b.peakPlayers - a.peakPlayers;
      }
      if (b.monthlyCapacity !== a.monthlyCapacity) {
        return b.monthlyCapacity - a.monthlyCapacity;
      }
      return a.id.localeCompare(b.id);
    });

    leaderboardByMonth.set(monthKey, serverRows);
  });

  return {
    months,
    leaderboardByMonth,
  };
}

function getServerDisplayName(server) {
  return server.hostname || server.id;
}

function getServerSubtitle(server) {
  return server.hostname ? `${server.ip}:${server.port}` : "";
}

function getRangeLabel(rangeKey) {
  return RANGE_OPTIONS.find((option) => option.key === rangeKey)?.label || "All";
}

function getRangeSeconds(rangeKey) {
  if (rangeKey === "all") {
    return null;
  }
  return RANGE_OPTIONS.find((option) => option.key === rangeKey)?.seconds ?? null;
}

function getChartGapThresholdSeconds(rangeKey) {
  // Line diputus kalau ada lubang data lebih besar dari ambang ini.
  // Tujuannya supaya garis tidak "loncat" menyambung dua titik yang berjauhan.
  switch (rangeKey) {
    case "10m":
      return 3 * 60;
    case "1h":
      return 5 * 60;
    case "6h":
      return 15 * 60;
    case "12h":
      return 30 * 60;
    case "24h":
      return 45 * 60;
    case "7d":
      return 6 * 60 * 60;
    case "30d":
      return 18 * 60 * 60;
    default:
      return 15 * 60;
  }
}

function getBaselineIndexForRange(items, rangeKey) {
  if (!items?.length) {
    return -1;
  }

  // Keep legacy behavior for "All": compare latest vs previous snapshot.
  if (rangeKey === "all") {
    return items.length > 1 ? items.length - 2 : items.length - 1;
  }

  const rangeSeconds = getRangeSeconds(rangeKey);
  if (!rangeSeconds) {
    return items.length > 1 ? items.length - 2 : items.length - 1;
  }

  const latestTimestamp = Number(items[items.length - 1].timestamp) || 0;
  const cutoff = latestTimestamp - rangeSeconds;

  // Baseline: closest point at-or-before the cutoff; fallback to first point inside the window.
  for (let index = items.length - 1; index >= 0; index -= 1) {
    if (Number(items[index].timestamp) <= cutoff) {
      return index;
    }
  }
  return 0;
}

function getRangeDelta(items, rangeKey, valueAccessor) {
  if (!items?.length) {
    return 0;
  }

  const latest = items[items.length - 1];
  const baselineIndex = getBaselineIndexForRange(items, rangeKey);
  const baseline = baselineIndex >= 0 ? items[baselineIndex] : latest;

  const latestValue = Number(valueAccessor(latest) || 0);
  const baselineValue = Number(valueAccessor(baseline) || 0);
  return latestValue - baselineValue;
}

function updateDeltaHeader() {
  if (!elements.deltaHeader) {
    return;
  }
  if (state.leaderboardMode === "tracked") {
    elements.deltaHeader.textContent = "AVG";
    return;
  }
  const label = getRangeLabel(state.selectedRange);
  elements.deltaHeader.textContent = state.selectedRange === "all" ? "Delta" : `Delta (${label})`;
}

function updateLeaderboardHeaders() {
  if (!elements.playersHeader || !elements.capacityHeader || !elements.leaderboardTitle) {
    return;
  }
  if (state.leaderboardMode === "tracked") {
    const monthLabel = formatMonthLabel(state.selectedLeaderboardMonth);
    elements.leaderboardTitle.textContent = `Tracked Leaders (${monthLabel})`;
    elements.playersHeader.textContent = "On Ic";
    elements.capacityHeader.textContent = "Max Ic";
    if (elements.leaderboardMeta) {
      const monthCount = state.availableLeaderboardMonths.length;
      const suffix =
        monthCount <= 1
          ? "Saat ini baru ada 1 bulan data yang tersedia, jadi dropdown bulan belum punya opsi pembanding lain."
          : "Pilih bulan lain dari dropdown untuk membandingkan raja server di periode yang berbeda.";
      elements.leaderboardMeta.textContent =
        `${monthLabel} dibaca dari seluruh snapshot pada bulan tersebut dan diurutkan berdasarkan peak player tertinggi. ${suffix}`;
    }
    return;
  }
  elements.leaderboardTitle.textContent = "Current Leaders (Peringkat Saat Ini)";
  elements.playersHeader.textContent = "Players";
  elements.capacityHeader.textContent = "Capacity";
  if (elements.leaderboardMeta) {
    elements.leaderboardMeta.textContent =
      "Realtime mode menampilkan leaderboard berdasarkan snapshot terbaru.";
  }
}

function updateLeaderboardMonthOptions() {
  if (!elements.leaderboardMonth) {
    return;
  }
  const currentValue = state.selectedLeaderboardMonth;
  elements.leaderboardMonth.innerHTML = "";

  if (!state.availableLeaderboardMonths.length) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = "Belum ada data bulanan";
    elements.leaderboardMonth.appendChild(option);
    state.selectedLeaderboardMonth = "";
    return;
  }

  state.availableLeaderboardMonths.forEach((monthKey) => {
    const option = document.createElement("option");
    option.value = monthKey;
    option.textContent = formatMonthLabel(monthKey);
    elements.leaderboardMonth.appendChild(option);
  });

  const nextValue = state.availableLeaderboardMonths.includes(currentValue)
    ? currentValue
    : state.availableLeaderboardMonths[0];
  state.selectedLeaderboardMonth = nextValue || "";
  elements.leaderboardMonth.value = state.selectedLeaderboardMonth;
}

function updateLeaderboardRows() {
  if (state.leaderboardMode === "tracked") {
    state.leaderboardRows = state.monthlyLeaderboardByMonth?.get(state.selectedLeaderboardMonth) || [];
  } else {
    state.leaderboardRows = [...state.servers];
  }
}

function updateLeaderboardControls() {
  if (elements.leaderboardMode) {
    elements.leaderboardMode.value = state.leaderboardMode;
  }
  if (elements.leaderboardMonth) {
    const isTracked = state.leaderboardMode === "tracked";
    elements.leaderboardMonth.disabled = !isTracked || !state.availableLeaderboardMonths.length;
    elements.leaderboardMonth.title =
      isTracked && state.availableLeaderboardMonths.length <= 1
        ? "Baru ada satu bulan data yang tersedia saat ini."
        : "";
  }
  updateLeaderboardHeaders();
  updateDeltaHeader();
}

function getChartSeriesOptions() {
  const options = [];

  if (state.snapshots.length) {
    options.push({
      value: ISSG_ID,
      text: "ISSG (Indeks Gabungan)",
      searchText: "issg indeks gabungan global",
    });
  }

  state.servers.forEach((server) => {
    const primaryLabel = getServerDisplayName(server);
    const secondaryLabel = getServerSubtitle(server);
    options.push({
      value: server.id,
      text: `${primaryLabel} | ${server.latest.onlinePlayers}`,
      searchText: [
        primaryLabel,
        secondaryLabel,
        server.id,
        server.gamemode,
        server.mapname,
        server.worldtime,
        formatWeather(server.weather),
      ]
        .join(" ")
        .toLowerCase(),
    });
  });

  return options;
}

function filterByRange(items, rangeKey) {
  if (!items.length || rangeKey === "all") {
    return items;
  }

  const range = RANGE_OPTIONS.find((option) => option.key === rangeKey);
  if (!range || range.seconds === null) {
    return items;
  }

  const latestTimestamp = items[items.length - 1].timestamp;
  const cutoff = latestTimestamp - range.seconds;
  const filtered = items.filter((item) => item.timestamp >= cutoff);
  return filtered.length ? filtered : items.slice(-1);
}

function getServerDeltaForRange(server, rangeKey) {
  const entries = server?.entries || [];
  if (!entries.length) {
    return 0;
  }

  const latest = entries[entries.length - 1];
  const rangeSeconds = getRangeSeconds(rangeKey);

  // For "All", keep legacy behavior: delta between the two latest snapshots.
  if (!rangeSeconds) {
    const previous = entries.length > 1 ? entries[entries.length - 2] : latest;
    return Number(latest.onlinePlayers || 0) - Number(previous.onlinePlayers || 0);
  }

  const rangeStart = latest.timestamp - rangeSeconds;

  // Baseline: closest point at-or-before the start of the window; fallback to earliest inside the window.
  let baseline = null;
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    if (entries[index].timestamp <= rangeStart) {
      baseline = entries[index];
      break;
    }
  }
  if (!baseline) {
    baseline = entries.find((entry) => entry.timestamp >= rangeStart) || entries[0];
  }

  return Number(latest.onlinePlayers || 0) - Number(baseline.onlinePlayers || 0);
}

function formatWeather(value) {
  const raw = String(value ?? "").trim();
  if (!raw) {
    return "N/A";
  }

  if (/^-?\d+$/.test(raw)) {
    const code = Number(raw);
    if (code >= 23) return `Langit aneh (ID ${code})`;
    return WEATHER_LABELS[code] ? `${WEATHER_LABELS[code]} (${code})` : `Langit aneh (ID ${code})`;
  }

  return raw;
}

function formatServerTime(value) {
  const raw = String(value || "").trim();
  return raw || "N/A";
}

function syncWeatherAxisVisibility(chartInstance) {
  if (!chartInstance?.options?.scales?.weather) {
    return;
  }

  const hasVisibleWeatherDataset = chartInstance.data.datasets.some((dataset, index) => {
    if (dataset.yAxisID !== "weather") {
      return false;
    }
    return chartInstance.isDatasetVisible(index);
  });

  chartInstance.options.scales.weather.display = hasVisibleWeatherDataset;
}

function getWeatherCode(value) {
  const raw = String(value ?? "").trim();
  if (!raw) {
    return null;
  }

  if (/^-?\d+$/.test(raw)) {
    return Number(raw);
  }

  const mappedCode = WEATHER_NAME_TO_CODE[raw.toLowerCase()];
  return Number.isFinite(mappedCode) ? mappedCode : null;
}

function getWeatherScaleConfig(items, hasWeatherDataset) {
  if (!hasWeatherDataset) {
    return {
      display: false,
      position: "right",
      beginAtZero: true,
      grid: {
        drawOnChartArea: false,
      },
    };
  }

  const weatherValues = items
    .map((entry) => getWeatherCode(entry.weather))
    .filter((value) => Number.isFinite(value));

  if (!weatherValues.length) {
    return {
      display: false,
      position: "right",
      beginAtZero: true,
      grid: {
        drawOnChartArea: false,
      },
    };
  }

  const uniqueValues = [...new Set(weatherValues)].sort((left, right) => left - right);
  let min = uniqueValues[0];
  let max = uniqueValues[uniqueValues.length - 1];

  if (min === max) {
    min -= 1;
    max += 1;
  }

  return {
    display: true,
    position: "right",
    min,
    max,
    ticks: {
      color: "#7dd3fc",
      stepSize: 1,
      callback(value) {
        const numericValue = Number(value);
        if (!Number.isInteger(numericValue)) {
          return "";
        }
        return WEATHER_LABELS[numericValue] ? `${WEATHER_LABELS[numericValue]} (${numericValue})` : "";
      },
    },
    grid: {
      drawOnChartArea: false,
    },
  };
}

function extractFiniteDatasetValues(dataset) {
  return (dataset.data || [])
    .map((point) => (point && typeof point === "object" ? point.y : point))
    .filter((value) => Number.isFinite(value));
}

function getPrimaryScaleConfig(datasets, visibilityResolver = (_, dataset) => !dataset.hidden) {
  const visiblePrimaryDatasets = datasets.filter(
    (dataset, index) => dataset.yAxisID === "y" && visibilityResolver(index, dataset)
  );
  const preferredValues = visiblePrimaryDatasets
    .filter((dataset) => dataset.drivesScaleMax)
    .flatMap(extractFiniteDatasetValues);
  const fallbackValues = visiblePrimaryDatasets.flatMap(extractFiniteDatasetValues);
  const values = preferredValues.length ? preferredValues : fallbackValues;
  const maxValue = values.length ? Math.max(...values) : 1;

  return {
    beginAtZero: true,
    max: maxValue > 0 ? maxValue : 1,
    ticks: {
      color: "#94a3b8",
      precision: 0,
    },
    grid: {
      color: "rgba(148, 163, 184, 0.12)",
    },
  };
}

function computeStandardDeviation(values) {
  if (values.length <= 1) {
    return 0;
  }

  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

function getLatestSnapshotTimestamp() {
  if (state.snapshots?.length) {
    return state.snapshots[state.snapshots.length - 1].timestamp;
  }
  return state.rows.reduce((max, row) => Math.max(max, row.timestamp), 0);
}

function filterEntriesByLastDays(entries, latestTimestamp, days) {
  const windowSeconds = days * 24 * 60 * 60;
  const start = latestTimestamp - windowSeconds;
  return (entries || []).filter((entry) => entry.timestamp >= start && entry.timestamp <= latestTimestamp);
}

function getPopulationEntries(entries) {
  const items = entries || [];
  const hasAvailabilityFlag = items.some(
    (entry) => entry?.availability === 0 || entry?.availability === 1
  );
  if (hasAvailabilityFlag) {
    return {
      entries: items.filter((entry) => entry?.availability !== 0),
      mode: "online-flag",
    };
  }

  // Fallback for old CSVs (no online/offline flag):
  // treat 0 players as "not population" to avoid mixing OFF/ON into population stats.
  return {
    entries: items.filter((entry) => Number(entry?.onlinePlayers) > 0 || Number(entry?.maxplayers) === 0),
    mode: "zero-filter",
  };
}

function getCompareServerOptions() {
  return state.servers.map((server) => {
    const subtitle = getServerSubtitle(server);
    const text = `${getServerDisplayName(server)}${subtitle ? ` (${subtitle})` : ""}`;
    return {
      value: server.id,
      text,
      searchText: [
        server.id,
        getServerDisplayName(server),
        subtitle,
        server.gamemode,
        server.mapname,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase(),
    };
  });
}

function setSelectOptions(selectElement, options, emptyText) {
  if (!selectElement) {
    return;
  }
  selectElement.innerHTML = "";
  if (!options.length) {
    const option = document.createElement("option");
    option.textContent = emptyText;
    option.value = "";
    selectElement.appendChild(option);
    return;
  }
  options.forEach((item) => {
    const option = document.createElement("option");
    option.value = item.value;
    option.textContent = item.text;
    selectElement.appendChild(option);
  });
}

function chooseDefaultCompareIds() {
  if (!state.servers.length) {
    state.compareServerAId = null;
    state.compareServerBId = null;
    return;
  }
  if (!state.compareServerAId) {
    state.compareServerAId = state.servers[0]?.id || null;
  }
  if (!state.compareServerBId) {
    state.compareServerBId = state.servers[1]?.id || state.servers[0]?.id || null;
  }
}

function updateCompareOptions() {
  if (!elements.compareSelectA || !elements.compareSelectB) {
    return;
  }

  chooseDefaultCompareIds();
  const options = getCompareServerOptions();
  const optionValues = new Set(options.map((item) => item.value));

  const updateSide = ({ query, selectElement, currentValue, setValue, fallbackValue }) => {
    const normalizedQuery = String(query || "").trim().toLowerCase();
    const visibleOptions = normalizedQuery
      ? options.filter((option) => option.searchText.includes(normalizedQuery))
      : options;

    if (!options.length) {
      setSelectOptions(selectElement, [], "No servers available");
      setValue(null);
      return;
    }

    if (!visibleOptions.length) {
      setSelectOptions(selectElement, [], "No matching servers");
      setValue(null);
      return;
    }

    setSelectOptions(selectElement, visibleOptions, "No matching servers");

    let nextValue = currentValue;
    if (!nextValue || !optionValues.has(nextValue)) {
      nextValue = fallbackValue;
    }
    if (!visibleOptions.some((option) => option.value === nextValue)) {
      nextValue = visibleOptions[0].value;
    }

    selectElement.value = nextValue || "";
    setValue(selectElement.value || null);
  };

  updateSide({
    query: state.compareSearchQueryA,
    selectElement: elements.compareSelectA,
    currentValue: state.compareServerAId,
    setValue: (value) => {
      state.compareServerAId = value;
    },
    fallbackValue: state.compareServerAId || state.servers[0]?.id || null,
  });

  updateSide({
    query: state.compareSearchQueryB,
    selectElement: elements.compareSelectB,
    currentValue: state.compareServerBId,
    setValue: (value) => {
      state.compareServerBId = value;
    },
    fallbackValue: state.compareServerBId || state.servers[1]?.id || state.servers[0]?.id || null,
  });
}

function computeCompareModel(server, latestTimestamp) {
  const windowDays = 30;
  const entriesInRange = filterEntriesByLastDays(server?.entries || [], latestTimestamp, windowDays);
  const populationResult = getPopulationEntries(entriesInRange);
  const populationEntries = populationResult.entries;
  const points = populationEntries
    .map((entry) => ({
      t: Number(entry.timestamp),
      v: Number(entry.onlinePlayers),
      cap: Math.max(0, Number(entry.maxplayers) || 0),
    }))
    .filter((point) => Number.isFinite(point.t) && Number.isFinite(point.v));
  const metrics = computeSeriesMetrics(points, "30d");
  const spanSeconds = metrics.n > 1 ? Math.max(0, metrics.lastTs - metrics.sinceTs) : 0;
  const spanHours = spanSeconds / 3600;
  const spanDays = spanSeconds / 86400;
  const fullDay = spanDays >= 2;
  const coverageLabel = metrics.n
    ? fullDay
      ? `Data ${fmtInt(metrics.n)} sampel | ${fmtDec1(Math.min(30, spanDays))} / 30 hari`
      : `Data baru ${Math.max(1, Math.round(spanHours))} jam`
    : "Data: belum cukup";

  const avg = metrics.n ? metrics.mean : null;
  const peak = metrics.n ? metrics.max : null;
  const floor = metrics.n ? metrics.min : null;
  const speedPerDay = fullDay && metrics.n > 1 && spanDays > 0 ? metrics.delta / spanDays : null;
  const spanChange = !fullDay && metrics.n > 1 ? metrics.delta : null;
  const spanChangeLabel = !fullDay && metrics.n > 1 ? `${fmtSignedInt(metrics.delta)} dalam ${Math.max(1, Math.round(spanHours))} jam` : null;
  const stability = metrics.vol !== null && Number.isFinite(metrics.vol) ? metrics.vol : null;

  return {
    coverageLabel,
    populationMode: populationResult.mode,
    fullDay,
    spanHours,
    metrics: {
      speedPerDay,
      spanChange,
      spanChangeLabel,
      avg,
      peak,
      floor,
      stability,
      maxplayers: Number(server?.latest?.maxplayers ?? 0),
    },
    raw: metrics,
  };
}

function formatCompareValue(value, { decimals = 0 } = {}) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "N/A";
  }
  return new Intl.NumberFormat("id-ID", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Number(value));
}

function getCompareTone(aValue, bValue, higherIsBetter) {
  if (!Number.isFinite(aValue) || !Number.isFinite(bValue)) {
    return { a: "neutral", b: "neutral" };
  }
  const diff = Number(aValue) - Number(bValue);
  if (Math.abs(diff) < 1e-9) {
    return { a: "tie", b: "tie" };
  }
  const aWins = higherIsBetter ? diff > 0 : diff < 0;
  return { a: aWins ? "up" : "down", b: aWins ? "down" : "up" };
}

function pad2(value) {
  return String(value).padStart(2, "0");
}

function truncateCompareName(name, maxLength = 28) {
  const text = String(name || "");
  if (text.length <= maxLength) {
    return text;
  }
  return `${text.slice(0, maxLength - 1)}…`;
}

function buildCompareExtras(server, model, latestTimestamp) {
  const latest = server?.latest || {};
  const nowPlayers = Math.max(0, Number(latest.onlinePlayers) || 0);
  const maxPlayers = Math.max(0, Number(latest.maxplayers) || 0);
  const occupancyPct = maxPlayers > 0 ? (nowPlayers / maxPlayers) * 100 : null;

  const totalPlayers = state.servers.reduce(
    (sum, item) => sum + Math.max(0, Number(item.latest?.onlinePlayers) || 0),
    0
  );
  const sharePct = totalPlayers > 0 ? (nowPlayers / totalPlayers) * 100 : null;

  const ranked = state.servers.slice().sort((left, right) => {
    const diff =
      Math.max(0, Number(right.latest?.onlinePlayers) || 0) -
      Math.max(0, Number(left.latest?.onlinePlayers) || 0);
    if (diff !== 0) {
      return diff;
    }
    return String(left.id).localeCompare(String(right.id));
  });
  const rankIndex = ranked.findIndex((item) => item.id === server.id);
  const rank = rankIndex >= 0 ? rankIndex + 1 : null;

  const record = getMonthlyRecordForServer(server.id);
  const rawDeltaPct = model?.raw ? model.raw.deltaPct : null;
  const changePct =
    rawDeltaPct !== null && rawDeltaPct !== undefined && Number.isFinite(Number(rawDeltaPct))
      ? Number(rawDeltaPct)
      : null;

  const entriesInRange = filterEntriesByLastDays(server.entries || [], latestTimestamp, 30);
  const populationEntries = getPopulationEntries(entriesInRange).entries;
  const points = populationEntries
    .map((entry) => ({
      t: Number(entry.timestamp),
      v: Math.max(0, Number(entry.onlinePlayers) || 0),
    }))
    .filter((point) => Number.isFinite(point.t) && Number.isFinite(point.v));

  const hourBuckets = new Map();
  points.forEach((point) => {
    const hour = Number(getDateParts(point.t).hour);
    if (!Number.isFinite(hour)) {
      return;
    }
    const bucket = hourBuckets.get(hour) || { sum: 0, count: 0 };
    bucket.sum += point.v;
    bucket.count += 1;
    hourBuckets.set(hour, bucket);
  });
  let busiest = null;
  hourBuckets.forEach((bucket, hour) => {
    if (!bucket.count) {
      return;
    }
    const avg = bucket.sum / bucket.count;
    if (!busiest || avg > busiest.avg) {
      busiest = { hour, avg, count: bucket.count };
    }
  });

  let volatility = null;
  if (points.length >= 2) {
    const mean = points.reduce((sum, point) => sum + point.v, 0) / points.length;
    const variance =
      points.reduce((sum, point) => sum + (point.v - mean) * (point.v - mean), 0) / points.length;
    volatility = Math.sqrt(variance);
  }

  return {
    nowPlayers,
    maxPlayers,
    occupancyPct,
    sharePct,
    rank,
    rankTotal: ranked.length,
    record,
    changePct,
    busiest,
    volatility,
    points,
  };
}

function buildCompareRows(modelA, modelB, extraA, extraB) {
  const rows = [];
  const addRow = (row) => {
    const aNum = Number.isFinite(row.aNum) ? Number(row.aNum) : null;
    const bNum = Number.isFinite(row.bNum) ? Number(row.bNum) : null;
    let winner = null;
    let decided = false;
    let tie = false;
    if (aNum !== null && bNum !== null) {
      decided = true;
      if (Math.abs(aNum - bNum) < 1e-9) {
        tie = true;
      } else {
        const aBetter = row.higherIsBetter ? aNum > bNum : aNum < bNum;
        winner = aBetter ? "a" : "b";
      }
    }
    rows.push({
      key: row.key,
      label: row.label,
      aText: row.aText,
      bText: row.bText,
      aNum,
      bNum,
      higherIsBetter: row.higherIsBetter !== false,
      counted: row.counted !== false,
      winner,
      decided,
      tie,
    });
  };

  const pctText = (value) => (value === null || value === undefined ? "N/A" : `${fmtDec1(value)}%`);

  addRow({
    key: "now",
    label: "Pemain sekarang",
    aNum: extraA.nowPlayers,
    bNum: extraB.nowPlayers,
    higherIsBetter: true,
    aText: formatNumber(extraA.nowPlayers),
    bText: formatNumber(extraB.nowPlayers),
  });

  addRow({
    key: "changePct",
    label: "Perubahan %",
    aNum: extraA.changePct,
    bNum: extraB.changePct,
    higherIsBetter: true,
    aText: extraA.changePct === null ? "N/A" : fmtSignedPct(extraA.changePct),
    bText: extraB.changePct === null ? "N/A" : fmtSignedPct(extraB.changePct),
  });

  addRow({
    key: "share",
    label: "Market share",
    aNum: extraA.sharePct,
    bNum: extraB.sharePct,
    higherIsBetter: true,
    aText: pctText(extraA.sharePct),
    bText: pctText(extraB.sharePct),
  });

  addRow({
    key: "rank",
    label: "Rank",
    aNum: extraA.rank,
    bNum: extraB.rank,
    higherIsBetter: false,
    aText: extraA.rank === null ? "N/A" : `#${extraA.rank} / ${extraA.rankTotal}`,
    bText: extraB.rank === null ? "N/A" : `#${extraB.rank} / ${extraB.rankTotal}`,
  });

  addRow({
    key: "record",
    label: "Record bulan",
    aNum: extraA.record,
    bNum: extraB.record,
    higherIsBetter: true,
    aText: extraA.record === null ? "N/A" : formatNumber(extraA.record),
    bText: extraB.record === null ? "N/A" : formatNumber(extraB.record),
  });

  addRow({
    key: "occupancy",
    label: "% slot terisi",
    aNum: extraA.occupancyPct,
    bNum: extraB.occupancyPct,
    higherIsBetter: true,
    aText: pctText(extraA.occupancyPct),
    bText: pctText(extraB.occupancyPct),
  });

  const busiestText = (busiest) => {
    if (!busiest) {
      return "N/A";
    }
    const start = pad2(busiest.hour);
    const end = pad2((busiest.hour + 1) % 24);
    return `${start}.00–${end}.00 WIB · avg ${fmtInt(Math.round(busiest.avg))}`;
  };

  addRow({
    key: "busiest",
    label: "Jam ramai",
    aNum: extraA.busiest ? extraA.busiest.avg : null,
    bNum: extraB.busiest ? extraB.busiest.avg : null,
    higherIsBetter: true,
    aText: busiestText(extraA.busiest),
    bText: busiestText(extraB.busiest),
  });

  addRow({
    key: "volatility",
    label: "Volatilitas (simpangan baku)",
    aNum: extraA.volatility,
    bNum: extraB.volatility,
    higherIsBetter: false,
    aText: extraA.volatility === null ? "N/A" : formatCompareValue(extraA.volatility, { decimals: 2 }),
    bText: extraB.volatility === null ? "N/A" : formatCompareValue(extraB.volatility, { decimals: 2 }),
  });

  const isShortSpan = !modelA.fullDay || !modelB.fullDay;
  const speedA = modelA.fullDay ? modelA.metrics.speedPerDay : modelA.metrics.spanChange;
  const speedB = modelB.fullDay ? modelB.metrics.speedPerDay : modelB.metrics.spanChange;
  addRow({
    key: "speedPerDay",
    label: "Kecepatan naik (per hari)",
    aNum: speedA,
    bNum: speedB,
    higherIsBetter: true,
    aText: modelA.fullDay
      ? formatCompareValue(modelA.metrics.speedPerDay, { decimals: 2 })
      : modelA.metrics.spanChangeLabel || "Data belum cukup",
    bText: modelB.fullDay
      ? formatCompareValue(modelB.metrics.speedPerDay, { decimals: 2 })
      : modelB.metrics.spanChangeLabel || "Data belum cukup",
  });
  rows[rows.length - 1].shortSpan = isShortSpan;

  [
    { key: "avg", label: "Rata-rata player", decimals: 0, higherIsBetter: true },
    { key: "peak", label: "Tertinggi (peak)", decimals: 0, higherIsBetter: true },
    { key: "floor", label: "Terendah (floor)", decimals: 0, higherIsBetter: true },
    { key: "stability", label: "Stabilitas (naik-turun %, gap-aware)", decimals: 2, higherIsBetter: false },
  ].forEach((row) => {
    addRow({
      key: row.key,
      label: row.label,
      aNum: modelA.metrics[row.key],
      bNum: modelB.metrics[row.key],
      higherIsBetter: row.higherIsBetter,
      aText: formatCompareValue(modelA.metrics[row.key], { decimals: row.decimals }),
      bText: formatCompareValue(modelB.metrics[row.key], { decimals: row.decimals }),
    });
  });

  addRow({
    key: "maxplayers",
    label: "Max player (capacity)",
    aNum: modelA.metrics.maxplayers,
    bNum: modelB.metrics.maxplayers,
    higherIsBetter: true,
    counted: false,
    aText: formatCompareValue(modelA.metrics.maxplayers, { decimals: 0 }),
    bText: formatCompareValue(modelB.metrics.maxplayers, { decimals: 0 }),
  });

  return rows;
}

function buildCompareVerdict(serverA, serverB, modelA, modelB, extraA, extraB, rows) {
  const nameA = getServerDisplayName(serverA);
  const nameB = getServerDisplayName(serverB);
  const shortA = truncateCompareName(nameA);
  const shortB = truncateCompareName(nameB);

  const scoredRows = rows.filter((row) => row.counted && row.decided);
  const winsA = scoredRows.filter((row) => row.winner === "a").length;
  const winsB = scoredRows.filter((row) => row.winner === "b").length;
  const total = scoredRows.length;

  const nowA = extraA.nowPlayers;
  const nowB = extraB.nowPlayers;
  const maxNow = Math.max(nowA, nowB);
  const minNow = Math.min(nowA, nowB);
  const diff = Math.abs(nowA - nowB);
  const smallIsA = nowA <= nowB;
  const small = smallIsA ? shortA : shortB;
  const big = smallIsA ? shortB : shortA;
  const smallExtra = smallIsA ? extraA : extraB;
  const bigExtra = smallIsA ? extraB : extraA;
  const ratio = minNow > 0 ? maxNow / minNow : null;

  const rowWinnerIsSmall = (key) => {
    const row = rows.find((item) => item.key === key);
    if (!row || !row.winner) {
      return false;
    }
    return smallIsA ? row.winner === "a" : row.winner === "b";
  };

  const fmtPctSignedValue = (value) => {
    if (value === null || value === undefined || !Number.isFinite(Number(value))) {
      return "0,0";
    }
    const n = Number(value);
    return `${n > 0 ? "+" : ""}${fmtDec1(n)}`;
  };

  const changeA = extraA.changePct;
  const changeB = extraB.changePct;
  const bothDown =
    changeA !== null && changeB !== null && changeA < 0 && changeB < 0;
  const less = bothDown ? (changeA >= changeB ? shortA : shortB) : shortA;
  const hours = Math.max(
    1,
    Math.round(Math.max(Number(modelA.spanHours) || 0, Number(modelB.spanHours) || 0))
  );

  const facts = {
    dataThin: !modelA.fullDay || !modelB.fullDay,
    winsA,
    winsB,
    sizeGap: ratio === null ? 0 : ratio,
    smallWinsStability: rowWinnerIsSmall("volatility") || rowWinnerIsSmall("stability"),
    smallWinsGrowth: rowWinnerIsSmall("changePct") || rowWinnerIsSmall("speedPerDay"),
    closeRace: maxNow > 0 && diff <= maxNow * 0.05,
    bothDown,
  };

  const data = {
    a: shortA,
    b: shortB,
    winsA,
    winsB,
    total,
    hours,
    ratio: ratio === null ? "0,0" : fmtDec1(ratio),
    small,
    big,
    smallPct: fmtPctSignedValue(smallExtra.changePct),
    bigPct: fmtPctSignedValue(bigExtra.changePct),
    diff: fmtInt(diff),
    less,
  };

  const seed = `${serverA.id}|${serverB.id}|${state.selectedRange}|${total}`;
  let verdict = null;
  if (typeof window !== "undefined" && window.SampStory && typeof window.SampStory.renderVs === "function") {
    verdict = window.SampStory.renderVs(facts, data, seed);
  }
  if (!verdict) {
    verdict = `${shortA} menang ${winsA} kategori, ${shortB} menang ${winsB}.`;
  }

  return { verdict, winsA, winsB, total, nameA, nameB, shortA, shortB };
}

function buildCompareDuelText(verdictInfo, rows, latestTimestamp) {
  const lines = [];
  lines.push(`HASIL DUEL ISSG — ${verdictInfo.nameA} vs ${verdictInfo.nameB}`);
  lines.push(verdictInfo.verdict);
  lines.push(`Skor: A ${verdictInfo.winsA} - ${verdictInfo.winsB} B (Max player tidak dihitung)`);
  lines.push("");
  rows.forEach((row) => {
    const markA = row.winner === "a" ? " ✓" : row.tie ? " =" : "";
    const markB = row.winner === "b" ? " ✓" : row.tie ? " =" : "";
    lines.push(`${row.label}: A ${row.aText}${markA} | B ${row.bText}${markB}`);
  });
  lines.push("");
  lines.push(`Data per ${formatSnapshotTimestamp(latestTimestamp)} · ISSG Terminal`);
  return lines.join("\n");
}

function drawCompareChart(extraA, extraB, serverA, serverB) {
  const canvas = document.getElementById("compareChart");
  if (!canvas) {
    return;
  }
  if (state.compareChart) {
    state.compareChart.destroy();
    state.compareChart = null;
  }
  if (!window.Chart) {
    return;
  }
  const pointsA = (extraA.points || []).map((point) => ({ x: point.t * 1000, y: point.v }));
  const pointsB = (extraB.points || []).map((point) => ({ x: point.t * 1000, y: point.v }));
  if (!pointsA.length && !pointsB.length) {
    return;
  }
  const nameA = truncateCompareName(getServerDisplayName(serverA), 24);
  const nameB = truncateCompareName(getServerDisplayName(serverB), 24);
  const colorA = "#f59e0b";
  const colorB = "#38bdf8";

  state.compareChart = new Chart(canvas, {
    type: "line",
    data: {
      datasets: [
        {
          label: `A · ${nameA}`,
          data: pointsA,
          borderColor: colorA,
          backgroundColor: "rgba(245, 158, 11, 0.14)",
          borderWidth: 2,
          fill: true,
          tension: 0.25,
          pointRadius: 0,
          pointHitRadius: 6,
          spanGaps: false,
          yAxisID: "yA",
        },
        {
          label: `B · ${nameB}`,
          data: pointsB,
          borderColor: colorB,
          backgroundColor: "rgba(56, 189, 248, 0.14)",
          borderWidth: 2,
          fill: true,
          tension: 0.25,
          pointRadius: 0,
          pointHitRadius: 6,
          spanGaps: false,
          yAxisID: "yB",
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: "nearest", axis: "x", intersect: false },
      plugins: {
        legend: {
          labels: { color: "#cbd5e1", usePointStyle: true, boxWidth: 10 },
        },
        tooltip: {
          callbacks: {
            title(items) {
              const first = items[0];
              return first ? formatSnapshotTimestamp(first.parsed.x / 1000) : "";
            },
            label(item) {
              return `${item.dataset.label}: ${fmtInt(item.parsed.y)} pemain`;
            },
          },
        },
      },
      scales: {
        x: {
          type: "linear",
          ticks: {
            color: "#94a3b8",
            maxTicksLimit: 6,
            callback(value) {
              const parts = getDateParts(Math.round(Number(value) / 1000));
              return `${parts.day} ${parts.month} ${parts.hour}.${parts.minute}`;
            },
          },
          grid: { color: "rgba(148, 163, 184, 0.08)" },
        },
        yA: {
          stack: "duel",
          position: "left",
          beginAtZero: true,
          title: { display: true, text: `A · ${nameA}`, color: colorA },
          ticks: { color: colorA, precision: 0, maxTicksLimit: 4 },
          grid: { color: "rgba(245, 158, 11, 0.08)" },
        },
        yB: {
          stack: "duel",
          position: "left",
          beginAtZero: true,
          title: { display: true, text: `B · ${nameB}`, color: colorB },
          ticks: { color: colorB, precision: 0, maxTicksLimit: 4 },
          grid: { color: "rgba(56, 189, 248, 0.08)" },
        },
      },
    },
  });
}

function renderCompare() {
  if (!elements.compareStats) {
    return;
  }

  if (!state.servers.length) {
    elements.compareStats.innerHTML = `<div class="compare-empty-state">Belum ada data server untuk dibandingkan.</div>`;
    state.compareLastCopy = null;
    if (state.compareChart) {
      state.compareChart.destroy();
      state.compareChart = null;
    }
    return;
  }

  const serverA = state.servers.find((server) => server.id === state.compareServerAId) || null;
  const serverB = state.servers.find((server) => server.id === state.compareServerBId) || null;

  if (!serverA || !serverB) {
    elements.compareStats.innerHTML = `<div class="compare-empty-state">Pilih Server A dan Server B untuk mulai compare.</div>`;
    state.compareLastCopy = null;
    if (state.compareChart) {
      state.compareChart.destroy();
      state.compareChart = null;
    }
    return;
  }

  const latestTimestamp = getLatestSnapshotTimestamp();
  const modelA = computeCompareModel(serverA, latestTimestamp);
  const modelB = computeCompareModel(serverB, latestTimestamp);
  const extraA = buildCompareExtras(serverA, modelA, latestTimestamp);
  const extraB = buildCompareExtras(serverB, modelB, latestTimestamp);

  if (elements.compareNote) {
    const modeNote =
      modelA.populationMode === "zero-filter" || modelB.populationMode === "zero-filter"
        ? " (CSV lama: 0 dianggap OFF)"
        : "";
    elements.compareNote.textContent = `Range tetap: 30 hari terakhir${modeNote}. ${modelA.coverageLabel} | ${modelB.coverageLabel}`;
  }

  const nameA = escapeHtml(getServerDisplayName(serverA));
  const nameB = escapeHtml(getServerDisplayName(serverB));

  const rows = buildCompareRows(modelA, modelB, extraA, extraB);
  const verdictInfo = buildCompareVerdict(serverA, serverB, modelA, modelB, extraA, extraB, rows);
  state.compareLastCopy = buildCompareDuelText(verdictInfo, rows, latestTimestamp);

  const gridCells = [];
  gridCells.push(`
    <div class="compare-verdict">
      <div class="compare-verdict-body">
        <div class="compare-verdict-text">${escapeHtml(verdictInfo.verdict)}</div>
        <div class="compare-verdict-note">Verdict dari ${verdictInfo.total} kategori dinilai · Max player tidak dihitung</div>
      </div>
      <div class="compare-verdict-score" title="Skor duel kategori">A ${verdictInfo.winsA} - ${verdictInfo.winsB} B</div>
    </div>
  `);
  gridCells.push(`<div class="compare-head compare-head-empty"></div>`);
  gridCells.push(`<div class="compare-head">A · ${nameA}</div>`);
  gridCells.push(`<div class="compare-head">B · ${nameB}</div>`);
  gridCells.push(`<div class="compare-divider"></div>`);

  rows.forEach((row) => {
    const tones = getCompareTone(row.aNum, row.bNum, row.higherIsBetter);
    const markA = row.winner === "a" ? '<span class="compare-win" aria-label="menang">▲</span>' : "";
    const markB = row.winner === "b" ? '<span class="compare-win" aria-label="menang">▲</span>' : "";
    gridCells.push(`<div class="compare-label">${escapeHtml(row.label)}</div>`);
    gridCells.push(`<div class="compare-value ${tones.a}">${escapeHtml(row.aText)}${markA}</div>`);
    gridCells.push(`<div class="compare-value ${tones.b}">${escapeHtml(row.bText)}${markB}</div>`);
  });

  elements.compareStats.innerHTML = gridCells.join("");
  drawCompareChart(extraA, extraB, serverA, serverB);
}

function computeMedian(values) {
  const numeric = values.filter((value) => Number.isFinite(value)).slice().sort((a, b) => a - b);
  if (!numeric.length) {
    return 0;
  }
  const middleIndex = Math.floor(numeric.length / 2);
  if (numeric.length % 2 === 1) {
    return numeric[middleIndex];
  }
  return (numeric[middleIndex - 1] + numeric[middleIndex]) / 2;
}

function getSamplingIntervalSeconds(items) {
  if (!items || items.length <= 1) {
    return 0;
  }
  const deltas = [];
  for (let index = 1; index < items.length; index += 1) {
    const delta = Number(items[index].timestamp) - Number(items[index - 1].timestamp);
    if (Number.isFinite(delta) && delta > 0) {
      deltas.push(delta);
    }
  }
  return computeMedian(deltas);
}

function buildServerTimeline(server, rangeKey) {
  const snapshotsInRange = filterByRange(state.snapshots, rangeKey);
  if (!snapshotsInRange.length) {
    return [];
  }

  const entriesByTimestamp = new Map();
  (server?.entries || []).forEach((entry) => {
    entriesByTimestamp.set(entry.timestamp, entry);
  });

  let lastMaxplayers = 0;
  return snapshotsInRange.map((snapshot) => {
    const entry = entriesByTimestamp.get(snapshot.timestamp);
    if (entry) {
      const maxplayers = Number(entry.maxplayers || 0);
      if (Number.isFinite(maxplayers) && maxplayers > 0) {
        lastMaxplayers = maxplayers;
      }
      const hasExplicitAvailability = entry.availability === 0 || entry.availability === 1;
      const isExplicitOffline = entry.availability === 0;
      const isHeuristicOffline =
        !hasExplicitAvailability && Number(entry.onlinePlayers) === 0 && Number(entry.maxplayers) > 0;
      const availability = isExplicitOffline || isHeuristicOffline ? 0 : 1;
      return {
        timestamp: snapshot.timestamp,
        onlinePlayers: availability ? Number(entry.onlinePlayers) : null,
        maxplayers: Number(entry.maxplayers || lastMaxplayers || 0),
        weather: entry.weather ?? "",
        availability,
      };
    }
    return {
      timestamp: snapshot.timestamp,
      onlinePlayers: null,
      maxplayers: Number(lastMaxplayers || 0),
      weather: "",
      availability: 0,
    };
  });
}

const EXPECTED_INTERVAL_SECONDS = {
  "10m": 60,
  "1h": 60,
  "6h": 300,
  "12h": 600,
  "24h": 900,
  "7d": 7200,
  "30d": 21600,
};
const ID_INT_FORMAT = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });
const ID_DEC1_FORMAT = new Intl.NumberFormat("id-ID", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const VOLATILITY_HYSTERESIS = new Map();

function fmtInt(value) {
  return Number.isFinite(value) ? ID_INT_FORMAT.format(Math.round(value)) : "—";
}

function fmtDec1(value) {
  return Number.isFinite(value) ? ID_DEC1_FORMAT.format(value) : "—";
}

function fmtPct(value) {
  return Number.isFinite(value) ? `${fmtDec1(value)}%` : "—";
}

function fmtSignedPct(value) {
  if (!Number.isFinite(value)) {
    return "—";
  }
  const clean = Math.abs(value) < 0.05 ? 0 : value;
  return `${clean > 0 ? "+" : ""}${fmtDec1(clean)}%`;
}

function fmtSignedInt(value) {
  if (!Number.isFinite(value)) {
    return "—";
  }
  const rounded = Math.round(value);
  return `${rounded > 0 ? "+" : ""}${ID_INT_FORMAT.format(rounded)}`;
}

function fmtWibTime(unixSeconds) {
  if (!unixSeconds) {
    return "—";
  }
  const parts = getDateParts(unixSeconds);
  return `${parts.hour}.${parts.minute} WIB`;
}

function fmtWibShort(unixSeconds) {
  if (!unixSeconds) {
    return "—";
  }
  const parts = getDateParts(unixSeconds);
  return `${parts.day} ${parts.month} ${parts.hour}.${parts.minute} WIB`;
}

function fmtWibHour(unixSeconds) {
  if (!unixSeconds) {
    return "—";
  }
  return `${getDateParts(unixSeconds).hour}.00`;
}

function getInsightRangeLabel(rangeKey) {
  if (rangeKey === "all") {
    return "Semua Data";
  }
  return getRangeLabel(rangeKey);
}

function truncateText(value, maxLength) {
  const clean = String(value ?? "")
    .replaceAll("{", "(")
    .replaceAll("}", ")")
    .trim();
  if (clean.length <= maxLength) {
    return clean;
  }
  return `${clean.slice(0, Math.max(0, maxLength - 1))}…`;
}

function getWorldWibDateKey(unixSeconds) {
  if (!unixSeconds) {
    return "";
  }
  const parts = getDateParts(unixSeconds);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function getPeriodKey(latestTs, rangeKey) {
  if (!latestTs) {
    return "none";
  }
  const seconds = getRangeSeconds(rangeKey);
  const dateKey = getWorldWibDateKey(latestTs);
  if (seconds === null || seconds >= 24 * 60 * 60) {
    return dateKey;
  }
  return `${dateKey}-${getDateParts(latestTs).hour}`;
}

function getWibDateKey(unixSeconds) {
  const parts = getDateParts(unixSeconds);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function getYesterdayComparator({ ts, value, serverId }) {
  const snapshots = state.weekSnapshots || [];
  if (!snapshots.length || !Number.isFinite(Number(ts)) || !Number.isFinite(Number(value))) {
    return { available: false, text: "vs jam yang sama kemarin: belum ada pembanding" };
  }
  const target = Number(ts) - 86400;
  let best = null;
  let bestDistance = Infinity;
  snapshots.forEach((snapshot) => {
    const distance = Math.abs(snapshot.timestamp - target);
    if (distance <= 3600 && distance < bestDistance) {
      let candidate;
      if (serverId) {
        const entry = (snapshot.entries || []).find((row) => `${row.ip}:${row.port}` === serverId);
        candidate = entry ? Number(entry.onlinePlayers) : NaN;
      } else {
        candidate = Number(snapshot.totalPlayers);
      }
      if (Number.isFinite(candidate) && candidate > 0) {
        best = { timestamp: snapshot.timestamp, value: candidate };
        bestDistance = distance;
      }
    }
  });
  if (!best) {
    return { available: false, text: "vs jam yang sama kemarin: belum ada pembanding" };
  }
  const pct = ((Number(value) - best.value) / best.value) * 100;
  return {
    available: true,
    yesterdayValue: best.value,
    yesterdayTs: best.timestamp,
    pct,
    text: `vs jam yang sama kemarin: ${fmtSignedPct(pct)}`,
  };
}

function getIssgDeltaInfo(rangeKey) {
  const rangeSnapshots = filterByRange(state.snapshots || [], rangeKey);
  if (!rangeSnapshots.length) {
    return { sinceTs: 0, sinceLabel: "", baselineTs: 0, delta: 0, pct: null };
  }
  const latest = rangeSnapshots[rangeSnapshots.length - 1];
  const baselineIndex = getBaselineIndexForRange(rangeSnapshots, rangeKey);
  const baseline = baselineIndex >= 0 ? rangeSnapshots[baselineIndex] : latest;
  const latestValue = Number(latest.totalPlayers) || 0;
  const baselineValue = Number(baseline.totalPlayers) || 0;
  return {
    sinceTs: baseline.timestamp,
    sinceLabel: fmtWibTime(baseline.timestamp),
    baselineTs: baseline.timestamp,
    delta: latestValue - baselineValue,
    pct: baselineValue > 0 ? ((latestValue - baselineValue) / baselineValue) * 100 : null,
  };
}

function getMonthlyRecordForServer(serverId) {
  const months = state.availableLeaderboardMonths || [];
  if (!months.length || !serverId) {
    return null;
  }
  const monthKey = months[months.length - 1];
  const rows = state.monthlyLeaderboardByMonth.get(monthKey) || [];
  const found = rows.find((item) => item.id === serverId);
  const peak = Number(found?.peakPlayers);
  return Number.isFinite(peak) && peak > 0 ? peak : null;
}

function getMonthlyRecordForIssg() {
  const snapshots = state.snapshots || [];
  if (snapshots.length < 2) {
    return null;
  }
  const latestTs = snapshots[snapshots.length - 1].timestamp;
  const monthKey = getWibDateKey(latestTs).slice(0, 7);
  const monthPoints = snapshots.filter((snapshot) => getWibDateKey(snapshot.timestamp).slice(0, 7) === monthKey);
  if (monthPoints.length < 2) {
    return null;
  }
  const spanSeconds = monthPoints[monthPoints.length - 1].timestamp - monthPoints[0].timestamp;
  if (spanSeconds < 12 * 3600 * 1000) {
    return null;
  }
  return monthPoints.reduce((max, snapshot) => Math.max(max, Number(snapshot.totalPlayers) || 0), 0) || null;
}

function fnv1a(text) {
  const input = String(text ?? "");
  let hash = 0x811c9dc5;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

function computeSeriesMetrics(series, rangeKey) {
  const rangeSeconds = getRangeSeconds(rangeKey);
  const gapThreshold = getChartGapThresholdSeconds(rangeKey);
  const rawPoints = Array.isArray(series) ? series : series?.points || [];
  const normalized = rawPoints
    .map((point) => ({
      t: Number(point?.t ?? point?.timestamp),
      v: Number(point?.v ?? point?.onlinePlayers ?? point?.issg),
      cap: Math.max(0, Number(point?.cap ?? point?.maxplayers ?? 0) || 0),
    }))
    .filter((point) => Number.isFinite(point.t) && Number.isFinite(point.v))
    .sort((left, right) => left.t - right.t);

  const points = [];
  normalized.forEach((point) => {
    if (points.length && points[points.length - 1].t === point.t) {
      points[points.length - 1] = point;
    } else {
      points.push(point);
    }
  });

  const positiveDts = [];
  for (let index = 1; index < points.length; index += 1) {
    const dt = points[index].t - points[index - 1].t;
    if (Number.isFinite(dt) && dt > 0) {
      positiveDts.push(dt);
    }
  }
  const expectedInterval =
    EXPECTED_INTERVAL_SECONDS[rangeKey] ||
    (positiveDts.length ? computeMedian(positiveDts) : 60);

  if (!points.length) {
    return {
      pts: [],
      n: 0,
      pairs: 0,
      E: expectedInterval,
      validSec: 0,
      coverage: 0,
      gapCount: 0,
      longestGapSec: 0,
      sinceTs: 0,
      lastTs: 0,
      first: null,
      latest: null,
      mean: 0,
      median: 0,
      min: null,
      max: null,
      minTs: 0,
      maxTs: 0,
      delta: 0,
      deltaPct: null,
      pct: 0,
      drawdownPct: 0,
      rate: null,
      flatRate: 1,
      vol: null,
      ups: 0,
      downs: 0,
      flips: 0,
      flipRate: 0,
      er: 0,
      events: [],
      latestEvent: null,
      gapJumps: [],
      latestGapJump: null,
      validPairs: [],
      gaps: [],
    };
  }

  const n = points.length;
  const sinceTs = points[0].t;
  const lastTs = points[n - 1].t;
  const values = points.map((point) => point.v);
  const first = values[0];
  const latest = values[n - 1];
  const mean = values.reduce((sum, value) => sum + value, 0) / n;
  const median = computeMedian(values);
  const min = Math.min(...values);
  const max = Math.max(...values);

  let minTs = sinceTs;
  let maxTs = sinceTs;
  values.forEach((value, index) => {
    if (value <= min) {
      minTs = points[index].t;
    }
    if (value >= max) {
      maxTs = points[index].t;
    }
  });

  const delta = latest - first;
  const deltaPct = first >= 10 ? (delta / first) * 100 : null;
  const pct = (values.filter((value) => value <= latest).length / n) * 100;
  const drawdownPct = max > 0 ? ((max - latest) / max) * 100 : 0;

  const validPairs = [];
  const gaps = [];
  let validSec = 0;
  for (let index = 1; index < n; index += 1) {
    const prev = points[index - 1];
    const cur = points[index];
    const dt = cur.t - prev.t;
    if (Number.isFinite(dt) && dt > 0 && dt <= gapThreshold) {
      validPairs.push({
        prevIndex: index - 1,
        curIndex: index,
        prev,
        cur,
        dt,
        d: cur.v - prev.v,
      });
      validSec += dt;
    } else if (Number.isFinite(dt) && dt > 0) {
      gaps.push({ prev, cur, dt });
    }
  }

  const pairs = validPairs.length;
  const gapCount = gaps.length;
  const longestGapSec = gaps.reduce((longest, gap) => Math.max(longest, gap.dt), 0);
  const coverageDenominator = rangeSeconds || (n > 1 ? lastTs - sinceTs : 0);
  const coverage = coverageDenominator > 0 ? Math.min(100, (validSec / coverageDenominator) * 100) : 0;

  const rateWindow = Math.max(4 * expectedInterval, rangeSeconds ?? Math.max(1, lastTs - sinceTs) / 8);
  let tailStart = n - 1;
  while (tailStart > 0) {
    const stepSeconds = points[tailStart].t - points[tailStart - 1].t;
    if (!Number.isFinite(stepSeconds) || stepSeconds <= 0 || stepSeconds > gapThreshold) {
      break;
    }
    if (points[tailStart - 1].t < lastTs - rateWindow) {
      break;
    }
    tailStart -= 1;
  }
  let rate = null;
  if (n - tailStart >= 3) {
    const slopes = [];
    for (let index = tailStart + 1; index < n; index += 1) {
      const stepSeconds = points[index].t - points[index - 1].t;
      if (stepSeconds > 0 && stepSeconds <= gapThreshold) {
        slopes.push(((points[index].v - points[index - 1].v) / stepSeconds) * 3600);
      }
    }
    if (slopes.length >= 2) {
      rate = computeMedian(slopes);
    }
  }
  const flatRate = Math.max(1, median * 0.01);

  const scaledChanges = [];
  validPairs.forEach((pair) => {
    if (pair.prev.v >= 10) {
      const change = ((pair.cur.v - pair.prev.v) / pair.prev.v) * 100 * Math.sqrt(900 / pair.dt);
      if (Number.isFinite(change)) {
        scaledChanges.push(change);
      }
    }
  });
  let vol = null;
  if (scaledChanges.length >= 8) {
    const center = computeMedian(scaledChanges);
    const madScaled = computeMedian(scaledChanges.map((value) => Math.abs(value - center)));
    vol = 1.4826 * madScaled;
  }

  const dead = Math.max(2, median * 0.01);
  let ups = 0;
  let downs = 0;
  let flips = 0;
  let lastSign = 0;
  let sumD = 0;
  let sumAbsD = 0;
  validPairs.forEach((pair) => {
    const difference = pair.d;
    sumD += difference;
    sumAbsD += Math.abs(difference);
    const sign = difference > dead ? 1 : difference < -dead ? -1 : 0;
    if (sign > 0) {
      ups += 1;
    } else if (sign < 0) {
      downs += 1;
    }
    if (sign !== 0) {
      if (lastSign !== 0 && sign !== lastSign) {
        flips += 1;
      }
      lastSign = sign;
    }
  });
  const flipRate = flips / Math.max(1, ups + downs - 1);
  const er = sumAbsD === 0 ? 0 : sumD / sumAbsD;

  const differences = validPairs.map((pair) => pair.d);
  const diffMedian = computeMedian(differences);
  const diffMad = computeMedian(differences.map((difference) => Math.abs(difference - diffMedian)));
  const isEventNew = (eventTs) => lastTs - eventTs <= rateWindow;
  const findRecoveryTime = (pair, isDrop, recoveryTarget) => {
    for (let index = pair.curIndex + 1; index < n; index += 1) {
      const stepSeconds = points[index].t - points[index - 1].t;
      if (!Number.isFinite(stepSeconds) || stepSeconds <= 0 || stepSeconds > gapThreshold) {
        break;
      }
      const recovered = isDrop ? points[index].v >= recoveryTarget : points[index].v <= recoveryTarget;
      if (recovered) {
        return points[index].t;
      }
    }
    return null;
  };
  const eventCandidates = [];
  validPairs.forEach((pair) => {
    const difference = pair.d;
    if (Math.abs(difference) < 10) {
      return;
    }
    if (pair.prev.v > 0 && Math.abs(difference / pair.prev.v) < 0.15) {
      return;
    }
    const zScore =
      diffMad === 0
        ? difference === diffMedian
          ? 0
          : Infinity
        : (0.6745 * (difference - diffMedian)) / diffMad;
    if (!(diffMad === 0 || Math.abs(zScore) >= 3.5)) {
      return;
    }

    const baseValues = [];
    let cursor = pair.prevIndex;
    while (cursor >= 0 && baseValues.length < 4) {
      baseValues.push(points[cursor].v);
      if (cursor === 0) {
        break;
      }
      const stepSeconds = points[cursor].t - points[cursor - 1].t;
      if (!Number.isFinite(stepSeconds) || stepSeconds <= 0 || stepSeconds > gapThreshold) {
        break;
      }
      cursor -= 1;
    }
    const base = computeMedian(baseValues);
    const isDrop = difference < 0;
    const recoveryTarget = isDrop ? base * 0.9 : base + 0.5 * difference;
    eventCandidates.push({
      type: isDrop ? "drop" : "spike",
      time: pair.cur.t,
      prevTime: pair.prev.t,
      from: pair.prev.v,
      to: pair.cur.v,
      delta: difference,
      pct: pair.prev.v > 0 ? Math.abs((difference / pair.prev.v) * 100) : null,
      base,
      recoveryTime: findRecoveryTime(pair, isDrop, recoveryTarget),
    });
  });

  const events = [];
  eventCandidates.forEach((candidate) => {
    const lastEvent = events.length ? events[events.length - 1] : null;
    // Langkah yang tepat merupakan titik pemulihan kejadian sebelumnya adalah pemulihan, bukan kejadian baru.
    if (lastEvent && lastEvent.type !== candidate.type && lastEvent.recoveryTime === candidate.time) {
      return;
    }
    const recoverySec = candidate.recoveryTime === null ? null : candidate.recoveryTime - candidate.time;
    events.push({
      type: candidate.type,
      time: candidate.time,
      prevTime: candidate.prevTime,
      from: candidate.from,
      to: candidate.to,
      delta: candidate.delta,
      pct: candidate.pct,
      base: candidate.base,
      recoveryTime: candidate.recoveryTime,
      recoverySec,
      recovered: recoverySec !== null,
      isNew: isEventNew(candidate.time),
    });
  });

  const gapJumps = [];
  gaps.forEach((gap) => {
    if (gap.prev.v >= 10 && Math.abs((gap.cur.v - gap.prev.v) / gap.prev.v) >= 0.25) {
      gapJumps.push({
        from: gap.prev.v,
        to: gap.cur.v,
        fromTime: gap.prev.t,
        toTime: gap.cur.t,
        dt: gap.dt,
        pct: Math.abs(((gap.cur.v - gap.prev.v) / gap.prev.v) * 100),
        signedPct: ((gap.cur.v - gap.prev.v) / gap.prev.v) * 100,
        isNew: isEventNew(gap.cur.t),
      });
    }
  });

  return {
    pts: points,
    n,
    pairs,
    E: expectedInterval,
    validSec,
    coverage,
    gapCount,
    longestGapSec,
    sinceTs,
    lastTs,
    first,
    latest,
    mean,
    median,
    min,
    max,
    minTs,
    maxTs,
    delta,
    deltaPct,
    pct,
    drawdownPct,
    rate,
    flatRate,
    vol,
    ups,
    downs,
    flips,
    flipRate,
    er,
    events,
    latestEvent: events.length ? events[events.length - 1] : null,
    gapJumps,
    latestGapJump: gapJumps.length ? gapJumps[gapJumps.length - 1] : null,
    validPairs,
    gaps,
  };
}

function analyzeAvailabilityTimeline(timelineItems, samplingIntervalSeconds, options = {}) {
  const TEN_MINUTES = 10 * 60;
  const ONE_HOUR = 60 * 60;
  const THREE_DAYS = 3 * 24 * 60 * 60;
  const items = (Array.isArray(timelineItems) ? timelineItems : [])
    .map((item) => ({
      timestamp: Number(item?.timestamp) || 0,
      availability: item?.availability ? 1 : 0,
    }))
    .filter((item) => item.timestamp > 0)
    .sort((left, right) => left.timestamp - right.timestamp);
  const interval =
    Number.isFinite(samplingIntervalSeconds) && samplingIntervalSeconds > 0 ? samplingIntervalSeconds : 0;
  const gapLimit =
    Number.isFinite(options?.gapThresholdSeconds) && options.gapThresholdSeconds > 0
      ? options.gapThresholdSeconds
      : Math.max(interval * 3, interval || 60);
  const latestGlobalTs = Number(options?.latestSnapshotTimestamp) || 0;
  const timelineCount = items.length;

  if (!timelineCount || !interval) {
    return {
      status: "N/A",
      uptimePercent: 0,
      onlineCount: 0,
      timelineCount,
      offlineSecondsTotal: 0,
      currentOffSeconds: 0,
      restartCount: 0,
      maintenanceCount: 0,
      outageCount: 0,
      offlineEventCount: 0,
      migrationFlag: false,
      lastSeenTimestamp: 0,
      interval,
    };
  }

  const onlineCount = items.reduce((sum, item) => sum + (item.availability ? 1 : 0), 0);
  const uptimePercent = (onlineCount / timelineCount) * 100;

  let offlineSecondsTotal = 0;
  let currentOffSeconds = 0;
  let restartCount = 0;
  let maintenanceCount = 0;
  let outageCount = 0;
  let offlineEventCount = 0;
  let lastSeenTimestamp = 0;
  let runSeconds = 0;
  let runActive = false;

  const closeRun = () => {
    if (!runActive) {
      return;
    }
    // Getaran yang lebih pendek dari resolusi data tidak diklaim sebagai gangguan.
    if (runSeconds >= interval) {
      offlineEventCount += 1;
      if (runSeconds <= TEN_MINUTES) {
        restartCount += 1;
      } else if (runSeconds <= ONE_HOUR) {
        maintenanceCount += 1;
      } else {
        outageCount += 1;
      }
    }
    runActive = false;
    runSeconds = 0;
  };

  for (let index = 0; index < timelineCount; index += 1) {
    const item = items[index];
    if (item.availability) {
      lastSeenTimestamp = item.timestamp;
      closeRun();
      continue;
    }

    let contribution = 0;
    if (index > 0) {
      const dt = item.timestamp - items[index - 1].timestamp;
      if (Number.isFinite(dt) && dt > 0) {
        contribution = Math.min(dt, gapLimit);
      }
    } else if (timelineCount > 1) {
      const nextDt = items[1].timestamp - item.timestamp;
      contribution = Number.isFinite(nextDt) && nextDt > 0 ? Math.min(nextDt, gapLimit) : interval;
    } else {
      contribution = interval;
    }
    offlineSecondsTotal += contribution;
    runSeconds += contribution;
    runActive = true;
  }

  const lastItem = items[timelineCount - 1];
  const lastItemTs = lastItem.timestamp;
  // Status "sekarang" selalu dibandingkan dengan snapshot global terbaru.
  const missingTailSec =
    latestGlobalTs > lastItemTs ? Math.min(latestGlobalTs - lastItemTs, gapLimit) : 0;
  const offlineAtLatest = !lastItem.availability || missingTailSec > 0;

  if (offlineAtLatest) {
    if (missingTailSec > 0) {
      offlineSecondsTotal += missingTailSec;
      if (lastItem.availability) {
        runSeconds = missingTailSec;
        runActive = true;
      } else {
        runSeconds += missingTailSec;
      }
    }
    currentOffSeconds = runSeconds;
    if (currentOffSeconds <= 0) {
      currentOffSeconds = interval;
      offlineSecondsTotal += interval;
      runSeconds += interval;
    }
    closeRun();
  } else {
    currentOffSeconds = 0;
  }

  if (!lastSeenTimestamp) {
    lastSeenTimestamp = items[0].timestamp;
  }

  return {
    status: offlineAtLatest ? "OFFLINE" : "ONLINE",
    uptimePercent,
    onlineCount,
    timelineCount,
    offlineSecondsTotal,
    currentOffSeconds,
    restartCount,
    maintenanceCount,
    outageCount,
    offlineEventCount,
    migrationFlag: offlineAtLatest && currentOffSeconds >= THREE_DAYS,
    lastSeenTimestamp,
    interval,
  };
}

function computePeakStats(points, rangeKey, metrics = null) {
  const values = (points || []).map((point) => Number(point.v)).filter((value) => Number.isFinite(value));
  const empty = {
    branch: "na",
    window: null,
    hh: null,
    winAvg: null,
    lift: null,
    days: 0,
    hit: 0,
    valid: false,
  };
  if (!values.length || rangeKey === "10m" || rangeKey === "1h") {
    return empty;
  }

  const hourBuckets = Array.from({ length: 24 }, () => []);
  const dayBuckets = new Map();
  (points || []).forEach((point) => {
    if (!Number.isFinite(point.t) || !Number.isFinite(point.v)) {
      return;
    }
    const parts = getDateParts(point.t);
    const hour = Number(parts.hour);
    if (!Number.isFinite(hour)) {
      return;
    }
    hourBuckets[hour].push(point.v);
    const dayKey = `${parts.year}-${parts.month}-${parts.day}`;
    if (!dayBuckets.has(dayKey)) {
      dayBuckets.set(dayKey, []);
    }
    dayBuckets.get(dayKey).push({ hour, value: point.v });
  });

  const filledHours = hourBuckets.filter((bucket) => bucket.length > 0).length;
  if (filledHours < 4) {
    return empty;
  }

  const windowValues = (sourceBuckets, startHour) => {
    const current = sourceBuckets[startHour] || [];
    const next = sourceBuckets[(startHour + 1) % 24] || [];
    return current.concat(next);
  };
  const findBestHour = (sourceBuckets, minimumPoints) => {
    let bestHour = null;
    let bestAverage = -Infinity;
    for (let hour = 0; hour < 24; hour += 1) {
      const window = windowValues(sourceBuckets, hour);
      if (window.length < minimumPoints) {
        continue;
      }
      const average = window.reduce((sum, value) => sum + value, 0) / window.length;
      if (average > bestAverage + 1e-12) {
        bestAverage = average;
        bestHour = hour;
      }
    }
    return bestHour === null ? null : { hour: bestHour, average: bestAverage };
  };

  const expectedInterval = EXPECTED_INTERVAL_SECONDS[rangeKey] || metrics?.E || 0;
  const coarseResolution = expectedInterval > 2 * 60 * 60;
  const best = findBestHour(hourBuckets, coarseResolution ? 1 : 4);
  if (!best) {
    return empty;
  }

  const mean = metrics?.mean ?? values.reduce((sum, value) => sum + value, 0) / values.length;
  const winAvg = best.average;
  const lift = mean > 0 ? ((winAvg / mean) - 1) * 100 : 0;

  let days = 0;
  let hit = 0;
  dayBuckets.forEach((entries) => {
    if (entries.length < 6) {
      return;
    }
    days += 1;
    const buckets = Array.from({ length: 24 }, () => []);
    entries.forEach((entry) => buckets[entry.hour].push(entry.value));
    const dailyBest = findBestHour(buckets, 1);
    if (dailyBest) {
      const rawDistance = Math.abs(dailyBest.hour - best.hour);
      const circularDistance = Math.min(rawDistance, 24 - rawDistance);
      if (circularDistance <= 2) {
        hit += 1;
      }
    }
  });

  const pad = (hour) => String(hour).padStart(2, "0");
  const window = `${pad(best.hour)}.00-${pad((best.hour + 2) % 24)}.00`;
  const cov = metrics?.coverage ?? 0;
  let branch = "tunggal";
  if (coarseResolution) {
    branch = "kasar";
  } else if (cov < 60) {
    branch = "sementara";
  } else if (dayBuckets.size <= 1) {
    branch = "hari_ini";
  } else if (lift < 15) {
    branch = "datar";
  } else if (days >= 3 && hit / days >= 0.7) {
    branch = "konsisten";
  } else if (days >= 3 && hit / days < 0.4) {
    branch = "berpindah";
  }

  return {
    branch,
    window,
    hh: `${pad(best.hour)}.00`,
    winAvg,
    lift,
    days,
    hit,
    valid: branch !== "na" && branch !== "kasar",
  };
}

function buildInsightSeries(selectedSeries, rangeKey) {
  const rangeLabel = getInsightRangeLabel(rangeKey);
  const unit = selectedSeries.type === "issg" ? "total pemain" : "pemain";
  let rawItems = [];
  let points = [];

  if (selectedSeries.type === "issg") {
    rawItems = selectedSeries.items || filterByRange(state.snapshots, rangeKey);
    points = rawItems
      .map((item) => ({
        t: Number(item.timestamp),
        v: Number(item.issg ?? item.totalPlayers),
        cap: 0,
      }))
      .filter((point) => Number.isFinite(point.t) && Number.isFinite(point.v));
  } else {
    rawItems = selectedSeries.items || [];
    const populationItems = getPopulationEntries(rawItems).entries;
    points = populationItems
      .map((entry) => ({
        t: Number(entry.timestamp),
        v: Number(entry.onlinePlayers),
        cap: Math.max(0, Number(entry.maxplayers) || 0),
      }))
      .filter((point) => Number.isFinite(point.t) && Number.isFinite(point.v));
  }

  const metrics = computeSeriesMetrics(points, rangeKey);
  const subject =
    selectedSeries.type === "issg"
      ? "ISSG"
      : truncateText(selectedSeries.label || selectedSeries.id || "Server", 32);

  return {
    rangeKey,
    rangeLabel,
    unit,
    subject,
    rawItems,
    points,
    metrics,
  };
}

function fillTemplate(template, data) {
  if (typeof template !== "string") {
    return null;
  }
  let missing = false;
  const filled = template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key) => {
    const value = data ? data[key] : undefined;
    if (value === undefined || value === null || value === "") {
      missing = true;
      return match;
    }
    if (typeof value === "number" && !Number.isFinite(value)) {
      missing = true;
      return match;
    }
    return String(value);
  });
  if (missing) {
    return null;
  }
  if (/[{}]/.test(filled)) {
    return null;
  }
  if (/(^|[^A-Za-z])(NaN|undefined|Infinity)([^A-Za-z]|$)/.test(filled)) {
    return null;
  }
  return filled;
}

function pickVariant(seed, variants, data) {
  const valid = (variants || [])
    .map((template) => fillTemplate(template, data))
    .filter((text) => text !== null);
  if (!valid.length) {
    return "Data belum cukup.";
  }
  return valid[fnv1a(seed) % valid.length];
}

function getSeriesCommonData(ctx) {
  const metrics = ctx.metrics;
  const rangeSeconds = getRangeSeconds(ctx.rangeKey);
  const spanSeconds = rangeSeconds ?? Math.max(0, metrics.lastTs - metrics.sinceTs);
  return {
    range: ctx.rangeLabel,
    unit: ctx.unit,
    subject: ctx.subject,
    n: fmtInt(metrics.n),
    cov: fmtDec1(metrics.coverage),
    gaps: fmtInt(metrics.gapCount),
    gap: formatDuration(metrics.longestGapSec),
    hours: fmtDec1(metrics.validSec / 3600),
    rangeHours: fmtDec1(spanSeconds / 3600),
    since: fmtWibShort(metrics.sinceTs),
    sinceTime: metrics.n ? fmtWibTime(metrics.sinceTs) : "-",
    latest: metrics.n ? fmtInt(metrics.latest) : undefined,
    first: metrics.n ? fmtInt(metrics.first) : undefined,
  };
}

function getStoryEngine() {
  if (typeof window !== "undefined" && window.SampStory) {
    return window.SampStory;
  }
  if (typeof globalThis !== "undefined" && globalThis.SampStory) {
    return globalThis.SampStory;
  }
  return null;
}

function shortServerName(server) {
  return truncateText(getServerDisplayName(server), 32);
}

function buildStoryFacts(ctx, computed) {
  const metrics = ctx.metrics;
  const isIssg = ctx.selectedSeries.type === "issg";
  const latest = metrics.n ? metrics.latest : 0;
  const first = metrics.n ? metrics.first : 0;
  const delta = metrics.n ? metrics.delta : 0;
  let momPct = null;
  if (first > 0) {
    momPct = (delta / first) * 100;
  } else if (delta !== 0) {
    momPct = delta > 0 ? 100 : -100;
  }
  const mom = momPct === null ? "flat" : momPct >= 2 ? "up" : momPct <= -2 ? "down" : "flat";

  const firstSnapshot = ctx.firstSnapshot || null;
  const lastSnapshot = ctx.lastSnapshot || null;
  const totalFirst = Number(firstSnapshot?.totalPlayers ?? first);
  const totalLast = Number(lastSnapshot?.totalPlayers ?? latest);

  const shareNow = !isIssg && totalLast > 0 ? (latest / totalLast) * 100 : 100;
  const share0 = !isIssg && totalFirst > 0 ? (first / totalFirst) * 100 : 100;
  const shareDiff = shareNow - share0;
  const share = isIssg ? "flat" : shareDiff >= 1 ? "gain" : shareDiff <= -1 ? "lose" : "flat";

  const otherFirst = Math.max(0, totalFirst - first);
  const otherLast = Math.max(0, totalLast - latest);
  const otherPct = otherFirst > 0 ? ((otherLast - otherFirst) / otherFirst) * 100 : otherLast > 0 ? 100 : 0;
  const market = isIssg ? mom : otherPct >= 3 ? "up" : otherPct <= -3 ? "down" : "flat";

  const size = latest >= 300 ? "besar" : latest >= 80 ? "menengah" : "kecil";

  const cap = Math.max(0, Number(metrics.pts.length ? metrics.pts[metrics.pts.length - 1].cap : 0) || 0);
  const occPct = cap > 0 ? (latest / cap) * 100 : 0;
  const occ = cap <= 0 ? "sedang" : occPct >= 95 ? "penuh" : occPct >= 80 ? "padat" : occPct >= 40 ? "sedang" : "lega";
  const free = Math.max(0, cap - latest);

  const parts = metrics.n ? getDateParts(metrics.lastTs) : { hour: "0", weekday: "" };
  const hour = Number(parts.hour) || 0;
  const daypart =
    hour < 5 ? "subuh" : hour < 11 ? "pagi" : hour < 15 ? "siang" : hour < 19 ? "sore" : "prime";
  const weekend = ["Sab", "Min"].includes(parts.weekday);

  const cov = metrics.coverage < 60 ? "tipis" : "cukup";

  const vol = metrics.vol === null || !Number.isFinite(metrics.vol) ? "sedang" : metrics.vol < 3 ? "tenang" : metrics.vol > 8 ? "liar" : "sedang";

  const alertBranch = computed.alert?.branch || "tenang";
  const event =
    alertBranch === "drop_aktif"
      ? "drop"
      : alertBranch === "spike_aktif"
        ? "spike"
        : alertBranch === "drop_pulih" || alertBranch === "spike_reda"
          ? "recovery"
          : "none";

  // Streak: langkah berurutan searah, diputus oleh gap atau selisih 0.
  let streak = 0;
  const pairs = metrics.validPairs || [];
  let dead = 0;
  if (pairs.length && Number.isFinite(metrics.median)) {
    dead = Math.max(1, metrics.median * 0.005);
  }
  for (let i = pairs.length - 1; i >= 0; i -= 1) {
    const d = Number(pairs[i].d) || 0;
    if (Math.abs(d) <= dead) {
      break;
    }
    const sign = d > 0 ? 1 : -1;
    if (streak === 0) {
      streak = sign;
    } else if (Math.sign(streak) === sign) {
      streak += sign;
    } else {
      break;
    }
  }

  const recNum = ctx.monthlyRecord ?? null;
  const rec = recNum
    ? latest >= 0.95 * recNum
      ? "dekat"
      : latest < 0.6 * recNum
        ? "jauh"
        : "biasa"
    : "biasa";

  // Rank di snapshot terakhir + pergerakan rank vs awal rentang.
  const rankRows = (lastSnapshot?.entries || [])
    .filter((entry) => entry.availability !== 0)
    .map((entry) => ({ id: `${entry.ip}:${entry.port}`, v: Number(entry.onlinePlayers) || 0 }))
    .sort((a, b) => b.v - a.v || a.id.localeCompare(b.id));
  let rank = 1;
  if (!isIssg) {
    const idx = rankRows.findIndex((row) => row.id === ctx.selectedSeries.id);
    rank = idx >= 0 ? idx + 1 : 1;
  }
  const firstRows = (firstSnapshot?.entries || [])
    .filter((entry) => entry.availability !== 0)
    .map((entry) => ({ id: `${entry.ip}:${entry.port}`, v: Number(entry.onlinePlayers) || 0 }))
    .sort((a, b) => b.v - a.v || a.id.localeCompare(b.id));
  const firstRankIdx = isIssg ? 0 : firstRows.findIndex((row) => row.id === ctx.selectedSeries.id);
  const firstRank = firstRankIdx >= 0 ? firstRankIdx + 1 : rank;
  const rankMove = rank < firstRank ? "up" : rank > firstRank ? "down" : "same";
  const aboveRow = rank > 1 ? rankRows[rank - 2] : null;
  const belowRow = rankRows[rank] || null;
  const gapUpVal = aboveRow ? aboveRow.v - latest : 0;
  const gapDownVal = belowRow ? latest - belowRow.v : 0;
  const chase = aboveRow && gapUpVal <= 15 ? "ketat" : "longgar";
  const nameForRow = (row) => {
    if (!row) {
      return undefined;
    }
    const server = (state.servers || []).find((item) => item.id === row.id);
    return shortServerName(server || { id: row.id });
  };

  const posBranch = computed.position?.branch || "na";
  const pos =
    posBranch === "puncak"
      ? "puncak"
      : posBranch === "atas"
        ? "atas"
        : posBranch === "bawah"
          ? "bawah"
          : posBranch === "lantai"
            ? "lantai"
            : "tengah";

  const yInfo = metrics.n
    ? getYesterdayComparator({
        ts: metrics.lastTs,
        value: latest,
        serverId: isIssg ? null : ctx.selectedSeries.id,
      })
    : { available: false, pct: 0 };
  let yday = "na";
  if (yInfo.available && Number.isFinite(yInfo.pct)) {
    yday = yInfo.pct >= 1 ? "up" : yInfo.pct <= -1 ? "down" : "flat";
  }

  // Breadth server di rentang: naik / turun dibanding snapshot pertama.
  let upCount = 0;
  let downCount = 0;
  const firstMap = new Map();
  (firstSnapshot?.entries || []).forEach((entry) => {
    if (entry.availability !== 0) {
      firstMap.set(`${entry.ip}:${entry.port}`, Number(entry.onlinePlayers) || 0);
    }
  });
  (lastSnapshot?.entries || []).forEach((entry) => {
    if (entry.availability === 0) {
      return;
    }
    const id = `${entry.ip}:${entry.port}`;
    const before = firstMap.get(id) || 0;
    const after = Number(entry.onlinePlayers) || 0;
    if (after > before) upCount += 1;
    else if (after < before) downCount += 1;
  });

  const top3Val = rankRows.slice(0, 3).reduce((sum, row) => sum + row.v, 0);
  const top3 = totalLast > 0 ? (top3Val / totalLast) * 100 : 0;
  const activeCount = Number(lastSnapshot?.activeServers) || rankRows.filter((row) => row.v > 0).length;
  const healthScore = computed.health?.data?.score;
  const peakWin = ctx.peakStats?.window || null;
  const peakStatsData = computed.peak?.data || {};

  const facts = {
    scope: isIssg ? "issg" : "server",
    mom,
    share,
    market,
    size,
    occ,
    daypart,
    weekend,
    cov,
    vol,
    event,
    streak,
    rec,
    rank,
    rankMove,
    chase,
    pos,
    yday,
  };

  const data = {
    s: ctx.subject,
    p: fmtInt(latest),
    d: fmtInt(Math.abs(delta)),
    from: fmtInt(first),
    pct: fmtDec1(Math.abs(deltaPctSafe(metrics))),
    share: fmtDec1(shareNow),
    share0: fmtDec1(share0),
    sharePer100: fmtInt(Math.round(shareNow)),
    rank: fmtInt(rank),
    rankUp: fmtInt(Math.max(1, rank - 1)),
    above: nameForRow(aboveRow),
    below: nameForRow(belowRow),
    gapUp: fmtInt(Math.max(0, gapUpVal)),
    gapDown: fmtInt(Math.max(0, gapDownVal)),
    peak: metrics.n ? fmtInt(metrics.max) : undefined,
    peakTime: metrics.n ? fmtWibShort(metrics.maxTs) : undefined,
    min: metrics.n ? fmtInt(metrics.min) : undefined,
    minTime: metrics.n ? fmtWibShort(metrics.minTs) : undefined,
    rec: recNum ? fmtInt(recNum) : "belum ada",
    cap: cap > 0 ? fmtInt(cap) : undefined,
    free: cap > 0 ? fmtInt(free) : undefined,
    occ_pct: cap > 0 ? fmtDec1(occPct) : undefined,
    streak,
    absStreak: fmtInt(Math.abs(streak)),
    n: fmtInt(metrics.n),
    score: healthScore,
    weak: computed.health?.data?.weak,
    weakScore: computed.health?.data?.weakScore,
    hours: fmtDec1(metrics.validSec / 3600),
    up: fmtInt(upCount),
    down: fmtInt(downCount),
    up2: fmtInt(activeCount),
    yPct: yInfo.available ? fmtDec1(Math.abs(yInfo.pct)) : undefined,
    sign: yInfo.available && yInfo.pct < 0 ? "-" : "+",
    dur: formatDuration(metrics.longestGapSec),
    time: peakWin ? fmtWibTime(metrics.maxTs) : fmtWibTime(metrics.maxTs),
    mark: undefined,
    top3: fmtDec1(top3),
    range: ctx.rangeLabel,
    latest: fmtInt(latest),
    ...(peakStatsData.window ? { window: peakStatsData.window } : {}),
  };

  const key = {
    players: fmtInt(latest),
    playersSub: isIssg
      ? `di ${fmtInt(activeCount)} server`
      : cap > 0
        ? `slot terisi ${fmtDec1(occPct)}%`
        : `rank #${fmtInt(rank)}`,
    change: `${delta > 0 ? "+" : delta < 0 ? "-" : ""}${fmtInt(Math.abs(delta))}`,
    changeSub: `sejak ${fmtWibTime(metrics.sinceTs)}${metrics.deltaPct !== null ? ` (${fmtSignedPct(metrics.deltaPct)})` : ""}`,
    changeLabel: `PERUBAHAN SEJAK ${fmtWibTime(metrics.sinceTs)}`,
    rankLabel: isIssg ? "TOP-3 SHARE" : "RANK / SHARE",
    rank: isIssg ? `Top 3 ${fmtDec1(top3)}%` : `#${fmtInt(rank)}`,
    rankSub: isIssg ? `${fmtInt(activeCount)} server aktif` : `market share ${fmtDec1(shareNow)}%`,
  };

  return { facts, data, key, rank, rankMove, shareNow, share0, shareDiff, totalLast, otherPct, yInfo, upCount, downCount, top3, activeCount, cap, occPct, free };
}

function deltaPctSafe(metrics) {
  if (metrics.deltaPct !== null && metrics.deltaPct !== undefined) {
    return metrics.deltaPct;
  }
  return metrics.first > 0 ? (metrics.delta / metrics.first) * 100 : 0;
}

function classifyQuality(ctx) {
  const metrics = ctx.metrics;
  const common = getSeriesCommonData(ctx);
  let branch = "baik";
  let tone = "up";
  if (metrics.n === 0) {
    branch = "kosong";
    tone = "tie";
  } else if (metrics.n === 1) {
    branch = "satu";
    tone = "tie";
  } else {
    const rangeSeconds = getRangeSeconds(ctx.rangeKey);
    const rangeStart = rangeSeconds !== null ? metrics.lastTs - rangeSeconds : metrics.sinceTs;
    const isMuda =
      rangeSeconds !== null &&
      metrics.coverage < 70 &&
      metrics.sinceTs > rangeStart + rangeSeconds * 0.1;
    if (isMuda) {
      branch = "muda";
      tone = "tie";
    } else if (metrics.coverage < 30) {
      branch = "tipis";
      tone = "tie";
    } else if (metrics.coverage < 70) {
      branch = "bolong";
      tone = "tie";
    }
  }
  return {
    branch,
    tone,
    value: `${fmtDec1(metrics.coverage)}% | ${fmtInt(metrics.n)} sampel`,
    data: common,
  };
}

function classifyAvailability(ctx) {
  const availability = ctx.availability;
  const metrics = ctx.metrics;
  const common = getSeriesCommonData(ctx);
  if (!availability || availability.timelineCount < 2) {
    return {
      branch: "na",
      tone: "neutral",
      value: availability
        ? `${availability.status} | Uptime ${fmtDec1(availability.uptimePercent)}%`
        : "—",
      data: {
        ...common,
        tlN: fmtInt(availability?.timelineCount || 0),
      },
    };
  }

  const offlineNow = availability.status === "OFFLINE";
  let branch = "penuh_parsial";
  let tone = "neutral";
  if (availability.migrationFlag) {
    branch = "migrasi";
    tone = "down";
  } else if (offlineNow && availability.currentOffSeconds > 60 * 60) {
    branch = "off_lama";
    tone = "down";
  } else if (offlineNow) {
    branch = "off_baru";
    tone = "down";
  } else if (availability.onlineCount < availability.timelineCount) {
    branch = "pernah_off";
    tone = availability.uptimePercent >= 95 ? "tie" : "down";
  } else if (metrics.coverage >= 70) {
    branch = "penuh";
    tone = "up";
  }

  return {
    branch,
    tone,
    value: `${availability.status} | Uptime ${fmtDec1(availability.uptimePercent)}%`,
    data: {
      ...common,
      off: formatDuration(availability.offlineSecondsTotal),
      offNow: formatDuration(availability.currentOffSeconds),
      onN: fmtInt(availability.onlineCount),
      tlN: fmtInt(availability.timelineCount),
      offCount: fmtInt(availability.offlineEventCount),
      res: formatDuration(availability.interval),
      lastSeen: fmtWibShort(availability.lastSeenTimestamp),
    },
  };
}

function classifyPosition(ctx) {
  const metrics = ctx.metrics;
  const common = getSeriesCommonData(ctx);
  const data = {
    ...common,
    pct: fmtDec1(metrics.pct),
    abovePeak: fmtInt(Math.max(0, metrics.max - metrics.latest)),
    vsMed:
      metrics.median > 0
        ? fmtDec1(Math.abs(((metrics.latest - metrics.median) / metrics.median) * 100))
        : undefined,
    median: fmtInt(metrics.median),
    min: Number.isFinite(metrics.min) ? fmtInt(metrics.min) : undefined,
    max: Number.isFinite(metrics.max) ? fmtInt(metrics.max) : undefined,
    maxTime: fmtWibShort(metrics.maxTs),
    drawdownPct: fmtDec1(metrics.drawdownPct),
  };

  let branch = "bawah";
  let tone = "tie";
  if (metrics.n < 4) {
    branch = "na";
    tone = "neutral";
  } else if (metrics.max === metrics.min) {
    branch = "datar";
    tone = "neutral";
  } else if (metrics.latest >= 0.97 * metrics.max) {
    branch = "puncak";
    tone = "up";
  } else if (metrics.pct >= 70) {
    branch = "atas";
    tone = "up";
  } else if (metrics.pct >= 30) {
    branch = "tengah";
    tone = "neutral";
  } else if (metrics.latest <= 1.03 * metrics.min) {
    branch = "lantai";
    tone = "down";
  }

  return {
    branch,
    tone,
    value: metrics.n ? `${fmtInt(metrics.latest)} | P${fmtDec1(metrics.pct)}` : "—",
    data,
  };
}

function classifyMomentum(ctx) {
  const metrics = ctx.metrics;
  const common = getSeriesCommonData(ctx);
  const hasRate = metrics.rate !== null && Number.isFinite(metrics.rate);
  const data = {
    ...common,
    delta: fmtSignedInt(metrics.delta),
    deltaPct: metrics.deltaPct === null ? undefined : fmtSignedPct(metrics.deltaPct),
    rate: hasRate ? fmtDec1(metrics.rate) : undefined,
  };

  let branch = "turun";
  let tone = "down";
  if (metrics.n < 2) {
    branch = "na";
    tone = "neutral";
  } else if (metrics.deltaPct === null) {
    branch = "dari_kecil";
    tone = "neutral";
  } else if (metrics.deltaPct >= 10) {
    if (hasRate && metrics.rate > metrics.flatRate) {
      branch = "naik_lanjut";
      tone = "up";
    } else {
      branch = "naik_tertahan";
      tone = "tie";
    }
  } else if (metrics.deltaPct >= 2) {
    branch = "naik_tipis";
    tone = "up";
  } else if (metrics.deltaPct > -2) {
    branch = "datar";
    tone = "neutral";
  } else if (metrics.deltaPct > -10) {
    branch = "turun_tipis";
    tone = "neutral";
  } else if (hasRate && metrics.rate > metrics.flatRate) {
    branch = "turun_balik";
    tone = "tie";
  }

  let value = "—";
  if (metrics.n >= 2) {
    if (metrics.deltaPct === null) {
      value = `${fmtSignedInt(metrics.delta)} ${ctx.unit}`;
    } else {
      const deltaText = fmtSignedPct(metrics.deltaPct);
      value = hasRate ? `${deltaText} | ${fmtDec1(metrics.rate)}/jam` : deltaText;
    }
  }

  return { branch, tone, value, data };
}

function classifyAlert(ctx) {
  const metrics = ctx.metrics;
  const common = getSeriesCommonData(ctx);
  const data = {
    ...common,
    pairs: fmtInt(metrics.pairs),
    events: fmtInt(metrics.events.length),
  };

  if (metrics.pairs < 3) {
    return { branch: "na", tone: "neutral", value: "—", data };
  }

  const event = metrics.latestEvent;
  if (event) {
    data.evFrom = fmtInt(event.from);
    data.evTo = fmtInt(event.to);
    data.evPct = event.pct === null ? undefined : `${fmtDec1(event.pct)}%`;
    data.evTime = fmtWibTime(event.time);
    data.ago = formatDuration(Math.max(0, metrics.lastTs - event.time));
    data.recovery = event.recovered ? formatDuration(event.recoverySec) : undefined;
    let branch = "lama";
    let tone = "neutral";
    if (event.recovered) {
      branch = event.type === "drop" ? "drop_pulih" : "spike_reda";
      tone = event.type === "drop" ? "up" : "neutral";
    } else if (event.isNew) {
      branch = event.type === "drop" ? "drop_aktif" : "spike_aktif";
      tone = event.type === "drop" ? "down" : "up";
    }
    return {
      branch,
      tone,
      value: event.pct === null ? "—" : `${fmtDec1(event.pct)}%`,
      data,
    };
  }

  const gapJump = metrics.latestGapJump;
  if (gapJump) {
    return {
      branch: "lompatan_gap",
      tone: "tie",
      value: `${fmtDec1(gapJump.pct)}%`,
      data: {
        ...data,
        gapFrom: fmtInt(gapJump.from),
        gapTo: fmtInt(gapJump.to),
        gapDur: formatDuration(gapJump.dt),
        gapPct: `${fmtDec1(gapJump.pct)}%`,
      },
    };
  }

  return { branch: "tenang", tone: "neutral", value: "Tenang", data };
}

function classifyAverage(ctx) {
  const metrics = ctx.metrics;
  const common = getSeriesCommonData(ctx);
  let branch = "seimbang";
  let tone = "neutral";
  if (metrics.n < 3) {
    branch = "na";
  } else if (metrics.mean < 0.9 * metrics.median) {
    branch = "terseret";
  } else if (metrics.mean > 1.1 * metrics.median) {
    branch = "terangkat";
    tone = "tie";
  }
  return {
    branch,
    tone,
    value: metrics.n ? fmtInt(metrics.mean) : "—",
    data: {
      ...common,
      mean: metrics.n ? fmtInt(metrics.mean) : undefined,
      median: metrics.n ? fmtInt(metrics.median) : undefined,
    },
  };
}

function classifyHigh(ctx) {
  const metrics = ctx.metrics;
  const common = getSeriesCommonData(ctx);
  let near = 0;
  if (metrics.n && Number.isFinite(metrics.max)) {
    const threshold = 0.95 * metrics.max;
    near = metrics.pts.filter((point) => point.v >= threshold).length;
  }
  const monthlyRecord = ctx.monthlyRecord ?? null;
  const data = {
    ...common,
    max: metrics.n ? fmtInt(metrics.max) : undefined,
    maxTime: fmtWibShort(metrics.maxTs),
    rec: monthlyRecord ? fmtInt(monthlyRecord) : "belum ada",
    recValue: monthlyRecord,
    near: fmtInt(near),
    drawdownPct: fmtDec1(metrics.drawdownPct),
    abovePeak: fmtInt(Math.max(0, metrics.max - metrics.latest)),
  };

  let branch = "lewat";
  let tone = "neutral";
  if (metrics.n < 3) {
    branch = "na";
  } else if (metrics.latest === metrics.max) {
    branch = "kini";
    tone = "up";
  } else if (near >= 4 && near >= 0.15 * metrics.n) {
    branch = "dataran";
    tone = "up";
  } else if (near <= 2) {
    branch = "tajam";
  }
  return { branch, tone, value: metrics.n ? fmtInt(metrics.max) : "—", data };
}

function classifyLow(ctx) {
  const metrics = ctx.metrics;
  const common = getSeriesCommonData(ctx);
  const ratio = metrics.min > 0 ? metrics.max / metrics.min : null;
  const data = {
    ...common,
    min: metrics.n ? fmtInt(metrics.min) : undefined,
    minTime: fmtWibShort(metrics.minTs),
    minHour: fmtWibHour(metrics.minTs),
    max: metrics.n ? fmtInt(metrics.max) : undefined,
    ratio: ratio === null ? undefined : fmtDec1(ratio),
  };

  let branch = "kokoh";
  let tone = "up";
  if (metrics.n < 3) {
    branch = "na";
    tone = "neutral";
  } else if (metrics.min === 0) {
    branch = "nol";
    tone = "tie";
  } else if (metrics.latest === metrics.min) {
    branch = "kini";
    tone = "down";
  } else if (ratio >= 3) {
    branch = "lebar";
    tone = "neutral";
  } else if (ratio >= 1.5) {
    branch = "sedang";
    tone = "neutral";
  }
  return { branch, tone, value: metrics.n ? fmtInt(metrics.min) : "—", data };
}

function classifyPeak(ctx) {
  const peak = ctx.peakStats || { branch: "na", valid: false };
  const common = getSeriesCommonData(ctx);
  const branch = peak.branch;
  const toneMap = {
    na: "neutral",
    kasar: "neutral",
    sementara: "tie",
    datar: "neutral",
    konsisten: "up",
    berpindah: "tie",
    tunggal: "neutral",
    hari_ini: "neutral",
  };
  const data = { ...common };
  let value = "—";
  if (peak.window) {
    data.window = branch === "kasar" ? peak.hh : peak.window;
    data.hh = peak.hh;
    data.winAvg = fmtInt(peak.winAvg);
    data.lift = fmtDec1(Math.max(0, peak.lift));
    data.days = fmtInt(peak.days);
    data.hit = fmtInt(peak.hit);
    value = branch === "kasar" ? `sekitar ${peak.hh} WIB` : `${peak.window} WIB`;
  }
  return { branch, tone: toneMap[branch] || "neutral", value, data };
}

function classifyVolatility(ctx) {
  const metrics = ctx.metrics;
  const common = getSeriesCommonData(ctx);
  const key = `${ctx.seriesId}|${ctx.rangeKey}|volatility`;
  if (metrics.pairs < 8 || metrics.vol === null) {
    return { branch: "na", tone: "neutral", value: "—", data: common };
  }

  const vol = metrics.vol;
  const previous = VOLATILITY_HYSTERESIS.get(key) || null;
  let branch;
  if (!previous) {
    branch = vol < 3 ? "rendah" : vol < 8 ? "sedang" : "tinggi";
  } else if (previous === "rendah") {
    branch = vol > 8.8 ? "tinggi" : vol > 3.3 ? "sedang" : "rendah";
  } else if (previous === "sedang") {
    branch = vol < 2.7 ? "rendah" : vol > 8.8 ? "tinggi" : "sedang";
  } else {
    branch = vol < 7.2 ? (vol < 2.7 ? "rendah" : "sedang") : "tinggi";
  }
  VOLATILITY_HYSTERESIS.set(key, branch);

  const labels = { rendah: "Rendah", sedang: "Sedang", tinggi: "Tinggi" };
  const tones = { rendah: "up", sedang: "neutral", tinggi: "tie" };
  const label = labels[branch];
  const typical = Math.round((vol * metrics.median) / 100);
  return {
    branch,
    tone: tones[branch],
    value: `${fmtDec1(vol)}% / 15 mnt | ${label}`,
    data: {
      ...common,
      vol: fmtDec1(vol),
      label,
      labelLower: label.toLowerCase(),
      typical: fmtInt(typical),
    },
  };
}

function classifyDirection(ctx) {
  const metrics = ctx.metrics;
  const common = getSeriesCommonData(ctx);
  const data = {
    ...common,
    ups: fmtInt(metrics.ups),
    downs: fmtInt(metrics.downs),
    pairs: fmtInt(metrics.pairs),
    flips: fmtInt(metrics.flips),
    delta: fmtSignedInt(metrics.delta),
  };

  let branch = "campuran";
  let tone = "neutral";
  if (metrics.pairs < 6) {
    branch = "na";
  } else if (metrics.ups + metrics.downs === 0) {
    branch = "diam";
  } else if (metrics.er >= 0.6) {
    branch = "searah_naik";
    tone = "up";
  } else if (metrics.er <= -0.6) {
    branch = "searah_turun";
    tone = "down";
  } else if (Math.abs(metrics.er) < 0.25 && metrics.flipRate >= 0.5) {
    branch = "zigzag";
    tone = "tie";
  }

  const oppositeWithGap =
    metrics.gapCount > 0 &&
    ((metrics.delta > 0 && metrics.er < 0) || (metrics.delta < 0 && metrics.er > 0));

  return {
    branch,
    tone,
    value: `${fmtInt(metrics.ups)} naik / ${fmtInt(metrics.downs)} turun`,
    data,
    useOverride: oppositeWithGap,
  };
}

function classifyCapacity(ctx) {
  const metrics = ctx.metrics;
  const common = getSeriesCommonData(ctx);
  const latestPoint = metrics.n ? metrics.pts[metrics.n - 1] : null;
  const cap = latestPoint ? Math.max(0, latestPoint.cap || 0) : 0;
  const latest = metrics.n ? metrics.latest : 0;
  const occ = cap > 0 ? (latest / cap) * 100 : 0;
  let peakOcc = 0;
  metrics.pts.forEach((point) => {
    if (point.cap > 0) {
      peakOcc = Math.max(peakOcc, (point.v / point.cap) * 100);
    }
  });

  const data = {
    ...common,
    latest: metrics.n ? fmtInt(latest) : undefined,
    cap: fmtInt(cap),
    occ: fmtDec1(occ),
    free: fmtInt(Math.max(0, cap - latest)),
    peakOcc: fmtDec1(peakOcc),
  };

  let branch = "sepi";
  let tone = "neutral";
  if (cap <= 0) {
    branch = "na";
  } else if (latest > cap) {
    branch = "anomali";
    tone = "tie";
  } else if (occ >= 95) {
    branch = "penuh";
    tone = "tie";
  } else if (occ >= 85) {
    branch = "hampir";
    tone = "tie";
  } else if (occ >= 50) {
    branch = "sehat";
    tone = "up";
  } else if (peakOcc >= 90) {
    branch = "pernah_penuh";
    tone = "neutral";
  } else if (occ >= 20) {
    branch = "longgar";
    tone = "neutral";
  }

  return {
    branch,
    tone,
    value: metrics.n ? `${fmtInt(latest)}/${fmtInt(cap)} | ${fmtDec1(occ)}%` : "—",
    data,
    occValue: occ,
  };
}

function classifyShare(ctx) {
  const metrics = ctx.metrics;
  const common = getSeriesCommonData(ctx);
  const snapshotMap = ctx.snapshotMap;
  const firstPoint = metrics.n ? metrics.pts[0] : null;
  const lastPoint = metrics.n ? metrics.pts[metrics.n - 1] : null;
  const issgAt = (timestamp) => {
    const snapshot = snapshotMap.get(timestamp);
    const total = Number(snapshot?.issg ?? snapshot?.totalPlayers);
    return Number.isFinite(total) && total > 0 ? total : null;
  };
  const issgFirst = firstPoint ? issgAt(firstPoint.t) : null;
  const issgLast = lastPoint ? issgAt(lastPoint.t) : null;
  const share0 = issgFirst !== null && firstPoint ? (firstPoint.v / issgFirst) * 100 : null;
  const share = issgLast !== null && lastPoint ? (lastPoint.v / issgLast) * 100 : null;

  let rank = null;
  let total = 0;
  if (ctx.latestSnapshot) {
    const sorted = (ctx.latestSnapshot.entries || [])
      .slice()
      .sort((left, right) => {
        const playerDiff = Number(right.onlinePlayers || 0) - Number(left.onlinePlayers || 0);
        if (playerDiff !== 0) {
          return playerDiff;
        }
        return `${left.ip}:${left.port}`.localeCompare(`${right.ip}:${right.port}`);
      });
    total = sorted.length;
    const index = sorted.findIndex((entry) => `${entry.ip}:${entry.port}` === ctx.seriesId);
    rank = index >= 0 ? index + 1 : null;
  }

  const srvPct = metrics.deltaPct;
  const restFirst = issgFirst !== null && firstPoint ? issgFirst - firstPoint.v : null;
  const restLast = issgLast !== null && lastPoint ? issgLast - lastPoint.v : null;
  const restPct =
    restFirst !== null && restLast !== null && restFirst >= 10
      ? ((restLast - restFirst) / restFirst) * 100
      : null;

  const data = {
    ...common,
    share: share === null ? undefined : fmtDec1(share),
    share0: share0 === null ? undefined : fmtDec1(share0),
    rank: rank === null ? undefined : fmtInt(rank),
    total: total ? fmtInt(total) : undefined,
    srvPct: srvPct === null ? undefined : fmtSignedPct(srvPct),
    restPct: restPct === null ? undefined : fmtSignedPct(restPct),
  };

  let branch = "stabil";
  let tone = "neutral";
  if (
    metrics.n < 2 ||
    share === null ||
    share0 === null ||
    srvPct === null ||
    restPct === null
  ) {
    branch = "na";
  } else {
    const dShare = share - share0;
    data.dShare = fmtDec1(Math.abs(dShare));
    if (dShare >= 1 && srvPct > 0) {
      branch = "menang";
      tone = "up";
    } else if (dShare <= -1 && srvPct > 0) {
      branch = "kalah_cepat";
      tone = "tie";
    } else if (dShare >= 1 && srvPct <= 0) {
      branch = "tahan";
      tone = "up";
    } else if (dShare <= -1) {
      branch = "kalah";
      tone = "down";
    }
  }

  return {
    branch,
    tone,
    value: share === null ? "—" : `${fmtDec1(share)}% | #${rank === null ? "—" : fmtInt(rank)}`,
    data,
  };
}

function classifyDrivers(ctx) {
  const metrics = ctx.metrics;
  const common = getSeriesCommonData(ctx);
  const snapshots = ctx.rangeSnapshots || [];
  if (metrics.n < 2 || snapshots.length < 2) {
    return { branch: "na", tone: "neutral", value: "—", data: common };
  }

  const firstSnapshot = ctx.firstSnapshot || snapshots[0];
  const lastSnapshot = ctx.lastSnapshot || snapshots[snapshots.length - 1];
  const valueMap = (snapshot) => {
    const map = new Map();
    (snapshot.entries || []).forEach((entry) => {
      map.set(`${entry.ip}:${entry.port}`, {
        value: Number(entry.onlinePlayers) || 0,
        name: entry.hostname || "",
      });
    });
    return map;
  };
  const firstMap = valueMap(firstSnapshot);
  const lastMap = valueMap(lastSnapshot);
  const keys = new Set([...firstMap.keys(), ...lastMap.keys()]);
  const serverDiffs = [];
  let up = 0;
  let dn = 0;
  keys.forEach((id) => {
    const before = firstMap.get(id)?.value || 0;
    const after = lastMap.get(id)?.value || 0;
    const diff = after - before;
    const name =
      lastMap.get(id)?.name ||
      firstMap.get(id)?.name ||
      ctx.serverNames.get(id) ||
      id;
    serverDiffs.push({ id, diff, name: truncateText(name, 32) });
    if (diff > 0) {
      up += 1;
    } else if (diff < 0) {
      dn += 1;
    }
  });

  const delta = metrics.delta;
  const sumAbsDiff = serverDiffs.reduce((sum, item) => sum + Math.abs(item.diff), 0);
  const deltaPct = metrics.deltaPct;
  const lowChange = deltaPct !== null && Math.abs(deltaPct) < 3;
  const rotation = lowChange && sumAbsDiff > 0.1 * (metrics.first || 0);

  let top = null;
  if (delta > 0) {
    top = serverDiffs.filter((item) => item.diff > 0).sort((a, b) => b.diff - a.diff)[0] || null;
  } else if (delta < 0) {
    top = serverDiffs.filter((item) => item.diff < 0).sort((a, b) => a.diff - b.diff)[0] || null;
  } else {
    top = serverDiffs.slice().sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))[0] || null;
  }
  const topDiff = top ? top.diff : 0;
  const topShare =
    delta !== 0 && top && Math.sign(topDiff) === Math.sign(delta)
      ? Math.min(100, Math.abs((topDiff / delta) * 100))
      : 0;

  let branch = "luas_turun";
  let tone = "down";
  if (rotation) {
    branch = "rotasi";
    tone = "neutral";
  } else if (lowChange) {
    branch = "tenang";
    tone = "neutral";
  } else if (delta > 0 && topShare >= 50) {
    branch = "terpusat_naik";
    tone = "tie";
  } else if (delta < 0 && topShare >= 50) {
    branch = "terpusat_turun";
    tone = "down";
  } else if (delta > 0) {
    branch = "luas_naik";
    tone = "up";
  }

  return {
    branch,
    tone,
    value: `${fmtInt(up)} naik / ${fmtInt(dn)} turun`,
    data: {
      ...common,
      up: fmtInt(up),
      dn: fmtInt(dn),
      topName: top ? top.name : undefined,
      topDiff: top ? fmtSignedInt(topDiff) : undefined,
      topShare: fmtDec1(topShare),
      delta: fmtSignedInt(delta),
    },
  };
}

function classifyConcentration(ctx) {
  const metrics = ctx.metrics;
  const common = getSeriesCommonData(ctx);
  const snapshot = ctx.lastSnapshot;
  const entries = (snapshot?.entries || [])
    .map((entry) => Number(entry.onlinePlayers) || 0)
    .filter((value) => Number.isFinite(value) && value > 0)
    .sort((a, b) => b - a);
  const total = entries.reduce((sum, value) => sum + value, 0);
  const top3 = total > 0 ? (entries.slice(0, 3).reduce((sum, value) => sum + value, 0) / total) * 100 : 0;
  const hhi = total > 0 ? entries.reduce((sum, value) => sum + (value / total) ** 2, 0) : 0;
  const eff = hhi > 0 ? 1 / hhi : 0;

  let branch = "sebar";
  let tone = "up";
  if (total <= 0) {
    branch = "na";
    tone = "neutral";
  } else if (top3 >= 60 || hhi >= 0.25) {
    branch = "pekat";
    tone = "tie";
  } else if (top3 >= 40) {
    branch = "sedang";
    tone = "neutral";
  }

  return {
    branch,
    tone,
    value: total > 0 ? `Top 3: ${fmtDec1(top3)}%` : "—",
    data: {
      ...common,
      top3: total > 0 ? fmtDec1(top3) : undefined,
      eff: fmtDec1(eff),
      hhi: fmtDec1(hhi * 100),
    },
  };
}

function classifyHealth(ctx) {
  const metrics = ctx.metrics;
  const common = getSeriesCommonData(ctx);
  if (metrics.pairs < 8) {
    return { branch: "na", tone: "neutral", value: "—", data: common };
  }

  const trend = clamp(50 + (metrics.deltaPct ?? 0), 0, 100);
  const stability = clamp(100 - (metrics.vol ?? 0) * 8, 0, 100);
  const activity = metrics.max > 0 ? (metrics.latest / metrics.max) * 100 : 0;
  let score = 0;
  const components = [
    ["tren", trend],
    ["kestabilan", stability],
    ["keramaian", activity],
  ];
  if (ctx.selectedSeries.type === "issg") {
    score = 0.35 * trend + 0.35 * stability + 0.3 * activity;
  } else {
    const uptime = ctx.availability?.uptimePercent ?? 0;
    score = 0.25 * trend + 0.25 * stability + 0.2 * activity + 0.3 * uptime;
    components.push(["uptime", uptime]);
    if (ctx.availability && ctx.availability.status === "OFFLINE") {
      score = Math.min(score, 30);
    }
  }
  score = Math.round(score);

  let weakName = components[0][0];
  let weakValue = components[0][1];
  components.forEach(([name, value]) => {
    if (value < weakValue) {
      weakName = name;
      weakValue = value;
    }
  });

  let branch = "lemah";
  let tone = "down";
  if (score >= 75) {
    branch = "baik";
    tone = "up";
  } else if (score >= 50) {
    branch = "cukup";
    tone = "neutral";
  }

  return {
    branch,
    tone,
    value: `${score}/100${metrics.coverage < 60 ? " · sementara" : ""}`,
    data: {
      ...common,
      score: fmtInt(score),
      weak: weakName,
      weakScore: fmtInt(Math.round(weakValue)),
      trend: fmtInt(trend),
      stability: fmtInt(stability),
      activity: fmtInt(activity),
    },
  };
}

function truncateDetail(text, maxLength = 170) {
  if (text.length <= maxLength) {
    return text;
  }
  return `${text.slice(0, maxLength - 1)}…`;
}

function truncateHeadline(text) {
  return truncateDetail(String(text || "").replace(/\s+/g, " ").trim(), 90);
}

function getInsightSectionForCard(key, qualityFirst) {
  if (key === "quality") {
    return qualityFirst ? "Sekarang" : "Posisi & Kesehatan";
  }
  if (["availability", "position", "momentum", "alert"].includes(key)) {
    return "Sekarang";
  }
  if (["average", "high", "low", "peak", "volatility", "direction"].includes(key)) {
    return "Pola";
  }
  return "Posisi & Kesehatan";
}

function buildInsights(selectedSeries) {
  if (!selectedSeries) {
    return {
      headlines: [],
      summary:
        "Belum ada data cukup untuk membuat insight. Muat CSV dulu lalu pilih server atau ISSG yang ingin dianalisis.",
      cards: [],
    };
  }

  const rangeKey = state.selectedRange;
  const built = buildInsightSeries(selectedSeries, rangeKey);
  const metrics = built.metrics;
  const rangeSnapshots = filterByRange(state.snapshots, rangeKey);
  const snapshotMap = new Map((state.snapshots || []).map((snapshot) => [snapshot.timestamp, snapshot]));
  const latestSnapshot = state.snapshots?.[state.snapshots.length - 1] || null;
  const firstSnapshot = rangeSnapshots[0] || null;
  const lastSnapshot = rangeSnapshots[rangeSnapshots.length - 1] || null;
  const server =
    selectedSeries.type === "server"
      ? state.servers.find((candidate) => candidate.id === selectedSeries.id) || null
      : null;
  const timelineItems =
    selectedSeries.type === "server"
      ? selectedSeries.timelineItems || buildServerTimeline(server, rangeKey)
      : [];
  const availability =
    selectedSeries.type === "server"
      ? analyzeAvailabilityTimeline(timelineItems, metrics.E || getSamplingIntervalSeconds(rangeSnapshots), {
          gapThresholdSeconds: getChartGapThresholdSeconds(rangeKey),
          latestSnapshotTimestamp: latestSnapshot?.timestamp || 0,
        })
      : null;
  const serverNames = new Map();
  (state.servers || []).forEach((item) => {
    serverNames.set(item.id, getServerDisplayName(item));
  });
  (state.rows || []).forEach((row) => {
    const id = `${row.ip}:${row.port}`;
    if (!serverNames.has(id) && row.hostname) {
      serverNames.set(id, row.hostname);
    }
  });

  const peakStats = computePeakStats(built.points, rangeKey, metrics);
  const monthlyRecord =
    selectedSeries.type === "issg"
      ? getMonthlyRecordForIssg()
      : getMonthlyRecordForServer(selectedSeries.id);
  const ctx = {
    monthlyRecord,
    selectedSeries,
    seriesId: selectedSeries.id,
    rangeKey,
    rangeLabel: built.rangeLabel,
    unit: built.unit,
    subject: built.subject,
    metrics,
    points: built.points,
    rawItems: built.rawItems,
    server,
    availability,
    peakStats,
    snapshotMap,
    rangeSnapshots,
    firstSnapshot,
    lastSnapshot,
    latestSnapshot,
    serverNames,
  };

  const classifierMap = {
    quality: classifyQuality,
    availability: classifyAvailability,
    position: classifyPosition,
    momentum: classifyMomentum,
    alert: classifyAlert,
    average: classifyAverage,
    high: classifyHigh,
    low: classifyLow,
    peak: classifyPeak,
    volatility: classifyVolatility,
    direction: classifyDirection,
    capacity: classifyCapacity,
    share: classifyShare,
    drivers: classifyDrivers,
    concentration: classifyConcentration,
    health: classifyHealth,
  };

  const keys =
    selectedSeries.type === "issg"
      ? [
          "quality",
          "position",
          "momentum",
          "alert",
          "average",
          "high",
          "low",
          "peak",
          "volatility",
          "direction",
          "drivers",
          "concentration",
          "health",
        ]
      : [
          "quality",
          "availability",
          "position",
          "momentum",
          "alert",
          "average",
          "high",
          "low",
          "peak",
          "volatility",
          "direction",
          "capacity",
          "share",
          "health",
        ];

  const order = keys.slice();
  if (metrics.coverage >= 70) {
    const qualityIndex = order.indexOf("quality");
    if (qualityIndex >= 0) {
      order.splice(qualityIndex, 1);
      order.push("quality");
    }
  }

  const computed = {};
  keys.forEach((key) => {
    const classifier = classifierMap[key];
    if (classifier) {
      computed[key] = classifier(ctx);
    }
  });

  const periodKey = getPeriodKey(latestSnapshot?.timestamp || metrics.lastTs || 0, rangeKey);
  const qualityFirst = metrics.coverage < 70;
  const story = getStoryEngine();
  const storyFacts = buildStoryFacts(ctx, computed);
  const usedTwists = new Set();
  ctx.storyFacts = storyFacts;
  ctx.usedTwists = usedTwists;
  ctx.periodKey = periodKey;
  const cards = order.map((key) => {
    const result = computed[key];
    const copyCard = INSIGHT_COPY[key] || { branches: {}, title: key };
    const branchCopy = copyCard.branches?.[result.branch] || { variants: [], tone: "neutral" };
    const variants =
      result.useOverride && copyCard.overrideVariants
        ? copyCard.overrideVariants
        : branchCopy.variants;
    const seed = `${ctx.seriesId}|${rangeKey}|${key}|${result.branch}|${periodKey}`;
    const storySeed = `${ctx.seriesId}|${periodKey}|${key}`;
    let detailRaw;
    if (story) {
      detailRaw = story.renderCard({
        cardKey: key,
        facts: storyFacts.facts,
        data: storyFacts.data,
        seed: storySeed,
        valueText: String(result.value ?? "-"),
        rangeLabel: ctx.rangeLabel,
        oldVariants: variants,
        oldData: result.data,
        usedTwists,
      });
    } else {
      detailRaw = pickVariant(seed, variants, result.data);
    }
    if (key === "high") {
      const hasPeak = /peak/i.test(detailRaw) && /\d/.test(detailRaw);
      if (!hasPeak) {
        const recText = monthlyRecord ? fmtInt(monthlyRecord) : "belum ada";
        detailRaw = `Peak rentang ${fmtInt(metrics.max)} | Record bulan ini ${recText}. ${detailRaw}`;
      }
    }
    let detail = truncateDetail(detailRaw, 170);
    if (!/\d/.test(detail)) {
      const valueText = String(result.value ?? "");
      detail = /\d/.test(valueText)
        ? truncateDetail(`${valueText}. ${detailRaw}`, 170)
        : truncateDetail(`${fmtInt(metrics.n)} sampel terekam. ${detailRaw}`, 170);
    }
    const title = branchCopy.title || copyCard.title || key;
    return {
      key,
      title,
      value: String(result.value ?? "—"),
      detail,
      tone: result.tone || branchCopy.tone || "neutral",
      section: getInsightSectionForCard(key, qualityFirst),
    };
  });

  const headline2 = buildContextHeadline(ctx, computed);
  const headlines = buildInsightHeadlines(ctx, computed, headline2, rangeKey);
  if (story) {
    const storySeed = `${ctx.seriesId}|${periodKey}`;
    const mainHeadline = story.renderHeadline(storyFacts.facts, storyFacts.data, storySeed);
    if (mainHeadline) {
      headlines[0] = truncateHeadline(mainHeadline);
    }
  }
  const summary = buildInsightSummary(ctx, computed, headline2, rangeKey);

  return {
    headlines,
    summary,
    cards,
    storyFacts,
    periodKey,
    key: storyFacts.key,
    spark: built.points.map((point) => point.v),
  };
}

function buildContextHeadline(ctx, computed) {
  if (ctx.selectedSeries.type === "issg") {
    const drivers = computed.drivers;
    const branch = drivers?.branch;
    const data = drivers?.data || {};
    if ((branch === "terpusat_naik" || branch === "terpusat_turun") && data.topName) {
      return `${data.topName} jadi penggerak utama.`;
    }
    if (data.up !== undefined && data.dn !== undefined) {
      return `${data.up} server naik, ${data.dn} turun.`;
    }
    return "Pergerakan pasar belum bisa dibandingkan.";
  }

  const share = computed.share;
  const branch = share?.branch;
  const data = share?.data || {};
  if (branch === "kalah_cepat" && data.share) {
    return `Naik, tapi pangsa turun ke ${data.share}%.`;
  }
  if ((branch === "menang" || branch === "tahan") && data.share) {
    return `Pangsa menguat ke ${data.share}% (#${data.rank ?? "—"}).`;
  }
  if (branch === "kalah" && data.share) {
    return `Pangsa melemah ke ${data.share}%.`;
  }
  if (data.share && data.rank) {
    return `Peringkat #${data.rank}, pangsa ${data.share}%.`;
  }
  if (data.rank) {
    return `Peringkat #${data.rank} saat ini.`;
  }
  return "";
}

function buildInsightHeadlines(ctx, computed, headline2, rangeKey) {
  const metrics = ctx.metrics;
  const subject = ctx.subject;
  const rangeLabel = ctx.rangeLabel;
  const alert = computed.alert;
  const momentum = computed.momentum;
  const health = computed.health;
  const volatility = computed.volatility;
  const serverOffline = ctx.selectedSeries.type === "server" && ctx.availability?.status === "OFFLINE";

  let first = "";
  if (metrics.n === 0) {
    first = `${subject}: belum ada sampel di rentang ${rangeLabel}.`;
  } else if (metrics.n === 1) {
    first = `${subject}: baru 1 sampel, belum ada tren.`;
  } else if (serverOffline) {
    first = `${subject} offline sejak ${fmtWibShort(ctx.availability.lastSeenTimestamp)}.`;
  } else if (alert?.branch === "drop_aktif" && metrics.latestEvent) {
    first = `${subject}: ${fmtInt(metrics.latestEvent.from)} → ${fmtInt(metrics.latestEvent.to)}, belum pulih.`;
  } else if (alert?.branch === "spike_aktif" && metrics.latestEvent) {
    const pct = metrics.latestEvent.pct === null ? "—" : `${fmtDec1(metrics.latestEvent.pct)}%`;
    first = `${subject}: lonjakan ${pct} masih bertahan.`;
  } else if (["naik_lanjut", "naik_tertahan", "naik_tipis", "turun_balik", "turun", "turun_tipis"].includes(momentum?.branch)) {
    first = `${subject}: ${fmtSignedInt(metrics.delta)} ${ctx.unit} dalam ${rangeLabel}.`;
  } else {
    first = `${subject}: relatif datar di ${metrics.n ? fmtInt(metrics.latest) : "—"}.`;
  }

  const rangeSeconds = getRangeSeconds(rangeKey);
  const spanSeconds = rangeSeconds ?? Math.max(0, metrics.lastTs - metrics.sinceTs);
  const rangeHours = fmtDec1(spanSeconds / 3600);
  const healthScore = health?.data?.score ?? "—";
  let third = "";
  if (metrics.coverage < 60) {
    third = `Sementara: terekam ${fmtDec1(metrics.validSec / 3600)} dari ${rangeHours} jam.`;
  } else if (ctx.peakStats?.valid && ctx.peakStats.window) {
    third = `Jam ramai ${ctx.peakStats.window} WIB · health ${healthScore}/100.`;
  } else {
    third = `Volatilitas ${volatility?.data?.labelLower || "—"} · health ${healthScore}/100.`;
  }

  return [first, headline2 || "Konteks pasar belum tersedia.", third]
    .filter(Boolean)
    .slice(0, 3)
    .map(truncateHeadline);
}

function buildInsightSummary(ctx, computed, headline2, rangeKey) {
  const metrics = ctx.metrics;
  const subject = ctx.subject;
  const unit = ctx.unit;
  const rangeLabel = ctx.rangeLabel;

  if (metrics.n === 0) {
    return `Belum ada sampel ${subject} di rentang ${rangeLabel}. Coba rentang lain atau tunggu sampel berikutnya.`;
  }
  if (metrics.n === 1) {
    return `Baru ada satu sampel ${subject}: ${fmtInt(metrics.latest)} ${unit}. Arah dan kestabilan belum bisa dihitung.`;
  }

  const latestText = fmtInt(metrics.latest);
  const deltaSign = metrics.delta > 0 ? "+" : metrics.delta < 0 ? "-" : "";
  const deltaText = `${deltaSign}${fmtInt(Math.abs(metrics.delta))}`;
  const sinceText = fmtWibTime(metrics.sinceTs);
  const isIssg = ctx.selectedSeries.type === "issg";
  const story = getStoryEngine();
  const sf = ctx.storyFacts || null;
  const seed = `${ctx.seriesId}|${ctx.periodKey || rangeKey}|brief`;

  // 1) Apa yang terjadi
  const sentence1 = `${subject} kini ${latestText} pemain, ${deltaText} sejak ${sinceText}.`;

  // 2) Konteks: kalimat CARD_RULES momentum yang cocok
  let sentence2 = "";
  if (story && sf) {
    const momentumText = story.renderCardFactText("momentum", sf.facts, sf.data, `${seed}|momentum`);
    if (momentumText) {
      sentence2 = momentumText;
    }
  }
  if (!sentence2) {
    const contextCore = String(headline2 || "").trim().replace(/\.+$/, "");
    sentence2 = contextCore
      ? `${contextCore}.`
      : `Geraknya ${computed.volatility?.data?.labelLower || "-"} dengan puncak ${metrics.n ? fmtInt(metrics.max) : "-"}.`;
  }

  // 3) Yang dipantau: kalimat TWISTS paling spesifik (belum dipakai di kartu)
  const serverOffline = ctx.selectedSeries.type === "server" && ctx.availability?.status === "OFFLINE";
  let sentence3 = "";
  if (serverOffline) {
    sentence3 = `Server ini offline sejak ${fmtWibShort(ctx.availability.lastSeenTimestamp)}.`;
  } else if (story && sf) {
    const twistText = story.pickTwist(sf.facts, sf.data, `${seed}|watch`, ctx.usedTwists || new Set());
    if (twistText) {
      sentence3 = twistText;
    }
  }
  if (!sentence3) {
    const yInfo = getYesterdayComparator({
      ts: metrics.lastTs,
      value: metrics.latest,
      serverId: isIssg ? null : ctx.selectedSeries.id,
    });
    if (yInfo.available) {
      sentence3 = `Dibanding jam yang sama kemarin, ${fmtSignedPct(yInfo.pct)} (${fmtInt(yInfo.yesterdayValue)} ${unit} vs ${latestText}).`;
    } else if (computed.alert?.branch === "drop_aktif" && metrics.latestEvent) {
      sentence3 = `Titik yang layak dilihat: sekitar ${fmtWibTime(metrics.latestEvent.time)}.`;
    } else if (computed.peak?.valid && computed.peak.window) {
      const peakScope = computed.peak.branch === "hari_ini" ? "hari ini" : "biasanya";
      sentence3 = `Jam ramai ${peakScope} sekitar ${computed.peak.window} WIB.`;
    } else {
      sentence3 = `Pembanding jam yang sama kemarin belum ada; pantau ${fmtInt(metrics.max)} sebagai puncak rentang.`;
    }
  }

  return [sentence1, sentence2, sentence3].filter(Boolean).join(" ");
}

const SPARK_COLORS = {
  up: { line: "#22c55e", fill: "rgba(34, 197, 94, 0.14)" },
  down: { line: "#ef4444", fill: "rgba(239, 68, 68, 0.14)" },
  tie: { line: "#f59e0b", fill: "rgba(245, 158, 11, 0.14)" },
  neutral: { line: "#94a3b8", fill: "rgba(148, 163, 184, 0.12)" },
};

function downsampleSparkValues(values, maxPoints) {
  const clean = (values || []).map(Number).filter((value) => Number.isFinite(value));
  if (clean.length <= maxPoints) {
    return clean;
  }
  const out = [];
  const step = (clean.length - 1) / (maxPoints - 1);
  for (let i = 0; i < maxPoints; i += 1) {
    out.push(clean[Math.round(i * step)]);
  }
  return out;
}

function drawSparkCanvas(canvas, values, colors) {
  if (!canvas || typeof canvas.getContext !== "function" || !values || values.length < 2) {
    return;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx || typeof ctx.beginPath !== "function") {
    return;
  }
  const dpr = Math.min(2, (typeof window !== "undefined" && window.devicePixelRatio) || 1);
  const w = 160;
  const h = 32;
  const pad = 3;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  if (typeof ctx.setTransform === "function") {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  ctx.clearRect(0, 0, w, h);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const step = (w - pad * 2) / (values.length - 1);
  const points = values.map((value, index) => [
    pad + index * step,
    h - pad - ((value - min) / span) * (h - pad * 2),
  ]);
  if (typeof ctx.moveTo !== "function") {
    return;
  }
  ctx.beginPath();
  points.forEach(([x, y], index) => {
    if (index === 0) {
      ctx.moveTo(x, y);
    } else {
      ctx.lineTo(x, y);
    }
  });
  ctx.strokeStyle = colors.line;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.lineTo(points[points.length - 1][0], h - pad);
  ctx.lineTo(points[0][0], h - pad);
  ctx.closePath();
  ctx.fillStyle = colors.fill;
  ctx.fill();
}

function drawInsightSparklines(model) {
  if (typeof document === "undefined" || !elements.insightCards || !model) {
    return;
  }
  const values = downsampleSparkValues(model.spark || [], 48);
  if (values.length < 2) {
    return;
  }
  const canvases = elements.insightCards.querySelectorAll("canvas.insight-spark");
  canvases.forEach((canvas, index) => {
    const card = model.cards[index];
    const colors = SPARK_COLORS[card?.tone] || SPARK_COLORS.neutral;
    drawSparkCanvas(canvas, values, colors);
  });
}

function renderInsights() {
  const selectedSeries = getSelectedSeries();
  const insightModel = buildInsights(selectedSeries);

  if (elements.insightPanelLabel) {
    if (!selectedSeries) {
      elements.insightPanelLabel.textContent = "SERVER INTELLIGENCE";
    } else if (selectedSeries.type === "issg") {
      elements.insightPanelLabel.textContent = "ISSG INTELLIGENCE";
    } else {
      elements.insightPanelLabel.textContent = "SERVER INTELLIGENCE";
    }
  }

  const headlines = (insightModel.headlines || []).filter(Boolean);
  if (elements.insightHeadline) {
    elements.insightHeadline.textContent = headlines[0] || "Ringkasan belum tersedia";
  }
  if (elements.insightMore && elements.insightHeadlines) {
    const secondary = headlines.slice(1, 3);
    elements.insightMore.hidden = secondary.length === 0;
    elements.insightHeadlines.innerHTML = secondary
      .map((headline) => `<li>${escapeHtml(headline)}</li>`)
      .join("");
  }

  const key = insightModel.key || {};
  if (elements.insightKeyPlayers) {
    elements.insightKeyPlayers.textContent = key.players || "-";
  }
  if (elements.insightKeyPlayersSub) {
    elements.insightKeyPlayersSub.textContent = key.playersSub || "";
  }
  if (elements.insightKeyChange) {
    elements.insightKeyChange.textContent = key.change || "-";
  }
  if (elements.insightKeyChangeSub) {
    elements.insightKeyChangeSub.textContent = key.changeSub || "";
  }
  if (elements.insightKeyChangeLabel) {
    elements.insightKeyChangeLabel.textContent = key.changeLabel || "PERUBAHAN";
  }
  if (elements.insightKeyRank) {
    elements.insightKeyRank.textContent = key.rank || "-";
  }
  if (elements.insightKeyRankSub) {
    elements.insightKeyRankSub.textContent = key.rankSub || "";
  }
  if (elements.insightKeyRankLabel) {
    elements.insightKeyRankLabel.textContent = key.rankLabel || "RANK / SHARE";
  }

  if (elements.insightSummary) {
    elements.insightSummary.textContent = insightModel.summary;
  }

  if (!elements.insightCards) {
    return;
  }

  if (!insightModel.cards.length) {
    elements.insightCards.innerHTML = `
      <article class="insight-card">
        <span class="status-label">Insight</span>
        <strong>Data belum cukup</strong>
        <p>Muat data tambahan atau pilih rentang waktu lain untuk menghasilkan insight.</p>
      </article>
    `;
    return;
  }

  const story = getStoryEngine();
  const cardHelp = story && story.CARD_HELP ? story.CARD_HELP : {};
  let lastSection = "";
  elements.insightCards.innerHTML = insightModel.cards
    .map((card) => {
      const sectionHeading =
        card.section && card.section !== lastSection
          ? `<h3 class="insight-section">${escapeHtml(card.section)}</h3>`
          : "";
      lastSection = card.section || lastSection;
      const tip = cardHelp[card.key] || "Artinya apa: angka ini menunjukkan kondisi terkini.";
      return `
        ${sectionHeading}
        <article class="insight-card" data-card="${escapeHtml(card.key)}">
          <div class="insight-card-head">
            <span class="status-label">${escapeHtml(card.title)}</span>
            <span class="insight-help" tabindex="0" role="note" aria-label="${escapeHtml(tip)}" data-tip="${escapeHtml(tip)}" title="${escapeHtml(tip)}">?</span>
          </div>
          <strong class="${escapeHtml(card.tone)}">${escapeHtml(card.value)}</strong>
          <canvas class="insight-spark" width="160" height="32" aria-hidden="true"></canvas>
          <p>${escapeHtml(card.detail)}</p>
        </article>
      `;
    })
    .join("");
  drawInsightSparklines(insightModel);
}


function updateOverview() {
  const latestSnapshot = state.snapshots[state.snapshots.length - 1];
  const totalPlayers = latestSnapshot ? latestSnapshot.totalPlayers : 0;
  const activeServers = latestSnapshot ? latestSnapshot.activeServers : 0;
  const currentIssg = latestSnapshot ? latestSnapshot.issg : 0;

  elements.totalPlayers.textContent = formatNumber(totalPlayers);
  elements.activeServers.textContent = formatNumber(activeServers);
  elements.trackedServers.textContent = formatNumber(state.servers.length);
  elements.issgValue.textContent = formatNumber(currentIssg);

  const snapshotRange = filterByRange(state.snapshots, state.selectedRange);
  const playersDelta = getRangeDelta(snapshotRange, state.selectedRange, (item) => item.totalPlayers);
  const activeDelta = getRangeDelta(snapshotRange, state.selectedRange, (item) => item.activeServers);
  const issgDelta = getRangeDelta(snapshotRange, state.selectedRange, (item) => item.issg);
  const baselineIndex = getBaselineIndexForRange(snapshotRange, state.selectedRange);
  const baselineIssg = baselineIndex >= 0 ? Number(snapshotRange[baselineIndex]?.issg || 0) : currentIssg;
  const issgPercent = baselineIssg > 0 ? (issgDelta / baselineIssg) * 100 : null;

  const issgDeltaInfo = getIssgDeltaInfo(state.selectedRange);
  const sinceSuffix = issgDeltaInfo.sinceLabel ? ` sejak ${issgDeltaInfo.sinceLabel}` : "";
  const latestTsForCompare = state.snapshots.length ? state.snapshots[state.snapshots.length - 1].timestamp : 0;
  const playerY = getYesterdayComparator({ ts: latestTsForCompare, value: totalPlayers, serverId: null });
  elements.playerDelta.textContent = `${formatDelta(playersDelta)}${sinceSuffix} · ${playerY.text}`;
  elements.playerDelta.className = getDeltaClass(playersDelta);
  elements.serverDelta.textContent = formatDelta(activeDelta);
  elements.serverDelta.className = getDeltaClass(activeDelta);
  elements.issgDelta.textContent =
    issgPercent === null
      ? `${formatDelta(issgDelta)}${sinceSuffix} · ${playerY.text}`
      : `${formatDelta(issgDelta)} | ${formatPercent(issgPercent)}${sinceSuffix} · ${playerY.text}`;
  elements.issgDelta.className = getDeltaClass(issgDelta);

  const latestTimestamp = state.rows.reduce((max, row) => Math.max(max, row.timestamp), 0);
  if (elements.snapshotTime) {
    elements.snapshotTime.textContent = formatSnapshotTimestamp(latestTimestamp);
  }
  if (elements.rowCount) {
    elements.rowCount.textContent = formatNumber(state.rows.length);
  }
}

function renderTimeframeButtons() {
  elements.timeframeControls.innerHTML = RANGE_OPTIONS.map((option) => {
    const activeClass = option.key === state.selectedRange ? " is-active" : "";
    return `
      <button class="action-button timeframe-button${activeClass}" type="button" data-range="${option.key}">
        ${option.label}
      </button>
    `;
  }).join("");
  updateDeltaHeader();
}

function updateServerOptions() {
  const previousSelection = state.selectedServerId;
  const query = state.chartSearchQuery.trim().toLowerCase();
  const seriesOptions = getChartSeriesOptions();
  const visibleOptions = query
    ? seriesOptions.filter((option) => option.searchText.includes(query))
    : seriesOptions;

  elements.serverSelect.innerHTML = "";

  if (!seriesOptions.length) {
    const option = document.createElement("option");
    option.textContent = "No series available";
    option.value = "";
    elements.serverSelect.appendChild(option);
    state.selectedServerId = null;
    return null;
  }

  if (!visibleOptions.length) {
    const option = document.createElement("option");
    option.textContent = "No matching series";
    option.value = "";
    elements.serverSelect.appendChild(option);
  } else {
    visibleOptions.forEach((item) => {
      const option = document.createElement("option");
      option.value = item.value;
      option.textContent = item.text;
      elements.serverSelect.appendChild(option);
    });
  }

  if (previousSelection && seriesOptions.some((option) => option.value === previousSelection)) {
    state.selectedServerId = previousSelection;
  } else {
    state.selectedServerId = state.servers[0]?.id || (state.snapshots.length ? ISSG_ID : null);
  }

  if (visibleOptions.some((option) => option.value === state.selectedServerId)) {
    elements.serverSelect.value = state.selectedServerId || "";
  } else if (visibleOptions[0]) {
    elements.serverSelect.value = visibleOptions[0].value;
  } else {
    elements.serverSelect.value = "";
  }

  state.selectedServerId = elements.serverSelect.value || null;
  return state.selectedServerId;
}

function renderTable() {
  const totalPages = Math.max(1, Math.ceil(state.filteredLeaderboardRows.length / PAGE_SIZE));
  state.page = Math.min(state.page, totalPages);
  state.page = Math.max(1, state.page);

  const startIndex = (state.page - 1) * PAGE_SIZE;
  const pageRows = state.filteredLeaderboardRows.slice(startIndex, startIndex + PAGE_SIZE);
  const isTracked = state.leaderboardMode === "tracked";

  if (!pageRows.length) {
    elements.tableBody.innerHTML = `
      <tr>
        <td colspan="10" class="empty-state">No servers match the current filter.</td>
      </tr>
    `;
  } else {
    elements.tableBody.innerHTML = pageRows
      .map((server, index) => {
        const rank = startIndex + index + 1;
        const pinned = typeof isServerPinned === "function" && isServerPinned(server.id);
        const code = typeof getServerCodeById === "function" ? getServerCodeById(server.id) : "";
        const pinBtn = `<button type="button" class="pin-btn${pinned ? " is-pinned" : ""}" data-pin-server="${escapeHtml(server.id)}" aria-pressed="${pinned ? "true" : "false"}" title="${pinned ? "Lepas dari watchlist" : "Pin ke watchlist SERVER SAYA"}" aria-label="${pinned ? "Lepas pin server" : "Pin server"}">${pinned ? "★" : "☆"}</button>`;
        const rankChange =
          typeof getRankChangeInfo === "function"
            ? getRankChangeInfo(server, rank, state.leaderboardMode)
            : { available: false, diff: 0 };
        let rankArrow = '<span class="rank-flat" title="Belum ada pembanding rank">–</span>';
        if (rankChange.available) {
          if (rankChange.diff > 0) {
            rankArrow = `<span class="rank-up" title="Naik ${rankChange.diff} peringkat">▲${rankChange.diff}</span>`;
          } else if (rankChange.diff < 0) {
            rankArrow = `<span class="rank-down" title="Turun ${Math.abs(rankChange.diff)} peringkat">▼${Math.abs(rankChange.diff)}</span>`;
          } else {
            rankArrow = '<span class="rank-flat" title="Rank tetap">–</span>';
          }
        }
        const sharePct =
          typeof getServerSharePct === "function"
            ? getServerSharePct(server, state.leaderboardMode)
            : null;
        const shareText = sharePct !== null && Number.isFinite(sharePct) ? `${fmtDec1(sharePct)}%` : "–";
        const sparkValues = typeof getServerSparkValues === "function" ? getServerSparkValues(server) : [];
        const sparkCell =
          sparkValues.length >= 2
            ? `<canvas class="row-spark" width="64" height="20" data-id="${escapeHtml(server.id)}" aria-hidden="true"></canvas>`
            : '<span class="rank-flat">–</span>';
        const serverCell = `
            <td class="server-name">
              <div class="server-primary"><span class="server-code">${escapeHtml(code)}</span> ${escapeHtml(getServerDisplayName(server))}</div>
              ${
                getServerSubtitle(server)
                  ? `<div class="server-secondary">${escapeHtml(getServerSubtitle(server))}</div>`
                  : ""
              }
            </td>`;
        if (isTracked) {
          const avgClass = getTrackedAvgClass(server, pageRows);
          return `
          <tr data-server-id="${escapeHtml(server.id)}">
            <td>${rank}</td>
            <td class="pin-cell">${pinBtn}</td>
            ${serverCell}
            <td>${formatNumber(server.peakPlayers)}</td>
            <td class="col-optional">${formatNumber(server.monthlyCapacity)}</td>
            <td><span class="${avgClass}">${formatNumber(Math.round(server.avgPlayers || 0))}</span></td>
            <td>${escapeHtml(shareText)}</td>
            <td class="col-optional">${formatNumber(server.peakPlayers)}</td>
            <td>${rankArrow}</td>
            <td class="spark-cell">${sparkCell}</td>
          </tr>
        `;
        }
        const delta = getServerDeltaForRange(server, state.selectedRange);
        const record = getMonthlyRecordForServer(server.id);
        return `
          <tr data-server-id="${escapeHtml(server.id)}">
            <td>${rank}</td>
            <td class="pin-cell">${pinBtn}</td>
            ${serverCell}
            <td>${formatNumber(server.latest.onlinePlayers)}</td>
            <td class="col-optional">${formatNumber(server.latest.maxplayers)}</td>
            <td><span class="${getDeltaClass(delta)}">${formatDelta(delta)}</span></td>
            <td>${escapeHtml(shareText)}</td>
            <td class="col-optional">${record ? formatNumber(record) : "–"}</td>
            <td>${rankArrow}</td>
            <td class="spark-cell">${sparkCell}</td>
          </tr>
        `;
      })
      .join("");
  }

  elements.pageIndicator.textContent = `Page ${state.page} / ${totalPages}`;
  elements.prevPageButton.disabled = state.page <= 1;
  elements.nextPageButton.disabled = state.page >= totalPages;
  if (
    typeof window !== "undefined" &&
    window.SampTerminal &&
    typeof window.SampTerminal.drawLeaderboardSparklines === "function"
  ) {
    window.SampTerminal.drawLeaderboardSparklines();
  }
}

function getSelectedSeries() {
  if (state.selectedServerId === ISSG_ID) {
    return {
      type: "issg",
      id: ISSG_ID,
      label: "ISSG",
      title: "ISSG Trend (Total Players Market)",
      context: "Total pemain gabungan seluruh server SA-MP.",
      items: filterByRange(state.snapshots, state.selectedRange),
      datasets: [
        {
          label: "Total Players (Market)",
          dataKey: "issg",
          color: "#22c55e",
          backgroundColor: "rgba(34, 197, 94, 0.16)",
          borderWidth: 2,
          fill: true,
          tension: 0.2,
          pointRadius: 2,
        },
      ],
      details: {
        identity: "ISSG (Total Players Gabungan)",
        gamemode: "N/A",
        map: "N/A",
        time: "N/A",
        weather: "N/A",
      },
    };
  }

  const server = state.servers.find((item) => item.id === state.selectedServerId);
  if (!server) {
    return null;
  }

  const timelineItems = buildServerTimeline(server, state.selectedRange);

  return {
    type: "server",
    id: server.id,
    label: getServerDisplayName(server),
    title: "Player + Weather Trend (Pemain + Cuaca)",
    context: `${getServerDisplayName(server)} | Rentang ${getRangeLabel(state.selectedRange)} | Zona waktu WIB`,
    items: filterByRange(server.entries, state.selectedRange),
    timelineItems,
    datasets: [
      {
        label: "Online Players (Pemain Online)",
        dataKey: "onlinePlayers",
        color: "#f59e0b",
        backgroundColor: "rgba(245, 158, 11, 0.18)",
        borderWidth: 2,
        fill: true,
        tension: 0.25,
        pointRadius: 2,
        yAxisID: "y",
        drivesScaleMax: true,
        spanGaps: false,
      },
      {
        label: "Capacity (Kapasitas)",
        dataKey: "maxplayers",
        color: "#475569",
        backgroundColor: "transparent",
        borderWidth: 1.5,
        fill: false,
        tension: 0,
        pointRadius: 0,
        borderDash: [6, 6],
        yAxisID: "y",
      },
      {
        label: "Weather (Cuaca)",
        dataKey: "weather",
        color: "#38bdf8",
        backgroundColor: "transparent",
        borderWidth: 2,
        fill: false,
        tension: 0,
        pointRadius: 2,
        borderDash: [3, 5],
        yAxisID: "weather",
        hidden: !server.entries.some((entry) => getWeatherCode(entry.weather) !== null),
        formatter: (value) => getWeatherCode(value),
        tooltipFormatter: (value) => formatWeather(value),
      },
      {
        label: "Availability (Online/Offline)",
        dataKey: "availability",
        color: "#a78bfa",
        backgroundColor: "transparent",
        borderWidth: 1.5,
        fill: false,
        tension: 0,
        pointRadius: 0,
        borderDash: [2, 4],
        yAxisID: "availability",
        stepped: true,
        formatter: (value) => (Number(value) ? 1 : 0),
        tooltipFormatter: (value) => (Number(value) ? "Online" : "Offline"),
      },
    ],
    details: {
      identity: server.hostname ? `${server.hostname} (${server.ip}:${server.port})` : server.id,
      gamemode: server.gamemode || "N/A",
      map: server.mapname || "N/A",
      time: formatServerTime(server.worldtime),
      weather: formatWeather(server.weather),
    },
  };
}

function renderChart() {
  const selectedSeries = getSelectedSeries();
  const canvas = document.getElementById("serverChart");

  if (!selectedSeries || !window.Chart) {
    if (state.chart) {
      state.chart.destroy();
      state.chart = null;
    }
    const context = canvas.getContext("2d");
    context.clearRect(0, 0, canvas.width, canvas.height);
    if (elements.chartTitle) {
      elements.chartTitle.textContent = "Player Trend (Pergerakan Pemain)";
    }
    if (elements.chartContext) {
      elements.chartContext.textContent = "WIB view with flexible time range.";
    }
    elements.serverIdentity.textContent = "-";
    elements.serverGamemode.textContent = "N/A";
    elements.serverMap.textContent = "N/A";
    elements.serverTime.textContent = "N/A";
    elements.serverWeather.textContent = "N/A";
    if (elements.trackingSince) {
      elements.trackingSince.textContent = "-";
    }
    return;
  }

  if (elements.chartTitle) {
    elements.chartTitle.textContent = selectedSeries.title;
  }
  if (elements.chartContext) {
    elements.chartContext.textContent =
      selectedSeries.type === "issg"
        ? `${selectedSeries.context} Rentang ${getRangeLabel(state.selectedRange)} | Zona waktu WIB`
        : selectedSeries.context;
  }
  elements.serverIdentity.textContent = selectedSeries.details.identity;
  elements.serverGamemode.textContent = selectedSeries.details.gamemode;
  elements.serverMap.textContent = selectedSeries.details.map;
  elements.serverTime.textContent = selectedSeries.details.time;
  elements.serverWeather.textContent = selectedSeries.details.weather;
  if (elements.trackingSince) {
    let trackingStart = 0;
    if (selectedSeries.type === "issg") {
      trackingStart = state.snapshots[0]?.timestamp || 0;
    } else {
      const server = state.servers.find((item) => item.id === selectedSeries.id);
      trackingStart = server?.entries?.[0]?.timestamp || selectedSeries.items[0]?.timestamp || 0;
    }
    elements.trackingSince.textContent = trackingStart ? formatSnapshotTimestamp(trackingStart) : "-";
  }

  const chartItems = selectedSeries.timelineItems || selectedSeries.items;
  const gapThresholdSeconds = getChartGapThresholdSeconds(state.selectedRange);
  const chartPoints = [];
  chartItems.forEach((entry, index) => {
    if (index > 0) {
      const prevTimestamp = Number(chartItems[index - 1].timestamp);
      const currentTimestamp = Number(entry.timestamp);
      if (
        Number.isFinite(prevTimestamp) &&
        Number.isFinite(currentTimestamp) &&
        currentTimestamp - prevTimestamp > gapThresholdSeconds
      ) {
        chartPoints.push({ gap: true, x: ((prevTimestamp + currentTimestamp) / 2) * 1000 });
      }
    }
    chartPoints.push({ gap: false, item: entry, x: Number(entry.timestamp) * 1000 });
  });
  const xValues = chartPoints.map((point) => point.x).filter((value) => Number.isFinite(value));
  const xMin = xValues.length ? Math.min(...xValues) : NaN;
  const xMax = xValues.length ? Math.max(...xValues) : NaN;
  const xSpan = xValues.length > 1 ? xMax - xMin : 60_000;
  const xPadding = Math.max(1000, xSpan * 0.015);

  const datasets = selectedSeries.datasets.map((dataset) => ({
    label: dataset.label,
    data: chartPoints.map((point) => {
      if (point.gap) {
        return { x: point.x, y: null };
      }
      const value = point.item[dataset.dataKey];
      let formattedValue = dataset.formatter
        ? dataset.formatter(value)
        : dataset.dataKey === "issg"
          ? Number(value)
          : value;
      if (formattedValue === null || formattedValue === undefined || formattedValue === "") {
        return { x: point.x, y: null };
      }
      if (typeof formattedValue !== "number") {
        formattedValue = Number(formattedValue);
      }
      return { x: point.x, y: Number.isFinite(formattedValue) ? formattedValue : null };
    }),
    borderColor: dataset.color,
    backgroundColor: dataset.backgroundColor,
    borderWidth: dataset.borderWidth,
    fill: dataset.fill,
    tension: dataset.tension,
    pointRadius: dataset.pointRadius,
    borderDash: dataset.borderDash || [],
    yAxisID: dataset.yAxisID || "y",
    spanGaps: false,
    hidden: dataset.hidden || false,
    drivesScaleMax: dataset.drivesScaleMax || false,
    stepped: dataset.stepped || false,
  }));
  const hasWeatherDataset = datasets.some((dataset) => dataset.yAxisID === "weather" && !dataset.hidden);
  const primaryScale = getPrimaryScaleConfig(datasets);
  const weatherScale = getWeatherScaleConfig(chartItems, hasWeatherDataset);
  const hasAvailabilityDataset = datasets.some((dataset) => dataset.yAxisID === "availability" && !dataset.hidden);
  const availabilityScale = {
    display: hasAvailabilityDataset,
    position: "right",
    min: 0,
    max: 1,
    ticks: {
      color: "#94a3b8",
      stepSize: 1,
      callback(value) {
        return Number(value) >= 1 ? "ON" : "OFF";
      },
    },
    grid: {
      drawOnChartArea: false,
    },
  };

  if (state.chart) {
    state.chart.destroy();
  }

  state.chart = new Chart(canvas, {
    type: "line",
    data: {
      datasets,
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: {
        mode: "index",
        intersect: false,
      },
      plugins: {
        legend: {
          onClick(event, legendItem, legend) {
            const chartInstance = legend.chart;
            const datasetIndex = legendItem.datasetIndex;
            const meta = chartInstance.getDatasetMeta(datasetIndex);

            meta.hidden = meta.hidden === null ? !chartInstance.data.datasets[datasetIndex].hidden : null;
            chartInstance.options.scales.y = getPrimaryScaleConfig(
              chartInstance.data.datasets,
              (index) => chartInstance.isDatasetVisible(index)
            );
            syncWeatherAxisVisibility(chartInstance);
            chartInstance.update();
          },
          labels: {
            color: "#cbd5e1",
            usePointStyle: true,
            boxWidth: 10,
          },
        },
        tooltip: {
          filter(tooltipItem) {
            return tooltipItem.parsed && Number.isFinite(tooltipItem.parsed.y);
          },
          callbacks: {
            title(tooltipItems) {
              const first = tooltipItems[0];
              const point = first ? chartPoints[first.dataIndex] : null;
              return point && point.item ? formatSnapshotTimestamp(point.item.timestamp) : "";
            },
            label(tooltipItem) {
              const point = chartPoints[tooltipItem.dataIndex];
              const datasetConfig = selectedSeries.datasets[tooltipItem.datasetIndex];
              if (!point || !point.item || !Number.isFinite(tooltipItem.parsed?.y)) {
                return "";
              }
              if (datasetConfig?.tooltipFormatter) {
                return `${datasetConfig.label}: ${datasetConfig.tooltipFormatter(
                  point.item[datasetConfig.dataKey]
                )}`;
              }
              return `${tooltipItem.dataset.label}: ${tooltipItem.formattedValue}`;
            },
          },
        },
      },
      scales: {
        x: {
          type: "linear",
          min: Number.isFinite(xMin) ? xMin - xPadding : undefined,
          max: Number.isFinite(xMax) ? xMax + xPadding : undefined,
          ticks: {
            color: "#94a3b8",
            maxRotation: 0,
            autoSkip: true,
            maxTicksLimit: 8,
            callback(value) {
              return formatAxisTimestamp(Math.round(Number(value) / 1000), state.selectedRange);
            },
          },
          grid: {
            color: "rgba(148, 163, 184, 0.12)",
          },
        },
        y: {
          ...primaryScale,
        },
        weather: weatherScale,
        availability: availabilityScale,
      },
    },
  });

  syncWeatherAxisVisibility(state.chart);
  state.chart.update();
}

function applySearch() {
  const query = elements.searchInput.value.trim().toLowerCase();
  state.filteredLeaderboardRows = state.leaderboardRows.filter((server) => {
    const haystack = [
      server.id,
      getServerDisplayName(server),
      getServerSubtitle(server),
      server.gamemode,
      server.mapname,
      server.worldtime,
      formatWeather(server.weather),
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(query);
  });
  state.page = 1;
  renderTable();
}

function hydrateRemoteLeaderboard(payload) {
  const months = Array.isArray(payload && payload.months) ? payload.months.slice() : [];
  const rawByMonth = payload && payload.byMonth && typeof payload.byMonth === "object" ? payload.byMonth : {};
  const leaderboardByMonth = new Map();

  months.forEach((monthKey) => {
    const list = Array.isArray(rawByMonth[monthKey]) ? rawByMonth[monthKey] : [];
    leaderboardByMonth.set(
      monthKey,
      list.map((item) => ({
        id: String(item.id || `${item.ip}:${item.port}`),
        ip: item.ip || "",
        port: Number(item.port) || 0,
        hostname: item.hostname || "",
        gamemode: item.gamemode || "",
        mapname: item.mapname || "",
        worldtime: item.worldtime || "",
        weather: item.weather == null ? "" : String(item.weather),
        peakPlayers: Number(item.peakPlayers) || 0,
        monthlyCapacity: Number(item.monthlyCapacity) || 0,
        avgPlayers: Number(item.avgPlayers) || 0,
        sampleCount: Number(item.sampleCount) || 0,
        lastSeenTimestamp: Number(item.lastSeenTimestamp) || 0,
        entries: [],
      }))
    );
  });

  return { months, leaderboardByMonth };
}

function renderAll() {
  state.snapshots = buildSnapshotState(state.rows);
  state.servers = buildServerState(state.rows);
  const monthlyLeaderboardState = state.remoteLeaderboard
    ? hydrateRemoteLeaderboard(state.remoteLeaderboard)
    : buildMonthlyLeaderboardState(state.rows);
  state.availableLeaderboardMonths = monthlyLeaderboardState.months;
  state.monthlyLeaderboardByMonth = monthlyLeaderboardState.leaderboardByMonth;
  updateLeaderboardMonthOptions();
  updateLeaderboardRows();
  renderTimeframeButtons();
  updateLeaderboardControls();
  updateOverview();
  updateServerOptions();
  updateCompareOptions();
  applySearch();
  renderChart();
  renderInsights();
  renderCompare();
  updateDeltaHeader();
  if (typeof window !== "undefined" && window.SampWatch && typeof window.SampWatch.update === "function") {
    window.SampWatch.update(state.remoteLeaderboard || null);
  }
  if (typeof window !== "undefined" && window.SampWorld && typeof window.SampWorld.render === "function") {
    window.SampWorld.render();
  }
  if (
    typeof window !== "undefined" &&
    window.SampTerminal &&
    typeof window.SampTerminal.render === "function"
  ) {
    window.SampTerminal.render();
  }
}

function selectSeriesFromWorld(seriesId) {
  if (!seriesId || !state.servers.some((server) => server.id === seriesId)) {
    return;
  }
  state.selectedServerId = seriesId;
  state.chartSearchQuery = "";
  if (elements.serverSearchInput) {
    elements.serverSearchInput.value = "";
  }
  if (elements.serverSelect) {
    const hasOption = Array.from(elements.serverSelect.options || []).some(
      (option) => option.value === seriesId
    );
    if (!hasOption) {
      updateServerOptions();
    }
    elements.serverSelect.value = seriesId;
  }
  renderChart();
  renderInsights();
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 20_000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchLeaderboardPayload() {
  try {
    const response = await fetchWithTimeout(LEADERBOARD_URL, { cache: "no-store" }, 20_000);
    if (!response.ok) return null;
    const payload = await response.json();
    if (!payload || payload.success === false || !Array.isArray(payload.months) || !payload.months.length) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

function applyWeekCsv(weekText) {
  try {
    state.weekRows = parseCsv(weekText);
    state.weekSnapshots = buildSnapshotState(state.weekRows);
    state.weekFetchedAt = Date.now();
  } catch {
    // biarkan data mingguan sebelumnya (jika ada)
  }
}

async function fetchWeekCsvText() {
  try {
    const response = await fetchWithTimeout(`${DATA_URL}?range=7d`, { cache: "no-store" }, 25_000);
    return response.ok ? await response.text() : null;
  } catch {
    return null;
  }
}

async function loadFromProjectCsv(options = {}) {
  const { silent = false, withLeaderboard = true } = options;
  const [response, leaderboardPayload, weekText] = await Promise.all([
    fetchWithTimeout(`${DATA_URL}?range=${encodeURIComponent(state.selectedRange)}`, { cache: "no-store" }, 25_000),
    withLeaderboard ? fetchLeaderboardPayload() : Promise.resolve(null),
    fetchWeekCsvText(),
  ]);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  if (weekText) {
    applyWeekCsv(weekText);
  }
  const csvText = await response.text();
  state.lastProjectCsvText = csvText;
  state.rows = parseCsv(csvText);
  state.lastSource = "server API";
  if (leaderboardPayload) {
    state.remoteLeaderboard = leaderboardPayload;
  }
  if (elements.dataSource) {
    elements.dataSource.textContent = `API (${state.selectedRange})`;
  }
  if (!silent) {
    setStatus("Data loaded successfully. Data berhasil dimuat.", "up");
  }
  renderAll();
}

async function autoRefreshProjectCsv() {
  if (state.lastSource !== "server API") {
    return;
  }
  if (document.visibilityState && document.visibilityState !== "visible") {
    return;
  }

  state.autoRefreshTick += 1;

  // Setiap 10 menit muat ulang penuh: data kembali ke resolusi optimal
  // (downsample server) dan leaderboard bulanan ikut disegarkan.
  if (state.autoRefreshTick % 10 === 0) {
    try {
      await loadFromProjectCsv({ silent: true, withLeaderboard: true });
    } catch {
      // silent
    }
    return;
  }

  if (!state.rows.length) {
    try {
      await loadFromProjectCsv({ silent: true, withLeaderboard: false });
    } catch {
      // silent
    }
    return;
  }

  const lastTs = state.rows.reduce((max, row) => Math.max(max, row.timestamp), 0);
  if (!Number.isFinite(lastTs) || lastTs <= 0) {
    return;
  }

  try {
    const response = await fetchWithTimeout(
      `${DATA_URL}?range=${encodeURIComponent(state.selectedRange)}&since=${lastTs}`,
      { cache: "no-store" },
      20_000
    );
    if (!response.ok) {
      return;
    }

    const csvText = await response.text();
    const incoming = parseCsv(csvText);
    if (!incoming.length) {
      return;
    }

    const rangeKey = state.selectedRange;
    const aggregateBucketSeconds =
      rangeKey === "6h" || rangeKey === "12h" || rangeKey === "24h"
        ? 5 * 60
        : rangeKey === "7d" || rangeKey === "30d"
          ? 60 * 60
          : null;

    let merged;
    if (aggregateBucketSeconds) {
      // Ganti seluruh bucket yang dikirim ulang (termasuk bucket berjalan yang
      // nilainya masih berubah) supaya titik lama tidak dobel.
      const incomingBuckets = new Set(
        incoming.map((row) => Math.floor(row.timestamp / aggregateBucketSeconds))
      );
      const kept = state.rows.filter(
        (row) => !incomingBuckets.has(Math.floor(row.timestamp / aggregateBucketSeconds))
      );
      merged = kept.concat(incoming);
    } else {
      const fresh = incoming.filter((row) => row.timestamp > lastTs);
      if (!fresh.length) {
        return;
      }
      merged = state.rows.filter((row) => row.timestamp <= lastTs).concat(fresh);
    }

    const latestTs = merged.reduce((max, row) => Math.max(max, row.timestamp), 0);
    const rangeSeconds = getRangeSeconds(rangeKey);
    const trimmed = rangeSeconds
      ? merged.filter((row) => row.timestamp >= latestTs - rangeSeconds)
      : merged;
    trimmed.sort(
      (left, right) =>
        left.timestamp - right.timestamp ||
        String(left.ip).localeCompare(String(right.ip)) ||
        left.port - right.port
    );

    state.rows = trimmed;
    state.lastSource = "server API";
    renderAll();
  } catch {
    // Silent: auto-refresh should never block the UI.
  }
}

function loadFromFile(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      setLoading(true, "Loading CSV…");
      state.rows = parseCsv(String(reader.result || ""));
      state.lastSource = "manual file";
      state.lastProjectCsvText = null;
      state.remoteLeaderboard = null;
      if (elements.dataSource) {
        elements.dataSource.textContent = file.name;
      }
      setStatus("CSV loaded from file picker. File lokal berhasil dimuat.", "up");
      renderAll();
    } catch (error) {
      setStatus(error.message, "down");
    } finally {
      setLoading(false);
    }
  };
  reader.onerror = () => {
    setStatus("Failed to read the selected CSV file.", "down");
  };
  reader.readAsText(file);
}

async function refreshData() {
  setLoading(true, "Refreshing data…");
  setStatus("Refreshing data... Menyegarkan data...", "neutral");
  try {
    await loadFromProjectCsv();
  } catch (error) {
    setStatus("Gagal memuat data. Coba refresh lagi beberapa saat.", "down");
  } finally {
    setLoading(false);
  }
}

setupUiMode();

elements.refreshButton.addEventListener("click", refreshData);
elements.filePicker.addEventListener("change", (event) => {
  const [file] = event.target.files || [];
  if (file) {
    loadFromFile(file);
  }
});
elements.serverSelect.addEventListener("change", (event) => {
  state.selectedServerId = event.target.value;
  renderChart();
  renderInsights();
});
elements.serverSearchInput.addEventListener("input", (event) => {
  state.chartSearchQuery = event.target.value;
  updateServerOptions();
  renderChart();
  renderInsights();
});
if (elements.compareSelectA) {
  elements.compareSelectA.addEventListener("change", (event) => {
    state.compareServerAId = event.target.value || null;
    renderCompare();
  });
}
if (elements.compareSelectB) {
  elements.compareSelectB.addEventListener("change", (event) => {
    state.compareServerBId = event.target.value || null;
    renderCompare();
  });
}
if (elements.compareSearchInputA) {
  elements.compareSearchInputA.addEventListener("input", (event) => {
    state.compareSearchQueryA = event.target.value;
    updateCompareOptions();
    renderCompare();
  });
}
if (elements.compareSearchInputB) {
  elements.compareSearchInputB.addEventListener("input", (event) => {
    state.compareSearchQueryB = event.target.value;
    updateCompareOptions();
    renderCompare();
  });
}
if (elements.compareCopyButton) {
  let copyResetTimer = 0;
  elements.compareCopyButton.addEventListener("click", () => {
    const text = state.compareLastCopy;
    if (!text) {
      return;
    }
    const done = () => {
      elements.compareCopyButton.classList.add("is-copied");
      elements.compareCopyButton.textContent = "Tersalin ✓";
      if (copyResetTimer) {
        clearTimeout(copyResetTimer);
      }
      copyResetTimer = setTimeout(() => {
        elements.compareCopyButton.classList.remove("is-copied");
        elements.compareCopyButton.textContent = "Copy hasil duel";
      }, 1600);
    };
    try {
      if (
        window.SampWorld &&
        typeof window.SampWorld.copyTextToClipboard === "function"
      ) {
        window.SampWorld.copyTextToClipboard(text).then(done, done);
      } else if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        navigator.clipboard.writeText(text).then(done, done);
      } else {
        const area = document.createElement("textarea");
        area.value = text;
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        document.execCommand("copy");
        document.body.removeChild(area);
        done();
      }
    } catch (error) {
      // clipboard tidak tersedia
    }
  });
}
elements.timeframeControls.addEventListener("click", (event) => {
  const button = event.target.closest("[data-range]");
  if (!button) {
    return;
  }

  const nextRange = button.dataset.range;
  if (nextRange === state.selectedRange) {
    return;
  }

  state.selectedRange = nextRange;
  renderTimeframeButtons();
  refreshData();
});
elements.searchInput.addEventListener("input", applySearch);
if (elements.leaderboardMode) {
  elements.leaderboardMode.addEventListener("change", (event) => {
    state.leaderboardMode = event.target.value === "tracked" ? "tracked" : "realtime";
    state.page = 1;
    updateLeaderboardRows();
    updateLeaderboardControls();
    applySearch();
  });
}
if (elements.leaderboardMonth) {
  elements.leaderboardMonth.addEventListener("change", (event) => {
    state.selectedLeaderboardMonth = event.target.value;
    state.page = 1;
    updateLeaderboardRows();
    updateLeaderboardControls();
    applySearch();
  });
}
elements.prevPageButton.addEventListener("click", () => {
  state.page -= 1;
  renderTable();
});
elements.nextPageButton.addEventListener("click", () => {
  state.page += 1;
  renderTable();
});

refreshData();

// Auto refresh (server API only). Works when the dashboard is served over HTTP.
setInterval(autoRefreshProjectCsv, 60 * 1000);
